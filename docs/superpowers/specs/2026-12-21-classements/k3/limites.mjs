// K-3 : charges SBD « raw » les plus lourdes jamais enregistrées, par sexe,
// mouvement et poids de corps. Source des limites SBD de limits-1.
// Usage : node limites.mjs <archive OpenPowerlifting.zip>
// L'archive (hors du dépôt) est contrôlée par son empreinte, comme en K-1.
// Chaque ligne affichée : [poids de corps maximal, record, limite].
import readline from "node:readline";
import { Readable } from "node:stream";
import zlib from "node:zlib";
import { readChecked, SHA, zipEntry } from "../calibration/commun.mjs";

const zip = readChecked(process.argv[2], SHA.openpowerlifting);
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

const LIFTS = {
  squat: "Best3SquatKg",
  bench: "Best3BenchKg",
  deadlift: "Best3DeadliftKg",
};
const CATEGORIES = { M: "homme", F: "femme" };
const STEP = 10;
const FIRST = { homme: 50, femme: 40 }; // sous le premier poids évalué
const LAST = 300; // poids de corps maximal accepté à la saisie

// Meilleure charge réussie par tranche de 10 kg : (60, 70] est notée 70.
const best = {};
let head = null;
for await (const line of lines) {
  const cells = line.split(",");
  if (!head) {
    head = Object.fromEntries(cells.map((name, i) => [name, i]));
    continue;
  }
  if (cells.length !== Object.keys(head).length) continue;
  const get = (name) => cells[head[name]];
  const category = CATEGORIES[get("Sex")];
  const weight = Number(get("BodyweightKg"));
  if (!category || get("Equipment") !== "Raw" || !(weight > 0)) continue;
  const bracket = Math.ceil(weight / STEP) * STEP;
  for (const [event, column] of Object.entries(LIFTS)) {
    const load = Number(get(column)); // négatif : essai manqué
    if (!(load > 0)) continue;
    const found = ((best[category] ??= {})[event] ??= {});
    found[bracket] = Math.max(found[bracket] ?? 0, load);
  }
}

// Une charge soulevée plus léger reste possible plus lourd : maximum cumulé.
// Demi-kilo supérieur : une charge convertie depuis des livres reste acceptée.
const table = {};
for (const category of Object.values(CATEGORIES))
  for (const event of Object.keys(LIFTS)) {
    const upTo = (weight) =>
      Math.ceil(
        Math.max(
          ...Object.entries(best[category][event])
            .filter(([bracket]) => Number(bracket) <= weight)
            .map(([, load]) => load),
        ) * 2,
      ) / 2;
    const rows = [];
    for (let weight = FIRST[category]; weight <= LAST; weight += STEP) {
      const row = [weight, upTo(weight), upTo(weight + STEP)];
      const previous = rows.at(-1);
      if (previous && previous[1] === row[1] && previous[2] === row[2])
        previous[0] = weight;
      else rows.push(row);
    }
    (table[event] ??= {})[category] = rows;
  }
console.log(JSON.stringify(table));
