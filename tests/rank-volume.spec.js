import {
  test,
  expect,
  seedStorage,
  inDays,
  validateHybrid,
  SAMPLE_PROFILE,
} from "./fixtures.js";

// Chaque programme d'entraînement dose son volume selon le rang du membre,
// figé à la validation.
test.use({ supabaseMode: "member" });

const PERFORMANCE = "luxa-fit-performance-v1";
const PROFILE = "luxa-fit-profile-v1";
const LOG = "luxa-fit-training-log-v1";

// Records d'un membre de 75 kg, au même rang dans les trois systèmes.
const BRONZE = {
  bench: 40,
  squat: 60,
  deadlift: 80,
  fiveKm: "34:00",
  tenKm: "71:00",
  hyrox: "2:10:00",
};
const CHAMPION = {
  bench: 115,
  squat: 155,
  deadlift: 185,
  fiveKm: "19:00",
  tenKm: "39:30",
  hyrox: "1:10:00",
};
const MEMBERS = { bronze: BRONZE, champion: CHAMPION };

const seed = (page, records, extra = {}) =>
  seedStorage(page, {
    [PERFORMANCE]: records,
    [PROFILE]: SAMPLE_PROFILE,
    ...extra,
  });
const savedRank = (page, program) =>
  page.evaluate(
    (key) => window.LuxaTrainingLog.activeProgram(key).settings.rank,
    program,
  );
const firstWeek = (page) => page.locator(".sbd-week-card").first();
const trackers = (root) => root.getByText("Valider ma séance");
// Séries prévues (« 4 × 8 ») additionnées sur la première semaine.
const totalSets = async (page) => {
  const cells = await firstWeek(page)
    .locator('td[data-label="Séries × reps"]')
    .allTextContents();
  return cells.reduce((sum, text) => sum + (Number.parseInt(text, 10) || 0), 0);
};

test("rangs du membre : les mêmes que « Mes niveaux d'entraînement », Bronze sous le premier seuil", async ({
  page,
}) => {
  await seed(page, { ...CHAMPION, bench: 20, hyrox: "1:30:00" });
  await page.goto("/dashboard.html");
  expect(
    await page.evaluate(() => window.luxaFitPerformance.getMemberRanks()),
  ).toEqual({ strength: "bronze", running: "champion", hyrox: "or" });
});

for (const [rank, sessions] of [
  ["bronze", 11],
  ["argent", 11],
  ["or", 12],
  ["elite", 12],
  ["champion", 12],
  ["chad", 12],
]) {
  test(`Hybride : ${sessions} séances par semaine au rang ${rank}`, async ({
    page,
  }) => {
    await seed(page, CHAMPION);
    await page.goto("/hyrox.html?formule=2");
    await validateHybrid(page, {
      rank,
      hyroxTime: "1:09:00",
      runTime: "39:00",
    });
    await expect(trackers(firstWeek(page))).toHaveCount(sessions);
    await expect(page.locator("#hybrid-program-results")).toContainText(
      `${sessions} séances par semaine`,
    );
  });
}

test("Hybride : le rang le plus bas entre Course et HYROX est retenu", async ({
  page,
}) => {
  await seed(page, { ...CHAMPION, hyrox: "1:50:00" });
  await page.goto("/hyrox.html?formule=2");
  await validateHybrid(page, { hyroxTime: "1:45:00", runTime: "39:00" });
  expect(await savedRank(page, "hybrid")).toBe("argent");
  await expect(page.locator("#hybrid-program-results")).toContainText(
    "dosées pour ton rang Argent",
  );
});

test("Hybride Bronze : 4 min et fractions alternent, footing le matin du jour 3, séance Lacunes", async ({
  page,
}) => {
  await seed(page, BRONZE);
  await page.goto("/hyrox.html?formule=2");
  await validateHybrid(page, { hyroxTime: "2:05:00", runTime: "1:08:00" });
  expect(await savedRank(page, "hybrid")).toBe("bronze");
  const weeks = page.locator(".sbd-week-card");
  await expect(weeks.nth(0)).toContainText("3 × 4 min");
  await expect(weeks.nth(0)).not.toContainText("Fractions");
  await expect(weeks.nth(1)).toContainText("Fractions 400 m");
  await expect(weeks.nth(1)).not.toContainText("Efforts de 4 min");
  await expect(weeks.nth(0)).toContainText(
    "Technique d'abord, puis le temps visé : Wall Balls et Sled Push",
  );
});

test("Hybride déjà validé sans rang : rien ne change", async ({ page }) => {
  await seed(page, BRONZE, {
    "luxa-fit-goals-v1": {
      hybrid: {
        date: inDays(70),
        start: inDays(0),
        hyroxTime: 7500,
        distance: 10,
        runTime: 4080,
      },
    },
    [LOG]: {
      sessions: [],
      starts: { hybrid: inDays(0) },
      programs: {
        hybrid: {
          since: inDays(0),
          settings: { division: "open", gender: "men" },
        },
      },
    },
  });
  await page.goto("/hyrox.html?formule=2");
  await expect(trackers(firstWeek(page))).toHaveCount(12);
  await expect(page.locator("#hybrid-program-results")).not.toContainText(
    "pour ton rang",
  );
});

// Même programme recalculé pour chaque rang : le volume ne baisse jamais en
// montant de rang, et un Champion fait nettement plus qu'un Bronze.
const RANKS = ["bronze", "argent", "or", "elite", "champion", "chad"];
async function byRank(page, program, measure) {
  const values = [];
  for (const rank of RANKS) {
    await page.evaluate(
      ([key, value]) =>
        window.LuxaTrainingLog.updateSettings(key, { rank: value }),
      [program, rank],
    );
    values.push(await measure());
  }
  expect([...values].sort((a, b) => a - b)).toEqual(values);
  expect(values[4]).toBeGreaterThan(values[0]);
  return values;
}

for (const [rank, level, sets] of [
  ["bronze", "beginner", 22],
  ["champion", "expert", 65],
]) {
  test(`Force ${rank} : niveau proposé et séries de la semaine 1`, async ({
    page,
  }) => {
    await seed(page, MEMBERS[rank]);
    await page.goto("/force.html");
    await expect(page.locator("#sbd-level")).toHaveValue(level);
    await page.getByRole("button", { name: /Valider mon bloc/ }).click();
    expect(await savedRank(page, "sbd")).toBe(rank);
    expect(await totalSets(page)).toBe(sets);
    await byRank(page, "sbd", () => totalSets(page));
  });
}

test("Physique : les séries suivent le rang Force", async ({ page }) => {
  await seed(page, BRONZE);
  await page.goto("/physique.html");
  await page
    .getByRole("button", { name: /Valider mon programme Musculation/ })
    .click();
  expect(await savedRank(page, "physique")).toBe("bronze");
  await expect(page.locator("[data-physique-program]")).toContainText(
    "rang Force Bronze",
  );
  await byRank(page, "physique", () => totalSets(page));
});

test("Physique : sans records, le programme suit l'expérience du profil", async ({
  page,
}) => {
  await seedStorage(page, { [PROFILE]: SAMPLE_PROFILE });
  await page.goto("/physique.html");
  await page
    .getByRole("button", { name: /Valider mon programme Musculation/ })
    .click();
  expect(await savedRank(page, "physique")).toBeUndefined();
  await expect(page.locator("[data-physique-program]")).not.toContainText(
    "pour ton rang",
  );
});

test("Course : volume plafonné selon le rang", async ({ page }) => {
  await seed(page, BRONZE, {
    "luxa-fit-goals-v1": {
      running: {
        date: inDays(160),
        start: inDays(0),
        distance: 10,
        time: 4080,
        weeklyKm: 30,
        longestKm: 10,
        frequency: 5,
      },
    },
    [LOG]: {
      sessions: [],
      starts: { running: inDays(0) },
      programs: { running: { since: inDays(0), settings: { rank: "bronze" } } },
    },
  });
  await page.goto("/course.html");
  await expect(page.locator("#running-program-results")).toContainText(
    "rang Course Bronze",
  );
  const peak = async () => {
    const metas = await page.locator(".sbd-week-meta").allTextContents();
    return Math.max(
      ...metas.map((text) =>
        Number(text.match(/([\d,]+) km au total/)[1].replace(",", ".")),
      ),
    );
  };
  // Une deuxième séance rapide (tempo) seulement à partir d'Or.
  await expect(page.locator("#running-program-results")).not.toContainText(
    "Tempo",
  );
  const peaks = await byRank(page, "running", peak);
  expect(peaks[0]).toBeCloseTo(39, 0);
  expect(peaks[5]).toBeCloseTo(54, 0);
  await expect(page.locator("#running-program-results")).toContainText("Tempo");
});

test("HYROX : un Bronze qui vise Chad garde un volume de Bronze", async ({
  page,
}) => {
  await seed(page, BRONZE);
  await page.goto("/hyrox.html");
  await page.locator("#hyrox-program-target").selectOption("chad");
  await page
    .getByRole("button", { name: /Valider mon programme HYROX/ })
    .click();
  expect(await savedRank(page, "hyrox")).toBe("bronze");
  const results = page.locator("#hyrox-program-results");
  await expect(results).toContainText("Objectif Chad");
  await expect(results).toContainText(
    "Volume dosé pour ton rang HYROX Bronze : 4 séances par semaine",
  );
  // Le rang dose les séances ; leur nombre reste celui du questionnaire.
  await byRank(page, "hyrox", async () => {
    // Semaine 2 : fractions. La semaine 1 (4 × 4 min) est la même pour tous.
    const interval = await page
      .locator(".sbd-week-card")
      .nth(1)
      .locator("tr", { hasText: "Fractions" })
      .textContent();
    return Number(interval.match(/(\d+) × /)[1]);
  });
  await expect(trackers(firstWeek(page))).toHaveCount(4);
});
