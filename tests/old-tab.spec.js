import { readFileSync } from "node:fs";
import { test, expect } from "./fixtures.js";

// Onglet resté ouvert sur une ancienne version du site : son code réécrit tout
// le journal sans la marque de format ni les champs qu'il ne connaît pas. Le
// site à jour les restaure, sur l'appareil comme dans le compte.
test.use({ supabaseMode: "member" });

const LOG = "luxa-fit-training-log-v1";
const SAFE = "luxa-fit-training-safe-v1";
// Format du journal écrit par ce code (FORMAT de js/training-log.js).
const FORMAT = Number(
  readFileSync(new URL("../js/training-log.js", import.meta.url), "utf8").match(
    /const FORMAT = (\d+);/,
  )[1],
);
const readLocal = (page, key = LOG) =>
  page.evaluate((name) => JSON.parse(localStorage.getItem(name)), key);
const remote = (page) =>
  page.evaluate(
    () => window.__fakeSupabaseTables.training_log?.[0]?.data ?? null,
  );
const synced = (page) =>
  expect
    .poll(() =>
      page.evaluate(() => {
        const { user, syncing, unsynced } = window.LuxaAccount.getState();
        return Boolean(user) && !syncing && !unsynced.length;
      }),
    )
    .toBe(true);

const item = (over = {}) => ({
  key: "squat",
  label: "Squat",
  kind: "strength",
  done: true,
  target: { sets: 3, reps: 5, load: 100 },
  actual: {},
  ...over,
});

// Ce que l'ancien code écrit à partir d'un journal (version du 14 décembre
// 2026, avant l'effort sur 10) : seules ces clés existaient, et un zéro était
// retiré des résultats.
function asOldTab(log) {
  const positive = (values) =>
    Object.fromEntries(
      Object.entries(values).filter(
        ([key, value]) => value > 0 && !["distance", "race"].includes(key),
      ),
    );
  // Passage par JSON : les clés vides disparaissent, comme dans le stockage.
  const old = {
    sessions: log.sessions.map((session) => {
      const kept = { ...session };
      ["rpe", "measures", "startedAt"].forEach((key) => delete kept[key]);
      kept.items = session.items.map((entry) => ({
        ...entry,
        setReps: undefined,
        target: positive(entry.target),
        actual: positive(entry.actual),
      }));
      return kept;
    }),
    starts: log.starts,
    programs: Object.fromEntries(
      Object.entries(log.programs).map(([name, active]) => [
        name,
        { ...active, progress: undefined },
      ]),
    ),
  };
  return JSON.parse(JSON.stringify(old));
}
const newSession = (log, day) => ({
  ...asOldTab(log).sessions[0],
  id: `sbd|p|0|${day}`,
  day,
  title: "Ancien onglet",
});

// Journal complet, écrit par le site à jour et envoyé au compte.
async function seed(page) {
  await page.goto("/dashboard.html");
  await synced(page);
  await page.evaluate(
    (items) => {
      const Log = window.LuxaTrainingLog;
      Log.activate("sbd", { level: "expert" });
      Log.answerProgress("sbd", "bloc-0", { squat: 2.5 });
      const saved = Log.record({
        program: "sbd",
        plan: "p",
        week: 0,
        day: 0,
        title: "Complète",
        rpe: 8,
        measures: { seconds: 3600, hrAvg: 140, source: "mesure" },
        startedAt: "2026-12-14T09:00:00.000Z",
        items,
      });
      Log.addRecords([{ key: "squat", value: 150, previous: 140 }]);
      Log.declineRecord(saved.id, "bench", 110);
      Log.addVital({
        kind: "vma",
        value: 16,
        unit: "km/h",
        on: "2026-01-05",
        source: "test",
      });
    },
    [
      item({ setReps: [5, 5, 5] }),
      item({ key: "bench", done: false, actual: { reps: 0 } }),
    ],
  );
  await expect.poll(async () => (await remote(page))?.vitals?.length).toBe(1);
  await synced(page);
  const full = await readLocal(page);
  expect(full.format).toBe(FORMAT);
  return full;
}
// Le compte contient maintenant `data`, écrit par un autre appareil.
const writeRemote = (page, data) =>
  page.evaluate((value) => {
    const row = window.__fakeSupabaseTables.training_log[0];
    row.data = value;
    row.updated_at = new Date(Date.now() + 1000).toISOString();
  }, data);
const syncNow = (page) => page.evaluate(() => window.LuxaAccount.syncNow());

test("même appareil : l'ancien onglet écrit pendant que le site à jour est ouvert", async ({
  page,
  context,
}) => {
  const full = await seed(page);
  const old = asOldTab(full);
  old.sessions.push(newSession(full, 1));
  // Un autre onglet écrit vraiment dans le même localStorage.
  const tab = await context.newPage();
  await tab.goto("/robots.txt");
  await tab.evaluate(
    ([key, value]) => localStorage.setItem(key, value),
    [LOG, JSON.stringify(old)],
  );
  await expect
    .poll(async () => (await readLocal(page)).records?.length)
    .toBe(1);
  const repaired = await readLocal(page);
  expect(repaired.sessions[0]).toEqual(full.sessions[0]);
  expect(repaired.sessions).toHaveLength(2);
  for (const key of ["records", "vitals", "declined", "programs", "format"])
    expect(repaired[key], key).toEqual(full[key]);
  await expect.poll(async () => (await remote(page)).sessions.length).toBe(2);
  expect((await remote(page)).vitals).toHaveLength(1);
});

test("même appareil : réparé à l'ouverture de la page, avant toute écriture", async ({
  page,
}) => {
  const full = await seed(page);
  await page.evaluate(
    ([key, value]) => localStorage.setItem(key, value),
    [LOG, JSON.stringify(asOldTab(full))],
  );
  await page.goto("/compte.html");
  expect(await readLocal(page)).toEqual(full);
});

test("autre appareil : le compte retrouve les champs effacés", async ({
  page,
}) => {
  const full = await seed(page);
  const old = asOldTab(full);
  // L'ancien appareil corrige la séance 0 et en ajoute une.
  old.sessions[0] = { ...old.sessions[0], rev: 1, pain: true };
  old.sessions.push(newSession(full, 1));
  await writeRemote(page, old);
  await syncNow(page);
  await synced(page);
  const data = await remote(page);
  expect(data.sessions).toHaveLength(2);
  // La correction est gardée, avec l'effort et les mesures d'origine.
  expect(data.sessions[0]).toMatchObject({
    rev: 1,
    pain: true,
    rpe: 8,
    measures: full.sessions[0].measures,
    startedAt: full.sessions[0].startedAt,
  });
  for (const key of ["records", "vitals", "declined", "format"])
    expect(data[key], key).toEqual(full[key]);
  expect(data.programs.sbd.progress).toEqual(full.programs.sbd.progress);
  expect((await readLocal(page)).sessions).toEqual(data.sessions);
});

test("autre appareil, pendant qu'une séance attend ici : rien n'est perdu", async ({
  page,
}) => {
  const full = await seed(page);
  const old = asOldTab(full);
  old.sessions.push(newSession(full, 1));
  await writeRemote(page, old);
  await page.evaluate(
    (entry) =>
      window.LuxaTrainingLog.record({
        program: "sbd",
        plan: "p",
        week: 0,
        day: 2,
        title: "Ici",
        rpe: 6,
        items: [entry],
      }),
    item(),
  );
  await expect.poll(async () => (await remote(page)).sessions.length).toBe(3);
  await synced(page);
  const data = await remote(page);
  expect(data.sessions.map(({ rpe }) => rpe ?? null).sort()).toEqual(
    [6, 8, null].sort(),
  );
  expect(data.records).toHaveLength(1);
  expect(data.vitals).toHaveLength(1);
});

test("ancien onglet rechargé, sans copie locale : complété par le compte", async ({
  page,
}) => {
  const full = await seed(page);
  const old = asOldTab(full);
  old.sessions.push(newSession(full, 1));
  // Ses séances attendaient : le compte, lui, a tous les champs.
  await page.evaluate(
    ([log, safe, value]) => {
      localStorage.removeItem(safe);
      localStorage.setItem(log, value);
      const meta = JSON.parse(localStorage.getItem("luxa-fit-sync-meta-v1"));
      meta.dirty.log = true;
      localStorage.setItem("luxa-fit-sync-meta-v1", JSON.stringify(meta));
    },
    [LOG, SAFE, JSON.stringify(old)],
  );
  await syncNow(page);
  await synced(page);
  for (const data of [await remote(page), await readLocal(page)]) {
    expect(data.sessions).toHaveLength(2);
    expect(data.sessions[0]).toEqual(full.sessions[0]);
    expect(data.records).toEqual(full.records);
    expect(data.vitals).toEqual(full.vitals);
  }
});

test("une séance annulée dans l'ancien onglet reste annulée", async ({
  page,
}) => {
  const full = await seed(page);
  const old = asOldTab(full);
  old.sessions = [];
  await writeRemote(page, old);
  await syncNow(page);
  await synced(page);
  expect((await remote(page)).sessions).toEqual([]);
  expect((await remote(page)).records).toHaveLength(1);
});

// Format 3 (R-0 § 5.3) : le très vieil onglet ne connaît ni les réglages du
// moteur (config), ni le motif des clôtures, ni les évaluations, douleurs et
// réponses, ni les séries notées une par une. Il les efface en réécrivant le
// journal : ils doivent revenir, sur cet appareil comme dans le compte.
async function seedFormat3(page) {
  const full = await seed(page);
  await page.evaluate(
    ([key, items]) => {
      const Log = window.LuxaTrainingLog;
      Log.record({
        program: "sbd",
        plan: "p",
        week: 0,
        day: 2,
        title: "Séries notées",
        items,
      });
      // Programme passé avec son motif et son auteur.
      Log.activate("nutrition", { mode: "maintien" });
      Log.close("nutrition", { reason: "completed", by: "member" });
      // Champs écrits par les lots suivants (aucune fonction encore) : posés
      // tels qu'ils seront enregistrés, puis signalés comme une écriture du site.
      const log = JSON.parse(localStorage.getItem(key));
      log.programs.sbd.config = { engine: "sbd-1" };
      log.assessments = [
        {
          id: "2027-01-02|2027-01-02T10:00:00.000Z",
          on: "2027-01-02",
          overall: 4.5,
          muscles: { chest: 3, back: 4 },
          at: "2027-01-02T10:00:00.000Z",
        },
      ];
      log.pains = [
        {
          id: "genoux|2027-01-03T10:00:00.000Z",
          on: "2027-01-03",
          zone: "genoux",
          comment: "Gêne en descente",
          at: "2027-01-03T10:00:00.000Z",
        },
      ];
      log.painsResolved = { "genoux|2027-01-03T10:00:00.000Z": "2027-01-04" };
      log.acks = { limitations: "2027-01-04T10:00:00.000Z" };
      log.weeklyKm = [
        {
          id: "membre|2027-01-04T10:00:00.000Z",
          km: 32,
          on: "2027-01-04",
          at: "2027-01-04T10:00:00.000Z",
        },
      ];
      log.hyroxRaces = [
        {
          id: "course|essai",
          at: "2027-01-04T10:00:00.000Z",
          profile: {
            format: "solo",
            division: "open",
            gender: "men",
            ageGroup: "25-29",
          },
          times: { run1: 300, skiErg: 240 },
          totalSeconds: 4680,
          runTotalSeconds: null,
          roxzoneSeconds: 360,
          bestRunSeconds: 300,
          penaltySeconds: 15,
          raceId: "2026-09-17-maastricht",
        },
      ];
      localStorage.setItem(key, JSON.stringify(log));
      window.dispatchEvent(
        new CustomEvent("luxafit:trainingchange", { detail: {} }),
      );
    },
    [
      LOG,
      [
        item({
          lift: "squat",
          actual: {
            reps: 5,
            load: 100,
            series: [
              { reps: 5, load: 100, rir: 2 },
              { reps: 5, load: 100 },
              { reps: 4, load: 100, rir: 0 },
            ],
          },
        }),
      ],
    ],
  );
  await expect
    .poll(async () => (await remote(page))?.assessments?.length)
    .toBe(1);
  await synced(page);
  const full3 = await readLocal(page);
  expect(full3.sessions).toHaveLength(full.sessions.length + 1);
  expect(full3.past).toMatchObject([
    { program: "nutrition", reason: "completed", closedBy: "member" },
  ]);
  return full3;
}
// Ce que le très vieil onglet écrit à partir d'un journal de format 3 : il
// garde les programmes passés, mais sans motif ni auteur, et perd le reste.
function asOldTab3(log) {
  const old = asOldTab(log);
  old.programs = Object.fromEntries(
    Object.entries(old.programs).map(([name, active]) => [
      name,
      { ...active, config: undefined },
    ]),
  );
  old.sessions = old.sessions.map((session) => ({
    ...session,
    items: session.items.map((entry) => {
      const kept = { ...entry, actual: { ...entry.actual } };
      delete kept.lift;
      delete kept.actual.series;
      return kept;
    }),
  }));
  old.past = log.past.map((entry) => {
    const kept = { ...entry };
    delete kept.reason;
    delete kept.closedBy;
    return kept;
  });
  return JSON.parse(JSON.stringify(old));
}
const FORMAT3_KEYS = [
  "programs",
  "past",
  "assessments",
  "pains",
  "painsResolved",
  "acks",
  "weeklyKm",
  "hyroxRaces",
];

test.describe("Format 3 après un très vieil onglet", () => {
  test("même appareil : champs récents restaurés à l'ouverture de la page", async ({
    page,
  }) => {
    const full = await seedFormat3(page);
    const old = asOldTab3(full);
    // L'ancien onglet a bien tout effacé.
    expect(old.programs.sbd.config).toBeUndefined();
    expect(old.past[0].reason).toBeUndefined();
    expect(old.assessments).toBeUndefined();
    await page.evaluate(
      ([key, value]) => localStorage.setItem(key, value),
      [LOG, JSON.stringify(old)],
    );
    await page.goto("/compte.html");
    expect(await readLocal(page)).toEqual(full);
    await synced(page);
    const data = await remote(page);
    for (const key of [...FORMAT3_KEYS, "sessions", "format"])
      expect(data[key], key).toEqual(full[key]);
  });

  test("autre appareil : sa synchronisation n'efface rien dans le compte", async ({
    page,
  }) => {
    const full = await seedFormat3(page);
    const old = asOldTab3(full);
    // L'ancien appareil ajoute une séance et envoie son journal au compte.
    old.sessions.push(newSession(full, 1));
    await writeRemote(page, old);
    await syncNow(page);
    await synced(page);
    const data = await remote(page);
    expect(data.sessions).toHaveLength(full.sessions.length + 1);
    // Les séances d'origine reviennent entières, séries notées comprises.
    for (const session of full.sessions)
      expect(data.sessions.find(({ id }) => id === session.id)).toEqual(
        session,
      );
    expect(
      data.sessions.find(({ title }) => title === "Séries notées").items[0],
    ).toMatchObject({ lift: "squat", actual: { series: [{}, {}, {}] } });
    for (const key of [...FORMAT3_KEYS, "format"])
      expect(data[key], key).toEqual(full[key]);
    expect((await readLocal(page)).sessions).toEqual(data.sessions);
  });
});

test("données d'avant cette version : lues telles quelles, sans nouvel envoi", async ({
  page,
}) => {
  await page.goto("/dashboard.html");
  await synced(page);
  const data = {
    sessions: [
      {
        id: "hybrid|bloc|0|0",
        program: "hybrid",
        plan: "bloc",
        week: 0,
        day: 0,
        title: "Séance de production",
        date: "2026-12-11T10:00:00.000Z",
        feel: "dur",
        items: [item()],
      },
    ],
    starts: {},
    programs: {},
  };
  await page.evaluate((value) => {
    window.__fakeSupabaseTables.training_log = [
      {
        user_id: window.LuxaAccount.getState().user.id,
        data: value,
        updated_at: "2026-12-11T10:00:00.000Z",
      },
    ];
  }, data);
  await syncNow(page);
  await synced(page);
  expect(await readLocal(page)).toEqual(data);
  const row = await page.evaluate(
    () => window.__fakeSupabaseTables.training_log[0],
  );
  expect(row).toMatchObject({ data, updated_at: "2026-12-11T10:00:00.000Z" });
});

test.describe("Version future du site", () => {
  test("ce code refuse d'écrire et demande de recharger la page", async ({
    page,
  }) => {
    const full = await seed(page);
    const future = { ...full, format: FORMAT + 1, nouveau: ["gardé"] };
    const message = await page.evaluate(
      ([key, value]) => {
        localStorage.setItem(key, JSON.stringify(value));
        try {
          window.LuxaTrainingLog.markStarted("sbd", "p", 1, 1);
          window.LuxaTrainingLog.remove("sbd", "p", 0, 0);
          return null;
        } catch (error) {
          return error.message;
        }
      },
      [LOG, future],
    );
    expect(message).toContain("recharge la page");
    expect(await readLocal(page)).toEqual(future);
  });
});

test("copie de sécurité : même format partout, effacée à la déconnexion", async ({
  page,
}) => {
  const full = await seed(page);
  expect((await readLocal(page, SAFE)).data).toEqual(full);
  expect(await page.evaluate(() => window.LuxaTrainingLog.SAFE_KEY)).toBe(SAFE);
  const source = await (await page.request.get("/js/account.js")).text();
  const { FORMAT } = await page.evaluate(() => ({
    FORMAT: window.LuxaTrainingLog.FORMAT,
  }));
  expect(source).toContain(`const LOG_FORMAT = ${FORMAT};`);
  await page.evaluate(() => window.LuxaAccount.signOut());
  expect(await readLocal(page, SAFE)).toBeNull();
  expect(await readLocal(page)).toBeNull();
});

test("stockage plein : la séance passe avant la copie de sécurité", async ({
  page,
}) => {
  await seed(page);
  const result = await page.evaluate(
    ([log, safe, entry]) => {
      const original = Storage.prototype.setItem;
      Storage.prototype.setItem = function (key, value) {
        if (key === safe || (key === log && localStorage.getItem(safe)))
          throw new DOMException("plein", "QuotaExceededError");
        original.call(this, key, value);
      };
      window.LuxaTrainingLog.record({
        program: "sbd",
        plan: "p",
        week: 1,
        day: 0,
        title: "Pleine",
        items: [entry],
      });
      Storage.prototype.setItem = original;
      return [
        JSON.parse(localStorage.getItem(log)).sessions.length,
        localStorage.getItem(safe),
      ];
    },
    [LOG, SAFE, item()],
  );
  expect(result).toEqual([2, null]);
});
