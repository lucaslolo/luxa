import AxeBuilder from "@axe-core/playwright";
import { test, expect, durationOf, selectDuration } from "./fixtures.js";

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

// Tableau du site officiel, sans pénalité ni chrono total : 1:12:00 en tout.
const TABLE = [
  "1000m SkiErg",
  "50m Sled Push",
  "50m Sled Pull",
  "80m Burpee Broad Jump",
  "1000m Row",
  "200m Farmers Carry",
  "100m Sandbag Lunges",
  "Wall Balls",
]
  .map(
    (station, index) =>
      `Running ${index + 1}\t00:04:30\t–\n${station}\t00:03:45\t12`,
  )
  .concat("Roxzone Time\t00:06:00\t9", "Run Total\t00:36:00\t8")
  .join("\n");

test("la pénalité a sa case, et le chrono est comparé aux temps", async ({
  page,
}) => {
  const times = await openPaste(page);
  const field = page.locator("#hyrox-performance");
  const check = field.locator("[data-hyrox-total-check]");
  const penalty = field.getByRole("spinbutton", { name: /^Pénalité/ });
  await expect(check).toContainText("on vérifie que leur total");
  // Visible sans ouvrir le bloc des temps.
  await times.locator("summary").click();
  await penalty.fill("15");
  await expect(
    field.getByText("Pénalité enregistrée automatiquement."),
  ).toBeVisible();
  await times.locator("summary").click();

  await times.getByLabel("Texte de mes résultats").fill(TABLE);
  await times.getByRole("button", { name: "Lire mes temps" }).click();
  await times.getByRole("button", { name: "Utiliser ces temps" }).click();
  // Absente du texte collé, la pénalité saisie est gardée.
  await expect(times.getByText(/Vérifie aussi la case/)).toBeVisible();
  await expect(penalty).toHaveValue("15");
  await expect(check).toContainText("Tes temps font 1 h 12 min 00 s au total");

  await selectDuration(field, "Meilleur chrono", "1:12:08");
  await expect(check).toContainText("Ton chrono correspond");
  await selectDuration(field, "Meilleur chrono", "1:14:20");
  await expect(check).toContainText("Ton chrono ne correspond pas");
  await expect(check).toContainText("2 min 05 s d'écart");

  await selectDuration(field, "Meilleur chrono", "1:12:08");
  await selectDuration(times, "Temps Running 3, facultatif", "05:30");
  await expect(check).toContainText("52 s d'écart");
  await expect(check).toContainText("total de course à pied");
  await selectDuration(times, "Temps Running 3, facultatif", "00:00");
  await expect(check).toContainText("Il manque 1 temps");
});

test("la course se choisit parmi celles déjà commencées", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-12-23T12:00:00"));
  const times = await openPaste(page);
  const race = page.locator("[data-hyrox-race]");
  const labels = await race.locator("option").allTextContents();
  expect(labels.slice(0, 2)).toEqual([
    "Non précisée",
    "Helsinki, décembre 2026",
  ]);
  expect(labels.at(-1)).toBe("Manchester, janvier 2025");
  expect(labels.some((label) => label.includes("2027"))).toBe(false);

  await race.selectOption({ label: "Maastricht, septembre 2026" });
  await expect(page.getByText("Course enregistrée.")).toBeVisible();
  // Coller les temps de cette course garde son lieu.
  await times.getByLabel("Texte de mes résultats").fill(RESULTS);
  await times.getByRole("button", { name: "Lire mes temps" }).click();
  await times.getByRole("button", { name: "Utiliser ces temps" }).click();
  await expect(times.getByText(/Vérifie que « Ta course »/)).toBeVisible();
  await page.reload();
  await expect(race).toHaveValue("2026-09-17-maastricht");
});

test("la case est accessible", async ({ page }) => {
  const times = await openPaste(page);
  await times.getByLabel("Texte de mes résultats").fill(RESULTS);
  await times.getByRole("button", { name: "Lire mes temps" }).click();
  const { violations } = await new AxeBuilder({ page })
    .include("#hyrox-performance")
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
