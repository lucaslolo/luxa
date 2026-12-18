// Moteur Physique : contribution des exercices, volume prévu et réalisé.
import { test } from "node:test";
import assert from "node:assert/strict";
import { loadScripts } from "./load-scripts.mjs";

const window = loadScripts("exercise-library", "physique-engine");
const P = window.LuxaPhysiqueEngine;
// Les objets du moteur viennent d'un autre contexte : copie simple avant comparaison stricte.
const plain = (value) => JSON.parse(JSON.stringify(value));
const totals = (result) =>
  Object.fromEntries(
    Object.entries(plain(result.muscles)).map(([muscle, { total }]) => [
      muscle,
      total,
    ]),
  );
const nonZero = (result) =>
  Object.fromEntries(
    Object.entries(plain(result.muscles)).filter(([, { total }]) => total > 0),
  );

const strength = (key, sets, extra = {}) => ({
  key,
  label: key,
  kind: "strength",
  done: true,
  target: { sets, reps: 8 },
  actual: {},
  ...extra,
});
const session = (date, items, extra = {}) => ({
  id: `s-${date}`,
  program: "physique",
  plan: "bloc",
  week: 0,
  day: 0,
  title: "Jour 1",
  date,
  items,
  ...extra,
});

test("12 muscles suivis, avec leur libellé français", () => {
  assert.deepEqual(
    [...P.MUSCLES],
    [
      "chest",
      "back",
      "frontDelts",
      "sideDelts",
      "rearDelts",
      "biceps",
      "triceps",
      "quads",
      "hamstrings",
      "glutes",
      "calves",
      "abs",
    ],
  );
  assert.equal(P.LABELS.sideDelts, "Deltoïdes latéraux");
  assert.ok(
    Object.isFrozen(P) &&
      Object.isFrozen(P.MUSCLES) &&
      Object.isFrozen(P.LABELS),
  );
});

test("contribution : 1 pour un muscle principal, 0,5 pour un secondaire", () => {
  assert.deepEqual(plain(P.contribution("bench")), {
    chest: 1,
    triceps: 0.5,
    frontDelts: 0.5,
  });
  assert.deepEqual(plain(P.contribution({ id: "db-lateral" })), {
    sideDelts: 1,
  });
  assert.deepEqual(plain(P.contribution("deadlift")), {
    glutes: 1,
    hamstrings: 1,
    back: 0.5,
    quads: 0.5,
  });
});

test("contribution : équilibre, cardio et mobilité ne comptent pas ; inconnu = null", () => {
  assert.deepEqual(plain(P.contribution("single-leg-balance")), {});
  assert.deepEqual(plain(P.contribution("rower")), {});
  assert.deepEqual(
    plain(P.contribution({ id: "mobility", type: "mobility" })),
    {},
  );
  assert.equal(P.contribution("inconnu"), null);
  assert.equal(P.contribution(undefined), null);
});

test("clés de Force, HYROX et Hybride rattachées à la bibliothèque", () => {
  assert.equal(P.resolve("squat"), "back-squat");
  assert.equal(P.resolve("bench"), "bench");
  assert.equal(P.resolve("deadlift"), "deadlift");
  assert.equal(P.resolve("bulgarian"), "bulgarian");
  // Accessoires de Force : « acc-<nom> ».
  assert.equal(P.resolve("acc-tirage-horizontal-a-la-poulie"), "cable-row");
  assert.equal(
    P.resolve("acc-extension-triceps-a-la-poulie-corde"),
    "rope-pushdown",
  );
  // Variantes libres et exercices sans équivalent : inconnus.
  assert.equal(P.resolve("squat-variante"), null);
  assert.equal(P.resolve("step-ups"), null);
  assert.equal(P.resolve("station-sled-push"), null);
});

test("développé couché 3 × 8 : pectoraux 3 en direct, triceps et deltoïdes antérieurs 1,5 en indirect", () => {
  const result = P.plannedVolume([{ items: [{ id: "bench", sets: 3 }] }]);
  assert.deepEqual(nonZero(result), {
    chest: { direct: 3, indirect: 0, total: 3 },
    frontDelts: { direct: 0, indirect: 1.5, total: 1.5 },
    triceps: { direct: 0, indirect: 1.5, total: 1.5 },
  });
  assert.deepEqual([...result.unknown], []);
});

test("volume prévu : séances additionnées, exercices inconnus signalés sans casser le calcul", () => {
  const result = P.plannedVolume([
    {
      items: [
        { id: "bench", sets: 3 },
        { id: "db-fly", sets: 2 },
        { id: "inconnu", sets: 4 },
      ],
    },
    {
      items: [
        { id: "squat", sets: 4 },
        { id: "walk", sets: 1 },
        { id: "mobility" },
      ],
    },
  ]);
  assert.equal(result.muscles.chest.direct, 5);
  assert.equal(result.muscles.quads.direct, 4);
  assert.equal(result.muscles.glutes.indirect, 2);
  assert.deepEqual([...result.unknown], ["inconnu"]);
});

test("volume prévu : entrées vides ou invalides donnent 0 partout", () => {
  for (const input of [
    [],
    undefined,
    null,
    [{}],
    [{ items: null }],
    [{ items: [{ id: "bench", sets: "x" }] }],
  ]) {
    const result = P.plannedVolume(input);
    assert.deepEqual(nonZero(result), {});
  }
});

test("journal : objectif atteint = séries prévues", () => {
  const result = P.loggedVolume({
    sessions: [session("2026-12-14T12:00:00.000Z", [strength("bench", 3)])],
  });
  assert.equal(result.muscles.chest.direct, 3);
  assert.equal(result.muscles.triceps.indirect, 1.5);
  assert.equal(result.sessions, 1);
});

test("journal : mode séance = séries réellement faites", () => {
  const item = strength("bench", 4, {
    done: false,
    actual: { reps: 6 },
    setReps: [8, 8, 4, 0],
  });
  const result = P.loggedVolume([session("2026-12-14T12:00:00.000Z", [item])]);
  assert.equal(result.muscles.chest.direct, 3);
});

test("journal : objectif manqué compte les séries, 0 répétition ne compte rien", () => {
  const missed = strength("bench", 3, { done: false, actual: { reps: 5 } });
  const zero = strength("db-curl", 3, { done: false, actual: { reps: 0 } });
  const result = P.loggedVolume([
    session("2026-12-14T12:00:00.000Z", [missed, zero]),
  ]);
  assert.equal(result.muscles.chest.direct, 3);
  assert.equal(result.muscles.biceps.direct, 0);
});

test("journal : « Non fait » et séance non effectuée comptent 0, sans pénalité", () => {
  const skipped = strength("bench", 3, { done: false, actual: {} });
  const absent = session("2026-12-14T12:00:00.000Z", [
    strength("squat", 4, { done: false, actual: {} }),
    strength("leg-curl", 3, { done: false, actual: {} }),
  ]);
  const result = P.loggedVolume([
    session("2026-12-13T12:00:00.000Z", [skipped]),
    absent,
  ]);
  assert.deepEqual(nonZero(result), {});
  assert.equal(result.sessions, 2);
  for (const muscle of P.MUSCLES) assert.ok(result.muscles[muscle].total >= 0);
});

test("journal : course, temps, tours et cases à cocher ne comptent pas", () => {
  const items = [
    {
      key: "easy",
      label: "Footing",
      kind: "run",
      done: true,
      target: { speed: 10 },
      actual: {},
    },
    {
      key: "station-sled-push",
      label: "Sled",
      kind: "time",
      done: true,
      target: { seconds: 60 },
      actual: {},
    },
    {
      key: "hyrox-simulation",
      label: "Simulation",
      kind: "rounds",
      done: true,
      target: { rounds: 4 },
      actual: {},
    },
    {
      key: "plank",
      label: "Planche",
      kind: "check",
      done: true,
      target: {},
      actual: {},
    },
  ];
  const result = P.loggedVolume([session("2026-12-14T12:00:00.000Z", items)]);
  assert.deepEqual(nonZero(result), {});
  assert.deepEqual([...result.unknown], []);
});

test("journal : Force, HYROX et Hybride comptés ; variantes libres signalées", () => {
  const sessions = [
    session(
      "2026-12-10T12:00:00.000Z",
      [strength("squat", 5), strength("acc-tirage-horizontal-a-la-poulie", 3)],
      { program: "sbd" },
    ),
    session(
      "2026-12-11T12:00:00.000Z",
      [strength("deadlift", 3), strength("squat-variante", 3)],
      { program: "hyrox" },
    ),
    session("2026-12-12T12:00:00.000Z", [strength("bench", 4)], {
      program: "hybrid",
    }),
  ];
  const result = P.loggedVolume({ sessions });
  assert.equal(result.muscles.quads.direct, 5);
  assert.equal(result.muscles.quads.indirect, 1.5);
  assert.equal(result.muscles.back.direct, 3);
  assert.equal(result.muscles.back.indirect, 1.5);
  assert.equal(result.muscles.chest.direct, 4);
  assert.deepEqual([...result.unknown], ["squat-variante"]);
});

test("journal : période [from, to[, date seule lue à l'heure locale", () => {
  const sessions = [
    session("2026-12-06T23:30:00.000Z", [strength("bench", 1)]),
    session("2026-12-07T10:00:00.000Z", [strength("bench", 2)]),
    session("2026-12-13T22:00:00.000Z", [strength("bench", 4)]),
    session("2026-12-14T10:00:00.000Z", [strength("bench", 8)]),
  ];
  const isoWeek = P.loggedVolume(
    { sessions },
    { from: "2026-12-07T00:00:00.000Z", to: "2026-12-14T00:00:00.000Z" },
  );
  assert.equal(isoWeek.muscles.chest.direct, 6);
  assert.equal(isoWeek.sessions, 2);
  // « AAAA-MM-JJ » = minuit local : le résultat suit le fuseau de la machine.
  const from = new Date(2026, 11, 7).getTime();
  const to = new Date(2026, 11, 14).getTime();
  const expected = sessions
    .filter(
      ({ date }) =>
        new Date(date).getTime() >= from && new Date(date).getTime() < to,
    )
    .reduce((sum, { items }) => sum + items[0].target.sets, 0);
  assert.equal(
    P.loggedVolume({ sessions }, { from: "2026-12-07", to: "2026-12-14" })
      .muscles.chest.direct,
    expected,
  );
});

test("journal : vide, absent, ancien format ou séances abîmées ne cassent rien", () => {
  for (const journal of [
    undefined,
    null,
    {},
    { sessions: [] },
    [],
    { sessions: "x" },
  ]) {
    const result = P.loggedVolume(journal);
    assert.deepEqual(nonZero(result), {});
    assert.equal(result.sessions, 0);
  }
  // Journal sans marque `format` (comptes d'avant le lot 5) : séances sans rpe, setReps ni measures.
  const old = {
    sessions: [
      session(
        "2026-11-02T12:00:00.000Z",
        [strength("db-bench", 3), strength("lat-pulldown", 3)],
        { feel: "ok" },
      ),
    ],
    starts: {},
    programs: {},
  };
  const result = P.loggedVolume(old);
  assert.equal(result.muscles.chest.direct, 3);
  assert.equal(result.muscles.back.direct, 3);
  // Séance sans date valide ou sans exercices : ignorée.
  const broken = [
    { date: "pas une date", items: [strength("bench", 3)] },
    { date: "2026-12-01T12:00:00.000Z" },
    null,
  ];
  assert.equal(P.loggedVolume(broken).sessions, 0);
});

test("déterministe et sans mutation des objets reçus", () => {
  const journal = {
    sessions: [
      session("2026-12-14T12:00:00.000Z", [
        strength("bench", 3, { setReps: [8, 8, 0] }),
        strength("squat-variante", 2),
      ]),
      session("2026-12-15T12:00:00.000Z", [
        strength("deadlift", 3, { done: false, actual: { reps: 2 } }),
      ]),
    ],
  };
  const planned = [
    {
      items: [
        { id: "bench", sets: 3 },
        { id: "inconnu", sets: 1 },
      ],
    },
  ];
  const frozen = (value) => {
    Object.values(value).forEach(
      (child) => child && typeof child === "object" && frozen(child),
    );
    return Object.freeze(value);
  };
  const before = JSON.stringify({ journal, planned });
  frozen(journal);
  frozen(planned);
  const first = JSON.stringify([
    P.loggedVolume(journal),
    P.plannedVolume(planned),
  ]);
  const second = JSON.stringify([
    P.loggedVolume(journal),
    P.plannedVolume(planned),
  ]);
  assert.equal(first, second);
  assert.equal(JSON.stringify({ journal, planned }), before);
});

test("cohérence : total = direct + indirect, somme = séries × contributions", () => {
  const planned = [
    {
      items: [
        "bench",
        "deadlift",
        "ohp",
        "pullup",
        "rdl",
        "db-lateral",
        "calf-raise",
        "plank",
      ].map((id, index) => ({ id, sets: index + 1 })),
    },
  ];
  const result = P.plannedVolume(planned);
  let expected = 0;
  planned[0].items.forEach(({ id, sets }) =>
    Object.values(plain(P.contribution(id))).forEach(
      (share) => (expected += share * sets),
    ),
  );
  let sum = 0;
  for (const muscle of P.MUSCLES) {
    const { direct, indirect, total } = result.muscles[muscle];
    assert.equal(total, direct + indirect);
    sum += total;
  }
  assert.equal(sum, expected);
});

// Référence pour le lot B : semaine 2 du programme Physique actuel à 4 séances,
// telle que générée pendant l'audit (homme, 30 ans, intermédiaire, salle,
// 60 min, objectif muscle). Ce n'est pas un jugement : ce test fixe le point
// de départ auquel les améliorations du lot B seront comparées.
const AUDIT_4_SESSIONS = [
  {
    items: [
      ["bench", 3],
      ["barbell-row", 3],
      ["ohp", 3],
      ["pullup", 3],
      ["db-lateral", 2],
      ["db-curl", 2],
    ],
  },
  {
    items: [
      ["back-squat", 3],
      ["deadlift", 3],
      ["bulgarian", 3],
      ["leg-curl", 2],
      ["calf-raise", 2],
      ["dead-bug", 3],
    ],
  },
  {
    items: [
      ["lat-pulldown", 3],
      ["db-bench", 3],
      ["chest-supported-row", 3],
      ["incline-db", 3],
      ["face-pull", 2],
      ["rope-pushdown", 2],
    ],
  },
  {
    items: [
      ["rdl", 3],
      ["goblet-squat", 3],
      ["reverse-lunge", 3],
      ["hip-thrust", 3],
      ["wall-sit", 3],
      ["plank", 3],
    ],
  },
].map(({ items }) => ({ items: items.map(([id, sets]) => ({ id, sets })) }));

test("référence de l'audit : déséquilibre du programme actuel à 4 séances", () => {
  const result = P.plannedVolume(AUDIT_4_SESSIONS);
  assert.deepEqual([...result.unknown], []);
  assert.deepEqual(totals(result), {
    chest: 9,
    back: 13.5,
    frontDelts: 7.5,
    sideDelts: 3.5,
    rearDelts: 5,
    biceps: 8,
    triceps: 8,
    quads: 16.5,
    hamstrings: 9.5,
    glutes: 13.5,
    calves: 2,
    abs: 6,
  });
  // Le constat de l'audit : deltoïdes latéraux et mollets très en dessous des autres.
  assert.ok(result.muscles.sideDelts.total < result.muscles.quads.total / 4);
  assert.ok(result.muscles.calves.total < result.muscles.back.total / 6);
});
