import { test, expect, seedStorage, signOut, PAGES } from "./fixtures.js";

// Deux univers : le visiteur découvre celui de l'auteur ([data-visitor-only]),
// le membre ne voit que le sien ([data-requires-account]).

const MEMBER = 'html[data-account="member"]';
const VISITOR = 'html[data-account="visitor"]';
const navLink = (page, name) =>
  page
    .locator(".nav")
    .getByRole("link", { name: new RegExp(`${name}$`), includeHidden: true });

test.describe("Univers visiteur", () => {
  test.use({ supabaseMode: "fake" });

  test("visiteur : la navigation montre l'univers de l'auteur", async ({
    page,
    isMobile,
  }) => {
    await page.goto("/index.html");
    await expect(page.locator(VISITOR)).toBeAttached();
    if (isMobile) {
      await page.getByRole("button", { name: "Ouvrir le menu" }).click();
    }
    // Les rubriques de l'auteur et le classement, ouvert à tous ; aucun autre lien
    // du menu membre.
    for (const name of [
      "Accueil",
      "Entraînement",
      "Nutrition",
      "Mentalité",
      "Classements",
    ]) {
      await expect(navLink(page, name)).toBeVisible();
    }
    for (const name of ["Programmes", "Progression", "Mes données"]) {
      await expect(navLink(page, name)).toBeHidden();
    }
    // Aucune vitrine sur l'accueil : rien n'y est réservé aux membres.
    await expect(page.locator("[data-account-gate]")).toHaveCount(0);
  });

  test("pied de page visiteur : l'univers de l'auteur", async ({ page }) => {
    await page.goto("/index.html");
    await expect(page.locator(VISITOR)).toBeAttached();
    const brand = page.locator(".footer-brand");
    await expect(brand).not.toContainText("Journal d'un athlète hybride");
    await expect(
      brand.getByText(/de débutant à athlète hybride/),
    ).toBeVisible();
    await expect(brand.getByText("Ton espace LUXA FIT")).toBeHidden();
  });

  test("indice périmé : une session absente rend l'univers de l'auteur", async ({
    page,
  }) => {
    await seedStorage(page, { "luxa-fit-sync-meta-v1": { owner: "member-1" } });
    await page.goto("/index.html");
    await expect(page.locator(VISITOR)).toBeAttached();
    await expect(page.locator("html")).not.toHaveClass(/\bis-member\b/);
    await expect(page.locator(".hero-home")).toBeVisible();
  });
});

test.describe("Comptes non configurés", () => {
  test.use({ supabaseMode: "local" });

  test("comptes non configurés : tout le monde est visiteur", async ({
    page,
  }) => {
    await seedStorage(page, { "luxa-fit-sync-meta-v1": { owner: "member-1" } });
    await page.goto("/index.html");
    await expect(page.locator(VISITOR)).toBeAttached();
    await expect(page.locator("html")).not.toHaveClass(/\bis-member\b/);
    await expect(page.locator(".hero-home")).toBeVisible();
    await expect(page.locator("[data-visitor-only]").first()).toBeAttached();
  });
});

test.describe("Univers membre", () => {
  test.use({ supabaseMode: "member" });

  for (const { path } of PAGES) {
    test(`membre : aucun contenu de l'auteur sur ${path}`, async ({ page }) => {
      await page.goto(path);
      await expect(page.locator(MEMBER)).toBeAttached();
      await expect(page.locator("[data-visitor-only]:visible")).toHaveCount(0);
    });
  }

  // Marqueurs du récit de l'auteur : ce test échoue si une section du récit
  // perd son attribut data-visitor-only.
  const AUTHOR_EYEBROWS = [
    "Mon parcours",
    "Mes rangs",
    "Ma méthode",
    "Le programme",
    "Passer à l'action",
  ];
  const AUTHOR_TEXTS = ["1h32", "1h34", "5 ans de salle", "Elite 15"];
  for (const path of [
    "/index.html",
    "/physique.html",
    "/force.html",
    "/course.html",
    "/hyrox.html",
    "/hyrox.html?formule=2",
  ]) {
    test(`membre : aucun marqueur du récit de l'auteur sur ${path}`, async ({
      page,
    }) => {
      await page.goto(path);
      await expect(page.locator(MEMBER)).toBeAttached();
      const main = page.getByRole("main");
      const eyebrows = (
        await main.locator(".eyebrow:visible").allTextContents()
      ).map((text) => text.replace(/\s+/g, " ").trim());
      for (const eyebrow of AUTHOR_EYEBROWS) {
        expect(eyebrows).not.toContain(eyebrow);
      }
      for (const text of AUTHOR_TEXTS) {
        await expect(main).not.toContainText(text, { useInnerText: true });
      }
    });
  }

  test("membre : menu membre", async ({ page, isMobile }) => {
    test.skip(isMobile, "Navigation desktop");
    await page.goto("/dashboard.html");
    await expect(page.locator(MEMBER)).toBeAttached();
    const nav = page.locator(".nav");
    // Menu membre (refonte, R-B) : les rubriques de l'auteur laissent la place
    // à l'espace du membre ; les programmes sont dans « Programmes ».
    const expected = {
      Accueil: "index.html",
      Programmes: "programmes.html",
      Progression: "historique.html",
      Classements: "classements.html",
      "Mes données": "dashboard.html",
    };
    for (const [name, href] of Object.entries(expected)) {
      await expect(
        nav.getByRole("link", { name, exact: true }),
      ).toHaveAttribute("href", href);
    }
    await expect(nav.getByRole("link")).toHaveCount(5);
    // « Mes données » est marquée sur sa page.
    await expect(
      nav.getByRole("link", { name: "Mes données", exact: true }),
    ).toHaveAttribute("aria-current", "page");
  });

  test("membre mobile : « Mes données » est dans le menu", async ({
    page,
    isMobile,
  }) => {
    test.skip(!isMobile, "Menu mobile");
    await page.goto("/index.html");
    await expect(page.locator(MEMBER)).toBeAttached();
    await page
      .locator(".nav")
      .getByRole("link", { name: /Mes données$/ })
      .click();
    await expect(page).toHaveURL(/dashboard\.html$/);
  });

  test("membre : Entraînement présente ses quatre programmes", async ({
    page,
  }) => {
    await page.goto("/training.html");
    await expect(page.locator(MEMBER)).toBeAttached();
    const main = page.getByRole("main");
    await expect(
      main.getByRole("heading", {
        level: 1,
        name: "Tes programmes d'entraînement.",
      }),
    ).toBeVisible();
    const programs = main.getByRole("region", {
      name: "Programmes d'entraînement",
    });
    for (const [name, href] of [
      ["Musculation", "physique.html#programme"],
      ["Force SBD", "force.html#programme"],
      ["Course", "course.html#programme"],
      ["HYROX", "hyrox.html#programme"],
    ]) {
      await expect(
        programs.getByRole("link", {
          name: new RegExp(`^${name}\\b`),
          includeHidden: true,
        }),
      ).toHaveAttribute("href", href);
    }
    for (const text of AUTHOR_TEXTS) {
      await expect(main).not.toContainText(text, { useInnerText: true });
    }
    await expect(page.locator("[data-account-gate]")).toHaveCount(0);
  });

  // Refonte (R-B) : Mentalité est bientôt disponible pour un nouveau programme.
  test("membre : Mentalité présente son espace (bientôt disponible), sans le récit de l'auteur", async ({
    page,
  }) => {
    await page.goto("/mentalite.html");
    await expect(page.locator(MEMBER)).toBeAttached();
    const main = page.getByRole("main");
    await expect(
      main.getByRole("heading", { level: 1, name: "Ton programme Mentalité." }),
    ).toBeVisible();
    await expect(main.getByText("Bientôt disponible")).toBeVisible();
    await expect(main.getByText("Ton espace est ailleurs")).toHaveCount(0);
    await expect(page.locator("[data-account-gate]")).toHaveCount(0);
  });

  test("pied de page membre : son espace", async ({ page, isMobile }) => {
    await page.goto("/index.html");
    await expect(page.locator(MEMBER)).toBeAttached();
    const brand = page.locator(".footer-brand");
    if (isMobile) {
      // Sur téléphone, la barre du bas remplace les liens du pied de page.
      await expect(brand).toBeHidden();
      const links = page.locator(".footer").getByRole("link");
      await expect(links.filter({ hasText: "Instagram" })).toBeVisible();
      await expect(links.filter({ hasText: "Confidentialité" })).toBeVisible();
      return;
    }
    await expect(brand.getByText(/Ton espace LUXA FIT/)).toBeVisible();
    await expect(brand.getByText(/de débutant à athlète hybride/)).toBeHidden();
  });

  test("menu du compte : sur toutes les pages, au clavier, sans déborder", async ({
    page,
  }) => {
    await page.goto("/programmes.html");
    await expect(page.locator(MEMBER)).toBeAttached();
    const account = page.locator("[data-account-link]");
    const leave = page.getByRole("button", { name: "Se déconnecter" });
    await expect(leave).toBeHidden();
    await account.click();
    await expect(account).toHaveAttribute("aria-expanded", "true");
    await expect(leave).toBeVisible();
    const box = await page.locator(".account-menu").boundingBox();
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(page.viewportSize().width);
    await page.keyboard.press("Escape");
    await expect(leave).toBeHidden();
    await expect(account).toBeFocused();

    await account.click();
    await page
      .locator(".account-menu")
      .getByRole("link", { name: "Mon compte" })
      .click();
    await expect(page).toHaveURL(/compte/);
    // Le bouton n'est plus dans la page.
    await expect(
      page.locator("main").getByRole("button", { name: "Se déconnecter" }),
    ).toHaveCount(0);
  });

  test("déconnexion : l'univers de l'auteur revient", async ({ page }) => {
    await page.goto("/compte.html");
    await expect(page.locator(MEMBER)).toBeAttached();
    await signOut(page);
    await expect(
      page.locator('[data-account-view="signed-out"]'),
    ).toBeVisible();
    // Sans rechargement : la page bascule dans l'univers visiteur.
    await expect(page.locator(VISITOR)).toBeAttached();
    await expect(page.locator("html")).not.toHaveClass(/\bis-member\b/);
    const brand = page.locator(".footer-brand");
    await expect(
      brand.getByText(/de débutant à athlète hybride/),
    ).toBeVisible();
    await expect(brand.getByText(/Ton espace LUXA FIT/)).toBeHidden();

    await page.goto("/physique.html");
    await expect(page.locator(VISITOR)).toBeAttached();
    await expect(
      page.locator(".detail-page-hero:not([data-requires-account])"),
    ).toBeVisible();
    await expect(page.locator("#progression")).toBeVisible();
    await expect(
      brand.getByText(/de débutant à athlète hybride/),
    ).toBeVisible();
    // Rien de l'univers membre (en-tête, menu, programme) n'est affiché.
    await expect(page.locator("[data-requires-account]:visible")).toHaveCount(
      0,
    );
  });
});
