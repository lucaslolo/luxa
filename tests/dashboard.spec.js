import { test, expect, selectDuration, durationOf } from "./fixtures.js";

const PROFILE_KEY = "luxa-fit-profile-v1";
const PERFORMANCE_KEY = "luxa-fit-performance-v1";

const readStorage = (page, key) =>
  page.evaluate((k) => JSON.parse(localStorage.getItem(k)), key);

// Le Dashboard et les programmes sont réservés aux membres connectés.
test.use({ supabaseMode: "member" });

test.describe("Dashboard : profil d'entraînement", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/dashboard.html");
  });

  test("enregistre un profil valide dans le navigateur", async ({ page }) => {
    const form = page.locator("[data-profile-form]");
    await form.getByLabel("Sexe").selectOption("femme");
    await form.getByLabel("Âge").fill("42");
    await form.getByRole("spinbutton", { name: /^Poids/ }).fill("63.5");
    await form.getByLabel("Taille").fill("168");
    await form.getByLabel("Objectif principal").selectOption("force");
    await form.getByLabel("Expérience en musculation").selectOption("avance");
    await form.getByLabel("Séances par semaine").selectOption("4");
    await form.getByLabel("Durée d'une séance").selectOption("75");
    await form.getByLabel("Matériel disponible").selectOption("halteres");
    await form.getByLabel("Muscle à mettre en priorité").selectOption("dos");
    await form.getByLabel("Genoux", { exact: true }).check();
    await form.getByRole("button", { name: /Enregistrer mon profil/ }).click();

    await expect(form.locator("[data-profile-status]")).toHaveText(
      "Profil enregistré : tes programmes sont adaptés.",
    );
    expect(await readStorage(page, PROFILE_KEY)).toEqual({
      sex: "femme",
      age: 42,
      weight: 63.5,
      height: 168,
      goal: "force",
      experience: "avance",
      days: 4,
      duration: 75,
      equipment: "halteres",
      priority: "dos",
      limitations: ["genoux"],
    });

    // Le profil est relu après rechargement.
    await page.reload();
    await expect(
      page.locator("[data-profile-form]").getByLabel("Âge"),
    ).toHaveValue("42");
  });

  test("refuse un âge hors limites et n'enregistre rien", async ({ page }) => {
    const form = page.locator("[data-profile-form]");
    await form.getByLabel("Âge").fill("9");
    await form.getByRole("button", { name: /Enregistrer mon profil/ }).click();

    await expect(form.locator("[data-profile-status]")).toHaveText(
      "Vérifie les champs signalés avant d'enregistrer.",
    );
    expect(await readStorage(page, PROFILE_KEY)).toBeNull();
  });
});

test.describe("Dashboard : performances", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/dashboard.html");
  });

  test("enregistre les records et les chronos", async ({ page }) => {
    const form = page.locator("[data-performance-form]");
    await form.getByLabel("Développé couché").fill("100");
    await form.getByLabel("Squat").fill("140");
    await form.getByLabel("Soulevé de terre").fill("180");
    // Sur téléphone, le clavier n'a pas de « : » : on choisit heures,
    // minutes et secondes dans des listes.
    await selectDuration(form, "5 km", "22:30");
    await selectDuration(form, "10 km", "47:15");
    await selectDuration(form, "Meilleur chrono", "1:25:00");
    await form
      .getByRole("button", { name: /Enregistrer mes performances/ })
      .click();

    await expect(form.locator("[data-performance-status]")).toHaveText(
      "Performances enregistrées et synchronisées avec ton compte.",
    );
    expect(await readStorage(page, PERFORMANCE_KEY)).toMatchObject({
      bench: 100,
      squat: 140,
      deadlift: 180,
      fiveKm: "22:30",
      tenKm: "47:15",
      hyrox: "1:25:00",
    });

    await page.reload();
    await expect(
      page.locator("[data-performance-form]").getByLabel("Squat"),
    ).toHaveValue("140");
    expect(
      await durationOf(page.locator("[data-performance-form]"), "10 km"),
    ).toBe("47:15");
    expect(
      await durationOf(
        page.locator("[data-performance-form]"),
        "Meilleur chrono",
      ),
    ).toBe("1:25:00");
    await expect(page.locator("[data-performance-status]")).toHaveText(
      "Valeurs chargées depuis ton compte.",
    );
  });

  test("exige un chrono 5 km (listes restées à zéro)", async ({ page }) => {
    const form = page.locator("[data-performance-form]");
    await form.getByLabel("Développé couché").fill("100");
    await form.getByLabel("Squat").fill("140");
    await form.getByLabel("Soulevé de terre").fill("180");
    await selectDuration(form, "10 km", "47:15");
    await selectDuration(form, "Meilleur chrono", "1:25:00");
    await form
      .getByRole("button", { name: /Enregistrer mes performances/ })
      .click();

    await expect(form.locator("[data-performance-status]")).toHaveText(
      "Vérifie les champs signalés avant d'enregistrer.",
    );
    expect(await readStorage(page, PERFORMANCE_KEY)).toBeNull();
  });
});
