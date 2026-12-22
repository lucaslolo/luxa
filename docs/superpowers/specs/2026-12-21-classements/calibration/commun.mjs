// K-1 : filtres, formules et lectures communs. Aucune dépendance.
import crypto from "node:crypto";
import fs from "node:fs";
import zlib from "node:zlib";

export const SHA = {
  openpowerlifting:
    "1e158f9ba6c2840cc7ac432c6d28d603c32d5a775e12da625681651409d526f2",
  extrait: "5174081bbcafeeea004b3d870e506d864285047e659b3ae3f22bbc0e0267c6e3",
  courseHommes:
    "f9fc6cdc202194dccf730c352d49c025f7466e50049a54224535ece3b956099e",
  courseFemmes:
    "3dd4fc6ccba593019066dece02ddda3a8b264c76f338476a6cf6c40917560c99",
};
export const LIFTS = ["squat", "bench", "deadlift"];
export const SEXES = ["M", "F"];
export const DOMAIN = { M: [55, 130], F: [43, 100] };
export const LEVELS = [35, 55, 70, 85, 100];
export const BANDS = [
  [18, 19],
  [20, 34],
  [35, 39],
  [40, 44],
  [45, 49],
  [50, 54],
  [55, 59],
  [60, 64],
  [65, 69],
  [70, 74],
  [75, 89],
];

export function quantile(sorted, p) {
  const i = ((sorted.length - 1) * p) / 100;
  const k = Math.floor(i);
  return (
    sorted[k] +
    (sorted[Math.min(k + 1, sorted.length - 1)] - sorted[k]) * (i - k)
  );
}
export const asc = (values) => Float64Array.from(values).sort();
export const median = (values) => quantile(asc(values), 50);

export function readMeets(path) {
  const lines = readChecked(path, SHA.extrait)
    .toString("utf8")
    .trimEnd()
    .split("\n")
    .slice(1);
  return lines.map((line) => {
    const c = line.split(",");
    return {
      id: +c[0],
      sex: c[1],
      date: c[2],
      age: +c[3],
      bw: +c[4],
      lifts: [+c[5], +c[6], +c[7]],
      tested: c[8] === "1",
      sanctioned: c[9] === "1",
      novice: c[10] === "1",
    };
  });
}

// Population de référence de K-0.
export const inScope = (m) =>
  m.tested && m.sanctioned && m.date >= "2015-01-01" && m.age >= 14;

const total = (m) => m.lifts[0] + m.lifts[1] + m.lifts[2];

// Une ligne par athlète : meilleur total (défaut) ou première compétition.
export function perAthlete(meets, mode = "best") {
  const kept = new Map();
  for (const m of meets) {
    const old = kept.get(m.id);
    if (!old || (mode === "best" ? total(m) > total(old) : m.date < old.date))
      kept.set(m.id, m);
  }
  return [...kept.values()];
}

export const inDomain = (m) =>
  m.bw >= DOMAIN[m.sex][0] && m.bw <= DOMAIN[m.sex][1];
export const isAge = (m, [from, to]) => m.age >= from && m.age < to + 1;

function solve(A, b) {
  const n = b.length;
  for (let i = 0; i < n; i++)
    for (let r = 0; r < n; r++)
      if (r !== i) {
        const f = A[r][i] / A[i][i];
        for (let c = i; c < n; c++) A[r][c] -= f * A[i][c];
        b[r] -= f * b[i];
      }
  return b.map((v, i) => v / A[i][i]);
}

// ln(médiane de la charge) = polynôme en x = ln(poids / 80) (degré 2 en K-0),
// moindres carrés sur des groupes (30 en K-0) de même effectif, triés par poids.
export function fitCurve(sortedByWeight, lift, groups = 30, degree = 2) {
  const size = Math.floor(sortedByWeight.length / groups);
  const points = Array.from({ length: groups }, (_, k) => {
    const g = sortedByWeight.slice(k * size, (k + 1) * size);
    return [
      Math.log(median(g.map((m) => m.bw)) / 80),
      Math.log(median(g.map((m) => m.lifts[lift]))),
    ];
  });
  const pow = Array.from({ length: degree + 1 }, (_, i) => i);
  return solve(
    pow.map((i) =>
      pow.map((j) => points.reduce((s, p) => s + p[0] ** (i + j), 0)),
    ),
    pow.map((i) => points.reduce((s, p) => s + p[1] * p[0] ** i, 0)),
  );
}

// Référence à 20-34 ans : bornée au domaine, jamais décroissante avec le poids.
export function reference([a, b, c], sex, bw, max = DOMAIN[sex][1]) {
  const x = Math.min(
    Math.log(Math.min(bw, max) / 80),
    c < 0 ? -b / (2 * c) : Infinity,
  );
  return Math.exp(a + b * x + c * x * x);
}

export const round = (v, n) => Math.round(v * 10 ** n) / 10 ** n;
export const share = (values, limit) =>
  (100 * values.filter((v) => v >= limit).length) / values.length;

// Générateur pseudo-aléatoire fixe : mêmes rééchantillonnages à chaque exécution.
export function randomizer(seed = 20261221) {
  let s = seed;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function interval(values, p, draws = 200, random = randomizer()) {
  const n = values.length;
  const out = [];
  for (let d = 0; d < draws; d++)
    out.push(
      quantile(
        asc(Array.from({ length: n }, () => values[Math.floor(random() * n)])),
        p,
      ),
    );
  out.sort((x, y) => x - y);
  return [quantile(out, 2.5), quantile(out, 97.5)];
}

// Fichier d'une archive zip, compressé (répertoire central, sans dépendance).
export function zipEntry(zip, suffix) {
  let end = zip.length - 22;
  while (zip.readUInt32LE(end) !== 0x06054b50) end--;
  let at = zip.readUInt32LE(end + 16);
  for (let i = zip.readUInt16LE(end + 10); i > 0; i--) {
    const [nameLen, extraLen, noteLen] = [28, 30, 32].map((o) =>
      zip.readUInt16LE(at + o),
    );
    if (zip.toString("utf8", at + 46, at + 46 + nameLen).endsWith(suffix)) {
      const local = zip.readUInt32LE(at + 42);
      const start =
        local +
        30 +
        zip.readUInt16LE(local + 26) +
        zip.readUInt16LE(local + 28);
      return zip.subarray(start, start + zip.readUInt32LE(at + 20));
    }
    at += 46 + nameLen + extraLen + noteLen;
  }
  throw new Error(`Fichier absent : ${suffix}`);
}
export function readChecked(path, expected) {
  const data = fs.readFileSync(path);
  const sha = crypto.createHash("sha256").update(data).digest("hex");
  if (sha !== expected)
    throw new Error(`Empreinte inattendue pour ${path} : ${sha}`);
  return data;
}

// Tables d'âge route 2025 : secondes de référence par âge (5 km, 10 km, semi, marathon).
export function readRoadStandards(path, expected) {
  const xml = zlib
    .inflateRawSync(
      zipEntry(readChecked(path, expected), "worksheets/sheet2.xml"),
    )
    .toString("utf8");
  const out = {};
  for (const row of xml.matchAll(/<row [^>]*>(.*?)<\/row>/gs)) {
    const cells = {};
    for (const m of row[1].matchAll(
      /<c r="([A-Z]+)\d+"([^>]*?)(?:\/>|>(.*?)<\/c>)/gs,
    )) {
      const v = m[3]?.match(/<v>(.*?)<\/v>/)?.[1];
      if (v !== undefined && !/t="s"/.test(m[2])) cells[m[1]] = +v;
    }
    if (Number.isInteger(cells.A) && cells.A >= 18 && cells.A < 100 && cells.C)
      out[cells.A] = [cells.C, cells.H, cells.N, cells.Q];
  }
  return out;
}
