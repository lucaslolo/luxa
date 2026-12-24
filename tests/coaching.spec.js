import {
  test,
  expect,
  seedStorage,
  inDays,
  SAMPLE_PROFILE,
  selectDuration,
} from "./fixtures.js";

const GOALS_KEY = "luxa-fit-goals-v1";
const LOG_KEY = "luxa-fit-training-log-v1";
const PERFORMANCE = {
  bench: 100,
  squat: 140,
  deadlift: 180,
  fiveKm: "22:30",
  tenKm: "47:15",
  hyrox: "1:25:00",
};

const readStorage = (page, key) =>
  page.evaluate((k) => JSON.parse(localStorage.getItem(k)), key);

// Le Dashboard et les programmes sont réservés aux membres connectés.
test.use({ supabaseMode: "member" });

// Objectif déjà enregistré, sans programme en cours : sa carte reste affichée
// dans Progression et se modifie.
const SAVED = {
  sbd: { squat: 141 },
  hyrox: { time: 4900 },
  hybrid: { hyroxTime: 4900, distance: 10, runTime: 2760 },
};
const savedGoal = (kind) => ({
  [GOALS_KEY]: {
    [kind]: { ...SAVED[kind], start: inDays(0), date: inDays(70) },
  },
});

test.describe("Progression : mon objectif", () => {
  test.beforeEach(async ({ page }) => {
    await seedStorage(page, {
      "luxa-fit-profile-v1": SAMPLE_PROFILE,
      "luxa-fit-performance-v1": PERFORMANCE,
    });
  });

  test("un objectif SBD réaliste est enregistré, analysé et repris par la page Force", async ({
    page,
  }) => {
    await seedStorage(page, savedGoal("sbd"));
    await page.goto("/historique.html");
    await page.getByRole("link", { name: "Objectif", exact: true }).click();
    const card = page.locator('[data-goal-card="sbd"]');
    await card.getByLabel("Squat visé").fill("142.5");
    await card.getByLabel("Date visée").fill(inDays(84));
    await card.getByRole("button", { name: /Enregistrer l'objectif/ }).click();

    await expect(card.locator("[data-goal-status]")).toHaveAttribute(
      "data-state",
      "success",
    );
    await expect(card.locator(".goal-badge")).toHaveText("Réaliste");
    await expect(
      card.getByRole("progressbar", { name: "Squat" }),
    ).toBeVisible();
    const goals = await readStorage(page, GOALS_KEY);
    expect(goals.sbd).toMatchObject({ squat: 142.5, date: inDays(84) });

    // Même objectif : la page Force le reprend dans son questionnaire, puis
    // le bloc validé mène jusqu'à la date.
    await page.goto("/force.html");
    await expect(page.getByLabel("Squat visé")).toHaveValue("142.5");
    const results = page.locator("#sbd-program-results");
    await expect(results).toBeHidden();
    await page.getByRole("button", { name: /Valider mon bloc SBD/ }).click();
    await expect(results).toBeVisible();
    await expect(results.locator(".goal-feasibility")).toContainText(
      "Réaliste",
    );
    // 12 semaines jusqu'à la date, la dernière est le test.
    const weekSelect = page.getByLabel("Sélectionner une semaine");
    await expect(weekSelect.locator("option")).toHaveCount(12);
    await expect(weekSelect.locator("option").last()).toHaveText(
      "Semaine 12 · Test des objectifs",
    );
  });

  test("un objectif irréaliste est signalé avec une explication", async ({
    page,
  }) => {
    await seedStorage(page, savedGoal("sbd"));
    await page.goto("/historique.html#ameliorer");
    const card = page.locator('[data-goal-card="sbd"]');
    await card.getByLabel("Squat visé").fill("300");
    await card.getByLabel("Date visée").fill(inDays(28));
    await card.getByRole("button", { name: /Enregistrer l'objectif/ }).click();

    await expect(card.locator(".goal-badge")).toHaveText("Peu réaliste");
    await card.getByText("Pourquoi ce verdict ?").click();
    await expect(card.locator(".coach-analysis")).toContainText(
      "au-delà du top 1 %",
    );
  });

  test("refuse une date trop proche", async ({ page }) => {
    await seedStorage(page, savedGoal("hyrox"));
    await page.goto("/historique.html#ameliorer");
    const card = page.locator('[data-goal-card="hyrox"]');
    await selectDuration(card, "Temps visé", "1:20:00");
    await card.getByLabel("Date de la course").fill(inDays(3));
    await card.getByRole("button", { name: /Enregistrer l'objectif/ }).click();
    await expect(card.locator("[data-goal-status]")).toHaveAttribute(
      "data-state",
      "error",
    );
    expect((await readStorage(page, GOALS_KEY)).hyrox).toEqual(
      savedGoal("hyrox")[GOALS_KEY].hyrox,
    );
  });

  test("Progression : objectif Hybride enregistré avec verdict", async ({
    page,
  }) => {
    await seedStorage(page, savedGoal("hybrid"));
    await page.goto("/historique.html#ameliorer");
    const card = page.locator('[data-goal-card="hybrid"]');
    await selectDuration(card, "Temps HYROX visé", "1:20:00");
    await card.getByLabel("Distance").selectOption("10");
    await selectDuration(card, "Chrono course visé", "45:00");
    await card.getByLabel("Date de la course").fill(inDays(84));
    await card.getByRole("button", { name: /Enregistrer l'objectif/ }).click();

    await expect(card.locator("[data-goal-status]")).toHaveAttribute(
      "data-state",
      "success",
    );
    await expect(card.locator(".goal-badge")).toHaveCount(1);
    await expect(card.locator("progress")).toHaveCount(2);
    await expect(
      card.getByRole("progressbar", { name: "HYROX" }),
    ).toBeVisible();
    await expect(
      card.getByRole("progressbar", { name: "10 km" }),
    ).toBeVisible();
    const goals = await readStorage(page, GOALS_KEY);
    expect(goals.hybrid).toMatchObject({
      hyroxTime: 4800,
      distance: 10,
      runTime: 2700,
      date: inDays(84),
    });
  });

  test("Progression : objectif Hybride verrouillé quand le programme est validé", async ({
    page,
  }) => {
    await seedStorage(page, {
      [LOG_KEY]: {
        sessions: [],
        starts: {},
        programs: { hybrid: { since: inDays(0), settings: {} } },
      },
    });
    await page.goto("/historique.html#ameliorer");
    const card = page.locator('[data-goal-card="hybrid"]');
    await expect(card.locator('[data-goal-form="hybrid"]')).toBeHidden();
    await expect(
      card.getByRole("link", { name: "page HYROX · 2 séances par jour" }),
    ).toHaveAttribute("href", "hyrox.html?formule=2#programme");
    await expect(card).toContainText("n'a pas d'objectif daté");
  });

  test("seul l'objectif du programme en cours est affiché, les autres restent enregistrés", async ({
    page,
  }) => {
    const dates = { start: inDays(0), date: inDays(70) };
    const goals = {
      sbd: { squat: 142.5, ...dates },
      running: { distance: 10, time: 2700, ...dates },
    };
    await seedStorage(page, {
      [GOALS_KEY]: goals,
      [LOG_KEY]: {
        sessions: [],
        starts: {},
        programs: {
          sbd: { since: inDays(0), settings: { level: "expert" } },
        },
      },
    });
    await page.goto("/historique.html#ameliorer");
    const cards = page.locator("#ameliorer").getByRole("article");
    await expect(cards).toHaveCount(1);
    await expect(cards).toHaveAccessibleName("Objectif SBD");
    await expect(cards.locator(".goal-badge")).toBeVisible();
    expect((await readStorage(page, GOALS_KEY)).running).toEqual(goals.running);

    // Musculation : pas d'objectif daté, seulement le suivi du programme.
    await page.evaluate(() => {
      window.LuxaTrainingLog.abandon("sbd");
      window.LuxaTrainingLog.activate("physique", {});
    });
    await expect(cards).toHaveCount(1);
    await expect(cards).toHaveAccessibleName("Programme Musculation");
  });

  test("sans programme ni objectif : une seule phrase et le lien vers les programmes", async ({
    page,
  }) => {
    await page.goto("/historique.html#ameliorer");
    const section = page.locator("#ameliorer");
    await expect(section).toContainText(
      "Aucun programme d'entraînement en cours",
    );
    await expect(section.getByRole("article")).toHaveCount(0);
    await expect(
      section.getByRole("link", { name: "Choisir mon programme" }),
    ).toHaveAttribute("href", "programmes.html");
  });

  test("sans programme, un objectif enregistré peut être retiré", async ({
    page,
  }) => {
    await seedStorage(page, savedGoal("sbd"));
    await page.goto("/historique.html#ameliorer");
    const section = page.locator("#ameliorer");
    await section.getByRole("button", { name: "Retirer" }).click();
    await expect(section.getByRole("article")).toHaveCount(0);
    await expect(
      section.getByRole("heading", { name: "Mon objectif" }),
    ).toBeFocused();
    expect((await readStorage(page, GOALS_KEY)).sbd).toBeNull();
  });
});

test.describe("Suivi des séances", () => {
  test("Physique : une séance manquée adapte les répétitions suivantes", async ({
    page,
  }) => {
    await seedStorage(page, { "luxa-fit-profile-v1": SAMPLE_PROFILE });
    await page.goto("/physique.html");
    await page
      .getByRole("button", { name: /Valider mon programme Musculation/ })
      .click();
    const program = page.locator("[data-physique-program]");
    const week = program.locator(".sbd-week-card:not([hidden])");
    const session = week.locator(".custom-session").first();

    await session.getByText("Valider ma séance").click();
    await session.getByRole("button", { name: "Tout est réussi" }).click();
    const firstItem = session.locator(".session-tracker-item").first();
    await firstItem
      .getByRole("radio", { name: "Pas atteint", exact: true })
      .check();
    await firstItem.getByLabel("Répétitions réussies par série").fill("5");
    await session
      .getByRole("button", { name: "Enregistrer la séance" })
      .click();

    // Le programme est recalculé : la séance est validée, sans changer, et la
    // note apparaît sur la même séance de la semaine suivante.
    const updated = program
      .locator(".sbd-week-card:not([hidden]) .custom-session")
      .first();
    await expect(updated.locator(".session-tracker-state")).toContainText(
      "Validée le",
    );
    await expect(updated.locator(".program-adapt-note")).toHaveCount(0);
    await expect(
      program
        .locator(".sbd-week-card")
        .nth(1)
        .locator(".custom-session")
        .first()
        .locator(".program-adapt-note")
        .first(),
    ).toContainText("Dernière fois : 5 reps");
    const log = await readStorage(page, LOG_KEY);
    expect(log.sessions).toHaveLength(1);
    expect(log.sessions[0]).toMatchObject({ program: "physique", week: 0 });
    expect(log.sessions[0].items[0]).toMatchObject({
      done: false,
      actual: { reps: 5 },
    });
  });

  test("Force SBD : un objectif manqué baisse les charges suivantes", async ({
    page,
  }) => {
    await seedStorage(page, {
      "luxa-fit-profile-v1": SAMPLE_PROFILE,
      "luxa-fit-performance-v1": PERFORMANCE,
    });
    await page.goto("/force.html");
    await page.getByRole("button", { name: /Valider mon bloc SBD/ }).click();
    const results = page.locator("#sbd-program-results");
    const session = results
      .locator(".sbd-week-card:not([hidden]) .custom-session")
      .first();
    await session.getByText("Valider ma séance").click();
    await session.getByRole("button", { name: "Tout est réussi" }).click();
    const squat = session.locator(".session-tracker-item").first();
    await squat
      .getByRole("radio", { name: "Pas atteint", exact: true })
      .check();
    await squat.getByLabel("Répétitions réussies par série").fill("2");
    await session
      .getByRole("button", { name: "Enregistrer la séance" })
      .click();

    await expect(results.locator(".program-adapt-summary")).toContainText(
      "Squat −",
    );
  });

  test("Course : la vitesse réelle ajuste les allures du plan", async ({
    page,
  }) => {
    await seedStorage(page, {
      "luxa-fit-performance-v1": PERFORMANCE,
      [GOALS_KEY]: {
        sbd: null,
        hyrox: null,
        running: {
          distance: 5,
          time: 1290,
          date: inDays(56),
          start: inDays(0),
          weeklyKm: 25,
          longestKm: 8,
          frequency: 3,
        },
      },
      // Programme déjà validé : le plan s'affiche directement.
      [LOG_KEY]: {
        sessions: [],
        starts: { running: inDays(0) },
        programs: { running: { since: inDays(0), settings: {} } },
      },
    });
    await page.goto("/course.html");
    const results = page.locator("#running-program-results");
    await expect(results).toBeVisible();
    await expect(page.locator("[data-running-form]")).toBeHidden();
    await expect(page.locator("#running-goal-time")).toHaveValue("21:30");

    const session = results
      .locator(".sbd-week-card:not([hidden]) .custom-session")
      .nth(1);
    await session.getByText("Valider ma séance").click();
    await session
      .getByRole("radio", { name: "Pas atteint", exact: true })
      .check();
    // Allure en min/km par défaut : 5:00/km = 12 km/h.
    await expect(session.getByRole("radio", { name: "min/km" })).toBeChecked();
    await expect(session.getByRole("spinbutton")).toBeHidden();
    await selectDuration(session, "Allure moyenne sur les fractions", "5:00");
    await session
      .getByRole("button", { name: "Enregistrer la séance" })
      .click();

    await expect(results.locator(".program-adapt-summary")).toContainText(
      "Allures adaptées",
    );
    const log = await readStorage(page, LOG_KEY);
    expect(log.sessions[0].items[0].actual.speed).toBe(12);
  });

  test("Course : séances datées, du jour du départ au jour de la course", async ({
    page,
  }) => {
    await seedStorage(page, {
      "luxa-fit-performance-v1": PERFORMANCE,
      [GOALS_KEY]: {
        sbd: null,
        hyrox: null,
        running: {
          distance: 5,
          time: 1290,
          date: inDays(53),
          start: inDays(0),
          weeklyKm: 25,
          longestKm: 8,
          frequency: 3,
        },
      },
      [LOG_KEY]: {
        sessions: [],
        starts: { running: inDays(0) },
        programs: { running: { since: inDays(0), settings: {} } },
      },
    });
    await page.goto("/course.html");
    const dates = await page
      .locator("#running-program-results .session-date time")
      .evaluateAll((nodes) => nodes.map((node) => node.dateTime));
    // 3 séances par semaine : jours 1, 3 et 5 ; le test final le jour visé.
    expect(dates.slice(0, 3)).toEqual([inDays(0), inDays(2), inDays(4)]);
    expect(dates.at(-1)).toBe(inDays(53));
    expect([...dates].sort()).toEqual(dates);
    expect(new Set(dates).size).toBe(dates.length);
  });

  test("HYROX : un objectif chronométré fixe la durée du programme", async ({
    page,
  }) => {
    await seedStorage(page, { "luxa-fit-performance-v1": PERFORMANCE });
    await page.goto("/hyrox.html");
    await selectDuration(page, "Temps visé", "1:25:00");
    await page.locator("#hyrox-goal-date").fill(inDays(70));
    await page
      .getByRole("button", { name: /Valider mon programme HYROX/ })
      .click();

    const results = page.locator("#hyrox-program-results");
    // Les explications du programme sont repliées.
    await results.getByText("Comprendre mon programme").click();
    await expect(
      results.getByRole("heading", { level: 3, name: /course le/ }),
    ).toBeVisible();
    await expect(
      page.getByLabel("Sélectionner une semaine").locator("option"),
    ).toHaveCount(10);
    await expect(page.locator("#hyrox-program-target")).toBeDisabled();
    await expect(
      results.locator(".sbd-week-card:not([hidden]) .session-tracker"),
    ).not.toHaveCount(0);

    // Abandonner le programme retire l'objectif et rouvre le questionnaire.
    await page.getByRole("button", { name: "Abandonner le programme" }).click();
    await page.getByRole("button", { name: "Oui, abandonner" }).click();
    await expect(page.locator("#hyrox-program-target")).toBeEnabled();
    expect((await readStorage(page, GOALS_KEY)).hyrox).toBeNull();
  });
});

test.describe("Mobile : programmes en carrousel", () => {
  test("les séances d'une semaine se parcourent avec les pastilles J1, J2…", async ({
    page,
    isMobile,
  }) => {
    test.skip(!isMobile, "Carrousel réservé aux écrans étroits.");
    await seedStorage(page, { "luxa-fit-profile-v1": SAMPLE_PROFILE });
    await page.goto("/physique.html");
    await page
      .getByRole("button", { name: /Valider mon programme Musculation/ })
      .click();
    const week = page.locator(".sbd-week-card:not([hidden])");
    const days = week.locator('[data-mobile-carousel="program-days"]');
    await expect(days).toHaveAttribute("aria-roledescription", "carrousel");

    const chip = week.getByRole("button", { name: /^Jour 2 ·/ });
    await chip.click();
    await expect(chip).toHaveAttribute("aria-current", "true");
    await expect(days.locator(".custom-session").nth(1)).toBeInViewport();

    // Une séance validée est marquée sur sa pastille.
    const first = days.locator(".custom-session").first();
    await week.getByRole("button", { name: /^Jour 1 ·/ }).click();
    await first.getByText("Valider ma séance").click();
    await first.getByRole("button", { name: "Tout est réussi" }).click();
    await first.getByRole("button", { name: "Enregistrer la séance" }).click();
    await expect(
      page
        .locator(".sbd-week-card:not([hidden])")
        .getByRole("button", { name: /^Jour 1 · .*\(validée\)$/ }),
    ).toBeVisible();
  });
});
