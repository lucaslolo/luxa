// Musculation V2, lot P-2 : générateur de semaine (js/musculation-v2.js).
// Règles : conception.md (§ 2 à 8) et valeurs validées V1 à V15 (chiffrage-p2.md).
import { test } from "node:test";
import assert from "node:assert/strict";
import { loadScripts } from "./load-scripts.mjs";

const window = loadScripts(
  "exercise-library",
  "physique-engine",
  "sbd-tables",
  "musculation-v2",
);
const M = window.LuxaMusculationV2;
const E = window.LuxaPhysiqueEngine;
const T = window.LuxaSbdTables;
const X = window.LuxaExercises;

const MAJORS = ["chest", "back", "shoulders", "quads", "hamstrings", "glutes"];
const RANKS = ["bronze", "argent", "or", "elite", "champion", "chad"];
const MAXES = { squat: 140, bench: 100, deadlift: 180 };
const base = {
  approach: "hypertrophie",
  generalRank: "or",
  priorities: [],
  sessions: 4,
  minutes: 75,
  equipment: "salle",
  flags: {},
  weekInBlock: 1,
};
const week = (options) => M.buildWeek({ ...base, ...options });
const plain = (value) => JSON.parse(JSON.stringify(value));

// Groupes travaillés en principal dans une séance (règle de fréquence, § 6.5).
const primaryGroups = (session) => {
  const groups = new Set();
  session.items.forEach((item) =>
    X.MUSCLES_BY_EXERCISE[item.id]?.primary.forEach((muscle) =>
      groups.add(E.groupOf(muscle)),
    ),
  );
  return groups;
};
const directPerSession = (session, group) =>
  session.items.reduce(
    (sum, item) =>
      sum +
      (X.MUSCLES_BY_EXERCISE[item.id]?.primary.some(
        (muscle) => E.groupOf(muscle) === group,
      )
        ? item.sets
        : 0),
    0,
  );
const gap = (a, b) => Math.min(Math.abs(a - b) % 7, 7 - (Math.abs(a - b) % 7));

test("aucun grand groupe absent de la semaine, à tous les rangs et nombres de séances", () => {
  for (const generalRank of RANKS) {
    for (const sessions of [2, 3, 4, 5, 6]) {
      for (const approach of ["hypertrophie", "powerbuilding"]) {
        const result = week({
          approach,
          generalRank,
          sessions,
          maxes: MAXES,
          forceRank: "or",
        });
        const trained = new Set(
          result.sessions.flatMap((session) => [...primaryGroups(session)]),
        );
        MAJORS.forEach((group) =>
          assert.ok(
            trained.has(group),
            `${approach} ${generalRank} ${sessions} séances : ${group} absent`,
          ),
        );
      }
    }
  }
});

test("grands groupes par séance selon le rang (V7), jamais plus de 3", () => {
  for (const generalRank of RANKS) {
    for (const sessions of [3, 4, 5, 6]) {
      const result = week({ generalRank, sessions });
      const max = M.MAJORS_PER_SESSION[generalRank][0];
      const forced = result.notes.some((note) => note.kind === "three-majors");
      result.sessions.forEach((session) => {
        const majors = session.groups.filter((group) =>
          MAJORS.includes(group),
        ).length;
        assert.ok(
          majors <= (forced ? 3 : max),
          `${generalRank} ${sessions} : ${majors} grands groupes`,
        );
      });
    }
  }
});

test("10 séries directes au plus par groupe et par séance (V8), plafond hebdomadaire jamais dépassé (V5)", () => {
  for (const generalRank of RANKS) {
    for (const sessions of [2, 3, 4, 6]) {
      for (const priorities of [[], ["chest", "back"], ["shoulders"]]) {
        const result = week({
          generalRank,
          sessions,
          priorities,
          minutes: 120,
        });
        result.sessions.forEach((session) =>
          MAJORS.forEach((group) =>
            assert.ok(directPerSession(session, group) <= 10),
          ),
        );
        Object.entries(result.volume).forEach(([group, total]) =>
          assert.ok(
            total <= M.VOLUME[generalRank].cap,
            `${generalRank} ${group} ${total}`,
          ),
        );
      }
    }
  }
});

test("priorité : en tête de séance en Hypertrophie, deux séances dès 3 séances (V4)", () => {
  const result = week({
    generalRank: "bronze",
    sessions: 3,
    priorities: ["back"],
    minutes: 90,
  });
  const hosts = result.sessions.filter((session) =>
    primaryGroups(session).has("back"),
  );
  assert.ok(hosts.length >= 2);
  hosts.forEach((session) => assert.equal(session.items[0].group, "back"));
  assert.ok(result.volume.back >= M.VOLUME.bronze.priority);
});

test("Powerbuilding : un mouvement SBD lourd par séance, en tête, puis la priorité", () => {
  const result = week({
    approach: "powerbuilding",
    generalRank: "argent",
    forceRank: "or",
    sessions: 3,
    priorities: ["shoulders"],
    maxes: MAXES,
    minutes: 90,
  });
  const lifts = result.sessions.map((session) =>
    session.items.filter((item) => item.role === "sbd"),
  );
  lifts.forEach((list) => assert.equal(list.length, 1));
  assert.deepEqual(plain(lifts.map((list) => list[0].lift).sort()), [
    "bench",
    "deadlift",
    "squat",
  ]);
  result.sessions.forEach((session) =>
    assert.equal(session.items[0].role, "sbd"),
  );
  const withPriority = result.sessions.find((session) =>
    session.items.some((item) => item.group === "shoulders"),
  );
  assert.equal(withPriority.items[1].group, "shoulders");
  // V1 : rôle « lourd » des tables Force, 3 à 5 séries de 3 à 6 répétitions.
  lifts.flat().forEach((item) => {
    assert.ok(item.sets >= 3 && item.sets <= 5);
    assert.ok(Number(item.reps) >= 3 && Number(item.reps) <= 6);
  });
});

test("Powerbuilding à 2 séances : squat et soulevé de terre alternent d'une semaine à l'autre", () => {
  const lifts = (weekIndex) =>
    week({
      approach: "powerbuilding",
      sessions: 2,
      weekIndex,
      maxes: MAXES,
      forceRank: "or",
    }).sessions.map(
      (session) => session.items.find((item) => item.role === "sbd").lift,
    );
  // (tableaux d'un autre contexte : comparés après copie)
  assert.deepEqual(plain(lifts(0)), ["squat", "bench"]);
  assert.deepEqual(plain(lifts(1)), ["deadlift", "bench"]);
});

test("récupération : 48 h entre deux séances d'un même grand groupe, 72 h entre squat et soulevé de terre lourds (V10)", () => {
  for (const sessions of [3, 4]) {
    const result = week({
      approach: "powerbuilding",
      sessions,
      maxes: MAXES,
      forceRank: "or",
      days: sessions === 3 ? [0, 2, 4] : [0, 1, 3, 5],
    });
    MAJORS.forEach((group) => {
      const days = result.sessions
        .filter((session) => session.groups.includes(group))
        .map((session) => session.day);
      days.forEach((a, i) =>
        days
          .slice(i + 1)
          .forEach((b) => assert.ok(gap(a, b) >= 2, `${group} ${a}/${b}`)),
      );
    });
    const heavy = result.sessions
      .filter((session) =>
        session.items.some(
          (item) => item.role === "sbd" && item.lift !== "bench",
        ),
      )
      .map((session) => session.day);
    heavy.forEach((a, i) =>
      heavy
        .slice(i + 1)
        .forEach((b) => assert.ok(gap(a, b) >= 3, `lourd ${a}/${b}`)),
    );
  }
});

test("approche Force : tables du programme Force reprises à l'identique (T3, V15)", () => {
  const result = week({
    approach: "force",
    forceRank: "or",
    sessions: 4,
    maxes: MAXES,
    weekInBlock: 0,
  });
  assert.equal(result.level, "expert");
  const split = T.SPLITS[4];
  result.sessions.forEach((session, index) => {
    const sbd = session.items.filter((item) => item.role === "sbd");
    assert.deepEqual(
      plain(sbd.map((item) => item.lift)),
      plain(split[index].exercises.map((exercise) => exercise.lift)),
    );
    sbd.forEach((item, n) => {
      const row = T.levels.expert.roles[split[index].exercises[n].role][0];
      assert.equal(item.percentage, row.percentage);
      assert.equal(item.rpe, row.rpe);
      assert.equal(
        item.sets,
        row.sets +
          T.RANK_VOLUME.or[item.sbdRole === "heavy" ? "heavy" : "volume"],
      );
    });
  });
});

test("V15 : tables expert à partir d'Or, avec un record sur les trois mouvements", () => {
  assert.equal(M.forceLevel("or", MAXES), "expert");
  assert.equal(M.forceLevel("chad", MAXES), "expert");
  assert.equal(M.forceLevel("argent", MAXES), "beginner");
  assert.equal(M.forceLevel("or", { squat: 140, bench: 100 }), "beginner");
  assert.equal(M.forceLevel(null, MAXES), "beginner");
});

test("V12 : un seul ajustement de prudence, le plus grand ; plafond 3 ; profil prudent 3 au minimum", () => {
  assert.equal(M.rir([1, 2], { rank: "or", weekInBlock: 1 }), "1–2");
  assert.equal(M.rir([1, 2], { rank: "bronze", weekInBlock: 1 }), "2–3");
  assert.equal(
    M.rir([1, 2], { rank: "bronze", weekInBlock: 0 }),
    "2–3",
    "Bronze en semaine 1 : +1, pas +2",
  );
  assert.equal(
    M.rir([0, 1], { rank: "or", deload: true, weekInBlock: 3 }),
    "2–3",
  );
  assert.equal(
    M.rir([2, 3], { rank: "bronze", deload: true, weekInBlock: 3 }),
    "3",
  );
  assert.equal(
    M.rir([0, 1], { rank: "or", weekInBlock: 1, conservative: true }),
    "3",
  );
});

test("échec jamais prescrit : aucun RIR 0 seul", () => {
  for (const approach of ["hypertrophie", "powerbuilding", "force"]) {
    week({ approach, forceRank: "or", maxes: MAXES }).sessions.forEach(
      (session) =>
        session.items.forEach((item) => assert.notEqual(item.rir, "0")),
    );
  }
});

test("profil prudent (V2) : SBD en 8 à 12 répétitions, RIR 3, jamais de % du 1RM, même en Force", () => {
  for (const approach of ["powerbuilding", "force"]) {
    const result = week({
      approach,
      forceRank: "or",
      maxes: MAXES,
      flags: { conservative: true },
    });
    const sbd = result.sessions.flatMap((session) =>
      session.items.filter((item) => item.role === "sbd"),
    );
    assert.ok(sbd.length);
    sbd.forEach((item) => {
      assert.equal(item.reps, "8–12");
      assert.equal(item.rir, "3");
      assert.equal(item.percentage, undefined);
      assert.equal(item.kg, undefined);
    });
  }
});

test("sans 1RM enregistré : SBD en charge libre, sans pourcentage", () => {
  const result = week({
    approach: "powerbuilding",
    forceRank: null,
    maxes: {},
  });
  result.sessions
    .flatMap((session) => session.items.filter((item) => item.role === "sbd"))
    .forEach((item) => {
      assert.equal(item.load, "charge libre");
      assert.equal(item.kg, undefined);
    });
});

test("technique non maîtrisée : variante technique, RIR 3", () => {
  const result = week({
    approach: "powerbuilding",
    forceRank: "or",
    maxes: MAXES,
    technique: ["squat"],
    sessions: 3,
    days: [0, 2, 4],
  });
  const squat = result.sessions
    .flatMap((session) => session.items)
    .find((item) => item.lift === "squat");
  assert.equal(squat.sbdRole, "technique");
  assert.equal(squat.name, T.VARIANTS.technique.squat);
  assert.equal(squat.rir, "3");
});

test("débutant (données, jamais l'ancienneté) : aucun exercice de niveau 2 hors SBD", () => {
  const result = week({ beginner: true, sessions: 3 });
  result.sessions
    .flatMap((session) => session.items)
    .forEach((item) => assert.equal(X.find(item.id).level, 1, item.id));
});

test("douleur aux genoux : les exercices qui les sollicitent sont écartés", () => {
  const result = week({ flags: { knees: true }, sessions: 3 });
  result.sessions
    .flatMap((session) => session.items)
    .forEach((item) =>
      assert.ok(!X.find(item.id).avoid.includes("knees"), item.id),
    );
});

test("semaine allégée (V10) : 60 % des séries, RIR + 2", () => {
  const normal = week({ weekInBlock: 2, minutes: 120 });
  const light = week({ weekInBlock: 3, minutes: 120 });
  const total = (result) =>
    result.sessions
      .flatMap((session) => session.items)
      .reduce((sum, item) => sum + item.sets, 0);
  assert.ok(
    total(light) <=
      Math.ceil(total(normal) * 0.6) +
        light.sessions.flatMap((s) => s.items).length,
  );
  assert.ok(total(light) < total(normal));
});

test("manque de temps : jamais une priorité, un mouvement de base d'un grand groupe ni le SBD retirés", () => {
  const long = week({
    approach: "powerbuilding",
    generalRank: "bronze",
    forceRank: "or",
    priorities: ["biceps"],
    sessions: 3,
    minutes: 120,
    maxes: MAXES,
  });
  const short = week({
    approach: "powerbuilding",
    generalRank: "bronze",
    forceRank: "or",
    priorities: ["biceps"],
    sessions: 3,
    minutes: 30,
    maxes: MAXES,
  });
  const kept = (result) =>
    result.sessions
      .flatMap((session) => session.items)
      .filter(
        (item) =>
          item.role === "sbd" ||
          item.group === "biceps" ||
          (item.role === "base" && MAJORS.includes(item.group)),
      )
      .map((item) => item.id)
      .sort();
  assert.deepEqual(plain(kept(short)), plain(kept(long)));
  assert.ok(short.notes.some((note) => note.kind === "long"));
});

test("avant-bras jamais programmés tant que leur liste n'est pas validée", () => {
  const result = week({ priorities: ["forearms"], sessions: 4 });
  assert.equal(result.volume.forearms ?? 0, 0);
  result.sessions.forEach((session) =>
    assert.ok(!session.groups.includes("forearms")),
  );
});

test("nombre de séances conseillé : le plus petit qui place tout sans forcer (§ 7.3)", () => {
  const recommended = M.recommendedSessions({
    approach: "hypertrophie",
    generalRank: "bronze",
  });
  assert.ok(recommended >= 2 && recommended <= 6);
  const result = week({ generalRank: "bronze", sessions: recommended });
  assert.ok(
    !result.notes.some(
      (note) =>
        note.kind === "three-majors" || note.kind === "too-few-sessions",
    ),
  );
  assert.ok(
    M.recommendedSessions({
      approach: "hypertrophie",
      generalRank: "champion",
      priorities: ["chest", "back"],
    }) >= recommended,
  );
  assert.equal(M.recommendedSessions({ approach: "force" }), 3);
});

test("résultat gelé, options jamais modifiées, calcul déterministe", () => {
  const options = { ...base, priorities: ["chest"], flags: { knees: false } };
  const copy = JSON.parse(JSON.stringify(options));
  const first = M.buildWeek(options);
  assert.deepEqual(plain(options), copy);
  assert.ok(
    Object.isFrozen(first) && Object.isFrozen(first.sessions[0].items[0]),
  );
  assert.equal(JSON.stringify(M.buildWeek(options)), JSON.stringify(first));
});
