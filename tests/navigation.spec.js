import { test, expect, PAGES } from "./fixtures.js";

test.describe("Pages et navigation", () => {
  for (const { path, title } of PAGES) {
    test(`${path} se charge sans erreur`, async ({ page }) => {
      const response = await page.goto(path);
      expect(response.status()).toBe(200);
      await expect(page).toHaveTitle(title);
      await expect(page).toHaveTitle(/LUXA FIT/);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await expect(page.getByRole("banner")).toBeVisible();
      await expect(page.locator("html")).toHaveAttribute("lang", "fr");
    });
  }

  test("une adresse inconnue affiche la page 404", async ({ page }) => {
    // Le navigateur journalise lui-même le statut 404 du document : attendu ici.
    test.info().annotations.push({ type: "expected-404" });
    const response = await page.goto("/cette-page-n-existe-pas");
    expect(response.status()).toBe(404);
    await expect(page).toHaveTitle(/Page introuvable/);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  });

  test("la navigation principale mène aux pages du site", async ({
    page,
    isMobile,
  }) => {
    // Quatre rubriques, identiques pour le visiteur et le membre.
    const targets = [
      { name: "Entraînement", url: /training\.html$/ },
      { name: "Nutrition", url: /nutrition\.html$/ },
      { name: "Mentalité", url: /mentalite\.html$/ },
    ];
    for (const { name, url } of targets) {
      await page.goto("/index.html");
      if (isMobile) {
        await page.getByRole("button", { name: "Ouvrir le menu" }).click();
      }
      // En mobile, une flèche décorative précède le libellé (« → HYROX »).
      const link = page
        .locator(".nav")
        .getByRole("link", { name: new RegExp(`${name}$`) });
      await link.click();
      await expect(page).toHaveURL(url);
      // Le menu mobile est refermé (donc masqué) sur la nouvelle page.
      await expect(
        page.locator(".nav").getByRole("link", {
          name: new RegExp(`${name}$`),
          includeHidden: true,
        }),
      ).toHaveAttribute("aria-current", "page");
    }
  });

  test("un programme d'entraînement est marqué dans la rubrique Entraînement", async ({
    page,
  }) => {
    await page.goto("/physique.html");
    await expect(
      page.locator(".nav").getByRole("link", {
        name: /Entraînement$/,
        includeHidden: true,
      }),
    ).toHaveAttribute("aria-current", "true");
  });

  test("le lien « Mon compte » de l'en-tête ouvre la page Compte", async ({
    page,
  }) => {
    await page.goto("/index.html");
    await page
      .getByRole("banner")
      .getByRole("link", { name: "Mon compte" })
      .click();
    await expect(page).toHaveURL(/compte\.html$/);
  });

  test("le lien d'évitement donne le focus au contenu", async ({ page }) => {
    await page.goto("/dashboard.html");
    const skip = page.getByRole("link", { name: "Aller au contenu" });
    // Premier élément atteignable au clavier.
    const firstFocusable = await page.evaluate(
      () =>
        document.querySelector(
          'a[href], button, input, select, textarea, [tabindex]:not([tabindex="-1"])',
        )?.textContent,
    );
    expect(firstFocusable?.trim()).toBe("Aller au contenu");
    // Safari ne parcourt pas les liens avec Tab par défaut : focus direct.
    await skip.focus();
    await page.keyboard.press("Enter");
    await expect(page.locator("main")).toBeFocused();
  });
});

test.describe("Écran d'intro", () => {
  test.use({ skipIntro: false });

  test("l'intro disparaît puis n'est plus rejouée dans la session", async ({
    page,
  }) => {
    await page.goto("/index.html");
    const loader = page.locator("#loader");
    await expect(loader).toHaveClass(/done/, { timeout: 5_000 });
    expect(
      await page.evaluate(() => sessionStorage.getItem("luxa-intro-seen")),
    ).toBe("1");

    await page.reload();
    await expect(page.locator("html")).toHaveClass(/intro-seen/);
  });
});
