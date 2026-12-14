import { test, expect } from "./fixtures.js";

// Synchronisation avec le compte : aucune donnée ne disparaît en silence
// (deux appareils, panne, déconnexion, horloge décalée).
const LOG = "luxa-fit-training-log-v1";

const record = (page, day, date) =>
  page.evaluate(
    ([dayIndex, isoDate]) => {
      window.LuxaTrainingLog.record({
        program: "physique",
        plan: "bloc-test",
        week: 0,
        day: dayIndex,
        title: `Séance ${dayIndex}`,
        ...(isoDate ? { date: isoDate } : {}),
        items: [{ key: "squat", label: "Squat", kind: "check", done: true }],
      });
    },
    [day, date],
  );
const localDays = (page) =>
  page.evaluate(
    (key) =>
      JSON.parse(localStorage.getItem(key) || '{"sessions":[]}')
        .sessions.map((session) => session.day)
        .sort(),
    LOG,
  );
const remoteDays = (page) =>
  page.evaluate(() =>
    (window.__fakeSupabaseTables.training_log?.[0]?.data.sessions || [])
      .map((session) => session.day)
      .sort(),
  );
const unsynced = (page) =>
  page.evaluate(() => window.LuxaAccount.getState().unsynced);

test.describe("Synchronisation du compte", () => {
  test.use({ supabaseMode: "member" });

  test.beforeEach(async ({ page }) => {
    await page.goto("/dashboard.html");
    await expect
      .poll(() =>
        page.evaluate(() => {
          const state = window.LuxaAccount.getState();
          return Boolean(state.user && !state.syncing && state.lastSync);
        }),
      )
      .toBe(true);
  });

  test("deux appareils : les séances des deux sont gardées, une séance annulée ne revient pas", async ({
    page,
  }) => {
    await record(page, 0);
    await record(page, 1);
    await expect.poll(() => remoteDays(page)).toEqual([0, 1]);

    // Un autre appareil annule la séance 0 et valide la séance 2.
    await page.evaluate(() => {
      const row = window.__fakeSupabaseTables.training_log[0];
      const [, kept] = row.data.sessions;
      row.data = {
        ...row.data,
        sessions: [
          kept,
          { ...kept, id: "physique|bloc-test|0|2", day: 2, title: "Séance 2" },
        ],
      };
      row.updated_at = new Date(Date.now() + 1000).toISOString();
    });
    // Cet appareil, resté ouvert, valide la séance 3.
    await record(page, 3);
    await expect.poll(() => remoteDays(page)).toEqual([1, 2, 3]);
    expect(await localDays(page)).toEqual([1, 2, 3]);
    expect(await unsynced(page)).toEqual([]);
  });

  test("deux appareils : une séance corrigée garde sa correction et sa date", async ({
    page,
  }) => {
    const day = "2026-01-05T10:00:00.000Z";
    await record(page, 0, day);
    await expect.poll(() => remoteDays(page)).toEqual([0]);

    // Un autre appareil corrige la séance : même date, révision suivante.
    await page.evaluate(() => {
      const row = window.__fakeSupabaseTables.training_log[0];
      const [session] = row.data.sessions;
      const corrected = {
        ...session,
        rev: 1,
        items: [{ ...session.items[0], done: false }],
      };
      row.data = { ...row.data, sessions: [corrected] };
      row.updated_at = new Date(Date.now() + 1000).toISOString();
    });
    // Cet appareil, resté sur l'ancienne version, valide une autre séance.
    await record(page, 1);
    await expect.poll(() => remoteDays(page)).toEqual([0, 1]);
    const first = await page.evaluate(
      () => window.__fakeSupabaseTables.training_log[0].data.sessions[0],
    );
    expect(first.items[0].done).toBe(false);
    expect(first.date).toBe(day);
  });

  test("deux appareils : pesées et allergies sont réunies", async ({
    page,
  }) => {
    await page.evaluate(() => {
      window.LuxaNutrition.savePreferences({
        allergens: ["lait"],
        diet: "aucun",
      });
      window.LuxaNutrition.addWeighIn("2026-01-05", 75);
    });
    const remote = () =>
      page.evaluate(() => window.__fakeSupabaseTables.nutrition?.[0]?.data);
    await expect.poll(async () => (await remote())?.weighIns.length).toBe(1);

    await page.evaluate(() => {
      const row = window.__fakeSupabaseTables.nutrition[0];
      row.data = {
        ...row.data,
        allergens: ["lait", "arachides"],
        weighIns: [...row.data.weighIns, { date: "2026-01-12", kg: 74.5 }],
      };
      row.updated_at = new Date(Date.now() + 1000).toISOString();
      window.LuxaNutrition.savePreferences({
        allergens: ["lait", "oeufs"],
        diet: "aucun",
      });
      window.LuxaNutrition.addWeighIn("2026-01-19", 74);
    });
    await expect
      .poll(async () => (await remote()).weighIns.map((entry) => entry.kg))
      .toEqual([75, 74.5, 74]);
    expect((await remote()).allergens.sort()).toEqual([
      "arachides",
      "lait",
      "oeufs",
    ]);
  });

  test("horloge de l'appareil en retard : la modification locale est envoyée", async ({
    page,
  }) => {
    await record(page, 0);
    await expect.poll(() => remoteDays(page)).toEqual([0]);
    await page.evaluate(async () => {
      window.__fakeSupabaseTables.training_log[0].updated_at =
        "2099-01-01T00:00:00.000Z";
      await window.LuxaAccount.syncNow();
    });
    await record(page, 1);
    await page.evaluate(() => window.LuxaAccount.syncNow());
    expect(await localDays(page)).toEqual([0, 1]);
    expect(await remoteDays(page)).toEqual([0, 1]);
  });

  test("se déconnecter juste après une séance l'envoie d'abord", async ({
    page,
  }) => {
    await record(page, 0);
    await page.evaluate(() => window.LuxaAccount.signOut());
    expect(await remoteDays(page)).toEqual([0]);
    expect(await page.evaluate((key) => localStorage.getItem(key), LOG)).toBe(
      null,
    );
  });

  test("effacer ses données en ligne ne les renvoie pas depuis l'appareil", async ({
    page,
  }) => {
    await record(page, 0);
    await expect.poll(() => remoteDays(page)).toEqual([0]);
    await page.evaluate(async () => {
      await window.LuxaAccount.deleteRemoteData();
      await window.LuxaAccount.syncNow();
    });
    expect(await remoteDays(page)).toEqual([]);
    expect(await localDays(page)).toEqual([]);
  });
});

// Pannes simulées : le message d'erreur de la console est attendu ici.
test.describe("Synchronisation en panne", () => {
  test.use({ supabaseMode: "member" });

  test.beforeEach(async ({ page }) => {
    // L'échec est écrit dans la console : on le laisse passer, lui seul.
    await page.addInitScript(() => {
      const original = console.error;
      console.error = (...args) => {
        if (args[0] === "Synchronisation LUXA FIT impossible.") return;
        original(...args);
      };
    });
    await page.goto("/compte.html");
    await expect(page.locator('[data-account-view="signed-in"]')).toBeVisible();
    await expect(page.locator("[data-sync-title]")).toHaveText(
      "Données synchronisées",
    );
    await page.addScriptTag({ url: "/js/training-log.js" });
    await page.evaluate(() => {
      window.__fakeSupabaseFail = { training_log: "réseau coupé" };
    });
  });

  test("un type en échec est nommé, et n'empêche pas les autres", async ({
    page,
  }) => {
    await record(page, 0);
    await expect(page.locator("[data-sync-title]")).toHaveText(
      "Synchronisation interrompue",
    );
    // Une autre donnée est bien envoyée, sans effacer l'alerte.
    await page.evaluate(() => {
      localStorage.setItem(
        "luxa-fit-nutrition-v1",
        JSON.stringify({ weighIns: [{ date: "2026-01-05", kg: 75 }] }),
      );
      window.dispatchEvent(new CustomEvent("luxafit:nutritionchange"));
    });
    await expect
      .poll(() =>
        page.evaluate(() => window.__fakeSupabaseTables.nutrition?.length),
      )
      .toBe(1);
    await expect(page.locator("[data-sync-text]")).toContainText(
      "À envoyer : séances et programmes",
    );

    // Réseau revenu : l'envoi reprend tout seul.
    await page.evaluate(() => {
      window.__fakeSupabaseFail = {};
      window.dispatchEvent(new Event("online"));
    });
    await expect(page.locator("[data-sync-title]")).toHaveText(
      "Données synchronisées",
    );
    expect(await remoteDays(page)).toEqual([0]);
  });

  test("se déconnecter avec des données non envoyées demande confirmation", async ({
    page,
  }) => {
    await record(page, 0);
    const button = page.getByRole("button", { name: "Se déconnecter" });

    page.once("dialog", (dialog) => {
      expect(dialog.message()).toContain("séances et programmes");
      return dialog.dismiss();
    });
    await button.click();
    await expect(page.locator("[data-sign-out-status]")).toContainText(
      "Déconnexion annulée",
    );
    expect(await localDays(page)).toEqual([0]);

    page.once("dialog", (dialog) => dialog.accept());
    await button.click();
    await expect(
      page.locator('[data-account-view="signed-out"]'),
    ).toBeVisible();
    expect(await page.evaluate((key) => localStorage.getItem(key), LOG)).toBe(
      null,
    );
  });

  test("session expirée : seul ce qui n'a pas été envoyé reste, pour ce compte", async ({
    page,
  }) => {
    await page.evaluate(() =>
      localStorage.setItem("luxa-fit-hyrox-target-v1", "or"),
    );
    await record(page, 0);
    await page.evaluate(() =>
      window.supabase.createClient("", "").auth.signOut(),
    );
    await expect(
      page.locator('[data-account-view="signed-out"]'),
    ).toBeVisible();
    expect(await localDays(page)).toEqual([0]);
    const { target, owner } = await page.evaluate(() => ({
      target: localStorage.getItem("luxa-fit-hyrox-target-v1"),
      owner: JSON.parse(localStorage.getItem("luxa-fit-sync-meta-v1")).owner,
    }));
    expect(target).toBe(null);
    expect(owner).toBe("member-1");
  });
});
