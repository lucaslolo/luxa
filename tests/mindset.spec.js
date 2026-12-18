import { test, expect, seedStorage, inDays } from "./fixtures.js";

// Programme Mentalité. Refonte (R-B) : « Bientôt disponible » pour un nouveau
// programme ; un programme déjà validé reste affiché jusqu'à sa clôture.
const LOG = "luxa-fit-training-log-v1";
// Programme Mentalité déjà validé aujourd'hui, avec sa priorité.
const seedMindset = (page, priority) =>
  seedStorage(page, {
    [LOG]: {
      format: 3,
      sessions: [],
      programs: { mentalite: { since: inDays(0), settings: { priority } } },
    },
  });

const validate = (page) =>
  page.getByRole("button", { name: /Valider mon programme Mentalité/ });

test.describe("Mentalité : visiteur", () => {
  test.use({ supabaseMode: "fake" });

  test("le récit de l'auteur, sans programme", async ({ page }) => {
    await page.goto("/mentalite.html");
    await expect(page.locator('html[data-account="visitor"]')).toBeAttached();
    await expect(validate(page)).toBeHidden();
    await expect(
      page.getByRole("heading", { level: 1, name: "Ton programme Mentalité." }),
    ).toBeHidden();
  });
});

test.describe("programme Mentalité", () => {
  test.use({ supabaseMode: "member" });

  test("sans programme : bientôt disponible, aucun questionnaire", async ({
    page,
  }) => {
    await page.goto("/mentalite.html");
    await expect(page.locator('html[data-account="member"]')).toBeAttached();
    const section = page.locator("#programme");
    await expect(section.getByText("Bientôt disponible")).toBeVisible();
    await expect(validate(page)).toHaveCount(0);
    await expect(page.getByRole("radio")).toHaveCount(0);
    await expect(section.getByText(/Choisis ta priorité/)).toBeHidden();
    await expect(page.locator(".mindset-week")).toHaveCount(0);
  });

  test("programme déjà validé : le thème de sa priorité ouvre les 6 semaines", async ({
    page,
  }) => {
    await seedMindset(page, "sommeil");
    await page.goto("/mentalite.html");
    await expect(validate(page)).toHaveCount(0);
    await expect(page.getByText("Bientôt disponible")).toBeHidden();
    await expect(
      page.getByRole("heading", { level: 3, name: "Priorité : Mieux dormir" }),
    ).toBeVisible();
    // Semaine 1 = sommeil, dernière semaine = tenir sur la durée.
    const weeks = page.locator(".mindset-week");
    await expect(weeks).toHaveCount(6);
    await expect(weeks.locator("h4")).toHaveText([
      "Mieux dormir",
      "Fixer ton cap",
      "Construire tes habitudes",
      "Les jours sans",
      "Stress et récupération",
      "Tenir sur la durée",
    ]);
    await expect(
      weeks.first().getByText("Mes 3 actions de la semaine"),
    ).toBeVisible();
    await expect(weeks.first().locator(".mindset-action-list li")).toHaveCount(
      3,
    );
    const stored = await page.evaluate(
      (key) => JSON.parse(localStorage.getItem(key)),
      LOG,
    );
    expect(stored.programs.mentalite.settings).toEqual({ priority: "sommeil" });
  });

  test("valider sa semaine l'enregistre dans le journal", async ({ page }) => {
    await seedMindset(page, "sommeil");
    await page.goto("/mentalite.html");
    const week = page.locator(".mindset-week").first();
    await week.getByText("Valider ma semaine").click();
    await week.getByRole("button", { name: "Tout est réussi" }).click();
    await week.getByRole("button", { name: "Enregistrer ma semaine" }).click();
    await expect(week.getByText("Modifier ma semaine")).toBeVisible();
    await expect(
      page.getByText(/Semaine 1 sur 6 · 1 semaine validée/),
    ).toBeVisible();
    const sessions = await page.evaluate(() =>
      window.LuxaTrainingLog.list("mentalite"),
    );
    expect(sessions).toHaveLength(1);
    expect(sessions[0].items.map((item) => item.kind)).toEqual([
      "check",
      "check",
      "check",
    ]);
  });

  test("abandonner : bientôt disponible, sans questionnaire", async ({
    page,
  }) => {
    await seedMindset(page, "sommeil");
    await page.goto("/mentalite.html");
    await page.getByRole("button", { name: "Abandonner le programme" }).click();
    await page.getByRole("button", { name: "Oui, abandonner" }).click();
    await expect(page.getByText("Bientôt disponible")).toBeVisible();
    await expect(validate(page)).toHaveCount(0);
    await expect(page.locator(".mindset-week")).toHaveCount(0);
  });

  test("accueil membre : carte Mentalité avec le thème de la semaine", async ({
    page,
  }) => {
    await seedMindset(page, "stress");
    await page.goto("/index.html");
    const card = page.locator('[data-member-program="mentalite"]');
    await expect(card).toContainText("Cette semaine : Stress et récupération");
    await expect(card).toContainText("0 semaine validée sur 6");
    await expect(
      card.getByRole("link", { name: /Voir ma semaine/ }),
    ).toHaveAttribute("href", "mentalite.html#programme");
  });
});
