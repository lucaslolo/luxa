import {
  test,
  expect,
  seedStorage,
  SAMPLE_PROFILE,
  signOut,
} from "./fixtures.js";

test.describe("Compte : sans Supabase configuré", () => {
  test("la page explique que le site fonctionne sans compte", async ({
    page,
  }) => {
    await page.goto("/compte.html");
    await expect(
      page.locator('[data-account-view="unconfigured"]'),
    ).toBeVisible();
    await expect(page.locator('[data-account-view="signed-out"]')).toBeHidden();
    // L'en-tête reste sur « Mon compte » (pas de connexion possible).
    await expect(page.locator("[data-account-label]")).toHaveText("Mon compte");
  });
});

test.describe("Compte : avec un faux SDK Supabase (aucun réseau)", () => {
  test.use({ supabaseMode: "fake" });

  test.beforeEach(async ({ page }) => {
    await page.goto("/compte.html");
    await expect(
      page.locator('[data-account-view="signed-out"]'),
    ).toBeVisible();
  });

  test("affiche le formulaire de connexion et l'état déconnecté", async ({
    page,
  }) => {
    await expect(page.locator("[data-account-label]")).toHaveText("Connexion");
    await expect(
      page.getByRole("tab", { name: "Se connecter" }),
    ).toHaveAttribute("aria-selected", "true");
    // Le SDK factice a bien été utilisé, avec l'URL de test.
    const calls = await page.evaluate(() => window.__fakeSupabaseCalls);
    expect(calls[0]).toEqual([
      "createClient",
      "https://luxa-test.invalid",
      "sb_publishable_test",
    ]);
  });

  test("les onglets se pilotent à la souris et au clavier", async ({
    page,
  }) => {
    const signin = page.getByRole("tab", { name: "Se connecter" });
    const signup = page.getByRole("tab", { name: "Créer un compte" });

    await signup.click();
    await expect(signup).toHaveAttribute("aria-selected", "true");
    await expect(page.locator('[data-auth-form="signup"]')).toBeVisible();
    await expect(page.locator('[data-auth-form="signin"]')).toBeHidden();
    // Le clic place le focus dans le premier champ du formulaire.
    await expect(
      page.locator('[data-auth-form="signup"] input').first(),
    ).toBeFocused();

    // Navigation au clavier depuis la liste d'onglets.
    await signup.focus();
    await page.keyboard.press("ArrowLeft");
    await expect(signin).toBeFocused();
    await expect(signin).toHaveAttribute("aria-selected", "true");
    await expect(page.locator('[data-auth-form="signin"]')).toBeVisible();

    // Le focus reste sur les onglets : on peut enchaîner les flèches.
    await page.keyboard.press("ArrowRight");
    await expect(signup).toBeFocused();
    await expect(signup).toHaveAttribute("aria-selected", "true");
  });

  test("un mauvais mot de passe affiche une erreur en français", async ({
    page,
  }) => {
    const form = page.locator('[data-auth-form="signin"]');
    await form.getByLabel("E-mail").fill("athlete@example.com");
    await form.locator('input[name="password"]').fill("mauvais-mdp");
    await form.getByRole("button", { name: /Se connecter/ }).click();

    await expect(page.locator("[data-auth-status]")).toHaveText(
      "E-mail ou mot de passe incorrect.",
    );
    await expect(page.locator("[data-auth-status]")).toHaveAttribute(
      "data-state",
      "error",
    );
  });

  test("le formulaire refuse un mot de passe trop court sans appeler le serveur", async ({
    page,
  }) => {
    const form = page.locator('[data-auth-form="signin"]');
    await form.getByLabel("E-mail").fill("athlete@example.com");
    await form.locator('input[name="password"]').fill("court");
    await form.getByRole("button", { name: /Se connecter/ }).click();

    const calls = await page.evaluate(() =>
      window.__fakeSupabaseCalls.map(([name]) => name),
    );
    expect(calls).not.toContain("signInWithPassword");
  });

  test("le bouton afficher / masquer le mot de passe fonctionne", async ({
    page,
  }) => {
    const form = page.locator('[data-auth-form="signin"]');
    const password = form.locator('input[name="password"]');
    await expect(password).toHaveAttribute("type", "password");
    await form
      .getByRole("button", { name: "Afficher le mot de passe" })
      .click();
    await expect(password).toHaveAttribute("type", "text");
    await form.getByRole("button", { name: "Masquer le mot de passe" }).click();
    await expect(password).toHaveAttribute("type", "password");
  });
});

test.describe("Compte : supprimer son compte", () => {
  test.use({ supabaseMode: "member" });

  const remove = async (page) => {
    page.on("dialog", (dialog) => dialog.accept());
    await page.goto("/compte.html#effacer");
    await page.getByRole("button", { name: "Supprimer mon compte" }).click();
  };

  test("le compte et les données de l'appareil sont supprimés", async ({
    page,
  }) => {
    await page.addInitScript(() => (window.__fakeSupabaseDeleteAccount = true));
    await seedStorage(page, { "luxa-fit-profile-v1": SAMPLE_PROFILE });
    await remove(page);
    await expect(page.locator("[data-auth-status]")).toHaveText(
      "Ton compte et toutes tes données ont été supprimés.",
    );
    expect(
      await page.evaluate(() => localStorage.getItem("luxa-fit-profile-v1")),
    ).toBeNull();
  });

  test("sans la migration : rien n'est effacé, et la page l'explique", async ({
    page,
  }) => {
    await seedStorage(page, { "luxa-fit-profile-v1": SAMPLE_PROFILE });
    await remove(page);
    await expect(page.locator("[data-delete-account-status]")).toContainText(
      "rien n'a été effacé",
    );
    expect(
      await page.evaluate(() => localStorage.getItem("luxa-fit-profile-v1")),
    ).not.toBeNull();
  });
});

test.describe("Compte : accord sur les données de santé", () => {
  test.use({ supabaseMode: "fake" });

  test("l'inscription demande l'accord et renvoie vers la page Confidentialité", async ({
    page,
  }) => {
    await page.goto("/compte.html#inscription");
    const form = page.locator('[data-auth-form="signup"]');
    await form.locator('input[name="displayName"]').fill("Alex");
    await form.locator('input[name="email"]').fill("alex@example.com");
    await form.locator('input[name="password"]').fill("motdepasse1");
    await form.getByLabel("Code d'invitation").fill("LUXA-ESSAI-1");
    const submit = form.getByRole("button", { name: /Créer mon compte/ });
    const calls = () =>
      page.evaluate(() => window.__fakeSupabaseCalls.map(([name]) => name));
    await submit.click();
    expect(await calls()).not.toContain("signUp");
    await form.getByRole("checkbox", { name: /données.*de santé/ }).check();
    await submit.click();
    await expect.poll(calls).toContain("signUp");
    await form.getByRole("link", { name: /mes données/ }).click();
    await expect(
      page.getByRole("heading", { level: 1, name: /Confidentialité/ }),
    ).toBeVisible();
  });
});

test.describe("Compte : inscription sur invitation", () => {
  test.use({ supabaseMode: "fake" });

  test("pas de compte sans code, code faux expliqué, bon code accepté", async ({
    page,
  }) => {
    await page.goto("/compte.html#inscription");
    await page.evaluate(() => {
      window.__fakeSupabaseInvitation = "LUXA-ESSAI-1";
    });
    const form = page.getByRole("tabpanel", { name: "Créer un compte" });
    await form.getByLabel("Prénom ou pseudo").fill("Alex");
    await form.getByLabel("Adresse e-mail").fill("alex@example.com");
    await form.locator('input[name="password"]').fill("motdepasse1");
    await form.getByRole("checkbox").check();
    const code = form.getByLabel("Code d'invitation");
    const submit = form.getByRole("button", { name: /Créer mon compte/ });
    const status = page.locator("[data-auth-status]");
    const signUps = () =>
      page.evaluate(() =>
        window.__fakeSupabaseCalls
          .filter(([name]) => name === "signUp")
          .map(([, , data]) => data.invitation_code),
      );

    await submit.click();
    expect(await signUps()).toEqual([]);

    await code.fill("AUTRE-CODE");
    await submit.click();
    await expect(status).toContainText("le code d'invitation n'est pas le bon");
    await expect(form.getByLabel("Adresse e-mail")).toHaveValue(
      "alex@example.com",
    );

    await code.fill(" LUXA-ESSAI-1 ");
    await submit.click();
    await expect(status).toContainText("Compte créé");
    expect(await signUps()).toEqual(["AUTRE-CODE", "LUXA-ESSAI-1"]);
  });
});

test.describe("Compte : membre connecté", () => {
  test.use({ supabaseMode: "member" });

  const history = (page) => page.locator("[data-history]");
  // Remplit l'historique du compte, puis attend qu'il soit affiché.
  const seedHistory = (page, rows) =>
    page.evaluate((entries) => {
      window.__fakeSupabaseTables.performance_history = entries;
      return window.LuxaAccount.syncNow();
    }, rows);
  const row = (values) => ({
    user_id: "member-1",
    recorded_at: "2026-12-01T10:00:00.000000+00:00",
    bench_kg: null,
    squat_kg: null,
    deadlift_kg: null,
    five_km_seconds: null,
    ten_km_seconds: null,
    half_marathon_seconds: null,
    marathon_seconds: null,
    hyrox_seconds: null,
    ...values,
  });

  test.beforeEach(async ({ page }) => {
    // Panne voulue : la synchronisation l'écrit dans la console.
    await page.addInitScript(() => {
      const original = console.error;
      console.error = (...args) => {
        if (args[0] === "Synchronisation LUXA FIT impossible.") return;
        original(...args);
      };
    });
    await page.goto("/compte.html");
    await expect(page.locator('[data-account-view="signed-in"]')).toBeVisible();
    await expect(history(page)).toContainText("Aucune performance");
  });

  test("une rubrique à la fois, et les onglets seulement une fois connecté", async ({
    page,
  }) => {
    const tabs = page.getByRole("navigation", {
      name: "Rubriques de mon compte",
    });
    const open = (name) =>
      tabs.getByRole("link", { name, exact: true }).click();
    const sync = page.locator("[data-sync-title]");
    const danger = page.locator(".account-danger");
    await expect(sync).toBeVisible();
    await expect(danger).toBeHidden();
    await expect(history(page)).toBeHidden();
    await open("Historique");
    await expect(history(page)).toBeVisible();
    await expect(sync).toBeHidden();
    await open("Ma page");
    await expect(page.locator("#ma-page")).toBeVisible();
    await open("Effacer");
    await expect(danger).toBeVisible();
    await page.evaluate(() => window.LuxaAccount.signOut());
    await expect(tabs).toBeHidden();
  });

  test("l'historique affiche aussi le semi-marathon et le marathon", async ({
    page,
  }) => {
    await seedHistory(page, [
      row({ half_marathon_seconds: 5723, marathon_seconds: 12605 }),
    ]);
    await expect(history(page)).toContainText("Marathon3:30:05");
    await expect(history(page)).toContainText("Semi-marathon1:35:23");
    await page.getByRole("link", { name: "Historique", exact: true }).click();
    // À 320 px, tout se lit sans défiler sur le côté.
    await page.setViewportSize({ width: 320, height: 640 });
    await expect(
      history(page).getByText("Marathon", { exact: true }),
    ).toBeVisible();
    const overflow = await history(page).evaluate(
      (box) => box.scrollWidth - box.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
  });

  test("un autre membre du même appareil ne voit jamais l'historique du précédent, même si sa synchronisation échoue", async ({
    page,
  }) => {
    await seedHistory(page, [row({ bench_kg: 123.5 })]);
    await expect(history(page)).toContainText("123,5 kg");

    await signOut(page);
    await expect(
      page.locator('[data-account-view="signed-out"]'),
    ).toBeVisible();
    await expect(history(page)).not.toContainText("123,5 kg");

    await page.evaluate(() => {
      window.__fakeSupabaseFail = { training_log: "panne" };
      window.__fakeSupabaseAccounts = {
        "autre@luxa.test": { id: "member-2", email: "autre@luxa.test" },
      };
    });
    const form = page.locator('[data-auth-form="signin"]');
    await form.getByLabel("E-mail").fill("autre@luxa.test");
    await form.locator('input[name="password"]').fill("motdepasse");
    await form.getByRole("button", { name: /Se connecter/ }).click();

    await expect(page.locator("[data-account-email]")).toHaveText(
      "autre@luxa.test",
    );
    await expect(page.locator("[data-sync-title]")).toHaveText(
      "Synchronisation interrompue",
    );
    // Son propre historique est lu, malgré la panne du journal.
    await expect(history(page)).toContainText("Aucune performance");
    await expect(history(page)).not.toContainText("123,5 kg");
    expect(
      await page.evaluate(() => window.LuxaAccount.getState().lastSync),
    ).toBeNull();
  });

  test("la déconnexion efface aussi la séance en cours, sur une page sans mode séance", async ({
    page,
  }) => {
    await page.evaluate(() =>
      sessionStorage.setItem(
        "luxa-session-draft",
        JSON.stringify({ id: "physique|bloc-test|0|0", steps: [] }),
      ),
    );
    await signOut(page);
    await expect(
      page.locator('[data-account-view="signed-out"]'),
    ).toBeVisible();
    expect(
      await page.evaluate(() => sessionStorage.getItem("luxa-session-draft")),
    ).toBeNull();
  });

  test("l'effacement des données annonce tout ce qu'il supprime", async ({
    page,
  }) => {
    await expect(page.locator(".account-danger")).toContainText("nutrition");
    let message = "";
    page.once("dialog", (dialog) => {
      message = dialog.message();
      return dialog.dismiss();
    });
    await page.getByRole("link", { name: "Effacer", exact: true }).click();
    await page
      .getByRole("button", { name: "Effacer mes données en ligne" })
      .click();
    expect(message).toContain("nutrition");
  });

  // Un profil et une séance dans le compte et sur l'appareil, puis l'effacement.
  const seedMember = async (page) => {
    await page.goto("/dashboard.html");
    await page.evaluate((profile) => {
      localStorage.setItem("luxa-fit-profile-v1", JSON.stringify(profile));
      window.dispatchEvent(new CustomEvent("luxafit:profilechange"));
      window.LuxaTrainingLog.record({
        program: "physique",
        plan: "bloc-test",
        week: 0,
        day: 0,
        title: "Séance 1",
        items: [{ key: "squat", label: "Squat", kind: "check", done: true }],
      });
    }, SAMPLE_PROFILE);
    await expect.poll(() => remote(page)).toEqual({ weight: 75, sessions: 1 });
    await page.goto("/compte.html");
    await expect(page.locator("[data-sync-title]")).toHaveText(
      "Données synchronisées",
    );
  };
  const remote = (page) =>
    page.evaluate(() => {
      const { profiles = [], training_log: log = [] } =
        window.__fakeSupabaseTables;
      return {
        weight: profiles[0]?.weight_kg ?? null,
        sessions: log[0]?.data.sessions.length ?? 0,
      };
    });
  const local = (page) =>
    page.evaluate(() => ({
      profile: localStorage.getItem("luxa-fit-profile-v1") !== null,
      log: localStorage.getItem("luxa-fit-training-log-v1") !== null,
    }));
  const erase = async (page) => {
    page.once("dialog", (dialog) => dialog.accept());
    await page.getByRole("link", { name: "Effacer", exact: true }).click();
    await page
      .getByRole("button", { name: "Effacer mes données en ligne" })
      .click();
  };
  const fail = (page, failures) =>
    page.evaluate((value) => {
      window.__fakeSupabaseFail = value;
    }, failures);

  test("un effacement interrompu dit ce qui reste, puis un second essai termine", async ({
    page,
  }) => {
    await seedMember(page);
    await fail(page, { training_log: "Failed to fetch" });
    await erase(page);

    const status = page.locator("[data-delete-status]");
    await expect(status).toContainText(
      "Pas encore effacé : séances et programmes.",
    );
    await expect(status).toContainText("Connexion au serveur impossible");
    expect(await remote(page)).toEqual({ weight: null, sessions: 1 });
    // L'appareil suit le compte : seul ce qui reste en ligne y est encore.
    expect(await local(page)).toEqual({ profile: false, log: true });

    // La synchronisation ne renvoie rien, et n'accuse pas un autre appareil.
    await fail(page, {});
    await page.evaluate(() => window.LuxaAccount.syncNow());
    expect(await page.evaluate(() => window.LuxaAccount.getState().error)).toBe(
      "",
    );
    expect(await remote(page)).toEqual({ weight: null, sessions: 1 });

    await erase(page);
    await expect(
      page.locator('[data-account-view="signed-out"]'),
    ).toBeVisible();
    expect(await remote(page)).toEqual({ weight: null, sessions: 0 });
    expect(await local(page)).toEqual({ profile: false, log: false });
  });

  test("réseau coupé : rien n'est retiré de l'appareil et le message le dit", async ({
    page,
  }) => {
    await seedMember(page);
    await fail(
      page,
      Object.fromEntries(
        [
          "profiles",
          "performances",
          "performance_history",
          "hyrox_race_data",
          "training_goals",
          "training_log",
          "nutrition",
          "erase_my_rankings",
        ].map((table) => [table, "Failed to fetch"]),
      ),
    );
    await erase(page);
    await expect(page.locator("[data-delete-status]")).toHaveText(
      "L'effacement n'a pas abouti. Connexion au serveur impossible. Vérifie ta connexion internet. Recommence pour tout effacer.",
    );
    expect(await local(page)).toEqual({ profile: true, log: true });
    expect(await remote(page)).toEqual({ weight: 75, sessions: 1 });
  });

  test("effacement réussi mais déconnexion en échec : le message ne dit pas que rien n'est effacé", async ({
    page,
  }) => {
    await seedMember(page);
    await fail(page, { signOut: "Failed to fetch" });
    await erase(page);
    await expect(page.locator("[data-delete-status]")).toContainText(
      "Tes données ont été effacées, en ligne et sur cet appareil, mais la déconnexion a échoué.",
    );
    expect(await remote(page)).toEqual({ weight: null, sessions: 0 });
    expect(await local(page)).toEqual({ profile: false, log: false });
  });
});

test.describe("Pseudo gardé sur l'appareil", () => {
  test.use({ supabaseMode: "member" });

  // Chaque nom affiché dans l'en-tête, du chargement à la fin de la synchronisation.
  const names = (page) => page.evaluate(() => window.__names);

  test("changer de page n'affiche jamais le début de l'e-mail", async ({
    page,
  }) => {
    await page.addInitScript(() => {
      window.__fakeSupabaseTables.profiles ||= [
        {
          id: "member-1",
          display_name: "tshoney",
          updated_at: window.__fakeSupabaseStamp(),
        },
      ];
      window.__names = [];
      window.addEventListener("luxafit:accountchange", () =>
        queueMicrotask(() =>
          window.__names.push(
            document.querySelector("[data-account-label]").textContent,
          ),
        ),
      );
    });
    const label = page.locator("[data-account-label]");
    await page.goto("/index.html");
    await expect(label).toHaveText("tshoney");

    await page.goto("/programmes.html");
    await expect(label).toHaveText("tshoney");
    await expect
      .poll(() => page.evaluate(() => window.LuxaAccount.getState().lastSync))
      .toBeTruthy();
    expect([...new Set(await names(page))]).toEqual(["tshoney"]);

    // Rien n'en reste après la déconnexion.
    await signOut(page);
    await expect(label).toHaveText("Connexion");
    expect(
      await page.evaluate(() => JSON.stringify({ ...localStorage })),
    ).not.toContain("tshoney");
  });
});
