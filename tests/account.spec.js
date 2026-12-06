import { test, expect } from "./fixtures.js";

test.describe("Compte : sans Supabase configuré", () => {
  test("la page explique que le site fonctionne sans compte", async ({
    page,
  }) => {
    await page.goto("/compte.html");
    await expect(
      page.locator('[data-account-view="unconfigured"]'),
    ).toBeVisible();
    await expect(page.locator('[data-account-view="signed-out"]')).toBeHidden();
    // L'en-tête reste sur « Mon compte » (pas de connexion possible).
    await expect(page.locator("[data-account-label]")).toHaveText("Mon compte");
  });
});

test.describe("Compte : avec un faux SDK Supabase (aucun réseau)", () => {
  test.use({ supabaseMode: "fake" });

  test.beforeEach(async ({ page }) => {
    await page.goto("/compte.html");
    await expect(
      page.locator('[data-account-view="signed-out"]'),
    ).toBeVisible();
  });

  test("affiche le formulaire de connexion et l'état déconnecté", async ({
    page,
  }) => {
    await expect(page.locator("[data-account-label]")).toHaveText("Connexion");
    await expect(
      page.getByRole("tab", { name: "Se connecter" }),
    ).toHaveAttribute("aria-selected", "true");
    // Le SDK factice a bien été utilisé, avec l'URL de test.
    const calls = await page.evaluate(() => window.__fakeSupabaseCalls);
    expect(calls[0]).toEqual([
      "createClient",
      "https://luxa-test.invalid",
      "sb_publishable_test",
    ]);
  });

  test("les onglets se pilotent à la souris et au clavier", async ({
    page,
  }) => {
    const signin = page.getByRole("tab", { name: "Se connecter" });
    const signup = page.getByRole("tab", { name: "Créer un compte" });

    await signup.click();
    await expect(signup).toHaveAttribute("aria-selected", "true");
    await expect(page.locator('[data-auth-form="signup"]')).toBeVisible();
    await expect(page.locator('[data-auth-form="signin"]')).toBeHidden();
    // Le clic place le focus dans le premier champ du formulaire.
    await expect(
      page.locator('[data-auth-form="signup"] input').first(),
    ).toBeFocused();

    // Navigation au clavier depuis la liste d'onglets.
    await signup.focus();
    await page.keyboard.press("ArrowLeft");
    await expect(signin).toBeFocused();
    await expect(signin).toHaveAttribute("aria-selected", "true");
    await expect(page.locator('[data-auth-form="signin"]')).toBeVisible();

    // Le focus reste sur les onglets : on peut enchaîner les flèches.
    await page.keyboard.press("ArrowRight");
    await expect(signup).toBeFocused();
    await expect(signup).toHaveAttribute("aria-selected", "true");
  });

  test("un mauvais mot de passe affiche une erreur en français", async ({
    page,
  }) => {
    const form = page.locator('[data-auth-form="signin"]');
    await form.getByLabel("E-mail").fill("athlete@example.com");
    await form.locator('input[name="password"]').fill("mauvais-mdp");
    await form.getByRole("button", { name: /Se connecter/ }).click();

    await expect(page.locator("[data-auth-status]")).toHaveText(
      "E-mail ou mot de passe incorrect.",
    );
    await expect(page.locator("[data-auth-status]")).toHaveAttribute(
      "data-state",
      "error",
    );
  });

  test("le formulaire refuse un mot de passe trop court sans appeler le serveur", async ({
    page,
  }) => {
    const form = page.locator('[data-auth-form="signin"]');
    await form.getByLabel("E-mail").fill("athlete@example.com");
    await form.locator('input[name="password"]').fill("court");
    await form.getByRole("button", { name: /Se connecter/ }).click();

    const calls = await page.evaluate(() =>
      window.__fakeSupabaseCalls.map(([name]) => name),
    );
    expect(calls).not.toContain("signInWithPassword");
  });

  test("le bouton afficher / masquer le mot de passe fonctionne", async ({
    page,
  }) => {
    const form = page.locator('[data-auth-form="signin"]');
    const password = form.locator('input[name="password"]');
    await expect(password).toHaveAttribute("type", "password");
    await form
      .getByRole("button", { name: "Afficher le mot de passe" })
      .click();
    await expect(password).toHaveAttribute("type", "text");
    await form.getByRole("button", { name: "Masquer le mot de passe" }).click();
    await expect(password).toHaveAttribute("type", "password");
  });
});
