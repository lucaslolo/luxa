import {
  test,
  expect,
  seedStorage,
  inDays,
  SAMPLE_PROFILE,
} from "./fixtures.js";

// « Mes badges » (js/rank-badges.js) : rangs obtenus et date tirée du registre
// des records, jamais inventée. Profil de 75 kg : Bronze 37,5 / 57,5 / 75 kg,
// Argent 57,5 / 75 / 95 kg, Or 75 / 102,5 / 120 kg.
const LOG_KEY = "luxa-fit-training-log-v1";
const ARGENT = { bench: 60, squat: 80, deadlift: 100 };

let count = 0;
/** Record du registre, noté le jour même sauf indication contraire. */
const record = (key, value, previous, on, noted = on) => ({
  id: `${key}|${(count += 1)}`,
  key,
  value,
  previous,
  on,
  at: new Date(
    `${noted}T12:00:${String(count % 60).padStart(2, "0")}`,
  ).toISOString(),
  source: "saisie",
});
const day = (iso) =>
  new Date(`${iso}T12:00:00`).toLocaleDateString("fr-FR", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });

async function open(page, performance, records = []) {
  await seedStorage(page, {
    "luxa-fit-profile-v1": SAMPLE_PROFILE,
    "luxa-fit-performance-v1": performance,
    [LOG_KEY]: { format: 3, sessions: [], starts: {}, programs: {}, records },
  });
  await page.goto("/dashboard.html#badges");
}
const card = (page, system) => page.locator(`[data-badge-system="${system}"]`);
const badge = (page, system, name) =>
  card(page, system)
    .getByRole("listitem")
    .filter({ hasText: new RegExp(`^${name}`) });

test.describe("Dashboard : mes badges", () => {
  test.use({ supabaseMode: "member" });

  test("sans date connue, le badge s'affiche sans date inventée", async ({
    page,
  }) => {
    await open(page, ARGENT);
    await expect(card(page, "strength")).toContainText("2 sur 7");
    // De gauche à droite, du premier rang au plus haut.
    await expect(card(page, "strength").getByRole("listitem")).toHaveText([
      /Bronze\s*Date inconnue/,
      /Argent\s*Date inconnue/,
      /Or\s*À débloquer/,
      /Elite\s*À débloquer/,
      /Champion\s*À débloquer/,
      /Chad\s*À débloquer/,
      /Ultime\s*À débloquer/,
    ]);
    await expect(card(page, "strength").locator(".is-locked")).toHaveCount(5);
    await expect(card(page, "running")).toContainText("0 sur 7");
    await expect(card(page, "running")).toContainText("premier badge");
    await expect(card(page, "running").locator(".is-locked")).toHaveCount(7);
  });

  test("un rang est daté du jour où la dernière performance requise l'a atteint", async ({
    page,
  }) => {
    await open(page, { bench: 80, squat: 105, deadlift: 125 }, [
      record("bench", 80, 60, inDays(-30)),
      record("squat", 105, 80, inDays(-20)),
      record("deadlift", 125, 100, inDays(-10)),
    ]);
    await expect(badge(page, "strength", "Or")).toContainText(
      `Obtenu le ${day(inDays(-10))}`,
    );
    await expect(badge(page, "strength", "Argent")).toContainText(
      "Date inconnue",
    );
  });

  test("une première valeur laissée à la date du jour est « enregistrée », pas « obtenue »", async ({
    page,
  }) => {
    await open(page, { fiveKm: "25:30", hyrox: "1:30:00" }, [
      record("fiveKm", 1530, null, inDays(-5)),
      record("hyrox", 5400, null, inDays(-40), inDays(-5)),
    ]);
    await expect(badge(page, "running", "Or")).toContainText(
      `Enregistré le ${day(inDays(-5))}`,
    );
    await expect(badge(page, "hyrox", "Or")).toContainText(
      `Obtenu le ${day(inDays(-40))}`,
    );
  });

  test("une nouvelle distance au bon niveau ne change pas la date du rang", async ({
    page,
  }) => {
    await open(page, { fiveKm: "25:30", tenKm: "53:00" }, [
      record("fiveKm", 1530, 1700, inDays(-50)),
      record("tenKm", 3180, null, inDays(-5)),
    ]);
    await expect(badge(page, "running", "Or")).toContainText(
      `Obtenu le ${day(inDays(-50))}`,
    );
  });

  test("une faute de frappe corrigée ne laisse ni badge ni date", async ({
    page,
  }) => {
    await open(page, { bench: 80, squat: 105, deadlift: 125 }, [
      record("squat", 105, 80, inDays(-60)),
      record("deadlift", 125, 100, inDays(-60)),
      record("bench", 800, 60, inDays(-50)),
      record("bench", 65, 800, inDays(-49)),
      record("bench", 80, 65, inDays(-10)),
    ]);
    await expect(card(page, "strength")).toContainText("3 sur 7");
    await expect(badge(page, "strength", "Or")).toContainText(
      `Obtenu le ${day(inDays(-10))}`,
    );
  });

  test("un record antidaté remplace celui noté avant lui", async ({ page }) => {
    await open(page, { hyrox: "1:30:00" }, [
      record("hyrox", 6000, null, inDays(-10)),
      record("hyrox", 5400, 6000, inDays(-90), inDays(-5)),
    ]);
    await expect(badge(page, "hyrox", "Or")).toContainText(
      `Obtenu le ${day(inDays(-90))}`,
    );
  });

  test("antidaté avant le registre, avec une autre charge sans date : inconnue", async ({
    page,
  }) => {
    await open(page, { bench: 80, squat: 105, deadlift: 125 }, [
      record("squat", 105, 80, inDays(-300), inDays(-10)),
    ]);
    await expect(badge(page, "strength", "Or")).toContainText("Date inconnue");
  });

  test("un registre qui ne mène pas à la valeur actuelle ne date rien", async ({
    page,
  }) => {
    await open(page, { hyrox: "1:30:00" }, [
      record("hyrox", 6000, null, inDays(-10)),
    ]);
    await expect(badge(page, "hyrox", "Or")).toContainText("Date inconnue");
  });

  test("un record enregistré ajoute le badge et sa date, sans recharger", async ({
    page,
  }) => {
    await open(page, { ...ARGENT, fiveKm: "15:00" });
    await expect(badge(page, "running", "Ultime")).toBeVisible();
    await expect(card(page, "running")).toContainText("7 sur 7");
    await expect(card(page, "running").locator(".is-locked")).toHaveCount(0);
    await expect(badge(page, "strength", "Or")).toContainText("À débloquer");
    await page.getByRole("link", { name: "Performances", exact: true }).click();
    const form = page.locator("[data-performance-form]");
    await form.getByLabel("Développé couché").fill("80");
    await form.getByLabel("Squat").fill("105");
    await form.getByLabel("Soulevé de terre").fill("125");
    await form.getByLabel("Date de cette performance").fill(inDays(0));
    await form
      .getByRole("button", { name: /Enregistrer mes performances/ })
      .click();
    await page.getByRole("link", { name: "Badges", exact: true }).click();
    await expect(badge(page, "strength", "Or")).toContainText(
      `Obtenu le ${day(inDays(0))}`,
    );
    await expect(badge(page, "strength", "Argent")).toContainText(
      "Date inconnue",
    );
    // Chaque badge a son image.
    const images = await page
      .locator(".badge-item .rank-logo-mark")
      .evaluateAll((marks) =>
        marks.map((mark) => getComputedStyle(mark).backgroundImage),
      );
    expect(images).toHaveLength(21);
    expect(images.every((image) => /rangs?-[\w-]+\.webp/.test(image))).toBe(
      true,
    );
  });
});

test("un visiteur ne voit pas la partie « Mes badges »", async ({ page }) => {
  await page.goto("/dashboard.html#badges");
  await expect(page.locator("#badges")).toBeHidden();
});
