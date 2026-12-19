import { test, expect } from "./fixtures.js";

// Gabarit commun des pages programmes : une version visiteur (univers de
// l'auteur) et une version membre (son programme, rien d'autre).

const MEMBER = 'html[data-account="member"]';
const VISITOR = 'html[data-account="visitor"]';
const EYEBROWS = [
  "Le programme",
  "Mon parcours",
  "Mes rangs",
  "Ma méthode",
  "Passer à l'action",
];
const PAGES = [
  ["physique", "Musculation"],
  ["force", "Force"],
  ["course", "Course"],
  ["hyrox", "HYROX"],
  ["hybride", "Hybride"],
];

const visibleEyebrows = async (page) =>
  (await page.locator("main .eyebrow:visible").allTextContents()).map((text) =>
    text.replace(/\s+/g, " ").trim(),
  );

for (const [slug, name] of PAGES) {
  test.describe(`${name} : visiteur`, () => {
    test.use({ supabaseMode: "fake" });

    test(`${slug} — visiteur : surtitres dans l'ordre`, async ({ page }) => {
      await page.goto(`/${slug}.html`);
      await expect(page.locator(VISITOR)).toBeAttached();
      const found = (await visibleEyebrows(page)).filter((text) =>
        EYEBROWS.includes(text),
      );
      // Sous-suite ordonnée de EYEBROWS (chaque surtitre au plus une fois).
      const indexes = found.map((text) => EYEBROWS.indexOf(text));
      expect(indexes).toEqual([...indexes].sort((a, b) => a - b));
      expect(new Set(indexes).size).toBe(indexes.length);
      for (const required of [
        "Le programme",
        "Mon parcours",
        "Ma méthode",
        "Passer à l'action",
      ]) {
        expect(found).toContain(required);
      }
    });

    test(`${slug} — visiteur : actions du hero`, async ({ page }) => {
      await page.goto(`/${slug}.html`);
      await expect(page.locator(VISITOR)).toBeAttached();
      const links = page
        .locator(".detail-page-hero:visible .hero-actions")
        .getByRole("link");
      await expect(links).toHaveCount(2);
      await expect(links.nth(0)).toHaveText(/Commencer mon programme/);
      await expect(links.nth(0)).toHaveAttribute("href", "#programme");
      await expect(links.nth(1)).toHaveText(/Mon parcours/);
      await expect(links.nth(1)).toHaveAttribute("href", "#progression");
    });
  });

  test.describe(`${name} : membre`, () => {
    test.use({ supabaseMode: "member" });

    test(`${slug} — membre : univers membre`, async ({ page }) => {
      await page.goto(`/${slug}.html`);
      await expect(page.locator(MEMBER)).toBeAttached();
      await expect(
        page.getByRole("heading", { level: 1, name: `Ton programme ${name}.` }),
      ).toBeVisible();
      await expect(page.locator("h1:visible")).toHaveCount(1);
      const eyebrows = await visibleEyebrows(page);
      expect(eyebrows).not.toContain("Mon parcours");
      expect(eyebrows).toContain("Ton programme");
      await expect(
        page.getByRole("link", { name: /Mon Dashboard/ }).first(),
      ).toBeVisible();
    });
  });
}

test.describe("Membre : ancre visiteur", () => {
  test.use({ supabaseMode: "member" });

  test("membre : ancre visiteur", async ({ page }) => {
    await page.goto("/physique.html#progression");
    await expect(page.locator(MEMBER)).toBeAttached();
    await expect(
      page.getByRole("heading", {
        level: 1,
        name: "Ton programme Musculation.",
      }),
    ).toBeVisible();
  });
});

test.describe("Récits HYROX et Hybride", () => {
  test.use({ supabaseMode: "fake" });

  test("hyrox : parcours", async ({ page }) => {
    await page.goto("/hyrox.html");
    await expect(page.locator(VISITOR)).toBeAttached();
    const story = page.locator("#progression");
    await expect(story).toBeVisible();
    // Duo mixte, puis solo open, et le cap visé.
    for (const fact of ["1h34", "1h32", "Elite 15"]) {
      await expect(story).toContainText(fact);
    }
  });

  test("hybride : parcours", async ({ page }) => {
    await page.goto("/hybride.html");
    await expect(page.locator(VISITOR)).toBeAttached();
    const story = page.locator("#progression");
    await expect(story).toBeVisible();
    for (const fact of ["4 ans de salle", "le matin", "le soir", "Elite 15"]) {
      await expect(story).toContainText(fact);
    }
    // Aucun chrono de course (mm:ss) ni poids de l'auteur.
    const text = await story.textContent();
    expect(text).not.toMatch(/\d{1,2}:\d{2}/);
    expect(text).not.toMatch(/\d\s*kg\b/i);
  });
});

test.describe("HYROX : outil d'analyse", () => {
  test.use({ supabaseMode: "member" });

  test("hyrox : analyse des temps toujours après le programme", async ({
    page,
  }) => {
    await page.goto("/hyrox.html");
    await expect(page.locator(MEMBER)).toBeAttached();
    await expect(page.locator("#analyse-temps")).toBeVisible();
    const nextId = await page
      .locator("#programme")
      .evaluate((element) => element.nextElementSibling?.id);
    expect(nextId).toBe("analyse-temps");
  });
});
