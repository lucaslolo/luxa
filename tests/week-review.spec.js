import AxeBuilder from "@axe-core/playwright";
import { test, expect, seedStorage, SAMPLE_PROFILE } from "./fixtures.js";

// « Mon bilan de la semaine » (Progression) : du lundi 14 au dimanche
// 20 décembre 2026, vu le mercredi 23.
test.use({ supabaseMode: "member" });

const NOW = new Date("2026-12-23T12:00:00");
const at = (day) => new Date(`2026-12-${day}T10:00:00`).toISOString();

const item = (overrides) => ({
  key: "squat",
  label: "Squat",
  kind: "strength",
  done: true,
  target: { sets: 3, reps: 8, load: 60 },
  actual: {},
  ...overrides,
});
const easyRun = (overrides) =>
  item({
    key: "run-easy",
    label: "Footing",
    kind: "run",
    target: { speed: 10, distance: 6 },
    ...overrides,
  });
const session = (day, index, items, more = {}) => ({
  program: "running",
  plan: "plan-test",
  week: 0,
  day: index,
  title: "Course",
  date: at(day),
  items,
  ...more,
});
const record = (key, previous, value, day) => ({
  id: `${key}-${day}`,
  key,
  value,
  previous,
  on: `2026-12-${day}`,
  at: at(day),
  source: "saisie",
});

const LOG = {
  sessions: [
    session("08", 0, [easyRun()], {
      measures: { distance: 5, source: "mesure" },
    }),
    // Distance notée, distance du programme, puis séance non effectuée.
    session("14", 1, [easyRun()], {
      measures: { distance: 8.5, source: "mesure" },
    }),
    session("16", 2, [easyRun()]),
    session("18", 3, [easyRun({ done: false })]),
    session("20", 4, [item()]),
  ],
  starts: {},
  programs: {},
  records: [
    record("squat", 100, 105, "15"),
    record("squat", 105, 110, "19"),
    record("fiveKm", 1500, 1470, "20"),
    // Première valeur, puis correction à la baisse : pas des records battus.
    record("bench", null, 80, "17"),
    record("deadlift", 150, 140, "17"),
  ],
};
const PERFORMANCE = {
  bench: 80,
  squat: 110,
  deadlift: 140,
  fiveKm: "24:30",
};

async function open(page, { log = LOG, now = NOW } = {}) {
  await page.clock.setFixedTime(now);
  await seedStorage(page, {
    "luxa-fit-profile-v1": SAMPLE_PROFILE,
    "luxa-fit-performance-v1": PERFORMANCE,
    "luxa-fit-training-log-v1": log,
  });
  await page.goto("/historique.html#semaine");
  const review = page.locator("[data-week-review]");
  await expect(review).toBeVisible();
  return review;
}
const tile = (review, name) => review.locator(".coach-stat", { hasText: name });

test("la semaine terminée : séances, kilomètres et records", async ({
  page,
}) => {
  const review = await open(page);
  await expect(review.getByRole("status")).toHaveText("Du 14 au 20 décembre");
  await expect(tile(review, "Séances faites").locator("dd").first()).toHaveText(
    "3",
  );
  const run = tile(review, "Course à pied");
  await expect(run.locator("dd").first()).toHaveText("14,5 km");
  await expect(run).toContainText("d'après les distances du programme");
  await expect(run).toContainText("9,5 km de plus que la semaine d'avant");
  await expect(tile(review, "Records battus").locator("dd").first()).toHaveText(
    "2",
  );
  await expect(review).toContainText("Squat : 110 kg (+10 kg)");
  await expect(review).toContainText("5 km : 24:30 (0:30 de moins)");
  await expect(review).not.toContainText("Soulevé de terre : 140");
});

test("badge le plus proche et conseils", async ({ page }) => {
  const review = await open(page);
  // Le plus petit écart est recalculé ici à partir des seuils du site.
  const expected = await page.evaluate(() => {
    const P = window.luxaFitPerformance;
    const lifts = ["bench", "squat", "deadlift"].map((key) => {
      const value = P.getAmount(key);
      const goal = P.getRankLimits(key).find((limit) => limit.value > value);
      return (goal.value - value) / value;
    });
    const time = P.getAmount("fiveKm");
    const goal = P.getRankLimits("fiveKm").find((limit) => limit.value < time);
    return Math.min(...lifts, (time - goal.value) / time);
  });
  const badge = await page.evaluate(() => window.LuxaRankBadges.next());
  expect(badge.share).toBeCloseTo(expected);
  await expect(review).toContainText(
    `encore ${badge.gap} pour atteindre ${badge.goal}`,
  );
  await expect(review).toContainText("Tu ne suis aucun programme");
  await expect(
    review.getByRole("link", { name: "Voir les programmes" }),
  ).toHaveAttribute("href", "programmes.html#entrainement");
  await review.getByRole("link", { name: "Voir tous mes badges" }).click();
  await expect(page.locator("#badges")).toBeVisible();
});

test("conseil du programme en cours", async ({ page }) => {
  const log = {
    ...LOG,
    sessions: LOG.sessions.map((entry) => ({ ...entry, pain: true })),
    programs: {
      running: {
        since: "2026-12-14",
        settings: {},
        agenda: {
          plan: "plan-test",
          start: "2026-12-14",
          end: "2027-02-07",
          counts: [4, 4, 4, 4, 4, 4, 4, 4],
          fixed: [],
        },
      },
    },
  };
  const review = await open(page, { log });
  await expect(tile(review, "Séances faites")).toContainText(
    "4 séances au programme",
  );
  await expect(review).toContainText("Course, semaine 1 du programme");
  await expect(review).toContainText("Conseil : allège la semaine 2");
  await expect(review).toContainText("Douleur signalée");
  await expect(
    review.getByRole("link", { name: "Voir mon programme" }),
  ).toHaveAttribute("href", "course.html#programme");
});

test("changer de semaine", async ({ page }) => {
  const review = await open(page);
  const before = review.getByRole("button", { name: "Semaine d'avant" });
  const after = review.getByRole("button", { name: "Semaine d'après" });
  await after.click();
  await expect(review.getByRole("status")).toHaveText(
    "Du 21 au 27 décembre (en cours)",
  );
  await expect(after).toBeDisabled();
  await expect(before).toBeFocused();
  await before.click();
  await before.click();
  await expect(review.getByRole("status")).toContainText("Du 7 au 13");
  await expect(before).toBeDisabled();
  // Une semaine ancienne n'a ni badge ni conseil.
  await expect(review.getByRole("heading", { level: 3 })).toHaveCount(0);
});

test("le dimanche, la semaine qui se termine", async ({ page }) => {
  const review = await open(page, { now: new Date("2026-12-20T20:00:00") });
  await expect(review.getByRole("status")).toHaveText(
    "Du 14 au 20 décembre (en cours)",
  );
});

test("une course faite sans distance est signalée, jamais devinée", async ({
  page,
}) => {
  const review = await open(page, {
    log: {
      ...LOG,
      sessions: [session("15", 0, [easyRun({ target: { speed: 10 } })])],
    },
  });
  const run = tile(review, "Course à pied");
  await expect(run.locator("dd").first()).toHaveText("0 km");
  await expect(run).toContainText("1 course sans distance");
});

test("sans aucune donnée : le bilan reste lisible", async ({ page }) => {
  await page.goto("/historique.html#semaine");
  const review = page.locator("[data-week-review]");
  await expect(review.getByRole("status")).toContainText("(en cours)");
  await expect(review).toContainText("Enregistre une charge ou un chrono");
});

test("courses Garmin : jamais comptées deux fois", async ({ page }) => {
  await page.addInitScript(() => {
    const run = (id, start, meters) => ({ id, start, meters, seconds: 2400 });
    window.__fakeFunctions = {
      garmin: () => ({
        data: {
          runs: [
            // La même course que la séance du 14, puis une course hors programme.
            run("2", "2026-12-17T18:00:00", 10000),
            run("1", "2026-12-14T10:00:00", 8600),
          ],
        },
      }),
    };
  });
  const review = await open(page);
  // 8,6 (montre) + 6 (programme) + 10 (montre).
  await expect(tile(review, "Course à pied").locator("dd").first()).toHaveText(
    "24,6 km",
  );
  await expect(
    review.getByRole("link", { name: "Analyser toutes mes courses" }),
  ).toHaveAttribute("href", "#courbes");
});

test("lien depuis l'accueil", async ({ page }) => {
  await page.clock.setFixedTime(NOW);
  await seedStorage(page, { "luxa-fit-training-log-v1": LOG });
  await page.goto("/index.html");
  await page
    .getByRole("link", { name: "Voir mon bilan de la semaine" })
    .click();
  await expect(page).toHaveURL(/historique(\.html)?#semaine$/);
  await expect(page.locator("[data-week-review]")).toBeVisible();
});

test.describe("accessibilité", () => {
  // axe relit les feuilles de style, ce que la politique du site refuse.
  test.use({ bypassCSP: true });
  test("la zone est accessible", async ({ page }) => {
    const review = await open(page);
    await expect(review.locator(".week-badge")).toBeVisible();
    const { violations } = await new AxeBuilder({ page })
      .include("[data-week-review]")
      .analyze();
    expect(violations).toEqual([]);
  });
});

test.describe("mise en page", () => {
  test.use({ realFonts: true });

  test("rien ne déborde", async ({ page }) => {
    const review = await open(page);
    await expect(review.locator(".week-badge")).toBeVisible();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      ),
    ).toBeLessThanOrEqual(0);
  });
});
