// « Mes dernières performances » (page Compte) : une fiche par enregistrement,
// suppression d'une ligne et détail de la course HYROX.
import { expect, test } from "./fixtures.js";

test.use({ supabaseMode: "member" });

const row = (id, on, values) => ({
  id,
  user_id: "member-1",
  recorded_at: `${on}T10:00:00.000000+00:00`,
  bench_kg: null,
  squat_kg: null,
  deadlift_kg: null,
  five_km_seconds: null,
  ten_km_seconds: null,
  half_marathon_seconds: null,
  marathon_seconds: null,
  hyrox_seconds: null,
  ...values,
});
const lines = (page) => page.locator("[data-history] .perf-entry");
const seed = (page, rows) =>
  page.evaluate((entries) => {
    window.__fakeSupabaseTables.performance_history = entries;
    return window.LuxaAccount.syncNow();
  }, rows);
const kept = (page) =>
  page.evaluate(() =>
    window.__fakeSupabaseTables.performance_history.map(({ id }) => id),
  );
const answer = (page, choice) =>
  page.once("dialog", (dialog) => dialog[choice]());

// 8 courses de 5:00, 8 stations de 4:00, 6:00 de Roxzone : 1:18:00.
const TOTAL = 4680;
const saveRace = (page) =>
  page.evaluate(() => {
    const race = window.luxaHyroxRaceData;
    const times = race
      .getSnapshot()
      .segments.map(({ id, kind }) => [id, kind === "run" ? 300 : 240]);
    race.updateRace(Object.fromEntries(times), 360, { penaltySeconds: 15 });
    // Lieu choisi dans Mes données.
    const saved = JSON.parse(localStorage.getItem(race.storageKey));
    saved.raceId = "2026-09-17-maastricht";
    localStorage.setItem(race.storageKey, JSON.stringify(saved));
    race.reload();
    window.dispatchEvent(new CustomEvent("luxafit:hyroxchange"));
    return window.LuxaAccount.syncNow();
  });

test.beforeEach(async ({ page }) => {
  await page.goto("/compte.html");
  await expect(page.locator("[data-history]")).toContainText(
    "Aucune performance",
  );
});

test("chaque ligne montre seulement ce qui a changé, et de combien", async ({
  page,
}) => {
  await seed(page, [
    row(3, "2026-12-20", { squat_kg: 110, five_km_seconds: 1280 }),
    row(2, "2026-12-10", { squat_kg: 100, five_km_seconds: 1300 }),
    row(1, "2026-12-01", { squat_kg: 100 }),
  ]);
  await expect(lines(page)).toHaveCount(3);
  await expect(lines(page).nth(0)).toContainText("+10 kg");
  await expect(lines(page).nth(0)).toContainText("−0:20");
  await expect(lines(page).nth(1)).toContainText("21:40");
  await expect(lines(page).nth(1)).not.toContainText("Squat");
  await expect(lines(page).nth(2)).toContainText("100 kg");
});

test("une ligne se supprime après confirmation, sans toucher aux autres ni aux records", async ({
  page,
}) => {
  await seed(page, [
    row(2, "2026-12-10", { squat_kg: 1100 }),
    row(1, "2026-12-01", { squat_kg: 100 }),
  ]);
  const button = lines(page)
    .nth(0)
    .getByRole("button", { name: /Supprimer la ligne/ });

  answer(page, "dismiss");
  await button.click();
  expect(await kept(page)).toEqual([2, 1]);

  answer(page, "accept");
  await button.click();
  await expect(page.locator("[data-history-status]")).toHaveText(
    "Ligne supprimée.",
  );
  await expect(lines(page)).toHaveCount(1);
  expect(await kept(page)).toEqual([1]);
  const calls = await page.evaluate(() => window.__fakeSupabaseCalls);
  expect(calls).not.toContainEqual(["delete", "performances"]);
});

test("suppression refusée par le serveur : la ligne reste et le message le dit", async ({
  page,
}) => {
  await seed(page, [row(1, "2026-12-01", { squat_kg: 100 })]);
  await page.evaluate(() => {
    window.__fakeSupabaseFail = { performance_history: "Failed to fetch" };
  });
  answer(page, "accept");
  await lines(page)
    .getByRole("button", { name: /Supprimer/ })
    .click();
  await expect(page.locator("[data-history-status]")).toContainText(
    "n'a pas pu être supprimée",
  );
  await expect(lines(page)).toHaveCount(1);
});

test("course HYROX : lieu, temps et pénalité sous le chrono correspondant", async ({
  page,
}) => {
  await seed(page, [
    row(2, "2026-12-10", { hyrox_seconds: TOTAL + 10, squat_kg: 100 }),
    row(1, "2026-12-01", { hyrox_seconds: 5400, squat_kg: 100 }),
  ]);
  await saveRace(page);
  await expect(lines(page)).toHaveCount(2);
  const race = lines(page).nth(0).locator(".perf-race");
  await expect(race).toContainText("Maastricht");
  await expect(race).toContainText("17 sept. 2026");
  await expect(race).toContainText("1:18:10");
  await expect(race.locator(".perf-race-facts")).toContainText("0:15");
  await expect(race.getByRole("row")).toHaveCount(8);
  await expect(race.getByRole("row").nth(1)).toContainText("Sled Push");
  await expect(race).not.toContainText("À compléter");
  await expect(lines(page).nth(1).locator(".perf-race")).toHaveCount(0);

  // À 320 px, rien ne déborde.
  await page.setViewportSize({ width: 320, height: 640 });
  const overflow = await page
    .locator("[data-history]")
    .evaluate((box) => box.scrollWidth - box.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);

  // La ligne supprimée emporte les temps de la course, pas la catégorie.
  answer(page, "accept");
  await lines(page)
    .nth(0)
    .getByRole("button", { name: /Supprimer/ })
    .click();
  await expect(lines(page)).toHaveCount(1);
  await expect(page.locator(".perf-race")).toHaveCount(0);
  const saved = await page.evaluate(() =>
    window.luxaHyroxRaceData.getSnapshot(),
  );
  expect(saved.segments.every(({ seconds }) => seconds === null)).toBe(true);
  expect(saved.penaltySeconds).toBe(0);
  expect(saved.raceId).toBeNull();
});

test("temps HYROX saisis sans chrono : la course a sa propre ligne", async ({
  page,
}) => {
  await seed(page, [row(1, "2026-12-01", { squat_kg: 100 })]);
  await saveRace(page);
  await expect(lines(page)).toHaveCount(2);
  await expect(lines(page).nth(0)).toContainText("Course HYROX");
  await expect(lines(page).nth(0)).toContainText("Maastricht");
  await expect(lines(page).nth(0)).toContainText(
    "aucun chrono enregistré ne correspond",
  );
  await expect(
    lines(page).nth(0).getByRole("link", { name: "Ouvrir mes temps HYROX" }),
  ).toHaveAttribute("href", "dashboard.html#hyrox-performance");

  answer(page, "accept");
  await lines(page)
    .nth(0)
    .getByRole("button", { name: /Supprimer/ })
    .click();
  await expect(lines(page)).toHaveCount(1);
  expect(await kept(page)).toEqual([1]);
});
