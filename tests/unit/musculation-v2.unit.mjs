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
// Volume par groupe recalculé ici, sans le code du moteur : pour chaque série,
// 1 si une partie du groupe est en principal, sinon 0,5 si une est en secondaire.
const groupVolume = (items) => {
  const groups = {};
  items.forEach((item) => {
    const map = X.MUSCLES_BY_EXERCISE[item.id];
    if (!map) return;
    const best = {};
    map.secondary.forEach(
      (muscle) =>
        (best[E.groupOf(muscle)] = Math.max(best[E.groupOf(muscle)] || 0, 0.5)),
    );
    map.primary.forEach((muscle) => (best[E.groupOf(muscle)] = 1));
    Object.entries(best).forEach(
      ([group, value]) =>
        (groups[group] = (groups[group] || 0) + value * item.sets),
    );
  });
  return groups;
};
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

// Powerbuilding à 2 séances, semaine `weekIndex` (0 = première), blocs de 4 semaines.
const pbWeek = (weekIndex, extra = {}) =>
  week({
    approach: "powerbuilding",
    sessions: 2,
    weekIndex,
    weekInBlock: weekIndex % 4,
    maxes: MAXES,
    forceRank: "or",
    ...extra,
  });
const sbdOf = (result) =>
  result.sessions.map((session) =>
    session.items.find((item) => item.role === "sbd"),
  );
const HEAVY = T.levels.expert.roles.heavy;
const stepOf = (item) =>
  HEAVY.findIndex(
    (row) =>
      row.percentage === item.percentage && String(row.reps) === item.reps,
  );

test("Powerbuilding à 2 séances : le mouvement qui ouvre le bloc alterne d'un bloc à l'autre", () => {
  const lifts = Array.from(
    { length: 8 },
    (_, index) => sbdOf(pbWeek(index))[0].lift,
  );
  assert.deepEqual(plain(lifts), [
    "squat",
    "deadlift",
    "squat",
    "deadlift",
    "deadlift",
    "squat",
    "deadlift",
    "squat",
  ]);
  // Le développé couché reste dans la deuxième séance chaque semaine.
  for (let index = 0; index < 8; index += 1)
    assert.equal(sbdOf(pbWeek(index))[1].lift, "bench");
});

test("Powerbuilding à 2 séances : chaque mouvement suit sa propre progression sur 8 semaines", () => {
  // Ligne des tables Force de chaque passage : entrée, suivante, puis semaine allégée.
  const steps = { squat: [], deadlift: [] };
  for (let index = 0; index < 8; index += 1) {
    const item = sbdOf(pbWeek(index))[0];
    const step = stepOf(item);
    assert.ok(step >= 0, `semaine ${index + 1} : ligne introuvable`);
    const row = HEAVY[step];
    // Séries, répétitions, pourcentage et charge viennent tous de cette ligne.
    assert.equal(
      item.sets,
      row.sets + T.RANK_VOLUME.or.heavy * (step === 3 ? 0 : 1),
    );
    assert.equal(
      item.kg,
      Math.round((MAXES[item.lift] * row.percentage) / 100 / 2.5) * 2.5,
    );
    steps[item.lift].push({ block: Math.floor(index / 4), step });
  }
  assert.deepEqual(plain(steps), {
    squat: [
      { block: 0, step: 0 },
      { block: 0, step: 1 },
      { block: 1, step: 0 },
      { block: 1, step: 3 },
    ],
    deadlift: [
      { block: 0, step: 0 },
      { block: 0, step: 3 },
      { block: 1, step: 0 },
      { block: 1, step: 1 },
    ],
  });
  // Aucune étape sautée : chaque bloc commence à la ligne d'entrée, jamais la
  // ligne la plus lourde (compromis validé), une semaine allégée par mouvement.
  for (const lift of ["squat", "deadlift"]) {
    [0, 1].forEach((block) =>
      assert.equal(
        steps[lift].find((entry) => entry.block === block).step,
        0,
        `${lift} bloc ${block + 1}`,
      ),
    );
    assert.ok(
      steps[lift].every((entry) => entry.step !== 2),
      lift,
    );
    assert.equal(
      steps[lift].filter((entry) => entry.step === 3).length,
      1,
      lift,
    );
  }
});

test("Powerbuilding à 2 séances : la semaine allégée va au mouvement de la semaine 4, développé couché inchangé", () => {
  [3, 7].forEach((index) => {
    const result = pbWeek(index);
    const [lower, bench] = sbdOf(result);
    assert.equal(lower.lift, index === 3 ? "deadlift" : "squat");
    assert.equal(lower.percentage, HEAVY[3].percentage);
    assert.equal(bench.percentage, HEAVY[3].percentage);
    // Toute la semaine est allégée (V10).
    assert.ok(result.notes.every((note) => note.kind !== "under"));
  });
  // Développé couché : 4 passages par bloc, la semaine du bloc.
  for (let index = 0; index < 8; index += 1) {
    assert.equal(
      stepOf(sbdOf(pbWeek(index))[1]),
      index % 4,
      `semaine ${index + 1}`,
    );
  }
  // Charge libre (sans record) : les répétitions suivent aussi le passage.
  const free = (index) => sbdOf(pbWeek(index, { maxes: {} }))[0];
  assert.equal(free(1).reps, String(T.SUBSTITUTE_WEEKS[0].reps));
  assert.equal(free(2).reps, String(T.SUBSTITUTE_WEEKS[1].reps));
  assert.equal(free(3).reps, String(T.SUBSTITUTE_WEEKS[3].reps));
});

test("Powerbuilding à 3 séances et plus : progression inchangée, la semaine du bloc", () => {
  for (const sessions of [3, 4, 5, 6]) {
    for (const weekInBlock of [0, 1, 2, 3]) {
      week({
        approach: "powerbuilding",
        sessions,
        weekInBlock,
        weekIndex: weekInBlock,
        maxes: MAXES,
        forceRank: "or",
        minutes: 120,
      })
        .sessions.flatMap((session) => session.items)
        .filter((item) => item.role === "sbd")
        .forEach((item) =>
          assert.equal(
            stepOf(item),
            weekInBlock,
            `${sessions} séances, ${item.lift}`,
          ),
        );
    }
  }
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

// Vérifications demandées sur P-2a (points 2, 3 et 4).
test("plafond V5 jamais dépassé, volume direct et indirect compris, en Hypertrophie et en Powerbuilding", () => {
  // L'approche Force suit les tables Force, sans plafond V5.
  let combinations = 0;
  for (const approach of ["hypertrophie", "powerbuilding"]) {
    for (const generalRank of RANKS) {
      for (const sessions of [2, 3, 4, 5, 6]) {
        for (const minutes of [30, 60, 120]) {
          for (const weekInBlock of [0, 2, 3]) {
            for (const priorities of [[], ["shoulders", "chest"], ["glutes"]]) {
              combinations += 1;
              const result = week({
                approach,
                generalRank,
                sessions,
                minutes,
                weekInBlock,
                priorities,
                forceRank: "or",
                maxes: MAXES,
              });
              const byGroup = groupVolume(
                result.sessions.flatMap((session) => session.items),
              );
              Object.entries(byGroup).forEach(([group, total]) => {
                const label = `${approach} ${generalRank} ${sessions}×${minutes} s${weekInBlock} ${priorities.join("+")} ${group} ${total}`;
                assert.ok(total <= M.VOLUME[generalRank].cap, label);
                // Le volume annoncé est celui recalculé ici.
                assert.equal(result.volume[group] ?? 0, total, label);
              });
            }
          }
        }
      }
    }
  }
  assert.equal(combinations, 1620);
  // Le cas relevé en vérification : 12 séries d'épaules au plus.
  const shoulders = groupVolume(
    week({
      approach: "powerbuilding",
      generalRank: "bronze",
      sessions: 3,
      minutes: 30,
      weekInBlock: 0,
      priorities: ["shoulders", "chest"],
      forceRank: "or",
      maxes: MAXES,
    }).sessions.flatMap((session) => session.items),
  ).shoulders;
  assert.ok(shoulders <= 12, String(shoulders));
});

test("volume : le générateur et l'analyse P-1 comptent pareil", () => {
  for (const approach of ["hypertrophie", "powerbuilding", "force"]) {
    for (const priorities of [[], ["shoulders"], ["glutes", "chest"]]) {
      const result = week({
        approach,
        priorities,
        forceRank: "or",
        maxes: MAXES,
        sessions: 4,
      });
      const journal = result.sessions.map((session, index) => ({
        id: `s${index}`,
        date: `2026-12-0${index + 1}`,
        items: session.items.map((item) => ({
          key: item.id,
          kind: "strength",
          done: true,
          target: { sets: item.sets, reps: 8 },
          actual: {},
        })),
      }));
      const analysis = E.analyzePeriod(journal, {
        from: "2026-12-01",
        to: "2026-12-08",
      });
      const expected = groupVolume(
        result.sessions.flatMap((session) => session.items),
      );
      E.GROUPS.forEach((group) => {
        assert.equal(
          analysis.groups[group].total,
          expected[group] ?? 0,
          `${approach} ${group}`,
        );
        if (approach !== "force")
          assert.equal(
            result.volume[group] ?? 0,
            expected[group] ?? 0,
            `${approach} ${group}`,
          );
      });
    }
  }
});
test("durée estimée : 10 min d'échauffement, 1 min de transition par exercice, montées en charge comprises (V9)", () => {
  const result = week({
    approach: "powerbuilding",
    forceRank: "or",
    maxes: MAXES,
    sessions: 3,
    minutes: 120,
  });
  result.sessions.forEach((session) => {
    const seconds =
      600 +
      session.items.reduce((total, item) => {
        const rest =
          item.role === "isolation" || item.role === "core" ? 90 : 150;
        return total + 60 + item.ramp * (45 + 60) + item.sets * (45 + rest);
      }, 0);
    assert.equal(session.minutes, Math.round(seconds / 60));
  });
});

test("montées en charge : 3 avant chaque SBD, 1 avant les autres mouvements de base, 0 en isolation, hors volume", () => {
  const result = week({
    approach: "powerbuilding",
    forceRank: "or",
    maxes: MAXES,
    sessions: 3,
    minutes: 120,
  });
  const items = result.sessions.flatMap((session) => session.items);
  items.forEach((item) =>
    assert.equal(
      item.ramp,
      item.role === "sbd" ? 3 : item.role === "base" ? 1 : 0,
      item.id,
    ),
  );
  // Le volume ne compte que les séries de travail.
  const byGroup = groupVolume(items);
  Object.entries(result.volume).forEach(([group, total]) =>
    assert.equal(total, byGroup[group] ?? 0, group),
  );
});

test("une priorité est travaillée au moins deux fois dès 3 séances", () => {
  for (const approach of ["hypertrophie", "powerbuilding"])
    for (const generalRank of RANKS)
      for (const sessions of [3, 4, 5, 6])
        for (const group of [...MAJORS, "calves", "biceps", "triceps", "abs"]) {
          const plan = week({
            approach,
            generalRank,
            sessions,
            priorities: [group],
            minutes: 90,
            maxes: MAXES,
            forceRank: "or",
          });
          const times = plan.sessions.filter((session) =>
            primaryGroups(session).has(group),
          ).length;
          assert.ok(
            times >= 2,
            `${approach} ${generalRank} ${sessions} ${group}: ${times}`,
          );
        }
});
