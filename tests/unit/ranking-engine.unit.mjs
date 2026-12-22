// Moteur des classements : seuils, niveaux, statuts et contrôle d'une
// performance. Les valeurs attendues viennent des documents K-0, K-1 et K-2,
// jamais du moteur.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import {
  Engine,
  Reference,
  engineWith,
  floor2,
  lift,
  run,
  seconds,
  station,
} from "./ranking-helpers.mjs";

const RANKS = Reference.RANKS;
const { running: RUNS, strength: LIFTS } = Reference.EVENTS;
const doc = (path) =>
  readFileSync(
    new URL(
      `../../docs/superpowers/specs/2026-12-21-classements/${path}`,
      import.meta.url,
    ),
    "utf8",
  );
const table = (text, title) => {
  const body = text.split(`### ${title}\n`)[1].split(/\n#{2,3} /)[0];
  return body
    .split("\n")
    .filter((line) => /^\| .*\d/.test(line))
    .map((line) =>
      line
        .split("|")
        .slice(1, -1)
        .map((cell) => cell.trim()),
    );
};
const runLimits = (event, category, age) =>
  Engine.thresholds(event, { category, age }, "running-1");
const liftLimits = (event, category, age, bodyWeight) =>
  Engine.thresholds(event, { category, age, bodyWeight }, "strength-1");
const ranOf = (event, category, age, time) =>
  Engine.assess(run(event, time, { category, age }), "running-1");
const liftedOf = (event, category, age, bodyWeight, load) =>
  Engine.assess(
    lift(event, load, { category, age, body_weight_kg: bodyWeight }),
    "strength-1",
  );

// ---------- Valeurs documentées ----------

test("course : les 336 seuils publiés en K-0 sont retrouvés", () => {
  const annex = doc("annexe-seuils.md");
  let compared = 0;
  ["5 km", "10 km", "Semi", "Marathon"].forEach((title, i) => {
    for (const [who, ...times] of table(annex, title)) {
      const category = who.startsWith("Homme") ? "homme" : "femme";
      const limits = runLimits(RUNS[i], category, Number(who.match(/\d+/)[0]));
      times.forEach((time, k) => {
        assert.equal(limits[k].seconds, seconds(time), `${title} ${who} ${k}`);
        assert.equal(limits[k].rank, RANKS[k]);
        compared++;
      });
    }
  });
  assert.equal(compared, 336);
});

test("SBD : les 342 seuils « version 1 » de K-1 sont retrouvés", () => {
  const annex = doc("calibration/annexe-calibration.md");
  let compared = 0;
  ["Squat", "Bench", "Deadlift"].forEach((title, i) => {
    for (const [group, category] of [
      ["hommes", "homme"],
      ["femmes", "femme"],
    ])
      for (const [weight, ...cells] of table(annex, `${title}, ${group}`)) {
        const limits = liftLimits(LIFTS[i], category, 25, parseFloat(weight));
        cells.forEach((cell, k) => {
          const expected = Number(cell.split("→")[1].trim().replace(",", "."));
          assert.equal(limits[k].loadKg, expected, `${title} ${weight} ${k}`);
          compared++;
        });
      }
  });
  assert.equal(compared, 342);
});

// K-0, section 6.1 : la course n'a pas été recalibrée.
test("exemples de course de K-0 : pourcentage, niveau et rang", () => {
  for (const [event, category, age, time, p, level, rank] of [
    ["fiveKm", "homme", 30, "21:02", 60.9, 4.09, "elite"],
    ["tenKm", "homme", 30, "50:00", 52.8, 3.28, "or"],
    ["fiveKm", "femme", 45, "29:30", 51.9, 3.19, "or"],
    ["tenKm", "femme", 45, "1:02:00", 50, 3, "or"],
    ["halfMarathon", "femme", 45, "2:22:00", 47.9, 2.79, "argent"],
    ["marathon", "femme", 45, "5:10:00", 44.6, 2.46, "argent"],
    ["fiveKm", "femme", 30, "52:00", 26.8, 0.89, null],
    ["fiveKm", "homme", 30, "16:01", 80, 6, "chad"],
    ["tenKm", "homme", 30, "33:01", 79.9, 5.99, "champion"],
    ["fiveKm", "homme", 45, "21:02", 66.7, 4.67, "elite"],
  ]) {
    const result = ranOf(event, category, age, seconds(time));
    const label = `${event} ${category} ${age} ${time}`;
    assert.equal(Math.floor(result.p * 10 + 1e-9) / 10, p, label);
    assert.equal(floor2(result.level), level, label);
    assert.equal(result.rank, rank, label);
  }
});

// K-2, calculation-engine.md, section 10.
test("exemples SBD de K-2 : pourcentage, niveau et rang", () => {
  for (const [event, category, age, weight, load, p, level, rank] of [
    ["squat", "homme", 28, 70, 170, 98.1, 4.87, "elite"],
    ["bench", "homme", 28, 70, 135, 119.5, 5.63, "champion"],
    ["deadlift", "homme", 28, 70, 215, 104.3, 5.16, "champion"],
    ["squat", "femme", 30, 66.5, 40, 34.3, 0.98, null],
    ["bench", "femme", 30, 66.5, 35, 55.2, 2.01, "argent"],
    ["deadlift", "femme", 30, 66.5, 60, 43, 1.4, "bronze"],
    ["squat", "homme", 52, 84, 120, 72.3, 3.15, "or"],
    ["bench", "homme", 52, 84, 95, 81.3, 3.75, "or"],
    ["deadlift", "homme", 52, 84, 160, 81.1, 3.74, "or"],
    ["squat", "femme", 26, 60, 152, 137, 5.95, "champion"],
    ["bench", "femme", 26, 60, 89, 147.1, 6, "chad"],
    ["deadlift", "femme", 26, 60, 170, 127.2, 5.85, "champion"],
    ["squat", "homme", 25, 140, 200, 78.4, 3.56, "or"],
    ["bench", "homme", 25, 140, 140, 84, 3.93, "or"],
    ["deadlift", "homme", 25, 140, 230, 86.9, 4.12, "elite"],
  ]) {
    const result = liftedOf(event, category, age, weight, load);
    const label = `${event} ${category} ${age} ${weight} ${load}`;
    assert.equal(Math.floor(result.p * 10 + 1e-9) / 10, p, label);
    assert.equal(floor2(result.level), level, label);
    assert.equal(result.rank, rank, label);
  }
});

// ---------- Niveaux et limites ----------

test("course : seuil exact obtenu, une seconde de trop non, 18 à 99 ans", () => {
  for (const event of RUNS)
    for (const category of ["homme", "femme"])
      for (let age = 18; age <= 99; age++)
        runLimits(event, category, age).forEach((limit, k) => {
          const at = ranOf(event, category, age, limit.seconds);
          const after = ranOf(event, category, age, limit.seconds + 1);
          assert.equal(at.rank, RANKS[k]);
          assert.ok(at.level >= k + 1 && at.level < (k === 5 ? 6.1 : k + 2));
          assert.equal(after.rank, RANKS[k - 1] ?? null);
          assert.ok(after.level < k + 1);
        });
});

test("SBD : seuil exact obtenu, un demi-kilo de moins non, tous âges et poids", () => {
  for (const event of LIFTS)
    for (const [category, from, to] of [
      ["homme", 55, 170],
      ["femme", 45, 140],
    ])
      for (let age = 18; age <= 74; age++)
        for (let weight = from; weight <= to; weight += 2.5)
          liftLimits(event, category, age, weight).forEach((limit, k) => {
            const at = liftedOf(event, category, age, weight, limit.loadKg);
            const under = liftedOf(
              event,
              category,
              age,
              weight,
              limit.loadKg - 0.5,
            );
            assert.equal(at.rank, RANKS[k]);
            assert.ok(at.level >= k + 1);
            assert.equal(under.rank, RANKS[k - 1] ?? null);
            assert.ok(under.level < k + 1);
          });
});

test("SBD : charge exactement égale au seuil, au milligramme", () => {
  // Référence fictive de 170 kg, à tout poids et tout âge.
  const squat = {
    homme: {
      curve: [Math.log(170), 0, 0, 0],
      ageFactor: [[18, 1]],
      chad: [[18, 130]],
    },
  };
  const engine = engineWith({
    VERSIONS: {
      "strength-1": {
        ...Reference.VERSIONS["strength-1"],
        events: { squat },
      },
    },
  });
  const rank = (load) => engine.assess(lift("squat", load), "strength-1").rank;
  assert.equal(rank(170), "champion");
  assert.equal(rank(169.5), "elite");
  assert.equal(rank(221), "chad");
  assert.equal(rank(220.5), "champion");
});

test("SBD : plus de poids de corps ou moins d'âge n'abaisse jamais un seuil", () => {
  for (const event of LIFTS)
    for (const [category, from, to] of [
      ["homme", 55, 170],
      ["femme", 45, 140],
    ]) {
      for (let weight = from + 1; weight <= to; weight++)
        for (let k = 0; k < 6; k++)
          assert.ok(
            liftLimits(event, category, 25, weight)[k].loadKg >=
              liftLimits(event, category, 25, weight - 1)[k].loadKg,
          );
      for (let age = 31; age <= 74; age++)
        for (let k = 0; k < 6; k++)
          assert.ok(
            liftLimits(event, category, age, 80)[k].loadKg <=
              liftLimits(event, category, age - 1, 80)[k].loadKg,
          );
    }
});

test("SBD : plateau du deadlift masculin après 141 kg", () => {
  const limits = (weight) => liftLimits("deadlift", "homme", 25, weight);
  assert.deepEqual(limits(150), limits(142));
  assert.ok(limits(141)[4].percent === 100);
});

test("Chad augmente après 57 ans, par interpolation", () => {
  const chad = (event, category, age) =>
    liftLimits(event, category, age, 80)[5].percent;
  assert.equal(chad("squat", "homme", 57), 130);
  assert.equal(chad("squat", "homme", 58), 131.8);
  assert.equal(chad("squat", "homme", 62), 139);
  assert.equal(chad("squat", "femme", 74), 154);
});

test("niveau 6 au plus, même très au-dessus de Chad", () => {
  assert.equal(liftedOf("squat", "homme", 25, 80, 350).level, 6);
  assert.equal(ranOf("fiveKm", "homme", 30, 760).level, 6);
});

// ---------- Âges, poids et référentiels ----------

test("âges limites", () => {
  assert.deepEqual(ranOf("fiveKm", "homme", 17, 1200).reasons, ["too-young"]);
  assert.equal(ranOf("fiveKm", "homme", 17, 1200).rank, null);
  assert.equal(ranOf("fiveKm", "homme", 17, 1200).level, null);
  assert.equal(ranOf("fiveKm", "homme", 18, 1200).rank, "elite");
  assert.equal(ranOf("fiveKm", "homme", 99, 9000).rank, "bronze");
  const squat = (age) => liftedOf("squat", "homme", age, 80, 100);
  assert.deepEqual(squat(17).reasons, ["too-young"]);
  assert.ok(squat(18).level > 0);
  assert.ok(squat(74).level > 0);
  assert.deepEqual(squat(75).reasons, ["age-out-of-range"]);
  assert.equal(squat(75).thresholdStatus, "unavailable");
});

test("poids limites", () => {
  for (const [category, weight, available] of [
    ["homme", 54.9, false],
    ["homme", 55, true],
    ["homme", 170, true],
    ["homme", 170.1, false],
    ["femme", 44.9, false],
    ["femme", 45, true],
    ["femme", 140, true],
    ["femme", 140.1, false],
  ]) {
    const result = liftedOf("squat", category, 25, weight, 60);
    assert.equal(result.level !== null, available, `${category} ${weight}`);
    assert.deepEqual(
      [...result.reasons],
      available ? [] : ["weight-out-of-range"],
    );
    if (!available) assert.equal(result.thresholdStatus, "unavailable");
  }
  assert.deepEqual(liftLimits("squat", "homme", 25, 54), {
    reason: "weight-out-of-range",
  });
});

// calculation-engine.md, section 4.4, et décision du lot K-3.
test("statuts SBD : confirmé, provisoire, à confirmer", () => {
  const statuses = (event, category, age, weight) =>
    liftLimits(event, category, age, weight).map((limit) => limit.status);
  const all = (status) => Array(6).fill(status);
  const beginners = (status) => [
    ...Array(3).fill("to-confirm"),
    ...Array(3).fill(status),
  ];
  for (const event of ["squat", "bench"]) {
    assert.deepEqual(statuses(event, "homme", 20, 130), all("confirmed"));
    assert.deepEqual(statuses(event, "homme", 59, 55), all("confirmed"));
    assert.deepEqual(statuses(event, "femme", 25, 100), all("confirmed"));
    // Décisions du propriétaire : 18-19 ans, 130 à 150 kg, 100 à 120 kg.
    assert.deepEqual(statuses(event, "homme", 18, 80), all("to-confirm"));
    assert.deepEqual(statuses(event, "homme", 19, 80), all("to-confirm"));
    assert.deepEqual(statuses(event, "homme", 25, 130.1), all("to-confirm"));
    assert.deepEqual(statuses(event, "homme", 25, 150), all("to-confirm"));
    assert.deepEqual(statuses(event, "femme", 25, 100.1), all("to-confirm"));
    assert.deepEqual(statuses(event, "femme", 25, 120), all("to-confirm"));
    assert.deepEqual(statuses(event, "homme", 25, 150.1), all("provisional"));
    assert.deepEqual(statuses(event, "femme", 25, 120.1), all("provisional"));
    assert.deepEqual(statuses(event, "homme", 60, 80), all("provisional"));
    assert.deepEqual(statuses(event, "homme", 74, 80), all("provisional"));
    assert.deepEqual(statuses(event, "femme", 69, 60), all("provisional"));
    assert.equal(statuses(event, "femme", 70, 60)[4], "provisional");
    assert.equal(statuses(event, "femme", 70, 60)[5], "to-confirm");
    // Deux règles : la plus prudente gagne.
    assert.deepEqual(statuses(event, "homme", 65, 140), all("to-confirm"));
  }
  assert.deepEqual(
    statuses("deadlift", "homme", 25, 80),
    beginners("confirmed"),
  );
  assert.deepEqual(
    statuses("deadlift", "femme", 62, 60),
    beginners("provisional"),
  );
});

test("statuts course : Bronze à confirmer aux âges de K-0, section 3.5", () => {
  for (const [event, man, woman] of [
    ["fiveKm", 73, 59],
    ["tenKm", 71, 59],
    ["halfMarathon", 67, 55],
    ["marathon", 63, 55],
  ])
    for (const [category, from] of [
      ["homme", man],
      ["femme", woman],
    ]) {
      const status = (age, k) => runLimits(event, category, age)[k].status;
      assert.equal(status(from - 1, 0), "confirmed");
      assert.equal(status(from, 0), "to-confirm");
      assert.equal(status(from, 1), "confirmed");
    }
});

test("le statut suit le seuil obtenu", () => {
  const under = liftedOf("deadlift", "homme", 25, 80, 60);
  assert.equal(under.rank, null);
  assert.equal(under.thresholdStatus, "to-confirm");
  assert.equal(
    liftedOf("deadlift", "homme", 25, 80, 190).thresholdStatus,
    "confirmed",
  );
});

test("une zone oubliée dans les statuts est indisponible", () => {
  const strength = Reference.VERSIONS["strength-1"];
  const engine = engineWith({
    VERSIONS: {
      "strength-1": {
        ...strength,
        statuses: strength.statuses.filter((rule) => rule.ages?.[0] !== 60),
      },
    },
  });
  const result = engine.assess(lift("squat", 100, { age: 65 }), "strength-1");
  assert.equal(result.rank, null);
  assert.equal(result.level, null);
  assert.equal(result.thresholdStatus, "unavailable");
  assert.deepEqual(result.reasons, ["no-reference"]);
});

test("HYROX : aucun rang ni seuil, les 8 stations", () => {
  for (const event of Reference.EVENTS.hyrox) {
    for (const id of [null, "hyrox-1", "running-1", "strength-1"]) {
      const result = Engine.assess(
        station(event, 1, {
          context: "competition",
          conditions: { loadKg: 20 },
        }),
        id,
      );
      assert.equal(result.rank, null);
      assert.equal(result.level, null);
      assert.equal(result.thresholdStatus, "unavailable");
      assert.deepEqual(result.reasons, ["no-reference"]);
    }
    assert.deepEqual(
      Engine.thresholds(event, { category: "homme", age: 30 }, "running-1"),
      { reason: "no-reference" },
    );
  }
});

test("chaque résultat nomme la version et le moteur utilisés", () => {
  const result = ranOf("fiveKm", "homme", 30, 1262);
  assert.equal(result.version, "running-1");
  assert.equal(result.engine, Engine.ENGINE);
  assert.equal(
    Engine.assess(run("fiveKm", 1262), "strength-1").reasons[0],
    "no-reference",
  );
  assert.equal(
    Engine.assess(run("fiveKm", 1262), "toString").reasons[0],
    "no-reference",
  );
});

// ---------- Contrôle d'une performance ----------

const VERSION_OF = { running: "running-1", strength: "strength-1" };
const control = (performance, options) =>
  Engine.check(performance, {
    version: VERSION_OF[performance?.discipline],
    ...options,
  });

test("performance normale : aucune raison, aucune alerte", () => {
  for (const performance of [
    run("fiveKm", 1500),
    lift("squat", 140),
    station("skiErg", 261),
  ])
    assert.deepEqual(control(performance), {
      control: "normal",
      recordable: true,
      reasons: [],
      alerts: [],
    });
});

test("données impossibles : refusées à la saisie", () => {
  for (const [performance, reason] of [
    [run("fiveKm", 0), "invalid-result"],
    [run("fiveKm", -5), "invalid-result"],
    [run("fiveKm", 1500.5), "invalid-result"],
    [run("fiveKm", null), "invalid-result"],
    [run("fiveKm", "1500"), "invalid-result"],
    [run("fiveKm", NaN), "invalid-result"],
    [run("marathon", 360000), "invalid-result"],
    [lift("squat", 0), "invalid-result"],
    [lift("squat", 100.3), "invalid-result"],
    [lift("squat", 1000.5), "invalid-result"],
    [run("fiveKm", 1500, { performed_on: "2026-02-30" }), "invalid-date"],
    [run("fiveKm", 1500, { performed_on: "" }), "invalid-date"],
    [run("fiveKm", 1500, { performed_on: "1969-12-31" }), "invalid-date"],
    [run("fiveKm", 1500, { performed_on: "2099-01-01" }), "future-date"],
    [run("fiveKm", 1500, { age: 13 }), "invalid-age"],
    [run("fiveKm", 1500, { age: 100 }), "invalid-age"],
    [run("fiveKm", 1500, { age: 30.5 }), "invalid-age"],
    [run("fiveKm", 1500, { age: null }), "invalid-age"],
    [lift("squat", 100, { body_weight_kg: null }), "invalid-weight"],
    [lift("squat", 100, { body_weight_kg: 29.9 }), "invalid-weight"],
    [lift("squat", 100, { body_weight_kg: 300.1 }), "invalid-weight"],
    [lift("squat", 100, { body_weight_kg: 80.25 }), "invalid-weight"],
    [run("fiveKm", 1500, { category: "autre" }), "invalid-category"],
    [run("squat", 1500), "unknown-event"],
    [run("toString", 1500), "unknown-event"],
    [station("skiErg", 261, { context: null }), "invalid-context"],
    [station("skiErg", 261, { division: "elite" }), "invalid-context"],
    [{ ...run("fiveKm", 1500), conditions: null }, "missing-conditions"],
    [
      run("fiveKm", 1500, { conditions: { surface: undefined } }),
      "missing-conditions",
    ],
    [
      lift("squat", 100, { conditions: { reps: undefined } }),
      "missing-conditions",
    ],
    [run("fiveKm", 1500, { conditions: { rules: 2 } }), "missing-conditions"],
    [
      run("fiveKm", 1500, { conditions: { estimated: "true" } }),
      "invalid-conditions",
    ],
    [
      lift("squat", 100, { conditions: { estimated: 1 } }),
      "invalid-conditions",
    ],
    ...[
      undefined,
      "hier",
      "2026-01-04T10:00:00", // sans fuseau
      "2026-02-30T10:00:00Z",
      "2026-01-04T25:00:00Z",
      new Date(0),
    ].map((recorded_at) => [
      run("fiveKm", 1500, { recorded_at, noted_at: undefined }),
      "invalid-timestamp",
    ]),
    [null, "invalid-performance"],
  ]) {
    const result = control(performance);
    assert.equal(result.control, "rejected", reason);
    assert.equal(result.recordable, false, reason);
    assert.ok(result.reasons.includes(reason), `${reason} ${result.reasons}`);
  }
});

test("date future : jugée d'après l'enregistrement, ou la date fournie", () => {
  const recorded_at = "2026-01-04T23:30:00Z";
  const on = (performed_on) =>
    run("fiveKm", 1500, { performed_on, recorded_at });
  // Un jour d'avance toléré : le serveur est en UTC, le membre non.
  assert.equal(control(on("2026-01-05")).control, "normal");
  assert.deepEqual(control(on("2026-01-06")).reasons, ["future-date"]);
  const today = "2026-01-04";
  assert.deepEqual(control(on("2026-01-05"), { today }).reasons, [
    "future-date",
  ]);
  assert.equal(control(on("2026-01-04"), { today }).control, "normal");
  // Sans heure lisible, rien ne permet de juger : refusée, et jamais évaluée.
  const undated = run("fiveKm", 1500, {
    performed_on: "9999-12-31",
    recorded_at: "hier",
  });
  assert.equal(control(undated).recordable, false);
  assert.equal(Engine.assess(undated, "running-1").rank, null);
});

test("conditions non respectées : enregistrée, mais jamais classée", () => {
  const ran = (conditions) => run("fiveKm", 1500, { conditions });
  const lifted = (conditions) => lift("deadlift", 150, { conditions });
  const sled = {
    loadKg: 152,
    surface: "moquette",
    sledModel: "standard",
    totalLoadKg: 152,
    lengthM: 12.5,
  };
  const pushed = (conditions, values) =>
    station("sledPush", 120, {
      ...values,
      conditions: { ...sled, ...conditions },
    });
  assert.equal(control(pushed({})).control, "normal");
  for (const [performance, reason] of [
    [ran({ surface: "treadmill" }), "surface"],
    [ran({ surface: "other" }), "surface"],
    [ran({ fullDistance: false }), "partial-distance"],
    [ran({ elapsedTime: false }), "pauses-removed"],
    [ran({ downhill: true }), "downhill"],
    [ran({ estimated: true }), "estimated"],
    [lifted({ bar: "trap" }), "bar"],
    [lifted({ bar: "smith" }), "bar"],
    [lifted({ gear: "straps" }), "gear"],
    [lifted({ gear: "wraps" }), "gear"],
    [lifted({ gear: "suit" }), "gear"],
    [lifted({ fullRange: false }), "partial-range"],
    [lifted({ assisted: true }), "assisted"],
    [lifted({ estimated: true }), "estimated"],
    [
      station("skiErg", 261, { conditions: { fullStation: false } }),
      "partial-station",
    ],
    [
      station("skiErg", 261, { conditions: { season: undefined } }),
      "missing-season",
    ],
    [
      station("wallBalls", 261, { conditions: { loadKg: undefined } }),
      "missing-load",
    ],
    [pushed({ sledModel: undefined }), "missing-sled"],
    [pushed({ lengthM: 0 }), "missing-sled"],
  ]) {
    const result = control(performance);
    assert.deepEqual(result, {
      control: "rejected",
      recordable: true,
      reasons: [reason],
      alerts: [],
    });
  }
  // En compétition, la configuration du sled est celle de l'épreuve.
  assert.equal(
    control(pushed({ sledModel: undefined }, { context: "competition" }))
      .control,
    "normal",
  );
});

test("une charge soulevée compte pour sa valeur, jamais pour un 1RM estimé", () => {
  const five = lift("squat", 60, { conditions: { reps: 5 } });
  const single = lift("squat", 60);
  assert.equal(control(five).control, "normal");
  assert.equal(
    Engine.assess(five, "strength-1").level,
    Engine.assess(single, "strength-1").level,
  );
  assert.equal(
    Engine.assess(
      lift("squat", 180, { conditions: { estimated: true } }),
      "strength-1",
    ).rank,
    null,
  );
});

// ---------- Alertes ----------

test("alerte course à partir de 100 % de la référence", () => {
  // Référence à 30 ans : 769 s sur 5 km.
  const version = "running-1";
  assert.equal(control(run("fiveKm", 770), { version }).control, "normal");
  const exact = control(run("fiveKm", 769), { version });
  assert.deepEqual(exact, {
    control: "unusual",
    recordable: true,
    reasons: [],
    alerts: ["reference"],
  });
});

test("alertes SBD à la limite de chaque mouvement et catégorie", () => {
  const limits = Reference.ALERTS["alerts-1"].reference.strength;
  for (const [category, weight] of [
    ["homme", 80],
    ["femme", 60],
  ])
    for (const event of LIFTS) {
      const reference = liftLimits(event, category, 25, weight)[4].loadKg;
      const percent = limits[category][event];
      const values = { category, body_weight_kg: weight };
      // Champion vaut 100 % : arrondi au demi-kilo, d'où la marge de 1 kg.
      const load = (reference * percent) / 100;
      const near = (kg) => Math.round(kg * 2) / 2;
      const version = "strength-1";
      assert.equal(
        control(lift(event, near(load - 1.5), values), { version }).control,
        "normal",
      );
      assert.equal(
        control(lift(event, near(load + 0.5), values), { version }).control,
        "unusual",
      );
    }
});

test("un pourcentage élevé est une alerte, jamais un rejet", () => {
  for (const performance of [
    lift("squat", 355), // 186 %, record à ce poids
    lift("bench", 145, { category: "femme", body_weight_kg: 60 }), // 239 %
    run("marathon", 7240, { age: 60 }), // 123 % à cet âge
  ]) {
    const result = control(performance);
    assert.deepEqual(result, {
      control: "unusual",
      recordable: true,
      reasons: [],
      alerts: ["reference"],
    });
    const { version, rank } = Engine.assess(
      performance,
      VERSION_OF[performance.discipline],
    );
    assert.ok(version);
    assert.equal(rank, "chad");
  }
});

// ---------- Limites (limits-1, k3/limites.md) ----------

test("au-delà de la limite : enregistrée, jamais classée", () => {
  const woman = { category: "femme", body_weight_kg: 60 };
  for (const [impossible, possible] of [
    [run("marathon", 1), null],
    [lift("deadlift", 1000, { body_weight_kg: 55 }), null],
    [run("fiveKm", 745), run("fiveKm", 746)],
    [run("tenKm", 1537), run("tenKm", 1538)],
    [run("halfMarathon", 3340), run("halfMarathon", 3341)],
    [run("marathon", 6901), run("marathon", 6902)],
    [
      run("marathon", 7543, { category: "femme" }),
      run("marathon", 7544, { category: "femme" }),
    ],
    [lift("squat", 366), lift("squat", 365.5)],
    // La tranche change juste après 80 kg.
    [null, lift("squat", 366, { body_weight_kg: 80.1 })],
    [lift("bench", 158.5, woman), lift("bench", 158, woman)],
  ]) {
    if (impossible) {
      assert.deepEqual(control(impossible), {
        control: "rejected",
        recordable: true,
        reasons: ["impossible-result"],
        alerts: [],
      });
      const result = Engine.assess(
        impossible,
        VERSION_OF[impossible.discipline],
      );
      assert.equal(result.rank, null);
      assert.equal(result.level, null);
      assert.deepEqual(result.reasons, ["impossible-result"]);
    }
    if (possible) assert.equal(control(possible).control, "to-verify");
  }
});

test("entre le repère ou le record et la limite : à vérifier par une personne", () => {
  const track = { conditions: { surface: "track" } };
  for (const [above, record] of [
    [run("fiveKm", 768), run("fiveKm", 769)],
    // Le repère de la route vaut aussi pour la piste.
    [run("fiveKm", 768, track), run("fiveKm", 769, track)],
    [run("tenKm", 1583), run("tenKm", 1584)],
    [run("halfMarathon", 3450), run("halfMarathon", 3451)],
    [run("marathon", 7234, track), run("marathon", 7235, track)],
    [
      run("tenKm", 1725, { category: "femme" }),
      run("tenKm", 1726, { category: "femme" }),
    ],
    [lift("squat", 355.5), lift("squat", 355)],
  ]) {
    const result = control(above);
    assert.equal(result.control, "to-verify");
    assert.equal(result.recordable, true);
    assert.deepEqual(result.reasons, ["above-record"]);
    // Le repère ou le record lui-même est admis, avec ou sans confirmation du membre.
    assert.ok(["normal", "unusual"].includes(control(record).control));
  }
});

// ---------- Appels incorrects ----------

test("une faute du code appelant lève une erreur, jamais un résultat faux", () => {
  const performance = run("fiveKm", 1500);
  for (const options of [
    undefined,
    null,
    {},
    { version: "running-9" },
    { version: "strength-1" },
    { version: "running-1", alerts: "alerts-9" },
    { version: "running-1", today: "hier" },
    { version: "running-1", today: "2026-02-30" },
  ])
    assert.throws(
      () => Engine.check(performance, options),
      /^TypeError: LuxaRankingEngine/,
    );
  const facts = { performances: [], choices: [] };
  for (const call of [
    () => Engine.standing(facts),
    () => Engine.standing(facts, null),
    () => Engine.standing(facts, { discipline: "velo" }),
    () => Engine.standing(facts, { discipline: "running", steps: {} }),
    () => Engine.steps(facts, "x"),
    () => Engine.compareVersions(facts, "velo", "running-1"),
    () => Engine.compareVersions(facts, "running", "strength-1"),
    () => Engine.compareVersions(facts, "running", "running-9"),
    () => Engine.highest(facts, [], "velo"),
    () => Engine.next(),
  ])
    assert.throws(call, /^TypeError: LuxaRankingEngine/);
  // HYROX n'a aucune version : rien à fournir.
  assert.equal(Engine.check(station("skiErg", 261)).control, "normal");
});

test("référentiel : seulement les états prévus, avec leurs dates", () => {
  const officialFrom = "2026-01-01T00:00:00Z";
  const supersededAt = "2026-06-01T00:00:00Z";
  const withState = (state) =>
    engineWith({ STATES: { ...Reference.STATES, "strength-1": state } });
  for (const state of [
    { state: "candidate" },
    { state: "official", officialFrom },
    { state: "superseded", officialFrom, supersededAt },
  ])
    assert.ok(withState(state));
  for (const state of [
    undefined,
    "official",
    {},
    { state: "draft" },
    { state: "rejected" },
    { state: "Candidate" },
    { state: "candidate", officialFrom },
    { state: "official" },
    { state: "official", officialFrom: "2026-01-01" },
    { state: "official", officialFrom, supersededAt },
    { state: "superseded", supersededAt },
    { state: "superseded", officialFrom },
    { state: "superseded", officialFrom: supersededAt, supersededAt },
  ])
    assert.throws(() => withState(state), /état de strength-1/);
  assert.throws(() => engineWith({ CURRENT_ALERTS: "x" }), /CURRENT_ALERTS/);
  assert.throws(() => engineWith({ CURRENT_LIMITS: "x" }), /CURRENT_LIMITS/);
});

// ---------- Alertes de progression ----------

test("alerte de progression : plus de 20 % en 90 jours ou moins", () => {
  const before = lift("squat", 100, { performed_on: "2026-01-01" });
  const after = (load, performed_on) =>
    control(
      lift("squat", load, {
        performed_on,
        recorded_at: "2026-12-01T00:00:00Z",
      }),
      { previous: [before] },
    ).alerts;
  assert.deepEqual(after(120, "2026-02-01"), []);
  assert.deepEqual(after(120.5, "2026-02-01"), ["progress"]);
  assert.deepEqual(after(120.5, "2026-04-01"), ["progress"]); // 90 jours
  assert.deepEqual(after(120.5, "2026-04-02"), []); // 91 jours
  assert.deepEqual(after(80, "2026-02-01"), []);

  const slow = run("tenKm", 3000, { performed_on: "2026-01-01" });
  const faster = (time) =>
    control(
      run("tenKm", time, {
        performed_on: "2026-01-15",
        age: 30,
        recorded_at: "2026-12-01T00:00:00Z",
      }),
      {
        previous: [slow],
      },
    ).alerts;
  assert.deepEqual(faster(2400), []);
  assert.deepEqual(faster(2399), ["progress"]);
});

test("progression : comparée à la meilleure performance comparable", () => {
  const at = { recorded_at: "2026-12-01T00:00:00Z" };
  const old = lift("squat", 120, { performed_on: "2025-01-01" });
  const light = lift("squat", 90, { performed_on: "2026-01-01" });
  const now = lift("squat", 125, { performed_on: "2026-01-20", ...at });
  // Une séance légère récente ne crée pas une fausse progression.
  assert.deepEqual(control(now, { previous: [old, light] }).alerts, []);
  assert.deepEqual(control(now, { previous: [light] }).alerts, ["progress"]);
  // Autre épreuve, autre catégorie ou performance plus récente : ignorées.
  for (const other of [
    lift("bench", 90, { performed_on: "2026-01-01" }),
    lift("squat", 90, { performed_on: "2026-01-01", category: "femme" }),
    lift("squat", 90, { performed_on: "2026-01-21" }),
  ])
    assert.deepEqual(control(now, { previous: [other] }).alerts, []);
});

test("progression HYROX : seulement à conditions identiques", () => {
  const at = { recorded_at: "2026-12-01T00:00:00Z" };
  const wall = (time, values, loadKg = 6) =>
    station("wallBalls", time, { ...at, ...values, conditions: { loadKg } });
  const now = wall(200, { performed_on: "2026-01-20" });
  assert.deepEqual(control(now, { previous: [wall(300)] }).alerts, [
    "progress",
  ]);
  for (const other of [
    wall(300, {}, 9),
    wall(300, { context: "competition" }),
    wall(300, { division: "pro" }),
  ])
    assert.deepEqual(control(now, { previous: [other] }).alerts, []);
});

test("alertes configurables, sans effet sur les rangs", () => {
  const engine = engineWith({
    ALERTS: {
      ...Reference.ALERTS,
      strict: {
        id: "strict",
        reference: { running: 50, strength: {} },
        progress: { percent: 5, days: 10 },
      },
    },
    CURRENT_ALERTS: "strict",
  });
  const performance = run("fiveKm", 1500);
  const version = "running-1";
  assert.deepEqual(engine.check(performance, { version }).alerts, [
    "reference",
  ]);
  assert.deepEqual(
    engine.check(performance, { version, alerts: "alerts-1" }).alerts,
    [],
  );
  assert.deepEqual(
    engine.check(lift("squat", 350), { version: "strength-1" }).alerts,
    [],
  );
  assert.deepEqual(
    engine.assess(performance, version),
    Engine.assess(performance, version),
  );
});
