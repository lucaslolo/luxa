import { createHash } from "node:crypto";
import {
  test,
  expect,
  seedStorage,
  selectDuration,
  SAMPLE_PROFILE,
} from "./fixtures.js";

// Empreintes des plans HYROX et Hybride (refonte, R-0 § 8.1) : un programme
// validé avant la refonte doit garder exactement les mêmes séances, dates et
// cibles. Le questionnaire est rempli avec des valeurs fixes, à une date fixe,
// et le texte de toutes les semaines du plan est réduit à une empreinte.
// Les valeurs attendues ont été relevées sur le code d'avant R-A : une
// différence signale un changement de calcul, à ne jamais « corriger » en
// remplaçant l'empreinte sans l'accord du propriétaire.

test.use({ supabaseMode: "member" });

const TODAY = new Date("2027-01-04T09:00:00");
const RACE_DAY = "2027-03-15";
const RECORDS = {
  bench: 100,
  squat: 140,
  deadlift: 180,
  fiveKm: "22:30",
  tenKm: "47:15",
  hyrox: "1:25:00",
};

async function planFingerprint(page, selector) {
  const results = page.locator(selector);
  await expect(results.locator(".sbd-week-card").first()).toBeAttached();
  const text = await results.locator(".sbd-week-card").evaluateAll((cards) =>
    cards
      .map((card, week) =>
        card.textContent
          .replace(/\s+/g, " ")
          .trim()
          // Les jours se suivent d'une semaine à l'autre (la semaine 2
          // commence au jour 8, pastille « J8 », demande du propriétaire, 2026-12-21). Ils
          // sont ramenés à leur rang dans la semaine : tout le reste du plan
          // doit donner l'empreinte d'origine.
          .replace(
            /(jour |J)(\d+)/gi,
            (_, word, number) => `${word}${Number(number) - 7 * week}`,
          ),
      )
      .join("\n"),
  );
  // Le plan doit être complet : plusieurs semaines, chacune avec ses séances.
  expect(await results.locator(".sbd-week-card").count()).toBeGreaterThan(4);
  expect(text.length).toBeGreaterThan(5000);
  return createHash("sha256").update(text).digest("hex");
}

// Programme validé avant la version 2 du calcul : sans `config.engine`. Il doit
// garder son plan, au caractère près.
async function asOldProgram(page) {
  await page.evaluate(() => {
    const key = "luxa-fit-training-log-v1";
    const log = JSON.parse(localStorage.getItem(key));
    Object.values(log.programs).forEach((active) => delete active.config);
    localStorage.setItem(key, JSON.stringify(log));
  });
  await page.reload();
}

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(TODAY);
  await seedStorage(page, {
    "luxa-fit-profile-v1": SAMPLE_PROFILE,
    "luxa-fit-performance-v1": RECORDS,
  });
});

for (const [perDay, expected] of [
  ["2", "37fe25fe3f81151271f91fac560138135b91c211e65863bbaf44428dbcdc2b7e"],
  ["1", "069fe52ce5678f5446fb314ce868e9dbe1763ebf3f69367b0e2b3534a206db8d"],
]) {
  test(`Hybride, ${perDay} séance(s) par jour : plan inchangé`, async ({
    page,
  }) => {
    await page.goto("/hyrox.html?formule=2");
    const form = page.locator("[data-program-questionnaire]");
    await form.locator("[data-hybrid-per-day]").selectOption(perDay);
    await selectDuration(form, "Temps HYROX visé", "1:20:00");
    await form.getByLabel("Distance course").selectOption("10");
    await selectDuration(form, "Chrono course visé", "45:00");
    await form.getByLabel("Date de la course").fill(RACE_DAY);
    await form
      .getByRole("button", { name: /Valider mon programme HYROX/ })
      .click();
    await asOldProgram(page);
    expect(await planFingerprint(page, "#hybrid-program-results")).toBe(
      expected,
    );
  });
}

test("HYROX daté : plan inchangé", async ({ page }) => {
  await page.goto("/hyrox.html");
  await selectDuration(page, "Temps visé", "1:20:00");
  await page.locator("#hyrox-goal-date").fill(RACE_DAY);
  await page
    .getByRole("button", { name: /Valider mon programme HYROX/ })
    .click();
  await asOldProgram(page);
  expect(await planFingerprint(page, "#hyrox-program-results")).toBe(
    "661790c8a96dc1c49cf8f7a7080b8d5d7116beb7a0a020f1721d335e16203769",
  );
});

// Empreintes des plans Musculation (moteur `physique-1`) et Force (`sbd`),
// relevées avant le générateur V2 (lot P-2, conception § 14.2) : un programme
// validé avec l'ancien moteur doit garder exactement les mêmes séances.
async function weeksFingerprint(page, selector) {
  const results = page.locator(selector);
  await expect(results.locator(".sbd-week-card").first()).toBeAttached();
  const text = await results.locator(".sbd-week-card").evaluateAll((cards) =>
    cards
      // Jours ramenés à leur rang dans la semaine, comme planFingerprint.
      .map((card, week) =>
        card.textContent
          .replace(/\s+/g, " ")
          .trim()
          .replace(
            /(jour |J)(\d+)/gi,
            (_, word, number) => `${word}${Number(number) - 7 * week}`,
          ),
      )
      .join("\n"),
  );
  expect(await results.locator(".sbd-week-card").count()).toBeGreaterThan(3);
  expect(text.length).toBeGreaterThan(2000);
  return createHash("sha256").update(text).digest("hex");
}

for (const [name, profile, records, expected] of [
  [
    "Musculation, rang Force",
    SAMPLE_PROFILE,
    RECORDS,
    "ead91428b10e5d86f60f1450bb886801251c17f22fe0db2939ed74fdf8fe599e",
  ],
  [
    "Musculation sans records, haltères, 45 min, force",
    {
      ...SAMPLE_PROFILE,
      goal: "force",
      equipment: "halteres",
      duration: 45,
      days: 3,
    },
    null,
    "7b22071f593f5c90da97b88bb54d76885bab19738bccda8ff9003af5edd0d3ba",
  ],
  [
    "Musculation sans records, maison, prudence",
    {
      ...SAMPLE_PROFILE,
      age: 64,
      goal: "sante",
      experience: "debutant",
      equipment: "maison",
      limitations: ["genoux"],
    },
    null,
    "8b8f6796f172228aef321020c9ce195ce616dbf737626007a40d04e8890717c3",
  ],
]) {
  test(`${name} : plan inchangé`, async ({ page }) => {
    // Remplace le profil et les records du beforeEach (seedStorage n'écrase pas).
    await page.addInitScript(
      ([profileValue, recordsValue]) => {
        localStorage.setItem(
          "luxa-fit-profile-v1",
          JSON.stringify(profileValue),
        );
        if (recordsValue) {
          localStorage.setItem(
            "luxa-fit-performance-v1",
            JSON.stringify(recordsValue),
          );
        } else localStorage.removeItem("luxa-fit-performance-v1");
      },
      [profile, records],
    );
    await page.goto("/physique.html");
    await page
      .getByRole("button", { name: /Valider mon programme Musculation/ })
      .click();
    expect(await weeksFingerprint(page, "[data-physique-program]")).toBe(
      expected,
    );
  });
}

for (const [name, level, goal, expected] of [
  [
    "Force débutant",
    "beginner",
    false,
    "2958f5cd471b5fe9b1a707c15d50d972a2f0ca59db5c76d38e7efd3d84a73ac8",
  ],
  [
    "Force expert",
    "expert",
    false,
    "ebf3999cc798fd2d3d4b4c732cf15494a696dabed7784c6747750f475764ff77",
  ],
  [
    "Force expert daté",
    "expert",
    true,
    "3e91cee63d9eaee452d0685ad0b3c293a98fb0fda154768c5f69311027b1002a",
  ],
]) {
  test(`${name} : plan inchangé`, async ({ page }) => {
    await page.goto("/force.html");
    await page.locator("#sbd-level").selectOption(level);
    if (goal) {
      await page.locator("#sbd-goal-squat").fill("150");
      await page.locator("#sbd-goal-bench").fill("105");
      await page.locator("#sbd-goal-deadlift").fill("190");
      await page.locator("#sbd-goal-date").fill(RACE_DAY);
    }
    await page.getByRole("button", { name: /Valider mon bloc/ }).click();
    expect(await weeksFingerprint(page, "#sbd-program-results")).toBe(expected);
  });
}
