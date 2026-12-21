import {
  test,
  expect,
  seedStorage,
  inDays,
  selectDuration,
  SAMPLE_PROFILE,
} from "./fixtures.js";

// Validation des séances : rien n'est réussi sans réponse explicite, et une
// séance sans réponse complète n'est pas enregistrée.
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

async function openProgram(page, program, sessions = []) {
  const since = inDays(0);
  const dates = { start: since, date: inDays(84) };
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
      sessions,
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
const save = (scope) => scope.getByRole("button", { name: /^Enregistrer/ });
const allDone = (scope) =>
  scope.getByRole("button", { name: "Tout est réussi" });
const state = (tracker) => tracker.locator(".session-tracker-state");
const sessionsOf = (page, program) =>
  page.evaluate((key) => window.LuxaTrainingLog.list(key), program);

for (const program of Object.keys(PROGRAMS)) {
  test(`${program} : rien n'est coché et l'enregistrement est bloqué`, async ({
    page,
  }) => {
    await openProgram(page, program);
    const tracker = trackerOf(page);
    await openForm(tracker);
    const groups = exercises(tracker);
    expect(await groups.count()).toBeGreaterThan(0);
    await expect(tracker.locator("form")).not.toContainText(/d?é?coche/i);
    await expect(groups.getByRole("radio", { checked: true })).toHaveCount(0);
    await expect(
      groups.getByRole("radio", { name: "Non fait", exact: true }),
    ).toHaveCount(await groups.count());

    await save(tracker).click();
    await expect(tracker.getByRole("status")).toContainText("manquante");
    await expect(groups.first().getByRole("radio").first()).toBeFocused();
    await expect(groups.first()).toHaveAttribute("aria-invalid", "true");
    expect(await sessionsOf(page, program)).toHaveLength(0);
  });

  test(`${program} : « Tout est réussi » puis enregistrer`, async ({
    page,
  }) => {
    await openProgram(page, program);
    const tracker = trackerOf(page);
    await openForm(tracker);
    const total = await exercises(tracker).count();
    await allDone(tracker).click();
    // Le bouton répond à la place du membre, mais n'enregistre rien.
    expect(await sessionsOf(page, program)).toHaveLength(0);
    await save(tracker).click();
    await expect(state(tracker)).toContainText(
      program === "mentalite" ? "Semaine réussie" : "Séance réussie",
    );
    await expect(state(tracker)).toContainText(`${total}/${total}`);
    const [session] = await sessionsOf(page, program);
    expect(session.items.every((item) => item.done)).toBe(true);
  });

  test(`${program} : tout « Non fait » ne change ni charges ni allures`, async ({
    page,
  }) => {
    await openProgram(page, program);
    const tracker = trackerOf(page);
    await openForm(tracker);
    const total = await exercises(tracker).count();
    for (let index = 0; index < total; index += 1)
      await answer(tracker, index, "Non fait");
    await save(tracker).click();
    await expect(state(tracker)).toContainText(`0/${total}`);
    await expect(state(tracker)).not.toContainText("réussie");
    const [session] = await sessionsOf(page, program);
    expect(session.items).toHaveLength(total);
    for (const item of session.items)
      expect(item).toMatchObject({ done: false, actual: {} });
    const factors = await page.evaluate((key) => {
      const Log = window.LuxaTrainingLog;
      return [
        Log.speedAdjustment(key).factor,
        ...Log.list(key)[0].items.flatMap((item) => [
          Log.strengthAdjustment(key, item.key).factor,
          Log.timeAdjustment(key, item.key).factor,
        ]),
      ];
    }, program);
    expect(new Set(factors)).toEqual(new Set([1]));
  });
}

test("un seul exercice sans réponse suffit à bloquer", async ({ page }) => {
  await openProgram(page, "physique");
  const tracker = trackerOf(page);
  await openForm(tracker);
  const total = await exercises(tracker).count();
  for (let index = 0; index < total - 1; index += 1)
    await answer(tracker, index, "Non fait");
  await save(tracker).click();
  await expect(tracker.getByRole("status")).toContainText(
    "1 réponse manquante",
  );
  const last = exercises(tracker).nth(total - 1);
  await expect(last.getByRole("radio").first()).toBeFocused();
  expect(await sessionsOf(page, "physique")).toHaveLength(0);

  // La réponse retire le signalement et débloque l'enregistrement.
  await answer(tracker, total - 1, "Objectif atteint");
  await expect(tracker.getByRole("status")).toBeEmpty();
  await expect(last).not.toHaveAttribute("aria-invalid", "true");
  await save(tracker).click();
  await expect(state(tracker)).toContainText("Séance terminée");
  await expect(state(tracker)).toContainText(`1/${total}`);
});

test("« Pas atteint » demande le résultat réel", async ({ page }) => {
  await openProgram(page, "sbd");
  const tracker = trackerOf(page);
  await openForm(tracker);
  await allDone(tracker).click();
  const reps = tracker.getByLabel("Répétitions réussies par série").first();
  await expect(reps).toBeHidden();
  await answer(tracker, 0, "Pas atteint");
  await expect(reps).toBeVisible();
  await save(tracker).click();
  await expect(tracker.getByRole("status")).toContainText(
    "indique le nombre de répétitions",
  );
  expect(await sessionsOf(page, "sbd")).toHaveLength(0);
  await reps.fill("2");
  await save(tracker).click();
  await expect(state(tracker)).toContainText("Séance terminée");
  const [session] = await sessionsOf(page, "sbd");
  expect(session.items[0]).toMatchObject({ done: false, actual: { reps: 2 } });
});

test("« Non fait » efface une saisie commencée", async ({ page }) => {
  await openProgram(page, "sbd");
  const tracker = trackerOf(page);
  await openForm(tracker);
  await allDone(tracker).click();
  await answer(tracker, 0, "Pas atteint");
  const reps = tracker.getByLabel("Répétitions réussies par série").first();
  await reps.fill("2");
  await answer(tracker, 0, "Non fait");
  await expect(reps).toBeHidden();
  await save(tracker).click();
  await expect(state(tracker)).toContainText("Séance terminée");
  const [session] = await sessionsOf(page, "sbd");
  expect(session.items[0]).toMatchObject({ done: false, actual: {} });
});

test("Course : une allure se note avec « Objectif atteint »", async ({
  page,
}) => {
  await openProgram(page, "running");
  const tracker = trackerOf(page);
  await openForm(tracker);
  await answer(tracker, 0, "Objectif atteint");
  const label = await tracker
    .getByRole("combobox", { name: /^Allure.*, minutes$/ })
    .getAttribute("aria-label");
  await selectDuration(tracker, label.replace(/, minutes$/, ""), "5:00");
  await save(tracker).click();
  await expect(state(tracker)).toContainText("Séance réussie");
  const [session] = await sessionsOf(page, "running");
  expect(session.items[0]).toMatchObject({ done: true, actual: { speed: 12 } });
});

test("rouvrir une séance enregistrée restitue chaque réponse", async ({
  page,
}) => {
  await openProgram(page, "sbd");
  const tracker = trackerOf(page);
  await openForm(tracker);
  await allDone(tracker).click();
  await answer(tracker, 0, "Pas atteint");
  await tracker.getByLabel("Répétitions réussies par série").first().fill("2");
  await answer(tracker, 1, "Non fait");
  await save(tracker).click();
  await expect(state(tracker)).toContainText("Séance terminée");

  await openForm(tracker);
  const checked = (index, name) =>
    expect(
      exercises(tracker).nth(index).getByRole("radio", { name, exact: true }),
    ).toBeChecked();
  await checked(0, "Pas atteint");
  await expect(
    tracker.getByLabel("Répétitions réussies par série").first(),
  ).toHaveValue("2");
  await checked(1, "Non fait");
  await checked(2, "Objectif atteint");
  // Réenregistrer sans rien changer garde les mêmes réponses.
  const answers = async () =>
    (await sessionsOf(page, "sbd"))[0].items.map(({ key, done, actual }) => ({
      key,
      done,
      actual,
    }));
  const before = await answers();
  await save(tracker).click();
  await expect(tracker.locator("form")).toHaveCount(0);
  expect(await answers()).toEqual(before);
});

test("une ancienne séance reste intacte, même avec des exercices changés", async ({
  page,
}) => {
  const old = {
    program: "mentalite",
    plan: `mentalite-${inDays(0)}`,
    week: 0,
    day: 0,
    title: "Ancienne semaine",
    date: new Date().toISOString(),
    items: [
      {
        key: "ancienne-action",
        label: "Ancienne action",
        kind: "check",
        done: true,
        target: {},
        actual: {},
      },
    ],
  };
  await openProgram(page, "mentalite", [old]);
  const tracker = trackerOf(page);
  await expect(state(tracker)).toContainText("1/1");
  await openForm(tracker);
  // La séance garde ses propres exercices et la réponse donnée ce jour-là,
  // jamais ceux du programme actuel.
  await expect(exercises(tracker)).toHaveCount(1);
  await expect(exercises(tracker)).toHaveAccessibleName("Ancienne action");
  await expect(
    exercises(tracker).getByRole("radio", { name: "Fait", exact: true }),
  ).toBeChecked();
  await save(tracker).click();
  await expect(tracker.locator("form")).toHaveCount(0);
  expect((await sessionsOf(page, "mentalite"))[0].items).toMatchObject([
    { key: "ancienne-action", done: true },
  ]);
});

test("Mentalité : zéro action tenue s'enregistre", async ({ page }) => {
  await openProgram(page, "mentalite");
  const tracker = trackerOf(page);
  await openForm(tracker);
  await expect(
    tracker.getByRole("radio", { name: "Pas atteint", exact: true }),
  ).toHaveCount(0);
  for (const index of [0, 1, 2]) await answer(tracker, index, "Non fait");
  await save(tracker).click();
  await expect(state(tracker)).toContainText("Non effectuée");
  await expect(state(tracker)).toContainText("0/3");
  expect(await sessionsOf(page, "mentalite")).toHaveLength(1);
});

test("tours non faits : le plafond précédent reste", async ({ page }) => {
  await openProgram(page, "hyrox");
  const caps = await page.evaluate(() => {
    const Log = window.LuxaTrainingLog;
    const rounds = (day, result) =>
      Log.record({
        program: "hyrox",
        plan: "test",
        week: 0,
        day,
        title: "Tours",
        items: [
          {
            key: "hyrox-hybrid",
            label: "Tours",
            kind: "rounds",
            target: { rounds: 6 },
            ...result,
          },
        ],
      });
    const cap = () => Log.roundsCap("hyrox", "hyrox-hybrid");
    rounds(0, { done: false, actual: { rounds: 3 } });
    const list = [cap()];
    rounds(1, { done: false, actual: {} });
    list.push(cap());
    rounds(2, { done: true, actual: {} });
    list.push(cap());
    return list;
  });
  expect(caps).toEqual([3, 3, null]);
});

test("mode séance : un exercice passé arrive sur « Non fait »", async ({
  page,
}) => {
  await openProgram(page, "physique");
  await page
    .locator(".sbd-week-card:not([hidden])")
    .getByRole("button", { name: "Lancer ma séance" })
    .first()
    .click();
  const dialog = page.getByRole("dialog");
  for (const set of await dialog
    .getByRole("button", { name: /^Valider : / })
    .all())
    await set.click();
  const next = dialog.getByRole("button", {
    name: /Exercice suivant|Terminer la séance/,
  });
  while (await next.count()) await next.click();

  const checked = (index, name) =>
    expect(
      exercises(dialog).nth(index).getByRole("radio", { name, exact: true }),
    ).toBeChecked();
  await checked(0, "Objectif atteint");
  await checked(1, "Non fait");
  await save(dialog).click();
  await expect(dialog).toHaveCount(0);
  await expect(state(trackerOf(page))).toContainText("Séance terminée");
  const [session] = await sessionsOf(page, "physique");
  expect(session.items[0].done).toBe(true);
  expect(session.items[1]).toMatchObject({ done: false, actual: {} });
});

test("mise en page : les réponses tiennent dans l'écran", async ({ page }) => {
  await openProgram(page, "hybrid");
  const tracker = trackerOf(page, 1);
  await openForm(tracker);
  await allDone(tracker).click();
  await answer(tracker, 0, "Pas atteint");
  const overflow = await page.evaluate(
    () =>
      document.documentElement.scrollWidth -
      document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
  const form = await tracker.locator("form").boundingBox();
  for (const label of await exercises(tracker).first().locator("label").all()) {
    const box = await label.boundingBox();
    expect(box.x + box.width).toBeLessThanOrEqual(form.x + form.width);
    expect(box.height).toBeGreaterThanOrEqual(40);
  }
});

test("une charge plus lourde que prévu reste visible avant d'enregistrer", async ({
  page,
}) => {
  await openProgram(page, "sbd");
  const tracker = trackerOf(page);
  await openForm(tracker);
  await allDone(tracker).click();
  const load = tracker.getByLabel("Charge utilisée").first();
  await expect(load).toBeHidden();
  await answer(tracker, 0, "Pas atteint");
  const planned = Number(await load.inputValue());
  await load.fill(String(planned + 10));
  // Cette charge ferait monter les suivantes : le membre doit la voir.
  await answer(tracker, 0, "Objectif atteint");
  await expect(load).toBeVisible();
  await expect(
    tracker.getByLabel("Répétitions réussies par série").first(),
  ).toBeHidden();
  await load.fill(String(planned));
  await save(tracker).click();
  await expect(state(tracker)).toContainText("Séance réussie");
  const [session] = await sessionsOf(page, "sbd");
  expect(session.items[0]).toMatchObject({ done: true, actual: {} });
});
