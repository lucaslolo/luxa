// Référentiels des classements (js/ranking-reference.js) : valeurs identiques
// aux documents K-0 et K-1, statuts, et versions figées.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import "../../js/ranking-reference.js";

const {
  VERSIONS,
  STATES,
  ALERTS,
  CURRENT_ALERTS,
  LIMITS,
  CURRENT_LIMITS,
  RANKS,
  EVENTS,
} = globalThis.LuxaRankingReference;
const sha = (value) =>
  createHash("sha256").update(JSON.stringify(value)).digest("hex");
const doc = (path) =>
  readFileSync(
    new URL(
      `../../docs/superpowers/specs/2026-12-21-classements/${path}`,
      import.meta.url,
    ),
    "utf8",
  );

test("course : 656 temps de référence identiques à l'annexe K-0", () => {
  const rows = doc("annexe-seuils.md")
    .split("## 4. Course")[1]
    .split("\n")
    .map((line) => line.split("|").map((cell) => Number(cell.trim())))
    .filter((cells) => cells[1] >= 18);
  assert.equal(rows.length, 82);
  let compared = 0;
  for (const [, age, ...values] of rows)
    ["homme", "femme"].forEach((category, c) =>
      EVENTS.running.forEach((event, e) => {
        assert.equal(
          VERSIONS["running-1"].events[event][category][age - 18],
          values[c * 4 + e],
          `${event} ${category} ${age}`,
        );
        compared++;
      }),
    );
  assert.equal(compared, 656);
  for (const event of EVENTS.running)
    for (const category of ["homme", "femme"])
      assert.equal(
        VERSIONS["running-1"].events[event][category].length,
        99 - 18 + 1,
      );
});

test("SBD : paramètres identiques à la version 1 de resultats.json (K-1)", () => {
  const { v1 } = JSON.parse(doc("calibration/resultats.json"));
  const version = VERSIONS["strength-1"];
  for (const [category, sex] of [
    ["homme", "M"],
    ["femme", "F"],
  ]) {
    assert.deepEqual(version.weights[category], v1[sex].domaine);
    EVENTS.strength.forEach((event, j) => {
      const lift = version.events[event][category];
      const column = (knots) => knots.map(([age, f]) => [age, f[j]]);
      assert.deepEqual(lift.curve, v1[sex].curves[j]);
      assert.deepEqual(lift.ageFactor, column(v1[sex].knots));
      assert.deepEqual(lift.chad, column(v1[sex].chadKnots));
    });
  }
});

test("aucune valeur rejetée : ni courbe, ni seuil Chad, ni limite de K-0", () => {
  const { k0 } = JSON.parse(doc("calibration/resultats.json"));
  const version = VERSIONS["strength-1"];
  for (const [category, sex] of [
    ["homme", "M"],
    ["femme", "F"],
  ])
    EVENTS.strength.forEach((event, j) => {
      const lift = version.events[event][category];
      assert.notDeepEqual(lift.curve.slice(0, 3), k0[sex].curves[j]);
      // K-0 gardait un seuil Chad fixe, rejeté de 60 à 74 ans.
      if (!(category === "femme" && event === "bench"))
        assert.ok(lift.chad.at(-1)[1] > k0[sex].chad[j]);
    });
  assert.equal(version.weights.femme[0], 45);
});

test("les versions restent candidates et HYROX n'a aucun référentiel", () => {
  assert.deepEqual(STATES, {
    "running-1": { state: "candidate" },
    "strength-1": { state: "candidate" },
  });
  assert.deepEqual(Object.keys(VERSIONS), Object.keys(STATES));
  for (const [id, version] of Object.entries(VERSIONS)) {
    assert.equal(version.id, id);
    assert.notEqual(version.discipline, "hyrox");
    assert.ok(version.source);
    for (const rule of version.statuses) {
      assert.match(rule.status, /^(confirmed|provisional|to-confirm)$/);
      assert.ok(rule.reason);
      for (const rank of rule.ranks ?? []) assert.ok(RANKS.includes(rank));
    }
  }
});

test("tout est gelé, en profondeur", () => {
  const walk = (value) => {
    if (!value || typeof value !== "object") return;
    assert.ok(Object.isFrozen(value));
    Object.values(value).forEach(walk);
  };
  walk(globalThis.LuxaRankingReference);
  assert.throws(() => {
    VERSIONS["strength-1"].events.squat.homme.curve[0] = 1;
  }, TypeError);
});

// K-2, calculation-engine.md, section 3.3. Un jeu utilisé ne se modifie pas : on
// en ajoute un autre.
test("alertes : valeurs exactes de K-2, séparées des seuils", () => {
  assert.equal(CURRENT_ALERTS, "alerts-1");
  assert.deepEqual(ALERTS, {
    "alerts-1": {
      id: "alerts-1",
      reference: {
        running: 100,
        strength: {
          homme: { squat: 160, bench: 160, deadlift: 150 },
          femme: { squat: 170, bench: 170, deadlift: 160 },
        },
      },
      progress: { percent: 20, days: 90 },
    },
  });
  assert.doesNotMatch(JSON.stringify(VERSIONS), /alert|limits/i);
});

// k3/limites.md : records et limites lus dans le document.
test("limites : valeurs identiques au document, et cohérentes", () => {
  assert.equal(CURRENT_LIMITS, "limits-1");
  assert.deepEqual(Object.keys(LIMITS), ["limits-1"]);
  const { running, strength } = LIMITS["limits-1"];
  const text = doc("k3/limites.md");
  const rowsOf = (title) =>
    text
      .split(`### ${title}\n`)[1]
      .split(/\n#{2,3} /)[0]
      .split("\n")
      .filter((line) => /^\| .*\d/.test(line))
      .map((line) =>
        line
          .split("|")
          .slice(1, -1)
          .map((cell) => cell.trim()),
      );
  const seconds = (time) =>
    time.split(":").reduce((sum, part) => sum * 60 + Number(part), 0);
  for (const [category, title] of [
    ["homme", "Course, hommes"],
    ["femme", "Course, femmes"],
  ]) {
    const rows = rowsOf(title);
    assert.equal(rows.length, 4);
    EVENTS.running.forEach((event, i) => {
      const [, limit, road] = rows[i].map((cell, k) =>
        k ? seconds(cell) : cell,
      );
      assert.deepEqual(running[event][category], { limit, road });
    });
    // Recalcul depuis running-1 : seule source des repères et des limites.
    const best = EVENTS.running.map((event) =>
      Math.min(...VERSIONS["running-1"].events[event][category]),
    );
    assert.deepEqual(
      EVENTS.running.map((event) => running[event][category].road),
      best,
    );
    const [five, ten, half] = best;
    assert.deepEqual(
      EVENTS.running.map((event) => running[event][category].limit),
      [(five * 2 * five) / ten, five * 2, ten * 2.10975, half * 2].map(
        Math.floor,
      ),
    );
  }
  for (const [title, event] of [
    ["Squat", "squat"],
    ["Bench", "bench"],
    ["Deadlift", "deadlift"],
  ])
    for (const [group, category] of [
      ["hommes", "homme"],
      ["femmes", "femme"],
    ]) {
      const rows = rowsOf(`${title}, ${group}`).map((cells) =>
        cells.map((cell) => Number(cell.replace(",", "."))),
      );
      assert.deepEqual(strength[event][category], rows, title);
      // Tous les poids acceptés à la saisie sont couverts, sans jamais baisser.
      assert.equal(rows.at(-1)[0], 300);
      rows.forEach(([weight, record, limit], i) => {
        assert.ok(record <= limit);
        if (i)
          assert.ok(
            weight > rows[i - 1][0] &&
              record >= rows[i - 1][1] &&
              limit >= rows[i - 1][2],
          );
      });
    }
});

// Une version ne se modifie pas : on en publie une autre, sous un autre
// identifiant. Ne jamais remplacer une empreinte pour faire passer ce test.
test("contenu de chaque version figé par son empreinte", () => {
  assert.deepEqual(
    Object.fromEntries(
      Object.entries(VERSIONS).map(([id, version]) => [id, sha(version)]),
    ),
    {
      "running-1":
        "9e400b594e921cde7f97737ed81df7f2242c9258120ea3869a84ad21e7d75a57",
      "strength-1":
        "32e53b43836e22e57c01b1ad9f7adbe2783a873df772e5246dd15501e90a1fd4",
    },
  );
});

// Même règle pour un jeu d'alertes ou de limites déjà utilisé.
test("jeux d'alertes et de limites figés par leur empreinte", () => {
  assert.deepEqual(
    Object.fromEntries(
      Object.entries({ ...ALERTS, ...LIMITS }).map(([id, set]) => [
        id,
        sha(set),
      ]),
    ),
    {
      "alerts-1":
        "14c46468fd23538a7408149872dab20459bf84ec2d34fb91486fa6dd9ca91ce8",
      "limits-1":
        "b2de5dec20f3fdd2455bdc8166625c666a083838d8ee7223a0862d05202a2b6b",
    },
  );
});
