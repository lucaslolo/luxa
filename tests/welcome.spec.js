import AxeBuilder from "@axe-core/playwright";
import { test, expect, seedStorage, SAMPLE_PROFILE } from "./fixtures.js";

// Accueil d'un nouveau membre : bienvenue, visite guidée, premiers badges
// (js/welcome.js).
const PERFORMANCE = "luxa-fit-performance-v1";
const RECORDS = {
  bench: 100,
  squat: 140,
  deadlift: 180,
  fiveKm: "22:30",
  hyrox: "1:25:00",
};
const PAGES = [
  "Accueil",
  "Programmes",
  "Progression",
  "Classements",
  "Mes données",
  "Mon compte",
];

const welcome = (page) =>
  page.getByRole("heading", { name: "Bienvenue dans le programme LUXA" });
const tourStep = (page) => page.getByText(/^Visite guidée/);
const click = (page, name) => page.getByRole("button", { name }).click();
const seen = (page) =>
  page.evaluate(() => Boolean(window.LuxaTrainingLog.acks()["visite-guidee"]));
/** Quitte le questionnaire : la visite guidée s'ouvre. */
const leaveQuestionnaire = (page) =>
  page.getByRole("link", { name: "Terminer plus tard" }).click();

test.use({ supabaseMode: "member" });

test("après l'inscription : bienvenue, une seule fois", async ({ page }) => {
  await page.goto("/compte.html#access_token=x&type=signup");
  await expect(welcome(page)).toBeVisible();
  await expect(page.getByText("Ton inscription est confirmée")).toBeVisible();
  await click(page, "C'est parti");
  await expect(welcome(page)).toBeHidden();
  await expect(page.locator("[data-questionnaire-step]")).toHaveText(/Étape 1/);
  await page.reload();
  await expect(page.locator("[data-questionnaire-step]")).toHaveText(/Étape 1/);
  await expect(welcome(page)).toBeHidden();
});

test("la visite présente chaque page, puis débloque les badges", async ({
  page,
}) => {
  test.slow();
  await seedStorage(page, { [PERFORMANCE]: RECORDS });
  await page.goto("/dashboard.html?questionnaire");
  await leaveQuestionnaire(page);
  for (const [index, name] of PAGES.entries()) {
    await expect(tourStep(page)).toHaveText(
      `Visite guidée · ${index + 1} sur 7`,
    );
    await expect(page.getByRole("heading", { name })).toBeFocused();
    await click(page, "Suivant");
  }
  await expect(
    page.getByRole("heading", { name: "Tes premiers badges" }),
  ).toBeFocused();
  await expect(page.getByText("À débloquer")).toHaveCount(3);
  await click(page, "Débloquer mes badges");
  // Force, Course et HYROX, l'un après l'autre.
  const shown = [];
  for (let index = 0; index < 3; index += 1) {
    const show = page.locator(".rank-show");
    shown.push(await show.locator(".rank-show-label").textContent());
    await show.locator("canvas").click({ position: { x: 20, y: 300 } });
    await show.getByRole("button", { name: "Continuer" }).click();
  }
  expect(shown.sort()).toEqual([
    "Premier badge · Course",
    "Premier badge · Force",
    "Premier badge · HYROX",
  ]);
  await expect(page.getByText(/^Bravo/)).toBeVisible();
  await expect(page.getByText("À débloquer")).toHaveCount(0);
  await click(page, "C'est parti");
  await page.waitForURL(/\/(index\.html)?$/);
  expect(await seen(page)).toBe(true);

  // Une seule fois : quitter à nouveau le questionnaire ne la rejoue pas.
  await page.goto("/dashboard.html?questionnaire");
  await leaveQuestionnaire(page);
  await page.waitForURL(/\/(index\.html)?$/);
});

test("passer la visite mène aux badges, un mouvement seul a le sien", async ({
  page,
}) => {
  await seedStorage(page, { [PERFORMANCE]: { squat: 140 } });
  await page.goto("/dashboard.html?questionnaire");
  await leaveQuestionnaire(page);
  await click(page, "Passer la visite");
  await expect(page.locator(".tour-badge")).toHaveText([/Squat/]);
  await click(page, "Fermer");
  await page.waitForURL(/\/(index\.html)?$/);
});

test("sans performance : un badge à gagner, rien à débloquer", async ({
  page,
}) => {
  await page.goto("/dashboard.html?questionnaire");
  await leaveQuestionnaire(page);
  for (const name of PAGES) {
    await expect(page.getByRole("heading", { name })).toBeFocused();
    await click(page, "Suivant");
  }
  await expect(
    page.getByRole("heading", { name: "Ton premier badge" }),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: /Débloquer/ })).toHaveCount(0);
  await click(page, "Retour");
  await expect(page.getByRole("heading", { name: "Mon compte" })).toBeFocused();
  // Rien à débloquer : passer ferme la visite.
  await click(page, "Passer la visite");
  await page.waitForURL(/\/(index\.html)?$/);
});

test("la page Compte permet de revoir la visite", async ({ page }) => {
  await seedStorage(page, { "luxa-fit-profile-v1": SAMPLE_PROFILE });
  await page.goto("/compte.html");
  await page.getByRole("link", { name: "Revoir la visite guidée" }).click();
  await expect(tourStep(page)).toHaveText("Visite guidée · 1 sur 7");
  await page.keyboard.press("Escape");
  await page.waitForURL(/\/(index\.html)?$/);
});

test("Mes données n'ouvre jamais la visite d'elle-même", async ({ page }) => {
  await page.goto("/dashboard.html");
  await expect(page.locator("[data-profile-form]")).toBeVisible();
  await expect(tourStep(page)).toHaveCount(0);
  await expect(welcome(page)).toHaveCount(0);
});

test.describe("Mise en page", () => {
  test.use({ realFonts: true });

  test("chaque étape tient dans l'écran", async ({ page }) => {
    // Pas d'animation d'apparition : la mesure porte sur l'état final.
    await page.emulateMedia({ reducedMotion: "reduce" });
    await seedStorage(page, { [PERFORMANCE]: RECORDS });
    await page.addInitScript(() => sessionStorage.setItem("luxa-welcome", "1"));
    await page.goto("/dashboard.html?questionnaire");
    const fits = (selector) =>
      page
        .locator(selector)
        .evaluate(
          (node) =>
            node.scrollWidth <= node.clientWidth &&
            node.scrollHeight <= node.clientHeight,
        );
    await expect(welcome(page)).toBeVisible();
    expect(await fits(".welcome-body")).toBe(true);
    await click(page, "C'est parti");
    await leaveQuestionnaire(page);
    for (let index = 0; index < 7; index += 1) {
      // Aucun dessin coupé.
      expect(await fits(".tour-screen")).toBe(true);
      expect(await fits(".tour-body")).toBe(true);
      expect(await fits(".tour-actions")).toBe(true);
      if (index < 6) await click(page, "Suivant");
    }
  });
});

test.describe("Accessibilité", () => {
  // Mêmes réglages que accessibility.spec.js.
  test.use({ bypassCSP: true });

  test("bienvenue, page et badges : aucun défaut", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await seedStorage(page, { [PERFORMANCE]: RECORDS });
    await page.addInitScript(() => sessionStorage.setItem("luxa-welcome", "1"));
    await page.goto("/dashboard.html?questionnaire");
    const audit = async (selector) => {
      const { violations } = await new AxeBuilder({ page })
        .include(selector)
        .analyze();
      expect(violations).toEqual([]);
    };
    await audit(".welcome");
    await click(page, "C'est parti");
    await leaveQuestionnaire(page);
    await audit(".tour");
    await click(page, "Passer la visite");
    await audit(".tour");
  });
});

test.describe("Visiteur", () => {
  test.use({ supabaseMode: "fake" });

  test("l'adresse de la visite ne montre rien sans compte", async ({
    page,
  }) => {
    await page.goto("/dashboard.html?visite");
    await expect(page.locator("[data-account-gate]")).toBeVisible();
    await expect(tourStep(page)).toHaveCount(0);
  });
});
