import {
  test,
  expect,
  seedStorage,
  inDays,
  SAMPLE_PROFILE,
} from "./fixtures.js";

// Séances entièrement « Non fait » (non effectuées, jamais ratées) et
// modification d'une ancienne séance sans réécrire son objectif d'origine.
test.use({ supabaseMode: "member" });

const LOG = "luxa-fit-training-log-v1";
const PERFORMANCE = {
  bench: 100,
  squat: 140,
  deadlift: 170,
  fiveKm: "22:30",
  tenKm: "47:00",
  hyrox: "1:15:00",
};
const PROGRAMS = {
  physique: { page: "physique.html", settings: { duration: 60, days: 4 } },
  sbd: { page: "force.html", settings: { level: "expert" } },
  running: { page: "course.html", settings: {} },
  hyrox: { page: "hyrox.html", settings: { target: "chad" } },
  hybrid: { page: "hyrox.html?formule=2", settings: {} },
  mentalite: { page: "mentalite.html", settings: { priority: "sommeil" } },
};
const TRAINING = ["physique", "sbd", "running", "hyrox", "hybrid"];

async function openProgram(page, program, ago = 0) {
  const since = inDays(-ago);
  const dates = { start: since, date: inDays(84 - ago) };
  await seedStorage(page, {
    "luxa-fit-profile-v1": SAMPLE_PROFILE,
    "luxa-fit-performance-v1": PERFORMANCE,
    "luxa-fit-goals-v1": {
      running:
        program === "running"
          ? {
              distance: 10,
              time: 2700,
              weeklyKm: 30,
              longestKm: 10,
              frequency: 3,
              ...dates,
            }
          : null,
      hybrid:
        program === "hybrid"
          ? { hyroxTime: 4400, distance: 10, runTime: 2760, ...dates }
          : null,
    },
    [LOG]: {
      sessions: [],
      starts: { [program]: since },
      programs: { [program]: { since, settings: PROGRAMS[program].settings } },
    },
  });
  await page.goto(`/${PROGRAMS[program].page}`);
  await expect(page.locator(".sbd-week-card").first()).toBeAttached();
}

const trackerOf = (page, index = 0) =>
  page.locator(".sbd-week-card:not([hidden]) .session-tracker").nth(index);
const openForm = async (tracker) => {
  await tracker.locator("summary").click();
  await expect(tracker.locator("form")).toBeVisible();
};
const exercises = (scope) => scope.getByRole("radiogroup");
const answer = (scope, index, name) =>
  exercises(scope).nth(index).getByRole("radio", { name, exact: true }).check();
const isAnswered = (scope, index, name) =>
  expect(
    exercises(scope).nth(index).getByRole("radio", { name, exact: true }),
  ).toBeChecked();
const save = (scope) => scope.getByRole("button", { name: /^Enregistrer/ });
const state = (tracker) => tracker.locator(".session-tracker-state");
const sessionsOf = (page, program) =>
  page.evaluate((key) => window.LuxaTrainingLog.list(key), program);

// Enregistre des séances dans le plan affiché : « skipped » (tout « Non
// fait »), « failed » (résultat réel trop bas) ou « done ».
const RESULTS = {
  skipped: { done: false, actual: {} },
  failed: { done: false, actual: { reps: 2, load: 60 } },
  done: { done: true, actual: {} },
};
const record = (page, program, sessions) =>
  page.evaluate(
    ([key, list]) => {
      const Log = window.LuxaTrainingLog;
      const { agenda } = Log.activeProgram(key);
      list.forEach(({ result, ...session }) =>
        Log.record({
          program: key,
          plan: agenda?.plan ?? "test",
          week: 0,
          title: "Séance test",
          items: [
            {
              key: "squat",
              label: "Squat · 4 × 4",
              kind: "strength",
              target: { sets: 4, reps: 4, load: 100 },
              ...result,
            },
          ],
          ...session,
        }),
      );
    },
    [
      program,
      sessions.map((entry) => ({ ...entry, result: RESULTS[entry.result] })),
    ],
  );
const review = (page) =>
  page.getByRole("region", { name: /^Bilan de la semaine/ });

// ---- Correction 1 : séance non effectuée --------------------------------------
for (const program of Object.keys(PROGRAMS)) {
  test(`${program} : tout « Non fait » s'affiche « Non effectuée »`, async ({
    page,
  }) => {
    await openProgram(page, program);
    const tracker = trackerOf(page);
    await openForm(tracker);
    const total = await exercises(tracker).count();
    for (let index = 0; index < total; index += 1)
      await answer(tracker, index, "Non fait");
    await save(tracker).click();
    await expect(state(tracker)).toContainText("Non effectuée");
    await expect(state(tracker)).not.toContainText(/ratée|terminée|Validée/);
    // Elle reste dans l'historique, sans compter comme une séance faite.
    expect(await sessionsOf(page, program)).toHaveLength(1);
    const stats = await page.evaluate(() => window.LuxaTrainingLog.stats());
    expect(stats).toMatchObject({
      total: 0,
      skipped: 1,
      lastFourWeeks: 0,
      streak: 0,
      successRate: null,
    });
  });
}

for (const program of TRAINING) {
  test(`${program} : deux séances non effectuées ne font pas alléger`, async ({
    page,
  }) => {
    await openProgram(page, program);
    await record(page, program, [
      { day: 0, result: "skipped" },
      { day: 1, result: "skipped" },
    ]);
    const box = review(page);
    await expect(box).toContainText(/0 séance sur \d/);
    await expect(box).toContainText("2 séances non effectuées");
    await expect(box).not.toContainText(/fatigue|ratée|objectifs atteints/);
    await expect(box.getByRole("button", { name: /Alléger/ })).toHaveCount(0);
  });

  test(`${program} : deux séances vraiment ratées font toujours alléger`, async ({
    page,
  }) => {
    await openProgram(page, program);
    await record(page, program, [
      { day: 0, result: "failed" },
      { day: 1, result: "failed" },
    ]);
    await expect(review(page)).toContainText("2 séances ratées");
    await expect(review(page)).toContainText(/2 séances sur \d/);
  });
}

test("ressenti d'une séance non effectuée ignoré, douleur gardée", async ({
  page,
}) => {
  await openProgram(page, "physique");
  await record(page, "physique", [
    { day: 0, result: "skipped", feel: "trop-dur" },
    { day: 1, result: "skipped", feel: "trop-dur" },
  ]);
  await expect(review(page)).not.toContainText("fatigue");
  await record(page, "physique", [
    { day: 0, result: "skipped", pain: true },
    { day: 1, result: "skipped", pain: true },
  ]);
  await expect(review(page)).toContainText("2 séances avec douleur");
});

test("semaine passée sans séance faite : conseil de régularité", async ({
  page,
}) => {
  await openProgram(page, "physique", 8);
  await record(page, "physique", [
    { day: 0, result: "skipped" },
    { day: 1, result: "skipped" },
    { day: 2, result: "skipped" },
    { day: 3, result: "done" },
  ]);
  await expect(review(page)).toContainText("1 séance sur 4");
  await expect(review(page)).toContainText("3 séances non effectuées");
  await expect(review(page)).toContainText("Il manque des séances");
});

test("une séance non effectuée reste signalée comme manquée", async ({
  page,
}) => {
  await openProgram(page, "physique", 5);
  await record(page, "physique", [
    { day: 0, result: "done" },
    { day: 1, result: "done" },
    { day: 2, result: "done" },
    { day: 3, result: "skipped" },
  ]);
  const box = page.getByRole("region", { name: "Séance manquée" });
  await box.locator("summary").click();
  await expect(box.getByRole("listitem")).toHaveCount(1);
  await expect(box).toContainText("non effectuée");
  await expect(box).toContainText("tu peux la faire aujourd'hui");
});

test("Hybride : l'alerte « trop dur » ignore les séances non effectuées", async ({
  page,
}) => {
  await openProgram(page, "hybrid");
  const struggle = () =>
    page.evaluate(() => {
      const Log = window.LuxaTrainingLog;
      return Log.struggle("hybrid", Log.activeProgram("hybrid").agenda.plan);
    });
  await record(page, "hybrid", [
    { day: 0, result: "skipped" },
    { day: 1, result: "skipped" },
    { day: 2, result: "skipped" },
  ]);
  expect(await struggle()).toMatchObject({
    tooHard: false,
    failed: 0,
    considered: 0,
    total: 3,
  });
  // Intercalées, elles ne cachent pas non plus de vrais échecs.
  await record(page, "hybrid", [
    { day: 3, result: "failed" },
    { day: 4, result: "failed" },
    { day: 5, result: "failed" },
    { day: 6, result: "skipped" },
  ]);
  expect(await struggle()).toMatchObject({
    tooHard: true,
    failed: 3,
    considered: 3,
  });
});

test("accueil et Progression : régularité sans les séances non effectuées", async ({
  page,
}) => {
  await openProgram(page, "physique", 8);
  await record(page, "physique", [
    { day: 0, result: "done" },
    { day: 1, result: "skipped" },
    { day: 2, result: "skipped" },
    { day: 3, result: "skipped" },
  ]);
  await page.goto("/index.html");
  const card = page.locator('[data-member-program="physique"]');
  await expect(card).toContainText("25 %");
  await expect(card).toContainText("Non effectuée");
  await expect(page.locator("[data-member-week]")).toContainText("1 séance");
  await page.goto("/historique.html");
  const tiles = page.locator("[data-coach-stats]");
  await expect(tiles).toContainText(/Séances validées\s*1/);
  await expect(tiles).toContainText("3 séances non effectuées");
  await expect(page.locator("[data-physique-report]")).toContainText(
    "1 séance validée · 100 % des objectifs atteints · 3 séances non effectuées",
  );
});

test("mobile : une séance non effectuée n'a pas de coche", async ({
  page,
  isMobile,
}) => {
  test.skip(!isMobile, "Carrousel réservé aux écrans étroits.");
  await openProgram(page, "physique");
  await record(page, "physique", [
    { day: 0, result: "done" },
    { day: 1, result: "skipped" },
  ]);
  const week = page.locator(".sbd-week-card:not([hidden])");
  await expect(
    week.getByRole("button", { name: /^Jour 1 · .*\(validée\)$/ }),
  ).toBeVisible();
  await expect(
    week.getByRole("button", { name: /^Jour 2 · .*\(validée\)$/ }),
  ).toHaveCount(0);
});

// ---- Correction 2 : objectif d'origine conservé --------------------------------
test("modifier une séance garde son objectif, sa date et son titre", async ({
  page,
}) => {
  await openProgram(page, "sbd");
  const tracker = trackerOf(page);
  await openForm(tracker);
  await tracker.getByRole("button", { name: "Tout est réussi" }).click();
  await answer(tracker, 0, "Pas atteint");
  await tracker.getByLabel("Répétitions réussies par série").first().fill("2");
  await save(tracker).click();
  await expect(state(tracker)).toContainText("Séance terminée");
  // Séance d'hier, pour repérer un changement de date.
  const yesterday = new Date(Date.now() - 864e5).toISOString();
  await page.evaluate(
    ([key, date]) => {
      const log = JSON.parse(localStorage.getItem(key));
      log.sessions[0].date = date;
      localStorage.setItem(key, JSON.stringify(log));
    },
    [LOG, yesterday],
  );
  await page.reload();
  const [before] = await sessionsOf(page, "sbd");

  // Le programme est recalculé plus bas, mais la séance garde son objectif.
  await openForm(tracker);
  await expect(exercises(tracker).first()).toHaveAccessibleName(
    before.items[0].label,
  );
  await tracker.getByLabel("Répétitions réussies par série").first().fill("3");
  await answer(tracker, 1, "Non fait");
  await save(tracker).click();
  await expect(tracker.locator("form")).toHaveCount(0);

  const [after] = await sessionsOf(page, "sbd");
  const planned = ({ key, label, kind, target }) => ({
    key,
    label,
    kind,
    target,
  });
  expect(after.items.map(planned)).toEqual(before.items.map(planned));
  expect(after.items[0]).toMatchObject({
    done: false,
    actual: { ...before.items[0].actual, reps: 3 },
  });
  expect(after.items[1]).toMatchObject({ done: false, actual: {} });
  expect(after.title).toBe(before.title);
  // La date réelle ne bouge pas, même d'une milliseconde ; un numéro de
  // révision à part sert à la synchronisation entre deux appareils.
  expect(after.date).toBe(before.date);
  expect(before.rev).toBeUndefined();
  expect(after.rev).toBe(1);
});

// Ancienne séance enregistrée avec d'autres exercices que ceux du programme.
async function openWithOldSession(page, program, item) {
  await openProgram(page, program);
  // Identité réelle de la première séance affichée.
  const tracker = trackerOf(page);
  await openForm(tracker);
  await tracker.getByRole("button", { name: "Tout est réussi" }).click();
  await save(tracker).click();
  await expect(state(tracker)).toContainText("réussie");
  await page.evaluate(
    ([key, old]) => {
      const log = JSON.parse(localStorage.getItem(key));
      log.sessions[0].items = [old];
      localStorage.setItem(key, JSON.stringify(log));
    },
    [LOG, item],
  );
  await page.reload();
  await openForm(tracker);
  return tracker;
}

test("ancienne séance : exercices disparus du programme conservés", async ({
  page,
}) => {
  const tracker = await openWithOldSession(page, "physique", {
    key: "ancien-exercice",
    label: "Ancien exercice · 3 × 10 à 40 kg",
    kind: "strength",
    done: true,
    target: { sets: 3, reps: 10, load: 40 },
    actual: { load: 37.5 },
  });
  await expect(exercises(tracker)).toHaveCount(1);
  await isAnswered(tracker, 0, "Objectif atteint");
  await expect(tracker.getByLabel("Charge utilisée")).toHaveValue("37.5");
  await save(tracker).click();
  await expect(tracker.locator("form")).toHaveCount(0);
  const [session] = await sessionsOf(page, "physique");
  expect(session.items).toEqual([
    {
      key: "ancien-exercice",
      label: "Ancien exercice · 3 × 10 à 40 kg",
      kind: "strength",
      done: true,
      target: { sets: 3, reps: 10, load: 40 },
      actual: { load: 37.5 },
    },
  ]);
});

test("ancienne séance sans objectif : aucun objectif inventé", async ({
  page,
}) => {
  const tracker = await openWithOldSession(page, "sbd", {
    key: "squat",
    label: "Squat",
    kind: "strength",
    done: false,
    actual: { reps: 4, load: 90 },
  });
  await isAnswered(tracker, 0, "Pas atteint");
  await tracker.getByLabel("Répétitions réussies par série").fill("5");
  await save(tracker).click();
  await expect(tracker.locator("form")).toHaveCount(0);
  const [session] = await sessionsOf(page, "sbd");
  expect(session.items).toEqual([
    {
      key: "squat",
      label: "Squat",
      kind: "strength",
      done: false,
      target: {},
      actual: { reps: 5, load: 90 },
    },
  ]);
});

test("Course : réenregistrer garde la vitesse exacte et l'objectif", async ({
  page,
}) => {
  const old = {
    key: "run-quality",
    label: "Ancien fractionné",
    kind: "run",
    done: true,
    target: { speed: 12.4 },
    actual: { speed: 12.37 },
  };
  const tracker = await openWithOldSession(page, "running", old);
  await save(tracker).click();
  await expect(tracker.locator("form")).toHaveCount(0);
  expect((await sessionsOf(page, "running"))[0].items).toEqual([old]);
  // Même chose en km/h, où la valeur affichée est arrondie.
  await openForm(tracker);
  await tracker.getByRole("radio", { name: "km/h" }).check();
  await save(tracker).click();
  await expect(tracker.locator("form")).toHaveCount(0);
  expect((await sessionsOf(page, "running"))[0].items).toEqual([old]);
});

test("séance non effectuée puis faite : datée du jour, même objectif", async ({
  page,
}) => {
  await openProgram(page, "sbd");
  const tracker = trackerOf(page);
  await openForm(tracker);
  const total = await exercises(tracker).count();
  for (let index = 0; index < total; index += 1)
    await answer(tracker, index, "Non fait");
  await save(tracker).click();
  await expect(state(tracker)).toContainText("Non effectuée");
  await page.evaluate(
    ([key, date]) => {
      const log = JSON.parse(localStorage.getItem(key));
      log.sessions[0].date = date;
      localStorage.setItem(key, JSON.stringify(log));
    },
    [LOG, new Date(Date.now() - 2 * 864e5).toISOString()],
  );
  await page.reload();
  const [before] = await sessionsOf(page, "sbd");
  await openForm(tracker);
  await tracker.getByRole("button", { name: "Tout est réussi" }).click();
  await save(tracker).click();
  await expect(state(tracker)).toContainText("Séance réussie");
  const [after] = await sessionsOf(page, "sbd");
  expect(after.items.map(({ target }) => target)).toEqual(
    before.items.map(({ target }) => target),
  );
  expect(Date.now() - new Date(after.date).getTime()).toBeLessThan(60000);
});
