// Journal format 3 (refonte, R-0) : lecture sans perte du format 2, nouveaux
// champs conservés et bornés, piliers, clôtures et fin automatique.
import { test } from "node:test";
import assert from "node:assert/strict";
import { loadScripts } from "./load-scripts.mjs";

const KEY = "luxa-fit-training-log-v1";
const copy = (value) => JSON.parse(JSON.stringify(value));

function setup(journal) {
  const window = loadScripts("training-log");
  if (journal) window.localStorage.setItem(KEY, JSON.stringify(journal));
  const stored = () => JSON.parse(window.localStorage.getItem(KEY));
  return { Log: window.LuxaTrainingLog, stored, window };
}

const item = (done = true, extra = {}) => ({
  key: "footing",
  label: "Footing",
  kind: "run",
  done,
  target: { distance: 5 },
  actual: done ? {} : {},
  ...extra,
});
const session = (program, plan, week, day, done = true) => ({
  program,
  plan,
  week,
  day,
  title: `Séance ${week}-${day}`,
  date: "2027-01-10T08:00:00.000Z",
  items: [item(done)],
});

// Journal de la forme du compte 2 (aucune donnée personnelle) : Hybride
// actif en deux séances par jour, une Nutrition passée sans motif.
const HYBRID = {
  since: "2026-12-01",
  settings: {
    perDay: 2,
    division: "open",
    gender: "homme",
    rank: "or",
    mode: "cible",
  },
  agenda: {
    plan: "hybride-2027-02-01",
    start: "2026-12-01",
    end: "2027-02-01",
    counts: [9, 9, 8],
    fixed: [2],
  },
  light: ["hybride-2027-02-01|1"],
  reviewed: "hybride-2027-02-01|0",
};
const FORMAT2 = {
  format: 2,
  sessions: [
    session("hybrid", "hybride-2027-02-01", 0, 0),
    session("hybrid", "hybride-2027-02-01", 0, 1),
  ],
  starts: { hybrid: "2026-12-01" },
  programs: { hybrid: HYBRID },
  past: [
    {
      id: "nutrition|2026-10-01|1",
      program: "nutrition",
      until: "2026-11-01",
      since: "2026-10-01",
      settings: { mode: "seche", targetKg: 70 },
    },
  ],
};

test("un journal format 2 est relu et réécrit sans perte", () => {
  const { Log, stored } = setup(FORMAT2);
  assert.deepEqual(copy(Log.activeProgram("hybrid")), HYBRID);
  Log.addVital({
    kind: "fcmax",
    value: 190,
    unit: "bpm",
    on: "2027-01-05",
    source: "test",
  });
  const after = stored();
  assert.deepEqual(after.programs, FORMAT2.programs);
  assert.deepEqual(after.past, FORMAT2.past);
  assert.deepEqual(after.starts, FORMAT2.starts);
  assert.equal(after.sessions.length, 2);
  assert.deepEqual(
    after.sessions.map((entry) => entry.id),
    ["hybrid|hybride-2027-02-01|0|0", "hybrid|hybride-2027-02-01|0|1"],
  );
});

test("lectures par défaut : ancien passé abandonné, moteur 1, rang Physique provisoire", () => {
  const { Log } = setup(FORMAT2);
  assert.deepEqual(copy(Log.closure(FORMAT2.past[0])), {
    reason: "abandoned",
    closedBy: "member",
  });
  assert.deepEqual(copy(Log.configOf("hybrid", Log.activeProgram("hybrid"))), {
    engine: "hybrid-1",
  });
  assert.deepEqual(
    copy(
      Log.configOf("physique", {
        since: "2027-01-01",
        settings: { rank: "champion" },
      }),
    ),
    {
      engine: "physique-1",
      rankSource: "force-provisoire",
    },
  );
  assert.deepEqual(
    copy(
      Log.configOf("physique", {
        config: { engine: "physique-2", rankSource: "physique" },
      }),
    ),
    {
      engine: "physique-2",
      rankSource: "physique",
    },
  );
});

const FORMAT3_FIELDS = {
  ...FORMAT2,
  programs: {
    hybrid: {
      ...HYBRID,
      config: {
        engine: "hybrid-1",
        note: "ok",
        flags: ["a", "b"],
        ready: true,
      },
    },
  },
  past: [{ ...FORMAT2.past[0], reason: "completed", closedBy: "auto" }],
  sessions: [
    {
      ...session("hybrid", "hybride-2027-02-01", 0, 0),
      items: [
        {
          key: "squat",
          label: "Squat",
          kind: "strength",
          done: true,
          target: { sets: 3, reps: 5, load: 100 },
          actual: {
            load: 105,
            series: [
              { reps: 5, load: 100, rir: 2 },
              { reps: 5, load: 105 },
              { reps: 4 },
            ],
          },
          setReps: [5, 5, 4],
          lift: "squat",
        },
        {
          key: "simulation",
          label: "Simulation",
          kind: "rounds",
          done: true,
          target: { rounds: 4, seconds: 1800 },
          actual: { seconds: 1700 },
          timeSource: "estimation",
        },
      ],
    },
  ],
  assessments: [
    {
      id: "2027-01-02|2027-01-02T10:00:00.000Z",
      on: "2027-01-02",
      overall: 6.5,
      muscles: { chest: 3, forearms: 1, calves: 6 },
      at: "2027-01-02T10:00:00.000Z",
    },
  ],
  pains: [
    {
      id: "genoux|2027-01-03T09:00:00.000Z",
      on: "2027-01-03",
      zone: "genoux",
      comment: "Gêne en descente",
      at: "2027-01-03T09:00:00.000Z",
    },
    {
      id: "lombaires|2027-01-01T09:00:00.000Z",
      on: "2026-12-20",
      zone: "lombaires",
      origin: "profil",
      at: "2027-01-01T09:00:00.000Z",
    },
  ],
  painsResolved: { "lombaires|2027-01-01T09:00:00.000Z": "2027-01-06" },
  acks: { limitations: "2027-01-01T09:00:00.000Z" },
};

test("les champs du format 3 sont lus et conservés à l'écriture", () => {
  const { Log, stored } = setup(FORMAT3_FIELDS);
  Log.addVital({
    kind: "fcmax",
    value: 190,
    unit: "bpm",
    on: "2027-01-05",
    source: "test",
  });
  const after = stored();
  for (const name of [
    "programs",
    "past",
    "assessments",
    "pains",
    "painsResolved",
    "acks",
  ]) {
    assert.deepEqual(after[name], FORMAT3_FIELDS[name], name);
  }
  assert.deepEqual(after.sessions[0].items, FORMAT3_FIELDS.sessions[0].items);
});

test("les nouveaux champs invalides sont écartés, sans casser la lecture", () => {
  const { Log, stored } = setup({
    ...FORMAT2,
    programs: {
      hybrid: {
        ...HYBRID,
        config: {
          "mauvaise-clé": 1,
          ok: "oui",
          trop: "x".repeat(81),
          objet: { a: 1 },
        },
      },
    },
    past: [{ ...FORMAT2.past[0], reason: "supprimé", closedBy: "robot" }],
    sessions: [
      {
        ...session("hybrid", "hybride-2027-02-01", 0, 0),
        items: [
          {
            ...item(),
            lift: "squat-pause",
            timeSource: "inventé",
            actual: { series: [{ reps: 5, rir: 11 }] },
          },
          { ...item(), actual: { series: [{ reps: 2.5 }] } },
        ],
      },
    ],
    assessments: [
      {
        id: "a",
        on: "2027-01-02",
        overall: 7.3,
        muscles: {},
        at: "2027-01-02T10:00:00.000Z",
      },
      {
        id: "b",
        on: "2027-01-02",
        overall: 11,
        muscles: {},
        at: "2027-01-02T10:00:00.000Z",
      },
      {
        id: "c",
        on: "2027-01-02",
        overall: 5,
        muscles: { chest: 11, back: 0, quads: 2.5, cou: 3, glutes: 4 },
        at: "2027-01-02T10:00:00.000Z",
      },
    ],
    pains: [
      {
        id: "d",
        on: "2027-01-03",
        zone: "cardio",
        at: "2027-01-03T09:00:00.000Z",
      },
      {
        id: "e",
        on: "2027-01-03",
        zone: "genoux",
        comment: "x".repeat(501),
        at: "2027-01-03T09:00:00.000Z",
      },
    ],
    painsResolved: { d: "hier" },
    acks: { limitations: "jamais" },
  });
  assert.deepEqual(copy(Log.activeProgram("hybrid").config), { ok: "oui" });
  Log.addVital({
    kind: "fcmax",
    value: 190,
    unit: "bpm",
    on: "2027-01-05",
    source: "test",
  });
  const after = stored();
  assert.deepEqual(after.past[0], FORMAT2.past[0]);
  assert.deepEqual(after.sessions[0].items[0], item());
  assert.deepEqual(after.sessions[0].items[1], item());
  // Seule l'évaluation valide reste, avec ses seuls niveaux valides ; le
  // commentaire trop long retire le commentaire, pas la douleur.
  assert.deepEqual(after.assessments, [
    {
      id: "c",
      on: "2027-01-02",
      overall: 5,
      muscles: { glutes: 4 },
      at: "2027-01-02T10:00:00.000Z",
    },
  ]);
  assert.deepEqual(after.pains, [
    {
      id: "e",
      on: "2027-01-03",
      zone: "genoux",
      at: "2027-01-03T09:00:00.000Z",
    },
  ]);
  assert.equal(after.painsResolved, undefined);
  assert.equal(after.acks, undefined);
});

test("piliers : déduits de la clé, jamais stockés", () => {
  const { Log } = setup();
  assert.deepEqual(
    [
      "physique",
      "sbd",
      "running",
      "hyrox",
      "hybrid",
      "nutrition",
      "mentalite",
    ].map(Log.pillarOf),
    [
      "entrainement",
      "entrainement",
      "entrainement",
      "entrainement",
      "entrainement",
      "nutrition",
      "mentalite",
    ],
  );
  assert.equal(Log.pillarOf("inconnu"), null);
});

test("un seul programme d'entraînement actif ; Nutrition à côté reste permis", () => {
  const { Log } = setup();
  Log.activate("physique", { rank: "or" });
  assert.throws(
    () => Log.activate("running", {}),
    (error) => error.pillar === "entrainement" && error.active === "physique",
  );
  assert.throws(() => Log.activate("hybrid", {}), /déjà en cours/);
  assert.equal(Log.activeProgram("running"), null);
  Log.activate("nutrition", { mode: "maintien" });
  assert.deepEqual([...Log.activeOfPillar("entrainement")], ["physique"]);
  assert.deepEqual([...Log.activeOfPillar("nutrition")], ["nutrition"]);
});

test("paire héritée : lue normalement, aucun programme clôturé d'office", () => {
  const { Log, stored } = setup({
    ...FORMAT2,
    programs: {
      hybrid: HYBRID,
      physique: { since: "2026-11-01", settings: {} },
    },
  });
  assert.deepEqual([...Log.activeOfPillar("entrainement")].sort(), [
    "hybrid",
    "physique",
  ]);
  assert.deepEqual([...Log.settle(new Date("2027-01-10T12:00:00"))], []);
  assert.deepEqual(Object.keys(stored().programs).sort(), [
    "hybrid",
    "physique",
  ]);
});

test("clôtures : motif et auteur enregistrés, abandon gardé comme alias", () => {
  const { Log, stored } = setup({
    ...FORMAT2,
    programs: {
      hybrid: HYBRID,
      nutrition: { since: "2026-12-05", settings: { mode: "seche" } },
    },
  });
  assert.throws(
    () => Log.close("hybrid", { reason: "supprimé" }),
    /Clôture invalide/,
  );
  assert.equal(Log.close("nutrition", { reason: "completed" }), true);
  assert.equal(Log.abandon("hybrid"), true);
  assert.equal(Log.close("hybrid", { reason: "abandoned" }), false);
  const past = stored().past;
  assert.deepEqual(
    past.slice(1).map(({ id, program, reason, closedBy }) => ({
      id,
      program,
      reason,
      closedBy,
    })),
    [
      {
        id: "nutrition|2026-12-05|1",
        program: "nutrition",
        reason: "completed",
        closedBy: "member",
      },
      {
        id: "hybrid|2026-12-01|1",
        program: "hybrid",
        reason: "abandoned",
        closedBy: "member",
      },
    ],
  );
  // Le programme clôturé garde ses réglages, son calendrier et ses séances.
  assert.deepEqual(past[2].agenda, HYBRID.agenda);
  assert.equal(stored().sessions.length, 2);
});

// Fin automatique : programme daté, 3 séances prévues (2 + 1).
const DATED = {
  since: "2026-12-01",
  settings: {},
  agenda: {
    plan: "p",
    start: "2026-12-01",
    end: "2027-01-10",
    counts: [2, 1],
    fixed: [],
  },
};
const at = (iso) => new Date(`${iso}T12:00:00`);

test("fin automatique : toutes les séances prévues faites", () => {
  const { Log, stored } = setup({
    format: 2,
    sessions: [session("running", "p", 0, 0), session("running", "p", 0, 1)],
    starts: {},
    programs: { running: DATED },
  });
  assert.deepEqual([...Log.settle(at("2027-01-05"))], []);
  Log.record(session("running", "p", 1, 0));
  assert.deepEqual([...Log.settle(at("2027-01-05"))], ["running"]);
  assert.deepEqual(copy(Log.closure(stored().past[0])), {
    reason: "completed",
    closedBy: "auto",
  });
  assert.equal(Log.activeProgram("running"), null);
  // Idempotente : rien de plus au second appel.
  assert.deepEqual([...Log.settle(at("2027-01-05"))], []);
  assert.equal(stored().past.length, 1);
});

test("fin automatique : une séance entièrement « Non fait » ne compte pas", () => {
  const { Log } = setup({
    format: 2,
    sessions: [
      session("running", "p", 0, 0),
      session("running", "p", 0, 1),
      session("running", "p", 1, 0, false),
    ],
    starts: {},
    programs: { running: DATED },
  });
  assert.deepEqual([...Log.settle(at("2027-01-12"))], []);
});

test("fin automatique : délai de 7 jours après la date de fin", () => {
  const { Log } = setup({
    format: 2,
    sessions: [],
    starts: {},
    programs: { running: DATED },
  });
  // Pendant le délai, le programme reste actif et une séance s'enregistre.
  assert.deepEqual([...Log.settle(at("2027-01-11"))], []);
  assert.deepEqual([...Log.settle(at("2027-01-17"))], []);
  Log.record(session("running", "p", 1, 0));
  assert.ok(Log.get("running", "p", 1, 0));
  assert.deepEqual([...Log.settle(at("2027-01-18"))], ["running"]);
});

test("fin automatique : jamais sans date de fin ni sans calendrier", () => {
  const { Log } = setup({
    format: 2,
    sessions: [],
    starts: {},
    programs: {
      physique: {
        since: "2026-01-01",
        settings: {},
        agenda: {
          plan: "bloc",
          start: "2026-01-01",
          end: null,
          counts: [3],
          fixed: [],
        },
      },
      nutrition: { since: "2026-01-01", settings: {} },
    },
  });
  assert.deepEqual([...Log.settle(at("2030-01-01"))], []);
});
