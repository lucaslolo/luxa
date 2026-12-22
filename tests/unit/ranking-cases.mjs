// Jeu de cas commun à Node, aux navigateurs et au serveur : le même moteur doit
// donner partout exactement les mêmes résultats.
//
// La fonction ne dépend de rien d'autre que LuxaRankingEngine : elle est aussi
// envoyée telle quelle au navigateur (tests/ranking-engine.spec.js).
export function rankingCases() {
  const Engine = globalThis.LuxaRankingEngine;
  // Générateur pseudo-aléatoire fixe, en entiers.
  let seed = 20261221;
  const random = (count) => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return Math.floor((seed / 4294967296) * count);
  };
  const pick = (values) => values[random(values.length)];
  const RUNS = ["fiveKm", "tenKm", "halfMarathon", "marathon"];
  const LIFTS = ["squat", "bench", "deadlift"];
  const at = (second) =>
    new Date(Date.UTC(2026, 0, 1, 0, 0, second)).toISOString();
  const performance = (id, isRun, category) => ({
    id: `p${id}`,
    discipline: isRun ? "running" : "strength",
    event: pick(isRun ? RUNS : LIFTS),
    category,
    performed_on: `2025-0${1 + random(9)}-1${random(10)}`,
    age: 16 + random(isRun ? 84 : 61),
    body_weight_kg: isRun ? null : (400 + random(1400)) / 10,
    load_kg: isRun ? null : (20 + random(700)) / 2,
    seconds: isRun ? 700 + random(24000) : null,
    conditions: isRun
      ? {
          rules: 1,
          surface: "road",
          fullDistance: true,
          elapsedTime: true,
          downhill: random(20) === 0,
        }
      : {
          rules: 1,
          reps: 1 + random(5),
          bar: "straight",
          gear: random(20) === 0 ? "straps" : "raw",
          fullRange: true,
          assisted: false,
        },
    noted_at: at(id),
    recorded_at: at(id),
  });

  const results = [];
  // 5 000 performances isolées, avec leurs seuils et leur contrôle.
  for (let i = 0; i < 5000; i++) {
    const isRun = i % 2 === 0;
    const row = performance(i, isRun, pick(["homme", "femme"]));
    const version = isRun ? "running-1" : "strength-1";
    results.push([
      Engine.assess(row, version),
      Engine.check(row, { version }),
      Engine.thresholds(
        row.event,
        {
          category: row.category,
          age: row.age,
          bodyWeight: row.body_weight_kg,
        },
        version,
      ),
    ]);
  }
  // 60 membres avec leur historique complet.
  for (let member = 0; member < 60; member++) {
    const isRun = member % 2 === 0;
    const category = pick(["homme", "femme"]);
    const choice = (id, kind, value, discipline = null) => ({
      id: `c${id}`,
      kind,
      discipline,
      performance_id: null,
      value,
      noted_at: at(id),
      recorded_at: at(id),
    });
    const discipline = isRun ? "running" : "strength";
    const performances = Array.from({ length: 12 }, (_, i) =>
      performance(10 + 2 * i, isRun, category),
    );
    const choices = [
      choice(1, "category", { category }),
      choice(2, "distances", { events: RUNS.slice(0, 1 + random(4)) }),
      choice(
        3,
        "version",
        {
          version: isRun ? "running-1" : "strength-1",
          state: "candidate",
        },
        discipline,
      ),
      ...performances.slice(0, 4).map((row, i) => ({
        ...choice(
          31 + 2 * i,
          i ? "confirmation" : "withdrawal",
          i ? {} : { reason: "error" },
        ),
        performance_id: row.id,
      })),
    ];
    const facts = { performances, choices };
    const standing = Engine.standing(facts, { discipline });
    results.push([
      Engine.steps(facts),
      standing,
      Engine.next(standing, { age: 30, bodyWeight: 75 }),
    ]);
  }
  return JSON.stringify(results);
}

// Relevée dans Node. Elle change si une règle ou un arrondi change : augmenter
// alors ENGINE (js/ranking-engine.js) et l'expliquer, jamais la remplacer pour
// faire passer un test.
export const CASES_SHA =
  "947826b4020747e52e72f4c2c64ad2e9485b361a1b678e07fad4e99436a29096";
