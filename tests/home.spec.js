import { test, expect } from "./fixtures.js";

// Accueil visiteur : l'auteur est passé de débutant à athlète hybride, et sa
// méthode est proposée en programmes (gratuits avec un compte).
test.use({ supabaseMode: "fake" });

const VISITOR = 'html[data-account="visitor"]';

test.describe("Accueil visiteur", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/index.html");
    await expect(page.locator(VISITOR)).toBeAttached();
  });

  test("accueil visiteur : ordre", async ({ page }) => {
    const ids = await page.locator("main section").evaluateAll((sections) =>
      sections
        .filter((section) => {
          const heading = section.querySelector("h2");
          return section.id && heading && heading.getClientRects().length > 0;
        })
        .map((section) => section.id),
    );
    expect(ids).toEqual([
      "programmes",
      "essai",
      "transformation",
      "parcours",
      "piliers",
      "hyrox",
      "youtube",
    ]);
  });

  test("hero", async ({ page }) => {
    const hero = page.locator(".hero-home");
    await expect(hero.locator(".eyebrow")).toHaveText(
      "De débutant à athlète hybride",
    );
    await expect(
      hero.getByRole("heading", { level: 1, name: /J'ÉTAIS DÉBUTANT/ }),
    ).toBeVisible();
    await expect(
      hero.getByRole("link", { name: /Découvrir mon parcours/ }),
    ).toHaveAttribute("href", "#transformation");
    await expect(
      hero.getByRole("link", { name: /Voir les programmes/ }),
    ).toHaveAttribute("href", "#programmes");
    const running = hero.locator(".stamp-running");
    await expect(running).toContainText("5 → 42");
    await expect(running).toContainText(/du 5 km au marathon/i);
  });

  test("transformation", async ({ page }) => {
    const section = page.locator("#transformation");
    await expect(
      section.getByRole("heading", { level: 2, name: /De débutant/ }),
    ).toBeVisible();
    await expect(
      section.getByRole("heading", { name: "Au départ" }),
    ).toBeVisible();
    await expect(
      section.getByRole("heading", { name: "Aujourd'hui" }),
    ).toBeVisible();
    await expect(section).toContainText("4 ans de salle");
    await expect(section).toContainText("1h32");
    // Jamais de chrono 5 / 10 km ni de poids de l'auteur sur une zone visiteur.
    await expect(section).not.toContainText(/\b\d{1,2}:\d{2}\b/);
    await expect(section).not.toContainText(/\b56\b|\b\d{2,3} ?kg\b/i);
  });

  test("aucun poids de l'auteur dans les sections publiques", async ({
    page,
  }) => {
    // Les rangs de force affichent des charges (kg) : seuls les piliers et le
    // récit sont vérifiés ici.
    for (const id of ["#transformation", "#piliers", "#programmes", "#hyrox"]) {
      await expect(page.locator(id)).not.toContainText(/\b56\b|\b70 ?kg\b/i);
    }
  });

  test("programmes", async ({ page }) => {
    const section = page.locator("#programmes");
    await expect(
      section.getByRole("heading", { level: 2, name: /Toi aussi/ }),
    ).toBeVisible();
    const steps = section.getByRole("list", { name: "Comment ça marche" });
    for (const step of [
      "Crée ton compte",
      "Renseigne ton profil",
      "Suis ton programme",
    ]) {
      await expect(steps).toContainText(step);
    }
    await expect(section.getByText(/gratuit/i).first()).toBeVisible();
    const actions = section.locator(".program-card-link");
    await expect(actions).toHaveCount(4);
    for (const text of await actions.allTextContents()) {
      expect(text.replace("→", "").trim()).toBe("Commencer");
    }
  });

  test("métadonnées", async ({ page }) => {
    await expect(page.locator('meta[name="description"]')).not.toHaveAttribute(
      "content",
      /Journal/,
    );
    await expect(
      page.locator('meta[property="og:description"]'),
    ).not.toHaveAttribute("content", /Journal/);
  });
});

test.describe("Accueil visiteur : mise en page", () => {
  test.use({ realFonts: true });

  test("l'accueil visiteur ne déborde pas horizontalement", async ({
    page,
  }) => {
    await page.goto("/index.html");
    await expect(page.locator(VISITOR)).toBeAttached();
    await page.evaluate(() => document.fonts.ready);
    await page.evaluate(async () => {
      for (let y = 0; y < document.body.scrollHeight; y += 600) {
        window.scrollTo(0, y);
        await new Promise((resolve) => requestAnimationFrame(resolve));
      }
      window.scrollTo(0, 0);
    });
    const overflow = await page.evaluate(
      () =>
        document.documentElement.scrollWidth -
        document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
  });
});
