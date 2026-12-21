// K-1, étape 1 : archive OpenPowerlifting -> extrait sans nom (hors du dépôt).
// Usage : node extraire.mjs <archive.zip> <extrait.csv>
// Garde toutes les lignes SBD raw exploitables ; les filtres de calibration sont
// appliqués ensuite, dans commun.mjs, pour pouvoir en mesurer l'effet.
import crypto from "node:crypto";
import fs from "node:fs";
import readline from "node:readline";
import { Readable } from "node:stream";
import zlib from "node:zlib";
import { readChecked, SHA, zipEntry } from "./commun.mjs";

const [zipPath, out] = process.argv.slice(2);
const zip = readChecked(zipPath, SHA.openpowerlifting);

function* chunks(buffer, size = 1 << 20) {
  for (let i = 0; i < buffer.length; i += size)
    yield buffer.subarray(i, i + size);
}

const lines = readline.createInterface({
  input: Readable.from(chunks(zipEntry(zip, ".csv"))).pipe(
    zlib.createInflateRaw(),
  ),
  crlfDelay: Infinity,
});
const ids = new Map();
const rows = [
  "id,sexe,date,age,poids,squat,bench,deadlift,testee,homologuee,novice",
];
const count = {
  lignes: 0,
  malformees: 0,
  sbdRaw: 0,
  sansPlace: 0,
  sansMesure: 0,
  retenues: 0,
};
let head = null;
for await (const line of lines) {
  const cells = line.split(",");
  if (!head) {
    head = Object.fromEntries(cells.map((name, i) => [name, i]));
    continue;
  }
  count.lignes++;
  if (cells.length !== Object.keys(head).length) {
    count.malformees++;
    continue;
  }
  const get = (name) => cells[head[name]];
  if (get("Event") !== "SBD" || get("Equipment") !== "Raw") continue;
  if (get("Sex") !== "M" && get("Sex") !== "F") continue;
  count.sbdRaw++;
  if (!/^\d+$/.test(get("Place")) && get("Place") !== "G") {
    count.sansPlace++;
    continue;
  }
  const lifts = ["Best3SquatKg", "Best3BenchKg", "Best3DeadliftKg"].map(
    (k) => +get(k),
  );
  if (
    !lifts.every((v) => v > 0) ||
    !(+get("BodyweightKg") > 30) ||
    !(+get("Age") > 0)
  ) {
    count.sansMesure++;
    continue;
  }
  const key = `${get("Name")}|${get("Sex")}`;
  if (!ids.has(key)) ids.set(key, ids.size + 1);
  count.retenues++;
  rows.push(
    [
      ids.get(key),
      get("Sex"),
      get("Date"),
      +get("Age"),
      +get("BodyweightKg"),
      ...lifts,
      get("Tested") === "Yes" ? 1 : 0,
      get("Sanctioned") === "Yes" ? 1 : 0,
      /novice/i.test(get("Division")) ? 1 : 0,
    ].join(","),
  );
}
const text = rows.join("\n") + "\n";
fs.writeFileSync(out, text);
console.log(
  JSON.stringify({
    ...count,
    sha256: crypto.createHash("sha256").update(text).digest("hex"),
  }),
);
