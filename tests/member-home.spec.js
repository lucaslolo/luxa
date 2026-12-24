import {
  test,
  expect,
  seedStorage,
  inDays,
  SAMPLE_PROFILE,
} from "./fixtures.js";

// Accueil membre (index.html #mon-espace) : l'univers du membre connecté,
// rendu par js/member-home.js à partir des objectifs, du journal et des
// performances.
const MEMBER = 'html[data-account="member"]';
const LOG_KEY = "luxa-fit-training-log-v1";
const GOALS_KEY = "luxa-fit-goals-v1";
const PERFORMANCE_KEY = "luxa-fit-performance-v1";
const PERFORMANCE = {
  bench: 60,
  squat: 80,
  deadlift: 100,
  fiveKm: "28:00",
  tenKm: "58:30",
  hyrox: "1:50:00",
};

function session(program, overrides = {}) {
  return {
    program,
    plan: "plan-test",
    week: 0,
    day: 0,
    title: "Jour 1",
    date: new Date().toISOString(),
    items: [
      {
        key: "squat",
        label: "Squat",
        kind: "strength",
        done: true,
        target: { sets: 3, reps: 8, load: 60 },
        actual: {},
      },
    ],
    ...overrides,
  };
}

function log(programs, sessions = []) {
  return {
    sessions,
    starts: Object.fromEntries(
      Object.entries(programs).map(([key, value]) => [key, value.since]),
    ),
    programs,
  };
}

async function openHome(page) {
  await page.goto("/index.html");
  await expect(page.locator(MEMBER)).toBeAttached();
  const home = page.locator("#mon-espace");
  await expect(home).toBeVisible();
  return home;
}

test.describe("Accueil membre", () => {
  test.use({ supabaseMode: "member" });

  test("bonjour", async ({ page }) => {
    const home = await openHome(page);
    await expect(home.getByRole("heading", { level: 1 })).toHaveText(
      "Bonjour, membre.",
    );
  });

  test("sans programme", async ({ page }) => {
    const home = await openHome(page);
    // Aucune séance : la bande « Ma semaine » n'apparaît pas.
    await expect(home.getByRole("group", { name: "Ma semaine" })).toBeHidden();
    const programs = home.locator("[data-member-programs]");
    await expect(programs.getByText("Choisis ton programme")).toBeVisible();
    // Refonte (R-B) : les trois piliers, vers « Mes programmes » ; Mentalité
    // est bientôt disponible, sans lien.
    const links = programs.getByRole("link");
    await expect(links).toHaveCount(2);
    for (const [name, href] of [
      [/^Entraînement/, "programmes.html#entrainement"],
      [/^Nutrition/, "programmes.html#nutrition"],
    ]) {
      await expect(programs.getByRole("link", { name })).toHaveAttribute(
        "href",
        href,
      );
    }
    await expect(programs.getByText("Bientôt disponible.")).toBeVisible();
  });

  test("programme en cours", async ({ page }) => {
    await seedStorage(page, {
      [LOG_KEY]: log({ physique: { since: inDays(-8), settings: {} } }, [
        session("physique"),
      ]),
    });
    const home = await openHome(page);
    const card = home.getByRole("article", { name: "Musculation" });
    await expect(card).toBeVisible();
    await expect(card).toContainText("Semaine 2");
    await expect(card).toContainText("1 séance validée cette semaine");
    await expect(card.getByText("Séance réussie")).toHaveClass(/is-reussie/);
    await expect(
      card.getByRole("link", { name: /Voir ma prochaine séance/ }),
    ).toHaveAttribute("href", "physique.html#programme");
    await expect(home.getByText("Choisis ton programme")).toHaveCount(0);
  });

  test("ma semaine : jour par jour, régularité", async ({ page }) => {
    const ago = (days) => new Date(Date.now() - days * 86400000).toISOString();
    await seedStorage(page, {
      [LOG_KEY]: log({ physique: { since: inDays(-20), settings: {} } }, [
        session("physique", { date: ago(14), day: 0 }),
        session("physique", { date: ago(7), day: 1 }),
        session("physique", { date: new Date().toISOString(), day: 2 }),
      ]),
    });
    const home = await openHome(page);
    const week = home.getByRole("group", { name: "Ma semaine" });
    await expect(week).toBeVisible();
    await expect(week).toContainText("1 séance faite");
    await expect(week).toContainText("3 semaines d'affilée");
    await expect(week.getByRole("listitem")).toHaveCount(7);
    await expect(week.locator('[aria-current="date"]')).toContainText(
      ": faite",
    );
  });

  test("ma semaine : faite, non faite et prévue, selon le calendrier du programme", async ({
    page,
  }) => {
    // Mercredi ; programme validé lundi, 4 séances (jours 1, 2, 4 et 5).
    await page.clock.setFixedTime(new Date(2026, 11, 23, 12));
    await seedStorage(page, {
      "luxa-fit-profile-v1": SAMPLE_PROFILE,
      [LOG_KEY]: log({
        physique: { since: "2026-12-21", settings: { duration: 60, days: 4 } },
      }),
    });
    await page.goto("/physique.html");
    await page.evaluate(() => {
      const { plan } = window.LuxaTrainingLog.activeProgram("physique").agenda;
      window.LuxaTrainingLog.record({
        program: "physique",
        plan,
        week: 0,
        day: 0,
        title: "Jour 1",
        // Faite un autre jour que prévu : comptée une fois, à sa date prévue.
        date: new Date(2026, 11, 22, 18).toISOString(),
        items: [
          { key: "a", label: "A", kind: "check", target: {}, done: true },
        ],
      });
    });
    const home = await openHome(page);
    const week = home.getByRole("group", { name: "Ma semaine" });
    await expect(week.getByRole("listitem")).toContainText([
      "lundi 21 : faite",
      "mardi 22 : non faite",
      "mercredi 23 : repos",
      "jeudi 24 : prévue",
      "vendredi 25 : prévue",
      "samedi 26 : repos",
      "dimanche 27 : repos",
    ]);
    await expect(week).toContainText("1 séance faite sur 4");
  });

  test("ma semaine : une case pour la course, une pour le HYROX", async ({
    page,
  }) => {
    // Mercredi ; deux séances par jour, du lundi au samedi.
    await page.clock.setFixedTime(new Date(2026, 11, 16, 12));
    await seedStorage(page, {
      "luxa-fit-profile-v1": SAMPLE_PROFILE,
      [PERFORMANCE_KEY]: PERFORMANCE,
      [GOALS_KEY]: {
        hybrid: {
          start: "2026-12-14",
          date: "2027-02-20",
          hyroxTime: 6000,
          distance: 10,
          runTime: 3300,
        },
      },
      [LOG_KEY]: log({
        hybrid: {
          since: "2026-12-14",
          config: { engine: "hybrid-5" },
          settings: {
            rank: "or",
            rhythm: "performance",
            sessions: 6,
            rest: "7",
            perDay: 2,
          },
        },
      }),
    });
    await page.goto("/hyrox.html?formule=2");
    await expect(page.locator(".sbd-week-card").first()).toBeAttached();
    await page.evaluate(() => {
      const { plan } = window.LuxaTrainingLog.activeProgram("hybrid").agenda;
      // Lundi matin et soir, mardi soir seulement.
      [
        [0, 14],
        [1, 14],
        [3, 15],
      ].forEach(([day, date]) =>
        window.LuxaTrainingLog.record({
          program: "hybrid",
          plan,
          week: 0,
          day,
          title: "Essai",
          date: new Date(2026, 11, date, 18).toISOString(),
          items: [
            { key: "a", label: "A", kind: "check", target: {}, done: true },
          ],
        }),
      );
    });
    const home = await openHome(page);
    const week = home.getByRole("group", { name: "Ma semaine" });
    const days = week.getByRole("listitem");
    await expect(days).toContainText([
      "lundi 14 : faite (Course), faite (HYROX)",
      "mardi 15 : non faite (Course), faite (HYROX)",
      "mercredi 16 : prévue (Course), prévue (HYROX)",
      "jeudi 17 : prévue (Course), prévue (HYROX)",
      "vendredi 18 : prévue (Course), prévue (HYROX)",
      "samedi 19 : prévue (Course), prévue (HYROX)",
      "dimanche 20 : repos",
    ]);
    await expect(days.first().locator(".member-week-mark")).toHaveCount(2);
    await expect(days.first().locator(".member-week-mark.is-run")).toHaveCSS(
      "background-color",
      "rgb(124, 196, 255)",
    );
    await expect(week.locator("[data-member-week-summary]")).toHaveText(
      "3 séances faites sur 12CourseHYROXNon faitePrévue",
    );
  });

  test("objectif daté", async ({ page }) => {
    await seedStorage(page, {
      [GOALS_KEY]: {
        running: {
          start: inDays(-1),
          date: inDays(30),
          distance: 10,
          time: 2700,
        },
      },
      [PERFORMANCE_KEY]: { ...PERFORMANCE, tenKm: "44:00" },
      [LOG_KEY]: log({ running: { since: inDays(-1), settings: {} } }),
    });
    const home = await openHome(page);
    const goal = home.getByRole("article", { name: "Mon objectif" });
    await expect(goal).toContainText("J−30");
    await expect(goal).toContainText("10 km en 45:00");
    await expect(goal.locator(".goal-badge")).toHaveText("Déjà atteint");
    const course = home.getByRole("article", { name: "Course" });
    await expect(course).toContainText("J−30");
    // Objectif porté par la carte dès que le calendrier du plan est connu.
    await expect(course).not.toContainText("10 km en 45:00");
    // 1 jour écoulé sur 31 : 3 % du plan.
    await expect(
      course.getByRole("progressbar", { name: "Avancement du plan" }),
    ).toHaveAttribute("value", "3");
    await expect(
      course.getByRole("link", { name: /Voir ma prochaine séance/ }),
    ).toHaveAttribute("href", "course.html#programme");
  });

  test("carte Nutrition", async ({ page }) => {
    await seedStorage(page, {
      "luxa-fit-profile-v1": SAMPLE_PROFILE,
      "luxa-fit-nutrition-v1": {
        weighIns: [{ date: inDays(0), kg: 74 }],
      },
      [LOG_KEY]: log({
        nutrition: {
          since: inDays(-2),
          settings: { mode: "maintien" },
        },
      }),
    });
    const home = await openHome(page);
    const card = home
      .locator("[data-member-programs]")
      .getByRole("article", { name: "Nutrition" });
    await expect(card).toContainText("Semaine 1");
    await expect(card).toContainText(/\d[\d\s]* kcal aujourd'hui/);
    await expect(card).toContainText("Dernière pesée : 74 kg");
    await expect(card).not.toContainText("séance");
    await expect(
      card.getByRole("link", { name: /Voir mon menu du jour/ }),
    ).toHaveAttribute("href", "nutrition.html#programme");
  });

  test("carte Nutrition sans profil ni pesée", async ({ page }) => {
    await seedStorage(page, {
      [LOG_KEY]: log({ nutrition: { since: inDays(0), settings: {} } }),
    });
    const home = await openHome(page);
    const card = home
      .locator("[data-member-programs]")
      .getByRole("article", { name: "Nutrition" });
    await expect(card).toContainText("Dernière pesée : —");
    await expect(card).not.toContainText("kcal aujourd'hui");
    await expect(
      card.getByRole("link", { name: "Compléter mon profil" }),
    ).toHaveAttribute("href", "dashboard.html#profil");
  });

  test("plusieurs programmes, aucun record", async ({ page }) => {
    await seedStorage(page, {
      [LOG_KEY]: log({
        physique: { since: inDays(-3), settings: {} },
        hybrid: { since: inDays(-1), settings: {} },
      }),
    });
    const home = await openHome(page);
    const programs = home.locator("[data-member-programs]");
    await expect(programs.getByRole("article")).toHaveCount(2);
    await expect(
      programs.getByRole("article", { name: "Musculation" }),
    ).toContainText("Dernière séance : —");
    await expect(
      programs.getByRole("article", { name: "HYROX" }),
    ).toContainText("0 séance validée cette semaine");
    const goal = home.getByRole("article", { name: "Mon objectif" });
    await expect(goal).toContainText("Aucun objectif daté");
    await expect(
      goal.getByRole("link", { name: "Fixer un objectif" }),
    ).toHaveAttribute("href", "historique.html#ameliorer");
    await expect(home.locator("[data-member-ranks]")).toContainText(
      "Renseigne tes trois 1RM pour être classé.",
    );
  });

  test("mes niveaux d'entraînement", async ({ page }) => {
    await seedStorage(page, {
      "luxa-fit-profile-v1": SAMPLE_PROFILE,
      [PERFORMANCE_KEY]: PERFORMANCE,
    });
    const rankNames = (scope) =>
      scope
        .locator("[data-member-rank] [role='img']")
        .evaluateAll((nodes) =>
          nodes.map((node) => node.getAttribute("aria-label")),
        );
    const home = await openHome(page);
    const ranks = home.locator("[data-member-ranks]");
    await expect(
      ranks.getByRole("heading", { name: "Mes niveaux d'entraînement" }),
    ).toBeVisible();
    await expect(
      ranks.locator('[data-member-rank="strength"]').getByRole("img"),
    ).toHaveAccessibleName("Rang Force : Argent");
    const onHome = await rankNames(ranks);

    await page.goto("/dashboard.html#saisie");
    const dashboard = page.locator("[data-member-ranks]");
    await expect(
      dashboard.locator('[data-member-rank="strength"]').getByRole("img"),
    ).toHaveAccessibleName("Rang Force : Argent");
    expect(onHome).toHaveLength(4);
    expect(onHome[0]).toBe("Rang Musculation : En progression");
    expect(await rankNames(dashboard)).toEqual(onHome);
  });

  test("niveau Musculation : rang, avancement et détail d'après les notes", async ({
    page,
  }) => {
    const home = await openHome(page);
    const level = home.locator('[data-member-rank="physique"]');
    await expect(level).toContainText("Note tes six grands muscles");
    await page.evaluate(() =>
      window.LuxaTrainingLog.addAssessment({
        on: "2026-01-05",
        overall: 5.5,
        muscles: {
          chest: 6,
          back: 6,
          shoulders: 6,
          quads: 5,
          hamstrings: 5,
          glutes: 5,
        },
      }),
    );
    await expect(level.getByRole("img").first()).toHaveAccessibleName(
      "Rang Musculation : Or",
    );
    await expect(level).toContainText("92 % vers Elite");
    await home
      .getByRole("button", { name: "Voir le détail : Musculation" })
      .click();
    await expect(
      level.locator(".rank-detail").getByRole("listitem"),
    ).toHaveText(/Moyenne de tes notes\s*5,5\s\/\s10\s*Elite : Moyenne 6\/10/);
  });

  test("téléphone : deux rangs par ligne, et deux détails ouverts l'un sous l'autre", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 800 });
    const home = await openHome(page);
    const boxes = async (selector) =>
      Promise.all(
        ["physique", "strength", "running", "hyrox"].map((system) =>
          home
            .locator(`[data-member-rank="${system}"] ${selector}`)
            .boundingBox(),
        ),
      );
    for (const name of ["Musculation", "Force", "Course", "HYROX"])
      await home
        .getByRole("button", { name: `Voir le détail : ${name}` })
        .click();
    const heads = await boxes(".member-rank-head");
    expect(heads[1].y).toBe(heads[0].y);
    expect(heads[1].x).toBeGreaterThan(heads[0].x);
    expect(heads[3].y).toBe(heads[2].y);
    const details = await boxes(".rank-detail");
    expect(details[1].y).toBeGreaterThan(details[0].y + details[0].height);
    expect(heads[2].y).toBeGreaterThan(details[1].y + details[1].height);
    expect(details[3].y).toBeGreaterThan(details[2].y + details[2].height);
  });

  test("mise à jour", async ({ page }) => {
    await seedStorage(page, {
      [LOG_KEY]: log({ physique: { since: inDays(-2), settings: {} } }),
    });
    const home = await openHome(page);
    const card = home.getByRole("article", { name: "Musculation" });
    await expect(card).toContainText("0 séance validée cette semaine");
    await page.evaluate(
      (entry) => {
        // record() enregistre la séance et émet luxafit:trainingchange.
        window.LuxaTrainingLog.record(entry);
      },
      session("physique", { date: undefined }),
    );
    await expect(card).toContainText("1 séance validée cette semaine");
    await expect(card.getByText("Séance réussie")).toBeVisible();
  });
});

test.describe("Accueil membre : mise en page", () => {
  test.use({ supabaseMode: "member", realFonts: true });

  // Demandes du propriétaire : les rangs au centre (22/12/2026), sans leur nom
  // sous le badge (23/12/2026).
  test("les rangs sont au centre de leur colonne", async ({
    page,
    isMobile,
  }) => {
    await seedStorage(page, {
      "luxa-fit-profile-v1": SAMPLE_PROFILE,
      [PERFORMANCE_KEY]: { ...PERFORMANCE, hyrox: "" },
    });
    const home = await openHome(page);
    const middle = async (locator) => {
      const box = await locator.boundingBox();
      return box.x + box.width / 2;
    };
    const rows = home.locator("[data-member-rank]");
    await expect(rows).toHaveCount(4);
    const tops = new Set();
    for (const row of await rows.all()) {
      const center = await middle(row.locator(".member-rank-meta"));
      tops.add(
        Math.round((await row.locator("strong").first().boundingBox()).y),
      );
      const badge = await middle(row.locator(".rank-logo-mark"));
      expect(Math.abs(badge - center)).toBeLessThanOrEqual(1);
      await expect(row.locator(".rank-logo-name")).toBeHidden();
      await expect(row.getByRole("img")).toHaveAccessibleName(/^Rang /);
    }
    // Côte à côte ; sur téléphone, deux par ligne.
    expect(tops.size).toBe(isMobile ? 2 : 1);
  });

  // Profil de 75 kg, homme : squat et couché Elite, soulevé de terre Champion.
  const openDetail = async (page, stations = {}) => {
    await seedStorage(page, {
      "luxa-fit-profile-v1": SAMPLE_PROFILE,
      [PERFORMANCE_KEY]: {
        bench: 100,
        squat: 140,
        deadlift: 180,
        fiveKm: "22:30",
        hyrox: "1:28:00",
      },
      "luxa-fit-hyrox-race-v1": {
        version: 1,
        profile: {
          format: "solo",
          division: "open",
          gender: "men",
          ageGroup: "25-29",
        },
        segments:
          "skiErg sledPush sledPull burpees row farmersCarry sandbagLunges wallBalls"
            .split(" ")
            .flatMap((id, index) => [
              { id: `run${index + 1}`, seconds: null },
              { id, seconds: stations[id] ?? null },
            ]),
        runTotalSeconds: null,
        roxzoneSeconds: null,
        bestRunSeconds: null,
        penaltySeconds: 0,
      },
    });
    const home = await openHome(page);
    const panel = (system) =>
      home.locator(`[data-member-rank="${system}"] .rank-detail`);
    const toggle = (name) =>
      home.getByRole("button", { name: `Voir le détail : ${name}` });
    return { home, panel, toggle };
  };

  test("détail d'un rang : valeurs et prochain rang de chaque ligne, au toucher et au clavier", async ({
    page,
  }) => {
    // SkiErg en 4:20, sled push plus rapide que les Elite 15.
    const { panel, toggle } = await openDetail(page, {
      skiErg: 260,
      sledPush: 130,
    });
    await expect(panel("strength")).toBeHidden();
    await toggle("Force").click();
    await expect(toggle("Force")).toHaveAttribute("aria-expanded", "true");
    await expect(panel("strength")).toContainText("prochain rang");
    await expect(panel("strength").getByRole("listitem")).toHaveText([
      /Squat\s*140\skg\s*Champion : 150\skg$/,
      /Développé couché\s*100\skg\s*Champion : 112,5\skg$/,
      /Soulevé de terre\s*180\skg\s*Chad : 217,5\skg$/,
    ]);
    await expect(
      panel("strength").getByRole("img", { name: "Rang Champion" }),
    ).toHaveCount(1);
    await toggle("Force").click();
    await expect(panel("strength")).toBeHidden();

    await toggle("Course").focus();
    await page.keyboard.press("Enter");
    await expect(panel("running").getByRole("listitem")).toHaveCount(4);
    await expect(panel("running")).toContainText(/5 km\s*22:30/);
    await expect(panel("running")).toContainText(/Marathon\s*À renseigner/);
    await page.keyboard.press("Escape");
    await expect(panel("running")).toBeHidden();

    await toggle("HYROX").click();
    await expect(panel("hyrox").getByRole("listitem")).toHaveCount(10);
    await expect(panel("hyrox")).toContainText(
      /Course \+ Roxzone\s*À renseigner\s*Bronze : Course terminée/,
    );
    await expect(panel("hyrox")).toContainText(
      /Course complète\s*1:28:00\s*Elite : 1:25:00/,
    );
    await expect(panel("hyrox")).toContainText(
      /Rameur\s*À renseigner\s*Bronze : Station terminée/,
    );
    await expect(panel("hyrox")).toContainText(/SkiErg\s*4:20\s*Chad : 4:0\d/);
    await expect(panel("hyrox")).toContainText(
      /Sled Push\s*2:10\s*Rang maximal/,
    );
    await expect(panel("hyrox")).toContainText("estimés");
  });

  test("détail d'un rang : la souris l'ouvre et le ferme, un clic le garde", async ({
    page,
    isMobile,
  }) => {
    test.skip(isMobile, "Pas de souris sur téléphone.");
    const { home, panel, toggle } = await openDetail(page);
    const badge = (system) =>
      home.locator(`[data-member-rank="${system}"] .rank-logo`).first();
    const title = home.getByRole("heading", {
      name: "Mes niveaux d'entraînement",
    });
    // Page plus courte : les rangs sont en bas de l'écran. On les place au
    // milieu, sinon le défilement automatique éloignerait la souris du rang.
    await page.evaluate(() => document.fonts.ready);
    await badge("strength").evaluate((node) =>
      node.scrollIntoView({ block: "center", behavior: "instant" }),
    );
    await badge("strength").hover();
    await expect(panel("strength")).toBeVisible();
    // La souris descend dans le détail sans le fermer.
    await panel("strength").getByText("Soulevé de terre").hover();
    await expect(panel("strength")).toBeVisible();
    await badge("running").hover();
    await expect(panel("strength")).toBeHidden();
    await expect(panel("running")).toBeVisible();
    await title.hover();
    await expect(panel("running")).toBeHidden();

    await toggle("HYROX").click();
    await title.hover();
    await expect(panel("hyrox")).toBeVisible();
    await title.click();
    await expect(panel("hyrox")).toBeHidden();
  });

  test("détail d'un rang : aucune performance, puis un record enregistré", async ({
    page,
  }) => {
    const home = await openHome(page);
    const panel = home.locator('[data-member-rank="strength"] .rank-detail');
    await home.getByRole("button", { name: "Voir le détail : Force" }).click();
    await expect(panel).toContainText(
      /Squat\s*À renseigner\s*Bronze : 52,5\skg/,
    );
    await expect(panel.getByText("À renseigner")).toHaveCount(3);
    await page.evaluate(() =>
      window.luxaFitPerformance.saveRecord("squat", 140),
    );
    await expect(panel).toContainText(/Squat\s*140\skg/);
    const overflow = await page.evaluate(
      () =>
        document.documentElement.scrollWidth -
        document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
  });

  for (const [label, seed] of [
    ["sans programme", {}],
    [
      "avec programmes et objectif",
      {
        [GOALS_KEY]: {
          hybrid: {
            start: inDays(-1),
            date: inDays(60),
            hyroxTime: 5400,
            distance: 10,
            runTime: 2700,
          },
        },
        [PERFORMANCE_KEY]: PERFORMANCE,
        "luxa-fit-profile-v1": SAMPLE_PROFILE,
        [LOG_KEY]: log(
          {
            physique: { since: inDays(-10), settings: {} },
            hybrid: { since: inDays(-1), settings: {} },
          },
          [session("physique")],
        ),
      },
    ],
  ]) {
    test(`pas de débordement horizontal (${label})`, async ({ page }) => {
      await seedStorage(page, seed);
      await openHome(page);
      await page.evaluate(() => document.fonts.ready);
      const overflow = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        width: document.documentElement.clientWidth,
      }));
      expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.width);
    });
  }
});

test.describe("Accueil membre : visiteur", () => {
  test.use({ supabaseMode: "fake" });

  test("visiteur", async ({ page }) => {
    await page.goto("/index.html");
    await expect(page.locator('html[data-account="visitor"]')).toBeAttached();
    await expect(page.locator("#mon-espace")).toBeHidden();
    await expect(page.locator("[data-account-gate]")).toHaveCount(0);
  });
});
