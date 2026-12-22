// Classements HYROX (js/ranking-hyrox.js) : charges, saisons et noms. Les
// parcours et l'absence de rang sont dans tests/ranking-hyrox.spec.js.
import { readFileSync } from "node:fs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { loadScripts } from "./load-scripts.mjs";

const window = loadScripts(
  "ranking-reference",
  "ranking-engine",
  "ranking-view",
  "ranking-hyrox",
);
const Hyrox = window.LuxaRankingHyrox;
const plain = (value) => JSON.parse(JSON.stringify(value));

test("charges affichées : les mêmes que celles du programme HYROX", () => {
  const source = readFileSync(
    new URL("../../js/hyrox-program.js", import.meta.url),
    "utf8",
  );
  const [, table] = source.match(/const RACE_WEIGHTS = (\{.*?\n {2}\});/s);
  const program = new Function(`return ${table}`)();
  const categories = { homme: "men", femme: "women" };
  assert.equal(Object.keys(program).length, 4);
  for (const [category, gender] of Object.entries(categories))
    for (const division of ["open", "pro"]) {
      const weights = program[`${division}-${gender}`];
      assert.deepEqual(Object.keys(plain(Hyrox.LOADS)), Object.keys(weights));
      for (const [event, weight] of Object.entries(weights))
        assert.ok(
          // Espace insécable possible dans le texte affiché.
          Hyrox.loadHelp(event, category, division)
            .replace(/\s/g, " ")
            .endsWith(` : ${weight}.`),
          `${event}, ${category}, ${division}`,
        );
    }
});

test("chaque station chargée du moteur a son champ de charge, et elle seule", () => {
  const { check } = window.LuxaRankingEngine;
  const asked = Hyrox.STATIONS.filter(Hyrox.isLoaded);
  const needed = Hyrox.STATIONS.filter((event) =>
    check(
      {
        discipline: "hyrox",
        event,
        category: "homme",
        age: 28,
        performed_on: "2026-12-05",
        noted_at: "2026-12-05T10:00:00Z",
        seconds: 200,
        context: "competition",
        division: "open",
        conditions: { rules: 1, season: "2026/27", fullStation: true },
      },
      { today: "2026-12-05" },
    ).reasons.includes("missing-load"),
  );
  assert.deepEqual(plain(asked), plain(needed));
  assert.equal(asked.length, 5);
});

test("saison : de juillet à juin, jamais avant 2017/18", () => {
  for (const [day, season] of [
    ["2026-06-30", "2025/26"],
    ["2026-07-01", "2026/27"],
    ["2026-12-31", "2026/27"],
    ["2027-01-01", "2026/27"],
    ["2017-07-01", "2017/18"],
    ["2017-06-30", ""],
    ["1999-09-01", ""],
    ["", ""],
  ])
    assert.equal(Hyrox.seasonOf(day), season, day);
  // Changement de siècle dans le nom.
  assert.equal(Hyrox.seasonOf("2099-10-01"), "2099/00");
  const seasons = plain(Hyrox.seasons());
  assert.equal(seasons.at(-1), "2017/18");
  assert.equal(new Set(seasons).size, seasons.length);
});

test("modèle de sled : une seule écriture par nom déjà connu", () => {
  const names = ["Rogue Dog Sled"];
  for (const text of [
    "rogue dog sled",
    "  Rogue   Dog Sled ",
    "ROGUE DOG SLED",
  ])
    assert.equal(Hyrox.sameSpelling(text, names), "Rogue Dog Sled");
  assert.equal(Hyrox.sameSpelling(" Sled  du club ", names), "Sled du club");
});
