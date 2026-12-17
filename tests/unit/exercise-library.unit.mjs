// Bibliothèque d'exercices : muscles annotés, et choix des exercices inchangé.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { loadScripts } from "./load-scripts.mjs";

const { LuxaExercises: E } = loadScripts("exercise-library");
const KEYS = [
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
];
const STRENGTH = ["compound", "isolation", "core"];

test("chaque exercice de musculation a au moins un muscle principal", () => {
  const strength = E.LIBRARY.filter((exercise) =>
    STRENGTH.includes(exercise.type),
  );
  assert.equal(strength.length, 73);
  for (const exercise of strength) {
    const muscles = E.MUSCLES_BY_EXERCISE[exercise.id];
    assert.ok(muscles, `${exercise.id} sans muscles`);
    assert.ok(
      muscles.primary.length >= 1,
      `${exercise.id} sans muscle principal`,
    );
  }
});

test("équilibre et cardio n'ont pas de muscles comptés", () => {
  const others = E.LIBRARY.filter(
    (exercise) => !STRENGTH.includes(exercise.type),
  );
  assert.deepEqual([...others.map((exercise) => exercise.type)].sort(), [
    "balance",
    "balance",
    "cardio",
    "cardio",
    "cardio",
    "cardio",
    "cardio",
  ]);
  for (const exercise of others)
    assert.equal(E.MUSCLES_BY_EXERCISE[exercise.id], undefined, exercise.id);
});

test("la table ne nomme que des exercices existants et les 12 clés connues", () => {
  for (const [id, { primary, secondary }] of Object.entries(
    E.MUSCLES_BY_EXERCISE,
  )) {
    assert.ok(E.find(id), `${id} absent de la bibliothèque`);
    for (const muscle of [...primary, ...secondary])
      assert.ok(KEYS.includes(muscle), `${id} : clé ${muscle}`);
    assert.equal(
      new Set(primary).size,
      primary.length,
      `${id} : muscle principal en double`,
    );
    assert.equal(
      new Set(secondary).size,
      secondary.length,
      `${id} : muscle secondaire en double`,
    );
    assert.deepEqual(
      [...primary.filter((muscle) => secondary.includes(muscle))],
      [],
      `${id} : muscle à la fois principal et secondaire`,
    );
  }
});

test("la table est gelée", () => {
  assert.ok(Object.isFrozen(E.MUSCLES_BY_EXERCISE));
  assert.ok(Object.isFrozen(E.MUSCLES_BY_EXERCISE.bench.primary));
  assert.ok(Object.isFrozen(E.MUSCLES_BY_EXERCISE.bench.secondary));
});

// Empreinte de la bibliothèque (hors muscles), de REASONS et de pick sur
// 135 profils × 20 motifs, deux choix successifs chacun, enregistrée sur
// `main` (4759b5a) AVANT l'ajout des muscles. Tout changement d'ordre,
// d'identifiant, de matériel, de restriction ou de choix la modifie.
const BASELINE =
  "a055f8989d8943c0c66302c08d64a8c183363ca6ccbc54602544a1866021e010";
const FLAGS = [
  "senior",
  "knees",
  "lowerBack",
  "shoulders",
  "elbows",
  "hips",
  "lowImpact",
  "heavy",
  "cardio",
];
const FLAG_SETS = [
  [],
  ...FLAGS.map((flag) => [flag]),
  ["knees", "lowerBack"],
  ["shoulders", "elbows"],
  ["senior", "cardio"],
  ["heavy", "knees", "hips"],
  FLAGS,
];

function snapshot() {
  const patterns = [
    ...new Set([
      ...E.LIBRARY.flatMap((exercise) => exercise.patterns),
      "vpush",
      "hpush",
      "vpull",
      "squat",
      "unilateral",
      "quad",
      "inconnu",
    ]),
  ].sort();
  const show = ({ exercise, replaced }) =>
    `${exercise?.id ?? "-"}${replaced ? `>${replaced.from}|${replaced.to}|${replaced.reason}` : ""}`;
  const picks = {};
  for (const equipment of ["salle", "halteres", "maison"])
    for (const experience of ["debutant", "intermediaire", "avance"])
      for (const set of FLAG_SETS) {
        const flags = Object.fromEntries(set.map((flag) => [flag, true]));
        const row = patterns.map((pattern) => {
          const first = E.pick(pattern, { equipment, experience }, flags);
          const second = E.pick(
            pattern,
            { equipment, experience },
            flags,
            new Set(first.exercise ? [first.exercise.id] : []),
          );
          return `${pattern}=${show(first)};${show(second)}`;
        });
        picks[`${equipment}/${experience}/${set.join("+") || "aucun"}`] =
          row.join(" ");
      }
  const library = E.LIBRARY.map(
    ({ id, name, patterns: p, type, equip, avoid, level }) => [
      id,
      name,
      p,
      type,
      equip,
      avoid,
      level,
    ],
  );
  return JSON.stringify({ library, reasons: E.REASONS, patterns, picks });
}

test("pick, la bibliothèque et REASONS sont identiques à main", () => {
  const text = snapshot();
  assert.equal(Object.keys(JSON.parse(text).picks).length, 135);
  assert.equal(createHash("sha256").update(text).digest("hex"), BASELINE);
});

test("pick : quelques choix lisibles, inchangés", () => {
  const pick = (pattern, equipment, experience, flags = {}) =>
    E.pick(pattern, { equipment, experience }, flags);
  assert.equal(
    pick("squat", "salle", "intermediaire").exercise.id,
    "back-squat",
  );
  assert.equal(pick("squat", "salle", "debutant").exercise.id, "goblet-squat");
  const knees = pick("squat", "salle", "intermediaire", { knees: true });
  assert.equal(knees.exercise.id, "leg-press");
  assert.deepEqual(
    { ...knees.replaced },
    {
      from: "Squat barre",
      to: "Presse à cuisses (amplitude contrôlée)",
      reason: "genoux",
    },
  );
  assert.equal(
    pick("hpush", "salle", "intermediaire", { senior: true }).exercise.id,
    "db-bench",
  );
  assert.equal(
    pick("vpush", "maison", "debutant", { shoulders: true }).exercise.id,
    "band-pull-apart",
  );
  assert.equal(
    pick("hinge", "maison", "avance", { lowerBack: true }).exercise.id,
    "glute-bridge",
  );
  assert.equal(pick("inconnu", "salle", "avance").exercise, null);
});

test("Force, HYROX et Hybride : leurs exercices de référence existent toujours", () => {
  for (const id of [
    "back-squat",
    "bench",
    "deadlift",
    "bulgarian",
    "cable-row",
    "lat-pulldown",
    "hip-thrust",
    "face-pull",
    "rope-pushdown",
    "db-lateral",
    "leg-curl",
    "pallof",
    "side-plank",
    "plank",
    "reverse-lunge",
    "chest-supported-row",
  ]) {
    assert.ok(E.find(id), id);
  }
});
