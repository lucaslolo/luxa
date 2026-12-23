// Lecture d'un fichier de montre et comparaison avec la séance prévue
// (js/run-file.js), sur des courses inventées. Le .zip est testé dans un
// navigateur (tests/run-file.spec.js), qui seul sait le décompresser.
import assert from "node:assert/strict";
import { test } from "node:test";
import { fitFile } from "../run-file-builder.js";
import { loadScripts } from "./load-scripts.mjs";

const { LuxaRunFile } = loadScripts("run-file");
const fileOf = (bytes) => ({
  size: bytes.length,
  arrayBuffer: async () => new Uint8Array(bytes).buffer,
});
const read = async (options) =>
  JSON.parse(JSON.stringify(await LuxaRunFile.read(fileOf(fitFile(options)))));
const compare = (run, item) => ({ ...LuxaRunFile.compare(run, item) });

test("date, durée, distance, cardio, zones et tours", async () => {
  const run = await read({ start: new Date("2026-03-04T17:30:00Z") });
  const { points, ...rest } = run;
  assert.deepEqual(rest, {
    date: "2026-03-04T17:30:00.000Z",
    seconds: 1050,
    paused: 0,
    distance: 3,
    hrAvg: 150,
    hrMax: 165,
    zones: [60, 600, 300, 60, 30],
    watch: { max: null, rest: null, lactate: null, vo2: null },
    laps: [
      { km: 1, seconds: 360, hr: 140 },
      { km: 1, seconds: 350, hr: 150 },
      { km: 1, seconds: 340, hr: 160 },
    ],
  });
  assert.equal(points.length, 211);
});

test("réglages et estimations de la montre, seulement s'ils sont plausibles", async () => {
  const watch = { max: 190, rest: 55, lactate: 172, vo2: 48.5 };
  assert.deepEqual((await read({ watch })).watch, watch);
  const wrong = { max: 0, rest: 0, lactate: 0, vo2: 0 };
  assert.deepEqual((await read({ watch: wrong })).watch, {
    max: null,
    rest: null,
    lactate: null,
    vo2: null,
  });
});

test("autre ordre des octets et champs d'application : même résultat", async () => {
  const start = new Date("2026-03-04T17:30:00Z");
  assert.deepEqual(
    await read({ start, big: true, developer: true }),
    await read({ start }),
  );
});

test("les pauses sont à part, le temps au-dessus du maximum va en zone 5", async () => {
  const run = await read({ pause: 95, zones: [5, 60, 600, 300, 60, 30, 12] });
  assert.equal(run.seconds, 1050);
  assert.equal(run.paused, 95);
  assert.deepEqual(run.zones, [60, 600, 300, 60, 42]);
});

test("fichiers refusés, avec un message pour le membre", async () => {
  const good = fitFile();
  for (const [bytes, message] of [
    [Buffer.from("bonjour, ceci est un texte"), /pas reconnu/],
    [Buffer.alloc(0), /pas reconnu/],
    [good.subarray(0, 400), /incomplet/],
    [fitFile({ sport: 2 }), /pas une course à pied/],
  ])
    await assert.rejects(
      LuxaRunFile.read(fileOf(bytes)),
      (error) => error.readable === true && message.test(error.message),
    );
});

test("footing : l'allure moyenne se compare", async () => {
  const run = await read();
  const item = { key: "run-easy", target: { speed: 10, distance: 4 } };
  assert.deepEqual(compare(run, item), {
    kind: "steady",
    target: 360,
    pace: 350,
    planned: 4,
  });
});

const advise = (run, item, calm) =>
  JSON.parse(JSON.stringify(LuxaRunFile.advise(run, item, calm)));
const easy = { key: "run-easy", target: { speed: 10, distance: 4 } };
const steady = (pace, km = 4) => ({ splits: [{ km, pace, hr: 140 }] });

test("conseils, séance facile : trop vite, bien menée ou plus lente", async () => {
  const zones = [0, 600, 600, 0, 0, 0, 0];
  const fast = advise(await read({ ...steady(320), zones }), easy).tips;
  assert.equal(fast.length, 1);
  assert.match(fast[0], /Trop vite.*40 s\/km de trop.*6:00\/km/);
  const calm = advise(await read({ ...steady(320), zones }), easy, true).tips;
  assert.match(calm[0], /plage facile/);
  for (const pace of [355, 365, 420]) {
    const { tips } = advise(await read({ ...steady(pace), zones }), easy);
    assert.deepEqual(tips, [
      "Séance facile bien menée : garde la même allure la prochaine fois.",
    ]);
  }
  const high = advise(await read({ ...steady(360), zones }), easy, false).tips;
  assert.match(high[0], /cœur trop haut/);
  assert.equal(high.length, 1);
});

test("conseils, séance facile : fin trop rapide, ralentissement, cœur qui monte", async () => {
  const item = { key: "run-easy", target: { speed: 10 } };
  const tipsOf = async (splits) =>
    advise(await read({ splits, zones: [0, 900, 0, 0, 0, 0, 0] }), item).tips;
  const end = await tipsOf([
    { km: 5, pace: 365, hr: 140 },
    { km: 1, pace: 280, hr: 165 },
  ]);
  assert.match(end.join(), /Dernier kilomètre à 4:40\/km/);
  const slower = await tipsOf([
    { km: 3, pace: 350, hr: 140 },
    { km: 3, pace: 385, hr: 140 },
  ]);
  assert.match(slower.join(), /Tu as ralenti : 5:50\/km.*6:25\/km/);
  const drift = await tipsOf([
    { km: 4, pace: 360, hr: 140 },
    { km: 4, pace: 360, hr: 160 },
  ]);
  assert.match(drift.join(), /Ton cœur est monté/);
});

test("conseils, séance facile : distance trop courte ou trop longue", async () => {
  const zones = [0, 900, 0, 0, 0, 0, 0];
  const short = advise(await read({ ...steady(360, 3), zones }), easy).tips;
  assert.match(short.join(), /Il manque 1 km/);
  const long = advise(await read({ ...steady(360, 6), zones }), easy).tips;
  assert.match(long.join(), /2 km de plus que prévu/);
});

// Échauffement, puis 1 km à chaque allure avec 400 m de trot entre les deux.
const intervals = (...paces) => ({
  splits: [
    { km: 2, pace: 380, hr: 130 },
    ...paces.flatMap((pace) => [
      { km: 1, pace, hr: 170 },
      { km: 0.4, pace: 430, hr: 150 },
    ]),
  ],
});

test("conseils, fractions : chaque effort est retrouvé et jugé", async () => {
  const item = { key: "run-quality", target: { speed: 3600 / 260 } };
  const on = async (...paces) => advise(await read(intervals(...paces)), item);
  const held = await on(260, 262, 259);
  assert.equal(held.parts.length, 3);
  held.parts.forEach(({ km, pace }) => {
    assert.ok(Math.abs(km - 1) < 0.08, String(km));
    assert.ok(Math.abs(pace - 260) < 8, String(pace));
  });
  assert.match(held.tips[0], /bien tenue/);
  assert.match((await on(235, 236, 235)).tips[0], /^Trop vite/);
  assert.match((await on(280, 279, 280)).tips[0], /^Plus lent que prévu/);
  assert.match((await on(240, 262, 280)).tips[0], /^Parti trop vite/);
  const five = { ...item, label: "VMA · 5 × 1000 m" };
  const missing = advise(await read(intervals(260, 260, 260)), five).tips;
  assert.match(missing[0], /^3 fractions trouvées .* sur 5\./);
  // Rien à l'allure prévue : l'échauffement et l'allure sont rappelés.
  const none = advise(await read(steady(380)), item);
  assert.equal(none.parts.length, 0);
  assert.match(none.tips[0], /presque pas couru/);
  // Les 200 m du rappel d'allure ne se jugent pas.
  const tuneup = { ...item, key: "run-tuneup" };
  assert.deepEqual(advise(await read(intervals(260)), tuneup).tips, []);
});

test("conseils, test : départ trop rapide, réserve ou allure régulière", async () => {
  const item = { key: "run-test", target: { speed: 12, race: 5 } };
  const on = async (first, second) =>
    advise(
      await read({
        splits: [
          { km: 2.5, pace: first, hr: 170 },
          { km: 2.6, pace: second, hr: 180 },
        ],
      }),
      item,
    ).tips[0];
  assert.match(await on(280, 310), /^Parti trop vite/);
  assert.match(await on(310, 280), /réserve/);
  assert.match(await on(300, 300), /régulière/);
});

test("test chronométré : les kilomètres les plus rapides d'affilée", async () => {
  const run = await read({
    splits: [
      { km: 1, pace: 400, hr: 130 },
      { km: 5, pace: 300, hr: 170 },
      { km: 1, pace: 400, hr: 140 },
    ],
  });
  const item = { key: "run-test", target: { speed: 12, race: 5 } };
  const { seconds, pace, kind } = compare(run, item);
  assert.equal(kind, "race");
  assert.equal(seconds, 1500);
  assert.equal(pace, 300);
  const long = { key: "run-test", target: { speed: 12, race: 10 } };
  assert.equal(compare(run, long).pace, null);
});

test("fractions : distance courue à l'allure prévue, sans allure moyenne", async () => {
  const run = await read({
    splits: [
      { km: 2, pace: 380, hr: 130 },
      { km: 1, pace: 260, hr: 170 },
      { km: 1, pace: 420, hr: 150 },
      { km: 1, pace: 260, hr: 175 },
    ],
  });
  const item = { key: "run-quality", target: { speed: 3600 / 262 } };
  const { kind, pace, km } = compare(run, item);
  assert.equal(kind, "partial");
  assert.equal(pace, null);
  assert.ok(km >= 1.8 && km <= 2.1, String(km));
});
