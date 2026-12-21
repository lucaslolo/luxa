// Temps de station : le programme suit le temps réellement noté.
import { test } from "node:test";
import assert from "node:assert/strict";
import { loadScripts } from "./load-scripts.mjs";

const BASE = 100;

// Joue des séances : chacune vise le temps ajusté du moment, comme le programme.
function setup() {
  const Log = loadScripts("training-log").LuxaTrainingLog;
  let day = 0;
  const factor = () => Log.timeAdjustment("hybrid", "station-wallBalls").factor;
  const play = (seconds, { done = true, extra = {}, rounds = false } = {}) => {
    const before = factor();
    Log.record({
      program: "hybrid",
      plan: "essai",
      week: Math.floor(day / 7),
      day: day % 7,
      title: "Essai",
      date: new Date(Date.UTC(2026, 0, 1 + day, 10)).toISOString(),
      items: [
        ...(rounds
          ? [
              {
                key: "hybrid-rounds",
                label: "Tours",
                kind: "rounds",
                done: true,
                target: { rounds: 4 },
                actual: {},
              },
            ]
          : []),
        {
          key: "station-wallBalls",
          label: "Wall Balls",
          kind: "time",
          done,
          target: {
            seconds: Math.round(BASE * before),
            ...Log.appliedTarget(before),
          },
          actual: seconds ? { seconds } : {},
        },
      ],
      ...extra,
    });
    day += 1;
    return factor();
  };
  return { Log, play };
}
const near = (value, expected) =>
  assert.ok(
    Math.abs(value - expected) < 0.02,
    `${value} au lieu de ${expected}`,
  );

test("beaucoup plus rapide : la séance suivante s'aligne dès la première fois", () => {
  const { play } = setup();
  near(play(60), 0.6);
  // Le nouveau temps, tenu, ne fait ni remonter ni redescendre l'objectif.
  near(play(60), 0.6);
  near(play(60), 0.6);
  near(play(null), 0.6);
});

test("beaucoup plus lent : la séance suivante s'aligne aussi", () => {
  const { play } = setup();
  near(play(130, { done: false }), 1.3);
  near(play(130), 1.3);
});

test("un grand écart efface les anciennes séances de la moyenne", () => {
  const { play } = setup();
  play(100);
  play(101, { done: false });
  near(play(70), 0.7);
});

test("petit écart : moyenne des 3 dernières séances", () => {
  const { play } = setup();
  near(play(96), 0.96);
  assert.ok(play(98) > 0.96);
});

test("objectif atteint sans temps noté : le temps visé bouge à peine", () => {
  const { play } = setup();
  near(play(null), 0.99);
  near(play(null), 0.99);
});

test("avec une douleur, le temps visé ne raccourcit jamais", () => {
  const { play } = setup();
  assert.equal(play(60, { extra: { pain: true } }), 1);
});

test("un temps aberrant reste borné", () => {
  assert.equal(setup().play(5), 0.5);
  assert.equal(setup().play(900, { done: false }), 1.5);
});

test("les stations d'un tour ne comptent pas dans les objectifs", () => {
  const { Log, play } = setup();
  play(150, { done: false, rounds: true });
  const [session] = Log.list("hybrid");
  assert.equal(session.items.length, 2);
  assert.equal(Log.goalsOf(session).length, 1);
  assert.equal(Log.sessionVerdict(session), "reussie");
  // Mais leur temps règle bien la suite.
  near(Log.timeAdjustment("hybrid", "station-wallBalls").factor, 1.5);
});

test("numéro de jour : la semaine 2 commence au jour 8", () => {
  const { Log } = setup();
  assert.equal(Log.dayNumber(0, 0), 1);
  assert.equal(Log.dayNumber(1, 0), 8);
  assert.equal(Log.dayNumber(2, 3), 18);
});
