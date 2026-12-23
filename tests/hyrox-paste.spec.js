import AxeBuilder from "@axe-core/playwright";
import { test, expect, durationOf } from "./fixtures.js";

// Résultats HYROX collés au Dashboard. Exemple inventé.
test.use({ supabaseMode: "member" });

const RESULTS = `Name\tExemple, Camille
Running 1\t00:04:31
1000m SkiErg\t00:04:20
Running 2\t00:04:40
50m Sled Push\t00:02:50
Roxzone Time\t00:06:10
Overall Time\t01:14:05`;

async function openPaste(page) {
  // Ce lien ouvre la rubrique et le bloc replié.
  await page.goto("/dashboard.html#hyrox-performance");
  const times = page.locator("[data-hyrox-times]");
  await expect(times.getByLabel("Texte de mes résultats")).toBeVisible();
  return times;
}

test("les temps collés sont montrés, puis enregistrés sur accord", async ({
  page,
}) => {
  const times = await openPaste(page);
  const box = times.getByLabel("Texte de mes résultats");
  await box.fill(RESULTS);
  await times.getByRole("button", { name: "Lire mes temps" }).click();
  await expect(times.getByText("4 temps trouvés sur 16.")).toBeVisible();
  const preview = times.getByRole("table", {
    name: "Temps trouvés dans le texte collé",
  });
  await expect(
    preview.getByRole("row", { name: /1000m SkiErg/ }),
  ).toContainText("04:20");
  await expect(preview.getByRole("row", { name: /Wall Balls/ })).toContainText(
    "Non trouvé",
  );
  const stored = () =>
    page.evaluate(() => localStorage.getItem("luxa-fit-hyrox-race-v1"));
  expect(await stored()).toBeNull();

  await times.getByRole("button", { name: "Utiliser ces temps" }).click();
  await expect(times.getByText(/Tes temps sont enregistrés/)).toBeVisible();
  await expect(preview).toBeHidden();
  await expect(box).toHaveValue("");
  expect(await durationOf(times, "Temps 1000m SkiErg, facultatif")).toBe(
    "4:20",
  );
  const saved = await stored();
  expect(saved).not.toContain("Camille");
  expect(JSON.parse(saved).roxzoneSeconds).toBe(370);
  // Chrono vide : rempli, mais enregistré seulement par le membre.
  await expect(page.locator('input[name="hyrox"]')).toHaveValue("1:14:05");
  expect(
    await page.evaluate(() => localStorage.getItem("luxa-fit-performance-v1")),
  ).toBeNull();
});

test("un texte sans temps, ou un refus, ne change rien", async ({ page }) => {
  const times = await openPaste(page);
  const box = times.getByLabel("Texte de mes résultats");
  await times.getByRole("button", { name: "Lire mes temps" }).click();
  await expect(times.getByText("Colle d'abord le texte")).toBeVisible();
  await box.fill("Liste des participants");
  await times.getByRole("button", { name: "Lire mes temps" }).click();
  await expect(times.getByText(/Aucun temps trouvé/)).toBeVisible();
  await box.fill(RESULTS);
  await times.getByRole("button", { name: "Lire mes temps" }).click();
  await times.getByRole("button", { name: "Annuler" }).click();
  await expect(times.getByText("Rien n'a été changé.")).toBeVisible();
  expect(
    await page.evaluate(() => localStorage.getItem("luxa-fit-hyrox-race-v1")),
  ).toBeNull();
});

test("la case est accessible", async ({ page }) => {
  const times = await openPaste(page);
  await times.getByLabel("Texte de mes résultats").fill(RESULTS);
  await times.getByRole("button", { name: "Lire mes temps" }).click();
  const { violations } = await new AxeBuilder({ page })
    .include("[data-hyrox-paste]")
    // Sans relire les polices Google, que la politique de sécurité bloque.
    .options({ preload: false })
    .analyze();
  expect(violations).toEqual([]);
});

test.describe("mise en page", () => {
  // Mesures : avec les polices du site, une police de secours est plus large.
  test.use({ realFonts: true });

  test("la case tient dans l'écran", async ({ page }) => {
    const times = await openPaste(page);
    await page.evaluate(() => document.fonts.ready);
    await times.getByLabel("Texte de mes résultats").fill(RESULTS);
    await times.getByRole("button", { name: "Lire mes temps" }).click();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      ),
    ).toBeLessThanOrEqual(0);
    // Le formulaire masque ce qui dépasse : sa largeur est donc mesurée aussi.
    expect(
      await page
        .locator("[data-performance-form]")
        .evaluate(
          (form) =>
            form.getBoundingClientRect().right -
            form.parentElement.getBoundingClientRect().right,
        ),
    ).toBeLessThanOrEqual(1);
  });
});

test("la même case sert dans le questionnaire d'inscription", async ({
  page,
}) => {
  await page.goto("/dashboard.html?questionnaire");
  await page.getByLabel("Sexe").selectOption("homme");
  await page.getByLabel("Date de naissance").fill("1996-04-12");
  await page.getByRole("spinbutton", { name: /^Poids/ }).fill("80");
  await page.getByLabel("Taille").fill("180");
  const times = page.locator("[data-hyrox-times]");
  const next = page.getByRole("button", { name: "Continuer" });
  for (const title of [
    "Ton entraînement.",
    "Tes charges.",
    "Tes temps de course.",
    "Ton HYROX.",
  ]) {
    await next.click();
    await expect(page.getByRole("heading", { name: title })).toBeVisible();
  }
  // « Oui » ouvre la zone des temps.
  await page.getByRole("radio", { name: /^Oui/ }).check();
  await times.getByLabel("Texte de mes résultats").fill(RESULTS);
  await times.getByRole("button", { name: "Lire mes temps" }).click();
  await times.getByRole("button", { name: "Utiliser ces temps" }).click();
  await expect(times.getByText(/puis continue\./)).toBeVisible();
  await next.click();
  expect(
    await page.evaluate(
      () => JSON.parse(localStorage.getItem("luxa-fit-performance-v1")).hyrox,
    ),
  ).toBe("1:14:05");
});
