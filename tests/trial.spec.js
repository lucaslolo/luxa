import { test, expect } from "./fixtures.js";

// Accueil visiteur : essai sans compte (js/program-trial.js).
test.use({ supabaseMode: "fake" });

test.beforeEach(async ({ page }) => {
  await page.goto("/index.html");
  await expect(page.locator('html[data-account="visitor"]')).toBeAttached();
});

for (const [approach, sessions, equipment] of [
  ["Prendre du muscle", 3, "salle"],
  ["Devenir plus fort", 4, "halteres"],
  ["Les deux", 2, "maison"],
]) {
  test(`${approach}, ${sessions} séances, ${equipment} : première semaine affichée, rien d'enregistré`, async ({
    page,
  }) => {
    const before = await page.evaluate(() => JSON.stringify(localStorage));
    const trial = page.locator("#essai");
    const results = trial.locator("[data-trial-results]");
    await expect(results).toBeHidden();
    await trial.getByRole("radio", { name: approach }).check();
    await trial
      .getByLabel("Séances par semaine")
      .selectOption(String(sessions));
    await trial.getByLabel("Matériel").selectOption(equipment);
    await trial
      .getByRole("button", { name: "Voir ma première semaine" })
      .click();
    await expect(
      results.getByRole("heading", { name: "Ta première semaine" }),
    ).toBeFocused();
    await expect(results.getByRole("article")).toHaveCount(sessions);
    for (const card of await results.getByRole("article").all())
      expect(await card.getByRole("listitem").count()).toBeGreaterThan(1);
    // Débutant sans record : jamais de charge proposée.
    await expect(results).not.toContainText(/\d kg/);
    await expect(results).not.toContainText(/undefined|NaN|null/);
    await expect(
      results.getByRole("link", { name: "Créer mon compte gratuit" }),
    ).toHaveAttribute("href", "compte.html#inscription");
    expect(await page.evaluate(() => JSON.stringify(localStorage))).toBe(
      before,
    );
  });
}

test.describe("mise en page", () => {
  test.use({ realFonts: true });
  test("à 320 px, l'essai ne déborde pas", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await page
      .getByRole("button", { name: "Voir ma première semaine" })
      .click();
    await expect(page.locator("[data-trial-results]")).toBeVisible();
    expect(
      await page.evaluate(
        () =>
          document.documentElement.scrollWidth -
          document.documentElement.clientWidth,
      ),
    ).toBeLessThanOrEqual(0);
  });
});
