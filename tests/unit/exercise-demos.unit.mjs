// Fiches des exercices : complètes, et chaque vidéo annoncée est dans le dépôt.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { loadScripts } from "./load-scripts.mjs";

const { LuxaExerciseDemos: Demos } = loadScripts("exercise-demos");
const all = [...Object.values(Demos.STATIONS), ...Object.values(Demos.LIFTS)];

test("les 11 fiches sont complètes", () => {
  assert.equal(all.length, 11);
  for (const { name, steps, mistake, tip } of all) {
    assert.equal(steps.length, 3, name);
    assert.ok(mistake && tip, name);
  }
});

test("chaque vidéo annoncée existe dans assets/videos/", () => {
  for (const { name, video } of all) {
    if (video === null) continue;
    assert.match(video, /^assets\/videos\/[a-z0-9-]+\.mp4$/, name);
    assert.ok(existsSync(new URL(`../../${video}`, import.meta.url)), video);
  }
});
