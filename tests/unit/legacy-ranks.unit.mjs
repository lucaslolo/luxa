// Non-régression des niveaux d'entraînement (js/performance.js).
//
// Les nouveaux classements (js/ranking-*.js) ne doivent rien changer aux rangs
// lus par les programmes. Les empreintes ont été relevées sur `main` (f159699)
// avant le lot K-3 : une différence signale un changement de ces niveaux, à ne
// jamais « corriger » en remplaçant l'empreinte sans l'accord du propriétaire.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import vm from "node:vm";

const source = readFileSync(
  new URL("../../js/performance.js", import.meta.url),
  "utf8",
);
const sha = (value) =>
  createHash("sha256").update(JSON.stringify(value)).digest("hex");

// Exécute performance.js comme une page, avec ce profil et ces records.
function legacy(profile, records) {
  const store = {
    "luxa-fit-profile-v1": JSON.stringify(profile),
    "luxa-fit-performance-v1": JSON.stringify(records),
  };
  const none = { addEventListener() {}, dispatchEvent: () => true };
  const window = { ...none };
  vm.runInNewContext(source, {
    window,
    console,
    document: {
      ...none,
      querySelector: () => null,
      querySelectorAll: () => [],
    },
    localStorage: {
      getItem: (key) => store[key] ?? null,
      setItem() {},
      removeItem() {},
    },
  });
  return window.luxaFitPerformance;
}

const PROFILES = ["homme", "femme", "autre"].flatMap((sex) =>
  [45, 60, 75.5, 90, 140].map((weight) => ({ sex, weight, age: 30 })),
);
// Du débutant au très fort, puis des saisies incomplètes.
const clock = (seconds) =>
  [seconds / 3600, (seconds % 3600) / 60, seconds % 60]
    .map((part) => String(Math.floor(part)).padStart(2, "0"))
    .join(":");
const RECORDS = [
  ...Array.from({ length: 24 }, (_, i) => ({
    bench: 20 + 8 * i,
    squat: 30 + 11 * i,
    deadlift: 40 + 13 * i,
    fiveKm: `${41 - i}:30`,
    tenKm: `${86 - 2 * i}:10`,
    halfMarathon: clock(11400 - 290 * i),
    marathon: clock(23400 - 580 * i),
    hyrox: clock(8400 - 210 * i),
  })),
  { squat: 140 },
  { fiveKm: "22:00" },
  { fiveKm: "22:00", marathon: "5:00:00" },
  { hyrox: "1:20:00" },
];

test("rangs du membre inchangés sur 420 profils et records", () => {
  const ranks = PROFILES.flatMap((profile) =>
    RECORDS.map((records) => legacy(profile, records).getMemberRanks()),
  );
  // La grille couvre les six rangs dans les trois systèmes.
  for (const system of ["strength", "running", "hyrox"])
    assert.equal(new Set(ranks.map((r) => r[system]).filter(Boolean)).size, 6);
  assert.equal(
    sha(ranks),
    "df35b7adbd54a2e35288bb4668c27cbfe0b639f37e57c4fbe690329906b663a0",
  );
});

test("seuils des niveaux d'entraînement inchangés", () => {
  const tables = PROFILES.map((profile) =>
    legacy(profile, RECORDS[5]).getRankTables(),
  );
  assert.equal(
    sha(tables),
    "2c50064fc78d3a67b1a6918f95e6b74047520ceb8db7b47e40710547c4b279cd",
  );
});
