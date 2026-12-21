// Musculation V2, lot P-1 : moteur d'analyse (période, note et rang général,
// suggestions de priorités). Conception :
// docs/superpowers/specs/2026-12-17-physique-v2/conception.md, § 3.2, 4, 5.1.1, 6.4, 6.5, 15.2.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { loadScripts } from "./load-scripts.mjs";

const window = loadScripts("exercise-library", "physique-engine");
const P = window.LuxaPhysiqueEngine;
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
const session = (date, items, extra = {}) => ({
  id: `s-${date}-${extra.suffix ?? ""}`,
  program: "physique",
  plan: "bloc",
  week: 0,
  day: 0,
  title: "Jour 1",
  date,
  items,
  ...extra,
});
const ALL = (level) =>
  Object.fromEntries(P.GROUPS.map((group) => [group, level]));
const MAJORS = (level) =>
  Object.fromEntries(P.MAJOR_GROUPS.map((group) => [group, level]));
const assessment = (id, on, muscles, at = `${on}T10:00:00.000Z`) => ({
  id,
  on,
  at,
  overall: 0,
  muscles,
});

// --- Groupes -----------------------------------------------------------------

test("11 groupes de l'évaluation, 6 grands groupes, clés de R-A", () => {
  assert.deepEqual(plain(P.GROUPS), [
    "chest",
    "back",
    "shoulders",
    "biceps",
    "triceps",
    "forearms",
    "abs",
    "quads",
    "hamstrings",
    "glutes",
    "calves",
  ]);
  assert.deepEqual(plain(P.MAJOR_GROUPS), [
    "chest",
    "back",
    "shoulders",
    "quads",
    "hamstrings",
    "glutes",
  ]);
  assert.equal(P.GROUP_LABELS.shoulders, "Épaules");
  assert.equal(P.GROUP_LABELS.forearms, "Avant-bras");
  assert.equal(P.groupOf("sideDelts"), "shoulders");
  assert.equal(P.groupOf("chest"), "chest");
  // Les 12 muscles de l'ancien moteur ne changent pas.
  assert.equal(P.MUSCLES.length, 12);
});

// --- Analyse d'une période -------------------------------------------------

test("analyzePeriod : période obligatoire, choisie par l'appelant", () => {
  assert.throws(() => P.analyzePeriod([]), { name: "RangeError" });
  assert.throws(() => P.analyzePeriod([], { from: "2026-12-01" }), {
    name: "RangeError",
  });
  assert.throws(
    () => P.analyzePeriod([], { from: "2026-12-08", to: "2026-12-01" }),
    { name: "RangeError" },
  );
  const empty = P.analyzePeriod([], { from: "2026-12-01", to: "2026-12-08" });
  assert.equal(empty.sessions, 0);
  assert.deepEqual(plain(empty.groups.chest), {
    direct: 0,
    indirect: 0,
    total: 0,
    frequency: 0,
    perSession: 0,
  });
});

test("analyzePeriod : une série compte au plus 1 pour les épaules, portions détaillées", () => {
  const journal = [
    session("2026-12-01", [
      strength("ohp", 3),
      strength("db-lateral", 2),
      strength("face-pull", 2),
      strength("bench", 4),
    ]),
  ];
  const result = P.analyzePeriod(journal, {
    from: "2026-12-01",
    to: "2026-12-08",
  });
  // Portions, inchangées : ohp = antérieur 3 direct, latéral 1,5 indirect ;
  // latéral 2 ; postérieur 2 ; développé couché : antérieur 2 indirect.
  assert.deepEqual(plain(result.portions), {
    front: { direct: 3, indirect: 2, total: 5 },
    side: { direct: 2, indirect: 1.5, total: 3.5 },
    rear: { direct: 2, indirect: 0, total: 2 },
  });
  // Groupe : ohp 3 (et non 4,5), latéral 2, postérieur 2, développé couché 2 indirect.
  assert.deepEqual(plain(result.groups.shoulders), {
    direct: 7,
    indirect: 2,
    total: 9,
    frequency: 1,
    perSession: 7,
  });
});

test("analyzePeriod : les quatre développés épaules comptent 1 série d'épaules par série", () => {
  for (const key of ["ohp", "db-ohp", "pike-pushup", "band-ohp"]) {
    const result = P.analyzePeriod(
      [session("2026-12-01", [strength(key, 3)])],
      { from: "2026-12-01", to: "2026-12-08" },
    );
    assert.deepEqual(
      plain(result.groups.shoulders),
      { direct: 3, indirect: 0, total: 3, frequency: 1, perSession: 3 },
      key,
    );
    // Suivi des portions : antérieure en principal, latérale en secondaire.
    assert.deepEqual(
      plain(result.portions),
      {
        front: { direct: 3, indirect: 0, total: 3 },
        side: { direct: 0, indirect: 1.5, total: 1.5 },
        rear: { direct: 0, indirect: 0, total: 0 },
      },
      key,
    );
    assert.deepEqual(plain(P.groupContribution(key)), {
      shoulders: 1,
      triceps: 0.5,
    });
    // Le volume par portion (plannedVolume) reste détaillé.
    const planned = P.plannedVolume([{ items: [{ id: key, sets: 3 }] }]);
    assert.equal(planned.muscles.frontDelts.direct, 3, key);
    assert.equal(planned.muscles.sideDelts.indirect, 1.5, key);
  }
});

test("groupContribution : jamais plus de 1 par groupe, 0,5 pour plusieurs portions en secondaire", () => {
  // Bibliothèque fictive, chargée à part : aucun exercice réel n'a deux
  // portions en secondaire seulement.
  const fake = vm.createContext({
    window: {
      LuxaExercises: {
        LIBRARY: [
          { id: "two-secondary", name: "Deux secondaires" },
          { id: "two-primary", name: "Deux principales" },
        ],
        find: (id) => ["two-secondary", "two-primary"].includes(id),
        MUSCLES_BY_EXERCISE: {
          "two-secondary": {
            primary: ["back"],
            secondary: ["sideDelts", "rearDelts"],
          },
          "two-primary": {
            primary: ["frontDelts", "sideDelts"],
            secondary: ["rearDelts"],
          },
        },
      },
    },
  });
  vm.runInContext(
    readFileSync(
      new URL("../../js/physique-engine.js", import.meta.url),
      "utf8",
    ),
    fake,
  );
  const engine = fake.window.LuxaPhysiqueEngine;
  assert.deepEqual(plain(engine.groupContribution("two-secondary")), {
    back: 1,
    shoulders: 0.5,
  });
  assert.deepEqual(plain(engine.groupContribution("two-primary")), {
    shoulders: 1,
  });
  const strengthOf = (key) => ({
    key,
    kind: "strength",
    done: true,
    target: { sets: 4, reps: 8 },
    actual: {},
  });
  const result = engine.analyzePeriod(
    [
      {
        id: "a",
        date: "2026-12-01",
        items: [strengthOf("two-secondary"), strengthOf("two-primary")],
      },
    ],
    { from: "2026-12-01", to: "2026-12-08" },
  );
  assert.deepEqual(plain(result.groups.shoulders), {
    direct: 4,
    indirect: 2,
    total: 6,
    frequency: 1,
    perSession: 4,
  });
  assert.deepEqual(plain(result.portions), {
    front: { direct: 4, indirect: 0, total: 4 },
    side: { direct: 4, indirect: 2, total: 6 },
    rear: { direct: 0, indirect: 4, total: 4 },
  });
  assert.equal(engine.groupContribution("inconnu"), null);
});
test("analyzePeriod : fréquence = séances avec au moins une série principale, une fois par séance", () => {
  const journal = [
    // Deux exercices de pectoraux dans la même séance : une seule séance.
    session("2026-12-01", [strength("bench", 3), strength("db-bench", 3)]),
    // Développé militaire : triceps seulement secondaire, pas compté.
    session("2026-12-03", [strength("ohp", 3)]),
    // Rowing seul : dos principal ; biceps secondaire, pas compté.
    session("2026-12-05", [strength("barbell-row", 4)]),
  ];
  const { groups } = P.analyzePeriod(journal, {
    from: "2026-12-01",
    to: "2026-12-08",
  });
  assert.equal(groups.chest.frequency, 1);
  assert.equal(groups.chest.direct, 6);
  assert.equal(groups.chest.perSession, 6);
  assert.equal(groups.triceps.frequency, 0);
  // Triceps secondaires : 6 × 0,5 (développés couchés) + 3 × 0,5 (militaire).
  assert.equal(groups.triceps.indirect, 4.5);
  assert.equal(groups.biceps.frequency, 0);
  assert.equal(groups.back.frequency, 1);
  // Une portion d'épaule en principal suffit.
  assert.equal(groups.shoulders.frequency, 1);
});

test("analyzePeriod : séries « Non fait » sans effet sur la fréquence", () => {
  const journal = [
    session("2026-12-01", [strength("bench", 3, { done: false, actual: {} })]),
  ];
  const { groups, sessions } = P.analyzePeriod(journal, {
    from: "2026-12-01",
    to: "2026-12-08",
  });
  assert.equal(sessions, 1);
  assert.equal(groups.chest.frequency, 0);
  assert.equal(groups.chest.total, 0);
});

test("analyzePeriod : bornes exactes, from inclus, to exclu", () => {
  const journal = [
    session("2026-11-30", [strength("bench", 1)]),
    session("2026-12-01", [strength("bench", 2)]),
    session("2026-12-07", [strength("bench", 4)]),
    session("2026-12-08", [strength("bench", 8)]),
  ];
  const { groups, sessions } = P.analyzePeriod(journal, {
    from: "2026-12-01",
    to: "2026-12-08",
  });
  assert.equal(sessions, 2);
  assert.equal(groups.chest.direct, 6);
  assert.equal(groups.chest.frequency, 2);
  assert.equal(groups.chest.perSession, 3);
});

test("actual.series : seules les séries avec au moins une répétition comptent", () => {
  const item = strength("back-squat", 4, {
    lift: "squat",
    actual: {
      series: [
        { reps: 5, load: 100 },
        { reps: 5, load: 100 },
        { reps: 0, load: 100 },
        { reps: 3, load: 100, rir: 0 },
      ],
    },
  });
  assert.equal(P.setsDone(item), 3);
  const { groups } = P.analyzePeriod([session("2026-12-02", [item])], {
    from: "2026-12-01",
    to: "2026-12-08",
  });
  assert.equal(groups.quads.direct, 3);
  assert.equal(groups.glutes.indirect, 1.5);
  // Séries mal formées : signalées, jamais comptées.
  const broken = strength("back-squat", 4, {
    actual: { series: [{ reps: -1 }] },
  });
  assert.equal(P.setsDone(broken), null);
  // Toutes à 0 répétition : rien n'est compté.
  assert.equal(
    P.setsDone(strength("bench", 3, { actual: { series: [{ reps: 0 }] } })),
    0,
  );
});

test("avant-bras : aucun volume hors exercices dédiés (aucun aujourd'hui)", () => {
  const journal = [
    session("2026-12-01", [
      strength("deadlift", 5),
      strength("barbell-row", 5),
      strength("bench", 5),
    ]),
  ];
  const { groups } = P.analyzePeriod(journal, {
    from: "2026-12-01",
    to: "2026-12-08",
  });
  assert.deepEqual(plain(groups.forearms), {
    direct: 0,
    indirect: 0,
    total: 0,
    frequency: 0,
    perSession: 0,
  });
});

test("analyzePeriod et loggedVolume donnent le même volume par muscle", () => {
  const journal = [
    session("2026-12-01", [strength("bench", 3), strength("barbell-row", 4)]),
    session("2026-12-03", [strength("back-squat", 5), strength("leg-curl", 3)]),
  ];
  const period = { from: "2026-12-01", to: "2026-12-08" };
  const volume = P.loggedVolume(journal, period);
  const analysis = P.analyzePeriod(journal, period);
  [
    "chest",
    "back",
    "biceps",
    "triceps",
    "quads",
    "hamstrings",
    "glutes",
  ].forEach((group) => {
    assert.equal(analysis.groups[group].total, volume.muscles[group].total);
  });
});

// --- Note et rang général -------------------------------------------------

test("note : (moyenne − 1) × 2 au demi-point, égalité vers le bas", () => {
  // 8 groupes, somme 25 : moyenne 3,125, note 4,25 → 4,0 (égalité vers le bas).
  assert.equal(
    P.scoreAssessment({ muscles: { ...MAJORS(3), biceps: 3, triceps: 4 } })
      .overall,
    4,
  );
  // 8 groupes, somme 27 : moyenne 3,375, note 4,75 → 4,5 (égalité vers le bas).
  assert.equal(
    P.scoreAssessment({ muscles: { ...MAJORS(3), biceps: 4, triceps: 5 } })
      .overall,
    4.5,
  );
  // 9 groupes, somme 30 : note 4,67 → 4,5 (le plus proche).
  assert.equal(
    P.scoreAssessment({
      muscles: { ...MAJORS(3), biceps: 4, triceps: 4, abs: 4 },
    }).overall,
    4.5,
  );
  // 10 groupes, somme 33 : note 4,6 → 4,5 ; 10 groupes, somme 34 : note 4,8 → 5.
  assert.equal(
    P.scoreAssessment({
      muscles: { ...MAJORS(3), biceps: 4, triceps: 4, abs: 4, calves: 3 },
    }).overall,
    4.5,
  );
  assert.equal(
    P.scoreAssessment({
      muscles: { ...MAJORS(3), biceps: 4, triceps: 4, abs: 4, calves: 4 },
    }).overall,
    5,
  );
  // Bornes, sans -0.
  assert.ok(Object.is(P.scoreAssessment({ muscles: ALL(1) }).overall, 0));
  assert.equal(P.scoreAssessment({ muscles: ALL(6) }).overall, 10);
});

test("note : calcul exact pour toutes les combinaisons, valeur gardée par le journal R-A", () => {
  const cases = [];
  for (let count = 1; count <= 11; count += 1) {
    for (let sum = count; sum <= 6 * count; sum += 1) {
      const muscles = {};
      let rest = sum;
      P.GROUPS.slice(0, count).forEach((group, index) => {
        const level = Math.min(6, rest - (count - index - 1));
        muscles[group] = level;
        rest -= level;
      });
      const { overall } = P.scoreAssessment({ muscles });
      // Référence indépendante, en fractions : demi-points = 4 × (somme − nombre) / nombre.
      const whole = Math.floor((4 * (sum - count)) / count);
      const remainder = 4 * (sum - count) - whole * count; // reste exact, entier
      const expected = (2 * remainder > count ? whole + 1 : whole) / 2;
      assert.equal(overall, expected, `${count} groupes, somme ${sum}`);
      cases.push(assessment(`c${count}-${sum}`, "2026-12-01", muscles));
      cases.at(-1).overall = overall;
    }
  }
  // Le journal R-A relit ces évaluations sans en rejeter aucune.
  const fresh = loadScripts("training-log");
  fresh.localStorage.setItem(
    fresh.LuxaTrainingLog.STORAGE_KEY,
    JSON.stringify({
      format: fresh.LuxaTrainingLog.FORMAT,
      sessions: [],
      assessments: cases,
    }),
  );
  fresh.LuxaTrainingLog.addVital({
    kind: "fcmax",
    value: 190,
    unit: "bpm",
    on: "2026-12-01",
    source: "test",
  });
  const kept = JSON.parse(
    fresh.localStorage.getItem(fresh.LuxaTrainingLog.STORAGE_KEY),
  ).assessments;
  assert.equal(kept.length, cases.length);
  kept.forEach((entry, index) =>
    assert.equal(entry.overall, cases[index].overall),
  );
});

test("rang : moyenne arrondie à l'entier inférieur, Chad seulement à 6", () => {
  const nearChad = { ...ALL(6), calves: 5 };
  const score = P.scoreAssessment({ muscles: nearChad });
  assert.equal(score.level, 5);
  assert.equal(score.rank, "champion");
  assert.equal(P.scoreAssessment({ muscles: ALL(6) }).rank, "chad");
  assert.equal(
    P.scoreAssessment({ muscles: { ...MAJORS(4), biceps: 3 } }).rank,
    "or",
  ); // 3,857
  assert.equal(P.scoreAssessment({ muscles: MAJORS(1) }).rank, "bronze");
  assert.deepEqual(plain(P.RANK_KEYS), [
    "bronze",
    "argent",
    "or",
    "elite",
    "champion",
    "chad",
  ]);
});

test("évaluation complète seulement avec les 6 grands groupes", () => {
  // 5 grands groupes + 5 compléments : incomplète, note sans rang.
  const muscles = {
    ...MAJORS(4),
    biceps: 4,
    triceps: 4,
    abs: 4,
    calves: 4,
    forearms: 4,
  };
  delete muscles.glutes;
  const score = P.scoreAssessment({ muscles });
  assert.equal(score.valid, true);
  assert.equal(score.complete, false);
  assert.equal(score.groups, 10);
  assert.equal(score.overall, 6);
  assert.equal(score.level, null);
  assert.equal(score.rank, null);
  assert.deepEqual(plain(score.missing), ["glutes"]);
  // Les 6 grands groupes seuls : complète.
  assert.equal(P.scoreAssessment({ muscles: MAJORS(2) }).complete, true);
});

test("évaluation sans aucun groupe : invalide, ni note ni rang", () => {
  for (const muscles of [
    {},
    undefined,
    { chest: 0 },
    { chest: 7 },
    { chest: 2.5 },
    { inconnu: 3 },
  ]) {
    const score = P.scoreAssessment({ muscles });
    assert.equal(score.valid, false);
    assert.equal(score.overall, null);
    assert.equal(score.rank, null);
  }
  assert.equal(P.scoreAssessment(null).valid, false);
});

test("rang général : la dernière évaluation complète, même si une incomplète est plus récente", () => {
  const assessments = [
    assessment("a", "2026-10-01", MAJORS(2)),
    assessment("b", "2026-11-01", MAJORS(4)),
    assessment("c", "2026-12-01", { chest: 6 }), // incomplète, plus récente
  ];
  const rank = P.generalRank({ assessments });
  assert.equal(rank.provisional, false);
  assert.equal(rank.rank, "elite");
  assert.deepEqual(plain(rank.from), { id: "b", on: "2026-11-01" });
  assert.equal(P.latestComplete(assessments).id, "b");
});

test("rang général : ordre date, puis enregistrement, puis identifiant", () => {
  const sameDay = [
    assessment("z", "2026-12-01", MAJORS(5), "2026-12-01T08:00:00.000Z"),
    assessment("a", "2026-12-01", MAJORS(3), "2026-12-01T09:00:00.000Z"),
  ];
  assert.equal(P.generalRank(sameDay).rank, "or");
  const sameMoment = [
    assessment("b", "2026-12-01", MAJORS(2), "2026-12-01T09:00:00.000Z"),
    assessment("a", "2026-12-01", MAJORS(4), "2026-12-01T09:00:00.000Z"),
  ];
  assert.equal(P.latestComplete(sameMoment).id, "b");
  // L'ordre de la liste reçue ne change rien.
  assert.equal(P.latestComplete(sameMoment.slice().reverse()).id, "b");
});

test("rang général : Bronze provisoire sans évaluation complète", () => {
  for (const source of [
    undefined,
    [],
    { assessments: [] },
    [assessment("x", "2026-12-01", { chest: 3 })],
  ]) {
    const rank = P.generalRank(source);
    assert.equal(rank.rank, "bronze");
    assert.equal(rank.level, 1);
    assert.equal(rank.provisional, true);
    assert.equal(rank.from, null);
  }
});

// --- Suggestions de priorités ----------------------------------------------

const suggest = (muscles, profilePriority) =>
  plain(
    P.suggestPriorities({
      assessments: [assessment("e", "2026-12-01", muscles)],
      profilePriority,
    }),
  );

test("suggestions : deux groupes exactement au niveau le plus bas", () => {
  const result = suggest({ ...MAJORS(4), quads: 2, hamstrings: 2 });
  assert.deepEqual(result.suggestions, [
    { group: "quads", source: "evaluation", on: "2026-12-01" },
    { group: "hamstrings", source: "evaluation", on: "2026-12-01" },
  ]);
  assert.equal(result.ties, null);
  assert.deepEqual(result.from, { id: "e", on: "2026-12-01" });
});

test("suggestions : plus de deux au plus bas, présentés à égalité sans départage", () => {
  const result = suggest(
    { ...MAJORS(4), chest: 2, back: 2, glutes: 2 },
    "bras",
  );
  assert.deepEqual(result.suggestions, []);
  assert.deepEqual(result.ties, {
    place: 1,
    groups: ["chest", "back", "glutes"],
  });
});

test("suggestions : un seul au plus bas, puis égalité au niveau suivant", () => {
  const result = suggest({
    ...MAJORS(5),
    calves: 1,
    biceps: 2,
    triceps: 2,
    abs: 2,
  });
  assert.deepEqual(result.suggestions, [
    { group: "calves", source: "evaluation", on: "2026-12-01" },
  ]);
  assert.deepEqual(result.ties, {
    place: 2,
    groups: ["biceps", "triceps", "abs"],
  });
  // Un seul au niveau suivant : proposé en seconde priorité.
  const single = suggest({ ...MAJORS(5), calves: 1, biceps: 2 });
  assert.deepEqual(
    single.suggestions.map((entry) => entry.group),
    ["calves", "biceps"],
  );
});

test("suggestions : tous au même niveau, aucune suggestion de l'évaluation", () => {
  const result = suggest(ALL(3));
  assert.deepEqual(result.suggestions, []);
  assert.equal(result.reason, "tous-egaux");
});

test("suggestions : groupe non évalué jamais suggéré, avant-bras exclus", () => {
  // Biceps absents : ni faibles ni forts. Avant-bras évalués au plus bas : exclus.
  const result = suggest({ ...MAJORS(4), chest: 3, forearms: 1 });
  assert.deepEqual(result.suggestions, [
    { group: "chest", source: "evaluation", on: "2026-12-01" },
  ]);
  assert.deepEqual(result.ties, {
    place: 2,
    groups: ["back", "shoulders", "quads", "hamstrings", "glutes"],
  });
  // Les avant-bras comptent quand même dans la note.
  assert.equal(
    P.scoreAssessment({ muscles: { ...MAJORS(4), forearms: 1 } }).groups,
    7,
  );
});

test("suggestions : seulement depuis la dernière évaluation complète", () => {
  const result = plain(
    P.suggestPriorities({
      assessments: [
        assessment("vieille", "2026-10-01", {
          ...MAJORS(4),
          chest: 1,
          back: 1,
        }),
        assessment("recente", "2026-11-01", {
          ...MAJORS(4),
          quads: 2,
          glutes: 2,
        }),
        assessment("incomplete", "2026-12-01", { calves: 1 }),
      ],
    }),
  );
  assert.deepEqual(
    result.suggestions.map((entry) => entry.group),
    ["quads", "glutes"],
  );
  assert.equal(result.from.id, "recente");
  // Aucune évaluation complète : rien de l'évaluation, seulement le profil.
  const none = plain(
    P.suggestPriorities({
      assessments: [assessment("incomplete", "2026-12-01", { calves: 1 })],
      profilePriority: "epaules",
    }),
  );
  assert.equal(none.reason, "aucune-evaluation-complete");
  assert.deepEqual(none.suggestions, [
    { group: "shoulders", source: "profil" },
  ]);
});

test("suggestions : évaluation d'abord, puis la priorité du profil s'il reste une place", () => {
  // Places laissées au choix du membre (égalité pour la seconde) : le profil
  // ne les comble pas, pour ne rien départager à sa place.
  const tied = suggest({ ...MAJORS(5), calves: 1 }, "pectoraux");
  assert.deepEqual(tied.suggestions, [
    { group: "calves", source: "evaluation", on: "2026-12-01" },
  ]);
  assert.equal(tied.ties.place, 2);
  // Priorité double sans place : rien du profil.
  const full = suggest({ ...MAJORS(4), quads: 2, hamstrings: 2 }, "bras");
  assert.deepEqual(
    full.suggestions.map((entry) => entry.source),
    ["evaluation", "evaluation"],
  );
  // Tous égaux : le profil remplit les deux places, dans son ordre.
  const equal = suggest(ALL(3), "fessiers-ischios");
  assert.deepEqual(equal.suggestions, [
    { group: "glutes", source: "profil" },
    { group: "hamstrings", source: "profil" },
  ]);
  // Priorité inconnue ou « aucun » : ignorée.
  assert.deepEqual(suggest(ALL(3), "aucun").suggestions, []);
  assert.deepEqual(suggest(ALL(3), "constructor").suggestions, []);
});

test("indicateurs indépendants : ni records ni ancienneté lus", () => {
  const assessments = [assessment("e", "2026-12-01", MAJORS(3))];
  const base = plain(P.generalRank(assessments));
  // Des champs de records ou d'ancienneté à côté ne changent rien.
  const noisy = plain(
    P.generalRank({
      assessments,
      records: [{ key: "bench", value: 300 }],
      experience: "expert",
    }),
  );
  assert.deepEqual(noisy, base);
  const suggestionBase = plain(P.suggestPriorities({ assessments }));
  const suggestionNoisy = plain(
    P.suggestPriorities({
      assessments,
      records: [{ key: "bench", value: 20 }],
      experience: "debutant",
    }),
  );
  assert.deepEqual(suggestionNoisy, suggestionBase);
  // Le code du moteur ne mentionne ni l'ancienneté ni les records de performance.
  assert.ok(
    !/experience|luxaFitPerformance|getMemberRanks/.test(
      window.LuxaPhysiqueEngine.generalRank.toString(),
    ),
  );
});

test("aucune fonction ne modifie les objets reçus", () => {
  // Le moteur est un script classique (sans mode strict) : une écriture sur un
  // objet gelé y échouerait sans erreur. On compare donc avant et après.
  const assessments = [
    assessment("a", "2026-11-01", { ...MAJORS(4), quads: 2 }),
    assessment("b", "2026-12-01", { chest: 6 }),
  ];
  const journal = [
    session("2026-12-01", [
      strength("bench", 3),
      strength("back-squat", 4, {
        actual: { series: [{ reps: 5 }, { reps: 0 }] },
      }),
    ]),
  ];
  const snapshot = JSON.stringify({ assessments, journal });
  P.analyzePeriod(journal, { from: "2026-12-01", to: "2026-12-08" });
  P.scoreAssessment(assessments[0]);
  P.latestComplete(assessments);
  P.generalRank(assessments);
  P.suggestPriorities({ assessments, profilePriority: "bras" });
  assert.equal(JSON.stringify({ assessments, journal }), snapshot);
  // L'ordre de la liste reçue est gardé (le tri se fait sur une copie).
  assert.deepEqual(
    assessments.map((entry) => entry.id),
    ["a", "b"],
  );
});
