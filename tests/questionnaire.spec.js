import {
  test,
  expect,
  seedStorage,
  selectDuration,
  signOut,
  SAMPLE_PROFILE,
} from "./fixtures.js";

// Questionnaire d'inscription : dashboard.html?questionnaire, ouvert par la page
// Compte à la première connexion d'un membre sans profil.
const PROFILE = "luxa-fit-profile-v1";
const PERFORMANCE = "luxa-fit-performance-v1";
const NUTRITION = "luxa-fit-nutrition-v1";
const LOG = "luxa-fit-training-log-v1";
const HYROX = "luxa-fit-hyrox-race-v1";

const read = (page, key) =>
  page.evaluate((k) => JSON.parse(localStorage.getItem(k)), key);
const next = (page) => page.getByRole("button", { name: "Continuer" }).click();
const step = (page, number) =>
  expect(page.locator("[data-questionnaire-step]")).toHaveText(
    `Étape ${number} sur 8`,
  );
/** Date de naissance de quelqu'un qui a `age` ans depuis hier ou aujourd'hui. */
const bornYearsAgo = (age, days = 0) => {
  const date = new Date();
  date.setFullYear(date.getFullYear() - age);
  date.setDate(date.getDate() + days);
  const pad = (value) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
};

async function fillIdentity(page, birthDate = "1996-04-12") {
  await page.getByLabel("Sexe").selectOption("homme");
  await page.getByLabel("Date de naissance").fill(birthDate);
  await page.getByRole("spinbutton", { name: /^Poids/ }).fill("80");
  await page.getByLabel("Taille").fill("180");
  await next(page);
  await step(page, 2);
}
/** Des étapes facultatives jusqu'au choix des programmes. */
async function skipToPrograms(page) {
  for (let number = 2; number < 8; number += 1) {
    await step(page, number);
    if (number === 5)
      await page.getByRole("radio", { name: /Non, pas encore/ }).check();
    await next(page);
  }
  await step(page, 8);
}

/** Ferme la visite guidée, jouée avant de partir (tests/welcome.spec.js). */
async function closeTour(page) {
  await expect(page.getByText(/^Visite guidée/)).toBeVisible();
  await page.keyboard.press("Escape");
}

test.use({ supabaseMode: "member" });

test.describe("Questionnaire d'inscription", () => {
  test("remplit le profil, les temps et crée les programmes choisis", async ({
    page,
  }) => {
    await page.goto("/dashboard.html?questionnaire");
    await step(page, 1);
    // Aucun poids d'exemple, et une étape à la fois.
    await expect(page.getByRole("spinbutton", { name: /^Poids/ })).toHaveValue(
      "",
    );
    await expect(page.getByLabel("Objectif principal")).toBeHidden();
    await expect(page.locator("[data-performance-form]")).toBeHidden();

    await fillIdentity(page);
    await page.getByLabel("Objectif principal").selectOption("performance");
    await page.getByLabel("Genoux", { exact: true }).check();
    await page.getByLabel("Tendon d'Achille").check();
    await next(page);

    await step(page, 3);
    await page
      .locator("[data-performance-form]")
      .getByLabel("Squat")
      .fill("140");
    await next(page);
    await step(page, 4);
    await selectDuration(page, "5 km", "22:30");
    await next(page);
    await step(page, 5);
    // La réponse est demandée, puis la catégorie et les temps si c'est oui.
    await expect(page.getByLabel("Ta catégorie")).toBeHidden();
    await next(page);
    await step(page, 5);
    await expect(page.locator("[data-questionnaire-status]")).toHaveText(
      "Réponds par oui ou par non.",
    );
    await page.getByRole("radio", { name: /^Oui/ }).check();
    // Remplir d'un coup (capture ROXFIT sur téléphone, collage sur ordinateur)
    // ou saisir : les deux sont proposés tout de suite.
    const isPhone = page.viewportSize().width <= 760;
    await expect(
      page.getByLabel(isPhone ? "Ma capture ROXFIT" : "Texte de mes résultats"),
    ).toBeVisible();
    await expect(
      page.getByRole("table", { name: "Temps HYROX modifiables" }),
    ).toBeVisible();
    // Proposée d'après le sexe, puis choisie.
    await expect(page.getByLabel("Ta catégorie")).toHaveValue("solo-open-men");
    await expect(
      page.getByLabel("Ta catégorie").getByRole("option", { name: /femme/ }),
    ).toHaveCount(0);
    await page.getByLabel("Ta catégorie").selectOption("Duo mixte");
    await selectDuration(page, "Meilleur chrono", "1:25:00");
    await next(page);
    await step(page, 6);
    await next(page);
    await step(page, 7);
    await page.getByLabel("Arachides").check();
    await next(page);

    await step(page, 8);
    await page.getByRole("radio", { name: /HYROX, 2 séances/ }).check();
    await page.getByRole("radio", { name: /Sèche/ }).check();
    await page.getByLabel("Poids cible").fill("75");
    await page.getByRole("button", { name: "Terminer" }).click();
    await closeTour(page);
    await page.waitForURL(/\/hyrox(\.html)?\?formule=2#programme$/);

    expect(await read(page, PROFILE)).toMatchObject({
      birthDate: "1996-04-12",
      weight: 80,
      goal: "performance",
      limitations: ["genoux", "achille"],
    });
    expect(await read(page, PERFORMANCE)).toMatchObject({
      squat: 140,
      fiveKm: "22:30",
      hyrox: "1:25:00",
    });
    expect((await read(page, HYROX)).profile).toMatchObject({
      format: "doubles",
      division: "open",
      gender: "mixed",
    });
    expect(await read(page, NUTRITION)).toMatchObject({
      allergens: ["arachides"],
    });
    expect((await read(page, LOG)).programs.nutrition.settings).toEqual({
      mode: "seche",
      targetKg: 75,
    });
    // La date de naissance arrive dans le compte.
    await expect
      .poll(() =>
        page.evaluate(
          () => window.__fakeSupabaseTables.profiles?.[0]?.birth_date,
        ),
      )
      .toBe("1996-04-12");
  });

  test("les étapes facultatives se passent sans rien remplir", async ({
    page,
  }) => {
    await page.goto("/dashboard.html?questionnaire");
    await fillIdentity(page);
    await skipToPrograms(page);

    // Une réponse est demandée pour chaque programme.
    await page.getByRole("button", { name: "Terminer" }).click();
    await expect(page.locator("[data-questionnaire-status]")).toContainText(
      "Choisis un programme d'entraînement",
    );
    for (const radio of await page
      .getByRole("radio", { name: /Pas maintenant/ })
      .all())
      await radio.check();
    await page.getByRole("button", { name: "Terminer" }).click();
    await closeTour(page);
    await page.waitForURL(/\/(index\.html)?$/);
    expect(await read(page, PERFORMANCE)).toBeNull();
    // La catégorie proposée d'après le sexe est gardée, sans aucun temps.
    const race = await read(page, HYROX);
    expect(race.profile).toMatchObject({ division: "open", gender: "men" });
    expect(race.segments.every(({ seconds }) => seconds === null)).toBe(true);
    expect((await read(page, LOG))?.programs ?? {}).toEqual({});
  });

  test("HYROX : « Non » masque les champs, des temps déjà enregistrés répondent oui", async ({
    page,
  }) => {
    await seedStorage(page, {
      [PERFORMANCE]: { hyrox: "1:20:00" },
    });
    await page.goto("/dashboard.html?questionnaire");
    await fillIdentity(page);
    for (const number of [2, 3, 4]) {
      await step(page, number);
      await next(page);
    }
    await step(page, 5);
    await expect(page.getByRole("radio", { name: /^Oui/ })).toBeChecked();
    await expect(page.getByLabel("Ta catégorie")).toBeVisible();
    await page.getByRole("radio", { name: /Non, pas encore/ }).check();
    await expect(page.getByLabel("Ta catégorie")).toBeHidden();
    // Répondre « Non » n'efface aucun temps.
    await next(page);
    await step(page, 6);
    expect((await read(page, PERFORMANCE)).hyrox).toBe("1:20:00");
  });

  test("bloque une étape incomplète, et Entrée fait avancer", async ({
    page,
  }) => {
    await page.goto("/dashboard.html?questionnaire");
    await next(page);
    await step(page, 1);
    expect(await read(page, PROFILE)).toBeNull();

    await page.getByLabel("Date de naissance").fill(bornYearsAgo(9));
    await page.getByRole("spinbutton", { name: /^Poids/ }).fill("80");
    await page.getByLabel("Taille").fill("180");
    await next(page);
    await step(page, 1);

    await page.getByLabel("Date de naissance").fill("1996-04-12");
    await page.getByLabel("Taille").press("Enter");
    await step(page, 2);
    await expect(
      page.getByRole("heading", { name: "Ton entraînement." }),
    ).toBeFocused();
    // Retour : la saisie est gardée.
    await page.getByRole("button", { name: "Retour" }).click();
    await expect(page.getByLabel("Taille")).toHaveValue("180");
  });

  test("refuse un poids cible dangereux", async ({ page }) => {
    await page.goto("/dashboard.html?questionnaire");
    await fillIdentity(page);
    await skipToPrograms(page);
    await page.getByRole("radio", { name: /Musculation/ }).check();
    await page.getByRole("radio", { name: /Sèche/ }).check();
    await page.getByLabel("Poids cible").fill("50");
    await page.getByRole("button", { name: "Terminer" }).click();
    await expect(page.locator("[data-questionnaire-status]")).toContainText(
      "Vise au moins",
    );
    expect((await read(page, LOG))?.programs?.nutrition).toBeUndefined();
  });

  test("avant 18 ans, aucun programme de nutrition", async ({ page }) => {
    await page.goto("/dashboard.html?questionnaire");
    await fillIdentity(page, bornYearsAgo(18, 1));
    await skipToPrograms(page);
    await expect(page.getByText("Avant 18 ans")).toBeVisible();
    await expect(page.getByRole("radio", { name: /Sèche/ })).toBeHidden();
    await page.getByRole("radio", { name: /Musculation/ }).check();
    await page.getByRole("button", { name: "Terminer" }).click();
    await closeTour(page);
    await page.waitForURL(/\/physique(\.html)?#programme$/);
  });

  test("un programme en cours n'est jamais remplacé", async ({ page }) => {
    await seedStorage(page, { [PROFILE]: SAMPLE_PROFILE });
    await page.goto("/dashboard.html?questionnaire");
    await page.evaluate(() =>
      window.LuxaTrainingLog.activate("nutrition", {
        mode: "maintien",
        targetKg: 75,
      }),
    );
    await page.getByLabel("Date de naissance").fill("1996-04-12");
    await next(page);
    await skipToPrograms(page);
    await expect(
      page.getByText("Tu as déjà un programme en cours"),
    ).toBeVisible();
    await expect(page.getByRole("radio", { name: /Sèche/ })).toBeHidden();
  });

  test("le Dashboard habituel n'affiche pas le questionnaire", async ({
    page,
  }) => {
    await page.goto("/dashboard.html");
    await expect(page.locator("[data-profile-form]")).toBeVisible();
    await expect(page.locator("[data-questionnaire-next]")).toBeHidden();
    await expect(page.locator("[data-questionnaire-title]")).toBeHidden();
    await expect(page.locator("[data-hyrox-raced]")).toBeHidden();
  });
});

test.describe("Ouverture depuis la page Compte", () => {
  const signIn = async (page) => {
    await page.evaluate(() => {
      window.__fakeSupabaseAccounts = {
        "nouveau@luxa.test": { id: "member-2", email: "nouveau@luxa.test" },
      };
    });
    const form = page.locator('[data-auth-form="signin"]');
    await form.getByLabel("E-mail").fill("nouveau@luxa.test");
    await form.locator('input[name="password"]').fill("mot-de-passe");
    await form.getByRole("button", { name: /Se connecter/ }).click();
  };

  test("première connexion sans profil : le questionnaire s'ouvre", async ({
    page,
  }) => {
    await page.goto("/compte.html");
    await signOut(page);
    await signIn(page);
    await page.waitForURL(/\/dashboard(\.html)?\?questionnaire$/);
  });

  test("lien de confirmation de l'e-mail : le questionnaire s'ouvre", async ({
    page,
  }) => {
    await page.goto("/compte.html#access_token=x&type=signup");
    await page.waitForURL(/\/dashboard(\.html)?\?questionnaire$/);
  });

  test("connexion avec un profil : la page Compte reste affichée", async ({
    page,
  }) => {
    await page.goto("/compte.html");
    await signOut(page);
    await page.evaluate(() => {
      window.__fakeSupabaseTables.profiles = [
        {
          id: "member-2",
          sex: "homme",
          age: 30,
          weight_kg: 75,
          height_cm: 180,
          goal: "muscle",
          experience: "avance",
          days_per_week: 4,
          session_minutes: 60,
          equipment: "salle",
          priority_muscle: "aucun",
          limitations: [],
          updated_at: "2026-12-01T10:00:00.000000+00:00",
        },
      ];
    });
    await signIn(page);
    await expect(page.locator("[data-sync-title]")).toHaveText(
      "Données synchronisées",
    );
    await expect(page.locator("[data-account-checklist]")).toContainText(
      "Enregistré",
    );
    await expect(page).toHaveURL(/compte/);
  });

  test("simple visite sans profil : un lien, pas de redirection", async ({
    page,
  }) => {
    await page.goto("/compte.html");
    await expect(
      page.getByRole("link", { name: "Renseigner ↗" }).first(),
    ).toHaveAttribute("href", "dashboard.html?questionnaire");
    await expect(page).toHaveURL(/compte/);
  });
});

test.describe("Date de naissance", () => {
  const load = (page) =>
    page.evaluate(() => window.LuxaAthleteProfile.load().profile);

  test("l'âge suit la date : la veille et le jour de l'anniversaire", async ({
    page,
  }) => {
    await page.goto("/dashboard.html");
    const ages = await page.evaluate(
      ([profile, dates]) =>
        dates.map(
          (birthDate) =>
            window.LuxaAthleteProfile.normalize({ ...profile, birthDate })?.age,
        ),
      [
        SAMPLE_PROFILE,
        [
          bornYearsAgo(40),
          bornYearsAgo(40, 1),
          bornYearsAgo(13),
          "1990-02-31",
          "texte",
        ],
      ],
    );
    // L'âge enregistré (30) ne compte plus dès qu'une date existe.
    expect(ages).toEqual([40, 39, undefined, undefined, undefined]);
  });

  test("un ancien profil garde son âge, puis demande la date", async ({
    page,
  }) => {
    await seedStorage(page, { [PROFILE]: SAMPLE_PROFILE });
    await page.goto("/dashboard.html");
    expect((await load(page)).age).toBe(30);
    await expect(page.locator("[data-profile-age]")).toContainText(
      "Ton profil indique 30 ans",
    );
    await page.getByLabel("Date de naissance").fill(bornYearsAgo(41));
    await expect(page.locator("[data-profile-age]")).toHaveText(
      "Tu as 41 ans.",
    );
    await page.getByRole("button", { name: /Enregistrer mon profil/ }).click();
    expect((await load(page)).age).toBe(41);
  });

  test("base sans la migration : la date reste sur l'appareil, puis part", async ({
    page,
  }) => {
    await page.addInitScript(() => {
      window.__fakeSupabaseMissingColumns =
        sessionStorage.getItem("migrated") === "1" ? [] : ["birth_date"];
    });
    await seedStorage(page, {
      [PROFILE]: { ...SAMPLE_PROFILE, birthDate: "1996-04-12" },
    });
    const row = () =>
      page.evaluate(() => window.__fakeSupabaseTables.profiles?.[0]);
    await page.goto("/dashboard.html");
    await expect.poll(async () => (await row())?.goal).toBe("muscle");
    expect((await row()).birth_date).toBeUndefined();
    await page.reload();
    await expect
      .poll(() =>
        page.evaluate(() => window.LuxaAccount.getState().unsynced.join()),
      )
      .toBe("profil");
    expect((await load(page)).birthDate).toBe("1996-04-12");

    // Migration exécutée : l'envoi se fait tout seul.
    await page.evaluate(() => sessionStorage.setItem("migrated", "1"));
    await page.reload();
    await expect.poll(async () => (await row())?.birth_date).toBe("1996-04-12");
    await expect
      .poll(() =>
        page.evaluate(() => window.LuxaAccount.getState().unsynced.length),
      )
      .toBe(0);
  });

  test("le compte remplit la date sur un autre appareil", async ({ page }) => {
    await page.addInitScript(() => {
      window.__fakeSupabaseTables.profiles ||= [
        {
          id: "member-1",
          sex: "femme",
          birth_date: "1990-01-15",
          age: 20,
          weight_kg: 60,
          height_cm: 165,
          goal: "force",
          experience: "avance",
          days_per_week: 4,
          session_minutes: 60,
          equipment: "salle",
          priority_muscle: "aucun",
          limitations: [],
          updated_at: "2026-12-01T10:00:00.000000+00:00",
        },
      ];
    });
    await page.goto("/dashboard.html");
    await expect(page.getByLabel("Date de naissance")).toHaveValue(
      "1990-01-15",
    );
    expect((await load(page)).age).toBeGreaterThan(30);
  });
});
