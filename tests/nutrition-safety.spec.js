import {
  test,
  expect,
  inDays,
  seedStorage,
  SAMPLE_PROFILE,
} from "./fixtures.js";

// Garde-fous du programme Nutrition : mineurs, déficit suspendu, protéines
// plafonnées. Règles et limites : README.md, « Garde-fous ».
test.use({ supabaseMode: "member" });

const NUTRITION = "luxa-fit-nutrition-v1";
const LOG = "luxa-fit-training-log-v1";
const PROFILE = "luxa-fit-profile-v1";

const who = (changes) => ({ ...SAMPLE_PROFILE, ...changes });
const TEEN = who({ age: 16, weight: 62, height: 170 });

const compute = (page, profile, settings, extra = {}) =>
  page.evaluate(
    ([p, s, x]) =>
      window.LuxaNutritionScience.targets({
        profile: p,
        weighIns: [],
        settings: s,
        since: "2027-01-01",
        today: "2027-01-01",
        ...x,
      }),
    [profile, settings, extra],
  );

const seed = (page, profile, { settings, weighIns = [] } = {}) =>
  seedStorage(page, {
    [PROFILE]: profile,
    [NUTRITION]: {
      allergens: [],
      diet: "aucun",
      allergiesConfirmed: inDays(0),
      weighIns,
      swaps: {},
    },
    ...(settings
      ? {
          [LOG]: {
            sessions: [],
            starts: { nutrition: inDays(-15) },
            programs: { nutrition: { since: inDays(-15), settings } },
          },
        }
      : {}),
  });
const stored = (page, key) =>
  page.evaluate((name) => JSON.parse(localStorage.getItem(name)), key);

const target = (page) => page.locator("[data-nutrition-target]");
const menu = (page) => page.locator("[data-nutrition-menu]");
const weigh = (page) => page.locator("[data-nutrition-weigh]");
const status = (page) => page.locator("[data-nutrition-status]");
const advice = (page) =>
  page.getByRole("region", { name: /Bien manger pour grandir/ });
const validate = (page) =>
  page.getByRole("button", { name: /Valider mon programme Nutrition/ });
const choose = async (page, mode, kg) => {
  await page.getByRole("radio", { name: mode }).check();
  await page.getByLabel("Poids cible (kg)").fill(kg);
  await validate(page).click();
};

test.beforeEach(async ({ page }) => {
  await page.route("**/assets/plats/**", (route) =>
    route.fulfill({
      status: 200,
      contentType: "image/svg+xml",
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="4" height="3"/>',
    }),
  );
});

test.describe("calculs", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/nutrition.html");
  });

  test("avant 18 ans, aucun chiffre, quel que soit l'objectif", async ({
    page,
  }) => {
    for (const mode of ["seche", "maintien", "masse"]) {
      expect(
        await compute(page, who({ age: 17 }), { mode, targetKg: 70 }),
      ).toBeNull();
      expect(
        await compute(page, who({ age: 18 }), { mode, targetKg: 70 }),
      ).not.toBeNull();
    }
  });

  test("sous un IMC de 18,5, la sèche revient à la dépense estimée", async ({
    page,
  }) => {
    // 1,80 m : 18,5 correspond à 59,94 kg.
    const settings = { mode: "seche", targetKg: 59.9 };
    const low = await compute(page, who({ weight: 59.9 }), settings);
    const upkeep = await compute(page, who({ weight: 59.9 }), {
      mode: "maintien",
    });
    expect(low).toMatchObject({
      suspended: "maigreur",
      kcal: upkeep.kcal,
      protein: upkeep.protein,
      estimate: null,
    });
    const above = await compute(page, who({ weight: 60 }), {
      mode: "seche",
      targetKg: 59.95,
    });
    expect(above.suspended).toBeNull();
    expect(above.kcal).toBeLessThan(upkeep.kcal);
  });

  test("sous un IMC de 18,5, une pesée ne retire jamais de calories sous la dépense", async ({
    page,
  }) => {
    // Maintien visé à 55 kg, 58 kg pesés : sans garde-fou, −100 kcal.
    const weighIns = [{ date: "2027-01-15", kg: 58 }];
    const at = (today) =>
      compute(
        page,
        who({ weight: 58 }),
        { mode: "maintien", targetKg: 55 },
        { weighIns, today },
      );
    expect((await at("2027-01-15")).kcal).toBe((await at("2027-01-01")).kcal);
  });

  test("une cible de sèche sous un IMC de 18,5 suspend le déficit", async ({
    page,
  }) => {
    const unsafe = await compute(page, SAMPLE_PROFILE, {
      mode: "seche",
      targetKg: 55,
    });
    expect(unsafe).toMatchObject({ suspended: "cible-basse", kcal: 2680 });
    // Une prise de masse qui part de bas reste possible.
    const gain = await compute(page, who({ weight: 50 }), {
      mode: "masse",
      targetKg: 55,
    });
    expect(gain.suspended).toBeNull();
  });

  test("cible de sèche atteinte : le déficit s'arrête", async ({ page }) => {
    const done = await compute(page, who({ weight: 70 }), {
      mode: "seche",
      targetKg: 70,
    });
    const upkeep = await compute(page, who({ weight: 70 }), {
      mode: "maintien",
    });
    expect(done).toMatchObject({
      reached: true,
      suspended: "cible-atteinte",
      kcal: upkeep.kcal,
    });
  });

  test("protéines et lipides : poids plafonné à celui d'un IMC de 30", async ({
    page,
  }) => {
    const heavy = who({ weight: 150, height: 178, age: 40 });
    const cut = await compute(page, heavy, { mode: "seche", targetKg: 100 });
    // 30 × 1,78² = 95,05 kg × 2,2 g.
    expect(cut.protein).toBe(209);
    expect(cut.kcal).toBe(3000);
    expect(
      Math.abs(4 * cut.protein + 4 * cut.carbs + 9 * cut.fat - cut.kcal),
    ).toBeLessThanOrEqual(5);
    // Aucun saut autour du seuil, aucun effet en dessous.
    const at = (weight) =>
      compute(page, who({ weight, height: 180 }), {
        mode: "seche",
        targetKg: 80,
      });
    expect((await at(97)).protein).toBe(213);
    expect((await at(97.2)).protein).toBe(214);
    expect((await at(250)).protein).toBe(214);
  });

  test("poids et taille incohérents : aucun chiffre", async ({ page }) => {
    const settings = { mode: "maintien" };
    expect(await compute(page, who({ weight: 35 }), settings)).toBeNull();
    expect(
      await compute(page, who({ weight: 220, height: 150 }), settings),
    ).toBeNull();
    expect(
      await compute(page, who({ weight: 250, height: 180 }), settings),
    ).not.toBeNull();
  });
});

test.describe("mineurs", () => {
  test("conseils généraux à la place du questionnaire, sans calorie ni macro", async ({
    page,
  }) => {
    await seed(page, TEEN);
    await page.goto("/nutrition.html");
    await expect(advice(page)).toBeVisible();
    await expect(advice(page)).toContainText("médecin ou un diététicien");
    await expect(validate(page)).toBeHidden();
    await expect(page.locator("[data-program-checklist]")).toBeHidden();
    await expect(page.locator("main")).not.toContainText(/\d+\s*(kcal|g\b)/, {
      useInnerText: true,
    });
  });

  test("programme déjà validé : plus aucun chiffre, données intactes", async ({
    page,
  }) => {
    const weighIns = [
      { date: inDays(-8), kg: 63 },
      { date: inDays(-1), kg: 62 },
    ];
    await seed(page, TEEN, {
      settings: { mode: "seche", targetKg: 55 },
      weighIns,
    });
    await page.goto("/nutrition.html");
    await expect(advice(page)).toBeVisible();
    await expect(target(page)).toBeHidden();
    await expect(menu(page)).toBeHidden();
    await expect(weigh(page)).toBeHidden();
    await expect(
      page.getByRole("button", { name: "Abandonner le programme" }),
    ).toBeVisible();
    expect((await stored(page, NUTRITION)).weighIns).toEqual(weighIns);
    expect((await stored(page, LOG)).programs.nutrition.settings).toEqual({
      mode: "seche",
      targetKg: 55,
    });
  });

  test("le profil passe à 18 ans : le questionnaire revient", async ({
    page,
  }) => {
    await seed(page, TEEN);
    await page.goto("/nutrition.html");
    await expect(advice(page)).toBeVisible();
    await page.evaluate(
      ([key, profile]) => {
        localStorage.setItem(key, JSON.stringify(profile));
        window.dispatchEvent(
          new CustomEvent("luxafit:profilechange", { detail: profile }),
        );
      },
      [PROFILE, { ...TEEN, age: 18 }],
    );
    await expect(advice(page)).toBeHidden();
    await expect(validate(page)).toBeVisible();
  });

  test("accueil membre : ni calories ni poids", async ({ page }) => {
    await seed(page, TEEN, {
      settings: { mode: "seche", targetKg: 55 },
      weighIns: [{ date: inDays(-1), kg: 62 }],
    });
    await page.goto("/index.html");
    const card = page
      .locator("[data-member-programs]")
      .getByRole("article", { name: "Nutrition" });
    await expect(card).toContainText("Conseils généraux");
    await expect(card).not.toContainText(/kcal|62 kg|Compléter mon profil/);
    await expect(
      card.getByRole("link", { name: /Voir mes conseils/ }),
    ).toHaveAttribute("href", "nutrition.html#programme");
  });
});

test.describe("adultes", () => {
  test("sèche refusée sous un IMC de 18,5, sans rien enregistrer", async ({
    page,
  }) => {
    await seed(page, who({ weight: 58 }));
    await page.goto("/nutrition.html");
    await choose(page, "Sèche", "57");
    await expect(status(page)).toContainText(
      "LUXA FIT ne propose pas de sèche à ton poids actuel",
    );
    await expect(status(page)).toContainText("professionnel de santé");
    expect(await stored(page, LOG)).toBeNull();
    // Les autres objectifs restent ouverts.
    await choose(page, "Prise de masse", "65");
    await expect(page.getByText(/Programme validé le/)).toBeVisible();
  });

  test("poids cible trop bas : refusé, avec le minimum accepté", async ({
    page,
  }) => {
    await seed(page, SAMPLE_PROFILE);
    await page.goto("/nutrition.html");
    // 59,944 serait enregistré 59,9, sous la limite (59,94) : refusé aussi.
    for (const kg of ["59.9", "59.944"]) {
      await choose(page, "Sèche", kg);
      await expect(status(page)).toContainText("au moins 60 kg");
    }
    expect(await stored(page, LOG)).toBeNull();
    await choose(page, "Sèche", "60");
    await expect(page.getByText(/Programme validé le/)).toBeVisible();
  });

  test("sèche en cours devenue inadaptée : déficit suspendu et expliqué", async ({
    page,
  }) => {
    const settings = { mode: "seche", targetKg: 55 };
    await seed(page, SAMPLE_PROFILE, {
      settings,
      weighIns: [{ date: inDays(-1), kg: 75 }],
    });
    await page.goto("/nutrition.html");
    await expect(target(page).getByText("2680", { exact: true })).toBeVisible();
    await expect(target(page)).toContainText("Déficit suspendu");
    await expect(target(page)).toContainText("au moins 60 kg");
    await expect(target(page)).not.toContainText("Cible estimée");
    expect((await stored(page, LOG)).programs.nutrition).toMatchObject({
      since: inDays(-15),
      settings,
    });
  });

  test("une pesée qui passe sous le seuil annonce la suspension", async ({
    page,
  }) => {
    await seed(page, SAMPLE_PROFILE, {
      settings: { mode: "seche", targetKg: 60 },
      weighIns: [{ date: inDays(-1), kg: 61 }],
    });
    await page.goto("/nutrition.html");
    await weigh(page).getByLabel("Mon poids aujourd'hui (kg)").fill("59");
    await weigh(page)
      .getByRole("button", { name: "Enregistrer ma pesée" })
      .click();
    await expect(status(page)).toContainText("Déficit suspendu");
    await expect(target(page)).toContainText("professionnel de santé");
  });

  test("poids et taille incohérents : message, et la pesée reste corrigeable", async ({
    page,
  }) => {
    await seed(page, SAMPLE_PROFILE, {
      settings: { mode: "maintien", targetKg: 75 },
      weighIns: [{ date: inDays(0), kg: 35 }],
    });
    await page.goto("/nutrition.html");
    await expect(target(page)).toContainText("Vérifie ton poids et ta taille");
    await expect(target(page)).not.toContainText("kcal");
    await expect(menu(page)).toBeHidden();
    await weigh(page).getByLabel("Mon poids aujourd'hui (kg)").fill("75");
    await weigh(page)
      .getByRole("button", { name: "Enregistrer ma pesée" })
      .click();
    await expect(target(page).getByText("2680", { exact: true })).toBeVisible();
  });

  test("les limites des repères sont affichées", async ({ page }) => {
    await seed(page, SAMPLE_PROFILE);
    await page.goto("/nutrition.html");
    const note = page.locator(".sbd-program-note");
    await expect(note).toContainText("pas des seuils médicaux");
    await expect(note).toContainText("trouble du comportement alimentaire");
    await expect(note).toContainText("maladie rénale");
  });
});

test.describe("mise en page", () => {
  test.use({ realFonts: true });

  test("les conseils ne débordent pas", async ({ page }) => {
    await seed(page, TEEN);
    await page.goto("/nutrition.html");
    await expect(advice(page)).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    const out = await page.evaluate(() => [
      document.documentElement.scrollWidth,
      document.documentElement.clientWidth,
    ]);
    expect(out[0]).toBeLessThanOrEqual(out[1]);
  });
});
