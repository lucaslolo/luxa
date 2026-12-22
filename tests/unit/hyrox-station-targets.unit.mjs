// Temps estimés des stations HYROX (js/hyrox-race-data.js), qui fixent les
// sous-badges : la même répartition que le programme (js/hyrox-program.js).
import { readFileSync } from "node:fs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { loadScripts } from "./load-scripts.mjs";

const { luxaHyroxRaceData: Race } = loadScripts("hyrox-race-data");
const source = readFileSync(
  new URL("../../js/hyrox-program.js", import.meta.url),
  "utf8",
);
const [, table] = source.match(/const STATIONS = (\{.*?\n {2}\});/s);
const [share] = source.match(/function stationShare\(.*?\n {2}\}/s);
const programShare = new Function(
  `const STATIONS = ${table};
   const STATION_KEYS = Object.keys(STATIONS);
   const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
   ${share}
   return stationShare;`,
)();

test("même répartition que le programme HYROX, à tous les chronos", () => {
  for (const total of [3420, 3720, 4320, 5100, 6000, 6900, 7800]) {
    const { stations, runShare, roxShare } = programShare(total);
    const targets = Race.stationTargets(total);
    assert.deepEqual(Object.keys(targets), Object.keys(stations));
    for (const [key, part] of Object.entries(stations))
      assert.ok(
        Math.abs(targets[key] - total * (1 - runShare - roxShare) * part) <= 1,
        `${key}, ${total}`,
      );
  }
});

test("un chrono plus rapide demande un temps plus rapide à chaque station", () => {
  const totals = [6900, 6000, 5100, 4320, 3720, 3420].map(Race.stationTargets);
  for (const key of Object.keys(totals[0]))
    totals
      .slice(1)
      .forEach((targets, index) =>
        assert.ok(targets[key] < totals[index][key], key),
      );
});
