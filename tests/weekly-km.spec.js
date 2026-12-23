import {
  test,
  expect,
  inDays,
  seedStorage,
  SAMPLE_PROFILE,
} from "./fixtures.js";

// Kilomètres de course par semaine : demandés au Dashboard, montés de 10 à 13 %
// par semaine de charge dans les programmes HYROX, retenus à la fin (README,
// « Kilomètres par semaine (HYROX) »).
test.use({ supabaseMode: "member" });

const LOG = "luxa-fit-training-log-v1";
const FORMULAS = [
  {
    program: "hybrid",
    url: "/hyrox.html?formule=2",
    engine: "hybrid-5",
    startKm: 30,
  },
  { program: "hyrox", url: "/hyrox.html", engine: "hyrox-4", startKm: 25 },
];

async function open(
  page,
  { program, url, engine },
  { km, from = 0, known, config = {}, settings = {} } = {},
) {
  const start = inDays(from);
  const goal = { start, date: inDays(from + 12 * 7 - 1) };
  await seedStorage(page, {
    "luxa-fit-profile-v1": SAMPLE_PROFILE,
    "luxa-fit-performance-v1": {
      bench: 100,
      squat: 140,
      deadlift: 170,
      fiveKm: "22:30",
      tenKm: "47:00",
      hyrox: "1:15:00",
    },
    "luxa-fit-goals-v1": {
      hybrid: { hyroxTime: 4400, distance: 10, runTime: 2760, ...goal },
      hyrox: { time: 4400, ...goal },
    },
    [LOG]: {
      format: 4,
      sessions: [],
      starts: { [program]: start },
      ...(known
        ? {
            weeklyKm: [
              {
                id: "membre|a",
                km: known,
                on: start,
                at: `${start}T08:00:00.000Z`,
              },
            ],
          }
        : {}),
      programs: {
        [program]: {
          since: start,
          settings: {
            rhythm: "performance",
            sessions: 6,
            perDay: 2,
            rank: "or",
            rest: "",
            ...settings,
          },
          config: {
            engine,
            contentFrom: start,
            ...(km ? { weeklyKm: km } : {}),
            ...config,
          },
        },
      },
    },
  });
  await page.goto(url);
  await expect(page.locator(".sbd-week-card").first()).toBeAttached();
}

const agendaKm = (page, program) =>
  page.evaluate(
    (key) => window.LuxaTrainingLog.activeProgram(key).agenda.km,
    program,
  );
const latest = (page) => page.evaluate(() => window.LuxaTrainingLog.weeklyKm());
const plan = (page) => page.locator(".sbd-week-card").allTextContents();
/** Valide toutes les séances des premières semaines, sans passer par la page. */
const validateWeeks = (page, program, weeks) =>
  page.evaluate(
    ([key, count]) => {
      const Log = window.LuxaTrainingLog;
      const { plan: id, counts } = Log.activeProgram(key).agenda;
      for (let week = 0; week < count; week += 1)
        for (let day = 0; day < counts[week]; day += 1)
          Log.record({
            program: key,
            plan: id,
            week,
            day,
            title: "Séance",
            items: [
              {
                key: "run",
                label: "Course",
                kind: "check",
                target: {},
                actual: {},
                done: true,
              },
            ],
          });
    },
    [program, weeks],
  );

test.describe("Dashboard", () => {
  test("demande les kilomètres par semaine et les garde", async ({ page }) => {
    await page.goto("/dashboard.html#kilometres");
    const field = page.getByRole("spinbutton", {
      name: /Combien de kilomètres cours-tu par semaine/,
    });
    const save = page.getByRole("button", {
      name: "Enregistrer mes kilomètres",
    });
    const status = page.locator("[data-weekly-km-status]");

    await field.fill("2");
    await save.click();
    await expect(status).toContainText("entre 5 et 200 km");
    expect(await latest(page)).toBeNull();

    await field.fill("32.5");
    await save.click();
    await expect(status).toContainText("Kilomètres enregistrés");
    await page.reload();
    await expect(field).toHaveValue("32.5");
    await expect(page.locator("[data-weekly-km-current]")).toContainText(
      "32,5 km par semaine, indiqués le",
    );
  });

  test("tient sur un écran de 320 px", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 700 });
    await page.goto("/dashboard.html#kilometres");
    await page.locator("#kilometres").scrollIntoViewIfNeeded();
    const sizes = await page
      .locator("#kilometres")
      .evaluate((form) => [form.scrollWidth, form.clientWidth]);
    expect(sizes[0]).toBeLessThanOrEqual(sizes[1]);
  });
});

for (const formula of FORMULAS) {
  test.describe(`Programme ${formula.program}`, () => {
    const { startKm } = formula;
    test("monte de 13 % par semaine de charge, plus léger ensuite", async ({
      page,
    }) => {
      await open(page, formula, { km: startKm, known: startKm });
      const km = await agendaKm(page, formula.program);
      expect(km).toHaveLength(12);
      const near = (value, expected) =>
        expect(Math.abs(value - expected)).toBeLessThan(0.8);
      // Semaines 1, 2, 3 et 5 : charge ; 4 : récupération.
      near(km[0], startKm);
      near(km[1], startKm * 1.13);
      near(km[2], startKm * 1.13 ** 2);
      near(km[3], km[2] * 0.6);
      near(km[4], startKm * 1.13 ** 3);
      // Simulation, affûtage, semaine de course : de plus en plus léger.
      const top = Math.max(...km.slice(0, 9));
      expect(km[10]).toBeLessThan(top * 0.65);
      expect(km[11]).toBeLessThan(km[10]);
      const cards = page.locator(".sbd-week-card .sbd-week-meta");
      await expect(cards.first()).toContainText(
        `Environ ${startKm} km de course à pied`,
      );
      await expect(page.locator("#main-content, main").first()).toContainText(
        `Tes kilomètres : ${startKm} km en semaine 1, puis environ 13 % de plus`,
      );
    });

    test("en douceur : 10 %", async ({ page }) => {
      await open(page, formula, {
        km: 25,
        known: 25,
        settings: { rhythm: "douceur" },
      });
      const km = await agendaKm(page, formula.program);
      expect(km[1] / km[0]).toBeGreaterThan(1.07);
      expect(km[1] / km[0]).toBeLessThan(1.13);
    });

    test("sans kilomètres indiqués : programme d'origine et lien vers le Dashboard", async ({
      page,
    }) => {
      await open(page, formula);
      expect(await agendaKm(page, formula.program)).toBeUndefined();
      await expect(
        page.getByRole("link", { name: "Indiquer mes kilomètres" }).first(),
      ).toHaveAttribute("href", "dashboard.html#kilometres");
      expect((await plan(page)).join(" ")).not.toContain("km de course à pied");
    });

    test("programme en cours : rien ne change avant le bouton, les semaines finies non plus après", async ({
      page,
    }) => {
      await open(page, formula, { from: -8, known: 30 });
      const before = await plan(page);
      expect(before.join(" ")).not.toContain("km de course à pied");
      await page
        .getByRole("button", { name: "Partir de 30 km par semaine" })
        .click();
      await expect(
        page.getByRole("button", { name: "Partir de 30 km par semaine" }),
      ).toHaveCount(0);
      const rows = (index) =>
        page
          .locator(".sbd-week-card")
          .nth(index)
          .locator("tbody tr")
          .allTextContents();
      const first = await rows(0);
      const km = await agendaKm(page, formula.program);
      expect(Math.abs(km[1] - 30)).toBeLessThan(0.8);
      await page.reload();
      expect(await rows(0)).toEqual(first);
      for (const row of first) expect(before[0]).toContain(row);
    });

    test("programme terminé : les kilomètres atteints sont retenus et repris", async ({
      page,
    }) => {
      await open(page, formula, { km: 25, known: 25 });
      const km = await agendaKm(page, formula.program);
      await validateWeeks(page, formula.program, 3);
      await page.evaluate(
        (key) =>
          window.LuxaTrainingLog.close(key, {
            reason: "completed",
            by: "member",
          }),
        formula.program,
      );
      const kept = await latest(page);
      expect(kept).toMatchObject({
        km: Math.round(km[2]),
        program: formula.program,
      });
      // Départ du programme suivant.
      expect(
        await page.evaluate(() => window.LuxaWeeklyKm.config().weeklyKm),
      ).toBe(kept.km);
      await page.goto("/dashboard.html");
      await expect(page.locator("[data-weekly-km-current]")).toContainText(
        `${kept.km} km par semaine, retenus à la fin de ton programme HYROX`,
      );
    });

    test("semaines non faites : les kilomètres ne montent pas", async ({
      page,
    }) => {
      await open(page, formula, { km: 25, known: 25 });
      await page.evaluate(
        (key) =>
          window.LuxaTrainingLog.close(key, {
            reason: "abandoned",
            by: "member",
          }),
        formula.program,
      );
      expect(await latest(page)).toMatchObject({ km: 25 });
    });
  });
}

test("questionnaire : l'étape course enregistre les kilomètres", async ({
  page,
}) => {
  await page.goto("/dashboard.html?questionnaire");
  const next = page.getByRole("button", { name: "Continuer" });
  const step = page.locator("[data-questionnaire-step]");
  await page.getByLabel("Sexe").selectOption("homme");
  await page.getByLabel("Date de naissance").fill("1996-04-12");
  await page.getByRole("spinbutton", { name: /^Poids/ }).fill("80");
  await page.getByLabel("Taille").fill("180");
  for (const number of [2, 3, 4]) {
    await next.click();
    await expect(step).toHaveText(`Étape ${number} sur 8`);
  }
  await page
    .getByRole("spinbutton", {
      name: /Combien de kilomètres cours-tu par semaine/,
    })
    .fill("28");
  await next.click();
  await expect(step).toHaveText("Étape 5 sur 8");
  expect(await latest(page)).toMatchObject({ km: 28 });
});
