import {
  test,
  expect,
  seedStorage,
  inDays,
  SAMPLE_PROFILE,
  selectDuration,
  validateHybrid,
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
    await page.getByRole("button", { name: /Valider mon bloc SBD/ }).click();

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
    await page.getByRole("button", { name: /Valider mon bloc SBD/ }).click();
    await expect(page.locator("[data-sbd-status]")).toContainText(
      "adapté à ton profil",
    );
  });

  test("sans performances enregistrées, aucun programme n'utilise de valeurs inventées", async ({
    page,
  }) => {
    await page.goto("/force.html");
    await expect(page.locator("[data-sbd-max='squat']")).toHaveText("—");
    await page.getByRole("button", { name: /Valider mon bloc SBD/ }).click();
    await expect(page.locator("#sbd-program-results")).toBeHidden();
    await expect(page.locator("[data-sbd-status]")).toContainText(
      "Enregistre tes 1RM",
    );

    await page.goto("/course.html");
    await expect(page.locator("[data-running-time='tenKm']")).toHaveText("—");

    await page.goto("/hyrox.html");
    await expect(page.locator("#hyrox-program-results")).toBeHidden();
    await expect(page.locator("[data-hyrox-status]")).toContainText(
      "Enregistre un chrono de course ou fais le test de 12 minutes",
    );
  });

  test("Course : génère un plan à partir d'un objectif valide", async ({
    page,
  }) => {
    await seedStorage(page, { "luxa-fit-performance-v1": PERFORMANCE });
    await page.goto("/course.html");
    const form = page.locator("[data-running-form]");
    await form.getByLabel("Distance visée").selectOption("5");
    await selectDuration(form, "Temps visé", "20:00");
    await form.getByLabel("Kilomètres actuels par semaine").fill("30");
    await form.getByLabel("Sortie la plus longue récente").fill("10");
    await form
      .getByLabel("Kilomètres par semaine à la fin du programme")
      .fill("90");
    await form.getByLabel("Séances par semaine").selectOption("3");
    await form.getByLabel("Date du test ou de la course").fill(inDays(56));
    await form.getByRole("button", { name: /Valider mon plan/ }).click();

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
    await selectDuration(form, "Temps visé", "20:00");
    await form.getByLabel("Kilomètres actuels par semaine").fill("10");
    await form.getByLabel("Sortie la plus longue récente").fill("20");
    await form
      .getByLabel("Kilomètres par semaine à la fin du programme")
      .fill("90");
    await form.getByLabel("Date du test ou de la course").fill(inDays(56));
    await form.getByRole("button", { name: /Valider mon plan/ }).click();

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
    await expect(program).toBeHidden();
    await page
      .getByRole("button", { name: /Valider mon programme Musculation/ })
      .click();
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
    // Rien n'est affiché tant que le questionnaire n'est pas validé.
    await expect(results).toBeHidden();

    const target = page.locator("#hyrox-program-target");
    const current = await target.inputValue();
    // Les rangs déjà atteints sont désactivés par le site.
    const values = await target
      .locator("option:not([disabled])")
      .evaluateAll((nodes) => nodes.map((node) => node.value));
    const other = values.find((value) => value !== current);
    expect(other, "au moins un autre rang disponible").toBeTruthy();
    await target.selectOption(other);
    await page
      .getByRole("button", { name: /Valider mon programme HYROX/ })
      .click();
    await expect(results).toBeVisible();
    await expect(results).not.toBeEmpty();
    await expect(page.locator("[data-hyrox-status]")).toHaveAttribute(
      "data-state",
      "success",
    );
    // Le rang visé est enregistré avec le programme validé.
    const saved = await page.evaluate(
      () =>
        JSON.parse(localStorage.getItem("luxa-fit-training-log-v1")).programs
          .hyrox.settings.target,
    );
    expect(saved).toBe(other);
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
    await page.goto("/dashboard.html#saisie");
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
    await page.getByRole("button", { name: /Valider mon bloc SBD/ }).click();
    await expect(page.locator("#sbd-program-results")).toBeVisible();
    expect(
      await page.evaluate(
        () => JSON.parse(localStorage.getItem("luxa-fit-performance-v1")).squat,
      ),
    ).toBe(200);
  });
});

// Une fois validé, un programme est enregistré : le questionnaire disparaît
// (même après rechargement) et ne revient qu'après l'abandon du programme.
test.describe("Programme validé : verrouillé jusqu'à son abandon", () => {
  const CASES = [
    {
      name: "Musculation",
      path: "/physique.html",
      program: "physique",
      results: "[data-physique-program]",
      validate: async (page) =>
        page
          .getByRole("button", { name: /Valider mon programme Musculation/ })
          .click(),
    },
    {
      name: "Force SBD",
      path: "/force.html",
      program: "sbd",
      results: "#sbd-program-results",
      validate: async (page) =>
        page.getByRole("button", { name: /Valider mon bloc SBD/ }).click(),
    },
    {
      name: "Course",
      path: "/course.html",
      program: "running",
      results: "#running-program-results",
      validate: async (page) => {
        const form = page.locator("[data-running-form]");
        await form.getByLabel("Distance visée").selectOption("10");
        await selectDuration(form, "Temps visé", "45:00");
        await form.getByLabel("Kilomètres actuels par semaine").fill("30");
        await form.getByLabel("Sortie la plus longue récente").fill("10");
        await form
          .getByLabel("Kilomètres par semaine à la fin du programme")
          .fill("90");
        await form.getByLabel("Date du test ou de la course").fill(inDays(56));
        await form.getByRole("button", { name: /Valider mon plan/ }).click();
      },
    },
    {
      name: "HYROX",
      path: "/hyrox.html",
      program: "hyrox",
      results: "#hyrox-program-results",
      validate: async (page) =>
        page
          .getByRole("button", { name: /Valider mon programme HYROX/ })
          .click(),
    },
    {
      name: "Hybride",
      path: "/hyrox.html?formule=2",
      program: "hybrid",
      results: "#hybrid-program-results",
      validate: validateHybrid,
    },
  ];

  for (const item of CASES) {
    test(`${item.name} : questionnaire masqué après validation, rouvert après abandon`, async ({
      page,
    }) => {
      await seedStorage(page, {
        "luxa-fit-profile-v1": SAMPLE_PROFILE,
        "luxa-fit-performance-v1": PERFORMANCE,
      });
      await page.goto(item.path);
      const questionnaire = page.locator("[data-program-questionnaire]");
      const results = page.locator(item.results);
      const abandon = page.getByRole("button", {
        name: "Abandonner le programme",
      });
      await expect(questionnaire).toBeVisible();
      await expect(results).toBeHidden();

      await item.validate(page);
      await expect(results).toBeVisible();
      await expect(questionnaire).toBeHidden();
      await expect(page.getByText(/Programme validé le/)).toBeVisible();

      // Le programme est enregistré : après rechargement, pas de questionnaire.
      await page.reload();
      await expect(results).toBeVisible();
      await expect(questionnaire).toBeHidden();
      expect(
        await page.evaluate(
          (program) =>
            Boolean(
              JSON.parse(localStorage.getItem("luxa-fit-training-log-v1"))
                .programs[program],
            ),
          item.program,
        ),
      ).toBe(true);

      // L'abandon demande une confirmation ; « Garder » ne change rien.
      await abandon.click();
      await page.getByRole("button", { name: "Garder mon programme" }).click();
      await expect(results).toBeVisible();
      await expect(abandon).toBeFocused();

      await abandon.click();
      await page.getByRole("button", { name: "Oui, abandonner" }).click();
      await expect(questionnaire).toBeVisible();
      await expect(results).toBeHidden();
      await expect(abandon).toHaveCount(0);
      expect(
        await page.evaluate(
          (program) =>
            JSON.parse(localStorage.getItem("luxa-fit-training-log-v1"))
              .programs[program] ?? null,
          item.program,
        ),
      ).toBeNull();
    });
  }

  test("Dashboard : l'objectif d'un programme validé est verrouillé", async ({
    page,
  }) => {
    await seedStorage(page, {
      "luxa-fit-performance-v1": PERFORMANCE,
      "luxa-fit-training-log-v1": {
        sessions: [],
        starts: { sbd: inDays(0) },
        programs: { sbd: { since: inDays(0), settings: { level: "expert" } } },
      },
    });
    await page.goto("/historique.html#ameliorer");
    const card = page.locator('[data-goal-card="sbd"]');
    await expect(card.locator('[data-goal-form="sbd"]')).toBeHidden();
    await expect(card).toContainText(
      "Programme validé : cet objectif est verrouillé",
    );
    await expect(
      card.getByRole("link", { name: "page Force SBD" }),
    ).toHaveAttribute("href", "force.html#programme");
    // Les autres objectifs restent modifiables.
    await expect(page.locator('[data-goal-form="hyrox"]')).toBeAttached();
    await expect(
      page.locator('[data-goal-card="hyrox"] [data-goal-locked]'),
    ).toBeHidden();
  });
});

test.describe("Avant de créer un programme", () => {
  test("la liste indique ce qui manque, avec un lien, puis disparaît une fois le programme validé", async ({
    page,
  }) => {
    await page.goto("/force.html");
    const checklist = page.locator("[data-program-checklist]");
    await expect(checklist).toContainText("Avant de créer ton programme");
    await expect(checklist.getByText(/Tes 1RM.*à faire/)).toBeAttached();
    await expect(
      checklist.getByRole("link", { name: /Enregistrer mes 1RM/ }),
    ).toHaveAttribute("href", "dashboard.html#saisie");

    await seedStorage(page, {
      "luxa-fit-profile-v1": SAMPLE_PROFILE,
      "luxa-fit-performance-v1": PERFORMANCE,
    });
    await page.reload();
    await expect(checklist.getByText(/Tes 1RM.*fait/)).toBeAttached();
    await expect(checklist.getByRole("link")).toHaveCount(0);

    await page.getByRole("button", { name: /Valider mon bloc SBD/ }).click();
    await expect(checklist).toBeHidden();
    // La première séance du programme validé est amenée à l'écran.
    await expect(page.locator("[data-program-today]")).toBeInViewport();
  });
});
