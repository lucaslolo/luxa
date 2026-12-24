// Historique des courses HYROX (js/hyrox-races.js) : toutes sont gardées, les
// badges viennent de la plus rapide de la catégorie.
import { expect, openHyroxSite, test } from "./fixtures.js";

test.use({ supabaseMode: "member" });

const STATIONS =
  "SkiErg,Sled Push,Sled Pull,Burpee Broad Jump,Row,Farmers Carry,Sandbag Lunges,Wall Balls".split(
    ",",
  );
// 8 courses de `run` secondes, 8 stations de `station`, 6:00 de Roxzone.
const clock = (seconds) =>
  `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
const results = (run, station) =>
  [
    ...STATIONS.flatMap((name, index) => [
      `Running ${index + 1}\t${clock(run)}`,
      `${name}\t${clock(station)}`,
    ]),
    "Roxzone Time\t6:00",
  ].join("\n");

const seedRace = (page, chrono = 4680) =>
  page.evaluate((seconds) => {
    const race = window.luxaHyroxRaceData;
    const times = race
      .getSnapshot()
      .segments.map(({ id, kind }) => [id, kind === "run" ? 300 : 240]);
    race.updateRace(Object.fromEntries(times), 360, {
      raceId: "2026-09-17-maastricht",
    });
    window.luxaFitPerformance.saveRecord(
      "hyrox",
      `${Math.floor(seconds / 3600)}:${String(Math.floor((seconds % 3600) / 60)).padStart(2, "0")}:00`,
    );
  }, chrono);
const races = (page) =>
  page.evaluate(() =>
    window.LuxaHyroxRaces.list().map(({ isCurrent, total, race }) => ({
      isCurrent,
      total,
      raceId: race.raceId,
      skiErg: race.segments.find(({ id }) => id === "skiErg").seconds,
    })),
  );
const paste = async (page, text, button) => {
  const times = page.locator("[data-hyrox-times]");
  await openHyroxSite(times);
  await times.getByLabel("Texte de mes résultats").fill(text);
  await times.getByRole("button", { name: "Lire mes temps" }).click();
  await times.getByRole("button", { name: button }).click();
};
const ADD = "Ajouter comme nouvelle course";

test.beforeEach(async ({ page }) => {
  await page.goto("/dashboard.html#hyrox-performance");
  await seedRace(page);
});

test("une course plus rapide prend la place de l'ancienne, qui reste gardée", async ({
  page,
}) => {
  // Total plus court (1:16:40), mais stations plus lentes.
  await paste(page, results(280, 250), ADD);
  expect(await races(page)).toEqual([
    { isCurrent: true, total: 4600, raceId: null, skiErg: 250 },
    {
      isCurrent: false,
      total: 4680,
      raceId: "2026-09-17-maastricht",
      skiErg: 240,
    },
  ]);
  await expect(page.locator('input[name="hyrox"]')).toHaveValue("1:16:40");
  const list = page.getByLabel("Course affichée");
  await expect(list.locator("option")).toHaveCount(2);
  await expect(list.locator("option").nth(1)).toContainText("Maastricht");

  // L'ancienne se corrige sans toucher à celle des badges.
  await list.selectOption({ index: 1 });
  await expect(page.locator("[data-hyrox-total-check]")).toContainText(
    "une autre est plus rapide",
  );
  await page.getByLabel("Pénalité").fill("20");
  expect(
    await page.evaluate(() =>
      window.LuxaHyroxRaces.list().map(({ race }) => race.penaltySeconds),
    ),
  ).toEqual([0, 20]);

  // Tout revient du compte après rechargement.
  await page.reload();
  expect(await races(page)).toHaveLength(2);
});

test("une course plus lente est gardée et ne change ni les badges ni le chrono", async ({
  page,
}) => {
  await paste(page, results(360, 200), ADD);
  const [best, other] = await races(page);
  expect(best).toMatchObject({ isCurrent: true, total: 4680, skiErg: 240 });
  expect(other).toMatchObject({ isCurrent: false, total: 4840, skiErg: 200 });
});

test("les badges de station suivent la course la plus rapide, même en baisse", async ({
  page,
}) => {
  const badges = async () => {
    await page.goto("/historique.html#badges");
    const text = await page
      .locator("#badges details")
      .filter({ has: page.locator("summary", { hasText: "SkiErg" }) })
      .last()
      .locator("summary")
      .innerText();
    return Number(text.match(/(\d) sur 7/)[1]);
  };
  const before = await badges();
  await page.goto("/dashboard.html#hyrox-performance");
  await paste(page, results(200, 330), ADD);
  expect(await badges()).toBeLessThan(before);
});

test("corriger la course affichée n'en crée pas une autre", async ({
  page,
}) => {
  await paste(page, results(290, 240), "Corriger la course affichée");
  expect(await races(page)).toEqual([
    {
      isCurrent: true,
      total: 4600,
      raceId: "2026-09-17-maastricht",
      skiErg: 240,
    },
  ]);
});

test("ajouter à la main : la course n'existe qu'à partir de son premier temps", async ({
  page,
}) => {
  await page.getByRole("button", { name: "Ajouter une course" }).click();
  await expect(page.getByLabel("Course affichée")).toHaveValue("");
  expect(await races(page)).toHaveLength(1);
  await page.locator('input[data-hyrox-time-id="skiErg"]').evaluate((input) => {
    input.value = "4:05";
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  expect(await races(page)).toMatchObject([
    { isCurrent: true, total: 4680, skiErg: 240 },
    { isCurrent: false, total: null, skiErg: 245 },
  ]);
});

test("une course en duo ne remplace jamais une course en solo", async ({
  page,
}) => {
  await page.evaluate(() => {
    const editor = window.LuxaHyroxRaces.open(null);
    const { profile, segments } = editor.getSnapshot();
    editor.updateSegment("run1", 200);
    editor.updateProfile({ ...profile, format: "doubles" });
    editor.updateRace(
      Object.fromEntries(segments.map(({ id }) => [id, 200])),
      200,
    );
  });
  expect(await races(page)).toMatchObject([
    { isCurrent: true, total: 4680 },
    { isCurrent: false, total: 3400 },
  ]);
});

test("Mon compte montre chaque course et supprimer celle des badges fait revenir l'autre", async ({
  page,
}) => {
  await paste(page, results(280, 250), ADD);
  await page.evaluate(() => window.LuxaAccount.syncNow());
  await page.goto("/compte.html#performances");
  const details = page.locator("[data-history] .perf-race");
  await expect(details).toHaveCount(2);
  const best = page
    .locator("[data-history] .perf-entry")
    .filter({ hasText: "Cette course compte pour tes badges" });
  page.once("dialog", (dialog) => dialog.accept());
  await best.getByRole("button", { name: /Supprimer/ }).click();
  await expect(details).toHaveCount(1);
  expect(await races(page)).toMatchObject([
    { isCurrent: true, total: 4680, raceId: "2026-09-17-maastricht" },
  ]);
});
