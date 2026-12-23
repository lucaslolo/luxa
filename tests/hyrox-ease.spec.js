import {
  test,
  expect,
  inDays,
  seedStorage,
  SAMPLE_PROFILE,
} from "./fixtures.js";

// Station trop facile d'après les temps notés : moins de récupération, puis
// plus de distance. Samedi : tendons et mobilité. Un programme validé avant ce
// contenu ne change qu'à la demande du membre.
test.use({ supabaseMode: "member" });

const LOG = "luxa-fit-training-log-v1";
const URLS = { hybrid: "/hyrox.html?formule=2", hyrox: "/hyrox.html" };

// Séance de la première semaine : temps réel / temps prévu de chaque station.
const session = (program, ratios, extra = {}) => ({
  id: `${program}|essai|0|3`,
  program,
  plan: "essai",
  week: 0,
  day: 3,
  title: "Essai",
  date: `${inDays(-1)}T10:00:00.000Z`,
  items: Object.entries(ratios).map(([key, ratio]) => ({
    key: `station-${key}`,
    label: `${key} · 2 × 250 m en 1:40`,
    kind: "time",
    done: true,
    target: { seconds: 100 },
    actual: { seconds: ratio * 100 },
  })),
  ...extra,
});

async function open(
  page,
  program,
  ratios,
  { updated = true, extra, settings = {}, engine = true } = {},
) {
  const start = inDays(-7);
  const dates = { start, date: inDays(63) };
  const config = {
    ...(engine ? { engine: `${program}-2` } : {}),
    ...(updated ? { contentFrom: start } : {}),
  };
  await seedStorage(page, {
    "luxa-fit-profile-v1": SAMPLE_PROFILE,
    "luxa-fit-performance-v1": {
      bench: 100,
      squat: 140,
      deadlift: 170,
      fiveKm: "22:30",
      tenKm: "47:00",
      hyrox: "1:15:00",
    },
    "luxa-fit-goals-v1": {
      hybrid: { hyroxTime: 4400, distance: 10, runTime: 2760, ...dates },
      hyrox: { time: 4400, ...dates },
    },
    [LOG]: {
      format: 3,
      sessions: [session(program, ratios, extra)],
      starts: { [program]: start },
      programs: {
        [program]: {
          since: start,
          settings: {
            rank: "or",
            rhythm: "performance",
            sessions: 6,
            ...settings,
          },
          ...(Object.keys(config).length ? { config } : {}),
        },
      },
    },
  });
  await page.goto(URLS[program]);
  await expect(page.locator(".sbd-week-card").first()).toBeAttached();
}

const week = (page, index) => page.locator(".sbd-week-card").nth(index);
// Lignes d'un exercice dans une semaine : [volume, récupération, texte entier].
const rows = (page, index, name) =>
  week(page, index)
    .locator(".custom-session tbody tr")
    .evaluateAll(
      (list, wanted) =>
        list
          .filter((row) => row.cells[0].firstChild.textContent === wanted)
          .map((row) => [
            row.cells[1].textContent,
            row.cells[3].firstChild.textContent,
            row.textContent,
          ]),
      name,
    );

test("2 séances par jour : récupération raccourcie, distance doublée, station allongée", async ({
  page,
}) => {
  await open(page, "hybrid", { skiErg: 0.85, wallBalls: 0.6, row: 0.95 });
  // 15 % plus rapide : mêmes répétitions, moins de repos.
  const ski = (await rows(page, 1, "SkiErg"))[0];
  expect(ski[0]).toMatch(/^\d × 250 m$/);
  expect(ski[1]).toBe("40 s");
  expect(ski[2]).toContain("récupération raccourcie");
  // 40 % plus rapide : répétitions deux fois plus longues.
  const wall = await rows(page, 1, "Wall Balls");
  expect(wall[0][0]).toMatch(/^\d × 50 répétitions$/);
  expect(wall[0][2]).toContain("deux fois plus longues");
  // Dans les tours enchaînés : trois quarts de station.
  expect(wall.at(-1)[0]).toBe("75 répétitions");
  // Moins de 10 % : seul le temps visé bouge.
  const row = (await rows(page, 1, "Rameur"))[0];
  expect(row[0]).toMatch(/250 m$/);
  expect(row[1]).toBe("60 s");
  // La semaine passée et la semaine allégée gardent leur contenu.
  for (const index of [0, 3]) {
    const [first] = await rows(page, index, "Wall Balls");
    expect(first[0]).toMatch(/25 répétitions$/);
    expect(first[1]).toBe("45 s");
  }
  await expect(page.locator(".program-adapt-summary")).toContainText(
    "stations trop faciles rendues plus exigeantes : SkiErg, Wall Balls",
  );
});

test("1 séance par jour : mêmes règles", async ({ page }) => {
  await open(page, "hyrox", { skiErg: 0.85, sledPush: 0.6 });
  // Tour enchaîné d'abord, puis travail ciblé des lacunes.
  const [lap, ski] = await rows(page, 1, "SkiErg");
  expect(lap[0]).toBe("750 m");
  expect(ski[0]).toMatch(/× 250 m$/);
  expect(ski[1]).toBe("40 s");
  const laps = await rows(page, 1, "Sled Push");
  expect(laps.map((cells) => cells[0])).toContain("37,5 m");
});

for (const [name, options] of [
  ["après une séance dure", { extra: { rpe: 9 } }],
  ["avec une douleur", { extra: { pain: true } }],
  ["en douceur", { settings: { rhythm: "douceur", sessions: 6 } }],
]) {
  test(`jamais plus exigeant ${name}`, async ({ page }) => {
    await open(page, "hybrid", { wallBalls: 0.6 }, options);
    const [first] = await rows(page, 1, "Wall Balls");
    expect(first[0]).toMatch(/25 répétitions$/);
    expect(first[1]).toBe("45 s");
  });
}

test("samedi : tendons et mobilité, une série de moins en semaine allégée", async ({
  page,
}) => {
  await open(page, "hybrid", {});
  await expect(week(page, 1).locator("h6")).toContainText([
    "Soir · Tendons et mobilité",
  ]);
  const calf = "Mollets debout, jambe tendue";
  expect((await rows(page, 1, calf))[0][0]).toBe("3 × 8 / jambe");
  expect((await rows(page, 3, calf))[0][0]).toBe("2 × 8 / jambe");
  expect(await rows(page, 1, "Cheville, genou vers le mur")).toHaveLength(1);
  expect(await rows(page, 1, "Mobilité")).toHaveLength(0);
});

test("programme déjà validé : inchangé, puis mis à jour à la demande", async ({
  page,
}) => {
  await open(
    page,
    "hybrid",
    { wallBalls: 0.6 },
    { updated: false, engine: false },
  );
  expect(await rows(page, 1, "Mobilité")).toHaveLength(1);
  expect((await rows(page, 1, "Wall Balls"))[0][0]).toMatch(/25 répétitions$/);

  await page
    .getByRole("button", { name: "Mettre à jour mon programme" })
    .click();
  await expect(page.locator("[data-hybrid-status]")).toContainText(
    "Programme mis à jour",
  );
  await expect(
    page.getByRole("button", { name: "Mettre à jour mon programme" }),
  ).toHaveCount(0);
  // La semaine passée garde sa séance, la semaine en cours change.
  expect(await rows(page, 0, "Mobilité")).toHaveLength(1);
  expect(await rows(page, 1, "Mobilité")).toHaveLength(0);
  expect((await rows(page, 1, "Wall Balls"))[0][0]).toMatch(/50 répétitions$/);

  await page.reload();
  await expect(week(page, 1).locator("h6")).toContainText([
    "Soir · Tendons et mobilité",
  ]);
  const { config, since } = await page.evaluate(
    (key) => JSON.parse(localStorage.getItem(key)).programs.hybrid,
    LOG,
  );
  expect(config).toEqual({ contentFrom: inDays(0) });
  expect(since).toBe(inDays(-7));
});

test("progression : une distance allongée est ramenée à la station complète", async ({
  page,
}) => {
  await open(page, "hybrid", {});
  const values = await page.evaluate(() => {
    const Log = window.LuxaTrainingLog;
    const record = (day, label) =>
      Log.record({
        program: "hybrid",
        plan: "temps",
        week: 0,
        day,
        title: "Essai",
        items: [
          {
            key: "station-row",
            label,
            kind: "time",
            done: true,
            target: { seconds: 60 },
            actual: { seconds: 60 },
          },
        ],
      });
    record(0, "Rameur · 2 × 500 m (demi-station) en 1:00");
    record(1, "Rameur · trois quarts (750 m) · prévu 1:00");
    return window.LuxaHyroxStations.points("row").map(({ value }) => value);
  });
  expect(values.sort()).toEqual([120, 80].sort());
});
