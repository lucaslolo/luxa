// Fiches des exercices : complètes, et chaque vidéo annoncée est dans le dépôt.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { loadScripts } from "./load-scripts.mjs";

const { LuxaExerciseDemos: Demos } = loadScripts("exercise-demos");
const all = [
  ...Object.values(Demos.STATIONS),
  ...Object.values(Demos.LIFTS),
  ...Object.values(Demos.OTHERS),
];

test("les fiches sont complètes", () => {
  assert.equal(all.length, 39);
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

test("chaque remplacement du squat, du développé couché et du soulevé de terre a sa fiche", () => {
  const { LuxaExercises: Library } = loadScripts("exercise-library");
  const names = Object.values(Demos.OTHERS).flatMap((demo) => demo.names);
  const flags = Object.keys(Library.REASONS);
  const standard = ["back-squat", "bench", "deadlift"];
  for (const equipment of ["salle", "halteres", "maison"])
    for (const experience of ["debutant", "intermediaire"])
      for (let mask = 0; mask < 2 ** flags.length; mask += 1) {
        const active = Object.fromEntries(
          flags.map((flag, index) => [flag, Boolean(mask & (1 << index))]),
        );
        for (const pattern of ["squat", "hpush", "hinge"]) {
          const { exercise } = Library.pick(
            pattern,
            { equipment, experience },
            active,
          );
          if (standard.includes(exercise.id)) continue;
          assert.ok(names.includes(exercise.name), exercise.name);
        }
      }
});
