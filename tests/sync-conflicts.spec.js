import { test, expect, SAMPLE_PROFILE } from "./fixtures.js";

// Envoi conditionnel (lot S) : un appareil n'écrase jamais une version du
// compte plus récente que celle qu'il a lue. Un autre appareil est simulé
// juste avant une écriture (window.__fakeSupabaseBeforeWrite), comme s'il
// avait écrit entre la lecture et l'écriture de cet appareil.
test.use({ supabaseMode: "member" });

const LOG = "luxa-fit-training-log-v1";
const sessionId = (day) => `physique|bloc-test|0|${day}`;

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
const state = (page) => page.evaluate(() => window.LuxaAccount.getState());
const idle = (page) =>
  expect.poll(async () => (await state(page)).syncing).toBe(false);
// Écritures envoyées au compte pour une table, depuis le dernier `resetCalls`.
const resetCalls = (page) =>
  page.evaluate(() => (window.__fakeSupabaseCalls = []));
const writes = (page, table) =>
  page.evaluate(
    (name) =>
      window.__fakeSupabaseCalls
        .filter(
          ([action, target]) =>
            target === name && ["insert", "update", "upsert"].includes(action),
        )
        .map(([action]) => action),
    table,
  );

// Un autre appareil écrit `times` fois dans le journal, chaque fois juste avant
// une écriture de cet appareil. `change` : "add" (nouvelle séance) ou "cancel"
// (séance annulée).
const otherDeviceOnWrite = (page, { times, change, days }) =>
  page.evaluate(
    ([count, kind, list]) => {
      let left = count;
      window.__fakeSupabaseBeforeWrite = (table) => {
        if (table !== "training_log" || left <= 0) return;
        const day = list[count - left];
        left -= 1;
        const row = window.__fakeSupabaseTables.training_log[0];
        const [model] = row.data.sessions;
        const sessions =
          kind === "cancel"
            ? row.data.sessions.filter((session) => session.day !== day)
            : [
                ...row.data.sessions,
                {
                  ...model,
                  id: `physique|bloc-test|0|${day}`,
                  day,
                  title: `Séance ${day}`,
                },
              ];
        row.data = { ...row.data, sessions };
        row.updated_at = window.__fakeSupabaseStamp();
      };
    },
    [times, change, days],
  );

test.describe("Envoi conditionnel", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/dashboard.html");
    await expect
      .poll(async () => {
        const { user, syncing, lastSync } = await state(page);
        return Boolean(user && !syncing && lastSync);
      })
      .toBe(true);
  });

  test("une écriture sans conflit : une création, puis une mise à jour, version gardée à la microseconde", async ({
    page,
  }) => {
    await resetCalls(page);
    await record(page, 0);
    await expect.poll(() => remoteDays(page)).toEqual([0]);
    expect(await writes(page, "training_log")).toEqual(["insert"]);

    await resetCalls(page);
    await record(page, 1);
    await expect.poll(() => remoteDays(page)).toEqual([0, 1]);
    await idle(page);
    expect(await writes(page, "training_log")).toEqual(["update"]);

    const { synced, updatedAt } = await page.evaluate(() => ({
      synced: JSON.parse(localStorage.getItem("luxa-fit-sync-meta-v1")).synced
        .log,
      updatedAt: window.__fakeSupabaseTables.training_log[0].updated_at,
    }));
    // Texte du serveur, intact : jamais converti en Date.
    expect(updatedAt).toMatch(/\.\d{6}\+00:00$/);
    expect(synced).toBe(updatedAt);
    expect((await state(page)).unsynced).toEqual([]);
  });

  test("deux appareils, champs différents de la même ligne : les deux gardés", async ({
    page,
  }) => {
    const remote = () =>
      page.evaluate(() => window.__fakeSupabaseTables.nutrition?.[0]?.data);
    await page.evaluate(() => {
      window.LuxaNutrition.savePreferences({
        allergens: ["lait"],
        diet: "aucun",
      });
      window.LuxaNutrition.addWeighIn("2026-01-05", 75);
    });
    await expect.poll(async () => (await remote())?.weighIns.length).toBe(1);
    await idle(page);

    // L'autre appareil ajoute une pesée pendant que celui-ci change les allergies.
    await page.evaluate(() => {
      let done = false;
      window.__fakeSupabaseBeforeWrite = (table) => {
        if (table !== "nutrition" || done) return;
        done = true;
        const row = window.__fakeSupabaseTables.nutrition[0];
        row.data = {
          ...row.data,
          weighIns: [...row.data.weighIns, { date: "2026-01-12", kg: 74.5 }],
        };
        row.updated_at = window.__fakeSupabaseStamp();
      };
    });
    await resetCalls(page);
    await page.evaluate(() =>
      window.LuxaNutrition.savePreferences({
        allergens: ["lait", "oeufs"],
        diet: "aucun",
      }),
    );
    await expect
      .poll(async () => (await remote()).weighIns.map((entry) => entry.kg))
      .toEqual([75, 74.5]);
    await idle(page);
    expect((await remote()).allergens.sort()).toEqual(["lait", "oeufs"]);
    // Première écriture refusée (le compte avait changé), la seconde passe.
    expect(await writes(page, "nutrition")).toEqual(["update", "update"]);
    expect((await state(page)).unsynced).toEqual([]);
  });

  test("deux appareils écrivent la même ligne au même moment : aucune séance perdue", async ({
    page,
  }) => {
    await record(page, 0);
    await expect.poll(() => remoteDays(page)).toEqual([0]);
    await idle(page);

    await otherDeviceOnWrite(page, { times: 1, change: "add", days: [2] });
    await resetCalls(page);
    await record(page, 1);
    await expect.poll(() => remoteDays(page)).toEqual([0, 1, 2]);
    await idle(page);
    expect(await localDays(page)).toEqual([0, 1, 2]);
    expect(await writes(page, "training_log")).toEqual(["update", "update"]);
    expect((await state(page)).unsynced).toEqual([]);
  });

  test("profil modifié ailleurs entre la lecture et l'écriture : la version plus récente du compte n'est pas écrasée", async ({
    page,
  }) => {
    const remoteWeight = () =>
      page.evaluate(() => window.__fakeSupabaseTables.profiles?.[0]?.weight_kg);
    const saveProfile = (weight) =>
      page.evaluate(
        ([profile, kg]) => {
          localStorage.setItem(
            "luxa-fit-profile-v1",
            JSON.stringify({ ...profile, weight: kg }),
          );
          window.dispatchEvent(new CustomEvent("luxafit:profilechange"));
        },
        [SAMPLE_PROFILE, weight],
      );
    await saveProfile(75);
    await expect.poll(remoteWeight).toBe(75);
    await idle(page);

    await page.evaluate(() => {
      let done = false;
      window.__fakeSupabaseBeforeWrite = (table) => {
        if (table !== "profiles" || done) return;
        done = true;
        const row = window.__fakeSupabaseTables.profiles[0];
        row.weight_kg = 80;
        row.updated_at = window.__fakeSupabaseStamp();
      };
    });
    await resetCalls(page);
    await saveProfile(77);
    // Le départage par l'heure est inchangé : la modification de l'autre
    // appareil, plus récente, est gardée et reprise ici.
    await expect
      .poll(() =>
        page.evaluate(
          () => JSON.parse(localStorage.getItem("luxa-fit-profile-v1")).weight,
        ),
      )
      .toBe(80);
    await idle(page);
    expect(await remoteWeight()).toBe(80);
    // Une seule écriture tentée, refusée : rien n'a été remplacé.
    expect(await writes(page, "profiles")).toEqual(["update"]);
    expect((await state(page)).unsynced).toEqual([]);
  });

  test("pseudo changé sur un autre appareil : la modification du profil faite ici n'est pas perdue", async ({
    page,
  }) => {
    const remote = () =>
      page.evaluate(() => window.__fakeSupabaseTables.profiles?.[0]);
    const saveProfile = (weight) =>
      page.evaluate(
        ([profile, kg]) => {
          localStorage.setItem(
            "luxa-fit-profile-v1",
            JSON.stringify({ ...profile, weight: kg }),
          );
          window.dispatchEvent(new CustomEvent("luxafit:profilechange"));
        },
        [SAMPLE_PROFILE, weight],
      );
    await saveProfile(75);
    await expect.poll(async () => (await remote())?.weight_kg).toBe(75);
    await idle(page);

    // Modifié ici, puis l'autre appareil change le pseudo : la ligne du
    // compte est plus récente, mais son profil d'entraînement est le même.
    await saveProfile(77);
    await page.evaluate(() => {
      const row = window.__fakeSupabaseTables.profiles[0];
      row.display_name = "Nouveau pseudo";
      row.updated_at = window.__fakeSupabaseStamp();
    });
    await expect.poll(async () => (await remote()).weight_kg).toBe(77);
    await idle(page);
    expect((await remote()).display_name).toBe("Nouveau pseudo");
    expect(
      await page.evaluate(
        () => JSON.parse(localStorage.getItem("luxa-fit-profile-v1")).weight,
      ),
    ).toBe(77);
    expect((await state(page)).unsynced).toEqual([]);
  });

  test("après « Effacer mes données en ligne » sur cet appareil, une nouvelle séance recrée la ligne", async ({
    page,
  }) => {
    await record(page, 0);
    await expect.poll(() => remoteDays(page)).toEqual([0]);
    await page.evaluate(() => window.LuxaAccount.deleteRemoteData());
    expect(await remoteDays(page)).toEqual([]);

    await resetCalls(page);
    await record(page, 1);
    await expect.poll(() => remoteDays(page)).toEqual([1]);
    await idle(page);
    expect(await writes(page, "training_log")).toEqual(["insert"]);
  });

  test("conflit qui demande une nouvelle lecture : une séance annulée ailleurs ne revient pas", async ({
    page,
  }) => {
    await record(page, 0);
    await record(page, 1);
    await expect.poll(() => remoteDays(page)).toEqual([0, 1]);
    await idle(page);

    await otherDeviceOnWrite(page, { times: 1, change: "cancel", days: [0] });
    await resetCalls(page);
    await record(page, 2);
    await expect.poll(() => remoteDays(page)).toEqual([1, 2]);
    await idle(page);
    expect(await localDays(page)).toEqual([1, 2]);
    expect(await writes(page, "training_log")).toEqual(["update", "update"]);
  });

  test("deux conflits de suite : la troisième tentative passe", async ({
    page,
  }) => {
    await record(page, 0);
    await expect.poll(() => remoteDays(page)).toEqual([0]);
    await idle(page);

    await otherDeviceOnWrite(page, { times: 2, change: "add", days: [10, 11] });
    await resetCalls(page);
    await record(page, 1);
    await expect.poll(() => remoteDays(page)).toEqual([0, 1, 10, 11]);
    await idle(page);
    expect(await writes(page, "training_log")).toEqual([
      "update",
      "update",
      "update",
    ]);
    expect((await state(page)).unsynced).toEqual([]);
  });
});

// Échecs attendus : le message de la console est laissé passer, lui seul.
test.describe("Envoi conditionnel : échecs", () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      const original = console.error;
      console.error = (...args) => {
        if (args[0] === "Synchronisation LUXA FIT impossible.") return;
        original(...args);
      };
    });
    await page.goto("/dashboard.html");
    await expect
      .poll(async () => {
        const { user, syncing, lastSync } = await state(page);
        return Boolean(user && !syncing && lastSync);
      })
      .toBe(true);
    await record(page, 0);
    await expect.poll(() => remoteDays(page)).toEqual([0]);
    await idle(page);
  });

  test("trois conflits de suite : échec, rien d'écrasé, l'appareil garde ses séances, puis tout est envoyé", async ({
    page,
  }) => {
    await otherDeviceOnWrite(page, {
      times: 3,
      change: "add",
      days: [10, 11, 12],
    });
    await resetCalls(page);
    await record(page, 1);
    await expect
      .poll(async () => (await state(page)).error)
      .toContain("le compte a changé pendant chaque envoi");
    await idle(page);
    // Trois tentatives, pas une de plus.
    expect(await writes(page, "training_log")).toEqual([
      "update",
      "update",
      "update",
    ]);
    // Le compte garde les écritures de l'autre appareil ; la séance 1, pas
    // encore envoyée, reste sur cet appareil et signalée.
    expect(await remoteDays(page)).toEqual([0, 10, 11, 12]);
    expect(await localDays(page)).toEqual([0, 1, 10, 11]);
    expect((await state(page)).unsynced).toEqual(["séances et programmes"]);

    // L'autre appareil s'arrête : l'envoi suivant réunit tout.
    await page.evaluate(() => window.LuxaAccount.syncNow());
    expect(await remoteDays(page)).toEqual([0, 1, 10, 11, 12]);
    expect(await localDays(page)).toEqual([0, 1, 10, 11, 12]);
    const { unsynced, error } = await state(page);
    expect(unsynced).toEqual([]);
    expect(error).toBe("");
  });

  test("données effacées depuis un autre appareil : jamais renvoyées, gardées ici et signalées", async ({
    page,
  }) => {
    // « Effacer mes données en ligne » sur l'autre appareil.
    await page.evaluate(() => (window.__fakeSupabaseTables.training_log = []));
    await resetCalls(page);
    await record(page, 1);
    await expect
      .poll(async () => (await state(page)).error)
      .toContain("effacé du compte depuis un autre appareil");
    await page.evaluate(() => window.LuxaAccount.syncNow());
    await idle(page);
    expect(await writes(page, "training_log")).toEqual([]);
    expect(await remoteDays(page)).toEqual([]);
    expect(await localDays(page)).toEqual([0, 1]);
    expect((await state(page)).unsynced).toEqual(["séances et programmes"]);
  });

  test("profil vidé depuis un autre appareil : pas renvoyé", async ({
    page,
  }) => {
    const profile = () =>
      page.evaluate(() => window.__fakeSupabaseTables.profiles?.[0]);
    await page.evaluate((value) => {
      localStorage.setItem("luxa-fit-profile-v1", JSON.stringify(value));
      window.dispatchEvent(new CustomEvent("luxafit:profilechange"));
    }, SAMPLE_PROFILE);
    await expect.poll(async () => (await profile())?.goal).toBe("muscle");
    await idle(page);
    // Comme deleteRemoteData : le profil est vidé, pas supprimé.
    await page.evaluate(() => {
      const row = window.__fakeSupabaseTables.profiles[0];
      Object.assign(row, { goal: null, weight_kg: null, age: null });
      row.updated_at = window.__fakeSupabaseStamp();
    });
    await resetCalls(page);
    await page.evaluate(() => window.LuxaAccount.syncNow());
    await idle(page);
    expect(await writes(page, "profiles")).toEqual([]);
    expect((await profile()).goal).toBe(null);
    expect((await state(page)).error).toContain("effacé du compte");
    expect(
      await page.evaluate(() => localStorage.getItem("luxa-fit-profile-v1")),
    ).not.toBe(null);
  });

  test("hors connexion puis de retour : séances des deux appareils réunies", async ({
    page,
  }) => {
    await page.evaluate(() => {
      window.__fakeSupabaseFail = { training_log: "réseau coupé" };
    });
    await record(page, 1);
    await expect
      .poll(async () => (await state(page)).unsynced)
      .toEqual(["séances et programmes"]);
    // Pendant ce temps, l'autre appareil ajoute une séance.
    await page.evaluate((id) => {
      const row = window.__fakeSupabaseTables.training_log[0];
      const [model] = row.data.sessions;
      row.data = {
        ...row.data,
        sessions: [...row.data.sessions, { ...model, id, day: 2 }],
      };
      row.updated_at = window.__fakeSupabaseStamp();
    }, sessionId(2));
    await page.evaluate(() => {
      window.__fakeSupabaseFail = {};
      window.dispatchEvent(new Event("online"));
    });
    await expect.poll(() => remoteDays(page)).toEqual([0, 1, 2]);
    await idle(page);
    expect(await localDays(page)).toEqual([0, 1, 2]);
    expect((await state(page)).unsynced).toEqual([]);
  });
});

// Déclencheur training_log_keep_format simulé dans le faux serveur.
test.describe("Envoi conditionnel et contrôle du format du journal", () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      window.__fakeSupabaseKeepFormat = true;
      const original = console.error;
      console.error = (...args) => {
        if (args[0] === "Synchronisation LUXA FIT impossible.") return;
        original(...args);
      };
    });
    await page.goto("/dashboard.html");
    await expect
      .poll(async () => {
        const { user, syncing, lastSync } = await state(page);
        return Boolean(user && !syncing && lastSync);
      })
      .toBe(true);
  });

  test("le journal marqué est accepté, création comme mises à jour", async ({
    page,
  }) => {
    await record(page, 0);
    await expect.poll(() => remoteDays(page)).toEqual([0]);
    await record(page, 1);
    await expect.poll(() => remoteDays(page)).toEqual([0, 1]);
    await idle(page);
    expect(
      await page.evaluate(
        () => window.__fakeSupabaseTables.training_log[0].data.format,
      ),
    ).toBe(await page.evaluate(() => window.LuxaTrainingLog.FORMAT));
    expect((await state(page)).error).toBe("");
  });

  test("refus du déclencheur : pas de nouvel essai, séances gardées sur l'appareil", async ({
    page,
  }) => {
    await record(page, 0);
    await expect.poll(() => remoteDays(page)).toEqual([0]);
    await idle(page);
    // Pour atteindre le déclencheur, la marque du compte est relevée sans
    // changer sa version (impossible avec le vrai serveur, qui date chaque
    // écriture) : la condition passe, le déclencheur refuse.
    await page.evaluate(() => {
      let done = false;
      window.__fakeSupabaseBeforeWrite = (table) => {
        if (table !== "training_log" || done) return;
        done = true;
        window.__fakeSupabaseTables.training_log[0].data.format =
          window.LuxaTrainingLog.FORMAT + 1;
      };
    });
    await resetCalls(page);
    await record(page, 1);
    await expect
      .poll(async () => (await state(page)).error)
      .toContain("Version du site trop ancienne");
    await idle(page);
    expect(await writes(page, "training_log")).toEqual(["update"]);
    expect(await remoteDays(page)).toEqual([0]);
    expect(await localDays(page)).toEqual([0, 1]);
    expect((await state(page)).unsynced).toEqual(["séances et programmes"]);
  });
});
