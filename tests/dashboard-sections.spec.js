import { test, expect } from "./fixtures.js";

// Dashboard : une rubrique à la fois, choisie par l'ancre de l'adresse
// (js/main.js). Les liens profonds des autres pages ouvrent la bonne rubrique.
const SECTIONS = ["profil", "saisie", "ameliorer", "physiologie"];

const tabs = (page) =>
  page.getByRole("navigation", { name: "Sections du dashboard" });

async function expectOnly(page, id) {
  for (const section of SECTIONS) {
    const locator = page.locator(`#${section}`);
    if (section === id) await expect(locator).toBeVisible();
    else await expect(locator).toBeHidden();
  }
}

test.describe("Dashboard : rubriques", () => {
  test.use({ supabaseMode: "member", realFonts: true });

  test("s'ouvre sur le profil, puis un onglet affiche sa rubrique", async ({
    page,
  }) => {
    await page.goto("/dashboard.html");
    await expectOnly(page, "profil");
    const profile = tabs(page).getByRole("link", { name: "Profil" });
    await expect(profile).toHaveAttribute("aria-current", "true");

    await tabs(page).getByRole("link", { name: "Objectifs" }).click();
    await expect(page).toHaveURL(/#ameliorer$/);
    await expectOnly(page, "ameliorer");
    await expect(profile).not.toHaveAttribute("aria-current");

    await page.goBack();
    await expectOnly(page, "profil");
  });

  test("une saisie non enregistrée reste là quand on change de rubrique", async ({
    page,
  }) => {
    await page.goto("/dashboard.html#saisie");
    const squat = page
      .locator("[data-performance-form]")
      .getByLabel("Squat", { exact: false });
    await squat.fill("142.5");
    await tabs(page).getByRole("link", { name: "Profil" }).click();
    await expectOnly(page, "profil");
    await tabs(page).getByRole("link", { name: "Performances" }).click();
    await expect(squat).toHaveValue("142.5");
  });

  for (const [hash, section] of [
    ["alimentation", "profil"],
    ["sbd", "saisie"],
    ["course-a-pied", "saisie"],
    ["test-12-minutes", "saisie"],
    ["hyrox-performance", "saisie"],
  ]) {
    test(`le lien #${hash} ouvre sa rubrique, sans cacher la cible sous les onglets`, async ({
      page,
    }) => {
      await page.goto(`/dashboard.html#${hash}`);
      await expectOnly(page, section);
      const target = page.locator(`#${hash}`);
      await expect(target).toBeInViewport();
      await expect
        .poll(async () => {
          const bar = await tabs(page).boundingBox();
          const box = await target.boundingBox();
          return box.y - (bar.y + bar.height);
        })
        .toBeGreaterThanOrEqual(-1);
    });
  }

  test("les temps HYROX sont repliés, et ouverts par leur lien", async ({
    page,
  }) => {
    await page.goto("/dashboard.html#saisie");
    const table = page.getByRole("table", { name: "Temps HYROX modifiables" });
    await expect(table).toBeHidden();
    await page.getByText("Temps de course et de stations").click();
    await expect(table).toBeVisible();

    await page.goto("/index.html");
    await page.goto("/dashboard.html#hyrox-performance");
    await expect(table).toBeVisible();
  });

  test("le lien d'évitement ne change pas de rubrique", async ({ page }) => {
    await page.goto("/dashboard.html#saisie");
    await page.getByRole("link", { name: "Aller au contenu" }).focus();
    await page.keyboard.press("Enter");
    await expect(page.locator("main")).toBeFocused();
    await expectOnly(page, "saisie");
  });

  test("l'impression sort toutes les rubriques", async ({ page }) => {
    await page.goto("/dashboard.html");
    await page.emulateMedia({ media: "print" });
    for (const id of SECTIONS) {
      await expect(page.locator(`#${id}`)).toBeVisible();
    }
  });
});
