import assert from "node:assert/strict";
import { test } from "node:test";
import { loadScripts } from "./load-scripts.mjs";

// Répartition des kilomètres d'une semaine et montée d'une semaine à l'autre
// (js/weekly-km.js).
const { fit, plan } = loadScripts("training-log", "weekly-km").LuxaWeeklyKm;

const START = "2027-01-04";
const parts = () => ({
  easy: 360,
  fixed: 25,
  laps: 0,
  quality: [{ id: "vma", reps: 5, min: 2, km: 1 }],
  footings: [
    { id: "court", minutes: 30, min: 20, max: 60 },
    { id: "long", minutes: 60, min: 30, max: 120, long: true },
  ],
  tail: 20,
});
const build = (kinds, { growth = 1.13, km = 25, config = {}, ...rest } = {}) =>
  plan({
    active: { since: START, config: { weeklyKm: km, ...config } },
    start: START,
    weeks: kinds.map((kind) =>
      kind === "light"
        ? { kind: "build", light: true }
        : { kind, light: false },
    ),
    growth,
    build: () => {},
    ...rest,
  });
const run = (kinds, options) => {
  const weeks = build(kinds, options);
  return kinds.map((_, index) => weeks.week(index, parts()));
};

test("les kilomètres demandés sont atteints, à moins de 500 m près", () => {
  for (const target of [18, 22, 27, 33])
    assert.ok(Math.abs(fit(parts(), target).km - target) < 0.5, `${target} km`);
});

test("peu de kilomètres : moins de répétitions, jamais sous le minimum", () => {
  const week = fit(parts(), 5);
  assert.equal(week.reps.vma, 2);
  assert.equal(week.minutes.court, 20);
  assert.equal(week.minutes.long, 30);
});

test("beaucoup de kilomètres : les durées maximales arrêtent la hausse", () => {
  const week = fit(parts(), 200);
  assert.equal(week.minutes.court, 60);
  assert.equal(week.minutes.long, 120);
  assert.equal(week.tail, 20);
});

test("une semaine de charge ajoute le pourcentage, les autres restent plus légères", () => {
  const km = run([
    "build",
    "build",
    "deload",
    "build",
    "simulation",
    "pretaper",
    "taper",
  ]).map((week) => week.km);
  const near = (value, expected) =>
    assert.ok(Math.abs(value - expected) < 0.7, `${value} ≈ ${expected}`);
  near(km[0], 25);
  near(km[1], 25 * 1.13);
  near(km[2], km[1] * 0.6);
  near(km[3], 25 * 1.13 ** 2);
  near(km[4], km[3] * 0.75);
  near(km[5], km[3] * 0.6);
  assert.ok(km[6] < km[5]);
});

test("la sortie longue gagne 10 % au plus d'une semaine de charge à l'autre", () => {
  const long = run(Array(8).fill("build")).map((week) => week.minutes.long);
  assert.ok(long[0] <= 90);
  for (let week = 1; week < long.length; week += 1)
    assert.ok(long[week] <= long[week - 1] * 1.1, `semaine ${week + 1}`);
});

test("semaine allégée à la demande : la suivante reprend où il en était", () => {
  const [, light, after] = run(["build", "light", "build"]);
  const [, normal] = run(["build", "build"]);
  assert.ok(light.km < 25);
  assert.ok(Math.abs(after.km - normal.km) < 0.7);
});

test("sans kilomètres, ou avant leur départ, le contenu ne change pas", () => {
  assert.equal(build(["build"], { km: null }), null);
  assert.equal(build(["build"], { km: 0 }), null);
  const [before, first] = run(["build", "build"], {
    config: { kmFrom: "2027-01-12" },
  });
  assert.equal(before, null);
  assert.ok(Math.abs(first.km - 25) < 0.5);
});
