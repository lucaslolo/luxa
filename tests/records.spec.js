import {
  test,
  expect,
  seedStorage,
  inDays,
  SAMPLE_PROFILE,
} from "./fixtures.js";

// Records : jamais comptés deux fois, proposés après une séance, jamais
// enregistrés sans accord ; Force sans objectif daté : +2,5 kg proposés après
// un bloc réussi.
test.use({ supabaseMode: "member" });

const LOG = "luxa-fit-training-log-v1";
const PERF = "luxa-fit-performance-v1";
const PERFORMANCE = {
  bench: 100,
  squat: 140,
  deadlift: 170,
  fiveKm: "22:30",
  tenKm: "46:00",
  hyrox: "1:15:00",
};
const PAGES = {
  physique: "physique.html",
  sbd: "force.html",
  running: "course.html",
  hyrox: "hyrox.html",
  hybrid: "hyrox.html?formule=2",
};
const SETTINGS = {
  physique: { duration: 60, days: 4 },
  sbd: { level: "expert", rank: "or" },
  running: { rank: "or" },
  hyrox: { target: "chad", rank: "or" },
  hybrid: { rank: "or", division: "open", gender: "men" },
};
const readStorage = (page, key) =>
  page.evaluate((name) => JSON.parse(localStorage.getItem(name)), key);

async function openProgram(page, program, { ago = 0, log = {} } = {}) {
  const since = inDays(-ago);
  const dates = { start: since, date: inDays(84 - ago) };
  await seedStorage(page, {
    "luxa-fit-profile-v1": SAMPLE_PROFILE,
    [PERF]: PERFORMANCE,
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
          ? { hyroxTime: 4400, distance: 10, runTime: 2640, ...dates }
          : null,
    },
    [LOG]: {
      sessions: [],
      starts: { [program]: since },
      programs: { [program]: { since, settings: SETTINGS[program] } },
      ...log,
    },
  });
  await page.goto(`/${PAGES[program]}`);
  await expect(page.locator(".sbd-week-card").first()).toBeAttached();
}

const strength = (key, over = {}) => ({
  key,
  label: key,
  kind: "strength",
  done: true,
  target: { sets: 3, reps: 5, load: 100, rir: 2 },
  ...over,
});
const run = (speed, over = {}) => ({
  key: "run-quality",
  label: "Intervalles",
  kind: "run",
  done: true,
  target: { speed: 12 },
  actual: { speed },
  ...over,
});
const record = (page, program, sessions) =>
  page.evaluate(
    ([key, list]) => {
      const Log = window.LuxaTrainingLog;
      const { agenda } = Log.activeProgram(key);
      list.forEach((session) =>
        Log.record({
          program: key,
          plan: agenda.plan,
          week: 0,
          day: 0,
          title: "Séance test",
          ...session,
        }),
      );
    },
    [program, sessions],
  );
const proposal = (page) =>
  page.getByRole("group", { name: "Enregistrer ce nouveau record ?" });
const hoursAgo = (hours) =>
  new Date(Date.now() - hours * 3600000).toISOString();

test.describe("Un record n'est jamais compté deux fois", () => {
  for (const program of ["sbd", "hyrox", "hybrid"]) {
    test(`${program} : les séances d'avant le record n'ajustent plus les charges`, async ({
      page,
    }) => {
      await openProgram(page, program);
      await record(page, program, [
        {
          date: hoursAgo(2),
          items: [strength("squat", { actual: { load: 105 } })],
        },
      ]);
      const factor = (lift = "squat") =>
        page.evaluate(
          ([key, name]) =>
            window.LuxaTrainingLog.strengthAdjustment(key, name).factor,
          [program, lift],
        );
      expect(await factor()).toBeGreaterThan(1.04);
      await page.evaluate(() =>
        window.luxaFitPerformance.saveRecord("squat", 150),
      );
      expect(await factor()).toBe(1);
      // Une séance faite après le record compte à nouveau.
      await record(page, program, [
        {
          day: 1,
          date: new Date(Date.now() + 60000).toISOString(),
          items: [strength("squat", { done: false, actual: { reps: 3 } })],
        },
      ]);
      expect(await factor()).toBeLessThan(1);
    });
  }

  test("un record d'un autre mouvement ne change rien", async ({ page }) => {
    await openProgram(page, "sbd");
    await record(page, "sbd", [
      {
        date: hoursAgo(2),
        items: [strength("squat", { actual: { load: 105 } })],
      },
    ]);
    await page.evaluate(() =>
      window.luxaFitPerformance.saveRecord("bench", 105),
    );
    expect(
      await page.evaluate(
        () => window.LuxaTrainingLog.strengthAdjustment("sbd", "squat").samples,
      ),
    ).toBe(1);
  });

  test("Course : l'allure ne monte qu'une fois après un nouveau chrono", async ({
    page,
  }) => {
    await openProgram(page, "running");
    const summary = page.getByText(/Allures adaptées à tes/);
    await record(page, "running", [
      { date: hoursAgo(2), items: [run(12.6)] },
      { day: 1, date: hoursAgo(1), items: [run(12.6)] },
    ]);
    await expect(summary).toHaveCount(1);
    // Le chrono d'une autre distance n'est pas la base de ce plan.
    await page.evaluate(() =>
      window.luxaFitPerformance.saveRecord("fiveKm", 1300),
    );
    await expect(summary).toHaveCount(1);
    await page.evaluate(() =>
      window.luxaFitPerformance.saveRecord("tenKm", 2630),
    );
    await expect(summary).toHaveCount(0);
  });

  test("le Dashboard date le record sans toucher aux séances ni aux anciens records", async ({
    page,
  }) => {
    await openProgram(page, "sbd");
    await record(page, "sbd", [
      { date: hoursAgo(2), items: [strength("squat")] },
    ]);
    const before = (await readStorage(page, LOG)).sessions;
    await page.goto("/dashboard.html#saisie");
    const form = page.locator("[data-performance-form]");
    await form.getByLabel("Squat").fill("145");
    await form.getByLabel("Date de cette performance").fill(inDays(-3));
    await form
      .getByRole("button", { name: /Enregistrer mes performances/ })
      .click();
    const log = await readStorage(page, LOG);
    expect(log.sessions).toEqual(before);
    expect(log.records).toHaveLength(1);
    expect(log.records[0]).toMatchObject({
      key: "squat",
      value: 145,
      previous: 140,
      on: inDays(-3),
      source: "saisie",
    });
    // Enregistrer à nouveau sans rien changer n'ajoute rien.
    await form
      .getByRole("button", { name: /Enregistrer mes performances/ })
      .click();
    expect((await readStorage(page, LOG)).records).toHaveLength(1);
  });
});

test.describe("Nouveau record proposé après une séance", () => {
  test("accepter : record daté et relié à la séance, sans doublon", async ({
    page,
  }) => {
    await openProgram(page, "sbd");
    await record(page, "sbd", [
      {
        date: hoursAgo(1),
        items: [
          strength("squat", {
            target: { sets: 1, reps: 1, load: 145, rir: 0 },
          }),
        ],
      },
    ]);
    await expect(proposal(page)).toContainText("140 kg");
    await expect(proposal(page)).toContainText("145 kg");
    // Rien n'est enregistré sans réponse, même après rechargement.
    await page.reload();
    expect((await readStorage(page, PERF)).squat).toBe(140);
    await proposal(page).getByRole("button", { name: "Enregistrer" }).click();
    await expect(proposal(page)).toHaveCount(0);
    expect((await readStorage(page, PERF)).squat).toBe(145);
    const { records, sessions } = await readStorage(page, LOG);
    expect(records).toHaveLength(1);
    expect(records[0]).toMatchObject({
      key: "squat",
      value: 145,
      previous: 140,
      source: "seance",
      session: sessions[0].id,
    });
    await expect(
      page
        .locator(".sbd-week-card:not([hidden]) .session-tracker-summary")
        .first(),
    ).toBeFocused();
  });

  test("refuser : rien ne change et la question ne revient pas", async ({
    page,
  }) => {
    await openProgram(page, "sbd");
    const items = [
      strength("bench", { target: { sets: 1, reps: 1, load: 102.5 } }),
    ];
    await record(page, "sbd", [{ date: hoursAgo(1), items }]);
    await proposal(page)
      .getByRole("button", { name: /Non, garder 100 kg/ })
      .click();
    await expect(proposal(page)).toHaveCount(0);
    await page.reload();
    await expect(page.locator(".session-tracker.is-logged")).toHaveCount(1);
    await expect(proposal(page)).toHaveCount(0);
    expect((await readStorage(page, PERF)).bench).toBe(100);
    expect((await readStorage(page, LOG)).records).toBeUndefined();
  });

  test("ni une estimation, ni un échec, ni « Non fait » ne sont proposés", async ({
    page,
  }) => {
    await openProgram(page, "sbd");
    await record(page, "sbd", [
      {
        date: hoursAgo(1),
        items: [
          // 10 × 130 kg : 1RM estimé à 173 kg, jamais soulevé.
          strength("squat", { target: { sets: 1, reps: 10, load: 130 } }),
          strength("bench", {
            done: false,
            target: { sets: 1, reps: 1, load: 110 },
            actual: { load: 110 },
          }),
          strength("deadlift", {
            done: false,
            target: { sets: 1, reps: 1, load: 190 },
            actual: {},
          }),
        ],
      },
    ]);
    await expect(page.locator(".session-tracker.is-logged")).toHaveCount(1);
    await expect(proposal(page)).toHaveCount(0);
  });

  test("Course : le test final propose un chrono à vérifier", async ({
    page,
  }) => {
    await openProgram(page, "running");
    await record(page, "running", [
      {
        date: hoursAgo(1),
        items: [
          run(13.5, {
            key: "run-test",
            target: { speed: 13.3, distance: 13, race: 10 },
          }),
        ],
      },
    ]);
    await expect(proposal(page)).toContainText("10 km : 46:00");
    await proposal(page)
      .getByRole("combobox", { name: /minutes/ })
      .selectOption("44");
    await proposal(page)
      .getByRole("combobox", { name: /secondes/ })
      .selectOption("20");
    await proposal(page).getByRole("button", { name: "Enregistrer" }).click();
    expect((await readStorage(page, PERF)).tenKm).toBe("44:20");
    expect((await readStorage(page, LOG)).records[0]).toMatchObject({
      key: "tenKm",
      value: 2660,
      previous: 2760,
    });
  });

  test("Course : une sortie mesurée plus rapide que le record est proposée, jamais une estimation", async ({
    page,
  }) => {
    await openProgram(page, "running");
    const measures = { distance: 10.02, seconds: 2700 };
    await record(page, "running", [
      {
        date: hoursAgo(1),
        items: [run(12)],
        measures: { ...measures, source: "estimation" },
      },
    ]);
    await expect(proposal(page)).toHaveCount(0);
    await record(page, "running", [
      {
        date: hoursAgo(1),
        items: [run(12)],
        measures: { ...measures, source: "mesure" },
      },
    ]);
    await expect(proposal(page)).toContainText("10 km : 46:00");
  });
});

test.describe("Force sans objectif daté : progression proposée", () => {
  const LIFTS = {
    0: ["squat", "bench"],
    1: ["deadlift", "bench"],
    2: ["squat", "bench"],
    3: ["deadlift", "squat", "bench"],
  };
  // Bloc de 4 semaines terminé hier (semaines 1 à 3 chargées).
  const block = (change = () => ({})) => {
    const since = inDays(-28);
    const sessions = [];
    for (let week = 0; week < 3; week += 1)
      for (let day = 0; day < 4; day += 1)
        sessions.push({
          program: "sbd",
          plan: `bloc-${since}-0`,
          week,
          day,
          title: "SBD",
          date: new Date(
            Date.now() - (28 - 7 * week - day) * 864e5,
          ).toISOString(),
          rpe: 7,
          items: LIFTS[day].map((key) => ({ ...strength(key), actual: {} })),
          ...change(week, day),
        });
    return { sessions };
  };
  const box = (page) => page.getByRole("region", { name: "Bloc réussi" });

  test("bloc réussi : +2,5 kg proposés, appliqués seulement si acceptés", async ({
    page,
  }) => {
    await openProgram(page, "sbd", { ago: 28, log: block() });
    await expect(box(page)).toContainText("Squat : 140 → 142,5 kg");
    await expect(box(page)).toContainText("Soulevé de terre : 170 → 172,5 kg");
    await box(page).locator("summary").click();
    await box(page).getByRole("button", { name: "Accepter la hausse" }).click();
    await expect(box(page)).toHaveCount(0);
    const log = await readStorage(page, LOG);
    expect(log.programs.sbd.progress.lifts.squat.kg).toBe(2.5);
    // Le record, lui, ne change pas : rien n'a été soulevé à ce poids.
    expect((await readStorage(page, PERF)).squat).toBe(140);
    // Les réussites du bloc passé ne s'ajoutent pas à la hausse acceptée.
    expect(
      await page.evaluate(
        () => window.LuxaTrainingLog.strengthAdjustment("sbd", "squat").factor,
      ),
    ).toBe(1);
    await page.reload();
    await expect(page.getByText(/Charges de travail/)).toContainText(
      "squat 142,5 kg",
    );
    await expect(box(page)).toHaveCount(0);
  });

  test("refus : charges gardées, la question ne revient pas", async ({
    page,
  }) => {
    await openProgram(page, "sbd", { ago: 28, log: block() });
    await box(page).locator("summary").click();
    await box(page).getByRole("button", { name: "Garder mes charges" }).click();
    await page.reload();
    await expect(page.locator(".sbd-week-card").first()).toBeAttached();
    await expect(box(page)).toHaveCount(0);
    expect((await readStorage(page, LOG)).programs.sbd.progress.lifts).toEqual(
      {},
    );
  });

  // proposed : [hausse encore proposée, hausse refusée], vide si aucune.
  for (const [name, change, proposed] of [
    [
      "un échec",
      (week, day) =>
        week === 2 && day === 0
          ? {
              items: [
                strength("squat", { done: false, actual: { reps: 2 } }),
                strength("bench"),
              ],
            }
          : {},
      ["Soulevé de terre : 170", "Squat : 140"],
    ],
    [
      "une séance partielle (renforcement manqué)",
      (week, day) =>
        week === 1 && day === 1
          ? {
              items: [
                strength("deadlift"),
                strength("acc-curl", { done: false, actual: { reps: 3 } }),
              ],
            }
          : {},
      ["Squat : 140", "Soulevé de terre : 170"],
    ],
    [
      "une seule séance à RPE 9",
      (week, day) => (week === 2 && day === 0 ? { rpe: 9 } : {}),
      ["Soulevé de terre : 170", "Squat : 140"],
    ],
    ["un bloc à RPE 9", () => ({ rpe: 9 }), []],
    ["un bloc à RPE 10", () => ({ rpe: 10 }), []],
    ["une douleur", () => ({ pain: true }), []],
    [
      "des séances sautées",
      (week) => (week ? { program: "physique" } : {}),
      [],
    ],
  ]) {
    test(`pas de hausse après ${name}`, async ({ page }) => {
      await openProgram(page, "sbd", { ago: 28, log: block(change) });
      if (proposed.length) {
        await expect(box(page)).toContainText(proposed[0]);
        await expect(box(page)).not.toContainText(proposed[1]);
      } else await expect(box(page)).toHaveCount(0);
    });
  }

  for (const rpe of [1, 2, 3, 4, 5, 6, 7])
    test(`RPE ${rpe} : hausse normale de 2,5 kg`, async ({ page }) => {
      await openProgram(page, "sbd", { ago: 28, log: block(() => ({ rpe })) });
      await expect(box(page)).toContainText("Squat : 140 → 142,5 kg");
      await expect(box(page)).not.toContainText("prudente");
    });

  test("RPE 8, même une seule fois : hausse prudente de 1,25 kg", async ({
    page,
  }) => {
    await openProgram(page, "sbd", {
      ago: 28,
      // Séance 1 de la semaine 3 : squat et développé couché.
      log: block((week, day) => (week === 2 && day === 0 ? { rpe: 8 } : {})),
    });
    await expect(box(page)).toContainText("Squat : 140 → 141,25 kg");
    await expect(box(page)).toContainText("hausse prudente");
    await expect(box(page)).toContainText("Soulevé de terre : 170 → 172,5 kg");
    await box(page).locator("summary").click();
    await box(page).getByRole("button", { name: "Accepter la hausse" }).click();
    const { lifts } = (await readStorage(page, LOG)).programs.sbd.progress;
    expect([lifts.squat.kg, lifts.deadlift.kg]).toEqual([1.25, 2.5]);
  });

  test("un nouveau record remplace la progression acceptée", async ({
    page,
  }) => {
    await openProgram(page, "sbd", { ago: 28, log: block() });
    await box(page).locator("summary").click();
    await box(page).getByRole("button", { name: "Accepter la hausse" }).click();
    await page.waitForTimeout(5);
    await page.evaluate(() =>
      window.luxaFitPerformance.saveRecord("squat", 150),
    );
    const raised = page
      .locator(".program-adapt-summary")
      .filter({ hasText: "Charges de travail" });
    await expect(raised).toContainText("développé couché 102,5 kg");
    await expect(raised).not.toContainText("squat");
  });
});
