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
    laps: [
      { km: 1, seconds: 360, hr: 140 },
      { km: 1, seconds: 350, hr: 150 },
      { km: 1, seconds: 340, hr: 160 },
    ],
  });
  assert.equal(points.length, 211);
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
