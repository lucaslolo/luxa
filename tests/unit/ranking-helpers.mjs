// Outils des tests du moteur des classements. Les deux scripts sont importés
// comme le fera le serveur : pour leur effet, puis lus sur globalThis.
import "../../js/ranking-reference.js";
import "../../js/ranking-engine.js";

export const Reference = globalThis.LuxaRankingReference;
export const Engine = globalThis.LuxaRankingEngine;

// Même référentiel, avec d'autres états, versions ou alertes. Sert à tester ce
// qui n'existe pas encore : une version officielle, une version 2.
export const engineWith = (changes) =>
  Engine.withReference({ ...Reference, ...changes });
const published = {
  state: "official",
  officialFrom: "2025-01-01T00:00:00Z",
};
export const OFFICIAL = { "running-1": published, "strength-1": published };

const RUN_CONDITIONS = {
  rules: 1,
  surface: "road",
  fullDistance: true,
  elapsedTime: true,
  downhill: false,
};
const LIFT_CONDITIONS = {
  rules: 1,
  reps: 1,
  bar: "straight",
  gear: "raw",
  fullRange: true,
  assisted: false,
};

let counter = 0;
const row = (values) => {
  counter++;
  const at = new Date(Date.UTC(2026, 0, 1, 0, counter)).toISOString();
  return {
    id: `id-${String(counter).padStart(6, "0")}`,
    noted_at: at,
    recorded_at: at,
    ...values,
  };
};

export const run = (event, seconds, values = {}) =>
  row({
    discipline: "running",
    event,
    category: "homme",
    performed_on: "2026-01-01",
    age: 30,
    body_weight_kg: null,
    load_kg: null,
    seconds,
    context: null,
    division: null,
    ...values,
    conditions: { ...RUN_CONDITIONS, ...values.conditions },
  });
export const lift = (event, load, values = {}) =>
  row({
    discipline: "strength",
    event,
    category: "homme",
    performed_on: "2026-01-01",
    age: 25,
    body_weight_kg: 80,
    load_kg: load,
    seconds: null,
    context: null,
    division: null,
    ...values,
    conditions: { ...LIFT_CONDITIONS, ...values.conditions },
  });
export const station = (event, seconds, values = {}) =>
  row({
    discipline: "hyrox",
    event,
    category: "homme",
    performed_on: "2026-01-01",
    age: 30,
    body_weight_kg: null,
    load_kg: null,
    seconds,
    context: "isolated",
    division: "open",
    ...values,
    conditions: {
      rules: 1,
      season: "2026",
      fullStation: true,
      ...values.conditions,
    },
  });
export const choice = (kind, value, values = {}) =>
  row({ kind, value, discipline: null, performance_id: null, ...values });

export const category = (name, values) =>
  choice("category", { category: name }, values);
export const distances = (events, values) =>
  choice("distances", { events }, values);
export const version = (id, state = "candidate", values = {}) =>
  choice(
    "version",
    { version: id, state },
    { discipline: Reference.VERSIONS[id]?.discipline ?? "strength", ...values },
  );
export const confirmation = (performance, values) =>
  choice(
    "confirmation",
    { alerts: ["reference"], settings: "alerts-1" },
    { performance_id: performance.id, ...values },
  );
export const withdrawal = (performance, value = { reason: "error" }, values) =>
  choice("withdrawal", value, { performance_id: performance.id, ...values });

// Faits d'un membre : catégorie et version choisies avant ses performances.
export const strengthFacts = (performances, choices = [], state) => ({
  performances,
  choices: [
    category("homme", { recorded_at: "2025-01-01T00:00:00Z" }),
    version("strength-1", state, { recorded_at: "2025-01-01T00:00:01Z" }),
    ...choices,
  ],
});
export const runningFacts = (events, performances, choices = [], state) => ({
  performances,
  choices: [
    category("homme", { recorded_at: "2025-01-01T00:00:00Z" }),
    distances(events, { recorded_at: "2025-01-01T00:00:01Z" }),
    version("running-1", state, { recorded_at: "2025-01-01T00:00:02Z" }),
    ...choices,
  ],
});

export const floor2 = (value) => Math.floor(value * 100 + 1e-9) / 100;
export const seconds = (text) =>
  text.split(":").reduce((sum, part) => sum * 60 + Number(part), 0);
