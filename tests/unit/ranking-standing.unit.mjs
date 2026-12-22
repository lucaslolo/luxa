// Moteur des classements : meilleure performance, global, catégories, versions
// et étapes officielles (docs/…/k2/calculation-engine.md, sections 6 à 9).
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  Engine,
  OFFICIAL,
  Reference,
  category,
  confirmation,
  distances,
  engineWith,
  floor2,
  lift,
  run,
  runningFacts,
  station,
  strengthFacts,
  version,
  withdrawal,
} from "./ranking-helpers.mjs";

const official = engineWith({ STATES: OFFICIAL });
const strength = (facts, engine = Engine) =>
  engine.standing(facts, { discipline: "strength" });
const running = (facts, engine = Engine) =>
  engine.standing(facts, { discipline: "running" });
// Rang affiché d'une épreuve ou du global.
const shown = (result) => result?.indicative ?? result?.definitive;
const total = (values = {}) => [
  lift("squat", 170, values),
  lift("bench", 135, values),
  lift("deadlift", 215, values),
];
const AT_70 = { age: 28, body_weight_kg: 70 };

// ---------- Global ----------

test("exemples SBD de K-2 : global", () => {
  for (const [who, loads, level, rank] of [
    [{ age: 28, body_weight_kg: 70 }, [170, 135, 215], 5.22, "champion"],
    [
      { age: 30, body_weight_kg: 66.5, category: "femme" },
      [40, 35, 60],
      1.46,
      "bronze",
    ],
    [{ age: 52, body_weight_kg: 84 }, [120, 95, 160], 3.55, "or"],
    [
      { age: 26, body_weight_kg: 60, category: "femme" },
      [152, 89, 170],
      5.93,
      "champion",
    ],
    [{ age: 25, body_weight_kg: 140 }, [200, 140, 230], 3.87, "or"],
  ]) {
    const facts = strengthFacts(
      Reference.EVENTS.strength.map((event, i) => lift(event, loads[i], who)),
      [category(who.category ?? "homme")],
    );
    const { global, extent, status } = strength(facts);
    assert.equal(extent, "complete");
    assert.equal(status, "indicative");
    assert.equal(global.definitive, null);
    assert.equal(floor2(global.indicative.level), level);
    assert.equal(global.indicative.rank, rank);
  }
});

test("exemples de course de K-0 : global sur les distances actives", () => {
  const both = running(
    runningFacts(
      ["fiveKm", "tenKm"],
      [run("fiveKm", 1262), run("tenKm", 3000)],
    ),
  );
  assert.equal(floor2(shown(both.global).level), 3.68);
  assert.equal(shown(both.global).rank, "or");
  assert.deepEqual([...both.required], ["fiveKm", "tenKm"]);
  const near = running(
    runningFacts(["fiveKm", "tenKm"], [run("fiveKm", 961), run("tenKm", 1981)]),
  );
  assert.equal(floor2(shown(near.global).level), 5.99);
  assert.equal(shown(near.global).rank, "champion");
  const four = { category: "femme", age: 45 };
  const woman = running(
    runningFacts(
      Reference.EVENTS.running,
      [
        run("fiveKm", 1770, four),
        run("tenKm", 3720, four),
        run("halfMarathon", 8520, four),
        run("marathon", 18600, four),
      ],
      [category("femme")],
    ),
  );
  assert.equal(floor2(shown(woman.global).level), 2.86);
  assert.equal(shown(woman.global).rank, "argent");
});

test("épreuve manquante : tendance, jamais un rang global", () => {
  const facts = strengthFacts([lift("bench", 250)], []);
  facts.choices.push(confirmation(facts.performances[0]));
  const result = strength(facts);
  assert.equal(result.status, "partial");
  assert.equal(result.extent, "partial");
  assert.equal(result.global, null);
  assert.deepEqual([...result.missing], ["squat", "deadlift"]);
  // Le rang de l'épreuve est obtenu, mais la tendance s'arrête à Champion.
  assert.equal(shown(result.events.bench).rank, "chad");
  assert.equal(result.tendency.rank, "champion");
  assert.ok(result.tendency.level < 6);
  assert.equal(result.events.squat.reason, "no-performance");
});

test("aucune performance : non évalué, aucun niveau inventé", () => {
  for (const discipline of ["running", "strength", "hyrox"]) {
    const result = Engine.standing(
      { performances: [], choices: [] },
      { discipline },
    );
    assert.equal(result.status, "none");
    assert.equal(result.global, null);
    assert.equal(result.tendency, null);
  }
  // Une discipline ne dit rien des autres.
  assert.equal(
    Engine.standing(strengthFacts(total(AT_70)), { discipline: "running" })
      .status,
    "none",
  );
});

test("sous Bronze : évalué, sans rang", () => {
  const result = strength(
    strengthFacts([lift("squat", 20), lift("bench", 20), lift("deadlift", 20)]),
  );
  assert.equal(result.extent, "complete");
  assert.equal(shown(result.global).rank, null);
  assert.ok(shown(result.global).level < 1);
});

test("Chad global seulement si tout est Chad", () => {
  const chad = (event) =>
    Engine.thresholds(
      event,
      { category: "homme", age: 25, bodyWeight: 80 },
      "strength-1",
    )[5].loadKg;
  const all = (loads) =>
    shown(
      strength(
        strengthFacts(
          Reference.EVENTS.strength.map((event, i) => lift(event, loads[i])),
        ),
      ).global,
    ).rank;
  const [squat, bench, deadlift] = Reference.EVENTS.strength.map(chad);
  assert.equal(all([squat, bench, deadlift]), "chad");
  assert.equal(all([squat, bench, deadlift - 0.5]), "champion");
});

test("moyenne juste à un entier et juste sous un entier", () => {
  // Référence fictive de 4 641 s, qui donne des pourcentages exacts.
  const engine = engineWith({
    VERSIONS: {
      "running-1": {
        ...Reference.VERSIONS["running-1"],
        events: {
          fiveKm: { homme: Array(82).fill(4641), femme: Array(82).fill(4641) },
          tenKm: { homme: Array(82).fill(4641), femme: Array(82).fill(4641) },
        },
      },
    },
  });
  const level = (a, b) =>
    shown(
      running(
        runningFacts(["fiveKm", "tenKm"], [run("fiveKm", a), run("tenKm", b)]),
        engine,
      ).global,
    );
  assert.equal(level(15470, 6630).level, 3); // 30 % et 70 %
  assert.equal(level(15470, 6630).rank, "or");
  assert.equal(level(15470, 6631).rank, "argent");
  // Niveaux 2,333… et 3,666… : la moyenne vaut 3 malgré les décimales.
  assert.equal(level(10710, 8190).level, 3);
  assert.equal(level(10710, 8190).rank, "or");
  assert.equal(level(10710, 8191).rank, "argent");
});

test("moyenne entière que les décimales font passer juste dessous", () => {
  // Référence fictive de 4 641 s, sur trois distances.
  const flat = { homme: Array(82).fill(4641), femme: Array(82).fill(4641) };
  const engine = engineWith({
    VERSIONS: {
      "running-1": {
        ...Reference.VERSIONS["running-1"],
        events: { fiveKm: flat, tenKm: flat, halfMarathon: flat },
      },
    },
  });
  const rank = (last) =>
    shown(
      running(
        runningFacts(
          ["fiveKm", "tenKm", "halfMarathon"],
          [
            run("fiveKm", 5950), // 78 % : niveau 5,80
            run("tenKm", 11375), // 40,8 % : niveau 2,08
            run("halfMarathon", last), // 31,2 % : niveau 1,12
          ],
        ),
        engine,
      ).global,
    ).rank;
  // 5,80 + 2,08 + 1,12 = 9, mais le calcul donne 2,9999999999999996 de moyenne.
  assert.equal(rank(14875), "or");
  assert.equal(rank(14876), "argent");
});

// Moyennes juste sous un entier, à moins d'un milliardième. Écarts calculés en
// fractions exactes, hors du moteur : une tolérance donnerait le rang supérieur.
test("moyenne très proche d'un entier : jamais arrondie vers le haut", () => {
  const sbd = (loads, values) =>
    shown(
      strength(
        strengthFacts(
          Reference.EVENTS.strength.map((event, i) =>
            lift(event, loads[i], values),
          ),
        ),
      ).global,
    );
  const first = sbd([107.5, 108.5, 172.5], { age: 30, body_weight_kg: 87.5 });
  assert.deepEqual([first.rank, first.level], ["argent", 2.999999]);
  const second = sbd([254.5, 194.5, 57], { age: 25, body_weight_kg: 107.5 });
  assert.deepEqual([second.rank, second.level], ["or", 3.999999]);
  const events = ["fiveKm", "tenKm", "halfMarathon"];
  const third = shown(
    running(
      runningFacts(
        events,
        [1249, 3065, 5170].map((time, i) => run(events[i], time)),
      ),
    ).global,
  );
  assert.deepEqual([third.rank, third.level], ["or", 3.999999]);
});

// ---------- Meilleure performance ----------

test("une performance plus faible ne fait jamais baisser un niveau", () => {
  const facts = strengthFacts(total(AT_70));
  const before = strength(facts);
  facts.performances.push(lift("squat", 60, AT_70), lift("bench", 20, AT_70));
  assert.deepEqual(strength(facts), before);
});

test("le niveau décide, pas le pourcentage : exemple 57 et 62 ans", () => {
  const values = { body_weight_kg: 80, recorded_at: "2026-06-01T00:00:00Z" };
  const at57 = lift("squat", 200, {
    ...values,
    age: 57,
    performed_on: "2020-01-01",
  });
  const at62 = lift("squat", 190, {
    ...values,
    age: 62,
    performed_on: "2025-01-01",
  });
  const { squat } = strength(strengthFacts([at57, at62])).events;
  assert.equal(shown(squat).performance, at57.id);
  assert.equal(shown(squat).rank, "chad");
  const later = Engine.assess(at62, "strength-1");
  assert.equal(floor2(later.level), 5.95);
  assert.ok(later.p > Engine.assess(at57, "strength-1").p);
});

test("la charge la plus lourde n'est pas toujours la meilleure", () => {
  const light = lift("squat", 140, { body_weight_kg: 75 });
  const heavy = lift("squat", 150, { body_weight_kg: 90 });
  const { squat } = strength(strengthFacts([heavy, light])).events;
  assert.equal(shown(squat).performance, light.id);
});

test("égalité : la performance la plus ancienne ; doublon compté une fois", () => {
  const values = { recorded_at: "2026-09-01T00:00:00Z" };
  const recent = run("fiveKm", 1500, { ...values, performed_on: "2026-05-01" });
  const old = run("fiveKm", 1500, { ...values, performed_on: "2026-04-01" });
  const facts = runningFacts(["fiveKm"], [recent, old]);
  assert.equal(shown(running(facts).events.fiveKm).performance, old.id);

  const copy = {
    ...run("fiveKm", 1500),
    ...values,
    performed_on: "2026-04-01",
  };
  const [step] = Engine.steps(
    runningFacts(["fiveKm"], [old, copy]),
  ).steps.slice(-1);
  const second = step.assessments.find((a) => a.performance_id === copy.id);
  assert.equal(second.counts, false);
  assert.deepEqual([...second.reasons], ["duplicate"]);
});

test("doublon : seulement si l'âge et le poids sont aussi les mêmes", () => {
  const base = lift("squat", 140);
  const last = (values) =>
    Engine.steps(strengthFacts([base, lift("squat", 140, values)])).steps.at(-1)
      .assessments[0];
  assert.deepEqual([...last({}).reasons], ["duplicate"]);
  assert.equal(last({ age: 26 }).counts, true);
  assert.equal(last({ body_weight_kg: 81 }).counts, true);
});

test("chaque performance évaluée garde toutes les données du calcul", () => {
  const facts = strengthFacts([lift("squat", 170, AT_70)]);
  const [step] = Engine.steps(facts).steps;
  const { p, level, ...kept } = step.assessments[0];
  // 170 ÷ 173,24 (courbe K-1 à 70 kg, facteur 1 à 28 ans).
  assert.equal(floor2(p), 98.13);
  assert.equal(floor2(level), 4.87);
  assert.deepEqual(kept, {
    performance_id: facts.performances[0].id,
    event: "squat",
    category: "homme",
    performed_on: "2026-01-01",
    age: 28,
    body_weight_kg: 70,
    load_kg: 170,
    seconds: null,
    context: null,
    division: null,
    version: "strength-1",
    state: "candidate",
    engine: Engine.ENGINE,
    rank: "elite",
    thresholdStatus: "confirmed",
    control: "normal",
    alerts: [],
    alertSettings: "alerts-1",
    limitSettings: "limits-1",
    counts: true,
    reasons: [],
  });
});

// ---------- Rejets, alertes et confirmations ----------

test("performance rejetée : gardée dans l'historique, jamais comptée", () => {
  const facts = strengthFacts([
    ...total(AT_70),
    lift("deadlift", 280, { ...AT_70, conditions: { gear: "straps" } }),
  ]);
  const { steps } = Engine.steps(facts);
  const last = steps.at(-1).assessments[0];
  assert.equal(last.control, "rejected");
  assert.deepEqual([...last.reasons], ["gear"]);
  assert.equal(last.level, null);
  assert.deepEqual(steps.at(-1).standing, steps.at(-2).standing);
});

test("performance inhabituelle : compte après la confirmation du membre", () => {
  const usual = lift("squat", 200);
  const huge = lift("squat", 330);
  const facts = strengthFacts([usual, huge]);
  const waiting = strength(facts);
  assert.equal(shown(waiting.events.squat).rank, "champion");
  const { steps } = Engine.steps(facts);
  assert.equal(steps.at(-1).assessments[0].control, "unusual");
  assert.equal(steps.at(-1).assessments[0].rank, "chad");
  assert.deepEqual(
    [...steps.at(-1).assessments[0].reasons],
    ["needs-confirmation"],
  );

  facts.choices.push(confirmation(huge));
  assert.equal(shown(strength(facts).events.squat).rank, "chad");
  const after = Engine.steps(facts).steps.at(-1);
  assert.equal(after.cause, "confirmation");
  assert.equal(after.assessments[0].control, "confirmed");
});

test("confirmer dans le même geste que la saisie : une seule étape", () => {
  const huge = lift("squat", 330);
  const facts = strengthFacts(
    [huge],
    [confirmation(huge, { noted_at: huge.noted_at })],
  );
  const { steps } = Engine.steps(facts);
  assert.equal(steps.length, 1);
  assert.equal(steps[0].cause, "performance");
  assert.equal(shown(steps[0].standing.events.squat).rank, "chad");
});

test("performance impossible ou à vérifier : la confirmer ne suffit pas", () => {
  const usual = lift("squat", 200);
  for (const [load, control, reason, why] of [
    [1000, "rejected", "impossible-result", "rejected"],
    [360, "to-verify", "needs-verification", "needs-verification"],
  ]) {
    const huge = lift("squat", load);
    const facts = strengthFacts(
      [usual, huge],
      [confirmation(huge)],
      "official",
    );
    const { squat } = strength(facts, official).events;
    assert.equal(squat.definitive.performance, usual.id);
    assert.equal(squat.indicative, null);
    assert.equal(squat.mark, 200);
    const step = official.steps(facts).steps.at(-1);
    assert.equal(step.assessments[0].control, control);
    assert.deepEqual([...step.assessments[0].reasons], [reason]);
    const alone = strengthFacts([huge], [confirmation(huge)]);
    assert.equal(strength(alone).events.squat.reason, why);
  }
});

test("changer les alertes ne retire pas une performance déjà comptée", () => {
  const facts = strengthFacts([lift("squat", 200)]);
  const { steps } = Engine.steps(facts);
  const strict = engineWith({
    ALERTS: {
      strict: {
        id: "strict",
        reference: { strength: { homme: { squat: 10 } } },
        progress: { percent: 20, days: 90 },
      },
    },
    CURRENT_ALERTS: "strict",
  });
  facts.performances.push(lift("squat", 90));
  const next = strict.steps(facts, steps).steps;
  assert.equal(next.length, 1);
  assert.equal(next[0].assessments[0].control, "unusual");
  assert.equal(shown(next[0].standing.events.squat).rank, "champion");
});

test("assouplir les alertes ne valide pas une performance en attente", () => {
  const facts = strengthFacts([lift("squat", 200), lift("squat", 330)]);
  const { steps } = Engine.steps(facts);
  const loose = engineWith({
    ALERTS: {
      loose: {
        id: "loose",
        reference: { strength: { homme: { squat: 900 } } },
        progress: { percent: 900, days: 90 },
      },
    },
    CURRENT_ALERTS: "loose",
  });
  facts.performances.push(lift("squat", 90));
  const next = loose.steps(facts, steps).steps;
  assert.equal(next.length, 1);
  // 330 kg attend toujours la confirmation du membre.
  assert.equal(shown(next[0].standing.events.squat).rank, "champion");
  assert.equal(next[0].standing.events.squat.mark, 200);
});

// ---------- Indicatif et définitif ----------

test("version candidate : aucun rang définitif, à tous les niveaux", () => {
  const result = strength(strengthFacts(total(AT_70), [], "official"));
  // Un appareil ne peut pas déclarer officielle une version candidate.
  assert.equal(result.status, "none");
  assert.deepEqual([...result.reasons], ["no-version"]);
  const candidate = strength(strengthFacts(total(AT_70)));
  assert.equal(candidate.state, "candidate");
  for (const event of Object.values(candidate.events))
    assert.equal(event.definitive, null);
});

test("version officielle : définitif seulement avec des seuils confirmés", () => {
  const facts = strengthFacts(total(AT_70), [], "official");
  const result = strength(facts, official);
  assert.equal(result.status, "definitive");
  assert.equal(result.global.indicative, null);
  assert.equal(result.global.definitive.rank, "champion");
  assert.equal(result.global.definitive.performances.length, 3);

  // Deadlift Or : seuil à confirmer, donc global indicatif.
  const gold = [
    lift("squat", 170, AT_70),
    lift("bench", 135, AT_70),
    lift("deadlift", 160, AT_70),
  ];
  const mixed = strength(strengthFacts(gold, [], "official"), official);
  assert.equal(mixed.events.squat.definitive.rank, "elite");
  assert.equal(mixed.events.deadlift.definitive, null);
  assert.equal(mixed.events.deadlift.indicative.rank, "or");
  assert.equal(mixed.status, "indicative");
  assert.equal(mixed.global.definitive, null);
});

test("global définitif : le seuil suivant doit aussi être confirmé", () => {
  // Règle fictive : Chad à confirmer au bench. Le niveau 5,x dépend de Champion
  // et de Chad : l'épreuve reste définitive, pas le global.
  const source = Reference.VERSIONS["strength-1"];
  const rule = { events: ["bench"], ranks: ["chad"], status: "to-confirm" };
  const engine = engineWith({
    STATES: OFFICIAL,
    VERSIONS: {
      "strength-1": { ...source, statuses: [...source.statuses, rule] },
    },
  });
  const facts = strengthFacts(total(AT_70), [], "official");
  assert.equal(strength(facts, official).status, "definitive");
  const result = strength(facts, engine);
  assert.equal(result.events.bench.definitive.rank, "champion");
  assert.equal(result.global.definitive, null);
  assert.equal(result.global.indicative.rank, "champion");
  assert.equal(result.status, "indicative");
});

test("chaque statut non confirmé donne un résultat indicatif", () => {
  for (const values of [
    { age: 18 },
    { age: 60 },
    { body_weight_kg: 140 },
    { body_weight_kg: 160 },
    { category: "femme", body_weight_kg: 110 },
    { category: "femme", body_weight_kg: 130 },
  ]) {
    const facts = strengthFacts(
      [lift("squat", 100, values)],
      [category(values.category ?? "homme")],
      "official",
    );
    const { squat } = strength(facts, official).events;
    assert.equal(squat.definitive, null, JSON.stringify(values));
    assert.ok(squat.indicative, JSON.stringify(values));
  }
});

test("un rang indicatif meilleur ne cache pas un rang définitif", () => {
  const values = { body_weight_kg: 80, recorded_at: "2026-06-01T00:00:00Z" };
  const facts = strengthFacts(
    [
      lift("squat", 195, { ...values, age: 59, performed_on: "2024-01-01" }),
      lift("squat", 200, { ...values, age: 60, performed_on: "2025-01-01" }),
    ],
    [],
    "official",
  );
  const { squat } = strength(facts, official).events;
  // 195 kg à 59 ans : 132,3 %, sous Chad (133,6 %). 200 kg à 60 ans : au-dessus
  // de Chad (135,4 %), mais avec un seuil provisoire.
  assert.equal(squat.definitive.rank, "champion");
  assert.equal(squat.definitive.performance, facts.performances[0].id);
  assert.equal(squat.indicative.rank, "chad");
  assert.equal(squat.indicative.performance, facts.performances[1].id);
});

test("référentiel indisponible : ni global ni tendance", () => {
  const facts = strengthFacts([
    ...total(AT_70).slice(0, 2),
    lift("deadlift", 200, { age: 76 }),
  ]);
  const result = strength(facts);
  assert.equal(result.status, "unavailable");
  assert.equal(result.global, null);
  assert.equal(result.tendency, null);
  assert.equal(result.events.deadlift.reason, "age-out-of-range");
  assert.equal(shown(result.events.squat).rank, "elite");
});

test("moins de 18 ans : performance gardée, aucun rang", () => {
  const result = running(
    runningFacts(["fiveKm"], [run("fiveKm", 1200, { age: 17 })]),
  );
  assert.equal(result.status, "unavailable");
  assert.equal(result.events.fiveKm.reason, "too-young");
  assert.equal(result.global, null);
});

// ---------- Distances ----------

test("distances : seules les actives comptent dans le global", () => {
  const performances = [run("fiveKm", 1262), run("marathon", 20000)];
  const facts = runningFacts(["fiveKm"], performances);
  const alone = running(facts);
  assert.equal(shown(alone.global).rank, "elite");
  // Une distance inactive garde son propre rang.
  assert.equal(alone.events.marathon.active, false);
  assert.equal(shown(alone.events.marathon).rank, "bronze");

  facts.choices.push(distances(["fiveKm", "marathon"]));
  const lower = Engine.steps(facts).steps.at(-1);
  assert.equal(lower.cause, "distances");
  assert.equal(shown(lower.standing.global).rank, "argent");

  facts.choices.push(distances(["fiveKm", "tenKm"]));
  assert.equal(running(facts).status, "partial");
});

test("aucune distance active : pas de global", () => {
  const result = running(runningFacts([], [run("fiveKm", 1262)]));
  assert.deepEqual([...result.reasons], ["no-distances"]);
  assert.equal(result.global, null);
  assert.equal(result.tendency, null);
  assert.equal(result.status, "none");
  assert.equal(shown(result.events.fiveKm).rank, "elite");
});

// ---------- Catégorie de référence ----------

test("sans catégorie choisie : rien n'est évalué ni enregistré", () => {
  const facts = {
    performances: [run("fiveKm", 1262)],
    choices: [distances(["fiveKm"]), version("running-1")],
  };
  const result = running(facts);
  assert.equal(result.status, "none");
  assert.deepEqual([...result.reasons], ["no-category"]);
  assert.deepEqual(Engine.steps(facts), {
    steps: [],
    pending: [{ discipline: "running", reason: "no-category" }],
  });
});

test("changement de catégorie : anciennes performances gardées, non comptées", () => {
  const facts = strengthFacts(total(AT_70));
  const before = strength(facts);
  facts.choices.push(category("femme"));
  const step = Engine.steps(facts).steps.at(-1);
  assert.equal(step.cause, "category");
  assert.equal(step.standing.status, "none");
  assert.equal(step.standing.events.squat.reason, "other-category");
  assert.equal(step.assessments.length, 3);
  for (const kept of step.assessments) {
    assert.equal(kept.category, "homme");
    assert.equal(kept.counts, false);
    assert.deepEqual([...kept.reasons], ["other-category"]);
    // L'ancien résultat reste lisible.
    assert.ok(kept.level > 0);
  }
  facts.choices.push(category("homme"));
  assert.deepEqual(strength(facts), before);
  // Rien n'est effacé : trois étapes de plus que le premier jour.
  assert.equal(Engine.steps(facts).steps.length, 5);
});

// ---------- Versions ----------

const strength1 = Reference.VERSIONS["strength-1"];
// Version 2 fictive, plus exigeante de 10 %.
const harder = engineWith({
  VERSIONS: {
    ...Reference.VERSIONS,
    "strength-2": {
      ...strength1,
      id: "strength-2",
      percents: strength1.percents.map((percent) => percent * 1.1),
    },
  },
  STATES: {
    ...OFFICIAL,
    "strength-1": {
      state: "superseded",
      officialFrom: "2025-01-01T00:00:00Z",
      supersededAt: "2025-06-01T00:00:00Z",
    },
    "strength-2": { state: "official", officialFrom: "2025-06-01T00:00:00Z" },
  },
});

test("nouvelle version : appliquée seulement après confirmation", () => {
  const facts = strengthFacts(total(AT_70), [], "official");
  const before = strength(facts, harder);
  assert.equal(before.version, "strength-1");
  // Une version officielle remplacée garde ses rangs définitifs.
  assert.equal(before.status, "definitive");

  const compared = harder.compareVersions(facts, "strength", "strength-2");
  assert.deepEqual(compared.before, before);
  assert.equal(compared.after.version, "strength-2");
  assert.ok(
    shown(compared.after.global).level < shown(compared.before.global).level,
  );
  assert.deepEqual(strength(facts, harder), before);

  const { steps } = harder.steps(facts);
  const frozen = JSON.stringify(steps);
  facts.choices.push(
    version("strength-2", "official", { discipline: "strength" }),
  );
  const [step, ...others] = harder.steps(facts, steps).steps;
  assert.equal(others.length, 0);
  assert.equal(step.cause, "version");
  assert.equal(step.reference_version, "strength-2");
  assert.equal(step.assessments.length, 3);
  assert.equal(step.position, steps.length + 1);
  assert.deepEqual(step.standing, compared.after);
  assert.equal(JSON.stringify(steps), frozen);
});

test("de candidate à officielle : définitif après confirmation du membre", () => {
  const facts = strengthFacts(total(AT_70), [], "candidate");
  assert.equal(strength(facts, official).status, "indicative");
  facts.choices.push(version("strength-1", "official"));
  assert.equal(strength(facts, official).status, "definitive");
});

test("version remplacée : gardée par ses membres, jamais choisie ensuite", () => {
  const on = (state, recorded_at) =>
    strength(
      {
        performances: total(AT_70),
        choices: [
          category("homme"),
          version("strength-1", state, { recorded_at }),
        ],
      },
      harder,
    );
  assert.equal(on("official", "2025-05-31T23:59:59Z").status, "definitive");
  for (const state of ["official", "candidate"])
    for (const at of [
      "2025-06-01T00:00:00Z",
      "2026-01-01T00:00:00Z",
      undefined,
    ])
      assert.deepEqual([...on(state, at).reasons], ["no-version"]);
  const facts = strengthFacts(total(AT_70), [], "official");
  assert.throws(
    () => harder.compareVersions(facts, "strength", "strength-1"),
    /version remplacée/,
  );
});

test("déclarée officielle trop tôt : sans effet, même après la publication", () => {
  // Choix candidat, puis une déclaration « official » avant la publication.
  const facts = strengthFacts(
    total(AT_70),
    [
      version("strength-1", "official", {
        recorded_at: "2026-01-15T00:00:00Z",
      }),
    ],
    "candidate",
  );
  const { steps } = Engine.steps(facts);
  const published = engineWith({
    STATES: {
      ...Reference.STATES,
      "strength-1": { state: "official", officialFrom: "2026-02-01T00:00:00Z" },
    },
  });
  assert.equal(strength(facts, published).status, "indicative");
  assert.deepEqual(published.steps(facts, steps), { steps: [], pending: [] });
  // Une vraie confirmation, après la publication, suffit.
  facts.choices.push(
    version("strength-1", "official", { recorded_at: "2026-02-01T00:00:00Z" }),
  );
  assert.equal(strength(facts, published).status, "definitive");
});

test("version inconnue puis choix valide : la discipline est débloquée", () => {
  const facts = strengthFacts(total(AT_70));
  const expected = strength(facts);
  const { steps } = Engine.steps(facts);
  const unknown = version("strength-9", "official", { discipline: "strength" });
  facts.choices.push(unknown);
  assert.equal(strength(facts).status, "unavailable");
  assert.deepEqual(Engine.steps(facts, steps).steps, []);

  const valid = version("strength-1");
  facts.choices.push(valid);
  assert.deepEqual(strength(facts), expected);
  const next = Engine.steps(facts, steps);
  assert.deepEqual(next.pending, []);
  assert.equal(next.steps.length, 1);
  assert.equal(next.steps[0].cause, "version");
  // Le choix sans effet est couvert : il ne sera jamais appliqué plus tard.
  assert.deepEqual([...next.steps[0].covers], [unknown.id, valid.id]);
  const all = [...steps, ...next.steps];
  assert.deepEqual(Engine.steps(facts, all), { steps: [], pending: [] });
  const newer = engineWith({
    VERSIONS: {
      ...Reference.VERSIONS,
      "strength-9": { ...Reference.VERSIONS["strength-1"], id: "strength-9" },
    },
    STATES: { ...OFFICIAL, "strength-9": OFFICIAL["strength-1"] },
  });
  assert.equal(strength(facts, newer).version, "strength-1");
  assert.deepEqual(newer.steps(facts, all).steps, []);
});

test("version inconnue dans le geste d'une performance : ignorée seule", () => {
  const facts = strengthFacts(total(AT_70));
  const extra = lift("squat", 172.5, AT_70);
  const { noted_at, recorded_at } = extra;
  facts.performances.push(extra);
  facts.choices.push(
    version("strength-9", "candidate", {
      discipline: "strength",
      noted_at,
      recorded_at,
    }),
    version("strength-1"),
  );
  const step = Engine.steps(facts).steps.at(-2);
  assert.equal(step.cause, "performance");
  assert.equal(step.covers.length, 2);
  assert.equal(step.reference_version, "strength-1");
  assert.equal(shown(step.standing.events.squat).performance, extra.id);
});

test("version inconnue : rien n'est calculé, les faits attendent", () => {
  const facts = strengthFacts(total(AT_70), [
    version("strength-9", "official", { discipline: "strength" }),
  ]);
  assert.deepEqual(Engine.steps(facts), {
    steps: [],
    pending: [{ discipline: "strength", reason: "unknown-version" }],
  });
  assert.equal(strength(facts).status, "unavailable");
  // Une version de course n'est pas une version de force.
  facts.choices[2].value.version = "running-1";
  assert.equal(strength(facts).status, "indicative");
});

// ---------- Étapes officielles ----------

test("étapes : une par geste, au format de ranking_results", () => {
  const facts = strengthFacts(total(AT_70));
  const { steps, pending } = Engine.steps(facts);
  assert.deepEqual(pending, []);
  assert.deepEqual(
    steps.map((step) => [step.position, step.cause]),
    [
      [1, "performance"],
      [2, "performance"],
      [3, "performance"],
    ],
  );
  // La première étape couvre aussi la catégorie et la version choisies avant.
  assert.equal(steps[0].covers.length, 3);
  assert.deepEqual(Object.keys(steps[0]).sort(), [
    "assessments",
    "cause",
    "covers",
    "discipline",
    "engine_version",
    "position",
    "reference_state",
    "reference_version",
    "standing",
  ]);
  assert.deepEqual(steps.at(-1).standing, strength(facts));
  // Appel répété : plus rien à écrire.
  assert.deepEqual(Engine.steps(facts, steps), { steps: [], pending: [] });
});

test("étapes : ajoutées à la suite, même résultat qu'un calcul complet", () => {
  const facts = strengthFacts(total(AT_70));
  const partial = { ...facts, performances: facts.performances.slice(0, 1) };
  const first = Engine.steps(partial).steps;
  // Aller-retour par le JSON de la base, clés dans un autre ordre.
  const stored = JSON.parse(JSON.stringify(first)).map((step) =>
    Object.fromEntries(Object.entries(step).reverse()),
  );
  const next = Engine.steps(facts, stored).steps;
  assert.deepEqual([...first, ...next], Engine.steps(facts).steps);
});

test("correction : une étape, l'ancienne performance retirée", () => {
  const wrong = lift("squat", 250);
  const right = lift("squat", 150);
  const facts = strengthFacts(
    [wrong, right],
    [
      withdrawal(
        wrong,
        { reason: "correction", replacedBy: right.id },
        { noted_at: right.noted_at },
      ),
    ],
  );
  const { steps } = Engine.steps(facts);
  assert.deepEqual(
    steps.map((step) => step.cause),
    ["performance", "correction"],
  );
  assert.equal(shown(steps[1].standing.events.squat).performance, right.id);
});

test("retrait : la performance reste dans l'historique et ne compte plus", () => {
  const facts = strengthFacts(total(AT_70));
  facts.choices.push(withdrawal(facts.performances[0]));
  const step = Engine.steps(facts).steps.at(-1);
  assert.equal(step.cause, "withdrawal");
  assert.equal(step.standing.status, "partial");
  assert.equal(step.standing.events.squat.reason, "no-performance");
  // Un retrait qui désigne une ligne inconnue est sans effet.
  const lost = strengthFacts(total(AT_70), [withdrawal({ id: "absent" })]);
  assert.equal(Engine.steps(lost).steps.length, 3);
});

test("plusieurs causes dans un même geste : étape « batch »", () => {
  const facts = strengthFacts(total(AT_70));
  const noted_at = "2026-03-01T00:00:00Z";
  const recorded_at = noted_at;
  facts.choices.push(
    category("femme", { noted_at, recorded_at }),
    withdrawal(facts.performances[0], undefined, { noted_at, recorded_at }),
  );
  assert.equal(Engine.steps(facts).steps.at(-1).cause, "batch");
});

test("l'ordre des lignes reçues ne change rien", () => {
  const facts = strengthFacts(
    [...total(AT_70), lift("squat", 175, AT_70), lift("bench", 60, AT_70)],
    [distances(["fiveKm"])],
  );
  facts.choices.push(withdrawal(facts.performances[3]));
  const expected = Engine.steps(facts);
  const reversed = {
    performances: [...facts.performances].reverse(),
    choices: [...facts.choices].reverse(),
  };
  assert.deepEqual(Engine.steps(reversed), expected);
  // Ligne reçue deux fois.
  reversed.performances.push(facts.performances[0]);
  assert.deepEqual(Engine.steps(reversed), expected);
});

test("fait arrivé en retard : ajouté à la suite", () => {
  const facts = strengthFacts(total(AT_70));
  const { steps } = Engine.steps(facts);
  facts.performances.push(
    lift("squat", 180, {
      ...AT_70,
      performed_on: "2025-06-01",
      noted_at: "2025-06-01T10:00:00Z",
      recorded_at: "2026-12-01T10:00:00.123456+00:00",
    }),
  );
  const next = Engine.steps(facts, steps).steps;
  assert.equal(next.length, 1);
  assert.equal(next[0].position, 4);
  assert.equal(shown(next[0].standing.events.squat).rank, "champion");
});

test("horodatages : microsecondes et fuseaux du serveur respectés", () => {
  // Créée d'abord : seule la microseconde la place après l'autre.
  const second = category("homme", {
    recorded_at: "2026-02-01T11:00:00.000002+01:00",
  });
  const first = category("femme", {
    recorded_at: "2026-02-01T10:00:00.000001+00:00",
  });
  const facts = {
    performances: [lift("squat", 170, AT_70)],
    choices: [version("strength-1"), second, first],
  };
  assert.equal(strength(facts).category, "homme");
});

test("un objectif ne crée aucune étape", () => {
  const facts = strengthFacts(total(AT_70));
  const { steps } = Engine.steps(facts);
  facts.choices.push({
    ...category("homme"),
    kind: "target",
    discipline: "strength",
    value: { event: "squat", rank: "elite" },
  });
  assert.deepEqual(Engine.steps(facts, steps).steps, []);
});

test("nouveau moteur : étape « recalculation » seulement si un résultat change", () => {
  const facts = strengthFacts(total(AT_70));
  const { steps } = Engine.steps(facts);
  const older = (list) =>
    list.map((step) => ({ ...step, engine_version: Engine.ENGINE - 1 }));
  assert.deepEqual(Engine.steps(facts, older(steps)).steps, []);

  const wrong = structuredClone(older(steps));
  wrong.at(-1).standing.global.indicative.level = 1;
  const [fixed, ...others] = Engine.steps(facts, wrong).steps;
  assert.equal(others.length, 0);
  assert.equal(fixed.cause, "recalculation");
  assert.deepEqual([...fixed.covers], []);
  assert.deepEqual(fixed.standing, strength(facts));
  assert.deepEqual(Engine.steps(facts, [...wrong, fixed]).steps, []);
});

test("étapes d'un moteur plus récent : rien n'est écrit ni recalculé", () => {
  const facts = strengthFacts(total(AT_70));
  const { steps } = Engine.steps(facts);
  const newer = structuredClone(steps);
  newer.at(-1).engine_version = Engine.ENGINE + 1;
  newer.at(-1).standing.global.indicative.level = 1;
  facts.performances.push(lift("squat", 180, AT_70));
  assert.deepEqual(Engine.steps(facts, newer), {
    steps: [],
    pending: [{ discipline: "strength", reason: "newer-engine" }],
  });
  const result = Engine.standing(facts, {
    discipline: "strength",
    steps: newer,
  });
  assert.equal(result.status, "unavailable");
  assert.deepEqual([...result.reasons], ["newer-engine"]);
  // Étape calculée avec un référentiel que ce moteur n'a pas.
  const other = structuredClone(steps);
  other.at(-1).reference_version = "strength-9";
  assert.deepEqual(Engine.steps(facts, other).pending, [
    { discipline: "strength", reason: "unknown-version" },
  ]);
});

test("meilleur niveau atteint : conservé après un changement, sauf retrait", () => {
  const facts = strengthFacts(total(AT_70), [], "official");
  const { steps } = official.steps(facts);
  const best = official.highest(facts, steps, "strength");
  assert.equal(best.rank, "champion");
  assert.equal(best.version, "strength-1");
  assert.equal(best.position, 3);

  facts.choices.push(category("femme"));
  const all = [...steps, ...official.steps(facts, steps).steps];
  assert.deepEqual(official.highest(facts, all, "strength"), best);

  facts.choices.push(withdrawal(facts.performances[0]));
  assert.equal(official.highest(facts, all, "strength"), null);
  // Une version candidate n'a pas de meilleur niveau définitif.
  const candidate = strengthFacts(total(AT_70));
  assert.equal(
    Engine.highest(candidate, Engine.steps(candidate).steps, "strength"),
    null,
  );
});

// ---------- HYROX ----------

test("HYROX : performances gardées par contexte et division, sans aucun rang", () => {
  const facts = {
    performances: [
      ...Reference.EVENTS.hyrox.map((event) =>
        station(event, 200, {
          context: "competition",
          conditions: { loadKg: 20 },
        }),
      ),
      station("skiErg", 261),
      station("skiErg", 250, { division: "pro" }),
    ],
    choices: [category("homme", { recorded_at: "2025-01-01T00:00:00Z" })],
  };
  const result = Engine.standing(facts, { discipline: "hyrox" });
  assert.equal(result.status, "unavailable");
  assert.equal(result.global, null);
  assert.equal(result.tendency, null);
  assert.deepEqual(
    result.series.map((s) => [s.context, s.division, s.events.length]),
    [
      ["competition", "open", 8],
      ["isolated", "open", 1],
      ["isolated", "pro", 1],
    ],
  );
  const { steps, pending } = Engine.steps(facts);
  assert.deepEqual(pending, []);
  assert.equal(steps.length, 10);
  assert.equal(steps[0].reference_version, null);
  assert.equal(steps[0].reference_state, null);
  const ranks = JSON.stringify(steps).match(/"(rank|level)":(?!null)/g);
  assert.equal(ranks, null);
});

// ---------- Prochain objectif ----------

test("prochain objectif : âge et poids actuels", () => {
  const result = strength(
    strengthFacts([lift("squat", 170, AT_70), lift("bench", 135, AT_70)]),
  );
  const next = Engine.next(result, { age: 28, bodyWeight: 70 });
  assert.deepEqual(
    next.map(({ event, rank, loadKg, status, alreadyDone }) => [
      event,
      rank,
      loadKg,
      status,
      alreadyDone,
    ]),
    [
      ["squat", "champion", 173.5, "confirmed", false],
      ["bench", "chad", 148, "confirmed", false],
      ["deadlift", "bronze", 72.5, "to-confirm", false],
    ],
  );
  // Plus léger aujourd'hui : la charge déjà soulevée suffirait.
  assert.equal(
    Engine.next(result, { age: 28, bodyWeight: 65 })[0].alreadyDone,
    true,
  );
  // Sans profil : valeurs du jour de la meilleure performance.
  const [squat, , deadlift] = Engine.next(result);
  assert.equal(squat.loadKg, 173.5);
  assert.equal(squat.from, "performance");
  assert.equal(deadlift, undefined);
});

test("prochain objectif : rien après Chad, rien sans référentiel", () => {
  const result = running(runningFacts(["fiveKm"], [run("fiveKm", 960)]));
  assert.deepEqual(Engine.next(result, { age: 30 }), []);
  assert.deepEqual(
    Engine.next(running(runningFacts(["fiveKm"], [run("fiveKm", 1262)])), {
      age: 17,
    }),
    [],
  );
  const hyrox = Engine.standing(
    { performances: [station("skiErg", 261)], choices: [category("homme")] },
    { discipline: "hyrox" },
  );
  assert.deepEqual(Engine.next(hyrox, { age: 30 }), []);
});

// ---------- Pureté ----------

test("les données reçues ne sont jamais modifiées, deux appels sont égaux", () => {
  const freeze = (value) => {
    if (value && typeof value === "object") {
      Object.values(value).forEach(freeze);
      Object.freeze(value);
    }
    return value;
  };
  const facts = freeze(strengthFacts(total(AT_70)));
  const { steps } = Engine.steps(facts);
  freeze(steps);
  assert.deepEqual(Engine.steps(facts).steps, steps);
  Engine.steps(facts, steps);
  Engine.compareVersions(facts, "strength", "strength-1");
  Engine.next(strength(facts), freeze({ age: 28, bodyWeight: 70 }));
  Engine.check(
    facts.performances[0],
    freeze({ version: "strength-1", previous: [], alerts: null }),
  );
});

test("version choisie tard : les contrôles ne recommencent pas à chaque geste", () => {
  // Le serveur n'a que 2 s de calcul. Chaque performance est comparée une fois
  // aux précédentes : quatre fois plus de lignes, environ quatre fois plus de
  // lectures par ligne. Tout recontrôler à chaque geste en ferait neuf fois
  // plus. Compter les lectures ne dépend pas de la vitesse de la machine.
  const readsFor = (count) => {
    let reads = 0;
    const performances = Array.from({ length: count }, (_, i) => {
      const row = lift("squat", 60 + i / 2);
      const { recorded_at: value } = row;
      return Object.defineProperty(row, "recorded_at", {
        get() {
          reads++;
          return value;
        },
      });
    });
    const { steps } = Engine.steps({
      performances,
      choices: [category("homme"), version("strength-1")],
    });
    assert.equal(steps.length, 1);
    return reads / count;
  };
  assert.ok(readsFor(40) < 5 * readsFor(10));
});

test("données illisibles : ignorées, sans exception", () => {
  for (const facts of [
    null,
    {},
    { performances: null, choices: "x" },
    { performances: [null, 3, {}], choices: [null, {}, { kind: "version" }] },
  ])
    for (const discipline of ["running", "strength", "hyrox"])
      assert.equal(Engine.standing(facts, { discipline }).status, "none");
  const facts = strengthFacts(total(AT_70), [
    { ...category("homme"), value: null },
    { ...category("homme"), value: { category: "autre" } },
    { ...distances([]), value: { events: "x" } },
  ]);
  assert.equal(strength(facts).status, "indicative");
});
