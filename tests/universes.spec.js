import { test, expect, seedStorage, PAGES } from "./fixtures.js";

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
    await expect(navLink(page, "Mon parcours")).toBeVisible();
    await expect(navLink(page, "Ce qui m'a aidé")).toBeVisible();
    await expect(navLink(page, "Accueil")).toBeHidden();
    await expect(navLink(page, "Nutrition")).toBeHidden();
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
  const AUTHOR_TEXTS = ["1h32", "1h34", "4 ans de salle", "Elite 15"];
  for (const path of [
    "/index.html",
    "/physique.html",
    "/force.html",
    "/course.html",
    "/hyrox.html",
    "/hybride.html",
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
    for (const name of [
      "Accueil",
      "Dashboard",
      "Physique",
      "Force",
      "Course",
      "HYROX",
      "Hybride",
      "Nutrition",
    ]) {
      await expect(nav.getByRole("link", { name, exact: true })).toBeVisible();
    }
    await expect(
      nav.getByRole("link", { name: "Nutrition", exact: true }),
    ).toHaveAttribute("href", "nutrition.html");
    await expect(nav.getByRole("link", { name: "Accueil" })).toHaveAttribute(
      "href",
      "index.html",
    );
    await expect(nav).not.toContainText("Mon parcours", { useInnerText: true });
    await expect(nav).not.toContainText("Mentalité", { useInnerText: true });
    await expect(nav.getByRole("link", { name: "Mon parcours" })).toHaveCount(
      0,
    );
  });

  for (const path of ["/mentalite.html", "/training.html"]) {
    test(`membre : page auteur remplacée par un encart (${path})`, async ({
      page,
    }) => {
      await page.goto(path);
      await expect(page.locator(MEMBER)).toBeAttached();
      const main = page.getByRole("main");
      await expect(
        main.getByText("Cette page présente l'univers de l'auteur"),
      ).toBeVisible();
      await expect(
        main.getByRole("heading", {
          level: 1,
          name: /Ton espace est ailleurs/,
        }),
      ).toBeVisible();
      await expect(
        main.getByRole("link", { name: /Mon accueil/ }),
      ).toHaveAttribute("href", "index.html");
      await expect(
        main.getByRole("link", { name: /Mon Dashboard/ }),
      ).toHaveAttribute("href", "dashboard.html");
      await expect(page.locator("[data-account-gate]")).toHaveCount(0);
    });
  }

  test("pied de page membre : son espace", async ({ page }) => {
    await page.goto("/index.html");
    await expect(page.locator(MEMBER)).toBeAttached();
    const brand = page.locator(".footer-brand");
    await expect(brand.getByText(/Ton espace LUXA FIT/)).toBeVisible();
    await expect(brand.getByText(/de débutant à athlète hybride/)).toBeHidden();
  });

  test("déconnexion : l'univers de l'auteur revient", async ({ page }) => {
    await page.goto("/compte.html");
    await expect(page.locator(MEMBER)).toBeAttached();
    await page.getByRole("button", { name: "Se déconnecter" }).click();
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
