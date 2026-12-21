// Journal format 4 (lot P-J) : liste `adaptations`, réponse en vigueur et
// conflits. Conception : docs/superpowers/specs/2026-12-17-physique-v2/conception.md, § 11.
import { test } from "node:test";
import assert from "node:assert/strict";
import { loadScripts } from "./load-scripts.mjs";

const KEY = "luxa-fit-training-log-v1";
const copy = (value) => JSON.parse(JSON.stringify(value));
const setup = (data) => {
  const window = loadScripts("training-log");
  if (data) window.localStorage.setItem(KEY, JSON.stringify(data));
  const stored = () => JSON.parse(window.localStorage.getItem(KEY));
  return { window, Log: window.LuxaTrainingLog, stored };
};

const proposal = (extra = {}) => ({
  id: "physique|bloc-1|load|bench|s-12",
  program: "physique",
  plan: "bloc-1",
  kind: "load",
  target: "bench",
  from: 80,
  to: 82.5,
  reason: "Tu as réussi toutes tes séries : +2,5 kg au développé couché.",
  on: "2027-01-10",
  effective: "semaine 3",
  ...extra,
});
const answered = (answer, at, extra = {}) => ({
  ...proposal(extra),
  answer,
  at,
});

const FORMAT3 = {
  format: 3,
  sessions: [
    {
      id: "physique|bloc-1|0|0",
      program: "physique",
      plan: "bloc-1",
      week: 0,
      day: 0,
      title: "Jour 1",
      date: "2027-01-04T10:00:00.000Z",
      items: [
        {
          key: "bench",
          label: "Développé couché",
          kind: "strength",
          done: true,
          target: { sets: 3, reps: 8 },
          actual: {},
        },
      ],
    },
  ],
  starts: {},
  programs: {
    sbd: {
      since: "2026-12-01",
      settings: { rank: "or" },
      light: ["2026-12-15"],
      progress: {
        answered: "bloc-0",
        lifts: { squat: { kg: 2.5, at: "2026-12-20T10:00:00.000Z" } },
      },
    },
  },
};

test("le code écrit le format 4", () => {
  const { Log } = setup();
  assert.equal(Log.FORMAT, 4);
  assert.deepEqual(copy(Log.ADAPTATION_KINDS), [
    "load",
    "sets",
    "exercise",
    "volume",
    "priorities",
    "rank",
    "schedule",
  ]);
});

test("journal de format 3 relu tel quel : adaptations vides, rien de transformé", () => {
  const { Log, stored } = setup(FORMAT3);
  assert.deepEqual(copy(Log.adaptations()), []);
  // Une écriture quelconque passe le journal en format 4 sans rien changer d'autre.
  Log.addVital({
    kind: "fcmax",
    value: 190,
    unit: "bpm",
    on: "2027-01-05",
    source: "test",
  });
  const after = stored();
  assert.equal(after.format, 4);
  assert.deepEqual(after.sessions, FORMAT3.sessions);
  assert.deepEqual(after.programs, FORMAT3.programs);
  // progress et light ne sont pas convertis en adaptations.
  assert.equal(after.adaptations, undefined);
});

test("migration idempotente : relire et réécrire ne change plus rien", () => {
  const { Log, window } = setup(FORMAT3);
  Log.answerAdaptation({ ...proposal(), answer: "accepted" });
  const once = window.localStorage.getItem(KEY);
  // Réécriture sans changement du contenu des adaptations.
  Log.addVital({
    kind: "fcmax",
    value: 190,
    unit: "bpm",
    on: "2027-01-05",
    source: "test",
  });
  Log.removeVital(Log.vitals()[0].id);
  assert.equal(window.localStorage.getItem(KEY), once);
});

test("réponse enregistrée : immuable, relue en copie, jamais en double", () => {
  const { Log, stored } = setup();
  const saved = Log.answerAdaptation({ ...proposal(), answer: "declined" });
  assert.equal(saved.answer, "declined");
  assert.ok(saved.at);
  const list = Log.adaptations("physique");
  list[0].to = 999;
  assert.equal(Log.adaptations("physique")[0].to, 82.5);
  assert.deepEqual(stored().adaptations, [copy(saved)]);
  assert.deepEqual(copy(Log.adaptations("sbd")), []);
  assert.equal(Log.adaptations("physique", "bloc-2").length, 0);
});

test("entrée invalide ignorée à la lecture, jamais enregistrée", () => {
  const valid = answered("accepted", "2027-01-10T10:00:00.000Z");
  const { Log } = setup({
    format: 4,
    sessions: [],
    adaptations: [
      valid,
      { ...valid, kind: "magie" },
      { ...valid, program: "inconnu" },
      { ...valid, answer: "peut-être" },
      { ...valid, reason: "x".repeat(241) },
      { ...valid, from: { kg: 80 } },
      { ...valid, to: ["a".repeat(41)] },
      { ...valid, at: "jamais" },
      { ...valid, id: "" },
      null,
      "texte",
    ],
  });
  assert.deepEqual(copy(Log.adaptations()), [valid]);
  assert.equal(Log.answerAdaptation({ ...proposal(), answer: "oui" }), null);
  assert.equal(Log.adaptations().length, 1);
});

test("valeurs : nombre, texte ou liste de textes (priorités)", () => {
  const { Log } = setup();
  const priorities = Log.answerAdaptation({
    ...proposal({
      id: "physique|bloc-2|priorities|program|bloc-2",
      kind: "priorities",
      target: "program",
      from: ["chest"],
      to: ["quads", "glutes"],
    }),
    answer: "accepted",
  });
  assert.deepEqual(copy(priorities.to), ["quads", "glutes"]);
  const rank = Log.answerAdaptation({
    ...proposal({
      id: "r",
      kind: "rank",
      target: "program",
      from: "bronze",
      to: "argent",
    }),
    answer: "accepted",
  });
  assert.equal(rank.to, "argent");
});

test("S1 : même réponse sur deux appareils, aucune question", () => {
  const { Log } = setup({
    format: 4,
    sessions: [],
    adaptations: [
      answered("accepted", "2027-01-10T10:00:00.000Z"),
      answered("accepted", "2027-01-10T18:00:00.000Z"),
    ],
  });
  const status = Log.adaptationStatus(proposal().id);
  assert.equal(status.answer, "accepted");
  assert.equal(status.value, 82.5);
  assert.equal(status.conflict, false);
  assert.equal(status.entries.length, 2);
});

test("S2 : réponses différentes, conflit, valeur la moins exigeante en attendant", () => {
  const conflict = (extra) =>
    setup({
      format: 4,
      sessions: [],
      adaptations: [
        answered("accepted", "2027-01-10T10:00:00.000Z", extra),
        answered("declined", "2027-01-10T18:00:00.000Z", extra),
      ],
    }).Log.adaptationStatus(extra?.id ?? proposal().id);
  // Hausse de charge : la plus basse (refus) en attendant.
  const up = conflict();
  assert.equal(up.conflict, true);
  assert.equal(up.answer, null);
  assert.equal(up.value, 80);
  // Baisse de charge : la plus basse (acceptation).
  assert.equal(conflict({ from: 80, to: 74 }).value, 74);
  // Séries : la plus basse.
  assert.equal(conflict({ id: "s", kind: "sets", from: 4, to: 3 }).value, 3);
  // Calendrier : l'allègement.
  assert.equal(
    conflict({
      id: "c",
      kind: "schedule",
      target: "program",
      from: "normale",
      to: "allegee",
    }).value,
    "allegee",
  );
  // Exercice, priorités, rang : programme inchangé.
  assert.equal(
    conflict({
      id: "e",
      kind: "exercise",
      from: "back-squat",
      to: "goblet-squat",
    }).value,
    "back-squat",
  );
  assert.deepEqual(
    copy(
      conflict({
        id: "p",
        kind: "priorities",
        target: "program",
        from: ["chest"],
        to: ["back"],
      }),
    ).value,
    ["chest"],
  );
});

test("conflit tranché par le membre (resolves), puis de nouveau en conflit", () => {
  const base = [
    answered("accepted", "2027-01-10T10:00:00.000Z"),
    answered("declined", "2027-01-10T18:00:00.000Z"),
  ];
  const choice = (answer, at) => ({
    ...answered(answer, at),
    id: `${proposal().id}|choix`,
    resolves: proposal().id,
  });
  const resolved = setup({
    format: 4,
    sessions: [],
    adaptations: [...base, choice("accepted", "2027-01-11T08:00:00.000Z")],
  }).Log.adaptationStatus(proposal().id);
  assert.equal(resolved.conflict, false);
  assert.equal(resolved.answer, "accepted");
  assert.equal(resolved.value, 82.5);
  assert.equal(resolved.choices.length, 1);
  // Deux appareils tranchent aussi différemment : le conflit revient.
  const again = setup({
    format: 4,
    sessions: [],
    adaptations: [
      ...base,
      choice("accepted", "2027-01-11T08:00:00.000Z"),
      choice("declined", "2027-01-11T09:00:00.000Z"),
    ],
  }).Log.adaptationStatus(proposal().id);
  assert.equal(again.conflict, true);
  assert.equal(again.value, 80);
  // Toutes les entrées restent dans l'historique.
  assert.equal(again.entries.length + again.choices.length, 4);
});

test("S6 : l'heure des appareils ne change jamais la réponse en vigueur", () => {
  const forward = setup({
    format: 4,
    sessions: [],
    adaptations: [
      answered("accepted", "2027-01-10T10:00:00.000Z"),
      answered("declined", "2027-01-10T18:00:00.000Z"),
    ],
  }).Log.adaptationStatus(proposal().id);
  const backward = setup({
    format: 4,
    sessions: [],
    adaptations: [
      answered("declined", "2026-01-01T00:00:00.000Z"),
      answered("accepted", "2030-01-01T00:00:00.000Z"),
    ],
  }).Log.adaptationStatus(proposal().id);
  assert.equal(forward.conflict, backward.conflict);
  assert.equal(forward.value, backward.value);
});

test("S4 : adaptation acceptée dépassée, gardée mais non appliquée", () => {
  const { Log } = setup({
    format: 4,
    sessions: [],
    adaptations: [
      answered("accepted", "2027-01-10T10:00:00.000Z", {
        id: "physique|bloc-1|load|bench|s-12",
        from: 80,
        to: 74,
      }),
      answered("accepted", "2027-01-11T10:00:00.000Z", {
        id: "physique|bloc-1|load|bench|s-13",
        from: 80,
        to: 74,
        on: "2027-01-11",
      }),
    ],
  });
  const [first, second] = Log.adaptations("physique");
  let current = 80;
  assert.equal(Log.isOutdatedAdaptation(first, current), false);
  current = first.to;
  // La seconde baisse part de 80 : elle est dépassée, les deux ne se cumulent pas.
  assert.equal(Log.isOutdatedAdaptation(second, current), true);
  assert.equal(current, 74);
  assert.equal(Log.adaptations().length, 2);
  // Une réponse refusée n'est jamais « dépassée » : elle ne s'applique pas.
  assert.equal(
    Log.isOutdatedAdaptation({ ...second, answer: "declined" }, 74),
    false,
  );
});

test("S8 : même proposition, deux contenus : gardés, conflit si réponses différentes, signalé", () => {
  const warnings = [];
  const { Log } = setup({
    format: 4,
    sessions: [],
    adaptations: [
      answered("accepted", "2027-01-10T10:00:00.000Z"),
      answered("declined", "2027-01-10T18:00:00.000Z", { to: 85 }),
    ],
  });
  const original = console.warn;
  console.warn = (...args) => warnings.push(args.join(" "));
  try {
    const status = Log.adaptationStatus(proposal().id);
    assert.equal(status.entries.length, 2);
    assert.equal(status.conflict, true);
  } finally {
    console.warn = original;
  }
  assert.equal(warnings.length, 1);
  // Aucune donnée personnelle dans le message.
  assert.ok(!/bench|80|85|physique/.test(warnings[0]));
});

test("sans réponse : rien n'est appliqué", () => {
  const { Log } = setup();
  assert.deepEqual(copy(Log.adaptationStatus("inconnue")), {
    answer: null,
    value: null,
    conflict: false,
    entries: [],
    choices: [],
  });
});

test("un journal de format plus récent n'est jamais réécrit", () => {
  const { Log, window } = setup({ format: 5, sessions: [], adaptations: [] });
  const before = window.localStorage.getItem(KEY);
  assert.throws(
    () => Log.answerAdaptation({ ...proposal(), answer: "accepted" }),
    /recharge la page/,
  );
  assert.equal(window.localStorage.getItem(KEY), before);
});
