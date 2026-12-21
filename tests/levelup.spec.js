import { test, expect, seedStorage, SAMPLE_PROFILE } from "./fixtures.js";

// Profil de 75 kg : Argent en force avec ces valeurs, Or au-delà de
// 75 / 102,5 / 120 kg.
const PERFORMANCE = {
  bench: 60,
  squat: 80,
  deadlift: 100,
  fiveKm: "28:00",
  tenKm: "58:30",
  hyrox: "1:50:00",
};

test.describe("Passage de rang : visiteur", () => {
  test.use({ supabaseMode: "fake" });

  test("l'accueil montre les barres qui se remplissent et le rang qui monte", async ({
    page,
  }) => {
    await page.goto("/index.html");
    const card = page.locator('[data-rank-system="strength"]');
    await card.scrollIntoViewIfNeeded();
    // Premier palier de la démo : Bronze est validé.
    await expect(card.locator(".rank-levelup-chip")).toContainText(
      "Niveau supérieur · Bronze",
    );
    await expect(
      card.locator("[data-performance-rank-name='strength']"),
    ).toHaveText("Bronze");
  });
});

test.describe("Passage de rang : membre", () => {
  test.use({ supabaseMode: "member" });

  test("pas de démo sur l'accueil pour un membre connecté", async ({
    page,
  }) => {
    await page.goto("/index.html");
    await expect(page.locator('html[data-account="member"]')).toBeAttached();
    const card = page.locator('[data-rank-system="strength"]');
    // Les rangs de l'auteur font partie de l'univers visiteur : masqués ici.
    await expect(card).toBeHidden();
    await page.waitForTimeout(1500);
    await expect(card.locator(".rank-levelup-chip")).toHaveCount(0);
    await expect(card).not.toHaveClass(/is-rank-demo/);
  });

  test("le Dashboard affiche mes rangs et anime un vrai passage de rang", async ({
    page,
  }) => {
    await seedStorage(page, {
      "luxa-fit-profile-v1": SAMPLE_PROFILE,
      "luxa-fit-performance-v1": PERFORMANCE,
    });
    await page.goto("/dashboard.html#saisie");
    const ranks = page.locator("[data-member-ranks]");
    const strength = ranks.locator('[data-member-rank="strength"]');
    await expect(strength.getByRole("img")).toHaveAccessibleName(
      "Rang Force : Argent",
    );
    // Le chargement de la page ne joue aucune animation.
    await expect(ranks.locator(".rank-levelup-chip")).toHaveCount(0);

    const form = page.locator("[data-performance-form]");
    await form.getByLabel("Développé couché").fill("80");
    await form.getByLabel("Squat").fill("105");
    await form.getByLabel("Soulevé de terre").fill("125");
    await form
      .getByRole("button", { name: /Enregistrer mes performances/ })
      .click();

    await expect(ranks.getByRole("status")).toHaveText(
      "Niveau supérieur ! Force : rang Or.",
    );
    await expect(strength.getByRole("img")).toHaveAccessibleName(
      "Rang Force : Or",
    );
    await expect(strength.locator(".rank-levelup-chip")).toContainText(
      "Niveau supérieur · Rang Or",
    );
  });

  test("sans données, mes rangs invitent à renseigner mes repères", async ({
    page,
  }) => {
    await page.goto("/dashboard.html#saisie");
    const ranks = page.locator("[data-member-ranks]");
    await expect(ranks).toContainText(
      "Renseigne tes trois 1RM pour être classé.",
    );
    await expect(
      ranks.locator('[data-member-rank="strength"]').getByRole("img"),
    ).toHaveAccessibleName("Rang Force : En progression");
  });
});
