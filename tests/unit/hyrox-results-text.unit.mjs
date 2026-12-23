// Résultats HYROX collés (js/hyrox-race-data.js) : seuls des temps sûrs sont lus.
import { test } from "node:test";
import assert from "node:assert/strict";
import { loadScripts } from "./load-scripts.mjs";

const { luxaHyroxRaceData: Race } = loadScripts("hyrox-race-data");
const LABELS = Array.from(Race.getSnapshot().segments, ({ label }) => label);
const TIMES = LABELS.map((_, index) => 240 + index);
const clock = (seconds) =>
  `00:${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
const RUNS = TIMES.filter((_, index) => index % 2 === 0);
const TOTAL = TIMES.reduce((sum, seconds) => sum + seconds, 300);
const read = (text) => JSON.parse(JSON.stringify(Race.readResults(text)));
const seconds = (result) => Object.values(result.segments);

// Exemple inventé : aucun vrai résultat.
const page = [
  "Name\tExemple, Camille",
  "Rank (M/W)\t120",
  "Workout Result",
  "Split\tTime\tPlace",
  ...LABELS.map(
    (label, index) => `${label}\t${clock(TIMES[index])}\t${index + 10}`,
  ),
  "Roxzone Time\t00:05:00",
  "Run Total\t00:33:20",
  "Best Run Lap\t00:04:00",
  "Penalty\t00:02:00",
  `Overall Time\t${Math.floor(TOTAL / 3600)}:${clock(TOTAL % 3600).slice(3)}`,
  "Splits",
  "Rox In\t00:04:10",
  "SkiErg In\t00:04:30",
  "SkiErg Out\t00:08:41",
].join("\n");

test("une page complète est lue, sans les heures de passage", () => {
  const result = read(page);
  assert.deepEqual(seconds(result), TIMES);
  assert.equal(result.count, 16);
  assert.equal(result.roxzoneSeconds, 300);
  assert.equal(result.runTotalSeconds, 2000);
  assert.equal(result.bestRunSeconds, 240);
  assert.equal(result.penaltySeconds, 120);
  assert.equal(result.totalSeconds, TOTAL);
  assert.equal(result.gapSeconds, 0);
});

test("chaque temps sur la ligne suivante, ou les noms puis les temps", () => {
  assert.deepEqual(seconds(read(page.replaceAll("\t", "\n"))), TIMES);
  const columns = [...LABELS, "Time", ...TIMES.map(clock)].join("\n");
  assert.deepEqual(seconds(read(columns)), TIMES);
  // Une colonne incomplète ne dit plus à qui est chaque temps : rien n'est lu.
  assert.equal(
    read([...LABELS, ...TIMES.slice(1).map(clock)].join("\n")).count,
    0,
  );
});

test("autres noms, sans distance, et temps en minutes", () => {
  const result = read(
    "Run 1 4:05\nSki Erg 4:20\nRun 2 (1 km) 4:10\nRowing 4:40\nFarmer's Carry 1:50\nLunges 5:00\nWall Ball 6:30\nBurpees 5:10",
  );
  assert.equal(result.segments.run1, 245);
  assert.equal(result.segments.skiErg, 260);
  assert.equal(result.segments.run2, 250);
  assert.equal(result.segments.row, 280);
  assert.equal(result.segments.farmersCarry, 110);
  assert.equal(result.segments.sandbagLunges, 300);
  assert.equal(result.segments.wallBalls, 390);
  assert.equal(result.segments.burpees, 310);
  assert.equal(result.count, 8);
});

test("un temps absent reste vide et ne prend pas celui d'à côté", () => {
  const result = read(
    "Running 1 –\n1000m SkiErg 04:20\n50m Sled Push\nInfo\n04:00\nRun 5 km 21:00",
  );
  assert.equal(result.segments.run1, null);
  assert.equal(result.segments.skiErg, 260);
  assert.equal(result.segments.sledPush, null);
  assert.equal(result.segments.run5, null);
  assert.equal(read("Bonjour, rendez-vous à 18:30").count, 0);
  assert.equal(read("").count, 0);
});

test("un temps mal lu se voit à l'écart avec le chrono total", () => {
  assert.ok(read(page.replace(clock(TIMES[3]), "00:14:03")).gapSeconds > 60);
});

test("les valeurs officielles collées sont enregistrées telles quelles", () => {
  const result = Race.readResults(page);
  Race.updateRace(result.segments, result.roxzoneSeconds, result);
  const saved = Race.getSnapshot();
  assert.equal(saved.runTotalSeconds, 2000);
  assert.equal(saved.penaltySeconds, 120);
  // Sans elles, elles sont calculées comme avant.
  Race.updateRace(result.segments, 300);
  assert.equal(
    Race.getSnapshot().runTotalSeconds,
    RUNS.reduce((sum, value) => sum + value, 0),
  );
  assert.equal(Race.getSnapshot().penaltySeconds, 0);
});

test("le tableau « Résumé de la course » du site officiel est lu en entier", () => {
  const result = read(`Point intermédiaire\tTemps\tPlace
Running 1\t00:03:24\t–
1000m SkiErg\t00:04:20\t162
Running 2\t00:06:04\t–
50m Sled Push\t00:04:35\t527
Running 3\t00:05:11\t–
50m Sled Pull\t00:06:08\t459
Running 4\t00:05:23\t–
80m Burpee Broad Jump\t00:08:11\t450
Running 5\t00:05:12\t–
1000m Row\t00:04:38\t113
Running 6\t00:05:10\t–
200m Farmers Carry\t00:02:10\t250
Running 7\t00:05:09\t–
100m Sandbag Lunges\t00:04:56\t213
Running 8\t00:05:44\t–
Wall Balls\t00:08:06\t362
Roxzone Time\t00:08:25\t329
Run Total\t00:41:13\t274
Best Run Lap\t00:05:09\t364`);
  assert.deepEqual(
    seconds(result),
    [
      204, 260, 364, 275, 311, 368, 323, 491, 312, 278, 310, 130, 309, 296, 344,
      486,
    ],
  );
  assert.equal(result.roxzoneSeconds, 505);
  assert.equal(result.runTotalSeconds, 2473);
  assert.equal(result.bestRunSeconds, 309);
  assert.equal(result.totalSeconds, null);
  assert.equal(result.penaltySeconds, null);
  assert.equal(result.gapSeconds, null);
  // Chrono officiel 1:32:36 : 10 s d'arrondis, avec ou sans la pénalité.
  Race.updateRace(result.segments, result.roxzoneSeconds, {
    ...result,
    penaltySeconds: 15,
  });
  const check = Race.checkTotal(5556);
  assert.equal(check.gapSeconds, 10);
  assert.equal(check.runGapSeconds, 4);
  assert.ok(check.gapSeconds <= Race.TOTAL_TOLERANCE);
  assert.ok(Race.checkTotal(5616).gapSeconds > Race.TOTAL_TOLERANCE);
  assert.equal(Race.checkTotal(null).gapSeconds, null);
  Race.updateSegment("run1", null);
  assert.equal(Race.checkTotal(5556).missing, 1);
  assert.equal(Race.checkTotal(5556).gapSeconds, null);
  assert.equal(Race.checkTotal(5556).runGapSeconds, null);
});

test("le reste de la page : pénalité avec son motif et temps total", () => {
  for (const separator of ["\t", "\n"]) {
    const result = read(
      [
        "*Penalty",
        "BBJ (15s)",
        "Info",
        "–",
        "Temps total",
        "Place (H/F)",
        "329",
        "Temps total",
        "01:32:36",
        "Running 1",
        "00:03:24",
      ]
        .join("\n")
        .replace("*Penalty\n", `*Penalty${separator}`)
        .replace("Temps total\n01", `Temps total${separator}01`),
    );
    assert.equal(result.penaltySeconds, 15);
    assert.equal(result.totalSeconds, 5556);
    assert.equal(result.segments.run1, 204);
  }
});
