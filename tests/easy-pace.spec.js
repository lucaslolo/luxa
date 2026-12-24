import {
  test,
  expect,
  inDays,
  seedStorage,
  SAMPLE_PROFILE,
} from "./fixtures.js";

// Allure des footings tirée des courses Garmin (js/heart-rate.js), dans les
// trois programmes de course. Les séances rapides ne changent pas. Valeurs
// inventées.
test.use({ supabaseMode: "member" });

const LOG = "luxa-fit-training-log-v1";
const GOAL = { start: inDays(-7), date: inDays(76) };
const PLAN = `${GOAL.start}_${GOAL.date}`;
const PROGRAMS = [
  {
    program: "hybrid",
    url: "/hyrox.html?formule=2",
    engine: "hybrid-5",
    easyKey: "hybrid-tuesday-easy",
  },
  { program: "hyrox", url: "/hyrox.html", engine: "hyrox-4" },
  { program: "running", url: "/course.html", engine: "running-5" },
];

const vital = (kind, value, unit, source = "test") => ({
  id: `${kind}|${source}`,
  kind,
  value,
  unit,
  source,
  on: inDays(-1),
  at: `${inDays(-1)}T10:00:00.000Z`,
});
const HEART = [vital("fcmax", 190, "bpm"), vital("fcrepos", 50, "bpm")];
// Plage facile : 134 à 148 bpm. À 6:00/km et 165 bpm, il faut ralentir.
const runsAt = (hr, count = 3) =>
  Array.from({ length: count }, (_, index) => ({
    id: String(index),
    start: `${inDays(-2 - index)}T10:00:00`,
    meters: 8000,
    seconds: 2880,
    hr,
  }));

async function open(
  page,
  { program, url, engine },
  { runs = [], vitals = HEART, sessions = [], profile = {} } = {},
) {
  await page.addInitScript(() => {
    window.__fakeFunctions = {
      garmin: () => ({
        data: { runs: JSON.parse(localStorage.getItem("test-runs") ?? "[]") },
      }),
    };
  });
  await seedStorage(page, {
    "test-runs": runs,
    "luxa-fit-profile-v1": { ...SAMPLE_PROFILE, ...profile },
    "luxa-fit-performance-v1": {
      bench: 100,
      squat: 140,
      deadlift: 170,
      fiveKm: "22:30",
      tenKm: "47:00",
      hyrox: "1:15:00",
    },
    "luxa-fit-goals-v1": {
      hybrid: { hyroxTime: 4400, distance: 10, runTime: 2760, ...GOAL },
      hyrox: { time: 4400, ...GOAL },
      running: {
        distance: 10,
        time: 2700,
        weeklyKm: 30,
        longestKm: 10,
        frequency: 5,
        ...GOAL,
      },
    },
    [LOG]: {
      format: 4,
      sessions,
      vitals,
      starts: { [program]: GOAL.start },
      programs: {
        [program]: {
          since: GOAL.start,
          settings: {
            sessions: 5,
            perDay: 2,
            rest: "",
            rank: "or",
            gender: "men",
            division: "open",
            rhythm: "equilibre",
          },
          config: { engine, weeklyKm: 30, kmFrom: GOAL.start },
        },
      },
    },
  });
  await page.goto(url);
  await expect(page.locator(".sbd-week-card").first()).toBeAttached();
}

// Lignes de course de toutes les semaines : { week, easy, text }. Course : la
// durée et la moyenne d'une séance rapide comptent aussi l'échauffement, donc
// seules la distance et l'allure clé sont lues.
const rowsOf = (page) =>
  page.locator(".sbd-week-card").evaluateAll((cards) =>
    cards.flatMap((card, week) =>
      [...card.querySelectorAll("tbody tr")].flatMap((row) => {
        const cells = [...row.children].map((cell) =>
          cell.textContent.replace(/\s+/g, " ").trim(),
        );
        const text = location.pathname.startsWith("/course")
          ? [cells[0], cells[1].split(" · ")[0], cells[2]].join(" ")
          : cells.join(" ");
        if (!/\/km/.test(text)) return [];
        const easy =
          /^(Footing|Sortie longue)(?!.*allure course)|km facile à/.test(text);
        return [{ week, easy, text }];
      }),
    ),
  );
const easyVital = (page) =>
  page.evaluate(() => window.LuxaTrainingLog.vitals("easy").at(-1) ?? null);
const paceOf = ({ text }) => {
  const [, minutes, seconds] = text.match(/(\d+):(\d\d)\/km/);
  return 60 * minutes + Number(seconds);
};
const reload = async (page, runs) => {
  await page.evaluate(
    (list) => localStorage.setItem("test-runs", JSON.stringify(list)),
    runs,
  );
  await page.reload();
  await expect(page.locator(".sbd-week-card").first()).toBeAttached();
};

for (const program of PROGRAMS)
  test(`${program.program} : footings réglés sur le cardio, séances rapides inchangées`, async ({
    page,
  }) => {
    await open(page, program);
    const before = await rowsOf(page);
    expect(before.some(({ easy }) => easy)).toBe(true);

    await reload(page, runsAt(165));
    // Vitesse × (141 − 50) / (165 − 50), soit 7:35/km.
    await expect
      .poll(() => easyVital(page))
      .toMatchObject({ value: 455, source: "montre" });
    await expect
      .poll(async () => (await rowsOf(page)).map(({ text }) => text).join())
      .not.toBe(before.map(({ text }) => text).join());
    const after = await rowsOf(page);

    const fast = (rows) => rows.filter(({ easy }) => !easy);
    expect(fast(after)).toEqual(fast(before));
    const easy = (rows) => rows.filter((row) => row.easy);
    // La semaine passée garde son allure.
    expect(easy(after).filter(({ week }) => week === 0)).toEqual(
      easy(before).filter(({ week }) => week === 0),
    );
    const slowest = Math.max(...easy(before).map(paceOf));
    for (const row of easy(after).filter(({ week }) => week > 0))
      expect(paceOf(row)).toBeGreaterThan(slowest);
  });

test("une séance validée cette semaine garde sa durée et son allure", async ({
  page,
}) => {
  const [hybrid] = PROGRAMS;
  const label = "Footing · 33 min";
  await open(page, hybrid, {
    runs: runsAt(165),
    sessions: [
      {
        id: `hybrid|${PLAN}|1|2`,
        program: "hybrid",
        plan: PLAN,
        week: 1,
        day: 2,
        title: "Footing",
        date: `${inDays(0)}T00:00:01.000Z`,
        rpe: 4,
        items: [
          {
            key: hybrid.easyKey,
            kind: "run",
            label,
            done: true,
            target: { speed: 10 },
            actual: { speed: 10 },
          },
        ],
      },
    ],
  });
  await expect.poll(() => easyVital(page)).toMatchObject({ value: 455 });
  const texts = async () =>
    (await rowsOf(page))
      .filter(({ week }) => week === 1)
      .map((row) => row.text);
  await expect
    .poll(async () => (await texts()).join("\n"))
    .toContain("Allure réglée sur ton cardio.");
  expect((await texts()).join("\n")).toMatch(
    /Footing facile ?33 min ?facile 6:00\/km/,
  );
});

test("la valeur du membre passe avant la montre, sans jamais dépasser les chronos", async ({
  page,
}) => {
  await open(page, PROGRAMS[1], {
    vitals: [
      vital("easy", 400, "min/km"),
      { ...vital("easy", 455, "min/km", "montre"), on: inDays(0) },
    ],
  });
  const pace = (usual) =>
    page.evaluate((value) => window.LuxaHeartRate.easyPace(value), usual);
  expect(await pace(350)).toBe(400);
  expect(await pace(420)).toBe(420);
  expect(await pace(300)).toBe(390);
});

test("moins de 3 courses ou FC inconnue : allure des chronos", async ({
  page,
}) => {
  const [, hyrox] = PROGRAMS;
  await open(page, hyrox, { runs: runsAt(165, 2) });
  await page.waitForTimeout(500);
  expect(await easyVital(page)).toBeNull();
  expect(
    (await rowsOf(page)).some(({ text }) => /réglée sur ton cardio/.test(text)),
  ).toBe(false);

  await page.evaluate((key) => {
    const log = JSON.parse(localStorage.getItem(key));
    localStorage.setItem(key, JSON.stringify({ ...log, vitals: [] }));
  }, LOG);
  await reload(page, runsAt(165));
  await page.waitForTimeout(500);
  expect(await easyVital(page)).toBeNull();
});

test("problème cardiaque : aucune allure tirée de la montre", async ({
  page,
}) => {
  await open(page, PROGRAMS[2], {
    runs: runsAt(165),
    vitals: [...HEART, vital("easy", 455, "min/km", "montre")],
    profile: { limitations: ["cardio"] },
  });
  expect(
    await page.evaluate(() => window.LuxaHeartRate.easyPace(350)),
  ).toBeNull();
});
