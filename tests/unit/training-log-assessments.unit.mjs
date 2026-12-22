// Évaluation physique enregistrée dans le journal (notes musculaires) : addAssessment et
// assessments. Conception : docs/superpowers/specs/2026-12-17-physique-v2/conception.md, § 3.2.
import { test } from "node:test";
import assert from "node:assert/strict";
import { loadScripts } from "./load-scripts.mjs";

const KEY = "luxa-fit-training-log-v1";
const copy = (value) => JSON.parse(JSON.stringify(value));
const setup = (data) => {
  const window = loadScripts("training-log");
  if (data) window.localStorage.setItem(KEY, JSON.stringify(data));
  const stored = () => JSON.parse(window.localStorage.getItem(KEY));
  return { Log: window.LuxaTrainingLog, stored };
};
const full = {
  chest: 10,
  back: 4,
  shoulders: 2,
  quads: 3,
  hamstrings: 1,
  glutes: 5,
};

test("enregistre une évaluation et la relit", () => {
  const { Log, stored } = setup();
  const saved = copy(
    Log.addAssessment({ on: "2026-12-01", overall: 4.5, muscles: full }),
  );
  assert.equal(saved.on, "2026-12-01");
  assert.equal(saved.overall, 4.5);
  assert.deepEqual(saved.muscles, full);
  assert.match(saved.id, /^assessment\|/);
  assert.deepEqual(copy(Log.assessments()), [saved]);
  assert.deepEqual(stored().assessments, [saved]);
});

test("refuse une évaluation sans aucun groupe, une note invalide ou une date future", () => {
  const { Log, stored } = setup();
  assert.equal(
    Log.addAssessment({ on: "2026-12-01", overall: 0, muscles: {} }),
    null,
  );
  assert.equal(
    Log.addAssessment({ on: "2026-12-01", overall: 0, muscles: { chest: 11 } }),
    null,
  );
  assert.equal(
    Log.addAssessment({ on: "2026-12-01", overall: 4.3, muscles: full }),
    null,
  );
  assert.equal(
    Log.addAssessment({ on: "2999-01-01", overall: 4.5, muscles: full }),
    null,
  );
  assert.equal(Log.addAssessment(), null);
  assert.equal(stored(), null);
});

test("garde toutes les évaluations, rangées par date puis par enregistrement", () => {
  const older = {
    id: "a-old",
    on: "2026-10-01",
    overall: 2,
    muscles: { chest: 2 },
    at: "2026-10-01T08:00:00.000Z",
  };
  const later = {
    id: "a-later",
    on: "2026-11-01",
    overall: 3,
    muscles: { chest: 3 },
    at: "2026-11-01T08:00:00.000Z",
  };
  const { Log, stored } = setup({
    format: 3,
    sessions: [],
    assessments: [later, older],
  });
  const added = copy(
    Log.addAssessment({ on: "2026-10-15", overall: 4, muscles: { back: 3 } }),
  );
  assert.deepEqual(copy(Log.assessments().map((entry) => entry.id)), [
    "a-old",
    added.id,
    "a-later",
  ]);
  assert.equal(stored().assessments.length, 3);
});

test("ne laisse pas modifier le journal par l'objet renvoyé", () => {
  const { Log } = setup();
  Log.addAssessment({ on: "2026-12-01", overall: 4.5, muscles: full });
  const [first] = Log.assessments();
  first.muscles.chest = 6;
  assert.equal(Log.assessments()[0].muscles.chest, 10);
});
