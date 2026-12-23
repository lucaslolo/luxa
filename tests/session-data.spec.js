import {
  test,
  expect,
  seedStorage,
  selectDuration,
  inDays,
  SAMPLE_PROFILE,
} from "./fixtures.js";

// Données sportives : effort sur 10, durée, distance et fréquence cardiaque,
// conservation de toutes les séances, synchronisation, indicateurs
// physiologiques.
test.use({ supabaseMode: "member" });

const LOG = "luxa-fit-training-log-v1";
const PERFORMANCE = {
  bench: 100,
  squat: 140,
  deadlift: 170,
  fiveKm: "22:30",
  tenKm: "46:00",
  hyrox: "1:15:00",
};
const PAGES = { physique: "physique.html", running: "course.html" };
const SETTINGS = {
  physique: { duration: 60, days: 4, rank: "or" },
  running: { rank: "or" },
};
const readLog = (page) =>
  page.evaluate((key) => JSON.parse(localStorage.getItem(key)), LOG);

async function openProgram(page, program, { ago = 0, log = {} } = {}) {
  const since = inDays(-ago);
  await seedStorage(page, {
    "luxa-fit-profile-v1": SAMPLE_PROFILE,
    "luxa-fit-performance-v1": PERFORMANCE,
    ...(program === "running"
      ? {
          "luxa-fit-goals-v1": {
            running: {
              distance: 10,
              time: 2700,
              weeklyKm: 30,
              longestKm: 10,
              frequency: 3,
              start: since,
              date: inDays(84 - ago),
            },
          },
        }
      : {}),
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
const trackerOf = (page) =>
  page.locator(".sbd-week-card:not([hidden]) .session-tracker").first();
const openForm = async (page) => {
  const tracker = trackerOf(page);
  await tracker.locator("summary").first().click();
  await expect(tracker.locator("form")).toBeVisible();
  return tracker;
};
const state = (page) =>
  trackerOf(page).locator(".session-tracker-state").first();
const save = (tracker) =>
  tracker.getByRole("button", { name: "Enregistrer la séance" }).click();

test.describe("Effort ressenti sur 10", () => {
  test("demandé sans réponse d'avance, enregistré avec une séance réussie", async ({
    page,
  }) => {
    await openProgram(page, "running");
    const tracker = await openForm(page);
    const scale = tracker.getByRole("group", { name: "Ton effort, de 1 à 10" });
    await expect(scale.getByRole("radio")).toHaveCount(10);
    await expect(scale.getByRole("radio", { checked: true })).toHaveCount(0);
    await tracker.getByRole("button", { name: "Tout est réussi" }).click();
    await expect(scale.getByRole("radio", { checked: true })).toHaveCount(0);
    await scale
      .getByRole("radio", { name: "10 sur 10, effort maximal" })
      .check();
    await expect(scale).toContainText("10 sur 10 : effort maximal");
    await save(tracker);
    await expect(state(page)).toContainText("Séance réussie");
    await expect(state(page)).toContainText("effort 10/10");
    expect((await readLog(page)).sessions[0].rpe).toBe(10);
  });

  test("corrigé plus tard, sans toucher à la date ni aux résultats", async ({
    page,
  }) => {
    await openProgram(page, "running");
    let tracker = await openForm(page);
    await tracker.getByRole("button", { name: "Tout est réussi" }).click();
    await save(tracker);
    const [before] = (await readLog(page)).sessions;
    expect(before.rpe).toBeUndefined();
    tracker = await openForm(page);
    await tracker.getByRole("radio", { name: /^6 sur 10/ }).check();
    await save(tracker);
    await expect(state(page)).toContainText("effort 6/10");
    const { sessions } = await readLog(page);
    expect(sessions).toEqual([{ ...before, rpe: 6, rev: 1 }]);
  });

  test("pas demandé pour une séance non effectuée", async ({ page }) => {
    await openProgram(page, "running");
    const tracker = await openForm(page);
    const scale = tracker.getByRole("group", { name: "Ton effort, de 1 à 10" });
    await scale.getByRole("radio", { name: /^8 sur 10/ }).check();
    await tracker.getByRole("radio", { name: "Non fait" }).check();
    await expect(scale).toBeHidden();
    await expect(tracker.getByText("Date, durée")).toBeHidden();
    await save(tracker);
    const [session] = (await readLog(page)).sessions;
    expect(session.rpe).toBeUndefined();
    expect(session.measures).toBeUndefined();
  });

  test("règle la progression sans confondre effort et échec", async ({
    page,
  }) => {
    await openProgram(page, "running");
    const factors = await page.evaluate(() => {
      const Log = window.LuxaTrainingLog;
      const of = (rpe) => {
        Log.record({
          program: "sbd",
          plan: "essai",
          week: 0,
          day: 0,
          title: "Essai",
          rpe,
          items: [
            {
              key: "squat",
              label: "Squat",
              kind: "strength",
              done: true,
              target: { sets: 3, reps: 5, load: 100, rir: 2 },
            },
          ],
        });
        return Log.strengthAdjustment("sbd", "squat").factor;
      };
      return [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(of);
    });
    factors.slice(0, 3).forEach((value) => expect(value).toBeCloseTo(1.02, 4));
    factors.slice(3, 7).forEach((value) => expect(value).toBeCloseTo(1.01, 4));
    expect(factors[7]).toBeCloseTo(1.005, 4);
    // 9 et 10 : la charge est gardée, jamais baissée après une réussite.
    expect(factors.slice(8)).toEqual([1, 1]);
  });

  test("aucune hausse de charge juste après un RPE 9, une douleur, un échec ou une séance partielle", async ({
    page,
  }) => {
    await openProgram(page, "running");
    const result = await page.evaluate(() => {
      const Log = window.LuxaTrainingLog;
      const squat = { key: "squat", label: "Squat", kind: "strength" };
      const target = { sets: 1, reps: 5, load: 100 };
      const ok = { ...squat, done: true, target };
      const missed = { ...squat, done: false, target, actual: { reps: 3 } };
      // Un ancien échec sort des 3 dernières séances : la moyenne remonterait.
      const run = (plan, last) => {
        const all = [{ items: [missed] }, { items: [ok] }, { items: [ok] }];
        const add = (session, day) =>
          Log.record({
            program: "sbd",
            plan,
            week: 0,
            day,
            title: "S",
            ...session,
          });
        all.forEach(add);
        const before = Log.strengthAdjustment("sbd", "squat", plan).factor;
        add(last, 3);
        return Log.strengthAdjustment("sbd", "squat", plan).factor - before;
      };
      const other = { key: "acc", label: "Tirage", kind: "strength" };
      return {
        normal: run("a", { items: [ok], rpe: 7 }),
        prudent: run("b", { items: [ok], rpe: 8 }),
        rpe9: run("c", { items: [ok], rpe: 9 }),
        rpe10: run("d", { items: [ok], rpe: 10 }),
        pain: run("e", { items: [ok], pain: true }),
        failed: run("f", {
          items: [{ ...missed, actual: { reps: 5, load: 99 } }],
        }),
        partial: run("g", {
          items: [ok, { ...other, done: false, target, actual: { reps: 1 } }],
        }),
        // Plus lourd que prévu, mais à 9 : pas de hausse non plus.
        heavier: run("h", {
          items: [{ ...ok, actual: { load: 120 } }],
          rpe: 9,
        }),
      };
    });
    const { normal, prudent, ...blocked } = result;
    expect(normal).toBeGreaterThan(0);
    expect(prudent).toBeGreaterThan(0);
    expect(prudent).toBeLessThan(normal);
    for (const [reason, change] of Object.entries(blocked))
      expect(change, reason).toBeLessThanOrEqual(0);
  });

  test("l'ancien ressenti reste lisible et n'est pas effacé", async ({
    page,
  }) => {
    await openProgram(page, "physique");
    await page.evaluate(() => {
      const Log = window.LuxaTrainingLog;
      Log.record({
        program: "physique",
        plan: Log.activeProgram("physique").agenda.plan,
        week: 0,
        day: 0,
        title: "Ancienne séance",
        feel: "dur",
        items: [{ key: "x", label: "X", kind: "check", done: true }],
      });
    });
    await expect(state(page)).toContainText("ressenti : dur");
    const tracker = await openForm(page);
    await expect(tracker).toContainText("Ressenti noté à l'époque : dur.");
    await save(tracker);
    expect((await readLog(page)).sessions[0].feel).toBe("dur");
  });
});

test.describe("Durée, distance et fréquence cardiaque", () => {
  const openMeasures = async (page) => {
    const tracker = await openForm(page);
    await tracker.getByRole("button", { name: "Tout est réussi" }).click();
    await tracker.getByText("Date, durée, distance").click();
    return tracker;
  };

  test("enregistrées avec leur provenance", async ({ page }) => {
    await openProgram(page, "running");
    const tracker = await openMeasures(page);
    await selectDuration(tracker, "Durée réelle", "0:45:30");
    await tracker.getByLabel("Distance totale").fill("8.2");
    await tracker.getByLabel("Fréquence cardiaque moyenne").fill("152");
    await tracker.getByLabel("Fréquence cardiaque maximale").fill("176");
    await tracker.getByLabel("Zone 2").fill("30");
    await tracker.getByLabel("Zone 4").fill("10");
    // La provenance est obligatoire : une estimation n'est pas une mesure.
    await save(tracker);
    await expect(tracker.locator(".session-tracker-status")).toContainText(
      "mesurées ou estimées",
    );
    expect((await readLog(page)).sessions).toEqual([]);
    await tracker.getByLabel("Ces valeurs sont").selectOption("mesure");
    await save(tracker);
    await expect(state(page)).toContainText("8,2 km, 46 min, 5:33/km, 152 bpm");
    expect((await readLog(page)).sessions[0].measures).toEqual({
      seconds: 2730,
      distance: 8.2,
      hrAvg: 152,
      hrMax: 176,
      zones: [0, 1800, 0, 600, 0],
      source: "mesure",
    });
  });

  for (const [name, fill, message] of [
    [
      "moyenne au-dessus du maximum",
      async (tracker) => {
        await tracker.getByLabel("Fréquence cardiaque moyenne").fill("180");
        await tracker.getByLabel("Fréquence cardiaque maximale").fill("170");
      },
      "ne peut pas dépasser",
    ],
    [
      "fréquence impossible",
      (tracker) =>
        tracker.getByLabel("Fréquence cardiaque moyenne").fill("400"),
      "entre 30 et 240",
    ],
    [
      "allure impossible",
      async (tracker) => {
        await selectDuration(tracker, "Durée réelle", "0:05:00");
        await tracker.getByLabel("Distance totale").fill("20");
      },
      "ne vont pas ensemble",
    ],
    [
      "date future",
      (tracker) => tracker.getByLabel("Séance faite le").fill(inDays(2)),
      "dans le futur",
    ],
  ]) {
    test(`valeur refusée : ${name}`, async ({ page }) => {
      await openProgram(page, "running");
      const tracker = await openMeasures(page);
      await fill(tracker);
      await save(tracker);
      await expect(tracker.locator(".session-tracker-status")).toContainText(
        message,
      );
      expect((await readLog(page)).sessions).toEqual([]);
    });
  }

  test("séance faite un autre jour : datée de ce jour", async ({ page }) => {
    await openProgram(page, "running", { ago: 3 });
    const tracker = await openMeasures(page);
    await tracker.getByLabel("Séance faite le").fill(inDays(-2));
    await save(tracker);
    await expect(state(page)).toContainText("Séance réussie");
    const [session] = (await readLog(page)).sessions;
    const date = new Date(session.date);
    expect([date.getDate(), date.getHours()]).toEqual([
      Number(inDays(-2).slice(8)),
      12,
    ]);
  });

  test("les tests et le navigateur partagent le même fuseau", async ({
    page,
  }) => {
    await page.goto("/robots.txt");
    const browser = await page.evaluate(() => [
      Intl.DateTimeFormat().resolvedOptions().timeZone,
      new Date().getTimezoneOffset(),
    ]);
    expect(browser).toEqual([
      Intl.DateTimeFormat().resolvedOptions().timeZone,
      new Date().getTimezoneOffset(),
    ]);
  });

  test("mode séance : début, durée et répétitions de chaque série gardés", async ({
    page,
  }) => {
    await openProgram(page, "physique");
    await page
      .locator(".sbd-week-card:not([hidden]) .session-tracker-launch")
      .first()
      .click();
    const dialog = page.getByRole("dialog");
    const total = Number(/sur (\d+)/.exec(await dialog.textContent())[1]);
    // Quittée en cours de route : « commencée », pas terminée.
    await dialog.getByRole("button", { name: "Quitter" }).click();
    await expect(state(page)).toContainText("Commencée le");
    const status = () =>
      page.evaluate(() => {
        const Log = window.LuxaTrainingLog;
        const { plan } = Log.activeProgram("physique").agenda;
        return [0, 1].map((day) => Log.sessionStatus("physique", plan, 0, day));
      });
    expect(await status()).toEqual(["commencee", "prevue"]);
    // Reprise 50 minutes plus tard.
    await page.evaluate(() => {
      const draft = JSON.parse(sessionStorage.getItem("luxa-session-draft"));
      draft.startedAt = new Date(Date.now() - 50 * 60000).toISOString();
      sessionStorage.setItem("luxa-session-draft", JSON.stringify(draft));
    });
    await page
      .locator(".sbd-week-card:not([hidden]) .session-tracker-launch")
      .first()
      .click();
    for (let index = 0; index < total; index += 1) {
      if (index === 0) {
        await dialog
          .getByRole("button", { name: "Série 1 : une répétition de moins" })
          .click();
        for (const set of await dialog
          .getByRole("button", { name: /^Valider : / })
          .all())
          await set.click();
      }
      await dialog
        .getByRole("button", { name: /Exercice suivant|Terminer la séance/ })
        .click();
    }
    await dialog.getByRole("button", { name: "Enregistrer la séance" }).click();
    await expect(dialog).toHaveCount(0);
    const { sessions, open } = await readLog(page);
    const [first] = sessions[0].items;
    expect(first.setReps).toHaveLength(first.target.sets);
    expect(first.setReps[0]).toBe(first.target.reps - 1);
    expect(sessions[0].measures.seconds).toBe(3000);
    expect(sessions[0].startedAt).toBeTruthy();
    expect(open).toBeUndefined();
  });
});

test.describe("Aucune séance perdue", () => {
  const session = (index, over = {}) => ({
    id: `physique|ancien-${index}|0|0`,
    program: "physique",
    plan: `ancien-${index}`,
    week: 0,
    day: 0,
    title: `Séance ${index}`,
    date: new Date(Date.UTC(2020, 0, 1) + index * 864e5).toISOString(),
    items: [
      {
        key: "x",
        label: "X",
        kind: "check",
        done: true,
        target: {},
        actual: {},
      },
    ],
    ...over,
  });

  test("au-delà de 1 000 séances, les plus anciennes restent", async ({
    page,
  }) => {
    const sessions = Array.from({ length: 1200 }, (_, index) => session(index));
    await openProgram(page, "physique", { log: { sessions } });
    const tracker = await openForm(page);
    await tracker.getByRole("button", { name: "Tout est réussi" }).click();
    await save(tracker);
    const saved = (await readLog(page)).sessions;
    expect(saved).toHaveLength(1201);
    expect(saved[0]).toEqual(sessions[0]);
  });

  test("programme abandonné le jour même puis refait : séances et calendrier gardés", async ({
    page,
  }) => {
    await openProgram(page, "physique");
    const tracker = await openForm(page);
    await tracker.getByRole("button", { name: "Tout est réussi" }).click();
    await save(tracker);
    await expect(state(page)).toContainText("Séance réussie");
    const [before] = (await readLog(page)).sessions;
    await page.getByRole("button", { name: "Abandonner le programme" }).click();
    await page.getByRole("button", { name: "Oui, abandonner" }).click();
    await page
      .getByRole("button", { name: /Valider mon programme Musculation/ })
      .click();
    // Le nouveau programme repart de zéro…
    await expect(page.locator(".session-tracker.is-logged")).toHaveCount(0);
    const log = await readLog(page);
    // … et la séance faite reste dans l'historique, résultats intacts.
    expect(log.sessions).toHaveLength(1);
    expect(log.sessions[0]).toEqual({
      ...before,
      id: log.sessions[0].id,
      plan: `${before.plan}~1`,
    });
    expect(log.past).toHaveLength(1);
    expect(log.past[0]).toMatchObject({
      program: "physique",
      until: inDays(0),
      agenda: { plan: `${before.plan}~1` },
    });
  });

  test("abandon le jour même : records et refus suivent leur séance", async ({
    page,
  }) => {
    await openProgram(page, "physique");
    const { sessions, records, declined } = await page.evaluate((key) => {
      const Log = window.LuxaTrainingLog;
      const { plan } = Log.activeProgram("physique").agenda;
      const saved = Log.record({
        program: "physique",
        plan,
        week: 0,
        day: 0,
        title: "Séance",
        items: [{ key: "x", label: "X", kind: "check", done: true }],
      });
      Log.addRecords([
        { key: "bench", value: 110, source: "seance", session: saved.id },
      ]);
      Log.declineRecord(saved.id, "squat", 150);
      Log.abandon("physique", plan);
      return JSON.parse(localStorage.getItem(key));
    }, LOG);
    expect(records[0].session).toBe(sessions[0].id);
    expect(declined).toEqual({ [`${sessions[0].id}|squat`]: 150 });
  });

  test("le journal n'est relu que s'il a changé", async ({ page }) => {
    await openProgram(page, "physique");
    const parses = await page.evaluate((key) => {
      const Log = window.LuxaTrainingLog;
      const original = JSON.parse;
      let count = 0;
      JSON.parse = (...args) => {
        count += 1;
        return original(...args);
      };
      for (let index = 0; index < 50; index += 1) Log.list();
      const same = count;
      // Écrit par un autre onglet : la nouvelle version est bien lue.
      const log = original(localStorage.getItem(key));
      log.starts.sbd = "2026-01-05";
      localStorage.setItem(key, JSON.stringify(log));
      const seen = Log.hasCycle("sbd");
      JSON.parse = original;
      return { same, seen };
    }, LOG);
    expect(parses.same).toBeLessThanOrEqual(1);
    expect(parses.seen).toBe(true);
  });
});

test.describe("Synchronisation entre appareils", () => {
  const remote = (page) =>
    page.evaluate(
      () => window.__fakeSupabaseTables.training_log?.[0]?.data ?? null,
    );
  test.beforeEach(async ({ page }) => {
    await page.goto("/dashboard.html");
    await expect
      .poll(() =>
        page.evaluate(() => {
          const { user, syncing, lastSync } = window.LuxaAccount.getState();
          return Boolean(user && !syncing && lastSync);
        }),
      )
      .toBe(true);
  });

  test("records, mesures et séances des deux appareils réunis, sans doublon", async ({
    page,
  }) => {
    const own = {
      program: "sbd",
      plan: "bloc",
      week: 0,
      day: 0,
      title: "Séance A",
      rpe: 9,
      measures: { seconds: 3600, hrAvg: 140, source: "mesure" },
      items: [{ key: "squat", label: "Squat", kind: "check", done: true }],
    };
    await page.evaluate((session) => {
      const Log = window.LuxaTrainingLog;
      Log.record(session);
      Log.addVital({
        kind: "vma",
        value: 16,
        unit: "km/h",
        on: "2026-01-05",
        source: "test",
      });
    }, own);
    await expect.poll(async () => (await remote(page))?.vitals?.length).toBe(1);

    // L'autre appareil : même record accepté, une séance et une mesure de plus.
    await page.evaluate(() => {
      const row = window.__fakeSupabaseTables.training_log[0];
      const [first] = row.data.sessions;
      row.data = {
        ...row.data,
        sessions: [
          first,
          { ...first, id: "sbd|bloc|0|1", day: 1, title: "Séance B" },
        ],
        records: [
          {
            id: "sbd|bloc|0|0|squat|145",
            key: "squat",
            value: 145,
            previous: 140,
            on: "2026-01-06",
            at: "2026-01-06T10:00:00.000Z",
            source: "seance",
            session: "sbd|bloc|0|0",
          },
        ],
        vitals: [
          ...row.data.vitals,
          { ...row.data.vitals[0], id: "autre", value: 16.5 },
        ],
      };
      row.updated_at = new Date(Date.now() + 1000).toISOString();
      window.LuxaTrainingLog.addRecords([
        {
          key: "squat",
          value: 145,
          previous: 140,
          source: "seance",
          session: "sbd|bloc|0|0",
        },
      ]);
    });
    // L'appareil reçoit ce qui lui manquait, puis le compte a tout.
    const counts = ({ sessions, records = [], vitals = [] }) => [
      sessions.length,
      records.length,
      vitals.length,
    ];
    await expect
      .poll(async () => counts(await readLog(page)))
      .toEqual([2, 1, 2]);
    await expect
      .poll(() => page.evaluate(() => window.LuxaAccount.getState().unsynced))
      .toEqual([]);
    expect(counts(await remote(page))).toEqual([2, 1, 2]);
    const data = await remote(page);
    expect(data.sessions[0]).toMatchObject({
      rpe: 9,
      measures: own.measures,
    });
  });

  test("une mesure retirée sur un appareil ne revient pas de l'autre", async ({
    page,
  }) => {
    const add = (value) =>
      page.evaluate(
        (amount) =>
          window.LuxaTrainingLog.addVital({
            kind: "fcmax",
            value: amount,
            unit: "bpm",
            on: "2026-01-05",
            source: "montre",
          }).id,
        value,
      );
    const id = await add(188);
    await expect.poll(async () => (await remote(page))?.vitals?.length).toBe(1);
    await page.evaluate((vital) => {
      const row = window.__fakeSupabaseTables.training_log[0];
      row.data = {
        ...row.data,
        vitals: row.data.vitals.filter((entry) => entry.id !== vital),
      };
      row.updated_at = new Date(Date.now() + 1000).toISOString();
    }, id);
    await add(190);
    await expect
      .poll(async () => (await remote(page)).vitals.map((entry) => entry.value))
      .toEqual([190]);
  });
});

test.describe("Indicateurs physiologiques", () => {
  const form = (page) => page.locator("[data-vitals-form]");
  const submit = (page) =>
    form(page).getByRole("button", { name: "Ajouter cette mesure" }).click();

  test("valeur, unité, date, provenance et historique", async ({ page }) => {
    await page.goto("/dashboard.html#physiologie");
    await form(page).getByLabel("Indicateur").selectOption("sv1");
    await expect(form(page).getByLabel("Unité").locator("option")).toHaveText([
      "bpm",
      "km/h",
      "min/km",
      "W",
    ]);
    await form(page).getByLabel("Valeur").fill("148");
    await submit(page);
    // La provenance n'est jamais supposée.
    await expect(page.locator("[data-vitals-status]")).toContainText(
      "d'où vient cette valeur",
    );
    await form(page).getByLabel("Provenance").selectOption("laboratoire");
    await form(page).getByLabel("Date de la mesure").fill(inDays(-60));
    await submit(page);

    // Nouvelle mesure, dans une autre unité : l'ancienne reste.
    await form(page).getByLabel("Unité").selectOption("min/km");
    await expect(form(page).getByLabel("Valeur")).toBeHidden();
    await selectDuration(form(page), "Allure par km", "5:20");
    await form(page).getByLabel("Provenance").selectOption("estimation");
    await form(page).getByLabel("Date de la mesure").fill(inDays(0));
    await submit(page);
    const card = page
      .locator("[data-vitals-list] > li")
      .filter({ hasText: "SV1" });
    await expect(card.locator(".vital-value")).toHaveText("≈ 5:20 min/km");
    await expect(card).toContainText("Estimation");
    await card.getByText("1 valeur précédente").click();
    await expect(card).toContainText("148 bpm");
    await expect(card).toContainText("Laboratoire");

    await page.reload();
    await expect(card.locator(".vital-value")).toHaveText("≈ 5:20 min/km");
    expect((await readLog(page)).vitals).toHaveLength(2);
  });

  test("dit à quoi sert chaque valeur, et la plage qu'elles donnent", async ({
    page,
  }) => {
    await page.goto("/dashboard.html#physiologie");
    const use = page.locator("[data-vitals-use]");
    const hint = page.locator("[data-vitals-hint]");
    await expect(use).toContainText("Aucune plage pour l'instant");
    // Les deux valeurs utiles d'abord.
    await expect(form(page).getByLabel("Indicateur")).toHaveValue("fcmax");
    await expect(hint).toContainText("Sert à calculer ta plage cardio");
    await form(page).getByLabel("Valeur").fill("190");
    await form(page).getByLabel("Provenance").selectOption("test");
    await submit(page);
    await form(page).getByLabel("Indicateur").selectOption("fcrepos");
    await expect(hint).toContainText("au réveil");
    await form(page).getByLabel("Valeur").fill("50");
    await form(page).getByLabel("Provenance").selectOption("test");
    await submit(page);
    await expect(use).toContainText("Séances faciles : 134 à 148 bpm.");
    await expect(use).toContainText("Séances au seuil : 162 à 176 bpm.");
    await expect(use).toContainText("active « Ma fréquence cardiaque »");
    await form(page).getByLabel("Indicateur").selectOption("vma");
    await expect(hint).toContainText("elle ne change pas tes séances");
    // Sans montre Garmin reliée, rien n'en parle.
    await expect(page.locator("[data-vitals-watch]")).toBeHidden();
  });

  test("valeur impossible refusée, retrait confirmé", async ({ page }) => {
    await page.goto("/dashboard.html#physiologie");
    await form(page).getByLabel("Indicateur").selectOption("vma");
    await form(page).getByLabel("Valeur").fill("45");
    await form(page).getByLabel("Provenance").selectOption("test");
    await submit(page);
    await expect(page.locator("[data-vitals-status]")).toContainText(
      "entre 5 et 30 km/h",
    );
    await form(page).getByLabel("Valeur").fill("16.5");
    await submit(page);
    const list = page.locator("[data-vitals-list]");
    await expect(list).toContainText("16,5 km/h");
    await list.getByRole("button", { name: /^Retirer VMA/ }).click();
    await expect(list).toContainText("16,5 km/h");
    await list.getByRole("button", { name: /^Confirmer le retrait/ }).click();
    await expect(list).toBeHidden();
  });
});

test.describe("Zéro répétition", () => {
  test("un échec complet reste un échec, pas une séance non effectuée", async ({
    page,
  }) => {
    await openProgram(page, "physique");
    const result = await page.evaluate(() => {
      const Log = window.LuxaTrainingLog;
      const session = Log.record({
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
            done: false,
            target: { sets: 1, reps: 5, load: 100 },
            actual: { reps: 0 },
          },
        ],
      });
      return {
        actual: session.items[0].actual,
        verdict: Log.sessionVerdict(session),
        factor: Log.strengthAdjustment("sbd", "squat").factor,
      };
    });
    expect(result).toEqual({
      actual: { reps: 0 },
      verdict: "ratee",
      factor: 0.9,
    });
  });
});

// Le jour choisi reste celui du membre, où qu'il soit : midi, heure locale,
// même un jour de changement d'heure ou loin de l'UTC.
for (const [zone, day, label] of [
  ["Europe/Paris", "2026-03-29", "29 mars"],
  ["Europe/Paris", "2026-10-25", "25 oct."],
  ["America/Los_Angeles", "2026-11-01", "1 nov."],
  ["Pacific/Kiritimati", "2026-01-01", "1 janv."],
])
  test.describe(`Fuseau ${zone}`, () => {
    test.use({ timezoneId: zone });

    test(`séance faite le ${day} : datée de ce jour, à midi`, async ({
      page,
    }) => {
      await openProgram(page, "running", { ago: 3 });
      const tracker = await openForm(page);
      await tracker.getByRole("button", { name: "Tout est réussi" }).click();
      await tracker.getByText("Date, durée, distance").click();
      await tracker.getByLabel("Séance faite le").fill(day);
      await save(tracker);
      await expect(state(page)).toContainText(`Validée le ${label}`);
      // Lu dans le navigateur, donc dans le fuseau du membre.
      const local = await page.evaluate((key) => {
        const [session] = JSON.parse(localStorage.getItem(key)).sessions;
        const date = new Date(session.date);
        const pad = (value) => String(value).padStart(2, "0");
        return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${date.getHours()}h`;
      }, LOG);
      expect(local).toBe(`${day} 12h`);
    });
  });
