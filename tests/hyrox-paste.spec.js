import { readFile } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import {
  test,
  expect,
  durationOf,
  openHyroxSite,
  selectDuration,
} from "./fixtures.js";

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
  await expect(times.locator("[data-hyrox-paste]")).toBeVisible();
  await openHyroxSite(times);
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
    name: "Temps trouvés dans tes résultats",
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
  await times.locator("> summary").click();
  await penalty.fill("15");
  await expect(
    field.getByText("Pénalité enregistrée automatiquement."),
  ).toBeVisible();
  await times.locator("> summary").click();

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

// Vraie capture de l'application, donnée par le propriétaire du site.
const CAPTURE = "tests/images/roxfit.png";
const CAPTURE_TIMES = [
  204, 260, 364, 275, 311, 368, 323, 491, 312, 278, 310, 130, 309, 296, 344,
  486,
];
// Partie d'une capture, à une autre taille et en JPEG.
async function cutCapture(page, from, to, width) {
  const source = (await readFile(CAPTURE)).toString("base64");
  const image = await page.evaluate(
    async ([data, start, end, size]) => {
      const bytes = Uint8Array.from(atob(data), (char) => char.charCodeAt(0));
      const bitmap = await createImageBitmap(new Blob([bytes]));
      const scale = size / bitmap.width;
      const canvas = document.createElement("canvas");
      canvas.width = size;
      canvas.height = Math.round((end - start) * bitmap.height * scale);
      const context = canvas.getContext("2d");
      context.imageSmoothingQuality = "high";
      context.drawImage(
        bitmap,
        0,
        -start * bitmap.height * scale,
        size,
        bitmap.height * scale,
      );
      return canvas.toDataURL("image/jpeg", 0.9).split(",")[1];
    },
    [source, from, to, width],
  );
  return {
    name: `partie-${from}.jpg`,
    mimeType: "image/jpeg",
    buffer: Buffer.from(image, "base64"),
  };
}

test.describe("capture ROXFIT, sur téléphone", () => {
  test.use({ viewport: { width: 375, height: 667 } });

  const openCapture = async (page) => {
    await page.goto("/dashboard.html#hyrox-performance");
    const times = page.locator("[data-hyrox-times]");
    await expect(times.getByLabel("Ma capture ROXFIT")).toBeVisible();
    await expect(times.getByLabel("Texte de mes résultats")).toBeHidden();
    return times;
  };
  const saved = (page) =>
    page.evaluate(() => {
      const race = window.luxaHyroxRaceData.getSnapshot();
      return [race.segments.map(({ seconds }) => seconds), race.roxzoneSeconds];
    });

  test("les temps de la capture remplissent les cases", async ({ page }) => {
    const times = await openCapture(page);
    await times.getByLabel("Ma capture ROXFIT").setInputFiles(CAPTURE);
    await expect(times.getByText("16 temps trouvés sur 16.")).toBeVisible();
    await expect(times.getByText(/Attention : leur somme/)).toBeHidden();
    const { violations } = await new AxeBuilder({ page })
      .include("[data-hyrox-paste]")
      .options({ preload: false })
      .analyze();
    expect(violations).toEqual([]);
    // Première course : rien à quoi l'ajouter.
    await expect(
      times.getByRole("button", { name: "Ajouter comme nouvelle course" }),
    ).toBeHidden();
    await times.getByRole("button", { name: "Utiliser ces temps" }).click();
    await expect(times.getByText(/Tes temps sont enregistrés/)).toBeVisible();
    expect(await saved(page)).toEqual([CAPTURE_TIMES, 505]);
    await expect(page.locator('input[name="hyrox"]')).toHaveValue("1:32:36");
  });

  test("deux captures d'un petit écran sont réunies", async ({ page }) => {
    const times = await openCapture(page);
    await times
      .getByLabel("Ma capture ROXFIT")
      .setInputFiles([
        await cutCapture(page, 0, 0.55, 1080),
        await cutCapture(page, 0.45, 1, 1080),
      ]);
    await expect(times.getByText("16 temps trouvés sur 16.")).toBeVisible();
    await times.getByRole("button", { name: "Utiliser ces temps" }).click();
    expect(await saved(page)).toEqual([CAPTURE_TIMES, 505]);
  });

  test("une autre image, ou un fichier abîmé, ne change rien", async ({
    page,
  }) => {
    const times = await openCapture(page);
    const input = times.getByLabel("Ma capture ROXFIT");
    await input.setInputFiles("assets/hyrox-resume-exemple.webp");
    await expect(times.getByText(/Aucun temps trouvé/)).toBeVisible();
    await input.setInputFiles({
      name: "photo.png",
      mimeType: "image/png",
      buffer: Buffer.from("rien"),
    });
    await expect(times.getByText(/ne peut pas être lue/)).toBeVisible();
    await expect(
      times.getByRole("button", { name: "Utiliser ces temps" }),
    ).toBeHidden();
  });
});

test("sur ordinateur, seul le collage du site HYROX est proposé", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  const times = await openPaste(page);
  await expect(times.getByLabel("Texte de mes résultats")).toBeVisible();
  await expect(times.getByLabel("Ma capture ROXFIT")).toBeHidden();
  await expect(times.getByText(/^Sans ROXFIT/)).toBeHidden();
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
  await openHyroxSite(times);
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
