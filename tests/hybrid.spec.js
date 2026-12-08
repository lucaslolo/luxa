import {
  test,
  expect,
  seedStorage,
  inDays,
  validateHybrid,
  selectDuration,
  durationOf,
  SAMPLE_PROFILE,
} from "./fixtures.js";

// Le Dashboard et les programmes sont réservés aux membres connectés.
test.use({ supabaseMode: "member" });

const RECORDS = {
  bench: 100,
  squat: 140,
  deadlift: 180,
  fiveKm: "22:30",
  tenKm: "47:15",
  hyrox: "1:25:00",
};

test.describe("Programme hybride : données", () => {
  test.beforeEach(async ({ page }) => {
    await seedStorage(page, { "luxa-fit-performance-v1": RECORDS });
    await page.goto("/dashboard.html");
  });

  test("objectif hybride : enregistré et relu", async ({ page }) => {
    const date = inDays(56);
    const result = await page.evaluate((d) => {
      window.LuxaGoals.save("hybrid", {
        date: d,
        hyroxTime: 4800,
        distance: 10,
        runTime: 2700,
      });
      return {
        goal: window.LuxaGoals.load("hybrid"),
        today: window.LuxaGoals.today(),
      };
    }, date);
    expect(result.goal).toMatchObject({
      date,
      hyroxTime: 4800,
      distance: 10,
      runTime: 2700,
      start: result.today,
    });
  });

  test("objectif hybride : valeurs invalides refusées", async ({ page }) => {
    const date = inDays(56);
    const errors = await page.evaluate((d) => {
      const attempt = (value) => {
        try {
          window.LuxaGoals.save("hybrid", { date: d, ...value });
          return null;
        } catch (error) {
          return error.message;
        }
      };
      return [
        attempt({ hyroxTime: 2000, distance: 10, runTime: 2700 }),
        attempt({ hyroxTime: 4800, distance: 21, runTime: 6000 }),
        attempt({ hyroxTime: 4800, distance: 10, runTime: 1200 }),
      ];
    }, date);
    errors.forEach((message) => expect(message).toMatch(/Objectif invalide/));

    // Contrôle : un objectif 5 km valide s'enregistre sans erreur.
    const control = await page.evaluate((d) => {
      try {
        window.LuxaGoals.save("hybrid", {
          date: d,
          hyroxTime: 4800,
          distance: 5,
          runTime: 1200,
        });
        return null;
      } catch (error) {
        return error.message;
      }
    }, date);
    expect(control).toBeNull();
  });

  test("objectif hybride : même cible garde le départ", async ({ page }) => {
    const date = inDays(56);
    const starts = await page.evaluate((d) => {
      const value = { date: d, hyroxTime: 4800, distance: 10, runTime: 2700 };
      const first = window.LuxaGoals.save("hybrid", value);
      const second = window.LuxaGoals.save("hybrid", value);
      return [first.start, second.start];
    }, date);
    expect(starts[1]).toBe(starts[0]);
  });

  test("analyse hybride : verdict le plus prudent", async ({ page }) => {
    const date = inDays(56);
    const result = await page.evaluate(
      ({ d, records }) => {
        const goal = {
          date: d,
          start: window.LuxaGoals.today(),
          hyroxTime: 5040,
          distance: 10,
          runTime: 2280,
        };
        return window.LuxaGoals.assess("hybrid", goal, records);
      },
      { d: date, records: RECORDS },
    );
    expect(result.kind).toBe("hybrid");
    expect(result.verdict).toBe("irrealiste");
    expect(result.messages.length).toBeGreaterThanOrEqual(2);
    expect(result.hyrox.kind).toBe("hyrox");
    expect(result.running.kind).toBe("running");
    expect(result.hyrox.verdict).not.toBe("irrealiste");
    expect(result.running.verdict).toBe("irrealiste");
  });

  test("analyse hybride : sans chrono HYROX, pas d'analyse", async ({
    page,
  }) => {
    const date = inDays(56);
    const results = await page.evaluate(
      ({ d, records }) => {
        const goal = {
          date: d,
          start: window.LuxaGoals.today(),
          hyroxTime: 5040,
          distance: 10,
          runTime: 2280,
        };
        return {
          with: window.LuxaGoals.assess("hybrid", goal, records),
          without: window.LuxaGoals.assess("hybrid", goal, {
            ...records,
            hyrox: "",
          }),
        };
      },
      { d: date, records: RECORDS },
    );
    expect(results.with).not.toBeNull();
    expect(results.without).toBeNull();
  });

  test("journal : une séance hybrid est conservée", async ({ page }) => {
    const count = await page.evaluate(() => {
      window.LuxaTrainingLog.record({
        program: "hybrid",
        plan: "p",
        week: 0,
        day: 13,
        title: "t",
        items: [{ key: "k", label: "l", kind: "check", target: {} }],
      });
      return window.LuxaTrainingLog.list("hybrid").length;
    });
    expect(count).toBe(1);
  });
});

const LOG_KEY = "luxa-fit-training-log-v1";

// Allure « m:ss/km » d'une cellule -> secondes par km.
function paceOf(text) {
  const match = /(\d+):(\d{2})\/km/.exec(text);
  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
}
// Charge « ≈ 105 kg » d'une ligne de tableau -> kg.
function loadOf(text) {
  const match = /≈ ([\d,]+) kg/.exec(text);
  return match ? Number(match[1].replace(",", ".")) : null;
}

test.describe("Programme hybride : page", () => {
  test.beforeEach(async ({ page }) => {
    await seedStorage(page, { "luxa-fit-performance-v1": RECORDS });
  });

  test("génère le plan : deux séances par jour", async ({ page }) => {
    await page.goto("/hybride.html");
    const results = page.locator("#hybrid-program-results");
    await expect(results).toBeHidden();
    await validateHybrid(page, { days: 70 });
    await expect(results).toBeVisible();
    await expect(page.locator("[data-hybrid-status]")).toHaveAttribute(
      "data-state",
      "success",
    );
    const week = results.locator(".sbd-week-card.is-current");
    await expect(week).toHaveCount(1);
    const days = week.locator("section.custom-session");
    await expect(days).toHaveCount(6);
    const monday = days.first();
    await expect(monday.locator("h5")).toHaveText("Jour 1 · Lundi");
    await expect(monday).toContainText("Matin");
    await expect(monday).toContainText("Soir");
    await expect(monday.locator(".session-tracker")).toHaveCount(2);
    await expect(monday.getByText("Valider ma séance")).toHaveCount(2);
  });

  test("valider la séance du soir adapte la suite", async ({ page }) => {
    await page.goto("/hybride.html");
    await validateHybrid(page, { days: 70 });
    const results = page.locator("#hybrid-program-results");
    const squatWeek2 = () =>
      results
        .locator(".sbd-week-card")
        .nth(1)
        .locator("tr", { hasText: "Squat" })
        .first()
        .textContent();
    const before = loadOf(await squatWeek2());
    expect(before).toBeGreaterThan(0);

    const evening = results
      .locator(".sbd-week-card")
      .first()
      .locator("section.custom-session")
      .first()
      .locator(".session-tracker")
      .nth(1);
    await evening.getByText("Valider ma séance").click();
    await evening.getByRole("checkbox", { name: /^Squat ·/ }).uncheck();
    await evening
      .getByLabel("Répétitions réussies par série")
      .first()
      .fill("2");
    await evening
      .getByRole("button", { name: "Enregistrer la séance" })
      .click();

    await expect
      .poll(() =>
        page.evaluate(
          (key) =>
            (JSON.parse(localStorage.getItem(key))?.sessions ?? []).filter(
              (session) => session.program === "hybrid" && session.day === 1,
            ).length,
          LOG_KEY,
        ),
      )
      .toBe(1);
    await expect
      .poll(async () => loadOf(await squatWeek2()))
      .toBeLessThan(before);
  });

  test("allures : la VMA est plus rapide que le seuil", async ({ page }) => {
    await page.goto("/hybride.html");
    await validateHybrid(page, { days: 70 });
    const days = page
      .locator("#hybrid-program-results .sbd-week-card")
      .first()
      .locator("section.custom-session");
    const morningPace = async (index) =>
      paceOf(
        await days
          .nth(index)
          .locator("table")
          .first()
          .locator("tbody tr")
          .first()
          .locator("td")
          .nth(2)
          .textContent(),
      );
    const vma = await morningPace(0);
    const threshold = await morningPace(2);
    expect(vma).toBeGreaterThan(0);
    expect(threshold).toBeGreaterThan(0);
    expect(vma).toBeLessThan(threshold);
  });

  test("plan de 3 semaines : simulation puis affûtage, sans semaine allégée", async ({
    page,
  }) => {
    await page.goto("/hybride.html");
    await validateHybrid(page, { days: 14 });
    const cards = page.locator("#hybrid-program-results .sbd-week-card");
    await expect(cards).toHaveCount(3);
    for (let index = 0; index < 3; index += 1) {
      await expect(cards.nth(index)).not.toContainText("Semaine allégée");
    }
    await expect(cards.nth(1)).toContainText("Simulation");
    await expect(cards.nth(2)).toContainText("Jour de course");
  });

  test("course un mardi : la dernière séance porte la date réelle", async ({
    page,
  }) => {
    const dow = new Date().getDay();
    const days = 28 + ((2 - dow + 7) % 7);
    await page.goto("/hybride.html");
    await validateHybrid(page, { days });
    const label = await page.evaluate(
      (date) => window.LuxaGoals.formatDate(date),
      inDays(days),
    );
    expect(label).toMatch(/^\d{1,2} \S+ \d{4}$/);
    await expect(
      page.locator("#hybrid-program-results .sbd-week-card").last(),
    ).toContainText(`Jour de course · ${label}`);
  });

  test("allure HYROX : jamais plus rapide que le seuil", async ({ page }) => {
    // Plan de 18 semaines (≈ 220 séances à afficher) : plus long à générer,
    // surtout sous Firefox quand les tests tournent en parallèle.
    test.slow();
    await page.goto("/hybride.html");
    // 1:15:00 sur 18 semaines : objectif tenable (plan = objectif), dont la
    // demi-allure (4500 × 0,5 / 8 ≈ 4:41/km) est plus rapide que le seuil.
    await validateHybrid(page, { days: 120, hyroxTime: "1:15:00" });
    const check = await page.evaluate(() => {
      const records = window.luxaFitPerformance.getPerformance();
      const goal = window.LuxaGoals.load("hybrid");
      const assessment = window.LuxaGoals.assess("hybrid", goal, records);
      const science = window.LuxaTrainingScience;
      const threshold = science.paces(
        science.vdot(10000, 47 * 60 + 15),
      ).threshold;
      return { raw: (assessment.hyrox.planTarget * 0.5) / 8, threshold };
    });
    expect(check.raw).toBeLessThan(check.threshold);
    const days = page
      .locator("#hybrid-program-results .sbd-week-card")
      .first()
      .locator("section.custom-session");
    const firstPace = async (index) =>
      paceOf(
        await days
          .nth(index)
          .locator("table")
          .first()
          .locator("tbody tr")
          .first()
          .locator("td")
          .nth(2)
          .textContent(),
      );
    const threshold = await firstPace(2);
    const hyroxPace = await firstPace(4);
    expect(threshold).toBeGreaterThan(0);
    expect(hyroxPace).toBe(threshold);
  });

  test("questionnaire : une saisie en cours survit à une mise à jour des performances", async ({
    page,
  }) => {
    await page.goto("/hybride.html");
    const form = page.locator("[data-program-questionnaire]");
    await selectDuration(form, "Temps HYROX visé", "1:18:00");
    await page.evaluate(() => {
      window.dispatchEvent(
        new CustomEvent("luxafit:performancechange", {
          detail: window.luxaFitPerformance.getPerformance(),
        }),
      );
      window.dispatchEvent(
        new StorageEvent("storage", { key: "luxa-fit-performance-v1" }),
      );
    });
    expect(await durationOf(form, "Temps HYROX visé")).toBe("1:18:00");
  });

  test("affûtage : activation et jour de course sans « Matin » ni « Soir »", async ({
    page,
  }) => {
    await page.goto("/hybride.html");
    await validateHybrid(page, { days: 14 });
    const taper = page
      .locator("#hybrid-program-results .sbd-week-card")
      .last()
      .locator("section.custom-session");
    for (const index of [4, 5]) {
      await expect(taper.nth(index).locator("h6")).toHaveCount(1);
      await expect(taper.nth(index).locator("h6")).not.toContainText(
        /Matin|Soir/,
      );
    }
    await expect(taper.nth(4).locator("h6")).toHaveText("Activation");
  });

  test("déconnexion : le plan disparaît sans erreur", async ({ page }) => {
    await page.goto("/hybride.html");
    await validateHybrid(page, { days: 70 });
    const results = page.locator("#hybrid-program-results");
    await expect(results).toBeVisible();
    await page.evaluate(() => {
      localStorage.clear();
      window.dispatchEvent(new StorageEvent("storage", { key: null }));
    });
    await expect(results).toBeHidden();
    await expect(results).toBeEmpty();
  });

  test("mobile : la pastille d'un jour est cochée quand ses deux séances sont validées", async ({
    page,
  }, testInfo) => {
    test.skip(
      testInfo.project.name !== "mobile-chrome",
      "Carrousel vérifié sur mobile-chrome.",
    );
    await page.goto("/hybride.html");
    await validateHybrid(page, { days: 70 });
    const week = () => page.locator(".sbd-week-card:not([hidden])");
    for (let day = 1; day <= 6; day += 1) {
      await expect(
        week().getByRole("button", { name: new RegExp(`^Jour ${day} ·`) }),
      ).toHaveText(`J${day}`);
    }
    const save = async (index) => {
      const tracker = week()
        .locator("section.custom-session")
        .first()
        .locator(".session-tracker")
        .nth(index);
      await tracker.getByText("Valider ma séance").click();
      await tracker
        .getByRole("button", { name: "Enregistrer la séance" })
        .click();
    };
    await save(0);
    await expect(
      week().getByRole("button", { name: /^Jour 1 · .*\(validée\)$/ }),
    ).toHaveCount(0);
    await save(1);
    await expect(
      week().getByRole("button", { name: /^Jour 1 · .*\(validée\)$/ }),
    ).toBeVisible();
  });
});

// Le chrono HYROX fait partie des six repères du Dashboard, enregistrés
// ensemble (un enregistrement sans lui est refusé) : sans repères, aucun
// plan n'est généré et la liste dit ce qui manque.
test.describe("Programme hybride : prérequis", () => {
  test("sans chrono HYROX, pas de plan", async ({ page }) => {
    await page.goto("/hybride.html");
    const checklist = page.locator("[data-program-checklist]");
    await expect(checklist.getByText(/chrono HYROX.*à faire/)).toBeAttached();
    await validateHybrid(page, { days: 70 });
    await expect(page.locator("#hybrid-program-results")).toBeHidden();
    await expect(page.locator("[data-hybrid-status]")).toContainText(
      "chrono HYROX",
    );
    await expect(page.locator("[data-program-questionnaire]")).toBeVisible();
  });
});

// L'Hybride remplace Course et HYROX : jamais deux à la fois.
test.describe("Programme hybride : exclusivité avec Course et HYROX", () => {
  const logWith = (program) => ({
    sessions: [],
    starts: {},
    programs: { [program]: { since: inDays(0), settings: {} } },
  });
  const programsOf = (page) =>
    page.evaluate(() =>
      Object.keys(
        JSON.parse(localStorage.getItem("luxa-fit-training-log-v1")).programs,
      ),
    );
  // Objectif Hybride enregistré (null si aucun) : un refus n'en crée pas.
  const hybridGoalOf = (page) =>
    page.evaluate(() => {
      const goals = JSON.parse(localStorage.getItem("luxa-fit-goals-v1"));
      return goals?.hybrid ?? null;
    });

  test("refusé si Course est actif", async ({ page }) => {
    await seedStorage(page, {
      "luxa-fit-performance-v1": RECORDS,
      "luxa-fit-training-log-v1": logWith("running"),
    });
    await page.goto("/hybride.html");
    const checklist = page.locator("[data-program-checklist]");
    await expect(
      checklist.getByText(/Aucun programme Course ou HYROX en cours.*à faire/),
    ).toBeAttached();
    await expect(
      checklist.getByRole("link", { name: /Abandonner ce programme/ }),
    ).toHaveAttribute("href", "course.html#programme");
    await validateHybrid(page, { days: 70 });
    const status = page.locator("[data-hybrid-status]");
    await expect(status).toHaveAttribute("data-state", "error");
    await expect(status).toHaveText(
      "Le programme Hybride remplace les programmes Course et HYROX : abandonne d'abord Course.",
    );
    expect(await programsOf(page)).toEqual(["running"]);
    expect(await hybridGoalOf(page)).toBeNull();
    await expect(page.locator("#hybrid-program-results")).toBeHidden();
  });

  test("refusé si HYROX est actif", async ({ page }) => {
    await seedStorage(page, {
      "luxa-fit-performance-v1": RECORDS,
      "luxa-fit-training-log-v1": logWith("hyrox"),
    });
    await page.goto("/hybride.html");
    await expect(
      page
        .locator("[data-program-checklist]")
        .getByRole("link", { name: /Abandonner ce programme/ }),
    ).toHaveAttribute("href", "hyrox.html#programme");
    await validateHybrid(page, { days: 70 });
    const status = page.locator("[data-hybrid-status]");
    await expect(status).toHaveAttribute("data-state", "error");
    await expect(status).toHaveText(
      "Le programme Hybride remplace les programmes Course et HYROX : abandonne d'abord HYROX.",
    );
    expect(await programsOf(page)).toEqual(["hyrox"]);
    expect(await hybridGoalOf(page)).toBeNull();
    await expect(page.locator("#hybrid-program-results")).toBeHidden();
  });

  test("Course refusée si Hybride est actif", async ({ page }) => {
    await seedStorage(page, {
      "luxa-fit-performance-v1": RECORDS,
      "luxa-fit-training-log-v1": logWith("hybrid"),
    });
    await page.goto("/course.html");
    const checklist = page.locator("[data-program-checklist]");
    await expect(
      checklist.getByText(/Aucun programme Hybride en cours.*à faire/),
    ).toBeAttached();
    await expect(
      checklist.getByRole("link", { name: /Abandonner/ }),
    ).toHaveAttribute("href", "hybride.html#programme");
    const form = page.locator("[data-running-form]");
    await form.getByLabel("Distance visée").selectOption("10");
    await selectDuration(form, "Temps visé", "45:00");
    await form.getByLabel("Kilomètres actuels par semaine").fill("30");
    await form.getByLabel("Sortie la plus longue récente").fill("10");
    await form.getByLabel("Date du test ou de la course").fill(inDays(56));
    await form.getByRole("button", { name: /Valider mon plan/ }).click();
    const status = page.locator("[data-running-status]");
    await expect(status).toHaveAttribute("data-state", "error");
    await expect(status).toHaveText(
      "Le programme Hybride remplace les programmes Course et HYROX : abandonne d'abord Hybride.",
    );
    expect(await programsOf(page)).toEqual(["hybrid"]);
  });

  test("HYROX refusé si Hybride est actif", async ({ page }) => {
    await seedStorage(page, {
      "luxa-fit-performance-v1": RECORDS,
      "luxa-fit-training-log-v1": logWith("hybrid"),
    });
    await page.goto("/hyrox.html");
    await expect(
      page
        .locator("[data-program-checklist]")
        .getByText(/Aucun programme Hybride en cours.*à faire/),
    ).toBeAttached();
    await page
      .getByRole("button", { name: /Valider mon programme HYROX/ })
      .click();
    const status = page.locator("[data-hyrox-status]");
    await expect(status).toHaveAttribute("data-state", "error");
    await expect(status).toHaveText(
      "Le programme Hybride remplace les programmes Course et HYROX : abandonne d'abord Hybride.",
    );
    expect(await programsOf(page)).toEqual(["hybrid"]);
  });
});

// Corrections de la revue finale : allures, catégorie, plans courts, profil prudent.
test.describe("Programme hybride : corrections", () => {
  test.beforeEach(async ({ page }) => {
    await seedStorage(page, { "luxa-fit-performance-v1": RECORDS });
  });

  // Allure VMA (cellule « Intensité ») de la séance du lundi matin d'une semaine.
  const vmaPaceOf = async (page, weekIndex) =>
    paceOf(
      await page
        .locator("#hybrid-program-results .sbd-week-card")
        .nth(weekIndex)
        .locator("section.custom-session")
        .first()
        .locator("table")
        .first()
        .locator("tbody tr")
        .first()
        .locator("td")
        .nth(2)
        .textContent(),
    );

  test("sortie longue courue lentement : les allures ne bougent pas", async ({
    page,
  }) => {
    await page.goto("/hybride.html");
    await validateHybrid(page, { days: 70 });
    const before = await vmaPaceOf(page, 1);
    expect(before).toBeGreaterThan(0);

    // Samedi de la semaine 1 : la sortie longue est la séance du matin.
    const tracker = page
      .locator("#hybrid-program-results .sbd-week-card")
      .first()
      .locator("section.custom-session")
      .nth(5)
      .locator(".session-tracker")
      .first();
    await tracker.getByText("Valider ma séance").click();
    await tracker.getByLabel("Vitesse moyenne").fill("6");
    await tracker
      .getByRole("button", { name: "Enregistrer la séance" })
      .click();
    await expect
      .poll(() =>
        page.evaluate(
          (key) =>
            (JSON.parse(localStorage.getItem(key))?.sessions ?? []).filter(
              (session) => session.program === "hybrid" && session.day === 10,
            ).length,
          LOG_KEY,
        ),
      )
      .toBe(1);
    await expect(
      page
        .locator("#hybrid-program-results .sbd-week-card")
        .first()
        .locator("section.custom-session")
        .nth(5)
        .locator(".session-tracker.is-logged"),
    ).toHaveCount(1);
    expect(await vmaPaceOf(page, 1)).toBe(before);
  });

  test("catégorie choisie : prioritaire sur le sexe du profil", async ({
    page,
  }) => {
    await seedStorage(page, {
      "luxa-fit-performance-v1": RECORDS,
      "luxa-fit-profile-v1": { ...SAMPLE_PROFILE, sex: "femme" },
    });
    await page.goto("/hybride.html");
    const form = page.locator("[data-program-questionnaire]");
    await expect(form.getByLabel("Catégorie")).toHaveValue("women");
    await form.getByLabel("Catégorie").selectOption("men");
    await validateHybrid(page, { days: 70 });
    const results = page.locator("#hybrid-program-results");
    await expect(results).toBeVisible();
    const settings = await page.evaluate(
      (key) => JSON.parse(localStorage.getItem(key)).programs.hybrid.settings,
      LOG_KEY,
    );
    expect(settings.gender).toBe("men");
    await expect(results).toContainText(
      "Poids de course Open Homme : traîneau poussé 152 kg",
    );
    // Semaine 1, lundi soir : 152 kg + 15 % ≈ 175 kg (Homme).
    await expect(
      results
        .locator(".sbd-week-card")
        .first()
        .locator("tr", { hasText: "Sled Push lourd" }),
    ).toContainText("175 kg");
  });

  test("plan de 4 semaines : la semaine 2 reste sous le pic", async ({
    page,
  }) => {
    await page.goto("/hybride.html");
    await validateHybrid(page, { days: 26 });
    const cards = page.locator("#hybrid-program-results .sbd-week-card");
    await expect(cards).toHaveCount(4);
    const week2 = cards.nth(1);
    const longRun = await week2
      .locator("tr", { hasText: "Sortie longue" })
      .first()
      .locator("td")
      .nth(1)
      .textContent();
    expect(Number.parseInt(longRun, 10)).toBeLessThan(100);
    const vma = await week2
      .locator("tr", { hasText: "Fractions 1000 m" })
      .first()
      .locator("td")
      .nth(1)
      .textContent();
    expect(Number.parseInt(vma, 10)).toBeLessThan(8);
  });

  test("profil prudent : traîneaux au poids de course, sans surcharge", async ({
    page,
  }) => {
    await seedStorage(page, {
      "luxa-fit-performance-v1": RECORDS,
      "luxa-fit-profile-v1": { ...SAMPLE_PROFILE, age: 62 },
    });
    await page.goto("/hybride.html");
    await validateHybrid(page, { days: 70 });
    const results = page.locator("#hybrid-program-results");
    await expect(results).toBeVisible();
    await expect(results).not.toContainText("course + 15 %");
    await expect(
      results
        .locator(".sbd-week-card")
        .first()
        .locator("tr", { hasText: "Sled Push" })
        .first(),
    ).toContainText("152 kg");
  });

  test("validation : le formulaire se construit à l'ouverture et garde la saisie", async ({
    page,
  }) => {
    await page.goto("/hybride.html");
    await validateHybrid(page, { days: 70 });
    const results = page.locator("#hybrid-program-results");
    // Aucun champ tant qu'aucune séance n'est ouverte.
    await expect(results.locator(".session-tracker-form")).toHaveCount(0);
    const evening = () =>
      results
        .locator(".sbd-week-card")
        .first()
        .locator("section.custom-session")
        .first()
        .locator(".session-tracker")
        .nth(1);
    await evening().getByText("Valider ma séance").click();
    await evening()
      .getByRole("checkbox", { name: /^Squat ·/ })
      .uncheck();
    await evening()
      .getByLabel("Répétitions réussies par série")
      .first()
      .fill("2");
    await evening()
      .getByRole("button", { name: "Enregistrer la séance" })
      .click();
    await expect(evening().locator(".session-tracker-state")).toContainText(
      "Validée le",
    );
    await expect(evening().locator("summary")).toBeFocused();
    await evening().getByText("Modifier ma séance").click();
    await expect(
      evening().getByRole("checkbox", { name: /^Squat ·/ }),
    ).not.toBeChecked();
    await expect(
      evening().getByLabel("Répétitions réussies par série").first(),
    ).toHaveValue("2");
  });

  test("semaine de simulation : traîneaux sans surcharge", async ({ page }) => {
    await page.goto("/hybride.html");
    await validateHybrid(page, { days: 14 });
    const simulation = page
      .locator("#hybrid-program-results .sbd-week-card")
      .nth(1);
    await expect(simulation).toContainText("Simulation");
    await expect(simulation).not.toContainText("course + 15 %");
    await expect(
      simulation.locator("tr", { hasText: "Sled Push" }).first(),
    ).toContainText("152 kg");
  });
});
