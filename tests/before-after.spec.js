import { test, expect } from "./fixtures.js";

// Accueil visiteur : photo des débuts, puis d'aujourd'hui (js/before-after.js).
const figure = (page) => page.locator("[data-before-after]");
const button = (page, name) => figure(page).getByRole("button", { name });
const photo = (page, name) =>
  figure(page).getByRole("img", { name, exact: false });
const START = /à mes débuts/;
const BACK = /aujourd'hui, de dos/;

test.describe("photos des débuts et d'aujourd'hui", () => {
  test("la photo des débuts laisse la place à la photo de dos", async ({
    page,
  }) => {
    await page.goto("/");
    await expect(button(page, "Mes débuts")).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await figure(page).scrollIntoViewIfNeeded();
    await expect(photo(page, START)).toBeVisible();
    await expect(button(page, "de dos")).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    // La transition finie, une seule photo reste affichée.
    await expect(photo(page, START)).toHaveCount(0);
    await expect(photo(page, BACK)).toBeVisible();
    await expect(
      figure(page).getByText("Aujourd'hui", { exact: true }),
    ).toBeVisible();
  });

  test("chaque vignette montre sa photo et arrête la transition automatique", async ({
    page,
  }) => {
    await page.goto("/");
    await button(page, "Mes débuts").click();
    // Plus long que l'attente avant la transition (1,8 seconde).
    await page.waitForTimeout(2300);
    await expect(photo(page, START)).toBeVisible();
    for (const [name, alt] of [
      ["les bras", /bras contractés, lunettes/],
      ["de profil", /de profil/],
      ["de face", /mains derrière le dos/],
      ["Mes débuts", START],
    ]) {
      await button(page, name).click();
      await expect(button(page, name)).toHaveAttribute("aria-pressed", "true");
      await expect(photo(page, alt)).toBeVisible();
      await expect(figure(page).getByRole("img")).toHaveCount(1);
      expect(
        await photo(page, alt).evaluate((image) => image.naturalWidth),
      ).toBe(960);
    }
  });

  test("sans animation, la photo de dos est montrée tout de suite", async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/");
    await expect(photo(page, BACK)).toBeVisible();
    await expect(figure(page).getByRole("img")).toHaveCount(1);
  });
});

test.describe("membre", () => {
  test.use({ supabaseMode: "member" });
  test("un membre ne voit pas les photos de l'auteur", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator("#mon-espace")).toBeVisible();
    await expect(figure(page)).toBeHidden();
  });
});
