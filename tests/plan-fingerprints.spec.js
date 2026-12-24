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

async function planFingerprint(page, selector, minWeeks = 5) {
  const results = page.locator(selector);
  await expect(results.locator(".sbd-week-card").first()).toBeAttached();
  const text = await results.locator(".sbd-week-card").evaluateAll((cards) =>
    cards
      .map((card, week) => {
        // Le mode d'emploi des séries et des repos (demande du propriétaire,
        // 2026-12-22) s'ajoute à l'affichage sans rien changer au plan : il
        // est retiré pour comparer le plan à son empreinte d'origine. De même
        // pour les boutons des jours (demande du propriétaire, 2026-12-24), qui
        // répètent les titres des séances. Ils remplacent les pastilles « J1 »,
        // « J2 »… du téléphone, comptées dans l'empreinte d'origine : leur texte
        // est remis à la même place.
        const plan = card.cloneNode(true);
        plan
          .querySelectorAll(".rest-guide, .rest-guide-cell, .week-strip-day")
          .forEach((node) => node.remove());
        const hint = plan.querySelector(".week-strip-hint");
        if (hint) {
          const days = [...plan.querySelectorAll(".custom-session h5")].map(
            (title) => `J${/^Jour (\d+)/.exec(title.textContent)[1]}`,
          );
          hint.textContent = `←${days.join("")}→`;
        }
        return (
          plan.textContent
            .replace(/\s+/g, " ")
            .trim()
            // Les jours se suivent d'une semaine à l'autre (la semaine 2
            // commence au jour 8, pastille « J8 », demande du propriétaire, 2026-12-21). Ils
            // sont ramenés à leur rang dans la semaine : tout le reste du plan
            // doit donner l'empreinte d'origine.
            .replace(
              /(jour |J)(\d+)/gi,
              (_, word, number) => `${word}${Number(number) - 7 * week}`,
            )
        );
      })
      .join("\n"),
  );
  // Le plan doit être complet : plusieurs semaines, chacune avec ses séances.
  expect(
    await results.locator(".sbd-week-card").count(),
  ).toBeGreaterThanOrEqual(minWeeks);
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

// Musculation, Force et Course : relevées sur `main` (f159699) avant le lot K-3
// des classements, qui ne doit changer aucun programme.
for (const [name, url, button, selector, expected] of [
  [
    "Musculation",
    "/physique.html",
    /Valider mon programme Musculation/,
    "[data-physique-program]",
    "ead91428b10e5d86f60f1450bb886801251c17f22fe0db2939ed74fdf8fe599e",
  ],
  [
    "Force",
    "/force.html",
    /Valider mon bloc/,
    "#sbd-program-results",
    "ebf3999cc798fd2d3d4b4c732cf15494a696dabed7784c6747750f475764ff77",
  ],
]) {
  test(`${name} : plan inchangé`, async ({ page }) => {
    await page.goto(url);
    await page.getByRole("button", { name: button }).click();
    // L'empreinte est celle du calcul d'origine (nouveaux calculs depuis le
    // 2026-12-22), lue comme un programme validé avant.
    await asOldProgram(page);
    // Ces deux programmes durent quatre semaines.
    expect(await planFingerprint(page, selector, 4)).toBe(expected);
  });
}

test("Course datée : plan inchangé", async ({ page }) => {
  await seedStorage(page, {
    "luxa-fit-goals-v1": {
      running: {
        date: RACE_DAY,
        start: "2027-01-04",
        distance: 10,
        time: 2700,
        weeklyKm: 30,
        longestKm: 10,
        frequency: 4,
      },
    },
    "luxa-fit-training-log-v1": {
      sessions: [],
      starts: { running: "2027-01-04" },
      programs: { running: { since: "2027-01-04", settings: { rank: "or" } } },
    },
  });
  await page.goto("/course.html");
  expect(await planFingerprint(page, "#running-program-results")).toBe(
    "097e120db0662120ca27366a22a46a70013bd899679cbfd60ff0fea485c5e49b",
  );
});
