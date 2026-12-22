import assert from "node:assert/strict";
import { test } from "node:test";
import { loadScripts } from "./load-scripts.mjs";

// Plages cardio (js/heart-rate.js). Toutes les valeurs sont inventées.
const LOG = "luxa-fit-training-log-v1";
const plain = (value) => JSON.parse(JSON.stringify(value));

function setup({
  vitals = [],
  acks = { "cardio-oui": "2027-01-02T09:00:00.000Z" },
  limitations = [],
} = {}) {
  const window = loadScripts("training-log", "heart-rate");
  window.localStorage.setItem(
    LOG,
    JSON.stringify({
      format: 3,
      sessions: [],
      starts: {},
      programs: {},
      acks,
      vitals: vitals.map(
        ([kind, value, source = "test", unit = "bpm"], index) => {
          const at = `2027-01-01T09:00:0${index}.000Z`;
          return {
            id: `${kind}|${at}`,
            kind,
            value,
            unit,
            on: "2027-01-01",
            source,
            at,
          };
        },
      ),
    }),
  );
  window.LuxaAthleteProfile = { load: () => ({ profile: { limitations } }) };
  return window.LuxaHeartRate;
}
const KNOWN = [
  ["fcmax", 190],
  ["fcrepos", 50],
];
const item = (key, kind = "run") => ({ key, kind });

test("réserve cardiaque : 60 à 70 % en facile, 80 à 90 % au seuil", () => {
  assert.deepEqual(plain(setup({ vitals: KNOWN }).ranges()), {
    easy: { low: 134, high: 148 },
    threshold: { low: 162, high: 176 },
  });
});

test("un seuil mesuré en bpm passe avant la réserve", () => {
  const ranges = setup({
    vitals: [...KNOWN, ["sv1", 152], ["sv2", 174]],
  }).ranges();
  assert.deepEqual(plain(ranges), {
    easy: { low: 134, high: 152 },
    threshold: { low: 165, high: 174 },
  });
  assert.deepEqual(plain(setup({ vitals: [["sv1", 150]] }).ranges().easy), {
    low: null,
    high: 150,
  });
  // Une allure n'est pas une fréquence cardiaque.
  assert.equal(
    setup({ vitals: [["sv1", 300, "test", "min/km"]] }).ranges().easy,
    null,
  );
});

test("aucune plage : valeur estimée, manquante, incohérente ou problème cardiaque", () => {
  for (const options of [
    {
      vitals: [
        ["fcmax", 190, "estimation"],
        ["fcrepos", 50],
      ],
    },
    { vitals: [["fcmax", 190]] },
    {
      vitals: [
        ["fcmax", 120],
        ["fcrepos", 100],
      ],
    },
    { vitals: KNOWN, limitations: ["cardio"] },
  ])
    assert.deepEqual(plain(setup(options).ranges()), {
      easy: null,
      threshold: null,
    });
});

test("choix : désactivé au départ, la réponse la plus récente compte", () => {
  const yes = "2027-01-02T09:00:00.000Z";
  const no = "2027-01-03T09:00:00.000Z";
  assert.equal(setup({ acks: {} }).isOn(), false);
  assert.equal(setup({ acks: { "cardio-oui": yes } }).isOn(), true);
  assert.equal(
    setup({ acks: { "cardio-oui": yes, "cardio-non": no } }).isOn(),
    false,
  );
  assert.equal(
    setup({ acks: { "cardio-oui": no, "cardio-non": yes } }).isOn(),
    true,
  );
  assert.equal(
    setup({ acks: {}, vitals: KNOWN }).advice([item("run-easy")]),
    null,
  );
});

test("consigne selon la séance", () => {
  const heart = setup({ vitals: KNOWN });
  for (const key of [
    "run-easy",
    "run-long-easy",
    "run-long-race",
    "hyrox-long-easy",
    "hyrox-recovery-easy",
    "hybrid-long-easy",
  ])
    assert.match(heart.advice([item(key)]), /134 à 148 bpm/, key);
  assert.match(heart.advice([item("easy-run", "check")]), /134 à 148 bpm/);
  for (const key of ["run-tempo", "hybrid-threshold"])
    assert.match(heart.advice([item(key)]), /162 à 176 bpm/, key);
  for (const key of [
    "run-quality",
    "run-tuneup",
    "hybrid-vma",
    "hyrox-run-race",
  ])
    assert.match(heart.advice([item(key)]), /suis l'allure/, key);
  for (const entry of [
    item("run-test"),
    item("easy-walk", "check"),
    item("squat", "strength"),
  ])
    assert.equal(heart.advice([entry]), null);
});

test("après la course : moyenne comparée, FC max dépassée signalée", () => {
  const heart = setup({ vitals: KNOWN });
  assert.match(
    heart.review({ hrAvg: 160, hrMax: 180 }, true).text,
    /trop haut/,
  );
  assert.equal(heart.review({ hrAvg: 160, hrMax: 180 }, true).calm, false);
  assert.equal(heart.review({ hrAvg: 140, hrMax: 180 }, true).calm, true);
  assert.match(
    heart.review({ hrAvg: 140, hrMax: 180 }, true).text,
    /plage tenue/,
  );
  assert.match(heart.review({ hrAvg: 120, hrMax: 180 }, true).text, /plus bas/);
  assert.match(
    heart.review({ hrAvg: 160, hrMax: 195 }, false).text,
    /^Tu es monté à 195 bpm/,
  );
  assert.deepEqual(plain(heart.review({ hrAvg: 160, hrMax: 180 }, false)), {
    calm: null,
    text: "",
  });
});
