// Douleurs du journal (lot R-D1, R-0 § 3.6) : addPain, resolvePain,
// activePains, acknowledge ; douleurs actives réunies aux limitations du profil.
import { test } from "node:test";
import assert from "node:assert/strict";
import { loadScripts } from "./load-scripts.mjs";

const KEY = "luxa-fit-training-log-v1";
const copy = (value) => JSON.parse(JSON.stringify(value));
const setup = () => {
  const window = loadScripts("athlete-profile", "training-log");
  const stored = () => JSON.parse(window.localStorage.getItem(KEY));
  return {
    Log: window.LuxaTrainingLog,
    Profile: window.LuxaAthleteProfile,
    stored,
  };
};
const profile = (limitations = []) => ({
  sex: "homme",
  age: 30,
  weight: 75,
  height: 180,
  limitations,
});

test("enregistre une douleur, refuse une zone inconnue, une date future ou un commentaire trop long", () => {
  const { Log, stored } = setup();
  assert.equal(Log.addPain({ zone: "cou", on: "2026-12-01" }), null);
  assert.equal(Log.addPain({ zone: "genoux", on: "2999-01-01" }), null);
  assert.equal(
    Log.addPain({ zone: "genoux", on: "2026-12-01", comment: "x".repeat(501) }),
    null,
  );
  assert.equal(stored(), null);
  const pain = copy(
    Log.addPain({
      zone: "genoux",
      on: "2026-12-01",
      comment: "  En descendant.  ",
    }),
  );
  assert.equal(pain.comment, "En descendant.");
  assert.equal(pain.zone, "genoux");
  assert.equal(pain.origin, undefined);
  assert.deepEqual(copy(Log.activePains()), [pain]);
});

test("une douleur close reste dans l'historique et n'est plus active", () => {
  const { Log, stored } = setup();
  const pain = Log.addPain({ zone: "epaules", on: "2026-12-01" });
  assert.equal(
    Log.resolvePain(pain.id, "2026-11-30"),
    false,
    "pas avant son début",
  );
  assert.equal(Log.resolvePain("inconnue", "2026-12-02"), false);
  assert.equal(Log.resolvePain(pain.id, "2026-12-02"), true);
  assert.equal(Log.resolvePain(pain.id, "2026-12-03"), false, "déjà close");
  assert.deepEqual(copy(Log.activePains()), []);
  assert.equal(Log.pains()[0].resolved, "2026-12-02");
  assert.equal(stored().pains.length, 1);
  assert.deepEqual(stored().painsResolved, { [pain.id]: "2026-12-02" });
});

test("les douleurs actives s'ajoutent aux limitations du profil, sauf « autre »", () => {
  const { Log, Profile } = setup();
  assert.equal(Profile.flags(profile()).knees, false);
  Log.addPain({ zone: "autre", on: "2026-12-01" });
  const before = Profile.flags(profile());
  assert.deepEqual(
    [
      before.knees,
      before.lowerBack,
      before.shoulders,
      before.elbows,
      before.hips,
    ],
    [false, false, false, false, false],
  );
  const knee = Log.addPain({ zone: "genoux", on: "2026-12-01" });
  assert.equal(Profile.flags(profile()).knees, true);
  assert.equal(Profile.flags(profile(["lombaires"])).lowerBack, true);
  Log.resolvePain(knee.id, "2026-12-02");
  assert.equal(Profile.flags(profile()).knees, false);
});

test("une réponse du membre est gardée par sujet", () => {
  const { Log, stored } = setup();
  assert.equal(Log.acknowledge(""), false);
  assert.equal(Log.acknowledge("limitations"), true);
  assert.ok(Log.acks().limitations);
  assert.ok(stored().acks.limitations);
});
