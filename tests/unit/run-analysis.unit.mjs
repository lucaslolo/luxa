// Bilan de plusieurs courses (js/run-analysis.js), sur des courses inventées.
import assert from "node:assert/strict";
import { test } from "node:test";
import { loadScripts } from "./load-scripts.mjs";

const { LuxaRunAnalysis } = loadScripts("run-analysis");
const NOW = new Date("2026-06-30T12:00:00Z");
const daysAgo = (days) => new Date(NOW - days * 864e5);
const WATCH = { max: 190, rest: 50, lactate: 172, vo2: 48 };

// Course : un point toutes les 5 secondes. `parts` : [{ minutes, speed, hr }].
function course(days, parts, watch = WATCH) {
  const points = [{ t: 0, km: 0, hr: parts[0].hr }];
  for (const { minutes, speed, hr } of parts)
    for (let step = 0; step < minutes * 12; step += 1) {
      const last = points.at(-1);
      points.push({ t: last.t + 5, km: last.km + speed / 720, hr });
    }
  return { date: daysAgo(days), points, watch };
}
const easy = (days, speed, hr = 145, minutes = 40) =>
  course(days, [{ minutes, speed, hr }]);
const analyse = (runs, options = {}) =>
  LuxaRunAnalysis.analyse({
    runs,
    all: runs.map(({ date, points }) => ({ date, km: points.at(-1).km })),
    now: NOW,
    ...options,
  });
const tips = (result) => [...LuxaRunAnalysis.advise(result)].join("\n");
// Trois courses par semaine pendant 6 semaines.
const DAYS = Array.from({ length: 18 }, (_, index) => 41 - index * 2.4);

test("progression : plus vite au même cardio, stable ou plus lent", () => {
  const wobble = (index) => (index % 2 ? 0.05 : -0.05);
  const on = (gain) =>
    analyse(
      DAYS.map((days, index) =>
        easy(days, 10 + (gain * index) / 17 + wobble(index)),
      ),
    ).progress;
  const better = on(0.8);
  assert.equal(better.state, "progres");
  assert.ok(Math.abs(better.change - 0.08) < 0.015, String(better.change));
  assert.equal(on(-0.8).state, "baisse");
  assert.equal(on(0).state, "stable");
});

test("progression : un cardio plus bas à la même allure compte aussi", () => {
  const runs = DAYS.map((days, index) =>
    easy(days, 10, Math.round(155 - (10 * index) / 17)),
  );
  assert.equal(analyse(runs).progress.state, "progres");
});

test("progression : rien n'est conclu avec trop peu de courses régulières", () => {
  assert.equal(
    analyse([easy(20, 9), easy(10, 10), easy(1, 11)]).progress.state,
    "manque",
  );
  // Cinq courses, mais en dix jours.
  const close = [10, 8, 6, 4, 2].map((days) => easy(days, 10));
  assert.equal(analyse(close).progress.state, "manque");
  // Des fractions : le cœur est en retard sur l'allure.
  const repeats = [
    { minutes: 12, speed: 9, hr: 140 },
    ...Array.from({ length: 5 }, () => [
      { minutes: 3, speed: 15, hr: 175 },
      { minutes: 3, speed: 8, hr: 150 },
    ]).flat(),
  ];
  assert.equal(analyse([course(3, repeats)]).progress.count, 0);
});

test("seuils : plages autour de la FC max, allure seulement près des FC vues", () => {
  const { thresholds, vo2 } = analyse(DAYS.map((days) => easy(days, 10)));
  const { sv1, sv2, lactate } = thresholds;
  assert.deepEqual([sv1.low, sv1.middle, sv1.high], [143, 152, 162]);
  assert.deepEqual([sv2.low, sv2.middle, sv2.high], [171, 175, 179]);
  // 10 km/h à 145 bpm, repos 50 : 10,74 km/h à 152 bpm.
  assert.ok(Math.abs(sv1.pace - 335) < 3, String(sv1.pace));
  assert.equal(sv2.pace, null);
  assert.equal(lactate.hr, 172);
  assert.equal(vo2.length, DAYS.length);
});

test("FC max : mesure du membre d'abord, jamais sous une FC tenue en course", () => {
  const runs = [easy(3, 10), easy(1, 10)];
  assert.equal(analyse(runs, { known: { max: 185 } }).heart.max, 185);
  const hard = course(1, [{ minutes: 30, speed: 14, hr: 195 }]);
  const { heart } = analyse([easy(3, 10), hard], { known: { max: 185 } });
  assert.equal(heart.max, 195);
  assert.equal(heart.maxFrom, "course");
  // Un pic de 5 secondes ne compte pas.
  const spike = easy(1, 10);
  spike.points[200].hr = 220;
  assert.equal(analyse([spike]).heart.max, 190);
  // Sans FC max : ni seuil ni intensité.
  const none = { max: null, rest: null, lactate: null, vo2: null };
  const blind = analyse([
    course(1, [{ minutes: 90, speed: 10, hr: 150 }], none),
  ]);
  assert.equal(blind.thresholds.sv1, null);
  assert.equal(blind.intensity, null);
});

test("conseils : zone 2 quand presque tout est trop dur", () => {
  const result = analyse(DAYS.map((days) => easy(days, 11, 168)));
  assert.equal(result.intensity.easy, 0);
  assert.match(tips(result), /zone 2.*Reste sous 152 bpm/);
  assert.doesNotMatch(tips(result), /plus de kilomètres/);
});

test("conseils : plus de kilomètres et une séance rapide quand tout est facile et stable", () => {
  const text = tips(analyse(DAYS.map((days) => easy(days, 10))));
  assert.match(text, /plus de kilomètres faciles : passe de 2\d km/);
  assert.match(text, /une séance rapide par semaine/);
});

test("conseils : régularité, reprise après une coupure, baisse", () => {
  assert.match(
    tips(analyse([easy(24, 10), easy(12, 10), easy(1, 10)])),
    /Ajoute une sortie facile/,
  );
  const stopped = LuxaRunAnalysis.advise(analyse([easy(40, 10), easy(20, 10)]));
  assert.equal(stopped.length, 1);
  assert.match(stopped[0], /20 jours\. Reprends/);
  const worse = DAYS.map((days, index) => easy(days, 10.5 - index / 17));
  assert.match(tips(analyse(worse)), /semaine plus légère/);
  assert.doesNotMatch(tips(analyse(worse)), /kilomètres faciles/);
});

test("conseils : une course bien plus longue que d'habitude", () => {
  const runs = DAYS.slice(0, -1).map((days) => easy(days, 10));
  runs.push(easy(0.5, 10, 145, 90));
  const text = tips(analyse(runs));
  assert.match(text, /risque de blessure/);
  assert.doesNotMatch(text, /plus de kilomètres faciles/);
});

test("volume : les 20 courses données par Garmin peuvent couvrir moins de 4 semaines", () => {
  const runs = Array.from({ length: 20 }, (_, index) =>
    easy(14 - index * 0.7, 10),
  );
  const { volume } = analyse(runs);
  assert.ok(Math.abs(volume.runs - 10) < 0.1, String(volume.runs));
  assert.equal(volume.before, null);
});
