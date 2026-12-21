import {
  test,
  expect,
  seedStorage,
  selectDuration,
  SAMPLE_PROFILE,
} from "./fixtures.js";

// États des programmes (refonte, R-A) : actif, terminé, abandonné. Fin
// automatique d'un programme daté, « J'ai terminé ce programme » sans date,
// un seul programme d'entraînement à la fois, même après une fusion entre
// deux appareils.
test.use({ supabaseMode: "member" });

const LOG = "luxa-fit-training-log-v1";
const TODAY = new Date("2027-01-04T09:00:00");
const RECORDS = {
  bench: 100,
  squat: 140,
  deadlift: 180,
  fiveKm: "22:30",
  tenKm: "47:15",
  hyrox: "1:25:00",
};
const stored = (page) =>
  page.evaluate((key) => JSON.parse(localStorage.getItem(key)), LOG);
const state = (page) => page.evaluate(() => window.LuxaAccount.getState());
const idle = (page) =>
  expect.poll(async () => (await state(page)).syncing).toBe(false);
const addDays = (iso, days) => {
  const [year, month, day] = iso.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day + days));
  return date.toISOString().slice(0, 10);
};

test.describe("fin d'un programme", () => {
  test.beforeEach(async ({ page }) => {
    await page.clock.setFixedTime(TODAY);
    await seedStorage(page, {
      "luxa-fit-profile-v1": SAMPLE_PROFILE,
      "luxa-fit-performance-v1": RECORDS,
    });
  });

  test("Hybride daté : actif pendant les 7 jours de grâce, puis terminé tout seul", async ({
    page,
  }) => {
    await page.goto("/hyrox.html?formule=2");
    const form = page.locator("[data-program-questionnaire]");
    await selectDuration(form, "Temps HYROX visé", "1:20:00");
    await form.getByLabel("Distance course").selectOption("10");
    await selectDuration(form, "Chrono course visé", "45:00");
    await form.getByLabel("Date de la course").fill("2027-03-15");
    await form
      .getByRole("button", { name: /Valider mon programme HYROX/ })
      .click();
    await expect(page.locator(".sbd-week-card").first()).toBeAttached();
    const { end } = (await stored(page)).programs.hybrid.agenda;
    expect(end).toBeTruthy();
    // Daté : pas de « J'ai terminé ce programme », il finit tout seul.
    await expect(
      page.getByRole("button", { name: "J'ai terminé ce programme" }),
    ).toHaveCount(0);

    // Le lendemain de la date de fin : toujours actif, séances enregistrables.
    await page.clock.setFixedTime(new Date(`${addDays(end, 1)}T09:00:00`));
    await page.reload();
    await expect(page.locator(".sbd-week-card").first()).toBeAttached();
    await expect(page.locator(".session-tracker").first()).toBeAttached();
    expect((await stored(page)).programs.hybrid).toBeTruthy();

    // Dernier jour de grâce (fin + 7) : encore actif.
    await page.clock.setFixedTime(new Date(`${addDays(end, 7)}T09:00:00`));
    await page.reload();
    expect((await stored(page)).programs.hybrid).toBeTruthy();

    // Fin + 8 : terminé d'office, rangé dans l'historique, questionnaire rendu.
    await page.clock.setFixedTime(new Date(`${addDays(end, 8)}T09:00:00`));
    await page.reload();
    await expect(form).toBeVisible();
    const after = await stored(page);
    expect(after.programs.hybrid).toBeUndefined();
    expect(after.past).toMatchObject([
      { program: "hybrid", reason: "completed", closedBy: "auto" },
    ]);
  });

  test("Physique sans date : « J'ai terminé ce programme » demande confirmation", async ({
    page,
  }) => {
    await page.goto("/physique.html");
    await page.getByRole("button", { name: /Valider mon programme/ }).click();
    const finish = page.getByRole("button", {
      name: "J'ai terminé ce programme",
    });
    await finish.click();
    const confirm = page.getByRole("group", {
      name: "Confirmer la fin du programme",
    });
    await expect(confirm).toBeVisible();
    await confirm.getByRole("button", { name: "Pas encore" }).click();
    await expect(confirm).toBeHidden();
    await expect(finish).toBeFocused();
    expect((await stored(page)).programs.physique).toBeTruthy();

    await finish.click();
    await confirm.getByRole("button", { name: "Oui, je l'ai terminé" }).click();
    await expect(page.getByText(/^Programme terminé\./)).toBeVisible();
    const after = await stored(page);
    expect(after.programs.physique).toBeUndefined();
    expect(after.past).toMatchObject([
      { program: "physique", reason: "completed", closedBy: "member" },
    ]);
  });

  test("abandon : enregistré comme abandonné, distinct d'une fin", async ({
    page,
  }) => {
    await page.goto("/physique.html");
    await page.getByRole("button", { name: /Valider mon programme/ }).click();
    await page.getByRole("button", { name: "Abandonner le programme" }).click();
    await page.getByRole("button", { name: "Oui, abandonner" }).click();
    await expect(page.getByText(/^Programme abandonné\./)).toBeVisible();
    expect((await stored(page)).past).toMatchObject([
      { program: "physique", reason: "abandoned", closedBy: "member" },
    ]);
  });

  test("Nutrition reste possible à côté d'un programme d'entraînement", async ({
    page,
  }) => {
    await page.goto("/physique.html");
    await page.getByRole("button", { name: /Valider mon programme/ }).click();
    await page.evaluate(() =>
      window.LuxaTrainingLog.activate("nutrition", { mode: "maintien" }),
    );
    expect(Object.keys((await stored(page)).programs).sort()).toEqual([
      "nutrition",
      "physique",
    ]);
  });
});

// Deux appareils hors ligne valident chacun un programme d'entraînement : la
// fusion en produirait deux. Rien n'est envoyé ni clôturé d'office.
test.describe("fusion entre deux appareils", () => {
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
    // Un premier journal dans le compte.
    await page.evaluate(() =>
      window.LuxaTrainingLog.activate("nutrition", { mode: "maintien" }),
    );
    await expect
      .poll(() =>
        page.evaluate(
          () => window.__fakeSupabaseTables.training_log?.[0]?.data.programs,
        ),
      )
      .toHaveProperty("nutrition");
    await idle(page);
  });

  test("deux programmes d'entraînement après fusion : envoi bloqué, le membre choisit", async ({
    page,
  }) => {
    // L'autre appareil valide Course juste avant l'écriture de celui-ci.
    await page.evaluate(() => {
      let done = false;
      window.__fakeSupabaseBeforeWrite = (table) => {
        if (table !== "training_log" || done) return;
        done = true;
        const row = window.__fakeSupabaseTables.training_log[0];
        row.data = {
          ...row.data,
          programs: {
            ...row.data.programs,
            running: { since: row.data.programs.nutrition.since, settings: {} },
          },
        };
        row.updated_at = window.__fakeSupabaseStamp();
      };
      window.LuxaTrainingLog.activate("physique", { days: 3 });
    });
    await expect
      .poll(async () => (await state(page)).error)
      .toContain("deux programmes d'entraînement sont en cours");
    const remote = () =>
      page.evaluate(
        () => window.__fakeSupabaseTables.training_log[0].data.programs,
      );
    // Le compte garde Course seul ; l'appareil garde les deux, rien de clôturé.
    expect(Object.keys(await remote()).sort()).toEqual([
      "nutrition",
      "running",
    ]);
    const local = await stored(page);
    expect(Object.keys(local.programs).sort()).toEqual([
      "nutrition",
      "physique",
      "running",
    ]);
    expect(local.past ?? []).toEqual([]);
    expect((await state(page)).unsynced).toEqual(["séances et programmes"]);

    // Le membre abandonne Physique : tout part.
    await page.evaluate(() => window.LuxaTrainingLog.abandon("physique"));
    await page.evaluate(() => window.LuxaAccount.syncNow());
    await idle(page);
    expect(Object.keys(await remote()).sort()).toEqual([
      "nutrition",
      "running",
    ]);
    expect((await state(page)).unsynced).toEqual([]);
    expect(
      await page.evaluate(
        () => window.__fakeSupabaseTables.training_log[0].data.past,
      ),
    ).toMatchObject([
      { program: "physique", reason: "abandoned", closedBy: "member" },
    ]);
  });

  // R-0 § 3.3 et § 5.2 : deux appareils qui clôturent la même instance
  // produisent le même identifiant ; l'entrée de l'appareil qui synchronise
  // gagne, sans doublon ni perte, et le journal ne bouge plus ensuite.
  test("même programme clôturé sur les deux appareils : une seule entrée, journal cohérent", async ({
    page,
  }) => {
    const remoteData = () =>
      page.evaluate(() => window.__fakeSupabaseTables.training_log[0].data);
    // Une séance enregistrée avant la clôture, des deux côtés.
    await page.evaluate(() =>
      window.LuxaTrainingLog.record({
        program: "nutrition",
        plan: "nutrition-plan",
        week: 0,
        day: 0,
        title: "Séance gardée",
        items: [
          {
            key: "repas",
            label: "Repas",
            kind: "check",
            done: true,
            target: {},
            actual: {},
          },
        ],
      }),
    );
    await expect
      .poll(async () => (await remoteData()).sessions?.length)
      .toBe(1);
    await idle(page);

    // L'autre appareil clôture « terminé » juste avant l'écriture de celui-ci,
    // qui abandonne le même programme.
    await page.evaluate(() => {
      let done = false;
      window.__fakeSupabaseBeforeWrite = (table) => {
        if (table !== "training_log" || done) return;
        done = true;
        const row = window.__fakeSupabaseTables.training_log[0];
        const { nutrition, ...programs } = row.data.programs;
        const now = new Date();
        const until = [
          now.getFullYear(),
          String(now.getMonth() + 1).padStart(2, "0"),
          String(now.getDate()).padStart(2, "0"),
        ].join("-");
        row.data = {
          ...row.data,
          programs,
          past: [
            {
              ...nutrition,
              id: `nutrition|${nutrition.since}|1`,
              program: "nutrition",
              until,
              reason: "completed",
              closedBy: "member",
            },
          ],
        };
        row.updated_at = window.__fakeSupabaseStamp();
      };
      window.LuxaTrainingLog.close("nutrition", {
        reason: "abandoned",
        by: "member",
      });
    });
    await expect
      .poll(async () => (await remoteData()).past?.[0]?.reason)
      .toBe("abandoned");
    await idle(page);

    const data = await remoteData();
    const local = await stored(page);
    // Une seule entrée, celle de l'appareil qui a synchronisé en dernier.
    expect(data.past).toHaveLength(1);
    expect(data.past[0]).toMatchObject({
      program: "nutrition",
      reason: "abandoned",
      closedBy: "member",
    });
    // Programme retiré des deux côtés, séance gardée, appareil et compte égaux.
    expect(data.programs.nutrition).toBeUndefined();
    expect(data.sessions).toHaveLength(1);
    expect(data.sessions[0].title).toBe("Séance gardée");
    for (const key of ["past", "programs", "sessions"])
      expect(local[key], key).toEqual(data[key]);
    expect((await state(page)).unsynced).toEqual([]);

    // Journal stable : une nouvelle synchronisation n'écrit plus rien.
    const before = await page.evaluate(
      () => window.__fakeSupabaseTables.training_log[0].updated_at,
    );
    await page.evaluate(() => window.LuxaAccount.syncNow());
    await idle(page);
    expect(
      await page.evaluate(
        () => window.__fakeSupabaseTables.training_log[0].updated_at,
      ),
    ).toBe(before);
    expect(await stored(page)).toEqual(local);
  });

  test("réglages du moteur modifiés sur les deux appareils : réunis champ par champ", async ({
    page,
  }) => {
    await page.evaluate(() => {
      let done = false;
      window.__fakeSupabaseBeforeWrite = (table) => {
        if (table !== "training_log" || done) return;
        done = true;
        const row = window.__fakeSupabaseTables.training_log[0];
        const nutrition = row.data.programs.nutrition;
        row.data = {
          ...row.data,
          programs: {
            ...row.data.programs,
            nutrition: { ...nutrition, config: { ailleurs: "oui" } },
          },
        };
        row.updated_at = window.__fakeSupabaseStamp();
      };
      const key = "luxa-fit-training-log-v1";
      const log = JSON.parse(localStorage.getItem(key));
      log.programs.nutrition.config = { ici: 2 };
      localStorage.setItem(key, JSON.stringify(log));
      window.dispatchEvent(
        new CustomEvent("luxafit:trainingchange", {
          detail: { program: "nutrition" },
        }),
      );
    });
    await expect
      .poll(() =>
        page.evaluate(
          () =>
            window.__fakeSupabaseTables.training_log[0].data.programs.nutrition
              .config,
        ),
      )
      .toEqual({ ailleurs: "oui", ici: 2 });
    await idle(page);
    expect((await stored(page)).programs.nutrition.config).toEqual({
      ailleurs: "oui",
      ici: 2,
    });
  });
});
