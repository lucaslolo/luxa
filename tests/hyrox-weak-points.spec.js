import { test, expect, inDays, seedStorage } from "./fixtures.js";

// Analyse des points faibles (bas de la page HYROX) : elle part des temps de
// course et évolue avec les temps notés après les séances.
test.use({ supabaseMode: "member" });

const LOG = "luxa-fit-training-log-v1";
const RACE = "luxa-fit-hyrox-race-v1";
const RACE_DAY = inDays(-60);
const TIMES = {
  run1: 300,
  skiErg: 260,
  run2: 364,
  sledPush: 240,
  run3: 311,
  sledPull: 368,
  run4: 323,
  burpees: 491,
  run5: 312,
  row: 278,
  run6: 310,
  farmersCarry: 130,
  run7: 309,
  sandbagLunges: 296,
  run8: 344,
  wallBalls: 440,
};
const race = (times = TIMES) => ({
  version: 1,
  profile: {
    format: "solo",
    division: "open",
    gender: "men",
    ageGroup: "16-24",
  },
  segments: Object.entries(times).map(([id, seconds]) => ({ id, seconds })),
  runTotalSeconds: 2573,
  roxzoneSeconds: 505,
  bestRunSeconds: 300,
  penaltySeconds: 0,
  raceId: `${RACE_DAY}-essai`,
});

// Quarts de station : 95 s par quart = 400 s pour la station complète.
const station = (key, seconds) => ({
  key: `station-${key}`,
  label: `${key} · 3 × 20 m en 1:13`,
  kind: "time",
  done: true,
  target: { seconds: 73 },
  actual: { seconds },
});
const run = (key, ratio) => ({
  key,
  label: "VMA · 4 × 1000 m",
  kind: "run",
  done: true,
  target: { speed: 10 },
  actual: { speed: 10 * ratio },
});
const session = (day, date, items) => ({
  id: `hybrid|essai|0|${day}`,
  program: "hybrid",
  plan: "essai",
  week: 0,
  day,
  title: "Essai",
  date: `${date}T10:00:00.000Z`,
  items,
});

async function open(page, sessions, raceData = race()) {
  await seedStorage(page, {
    ...(raceData ? { [RACE]: raceData } : {}),
    [LOG]: { format: 3, sessions, starts: {}, programs: {} },
  });
  await page.goto("/hyrox.html");
}
const card = (page, key) => page.locator(`[data-hyrox-analysis-card="${key}"]`);

test("sans séance notée : temps de course, et la marche à suivre", async ({
  page,
}) => {
  await open(page, []);
  await expect(page.locator("[data-hyrox-analysis-basis]")).toContainText(
    "note le temps de tes stations",
  );
  await expect(card(page, "primary")).toContainText(
    "80m Burpee Broad Jump : 08:11 vs moyenne 05:36",
  );
  await expect(card(page, "running")).toHaveClass(/is-critical/);
  await expect(card(page, "running")).not.toContainText("À l'entraînement");
});

test("chaque temps noté pèse un quart, et la priorité change", async ({
  page,
}) => {
  // 38 s par quart de station : 160 s pour la station complète.
  const day = (index) =>
    session(index, inDays(-10 + index), [station("burpees", 38)]);
  await open(page, [day(0)]);
  // 491 × 3/4 + 160 / 4 = 408 s.
  await expect(card(page, "primary")).toContainText(
    "80m Burpee Broad Jump : ≈ 06:48",
  );
  await expect(card(page, "primary")).toContainText("Course : 08:11");
  await expect(card(page, "positive")).toContainText(
    "Plus gros progrès : Burpee Broad Jump, de 08:11 en course à un niveau actuel de ≈ 06:48",
  );

  // Trois temps : 491 / 4 + 160 × 3/4 = 243 s, sous la moyenne.
  await page.evaluate(
    ([key, sessions]) => {
      const log = JSON.parse(localStorage.getItem(key));
      localStorage.setItem(key, JSON.stringify({ ...log, sessions }));
      window.dispatchEvent(new StorageEvent("storage", { key }));
    },
    [LOG, [day(0), day(1), day(2)]],
  );
  await expect(card(page, "primary")).toContainText("Sled Pull");
  await expect(card(page, "positive")).toContainText("≈ 04:03");
  // Le tableau garde le temps de course.
  await page.getByText("Voir chaque temps").click();
  await expect(
    page.getByRole("row", { name: /Burpee Broad Jump/ }),
  ).toContainText("08:11");
});

test("les séances d'avant la course ne comptent pas", async ({ page }) => {
  await open(page, [
    session(0, inDays(-61), [station("burpees", 38), run("hybrid-vma", 1.1)]),
  ]);
  await expect(card(page, "primary")).toContainText(
    "80m Burpee Broad Jump : 08:11",
  );
  await expect(card(page, "running")).not.toContainText("À l'entraînement");
});

test("course : allures tenues à l'entraînement, footings exclus", async ({
  page,
}) => {
  await open(page, [
    session(0, inDays(-3), [run("hybrid-vma", 1.04)]),
    session(2, inDays(-2), [run("hybrid-threshold", 1.02)]),
    session(4, inDays(-1), [run("hybrid-tuesday-easy", 0.5)]),
  ]);
  await expect(card(page, "running")).toContainText(
    "tes 2 dernières séances rapides sont en moyenne 3 % plus rapides que prévu",
  );
  await expect(card(page, "running")).toHaveClass(/is-warning/);
});

test("sans temps de course : l'analyse part des séances", async ({ page }) => {
  await open(page, [session(0, inDays(-1), [station("burpees", 95)])], null);
  await expect(page.locator("[data-hyrox-analysis]")).toBeVisible();
  await expect(card(page, "primary")).toContainText(
    "80m Burpee Broad Jump : ≈ 06:40",
  );
  await expect(card(page, "primary")).toContainText("D'après tes séances");
});
