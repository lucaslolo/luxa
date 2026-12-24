// Courses HYROX proposées (js/hyrox-events.js), et course gardée avec les temps.
import { test } from "node:test";
import assert from "node:assert/strict";
import { loadScripts } from "./load-scripts.mjs";

const { LuxaHyroxEvents: Events, luxaHyroxRaceData: Race } = loadScripts(
  "hyrox-race-data",
  "hyrox-events",
);

test("dates réelles, dans l'ordre, sans doublon", () => {
  const all = Array.from(Events.all);
  const starts = all.map(({ start }) => start);
  assert.deepEqual(starts, [...starts].sort());
  assert.equal(starts[0], "2025-01-24");
  assert.equal(new Set(all.map(Events.labelOf)).size, all.length);
  for (const { id, city, start } of all) {
    assert.equal(
      new Date(`${start}T00:00:00Z`).toISOString().slice(0, 10),
      start,
    );
    assert.match(id, /^\d{4}-\d{2}-\d{2}-[a-z0-9]+(-[a-z0-9]+)*$/);
    assert.ok(city.trim() === city && city.length > 2);
  }
});

test("une course à venir n'est pas proposée", () => {
  const ids = (day) => Array.from(Events.startedBy(day), ({ id }) => id);
  assert.ok(!ids("2026-09-16").includes("2026-09-17-maastricht"));
  assert.equal(ids("2026-09-17").includes("2026-09-17-maastricht"), true);
  assert.equal(Events.find("2026-01-01-nulle-part"), null);
});

test("la course est gardée avec les temps, puis vidée par une nouvelle", () => {
  assert.equal(Race.getSnapshot().raceId, null);
  Race.updateRaceId("2026-09-17-maastricht");
  assert.equal(Race.reload().raceId, "2026-09-17-maastricht");
  assert.throws(() => Race.updateRaceId("Maastricht"));
  Race.updateRace({ run1: 250 });
  assert.equal(Race.getSnapshot().raceId, null);
});
