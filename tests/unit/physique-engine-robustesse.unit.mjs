// Moteur Physique : données invalides, dates limites et cas que les 25 premiers
// tests ne couvraient pas. Une donnée invalide n'est jamais comptée ni
// corrigée : elle est signalée dans `invalid`.
import { test } from "node:test";
import assert from "node:assert/strict";
import { loadScripts } from "./load-scripts.mjs";

const P = loadScripts("exercise-library", "physique-engine").LuxaPhysiqueEngine;
const plain = (value) => JSON.parse(JSON.stringify(value));
const strength = (key, sets, extra = {}) => ({
  key,
  label: key,
  kind: "strength",
  done: true,
  target: { sets, reps: 8 },
  actual: {},
  ...extra,
});
const at = (date, items, extra = {}) => ({ date, items, ...extra });

test("clés héritées d'Object : inconnues, jamais prises pour des exercices", () => {
  for (const key of [
    "constructor",
    "toString",
    "__proto__",
    "hasOwnProperty",
    "valueOf",
  ]) {
    assert.equal(P.resolve(key), null, key);
    assert.equal(P.contribution(key), null, key);
    const result = P.loggedVolume([
      at("2026-12-14T12:00:00.000Z", [strength(key, 3)]),
    ]);
    assert.deepEqual([...result.unknown], [key]);
  }
});

test("volume prévu : séries négatives, décimales, en texte, booléennes ou démesurées sont signalées, pas comptées", () => {
  for (const sets of [
    -3,
    2.5,
    "3",
    true,
    null,
    undefined,
    1e9,
    Number.NaN,
    Infinity,
  ]) {
    const result = P.plannedVolume([{ items: [{ id: "bench", sets }] }]);
    assert.equal(result.muscles.chest.total, 0, String(sets));
    assert.deepEqual(
      plain(result.invalid),
      [{ key: "bench", reason: "séries" }],
      String(sets),
    );
  }
  // 0 série : valide, rien à compter.
  assert.deepEqual(
    plain(P.plannedVolume([{ items: [{ id: "bench", sets: 0 }] }]).invalid),
    [],
  );
});

test("journal : séries, répétitions ou réussite mal formées sont signalées, pas comptées", () => {
  const cases = [
    strength("bench", "3"),
    strength("bench", -2),
    strength("bench", 2.5),
    strength("bench", 3, { done: "true" }),
    strength("bench", 3, { done: false, actual: { reps: "5" } }),
    strength("bench", 3, { setReps: [8, -1, 8] }),
    strength("bench", 3, { setReps: "8,8,8" }),
    {
      key: "bench",
      label: "x",
      kind: "strength",
      done: true,
      target: {},
      actual: {},
    },
  ];
  for (const item of cases) {
    const result = P.loggedVolume([at("2026-12-14T12:00:00.000Z", [item])]);
    assert.equal(result.muscles.chest.total, 0, JSON.stringify(item));
    assert.deepEqual(
      plain(result.invalid),
      [{ key: "bench", reason: "données de séance" }],
      JSON.stringify(item),
    );
  }
});

test("journal : « Non fait » sans séries prévues n'est pas une erreur", () => {
  const skipped = {
    key: "bench",
    label: "x",
    kind: "strength",
    done: false,
    target: {},
    actual: {},
  };
  const result = P.loggedVolume([at("2026-12-14T12:00:00.000Z", [skipped])]);
  assert.deepEqual(plain(result.invalid), []);
  assert.equal(result.muscles.chest.total, 0);
});

test("journal : mode séance, séries cochées au-delà du prévu comptées telles quelles", () => {
  const result = P.loggedVolume([
    at("2026-12-14T12:00:00.000Z", [
      strength("bench", 3, { setReps: [8, 8, 8, 6] }),
    ]),
  ]);
  assert.equal(result.muscles.chest.direct, 4);
});

test("période : date impossible, texte invalide ou période inversée refusés", () => {
  const sessions = [at("2026-12-14T12:00:00.000Z", [strength("bench", 3)])];
  assert.throws(() => P.loggedVolume(sessions, { from: "2026-02-31" }), {
    name: "RangeError",
  });
  assert.throws(() => P.loggedVolume(sessions, { to: "n'importe quoi" }), {
    name: "RangeError",
  });
  assert.throws(
    () => P.loggedVolume(sessions, { from: "2026-12-20", to: "2026-12-01" }),
    { name: "RangeError" },
  );
  assert.throws(() => P.loggedVolume(sessions, { from: new Date("x") }), {
    name: "RangeError",
  });
  // Objet Date et période vide (from = to) acceptés.
  assert.equal(
    P.loggedVolume(sessions, { from: new Date("2026-12-14T00:00:00.000Z") })
      .muscles.chest.direct,
    3,
  );
  assert.equal(
    P.loggedVolume(sessions, {
      from: "2026-12-14T00:00:00.000Z",
      to: "2026-12-14T00:00:00.000Z",
    }).sessions,
    0,
  );
});

test("période : bornes exactes, from inclus et to exclu à la milliseconde", () => {
  const sessions = [
    at("2026-12-07T00:00:00.000Z", [strength("bench", 1)]),
    at("2026-12-14T00:00:00.000Z", [strength("bench", 2)]),
  ];
  const result = P.loggedVolume(sessions, {
    from: "2026-12-07T00:00:00.000Z",
    to: "2026-12-14T00:00:00.000Z",
  });
  assert.equal(result.muscles.chest.direct, 1);
});

test("séances écartées : date invalide, impossible ou non textuelle, sans exercices", () => {
  const sessions = [
    at("2026-02-31", [strength("bench", 3)]),
    at(1765713600000, [strength("bench", 3)]),
    at("", [strength("bench", 3)]),
    { date: "2026-12-14T12:00:00.000Z" },
    null,
  ];
  const result = P.loggedVolume(sessions);
  assert.equal(result.sessions, 0);
  assert.equal(result.ignored, 5);
  assert.equal(result.muscles.chest.total, 0);
});

test("même séance deux fois (même identifiant) : comptée une seule fois", () => {
  const twice = at("2026-12-14T12:00:00.000Z", [strength("bench", 3)], {
    id: "physique|bloc|0|0",
  });
  const result = P.loggedVolume([twice, { ...twice }]);
  assert.equal(result.muscles.chest.direct, 3);
  assert.equal(result.sessions, 1);
  assert.equal(result.ignored, 1);
});

test("plusieurs séances le même jour et plusieurs programmes : toutes comptées", () => {
  const sessions = [
    at("2026-12-14T07:00:00.000Z", [strength("squat", 5)], {
      id: "sbd|a|0|0",
      program: "sbd",
    }),
    at("2026-12-14T07:00:00.000Z", [strength("back-squat", 3)], {
      id: "physique|b|0|0",
      program: "physique",
    }),
    at("2026-12-14T18:00:00.000Z", [strength("squat", 4)], {
      id: "hybrid|c|0|1",
      program: "hybrid",
    }),
  ];
  const result = P.loggedVolume(sessions);
  assert.equal(result.muscles.quads.direct, 12);
  assert.equal(result.sessions, 3);
});

test("ordre des propriétés et des séances sans effet sur le résultat", () => {
  const a = at(
    "2026-12-14T12:00:00.000Z",
    [strength("bench", 3), strength("rdl", 2)],
    { id: "a" },
  );
  const b = at("2026-12-15T12:00:00.000Z", [strength("db-row", 4)], {
    id: "b",
  });
  const shuffled = (session) =>
    Object.fromEntries(Object.entries(session).reverse());
  const first = JSON.stringify(P.loggedVolume([a, b]));
  assert.equal(
    JSON.stringify(P.loggedVolume([shuffled(b), shuffled(a)])),
    first,
  );
  const planned = [{ items: [{ sets: 3, id: "bench" }] }];
  assert.equal(
    JSON.stringify(P.plannedVolume(planned)),
    JSON.stringify(P.plannedVolume([{ items: [{ id: "bench", sets: 3 }] }])),
  );
});

test("unilatéral : une série « par jambe » compte une série", () => {
  const result = P.plannedVolume([{ items: [{ id: "bulgarian", sets: 3 }] }]);
  assert.equal(result.muscles.quads.direct, 3);
});

test("cohérence : tout réussi, volume réalisé = volume prévu", () => {
  const plan = [
    ["bench", 3],
    ["deadlift", 3],
    ["db-lateral", 4],
    ["cable-row", 3],
  ];
  const planned = P.plannedVolume([
    { items: plan.map(([id, sets]) => ({ id, sets })) },
  ]);
  const logged = P.loggedVolume([
    at(
      "2026-12-14T12:00:00.000Z",
      plan.map(([id, sets]) => strength(id, sets)),
    ),
  ]);
  assert.deepEqual(plain(logged.muscles), plain(planned.muscles));
});

test("résultats gelés, avertissements compris", () => {
  const result = P.loggedVolume([
    at("2026-12-14T12:00:00.000Z", [strength("bench", "3"), strength("x", 3)]),
  ]);
  assert.ok(
    Object.isFrozen(result) &&
      Object.isFrozen(result.invalid) &&
      Object.isFrozen(result.invalid[0]) &&
      Object.isFrozen(result.unknown),
  );
});
