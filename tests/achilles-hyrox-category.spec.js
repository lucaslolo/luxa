import {
  test,
  expect,
  seedStorage,
  selectDuration,
  SAMPLE_PROFILE,
} from "./fixtures.js";

// Douleur « Tendon d'Achille » et catégorie de course HYROX, saisies dans
// Mes données et utilisées par les programmes.
const PROFILE = "luxa-fit-profile-v1";
const HYROX = "luxa-fit-hyrox-race-v1";
const read = (page, key) =>
  page.evaluate((k) => JSON.parse(localStorage.getItem(k)), key);
const saveAchilles = async (page) => {
  await seedStorage(page, {
    [PROFILE]: { ...SAMPLE_PROFILE, birthDate: "1996-04-12" },
  });
  await page.goto("/dashboard.html");
  await page.getByLabel("Tendon d'Achille").check();
  await page.getByRole("button", { name: /Enregistrer mon profil/ }).click();
};

test.use({ supabaseMode: "member" });

test.describe("Tendon d'Achille", () => {
  test("est gardé dans le compte et expliqué", async ({ page }) => {
    await saveAchilles(page);
    await expect(page.locator("[data-profile-summary]")).toContainText(
      "Tendon d'Achille : pas de sauts",
    );
    await expect
      .poll(() =>
        page.evaluate(
          () => window.__fakeSupabaseTables.profiles?.[0]?.limitations,
        ),
      )
      .toEqual(["achille"]);
    await page.goto("/course.html");
    await expect(page.locator("[data-profile-notice]")).toContainText(
      "évite les côtes et les sprints",
    );
    for (const formula of [1, 2]) {
      await page.goto(`/hyrox.html?formule=${formula}`);
      await expect(page.locator("[data-profile-notice]")).toContainText(
        "burpees sans saut",
      );
    }
  });

  test("écarte les efforts à impact, comme les genoux", async ({ page }) => {
    await page.goto("/physique.html");
    const result = await page.evaluate((profile) => {
      const { flags } = window.LuxaAthleteProfile;
      const at = (limitations) => {
        const member = { ...profile, equipment: "maison", limitations };
        return window.LuxaExercises.pick("cardio", member, flags(member))
          .exercise.id;
      };
      return {
        none: at([]),
        achilles: at(["achille"]),
        lowImpact: flags({ ...profile, limitations: ["achille"] }).lowImpact,
      };
    }, SAMPLE_PROFILE);
    expect(result.none).toBe("run-intervals");
    expect(result.achilles).not.toBe("run-intervals");
    expect(result.lowImpact).toBe(true);
  });

  test("sans la migration, le profil reste sur l'appareil sans erreur", async ({
    page,
  }) => {
    await page.addInitScript(() => {
      window.__fakeSupabaseOldLimitations = true;
    });
    const warned = page.waitForEvent("console", (message) =>
      message.text().includes("20261223200000_achilles_limitation.sql"),
    );
    await saveAchilles(page);
    await warned;
    expect((await read(page, PROFILE)).limitations).toEqual(["achille"]);
  });
});

test.describe("Catégorie HYROX", () => {
  test("proposée d'après le sexe, enregistrée au choix, avec la tranche d'âge", async ({
    page,
  }) => {
    const year = new Date().getFullYear() - 36;
    await seedStorage(page, {
      [PROFILE]: {
        ...SAMPLE_PROFILE,
        sex: "femme",
        birthDate: `${year}-01-01`,
      },
    });
    await page.goto("/dashboard.html#hyrox-performance");
    const category = page.getByLabel("Ta catégorie");
    await expect(category).toHaveValue("solo-open-women");
    expect(await read(page, HYROX)).toBeNull();

    await category.selectOption("Pro femme");
    await expect(page.getByText("Catégorie enregistrée.")).toBeVisible();
    expect((await read(page, HYROX)).profile).toEqual({
      format: "solo",
      division: "pro",
      gender: "women",
      ageGroup: "35-39",
    });
    await page.reload();
    await expect(category).toHaveValue("solo-pro-women");
  });

  test("seules les catégories du sexe du profil sont proposées", async ({
    page,
  }) => {
    const options = page
      .getByLabel("Ta catégorie")
      .locator("option:not([value=''])");
    const men = [
      "Open homme",
      "Pro homme",
      "Duo homme",
      "Duo mixte",
      "Duo Pro homme",
    ];
    // Sexe non précisé : toutes.
    await seedStorage(page, { [PROFILE]: { ...SAMPLE_PROFILE, sex: "autre" } });
    await page.goto("/dashboard.html#hyrox-performance");
    await expect(options).toHaveCount(9);

    // La liste suit le profil dès son enregistrement.
    await page.goto("/dashboard.html#profil");
    const form = page.locator("[data-profile-form]");
    await form.getByLabel("Sexe").selectOption("homme");
    await form.getByLabel("Date de naissance").fill("1996-04-12");
    await form.getByRole("button", { name: /Enregistrer mon profil/ }).click();
    await expect(options).toHaveText(men);
  });

  test("une catégorie déjà enregistrée reste visible et inchangée", async ({
    page,
  }) => {
    await seedStorage(page, {
      [PROFILE]: { ...SAMPLE_PROFILE, sex: "homme" },
    });
    await page.goto("/dashboard.html");
    await page.evaluate(() =>
      window.luxaHyroxRaceData.updateProfile({
        format: "doubles",
        division: "open",
        gender: "women",
        ageGroup: "25-29",
      }),
    );
    const before = await read(page, HYROX);
    await page.goto("/dashboard.html#hyrox-performance");
    await page.reload();
    const category = page.getByLabel("Ta catégorie");
    await expect(category).toHaveValue("doubles-open-women");
    await expect(category.locator("option:not([value=''])")).toHaveText([
      "Open homme",
      "Pro homme",
      "Duo homme",
      "Duo femme",
      "Duo mixte",
      "Duo Pro homme",
    ]);
    expect(await read(page, HYROX)).toEqual(before);
  });

  test("remplit le questionnaire des deux formules", async ({ page }) => {
    await seedStorage(page, {
      [PROFILE]: { ...SAMPLE_PROFILE, sex: "femme" },
    });
    await page.goto("/dashboard.html#hyrox-performance");
    await page.getByLabel("Ta catégorie").selectOption("Duo Pro femme");
    await expect(page.getByText("Catégorie enregistrée.")).toBeVisible();

    await page.goto("/hyrox.html?formule=1");
    await expect(page.locator("[data-hyrox-program-format]")).toHaveValue(
      "doubles",
    );
    await expect(page.locator("[data-hyrox-program-division]")).toHaveValue(
      "pro",
    );
    await expect(page.locator("[data-hyrox-program-gender]")).toHaveValue(
      "women",
    );
    await page.goto("/hyrox.html?formule=2");
    await expect(page.locator("[data-hybrid-division]")).toHaveValue("pro");
    await expect(page.locator("[data-hybrid-gender]")).toHaveValue("women");
  });

  test("une ancienne catégorie par défaut ne remplace pas le sexe du profil", async ({
    page,
  }) => {
    await seedStorage(page, {
      [PROFILE]: { ...SAMPLE_PROFILE, sex: "femme" },
    });
    // Temps saisis avant cette question : catégorie Homme par défaut.
    await page.goto("/dashboard.html");
    await page.evaluate(() =>
      window.luxaHyroxRaceData.updateSummary("roxzoneSeconds", 400),
    );
    await page.goto("/hyrox.html?formule=2");
    await expect(page.locator("[data-hybrid-gender]")).toHaveValue("women");
  });

  test("des premiers temps gardent la catégorie affichée", async ({ page }) => {
    await seedStorage(page, {
      [PROFILE]: { ...SAMPLE_PROFILE, sex: "femme" },
    });
    await page.goto("/dashboard.html#hyrox-performance");
    await selectDuration(page, "Temps Roxzone, facultatif", "06:40");
    await expect
      .poll(async () => (await read(page, HYROX))?.roxzoneSeconds)
      .toBe(400);
    expect((await read(page, HYROX)).profile.gender).toBe("women");
  });

  test("seule, elle ne compte pas comme des temps enregistrés", async ({
    page,
  }) => {
    await seedStorage(page, { [PROFILE]: SAMPLE_PROFILE });
    await page.goto("/dashboard.html#hyrox-performance");
    await page.getByLabel("Ta catégorie").selectOption("Pro homme");
    await expect
      .poll(() =>
        page.evaluate(
          () => window.__fakeSupabaseTables.hyrox_race_data?.length,
        ),
      )
      .toBe(1);
    await page.goto("/compte.html");
    await expect(
      page.locator("[data-account-checklist] li", {
        hasText: "Temps de course HYROX détaillés",
      }),
    ).toHaveClass("is-missing");
  });
});
