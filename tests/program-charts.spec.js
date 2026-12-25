import {
  test,
  expect,
  seedStorage,
  inDays,
  SAMPLE_PROFILE,
} from "./fixtures.js";

// « Mes courbes d'entraînement » (Progression) selon le programme en cours.
test.use({ supabaseMode: "member" });

const LOG = "luxa-fit-training-log-v1";
const SETTINGS = {
  sbd: { level: "expert", rank: "or" },
  running: { rank: "or" },
  hyrox: { target: "chad", rank: "or" },
  hybrid: { rank: "or", division: "open", gender: "men" },
  physique: {},
};

// Programme de 12 semaines commencé il y a 15 jours (semaine 3), une séance
// prévue par semaine, `sessions` par semaine : [{ week, items }].
async function openProgress(
  page,
  program,
  { goal = true, sessions = [], other = [] } = {},
) {
  const since = inDays(-15);
  const date = inDays(68);
  const plan = goal ? `${since}_${date}` : `${since}~0`;
  const goals = {
    sbd: { squat: 150, bench: 105, deadlift: 180 },
    running: {
      distance: 10,
      time: 2700,
      weeklyKm: 30,
      longestKm: 10,
      frequency: 3,
    },
    hyrox: { time: 4400 },
    hybrid: { hyroxTime: 4400, distance: 10, runTime: 2640 },
  };
  const entry = (key, planId) => (session) => ({
    program: key,
    plan: planId,
    day: 0,
    title: "Séance",
    date: new Date(Date.now() - (14 - session.week * 7) * 86400000)
      .toISOString()
      .replace(/T.*/, "T10:00:00.000Z"),
    ...session,
  });
  await seedStorage(page, {
    "luxa-fit-profile-v1": SAMPLE_PROFILE,
    "luxa-fit-performance-v1": {
      bench: 100,
      squat: 140,
      deadlift: 170,
      fiveKm: "22:30",
      tenKm: "46:00",
      hyrox: "1:15:00",
    },
    "luxa-fit-goals-v1":
      goal && goals[program]
        ? { [program]: { ...goals[program], start: since, date } }
        : {},
    [LOG]: {
      sessions: [
        ...sessions.map(entry(program, plan)),
        ...other.map(({ program: key, ...session }) =>
          entry(key, "ancien")(session),
        ),
      ],
      starts: { [program]: since },
      programs: {
        [program]: {
          since,
          settings: SETTINGS[program],
          agenda: {
            plan,
            start: since,
            end: goal ? date : null,
            counts: goal ? Array(12).fill(1) : [1, 1, 1, 1],
            fixed: [],
          },
        },
      },
    },
  });
  await page.goto("/historique.html");
}
const lift = (key, load, extra = {}) => ({
  key,
  label: key,
  kind: "strength",
  done: true,
  target: { sets: 3, reps: 5, load, rir: 2 },
  ...extra,
});
const run = (key, speed, distance) => ({
  key,
  label: "Course",
  kind: "run",
  done: true,
  target: { speed, ...(distance ? { distance } : {}) },
});
const LIFTS = (load) => [
  lift("squat", load),
  lift("bench", load - 35),
  lift("deadlift", load + 25),
];
const zone = (page) => page.locator("[data-history-progress]");
const titles = (page) =>
  zone(page).locator(".progress-chart .progress-chart-title").allTextContents();
const diagram = (page, key) =>
  zone(page).locator(`[data-lift-diagram="${key}"]`);
const forecastKg = async (page, index) =>
  Number(
    (await diagram(page, "forecast").locator("strong").nth(index).innerText())
      .replace(",", ".")
      .replace(/[^\d.]/g, ""),
  );

test("Force : départ, prévision et les trois mouvements seulement", async ({
  page,
}) => {
  await openProgress(page, "sbd", {
    sessions: [
      { week: 0, items: LIFTS(110) },
      { week: 1, items: LIFTS(113) },
    ],
    other: [
      { program: "running", week: 0, items: [run("run-quality", 15)] },
      { program: "running", week: 1, items: [run("run-quality", 15.5)] },
      {
        program: "hyrox",
        week: 0,
        items: [
          {
            key: "station-skiErg",
            label: "SkiErg · station complète",
            kind: "time",
            done: true,
            target: { seconds: 280 },
            actual: { seconds: 280 },
          },
        ],
      },
    ],
  });
  await expect(zone(page)).toContainText("Programme en cours : Force (SBD).");
  expect(await titles(page)).toEqual([
    "Au début du programme",
    "Prévision à la date de ton objectif",
    "Squat · 1RM estimé",
    "Développé couché · 1RM estimé",
    "Soulevé de terre · 1RM estimé",
  ]);
  await expect(diagram(page, "start").locator("li")).toHaveText([
    /^140 kgSquat$/,
    /^100 kgDéveloppé couché$/,
    /^170 kgSoulevé de terre$/,
  ]);
  await expect(diagram(page, "forecast").locator("li").first()).toContainText(
    "Objectif 150 kg",
  );
  expect(await forecastKg(page, 0)).toBeGreaterThan(140);
  await expect(
    page.getByRole("heading", { name: "Mes stations HYROX" }),
  ).toBeHidden();
});

test("Force : la prévision suit les séances, pas le niveau de départ", async ({
  page,
}) => {
  await openProgress(page, "sbd", {
    sessions: [
      { week: 0, items: LIFTS(110) },
      { week: 1, items: LIFTS(113) },
    ],
  });
  const before = await forecastKg(page, 0);
  const bench = await forecastKg(page, 1);
  // Squat manqué aujourd'hui : sa prévision baisse aussitôt, elle seule.
  await page.evaluate(() => {
    const Log = window.LuxaTrainingLog;
    Log.record({
      program: "sbd",
      plan: Log.activeProgram("sbd").agenda.plan,
      week: 2,
      day: 0,
      title: "Séance",
      date: new Date().toISOString(),
      items: [
        {
          key: "squat",
          label: "Squat",
          kind: "strength",
          done: false,
          target: { sets: 3, reps: 5, load: 120, rir: 2 },
          actual: { reps: 2, load: 120 },
        },
      ],
    });
  });
  await expect.poll(() => forecastKg(page, 0)).toBeLessThan(before);
  expect(await forecastKg(page, 1)).toBe(bench);
  await expect(diagram(page, "start").locator("strong").first()).toHaveText(
    "140 kg",
  );
});

test("Force sans objectif daté : prévision à la fin du bloc", async ({
  page,
}) => {
  await openProgress(page, "sbd", { goal: false });
  await expect(diagram(page, "forecast")).toContainText(
    "Prévision à la fin du bloc",
  );
  await expect(diagram(page, "forecast")).not.toContainText("Objectif");
  await expect(zone(page)).toContainText("Tes courbes arrivent dès");
});

test("Course : chronos, kilomètres, sortie longue et allures", async ({
  page,
}) => {
  await openProgress(page, "running", {
    sessions: [0, 1].flatMap((week) => [
      { week, day: 0, items: [run("run-quality", 15 + week / 5, 8)] },
      { week, day: 1, items: [run("run-tempo", 13 + week / 5, 9)] },
      { week, day: 2, items: [run("run-long-easy", 10, 12 + week)] },
    ]),
    other: [
      { program: "sbd", week: 0, items: LIFTS(110) },
      { program: "sbd", week: 1, items: LIFTS(113) },
    ],
  });
  const forecast = zone(page).getByRole("region", { name: "Prévision 10 km" });
  await expect(forecast).toContainText("46:00");
  await expect(forecast).toContainText("45:00");
  expect(await titles(page)).toEqual([
    "Séances par semaine",
    "Kilomètres par semaine",
    "Allure VMA et intervalles",
    "Allure seuil",
    "Sortie longue",
  ]);
  await expect(
    zone(page).getByRole("img", { name: /^Sortie longue : de 12 km .+ 13 km/ }),
  ).toBeAttached();
  await expect(
    page.getByRole("heading", { name: "Mes stations HYROX" }),
  ).toBeHidden();
});

for (const program of ["hyrox", "hybrid"]) {
  test(`HYROX (${program}) : la course et les stations, sans la barre`, async ({
    page,
  }) => {
    const key = program === "hyrox" ? "hyrox-run-interval" : "hybrid-race-pace";
    await openProgress(page, program, {
      sessions: [0, 1].map((week) => ({
        week,
        items: [run(key, 14 + week / 5), ...LIFTS(110)],
      })),
    });
    await expect(
      zone(page).getByRole("region", { name: "Prévision HYROX" }),
    ).toContainText("1:15:00");
    await expect(
      zone(page).getByRole("region", { name: "Prévision 10 km" }),
    ).toHaveCount(program === "hybrid" ? 1 : 0);
    expect(await titles(page)).toEqual([
      "Séances par semaine",
      "Intervalles HYROX",
    ]);
    // Les stations sont annoncées même avant le premier temps noté.
    await expect(
      page.getByRole("heading", { name: "Mes stations HYROX" }),
    ).toBeVisible();
  });
}

// Temps noté sur un quart de station (12,5 m ou 20 m…), programme HYROX.
const quarter = (key, seconds, planned) => ({
  key: `station-${key}`,
  label: `Station · 3 × 1 en 1:00`,
  kind: "time",
  done: true,
  target: { seconds: planned },
  actual: { seconds },
});
const RACE = {
  skiErg: 260,
  sledPush: 275,
  sledPull: 368,
  burpees: 491,
  row: 278,
  farmersCarry: 130,
  sandbagLunges: 296,
  wallBalls: 486,
};
const goalCard = (page, kind) => page.locator(`[data-goal-card="${kind}"]`);

test("Objectif HYROX : chrono estimé et prévision des 8 stations", async ({
  page,
}) => {
  await openProgress(page, "hybrid", {
    sessions: [0, 1].map((week) => ({
      week,
      items: [
        quarter("sledPush", 25, 50),
        quarter("sandbagLunges", 60, 75),
        quarter("skiErg", 65, 66),
      ],
    })),
  });
  await page.evaluate((race) => {
    for (const [key, seconds] of Object.entries(race))
      window.luxaHyroxRaceData.updateSegment(key, seconds);
  }, RACE);
  await page.goto("/historique.html#ameliorer");
  await page.reload();
  const card = goalCard(page, "hybrid");
  const cells = (key) =>
    card.locator(`[data-station-forecast="${key}"] td`).allInnerTexts();
  await expect(card.locator("[data-station-forecast]")).toHaveCount(8);
  // Beaucoup plus vite à l'entraînement : gain limité à 15 % de la course.
  expect((await cells("sledPush")).slice(0, 2)).toEqual(["4:35", "3:54"]);
  // 60 s le quart : 4:13 la station, 4:51 en course avec la fatigue.
  expect((await cells("sandbagLunges")).slice(0, 2)).toEqual(["4:56", "4:51"]);
  // Pas mieux qu'en course, ou jamais noté : le temps de la course reste.
  expect((await cells("skiErg")).slice(0, 2)).toEqual(["4:20", "4:20"]);
  expect((await cells("wallBalls")).slice(0, 2)).toEqual(["8:06", "8:06"]);
  const seconds = (text) =>
    text.split(":").reduce((sum, part) => sum * 60 + Number(part), 0);
  for (const key of Object.keys(RACE)) {
    const [, today, later] = (await cells(key)).map(seconds);
    expect(later, key).toBeLessThan(today);
  }
  // 41 s et 5 s gagnées sur le chrono de 1:15:00.
  const dial = card.locator(".goal-dial").first();
  await expect(dial).toContainText("1:14:14");
  await expect(dial).toContainText("Estimé aujourd'hui");
  // La même prévision que dans les courbes.
  const forecast = await dial.locator(".goal-dial-forecast strong").innerText();
  await page.getByRole("link", { name: "Courbes", exact: true }).click();
  await expect(
    zone(page).getByRole("region", { name: "Prévision HYROX" }),
  ).toContainText(forecast);
});

test("Objectif HYROX sans course ni temps noté : rien d'inventé", async ({
  page,
}) => {
  await openProgress(page, "hyrox");
  await page.goto("/historique.html#ameliorer");
  const card = goalCard(page, "hyrox");
  await expect(card.locator(".goal-dial")).toContainText("1:15:00");
  await expect(card.locator(".goal-dial")).not.toContainText("Estimé");
  await expect(card.locator('[data-station-forecast="skiErg"] td')).toHaveText([
    "—",
    "—",
    "—",
  ]);
});

test("Objectif Course : chrono estimé d'après les séances, avec prévision", async ({
  page,
}) => {
  await openProgress(page, "running", {
    sessions: [0, 1].map((week) => ({
      week,
      items: [{ ...run("run-quality", 15), actual: { speed: 15.3 } }],
    })),
  });
  await page.goto("/historique.html#ameliorer");
  const card = goalCard(page, "running");
  // 46:00 au départ, séances courues 2 % plus vite que prévu.
  await expect(card.locator(".goal-dial")).toContainText("45:06");
  await expect(card.locator(".goal-dial")).toContainText("Estimé aujourd'hui");
  await expect(card.locator(".goal-dial-forecast")).toContainText(
    "Prévision le",
  );
  await expect(card.locator("[data-station-forecast]")).toHaveCount(0);
});

test("Musculation : séances et charges, rien d'autre", async ({ page }) => {
  await openProgress(page, "physique", {
    goal: false,
    sessions: [0, 1].map((week) => ({
      week,
      items: [
        lift("presse", 80 + week * 5, { actual: { load: 80 + week * 5 } }),
      ],
    })),
    other: [
      { program: "running", week: 0, items: [run("run-quality", 15)] },
      { program: "running", week: 1, items: [run("run-quality", 15.5)] },
    ],
  });
  expect(await titles(page)).toEqual([
    "Séances par semaine",
    "presse · charge utilisée",
  ]);
});

test.describe("mise en page", () => {
  // Vraie police : une police de secours, plus large, fausse les mesures.
  test.use({ realFonts: true });

  for (const program of ["sbd", "running", "hybrid"]) {
    test(`${program} : rien ne déborde à 320 px`, async ({ page }) => {
      await page.setViewportSize({ width: 320, height: 640 });
      await openProgress(page, program, {
        sessions: [
          { week: 0, items: [...LIFTS(110), run("run-quality", 15, 8)] },
          { week: 1, items: [...LIFTS(113), run("run-quality", 15.5, 9)] },
        ],
      });
      await expect(zone(page).locator(".progress-chart").first()).toBeVisible();
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBe(320);
      const wide = await zone(page)
        .locator(".lift-diagram *, .time-forecast *")
        .evaluateAll((nodes) =>
          nodes
            .filter(
              (node) =>
                node.scrollWidth > node.clientWidth + 1 && node.clientWidth,
            )
            .map((node) => node.className || node.textContent),
        );
      expect(wide).toEqual([]);
    });
  }
});
