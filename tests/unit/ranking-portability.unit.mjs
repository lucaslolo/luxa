// Le moteur des classements est un seul fichier, utilisé par le navigateur et
// par le serveur, et reste indépendant du reste du site.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import vm from "node:vm";
import "./ranking-helpers.mjs";
import { CASES_SHA, rankingCases } from "./ranking-cases.mjs";

const ROOT = new URL("../../", import.meta.url);
const read = (path) => readFileSync(new URL(path, ROOT), "utf8");
const FILES = ["js/ranking-reference.js", "js/ranking-engine.js"];
const code = (path) => read(path).replace(/^\s*\/\/.*$/gm, "");
const sha = (text) => createHash("sha256").update(text).digest("hex");

test("5 000 performances et 60 membres : empreinte figée", () => {
  assert.equal(sha(rankingCases()), CASES_SHA);
});

test("script classique (navigateur) et module (serveur) : mêmes résultats", () => {
  // Contexte vide : ni window, ni document, ni stockage, ni console.
  const context = vm.createContext({});
  for (const path of FILES)
    vm.runInContext(read(path), context, { filename: path });
  assert.deepEqual(Object.keys(context).sort(), [
    "LuxaRankingEngine",
    "LuxaRankingReference",
  ]);
  const text = vm.runInContext(`(${rankingCases})()`, context);
  assert.equal(sha(text), CASES_SHA);
});

test("ni page, ni stockage, ni réseau, ni heure, ni hasard", () => {
  for (const path of FILES) {
    assert.doesNotMatch(
      code(path),
      /\b(window|document|self|localStorage|sessionStorage|fetch|XMLHttpRequest|navigator|console|process|Deno|require|import|export)\b/,
      path,
    );
    assert.doesNotMatch(
      code(path),
      /Date\.now|new Date\(\)|performance\.now|Math\.random|Intl|toLocale|supabase/i,
      path,
    );
  }
});

test("isolation : aucun lien avec les niveaux d'entraînement ni les programmes", () => {
  for (const path of FILES)
    assert.doesNotMatch(
      code(path),
      /luxaFitPerformance|LuxaTrainingLog|LuxaGoals|LuxaPhysiqueEngine|luxa-fit-/,
      path,
    );
  // Aucun fichier du site ne charge ni ne cite le moteur, et aucune page ne
  // charge la copie de l'appareil (lot K-5b) : la page arrive au lot K-6.
  const site = [
    ...readdirSync(new URL("js/", ROOT)).map((name) => `js/${name}`),
    ...readdirSync(ROOT).filter((name) => name.endsWith(".html")),
  ].filter((path) => !FILES.includes(path));
  assert.ok(site.length > 40);
  for (const path of site)
    assert.doesNotMatch(
      path.endsWith(".html") ? read(path) : code(path),
      path.endsWith(".html")
        ? /ranking-(store|engine|reference)/
        : /LuxaRanking(Engine|Reference)/,
      path,
    );
});
