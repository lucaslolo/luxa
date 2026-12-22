import {
  test,
  expect,
  openRunningSession,
  validateHybrid,
  seedStorage,
  SAMPLE_PROFILE,
} from "./fixtures.js";
import { fitFile } from "./run-file-builder.js";

// Plage cardio des séances de course : choix du membre, FC max et FC de repos,
// consigne affichée et avis après une course. Valeurs inventées.
test.use({ supabaseMode: "member" });

const LOG = "luxa-fit-training-log-v1";
const panel = (page) => page.locator("[data-heart-rate]");
const advice = (page) => page.locator(".session-tracker-cardio");
const turnOn = async (page) => {
  await panel(page).locator("summary").click();
  await panel(page).getByLabel("Suivre ma fréquence cardiaque").check();
};
async function fill(page, { max, origin, rest }) {
  await panel(page)
    .getByLabel(/^FC max/)
    .fill(max);
  await panel(page).getByLabel("D'où vient ta FC max ?").selectOption(origin);
  await panel(page).getByLabel("FC de repos").fill(rest);
  await panel(page).getByRole("button", { name: "Enregistrer" }).click();
}

test("désactivé au départ, puis plage affichée et gardée dans le compte", async ({
  page,
}) => {
  await openRunningSession(page);
  await expect(panel(page)).toContainText(
    "Ma fréquence cardiaque · non suivie",
  );
  await expect(advice(page)).toHaveCount(0);

  await turnOn(page);
  await expect(panel(page)).toContainText("Inscris ta FC max");
  await expect(
    panel(page).getByLabel("Suivre ma fréquence cardiaque"),
  ).toBeFocused();
  await fill(page, { max: "190", origin: "test", rest: "50" });
  await expect(panel(page)).toContainText("Séances faciles : 134 à 148 bpm");
  await expect(panel(page)).toContainText("Fréquence cardiaque enregistrée");
  await expect(
    advice(page).filter({ hasText: "134 à 148 bpm" }).first(),
  ).toBeAttached();

  await expect
    .poll(() =>
      page.evaluate(
        () =>
          window.__fakeSupabaseTables.training_log?.[0]?.data?.vitals?.length,
      ),
    )
    .toBe(2);
  await page.reload();
  await expect(panel(page)).toContainText("· suivie");
  await expect(advice(page).first()).toBeAttached();

  // Désactiver retire les plages, sans effacer les valeurs.
  await panel(page).locator("summary").click();
  await panel(page).getByLabel("Suivre ma fréquence cardiaque").uncheck();
  await expect(advice(page)).toHaveCount(0);
  const { vitals } = await page.evaluate(
    (key) => JSON.parse(localStorage.getItem(key)),
    LOG,
  );
  expect(vitals).toHaveLength(2);
});

test("valeurs impossibles refusées, FC max calculée avec l'âge sans plage", async ({
  page,
}) => {
  await openRunningSession(page);
  await turnOn(page);
  await fill(page, { max: "300", origin: "test", rest: "50" });
  await expect(panel(page)).toContainText("entre 100 et 240 bpm");
  await fill(page, { max: "110", origin: "test", rest: "90" });
  await expect(panel(page)).toContainText("au moins 40 bpm");
  await fill(page, { max: "190", origin: "", rest: "50" });
  await expect(panel(page)).toContainText("Indique d'où vient ta FC max");
  await fill(page, { max: "190", origin: "estimation", rest: "50" });
  await expect(panel(page)).toContainText("aucune plage n'est affichée");
  await expect(advice(page).filter({ hasText: "bpm" })).toHaveCount(0);
});

test("après la course, la moyenne est comparée à la plage du membre", async ({
  page,
}) => {
  await openRunningSession(page);
  await turnOn(page);
  await fill(page, { max: "160", origin: "test", rest: "50" });
  const tracker = page
    .locator(".sbd-week-card:not([hidden]) .session-tracker")
    .first();
  await tracker.locator("summary").first().click();
  await tracker.getByLabel("Fichier de ta montre").setInputFiles({
    name: "course.fit",
    mimeType: "application/octet-stream",
    buffer: fitFile({ start: new Date(Date.now() - 864e5) }),
  });
  const report = tracker.locator(".session-tracker-report");
  await expect(report).toContainText("150 bpm en moyenne pour 116 à 127 bpm");
  await expect(report).toContainText("plus que ta FC max notée (160)");
});

test("HYROX, 2 séances par jour : le choix est proposé aussi", async ({
  page,
}) => {
  await seedStorage(page, {
    "luxa-fit-profile-v1": SAMPLE_PROFILE,
    "luxa-fit-performance-v1": {
      bench: 100,
      squat: 140,
      deadlift: 170,
      fiveKm: "22:30",
      tenKm: "46:00",
      hyrox: "1:25:00",
    },
  });
  await page.goto("/hyrox.html?formule=2");
  await expect(panel(page)).toBeHidden();
  await validateHybrid(page);
  await turnOn(page);
  await fill(page, { max: "190", origin: "montre", rest: "50" });
  await expect(panel(page)).toContainText("Plage à confirmer");
  await expect(
    advice(page).filter({ hasText: "134 à 148 bpm" }).first(),
  ).toBeAttached();
});
