import {
  test,
  expect,
  seedStorage,
  inDays,
  validateHybrid,
  SAMPLE_PROFILE,
} from "./fixtures.js";

// Suivi des programmes d'entraînement : ressenti, bilan de la semaine,
// semaine allégée, séances manquées, changement de rang, statistiques de
// l'accueil et courbes de progression.
test.use({ supabaseMode: "member" });

const PERFORMANCE = "luxa-fit-performance-v1";
const PROFILE = "luxa-fit-profile-v1";
const GOALS = "luxa-fit-goals-v1";
const LOG = "luxa-fit-training-log-v1";

// Records d'un membre de 75 kg au rang Champion partout.
const CHAMPION = {
  bench: 115,
  squat: 155,
  deadlift: 185,
  fiveKm: "19:00",
  tenKm: "39:30",
  hyrox: "1:10:00",
};
const RUN_GOAL = {
  distance: 10,
  time: 2280,
  weeklyKm: 40,
  longestKm: 12,
  frequency: 4,
};
const PAGES = {
  physique: "physique.html",
  sbd: "force.html",
  running: "course.html",
  hyrox: "hyrox.html",
  hybrid: "hyrox.html?formule=2",
};
const SETTINGS = {
  physique: { rank: "champion", duration: 60, days: 4 },
  sbd: { rank: "champion", level: "expert" },
  running: { rank: "champion" },
  hyrox: { rank: "champion", target: "chad" },
  hybrid: { rank: "champion", division: "open", gender: "men" },
};

// Programme validé il y a `ago` jours. Course et Hybride ont un objectif daté.
async function seedProgram(page, program, { ago = 0, settings = {} } = {}) {
  const since = inDays(-ago);
  const dates = { start: since, date: inDays(84 - ago) };
  await seedStorage(page, {
    [PERFORMANCE]: CHAMPION,
    [PROFILE]: SAMPLE_PROFILE,
    [GOALS]: {
      sbd: null,
      hyrox: null,
      running: program === "running" ? { ...RUN_GOAL, ...dates } : null,
      hybrid:
        program === "hybrid"
          ? { hyroxTime: 4080, distance: 10, runTime: 2280, ...dates }
          : null,
    },
    [LOG]: {
      sessions: [],
      starts: { [program]: since },
      programs: {
        [program]: { since, settings: { ...SETTINGS[program], ...settings } },
      },
    },
  });
  await page.goto(`/${PAGES[program]}`);
  await expect(page.locator(".sbd-week-card").first()).toBeAttached();
}

// Enregistre des séances dans le plan affiché.
const record = (page, program, sessions) =>
  page.evaluate(
    ([key, list]) => {
      const { plan } = window.LuxaTrainingLog.activeProgram(key).agenda;
      list.forEach((session) =>
        window.LuxaTrainingLog.record({
          program: key,
          plan,
          week: 0,
          title: "Séance test",
          items: [
            {
              key: "test",
              label: "Test",
              kind: "check",
              done: true,
              target: {},
            },
          ],
          ...session,
        }),
      );
    },
    [program, sessions],
  );
const weekMeta = (page, index) =>
  page.locator(".sbd-week-card").nth(index).locator(".sbd-week-meta");
const review = (page) =>
  page.getByRole("region", { name: /^Bilan de la semaine/ });

test("effort et douleur : enregistrés avec la séance et affichés", async ({
  page,
}) => {
  await seedProgram(page, "running");
  const tracker = page
    .locator(".sbd-week-card:not([hidden]) .session-tracker")
    .first();
  await tracker.getByText("Valider ma séance").click();
  await expect(
    tracker.getByRole("group", { name: /Ton effort/ }),
  ).toBeVisible();
  // Rien n'est choisi d'avance.
  await expect(tracker.locator("[data-rpe]:checked")).toHaveCount(0);
  await tracker.getByRole("button", { name: "Tout est réussi" }).click();
  await tracker.getByRole("radio", { name: /^10 sur 10/ }).check();
  await tracker.getByRole("checkbox", { name: "J'ai eu une douleur" }).check();
  await tracker.getByRole("button", { name: "Enregistrer la séance" }).click();
  await expect(tracker.locator(".session-tracker-state")).toContainText(
    "effort 10/10 · douleur signalée",
  );
  const saved = await page.evaluate(
    () => window.LuxaTrainingLog.list("running")[0],
  );
  expect(saved).toMatchObject({ rpe: 10, pain: true });
  await expect(review(page)).toContainText("Douleur signalée");
});

test("le ressenti règle la progression des charges et des allures", async ({
  page,
}) => {
  await seedProgram(page, "sbd");
  const factors = await page.evaluate(() => {
    const Log = window.LuxaTrainingLog;
    const run = (extra) => {
      Log.record({
        program: "sbd",
        plan: "essai",
        week: 0,
        day: 0,
        title: "Essai",
        items: [
          {
            key: "squat",
            label: "Squat",
            kind: "strength",
            done: true,
            target: { sets: 3, reps: 5, load: 100, rir: 2 },
          },
          {
            key: "course",
            label: "Course",
            kind: "run",
            done: true,
            target: { speed: 12 },
            actual: { speed: 12.4 },
          },
        ],
        ...extra,
      });
      return [
        Log.strengthAdjustment("sbd", "squat", "essai").factor,
        Log.speedAdjustment("sbd", "essai").factor,
      ];
    };
    return {
      none: run({}),
      easy: run({ feel: "facile" }),
      hard: run({ feel: "dur" }),
      tooHard: run({ feel: "trop-dur" }),
      pain: run({ feel: "facile", pain: true }),
    };
  });
  expect(factors.none[0]).toBeCloseTo(1.01);
  expect(factors.none[1]).toBeCloseTo(12.4 / 12);
  expect(factors.easy[0]).toBeCloseTo(1.02);
  expect(factors.hard).toEqual([1, 1]);
  expect(factors.tooHard[0]).toBeLessThan(1);
  expect(factors.tooHard[1]).toBeLessThan(1);
  expect(factors.pain).toEqual([1, 1]);
});

test("Mentalité : pas d'effort demandé", async ({ page }) => {
  await seedStorage(page, {
    [LOG]: {
      sessions: [],
      starts: {},
      programs: { mentalite: { since: inDays(0), settings: {} } },
    },
  });
  await page.goto("/mentalite.html");
  await page.getByText("Valider ma semaine").first().click();
  await expect(
    page.getByRole("button", { name: "Enregistrer ma semaine" }),
  ).toBeVisible();
  await expect(page.getByText(/Ton effort/)).toHaveCount(0);
});

for (const program of Object.keys(PAGES)) {
  test(`semaine allégée à la demande : ${program}`, async ({ page }) => {
    await seedProgram(page, program);
    const second = page.locator(".sbd-week-card").nth(1);
    const before = await second.textContent();
    await expect(review(page).getByRole("button")).toHaveCount(0);

    await record(page, program, [
      { day: 0, feel: "trop-dur" },
      { day: 1, feel: "trop-dur" },
    ]);
    const box = review(page);
    await expect(box).toContainText(/2 séances «\strop dur\s»/);
    await box.getByRole("button", { name: "Alléger la semaine 2" }).click();
    await expect(weekMeta(page, 1)).toContainText(/allégée à ta demande/);
    await expect(weekMeta(page, 0)).not.toContainText(/allégée à ta demande/);
    await expect(
      page.getByRole("heading", { name: "Bilan de la semaine 1" }),
    ).toBeFocused();
    expect(await second.textContent()).not.toBe(before);

    // Le choix survit au rechargement et s'annule.
    await page.reload();
    await review(page)
      .getByRole("button", { name: /Remettre la semaine 2/ })
      .click();
    await expect(weekMeta(page, 1)).not.toContainText(/allégée à ta demande/);
  });
}

test("Course : la semaine allégée fait environ 25 % de kilomètres en moins", async ({
  page,
}) => {
  await seedProgram(page, "running");
  const km = async () =>
    Number(
      (await weekMeta(page, 1).textContent())
        .match(/([\d,]+)\s*km/)[1]
        .replace(",", "."),
    );
  const before = await km();
  await record(page, "running", [
    { day: 0, pain: true },
    { day: 1, pain: true },
  ]);
  await review(page)
    .getByRole("button", { name: /Alléger/ })
    .click();
  const after = await km();
  expect(after / before).toBeGreaterThan(0.7);
  expect(after / before).toBeLessThan(0.8);
});

test("garder le programme : le choix n'est plus proposé", async ({ page }) => {
  await seedProgram(page, "physique");
  await record(page, "physique", [
    { day: 0, feel: "trop-dur" },
    { day: 1, feel: "trop-dur" },
  ]);
  await review(page)
    .getByRole("button", { name: "Garder le programme" })
    .click();
  await expect(review(page)).toContainText("Tu as choisi de garder");
  await expect(review(page).getByRole("button")).toHaveCount(0);
  await expect(weekMeta(page, 1)).not.toContainText(/allégée à ta demande/);
});

test("semaine suivante déjà légère : aucun allègement en plus", async ({
  page,
}) => {
  // Troisième semaine d'un bloc de 4 : la suivante est la semaine allégée.
  await seedProgram(page, "physique", { ago: 14 });
  await record(page, "physique", [
    { week: 2, day: 0, feel: "trop-dur" },
    { week: 2, day: 1, feel: "trop-dur" },
  ]);
  await expect(review(page)).toContainText(
    "La semaine 4 a déjà son propre dosage",
  );
  await expect(review(page).getByRole("button")).toHaveCount(0);
});

test("bilan de la semaine passée : régularité", async ({ page }) => {
  await seedProgram(page, "physique", { ago: 8 });
  await record(page, "physique", [{ day: 0, feel: "prevu" }]);
  const box = review(page);
  await expect(box).toContainText("Bilan de la semaine 1");
  await expect(box).toContainText("1 séance sur 4");
  await expect(box).toContainText("Il manque des séances");
});

test("séances manquées : jamais deux grosses séances empilées", async ({
  page,
}) => {
  // Physique, 4 séances (jours 1, 2, 4, 5) : validé il y a 2 jours, la
  // séance d'hier est manquée, aujourd'hui est libre mais demain est dur.
  await seedProgram(page, "physique", { ago: 2 });
  const box = page.getByRole("region", { name: /non validée/ });
  await box.locator("summary").click();
  await expect(box.getByRole("listitem")).toHaveCount(2);
  await expect(box).toContainText("laisse-la, deux grosses séances");
  await expect(box).not.toContainText("tu peux la faire aujourd'hui");
  await record(page, "physique", [{ day: 0 }, { day: 1 }]);
  await expect(box).toHaveCount(0);
});

test("séance manquée : rattrapable un jour libre, sans séance dure le lendemain", async ({
  page,
}) => {
  // Jour 5 manqué hier : aujourd'hui et demain sont des jours de repos.
  await seedProgram(page, "physique", { ago: 5 });
  await record(page, "physique", [{ day: 0 }, { day: 1 }, { day: 2 }]);
  const box = page.getByRole("region", { name: "Séance non validée" });
  await box.locator("summary").click();
  await expect(box.getByRole("listitem")).toHaveCount(1);
  await expect(box).toContainText("tu peux la faire aujourd'hui");
});

test("montée de rang : le nouveau volume commence la semaine suivante", async ({
  page,
}) => {
  await seedProgram(page, "hybrid", { settings: { rank: "bronze" } });
  const count = (index) =>
    page
      .locator(".sbd-week-card")
      .nth(index)
      .locator(".session-tracker")
      .count();
  expect([await count(0), await count(1)]).toEqual([7, 7]);
  const box = page.getByRole("region", {
    name: "Tu es passé au rang Champion",
  });
  await box.locator("summary").click();
  await box.getByRole("button", { name: "Passer au volume Champion" }).click();
  await expect(box).toHaveCount(0);
  expect([await count(0), await count(1)]).toEqual([7, 12]);
  // L'objectif et la validation du programme ne changent pas.
  const active = await page.evaluate(() =>
    window.LuxaTrainingLog.activeProgram("hybrid"),
  );
  expect(active.since).toBe(inDays(0));
  expect(active.settings).toMatchObject({
    rank: "bronze",
    nextRank: "champion",
    rankFrom: inDays(7),
  });
  expect(active.agenda.counts.slice(0, 2)).toEqual([7, 12]);
});

test("montée de rang : garder son volume", async ({ page }) => {
  await seedProgram(page, "sbd", { settings: { rank: "or" } });
  const box = page.getByRole("region", { name: /Tu es passé au rang/ });
  await box.locator("summary").click();
  await box.getByRole("button", { name: "Garder mon volume" }).click();
  await expect(box).toHaveCount(0);
  await page.reload();
  await expect(page.locator(".sbd-week-card").first()).toBeAttached();
  await expect(box).toHaveCount(0);
});

test("historique : plus de 400 séances gardées", async ({ page }) => {
  await page.goto("/dashboard.html");
  const total = await page.evaluate((key) => {
    const sessions = Array.from({ length: 900 }, (_, index) => ({
      program: "physique",
      plan: `plan-${Math.floor(index / 100)}`,
      week: Math.floor((index % 100) / 10),
      day: index % 10,
      title: "Séance",
      date: new Date(
        Date.UTC(2025, 0, 1 + Math.floor(index / 2)),
      ).toISOString(),
      items: [{ key: "a", label: "A", kind: "check", done: true }],
    }));
    localStorage.setItem(key, JSON.stringify({ sessions }));
    window.LuxaTrainingLog.record({
      ...sessions[0],
      plan: "nouveau",
      date: new Date().toISOString(),
    });
    return window.LuxaTrainingLog.list().length;
  }, LOG);
  expect(total).toBe(901);
});

test.describe("Accueil : statistiques du programme", () => {
  test("statistiques, bilan, prévision et courbes", async ({ page }) => {
    await seedProgram(page, "running", { ago: 15 });
    const day = (ago) => new Date(Date.now() - ago * 86400000).toISOString();
    const run = (speed) => [
      {
        key: "run-quality",
        label: "Intervalles",
        kind: "run",
        done: true,
        target: { speed: 15 },
        actual: { speed },
      },
    ];
    // Semaine 1 complète, semaine 2 à moitié, une séance cette semaine.
    await record(page, "running", [
      { week: 0, day: 0, date: day(15), items: run(15), feel: "prevu" },
      { week: 0, day: 1, date: day(14) },
      { week: 0, day: 2, date: day(12) },
      { week: 0, day: 3, date: day(11) },
      { week: 1, day: 0, date: day(8), items: run(15.4), feel: "dur" },
      { week: 1, day: 1, date: day(7) },
      { week: 2, day: 0, date: day(0), feel: "prevu" },
    ]);
    await page.goto("/index.html");
    const card = page.getByRole("article", { name: "Course" });
    await expect(card).toContainText(/Semaine 3 sur \d+/);
    // L'objectif est sur la carte : pas de carte « Mon objectif » en double.
    await expect(card).toContainText("10 km en 38:00");
    await expect(
      page.getByRole("article", { name: "Mon objectif" }),
    ).toBeHidden();
    await expect(card.getByText("Régularité", { exact: true })).toBeHidden();
    await card.getByText("Bilan et prévision").click();
    const tile = (name) => card.locator(".coach-stat", { hasText: name });
    await expect(tile("Semaine en cours")).toContainText("1 / 4");
    await expect(tile("Régularité")).toContainText("75 %");
    await expect(tile("Objectifs atteints")).toContainText("100 %");
    await expect(tile("Effort moyen")).toContainText("comme prévu");
    await expect(
      card.getByRole("region", { name: "Bilan de la semaine 2" }),
    ).toContainText("2 séances sur 4");
    const forecast = card.getByRole("region", { name: "Prévision" });
    await expect(forecast).toContainText("39:30 →");
    await expect(forecast).toContainText("Objectif 38:00");
    await expect(forecast).toContainText(/environ \d+ séances sur \d+/);
    await expect(
      forecast.getByRole("link", { name: "Voir l'analyse" }),
    ).toHaveAttribute("href", "historique.html#ameliorer");
    await card.getByText("Mes courbes").click();
    const charts = card.locator("details", { hasText: "Mes courbes" });
    await expect(
      charts.getByRole("img", { name: /Allure VMA et intervalles/ }),
    ).toBeVisible();
    await expect(
      charts.getByRole("img", { name: /Séances par semaine/ }),
    ).toBeVisible();
    // Les valeurs exactes restent accessibles sans la souris.
    await charts.getByText("Voir les valeurs").last().click();
    await expect(
      charts
        .getByRole("table", { name: "Allure VMA et intervalles" })
        .getByRole("cell", { name: "4:00/km" }),
    ).toBeVisible();
  });

  test("alléger depuis l'accueil change le programme", async ({ page }) => {
    await seedProgram(page, "physique");
    await record(page, "physique", [
      { day: 0, feel: "trop-dur" },
      { day: 1, feel: "trop-dur" },
    ]);
    await page.goto("/index.html");
    const card = page.getByRole("article", { name: "Musculation" });
    await card.getByRole("button", { name: "Alléger la semaine 2" }).click();
    await expect(card).toContainText("La semaine 2 est allégée");
    await page.goto("/physique.html");
    await expect(weekMeta(page, 1)).toContainText(/allégée à ta demande/);
  });

  test("programme jamais ouvert sur l'appareil : invitation à l'ouvrir", async ({
    page,
  }) => {
    await seedStorage(page, {
      [LOG]: {
        sessions: [],
        starts: {},
        programs: { sbd: { since: inDays(0), settings: {} } },
      },
    });
    await page.goto("/index.html");
    await expect(
      page.getByRole("article", { name: "Force SBD" }),
    ).toContainText("Ouvre ton programme une fois");
  });

  test("plan terminé : ni bilan ni prévision", async ({ page }) => {
    await seedProgram(page, "running", { ago: 90 });
    await page.goto("/index.html");
    const card = page.getByRole("article", { name: "Course" });
    await expect(card).toContainText("Ton plan est terminé");
    await expect(card.getByRole("region", { name: "Prévision" })).toHaveCount(
      0,
    );
  });
});

test("Progression : courbes de force tirées des séances validées", async ({
  page,
}) => {
  await page.goto("/historique.html#courbes");
  const charts = page.locator("[data-history-progress]");
  await expect(charts).toContainText("Aucune courbe pour l'instant");
  await page.evaluate(() => {
    [0, 7, 14].forEach((ago, index) =>
      window.LuxaTrainingLog.record({
        program: "sbd",
        plan: "essai",
        week: index,
        day: 0,
        title: "Séance",
        date: new Date(Date.now() - ago * 86400000).toISOString(),
        items: [
          {
            key: "squat",
            label: "Squat",
            kind: "strength",
            done: true,
            target: { sets: 3, reps: 1, rir: 0, load: 150 - 5 * index },
          },
        ],
      }),
    );
  });
  const squat = charts.getByRole("figure", { name: /Squat/ });
  await expect(squat).toContainText("150 kg · +10 kg");
  await expect(charts.getByRole("figure")).toHaveCount(2);
});

test("Hybride : validation par le questionnaire, calendrier enregistré", async ({
  page,
}) => {
  await seedStorage(page, {
    [PERFORMANCE]: CHAMPION,
    [PROFILE]: SAMPLE_PROFILE,
  });
  await page.goto("/hyrox.html?formule=2");
  await validateHybrid(page);
  const agenda = await page.evaluate(
    () => window.LuxaTrainingLog.activeProgram("hybrid").agenda,
  );
  expect(agenda.counts[0]).toBe(12);
  expect(agenda.end).toBe(inDays(70));
  expect(agenda.fixed).toContain(3);
});
