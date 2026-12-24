import {
  test,
  expect,
  seedStorage,
  inDays,
  SAMPLE_PROFILE,
  durationOf,
  signOut,
} from "./fixtures.js";

// Clés effacées de l'appareil à la déconnexion (voir js/account.js).
const DEVICE_KEYS = [
  "luxa-fit-profile-v1",
  "luxa-fit-performance-v1",
  "luxa-fit-hyrox-race-v1",
  "luxa-fit-hyrox-target-v1",
  "luxa-fit-sync-meta-v1",
  "luxa-fit-goals-v1",
  "luxa-fit-training-log-v1",
  "luxa-fit-nutrition-v1",
];

const VISITOR_PERFORMANCE = {
  bench: 80,
  squat: 100,
  deadlift: 120,
  fiveKm: "25:00",
  tenKm: "52:30",
  hyrox: "1:45:00",
};

const readKeys = (page) =>
  page.evaluate(
    (keys) => keys.map((key) => localStorage.getItem(key)),
    DEVICE_KEYS,
  );

test.describe("Espace membre : visiteur non connecté", () => {
  test.use({ supabaseMode: "fake" });

  test("« Mes données » est remplacée par une vitrine qui invite à s'inscrire", async ({
    page,
  }) => {
    await page.goto("/dashboard.html");
    const gate = page.locator("[data-account-gate]");
    await expect(
      gate.getByRole("heading", { name: /Tes données/ }),
    ).toBeVisible();
    await expect(
      gate.getByRole("link", { name: /Créer mon compte/ }),
    ).toHaveAttribute("href", "compte.html#inscription");
    await expect(
      gate.getByRole("link", { name: /J'ai déjà un compte/ }),
    ).toHaveAttribute("href", "compte.html");
    await expect(gate.getByRole("listitem")).toHaveCount(4);
    // Aucune section privée n'est visible.
    await expect(page.locator("[data-performance-form]")).toBeHidden();
    await expect(page.locator("#profil")).toBeHidden();
    // Une seule rubrique à la fois : chacune est vérifiée par son adresse.
    for (const id of ["saisie", "physiologie"]) {
      await page.goto(`/dashboard.html#${id}`);
      await expect(page.locator(`#${id}`)).not.toHaveClass(/is-tab-hidden/);
      await expect(page.locator(`#${id}`)).toBeHidden();
    }
  });

  test("un lien vers une section réservée mène à la vitrine", async ({
    page,
  }) => {
    await page.goto("/physique.html");
    await page
      .locator(".hero-actions")
      .first()
      .getByRole("link", { name: /Commencer mon programme/ })
      .click();
    await expect(page.locator("#account-gate-title")).toBeFocused();
  });

  for (const [path, heading] of [
    ["/physique.html", /Ton programme Musculation/],
    ["/force.html", /Ton bloc SBD/],
    ["/course.html", /Ton plan de course/],
    ["/hyrox.html", /Ton programme HYROX/],
    ["/hyrox.html?formule=2", /Ton programme HYROX/],
  ]) {
    test(`${path} : le programme est réservé aux membres`, async ({ page }) => {
      await page.goto(path);
      await expect(page.getByRole("heading", { name: heading })).toBeVisible();
      await expect(page.locator("#programme")).toBeHidden();
      // La partie récit reste publique.
      await expect(
        page.locator(".detail-page-hero:not([data-requires-account])"),
      ).toBeVisible();
    });
  }

  test("« Créer mon compte » ouvre directement l'inscription", async ({
    page,
  }) => {
    await page.goto("/compte.html#inscription");
    await expect(
      page.getByRole("tab", { name: "Créer un compte" }),
    ).toHaveAttribute("aria-selected", "true");
  });

  test("les pages publiques racontent le parcours de l'auteur, sans ses chronos bruts", async ({
    page,
  }) => {
    // Même avec des données sur l'appareil, le récit reste celui de l'auteur.
    await seedStorage(page, { "luxa-fit-performance-v1": VISITOR_PERFORMANCE });
    await page.goto("/course.html");
    const hero = page.locator(".detail-page-hero:not([data-requires-account])");
    await expect(hero.locator("h1")).toContainText("JE DÉTESTAIS COURIR");
    for (const part of [hero, page.locator("#progression")]) {
      for (const time of ["21:02", "50:00", "25:00"]) {
        await expect(part).not.toContainText(time);
      }
    }

    await page.goto("/physique.html");
    await expect(page.locator(".detail-page-hero:visible h1")).toContainText(
      "CONSTRUIRE DU MUSCLE",
    );
    await expect(
      page.locator(".detail-page-hero:not([data-requires-account])"),
    ).not.toContainText("56 KG");
    await expect(page.locator("#progression")).not.toContainText("56 kg");

    await page.goto("/index.html");
    await expect(page.locator(".stamp-strength strong")).toHaveText("135");
    await expect(page.locator(".stamp-running strong")).toHaveText("5 → 42");
    await expect(
      page.locator('[data-rank-system="running"]'),
    ).not.toContainText("21:02");
  });
});

test.describe("Comptes non configurés", () => {
  test("l'espace membre reste fermé et l'annonce l'ouverture prochaine", async ({
    page,
  }) => {
    await page.goto("/dashboard.html");
    await expect(page.locator("[data-account-gate-status]")).toContainText(
      "Les comptes ouvrent bientôt",
    );
    await expect(page.locator("[data-performance-form]")).toBeHidden();
  });
});

test.describe("Espace membre : connecté", () => {
  test.use({ supabaseMode: "member" });

  test("le membre voit ses propres données, le récit garde celles de l'auteur", async ({
    page,
  }) => {
    await seedStorage(page, { "luxa-fit-performance-v1": VISITOR_PERFORMANCE });
    await page.goto("/course.html");
    await expect(page.locator("[data-account-gate]")).toBeHidden();
    await expect(page.locator("[data-running-time='fiveKm']")).toHaveText(
      "25:00",
    );
    await expect(
      page.locator(".detail-page-hero:visible h1"),
    ).not.toContainText("25:00");
  });

  test("sans données, le Dashboard est vide : aucune valeur par défaut", async ({
    page,
  }) => {
    await page.goto("/dashboard.html#saisie");
    const form = page.locator("[data-performance-form]");
    await expect(form).toBeVisible();
    expect(await durationOf(form, "10 km")).toBe("0:00");
    await expect(form.getByLabel("Squat")).toHaveValue("");
  });

  test("objectifs et séances validées sont envoyés au compte", async ({
    page,
  }) => {
    await seedStorage(page, {
      "luxa-fit-profile-v1": SAMPLE_PROFILE,
      "luxa-fit-performance-v1": VISITOR_PERFORMANCE,
      "luxa-fit-goals-v1": {
        sbd: { squat: 102.5, date: inDays(70), start: inDays(0) },
      },
    });
    await page.goto("/historique.html#ameliorer");
    const card = page.locator('[data-goal-card="sbd"]');
    await card.getByLabel("Squat visé").fill("105");
    await card.getByLabel("Date visée").fill(inDays(84));
    await card.getByRole("button", { name: /Enregistrer l'objectif/ }).click();

    await expect
      .poll(() =>
        page.evaluate(
          () =>
            window.__fakeSupabaseTables.training_goals?.[0]?.data?.sbd?.squat,
        ),
      )
      .toBe(105);
    // Les performances et le profil sont aussi synchronisés.
    expect(
      await page.evaluate(
        () => window.__fakeSupabaseTables.performances?.length,
      ),
    ).toBe(1);
  });

  test("la déconnexion efface toutes les données de l'appareil", async ({
    page,
  }) => {
    await seedStorage(page, {
      "luxa-fit-profile-v1": SAMPLE_PROFILE,
      "luxa-fit-performance-v1": VISITOR_PERFORMANCE,
      "luxa-fit-goals-v1": {
        sbd: { squat: 105, date: inDays(60), start: inDays(0) },
        running: null,
        hyrox: null,
      },
      "luxa-fit-training-log-v1": {
        sessions: [],
        starts: { physique: inDays(0) },
      },
      "luxa-fit-hyrox-target-v1": "or",
      "luxa-fit-nutrition-v1": {
        allergens: ["lait"],
        diet: "aucun",
        allergiesConfirmed: inDays(0),
        weighIns: [],
        swaps: {},
      },
    });
    await page.goto("/compte.html");
    await signOut(page);
    await expect(
      page.locator('[data-account-view="signed-out"]'),
    ).toBeVisible();
    expect(await readKeys(page)).toEqual(DEVICE_KEYS.map(() => null));

    // L'espace membre est refermé.
    await page.goto("/dashboard.html");
    await expect(page.locator("[data-account-gate]")).toBeVisible();
    await expect(page.locator("[data-performance-form]")).toBeHidden();
  });
});
