import { readFileSync } from "node:fs";
import { test, expect } from "./fixtures.js";

// Anciennes sessions : un onglet resté sur une ancienne version du site.
// - Le site envoie sa version (en-tête x-luxa-client) ; la base refuse les
//   créations et modifications d'une version trop ancienne
//   (window.__fakeSupabaseMinClient simule le déclencheur
//   require_current_client).
// - Le site compare sa version à /version.json et affiche un bandeau ; rien
//   n'est rechargé sans le membre.
// Deux anciennes versions sont simulées : le lot S (account.js actuel sans
// l'en-tête) et le code d'avant le lot S (upsert sans condition, via un client
// sans en-tête).
test.use({ supabaseMode: "member" });

const LOG = "luxa-fit-training-log-v1";
const ACCOUNT_JS = readFileSync(
  new URL("../js/account.js", import.meta.url),
  "utf8",
);
// Version du site de ce code (APP_VERSION de js/account.js).
const APP_VERSION = Number(ACCOUNT_JS.match(/const APP_VERSION = (\d+);/)[1]);
// account.js du lot S : identique, sans l'en-tête de version.
const LOT_S_ACCOUNT_JS = ACCOUNT_JS.replace(
  /\n\s*global: \{ headers: \{ "x-luxa-client": String\(APP_VERSION\) \} \},/,
  "",
);

const record = (page, day) =>
  page.evaluate((dayIndex) => {
    window.LuxaTrainingLog.record({
      program: "physique",
      plan: "bloc-test",
      week: 0,
      day: dayIndex,
      title: `Séance ${dayIndex}`,
      items: [{ key: "squat", label: "Squat", kind: "check", done: true }],
    });
  }, day);
const localDays = (page) =>
  page.evaluate(
    (key) =>
      JSON.parse(localStorage.getItem(key) || '{"sessions":[]}')
        .sessions.map((session) => session.day)
        .sort((a, b) => a - b),
    LOG,
  );
const remoteDays = (page) =>
  page.evaluate(() =>
    (window.__fakeSupabaseTables.training_log?.[0]?.data.sessions || [])
      .map((session) => session.day)
      .sort((a, b) => a - b),
  );
// Pendant un rechargement, la page n'a pas encore son compte.
const state = (page) =>
  page.evaluate(() => window.LuxaAccount?.getState() ?? {});
const ready = (page) =>
  expect
    .poll(async () => {
      const { user, syncing } = await state(page);
      return Boolean(user) && !syncing;
    })
    .toBe(true);
const synced = (page) =>
  expect
    .poll(async () => {
      const { user, syncing, unsynced } = await state(page);
      return Boolean(user) && !syncing && !unsynced.length;
    })
    .toBe(true);
// Un autre appareil, à jour, ajoute une séance dans le compte.
const otherDeviceAdds = (page, day) =>
  page.evaluate((dayIndex) => {
    const row = window.__fakeSupabaseTables.training_log[0];
    const [model] = row.data.sessions;
    row.data = {
      ...row.data,
      sessions: [
        ...row.data.sessions,
        {
          ...model,
          id: `physique|bloc-test|0|${dayIndex}`,
          day: dayIndex,
          title: `Séance ${dayIndex}`,
        },
      ],
    };
    row.updated_at = window.__fakeSupabaseStamp();
    sessionStorage.setItem(
      "__fakeSupabaseStore",
      JSON.stringify(window.__fakeSupabaseTables),
    );
  }, day);
// Une nouvelle version du site est en ligne.
const newVersionOnline = (page, content = {}) =>
  page.route("**/version.json", (route) =>
    route.fulfill({ json: { version: APP_VERSION + 1, ...content } }),
  );
// Le site revérifie sa version comme au retour sur un onglet ou au réseau
// retrouvé (événement réel du navigateur, sans attendre le délai).
const recheck = (page) =>
  page.evaluate(() => window.dispatchEvent(new Event("online")));
const banner = (page) =>
  page.getByRole("status").filter({
    hasText: "Une nouvelle version de LUXA FIT est disponible",
  });

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    // La base exige la version 1 (déclencheur installé).
    window.__fakeSupabaseMinClient = 1;
    // Échecs attendus : seul ce message de la console est laissé passer.
    const original = console.error;
    console.error = (...args) => {
      if (args[0] === "Synchronisation LUXA FIT impossible.") return;
      original(...args);
    };
  });
});

test("version.json et APP_VERSION portent le même numéro", async ({
  request,
}) => {
  const constant = Number(ACCOUNT_JS.match(/const APP_VERSION = (\d+);/)?.[1]);
  const file = JSON.parse(
    readFileSync(new URL("../version.json", import.meta.url), "utf8"),
  );
  expect(Number.isInteger(constant)).toBe(true);
  expect(file.version).toBe(constant);
  // Chaque version dit au membre ce qui change, la plus récente en tête.
  const versions = file.news.map((item) => item.version);
  expect(versions[0]).toBe(constant);
  expect(versions).toEqual([...versions].sort((a, b) => b - a));
  for (const { text } of file.news) expect(text).toMatch(/^.{10,140}$/);
  // Servi tel quel par le site.
  expect(await (await request.get("/version.json")).json()).toEqual(file);
});

test.describe("Session à jour", () => {
  test("1. envoie sa version et synchronise normalement, sans bandeau", async ({
    page,
  }) => {
    await page.goto("/dashboard.html");
    await synced(page);
    await record(page, 0);
    await expect.poll(() => remoteDays(page)).toEqual([0]);
    await synced(page);
    await recheck(page);
    expect((await state(page)).outdated).toBe(false);
    await expect(banner(page)).toHaveCount(0);
  });

  test("2. détecte une nouvelle version : bandeau, sans rechargement", async ({
    page,
  }) => {
    await page.goto("/dashboard.html");
    await synced(page);
    await page.evaluate(() => (window.__sameDocument = true));
    await newVersionOnline(page);
    // Page restaurée par Précédent / Suivant.
    await page.evaluate(() =>
      window.dispatchEvent(
        new PageTransitionEvent("pageshow", { persisted: true }),
      ),
    );
    await expect(banner(page)).toBeVisible();
    await expect(
      banner(page).getByRole("button", { name: "Actualiser" }),
    ).toBeVisible();
    expect(await page.evaluate(() => window.__sameDocument)).toBe(true);
    // Le bandeau tient dans l'écran, même à 320 px.
    const box = await banner(page).boundingBox();
    const width = page.viewportSize().width;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(width);
    // La synchronisation continue : l'envoi conditionnel reste sûr.
    await record(page, 0);
    await expect.poll(() => remoteDays(page)).toEqual([0]);
  });

  test("2 bis. retour sur l'onglet : vérifie la version", async ({ page }) => {
    await page.goto("/dashboard.html");
    await synced(page);
    await newVersionOnline(page);
    await page.evaluate(() => {
      Object.defineProperty(document, "visibilityState", {
        configurable: true,
        get: () => "visible",
      });
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await expect(banner(page)).toBeVisible();
  });

  test("nouveautés : seulement les versions que l'onglet n'a pas, les plus anciennes repliées", async ({
    page,
  }) => {
    await page.goto("/dashboard.html");
    await synced(page);
    const news = [5, 4, 3, 2, 1, 0].map((step) => ({
      version: APP_VERSION + step,
      text: `Nouveauté <b>numéro ${step}</b> avec une phrase assez longue pour passer à la ligne sur un téléphone.`,
    }));
    await newVersionOnline(page, { version: APP_VERSION + 5, news });
    await recheck(page);
    await expect(banner(page)).toContainText("Ce qui est nouveau");
    // Le texte est affiché tel quel, jamais lu comme du HTML.
    const lines = banner(page).getByRole("listitem");
    await expect(lines).toHaveText(news.slice(0, 3).map(({ text }) => text));
    await banner(page).getByText("Voir les 2 autres nouveautés").click();
    await expect(lines).toHaveText(news.slice(0, 5).map(({ text }) => text));
    // Même déplié, sur l'écran le plus étroit, « Actualiser » reste atteignable.
    await page.setViewportSize({ width: 320, height: 568 });
    const box = await banner(page).boundingBox();
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(320);
    const button = banner(page).getByRole("button", { name: "Actualiser" });
    await button.scrollIntoViewIfNeeded();
    await expect(button).toBeInViewport({ ratio: 1 });
  });

  test("nouveautés absentes ou mal écrites : le bandeau s'affiche sans liste", async ({
    page,
  }) => {
    await page.goto("/dashboard.html");
    await synced(page);
    await newVersionOnline(page, {
      news: [null, "texte", { version: APP_VERSION + 1 }],
    });
    await recheck(page);
    await expect(banner(page)).toBeVisible();
    await expect(banner(page)).not.toContainText("Ce qui est nouveau");
  });

  test("8. deux appareils à jour : aucune séance perdue", async ({ page }) => {
    await page.goto("/dashboard.html");
    await synced(page);
    await record(page, 0);
    await expect.poll(() => remoteDays(page)).toEqual([0]);
    await synced(page);
    // L'autre appareil écrit juste avant l'envoi de celui-ci.
    await page.evaluate(() => {
      let done = false;
      window.__fakeSupabaseBeforeWrite = (table) => {
        if (table !== "training_log" || done) return;
        done = true;
        const row = window.__fakeSupabaseTables.training_log[0];
        const [model] = row.data.sessions;
        row.data = {
          ...row.data,
          sessions: [
            ...row.data.sessions,
            { ...model, id: "physique|bloc-test|0|7", day: 7 },
          ],
        };
        row.updated_at = window.__fakeSupabaseStamp();
      };
    });
    await record(page, 1);
    await expect.poll(() => remoteDays(page)).toEqual([0, 1, 7]);
    await synced(page);
    expect(await localDays(page)).toEqual([0, 1, 7]);
  });

  test("9. fichier de version en panne : aucun bandeau, aucune donnée touchée", async ({
    page,
  }) => {
    await page.goto("/dashboard.html");
    await synced(page);
    await record(page, 0);
    await expect.poll(() => remoteDays(page)).toEqual([0]);
    await synced(page);

    // Trois pannes, tour à tour : réseau coupé, fichier absent, réponse illisible.
    // Données dans la page : le navigateur journaliserait lui-même une vraie coupure.
    await page.evaluate(() => {
      const original = window.fetch;
      const answers = [
        () => Promise.reject(new TypeError("Failed to fetch")),
        () => new Response("absent", { status: 404 }),
        () => new Response("<html>pas du JSON</html>"),
      ];
      window.__versionChecks = 0;
      window.fetch = async (url, options) => {
        if (url !== "/version.json") return original(url, options);
        return answers[window.__versionChecks++ % answers.length]();
      };
    });
    for (const count of [1, 2, 3]) {
      await recheck(page);
      await expect
        .poll(() => page.evaluate(() => window.__versionChecks))
        .toBeGreaterThanOrEqual(count);
    }

    await expect(banner(page)).toHaveCount(0);
    expect((await state(page)).outdated).toBe(false);
    expect(await localDays(page)).toEqual([0]);
    expect(await remoteDays(page)).toEqual([0]);
    await record(page, 1);
    await expect.poll(() => remoteDays(page)).toEqual([0, 1]);
  });
});

test.describe("Actualiser", () => {
  test("6. le membre reste connecté et garde ses données après l'actualisation", async ({
    page,
  }) => {
    await page.goto("/dashboard.html");
    await synced(page);
    await record(page, 0);
    await expect.poll(() => remoteDays(page)).toEqual([0]);
    await synced(page);
    await newVersionOnline(page);
    await recheck(page);
    await page.evaluate(() => (window.__sameDocument = true));
    await banner(page).getByRole("button", { name: "Actualiser" }).click();
    // Rien en attente, aucune séance en cours : la page se recharge.
    await expect
      .poll(() => page.evaluate(() => window.__sameDocument ?? false))
      .toBe(false);
    await synced(page);
    expect((await state(page)).user?.email).toBe("membre@luxa.test");
    expect(await localDays(page)).toEqual([0]);
  });

  test("7. séance en cours : jamais rechargée seule, avertissement avant d'actualiser", async ({
    page,
  }) => {
    await page.goto("/dashboard.html");
    await synced(page);
    const draft = JSON.stringify({ id: "physique|bloc-test|0|0", step: 2 });
    await page.evaluate(
      (value) => sessionStorage.setItem("luxa-session-draft", value),
      draft,
    );
    await page.evaluate(() => (window.__sameDocument = true));
    await newVersionOnline(page);
    await recheck(page);
    await expect(banner(page)).toBeVisible();
    // Nouvelles vérifications : toujours aucun rechargement.
    await recheck(page);
    await page.waitForTimeout(500);
    expect(await page.evaluate(() => window.__sameDocument)).toBe(true);

    await banner(page).getByRole("button", { name: "Actualiser" }).click();
    await expect(banner(page)).toContainText("Une séance est en cours");
    expect(await page.evaluate(() => window.__sameDocument)).toBe(true);
    await banner(page)
      .getByRole("button", { name: "Actualiser quand même" })
      .click();
    await expect
      .poll(() => page.evaluate(() => window.__sameDocument ?? false))
      .toBe(false);
    // La séance en cours survit à l'actualisation.
    expect(
      await page.evaluate(() => sessionStorage.getItem("luxa-session-draft")),
    ).toBe(draft);
  });

  test("10. données pas encore envoyées : dit la vérité, puis les envoie après l'actualisation", async ({
    page,
  }) => {
    await page.goto("/dashboard.html");
    await synced(page);
    await record(page, 0);
    await expect.poll(() => remoteDays(page)).toEqual([0]);
    await synced(page);
    // Le compte est injoignable : la séance 1 reste sur l'appareil.
    await page.evaluate(
      () => (window.__fakeSupabaseFail = { training_log: "réseau coupé" }),
    );
    await record(page, 1);
    await expect
      .poll(async () => (await state(page)).unsynced)
      .toEqual(["séances et programmes"]);

    await newVersionOnline(page);
    await recheck(page);
    await page.evaluate(() => (window.__sameDocument = true));
    await banner(page).getByRole("button", { name: "Actualiser" }).click();
    await expect(banner(page)).toContainText(
      "Pas encore enregistré dans ton compte : séances et programmes",
    );
    await expect(banner(page)).not.toContainText(
      /sauvegardé|enregistrées? dans ton compte\./,
    );
    expect(await page.evaluate(() => window.__sameDocument)).toBe(true);

    await banner(page)
      .getByRole("button", { name: "Actualiser quand même" })
      .click();
    await expect
      .poll(() => page.evaluate(() => window.__sameDocument ?? false))
      .toBe(false);
    // Après l'actualisation (réseau revenu), la séance part vers le compte.
    expect(await localDays(page)).toEqual([0, 1]);
    await expect.poll(() => remoteDays(page)).toEqual([0, 1]);
    await synced(page);
  });
});

test.describe("Ancienne session", () => {
  // Code actuel sans l'en-tête : comme le lot S pour la base. Le vrai code du
  // lot S n'a pas de bandeau : il affiche seulement l'erreur (page Compte).
  test("3 et 5. version refusée par la base : ne remplace rien, garde ses données puis les envoie une fois à jour", async ({
    page,
  }) => {
    await page.goto("/dashboard.html");
    await synced(page);
    await record(page, 0);
    await expect.poll(() => remoteDays(page)).toEqual([0]);
    await synced(page);
    await otherDeviceAdds(page, 5);

    // L'onglet tourne encore avec le code du lot S (sans l'en-tête).
    expect(LOT_S_ACCOUNT_JS).not.toBe(ACCOUNT_JS);
    await page.route("**/js/account.js", (route) =>
      route.fulfill({
        contentType: "application/javascript",
        body: LOT_S_ACCOUNT_JS,
      }),
    );
    await page.reload();
    await ready(page);
    await record(page, 1);
    await expect
      .poll(async () => (await state(page)).unsynced)
      .toEqual(["séances et programmes"]);
    // Le compte garde la séance de l'autre appareil ; rien n'est remplacé.
    expect(await remoteDays(page)).toEqual([0, 5]);
    expect(await localDays(page)).toContain(1);
    const { error, outdated } = await state(page);
    expect(error).toContain("trop ancienne");
    expect(error).toContain("Tes données restent sur cet appareil");
    expect(outdated).toBe(true);
    await expect(banner(page)).toBeVisible();

    // Une fois à jour, tout est réuni sans perte.
    await page.unroute("**/js/account.js");
    await page.reload();
    await expect.poll(() => remoteDays(page)).toEqual([0, 1, 5]);
    await synced(page);
    expect(await localDays(page)).toEqual([0, 1, 5]);
  });

  test("3. code d'avant le lot S (upsert sans condition) : ne peut pas écraser une ligne", async ({
    page,
  }) => {
    await page.goto("/dashboard.html");
    await synced(page);
    await record(page, 0);
    await expect.poll(() => remoteDays(page)).toEqual([0]);
    await synced(page);
    await otherDeviceAdds(page, 5);

    // Ce qu'écrivait l'ancien code : un upsert du journal entier, sans version.
    const result = await page.evaluate(async () => {
      const legacy = window.supabase.createClient("https://x", "k");
      const stale = { format: 2, sessions: [] };
      const [upsert, update, profile] = await Promise.all([
        legacy
          .from("training_log")
          .upsert({ user_id: "member-1", data: stale }),
        legacy
          .from("training_log")
          .update({ data: stale })
          .eq("user_id", "member-1"),
        legacy.from("profiles").upsert({ id: "member-1", weight_kg: 50 }),
      ]);
      return [
        upsert.error?.message,
        update.error?.message,
        profile.error?.message,
      ];
    });
    for (const message of result)
      expect(message).toContain("luxa-client-outdated");
    expect(await remoteDays(page)).toEqual([0, 5]);
  });

  test("4. ne peut pas recréer des données effacées", async ({ page }) => {
    await page.goto("/dashboard.html");
    await synced(page);
    await record(page, 0);
    await expect.poll(() => remoteDays(page)).toEqual([0]);
    await synced(page);
    // « Effacer mes données en ligne » sur un autre appareil.
    await page.evaluate(() => {
      window.__fakeSupabaseTables.training_log = [];
    });

    const error = await page.evaluate(async () => {
      const legacy = window.supabase.createClient("https://x", "k");
      const { error } = await legacy.from("training_log").upsert({
        user_id: "member-1",
        data: JSON.parse(localStorage.getItem("luxa-fit-training-log-v1")),
      });
      const inserted = await legacy.from("training_log").insert({
        user_id: "member-1",
        data: { format: 2, sessions: [] },
      });
      return [error?.message, inserted.error?.message];
    });
    for (const message of error)
      expect(message).toContain("luxa-client-outdated");
    expect(
      await page.evaluate(() => window.__fakeSupabaseTables.training_log),
    ).toEqual([]);
    // L'appareil garde sa copie.
    expect(await localDays(page)).toEqual([0]);
  });

  test("restent permis à une ancienne version : effacer ses données et changer son nom affiché", async ({
    page,
  }) => {
    await page.goto("/dashboard.html");
    await synced(page);
    await record(page, 0);
    await expect.poll(() => remoteDays(page)).toEqual([0]);
    await synced(page);
    const errors = await page.evaluate(async () => {
      const legacy = window.supabase.createClient("https://x", "k");
      const name = await legacy
        .from("profiles")
        .update({ display_name: "Lucas" })
        .eq("id", "member-1");
      const erase = await legacy
        .from("training_log")
        .delete()
        .eq("user_id", "member-1");
      return [name.error, erase.error];
    });
    expect(errors).toEqual([null, null]);
    expect(
      await page.evaluate(() => window.__fakeSupabaseTables.training_log),
    ).toEqual([]);
  });
});
