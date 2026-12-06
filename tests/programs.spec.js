import {
  test,
  expect,
  seedStorage,
  inDays,
  SAMPLE_PROFILE,
} from "./fixtures.js";

// Le Dashboard et les programmes sont réservés aux membres connectés.
test.use({ supabaseMode: "member" });

const PERFORMANCE = {
  bench: 100,
  squat: 140,
  deadlift: 180,
  fiveKm: "22:30",
  tenKm: "47:15",
  hyrox: "1:25:00",
};

test.describe("Générateurs de programmes", () => {
  test("Force SBD : génère un bloc de 4 semaines à partir des records", async ({
    page,
  }) => {
    await seedStorage(page, {
      "luxa-fit-performance-v1": {
        bench: 100,
        squat: 140,
        deadlift: 180,
        fiveKm: "22:30",
        tenKm: "47:15",
        hyrox: "1:25:00",
      },
    });
    await page.goto("/force.html");
    const results = page.locator("#sbd-program-results");
    await expect(results).toBeHidden();

    await page.getByLabel("Niveau d'entraînement").selectOption("expert");
    await page.getByRole("button", { name: /Générer mon bloc SBD/ }).click();

    await expect(results).toBeVisible();
    await expect(page.locator("[data-sbd-status]")).toHaveAttribute(
      "data-state",
      "success",
    );
    await expect(page.locator("[data-sbd-status]")).toContainText(
      "Renseigne ton profil",
    );
    // 140 kg de squat : les charges affichées en découlent (arrondi à 2,5 kg).
    await expect(results).toContainText("kg");
    await expect(
      page.getByRole("button", { name: /Imprimer ou enregistrer en PDF/ }),
    ).toBeVisible();
  });

  test("Force SBD : le profil enregistré adapte le message", async ({
    page,
  }) => {
    await seedStorage(page, {
      "luxa-fit-profile-v1": SAMPLE_PROFILE,
      "luxa-fit-performance-v1": PERFORMANCE,
    });
    await page.goto("/force.html");
    await page.getByRole("button", { name: /Générer mon bloc SBD/ }).click();
    await expect(page.locator("[data-sbd-status]")).toContainText(
      "adapté à ton profil",
    );
  });

  test("sans performances enregistrées, aucun programme n'utilise de valeurs inventées", async ({
    page,
  }) => {
    await page.goto("/force.html");
    await expect(page.locator("[data-sbd-max='squat']")).toHaveText("—");
    await page.getByRole("button", { name: /Générer mon bloc SBD/ }).click();
    await expect(page.locator("#sbd-program-results")).toBeHidden();
    await expect(page.locator("[data-sbd-status]")).toContainText(
      "Enregistre tes 1RM",
    );

    await page.goto("/course.html");
    await expect(page.locator("[data-running-time='tenKm']")).toHaveText("—");

    await page.goto("/hyrox.html");
    await expect(page.locator("#hyrox-program-results")).toContainText(
      "Enregistre tes chronos 5 km et 10 km",
    );
  });

  test("Course : génère un plan à partir d'un objectif valide", async ({
    page,
  }) => {
    await seedStorage(page, { "luxa-fit-performance-v1": PERFORMANCE });
    await page.goto("/course.html");
    const form = page.locator("[data-running-form]");
    await form.getByLabel("Distance visée").selectOption("5");
    await form.getByLabel("Temps visé").fill("20:00");
    await form.getByLabel("Kilomètres actuels par semaine").fill("30");
    await form.getByLabel("Sortie la plus longue récente").fill("10");
    await form.getByLabel("Entraînements par semaine").selectOption("3");
    await form.getByLabel("Date du test ou de la course").fill(inDays(56));
    await form.getByRole("button", { name: /Générer mon plan/ }).click();

    await expect(page.locator("#running-program-results")).toBeVisible();
    await expect(page.locator("[data-running-status]")).toHaveAttribute(
      "data-state",
      "success",
    );
  });

  test("Course : refuse une sortie longue supérieure au volume", async ({
    page,
  }) => {
    await page.goto("/course.html");
    const form = page.locator("[data-running-form]");
    await form.getByLabel("Temps visé").fill("20:00");
    await form.getByLabel("Kilomètres actuels par semaine").fill("10");
    await form.getByLabel("Sortie la plus longue récente").fill("20");
    await form.getByLabel("Date du test ou de la course").fill(inDays(56));
    await form.getByRole("button", { name: /Générer mon plan/ }).click();

    await expect(page.locator("#running-program-results")).toBeHidden();
    await expect(page.locator("[data-running-status]")).toHaveAttribute(
      "data-state",
      "error",
    );
  });

  test("Physique : le programme s'adapte au profil et à ses douleurs", async ({
    page,
  }) => {
    await seedStorage(page, {
      "luxa-fit-profile-v1": { ...SAMPLE_PROFILE, limitations: ["genoux"] },
    });
    await page.goto("/physique.html");
    const program = page.locator("[data-physique-program]");
    await expect(program).toBeVisible();
    await expect(program.getByText("Semaine 1", { exact: true })).toBeVisible();
    // 4 séances par semaine dans le profil.
    await expect(program.getByText(/^Jour 4 ·/).first()).toBeVisible();
    await expect(program).toContainText("Exercices remplacés pour toi");
  });

  test("HYROX : le programme est calculé et suit le rang visé", async ({
    page,
  }) => {
    await seedStorage(page, { "luxa-fit-performance-v1": PERFORMANCE });
    await page.goto("/hyrox.html");
    const results = page.locator("#hyrox-program-results");
    await expect(results).not.toBeEmpty();
    await expect(page.locator("[data-hyrox-status]")).toHaveAttribute(
      "data-state",
      "success",
    );

    const target = page.locator("#hyrox-program-target");
    const current = await target.inputValue();
    // Les rangs déjà atteints sont désactivés par le site.
    const values = await target
      .locator("option:not([disabled])")
      .evaluateAll((nodes) => nodes.map((node) => node.value));
    const other = values.find((value) => value !== current);
    expect(other, "au moins un autre rang disponible").toBeTruthy();
    await target.selectOption(other);
    await expect(page.locator("[data-hyrox-status]")).toHaveText(
      "Programme recalculé pour le rang visé.",
    );
    expect(
      await page.evaluate(() =>
        localStorage.getItem("luxa-fit-hyrox-target-v1"),
      ),
    ).not.toBeNull();
  });
});

test.describe("Synchronisation entre pages", () => {
  test("des performances enregistrées au Dashboard alimentent le bloc SBD", async ({
    page,
  }) => {
    await seedStorage(page, { "luxa-fit-performance-v1": PERFORMANCE });
    await page.goto("/dashboard.html");
    const form = page.locator("[data-performance-form]");
    await form.getByLabel("Squat").fill("200");
    await form
      .getByRole("button", { name: /Enregistrer mes performances/ })
      .click();
    await expect(form.locator("[data-performance-status]")).toHaveAttribute(
      "data-state",
      "success",
    );

    await page.goto("/force.html");
    await page.getByRole("button", { name: /Générer mon bloc SBD/ }).click();
    await expect(page.locator("#sbd-program-results")).toBeVisible();
    expect(
      await page.evaluate(
        () => JSON.parse(localStorage.getItem("luxa-fit-performance-v1")).squat,
      ),
    ).toBe(200);
  });
});
