import {
  test,
  expect,
  seedStorage,
  selectDuration,
  durationOf,
} from "./fixtures.js";

// Chaque performance est facultative : un débutant enregistre ce qu'il connaît.
test.use({ supabaseMode: "member" });

const KEY = "luxa-fit-performance-v1";
const FULL = {
  bench: 100,
  squat: 140,
  deadlift: 180,
  fiveKm: "22:30",
  tenKm: "47:15",
  halfMarathon: "",
  marathon: "",
  hyrox: "1:25:00",
};
const stored = (page) =>
  page.evaluate((key) => JSON.parse(localStorage.getItem(key)), KEY);
const remote = (page) =>
  page.evaluate(() => window.__fakeSupabaseTables.performances?.[0]);
const save = async (page) => {
  const form = page.locator("[data-performance-form]");
  await form
    .getByRole("button", { name: /Enregistrer mes performances/ })
    .click();
  await expect(form.locator("[data-performance-status]")).toHaveText(
    "Performances enregistrées. Tes programmes sont à jour.",
  );
};

test("un seul chrono suffit : il est enregistré, classé et envoyé au compte", async ({
  page,
}) => {
  await page.goto("/dashboard.html#saisie");
  const form = page.locator("[data-performance-form]");
  await selectDuration(form, "5 km", "32:00");
  await save(page);

  expect(await stored(page)).toEqual({
    bench: "",
    squat: "",
    deadlift: "",
    fiveKm: "32:00",
    tenKm: "",
    halfMarathon: "",
    marathon: "",
    hyrox: "",
    runTest: "",
  });
  await expect(page.locator('[data-member-rank="running"]')).toContainText(
    "Bronze",
  );
  await expect(page.locator('[data-member-rank="strength"]')).toContainText(
    "Renseigne tes trois 1RM",
  );
  expect(
    await page.evaluate(() => window.luxaFitPerformance.getMemberRanks()),
  ).toEqual({ strength: null, running: "bronze", hyrox: null });

  await expect
    .poll(() => remote(page))
    .toMatchObject({
      bench_kg: null,
      five_km_seconds: 1920,
      ten_km_seconds: null,
      hyrox_seconds: null,
    });

  await page.reload();
  expect(await durationOf(form, "5 km")).toBe("32:00");
  await expect(form.getByLabel("Squat")).toHaveValue("");
});

test("une performance du compte, incomplète, arrive telle quelle sur l'appareil", async ({
  page,
}) => {
  await page.goto("/dashboard.html");
  await expect
    .poll(() =>
      page.evaluate(() => Boolean(window.LuxaAccount.getState().lastSync)),
    )
    .toBe(true);
  await page.evaluate(async () => {
    window.__fakeSupabaseTables.performances = [
      {
        user_id: "member-1",
        bench_kg: null,
        squat_kg: 90,
        deadlift_kg: null,
        five_km_seconds: null,
        ten_km_seconds: 3600,
        hyrox_seconds: null,
        half_marathon_seconds: null,
        marathon_seconds: null,
        updated_at: new Date().toISOString(),
      },
    ];
  });
  // Même référence que les tables du faux SDK : la requête suivante la lit.
  await page.evaluate(() => window.LuxaAccount.syncNow());
  expect(await stored(page)).toMatchObject({
    bench: "",
    squat: 90,
    fiveKm: "",
    tenKm: "60:00",
    hyrox: "",
  });
  await expect(
    page.locator("[data-performance-form]").getByLabel("Squat"),
  ).toHaveValue("90");
});

test("sans la migration, une performance incomplète reste sur l'appareil et est signalée", async ({
  page,
}) => {
  await page.addInitScript(() => {
    window.__fakeSupabaseOldPerformances = true;
  });
  const warned = page.waitForEvent("console", (message) =>
    message.text().includes("20261213000000_optional_performances.sql"),
  );
  await page.goto("/dashboard.html#saisie");
  await page.locator("[data-performance-form]").getByLabel("Squat").fill("80");
  await save(page);
  await warned;
  expect(await stored(page)).toMatchObject({ squat: 80, bench: "" });
  await expect
    .poll(() => page.evaluate(() => window.LuxaAccount.getState().unsynced))
    .toEqual(["performances"]);
});

test("l'historique du compte affiche « — » pour une valeur absente", async ({
  page,
}) => {
  await page.goto("/compte.html");
  await expect
    .poll(() =>
      page.evaluate(() => Boolean(window.LuxaAccount.getState().lastSync)),
    )
    .toBe(true);
  await page.evaluate(() => {
    (window.__fakeSupabaseTables.performance_history ||= []).push({
      user_id: "member-1",
      recorded_at: "2026-12-01T10:00:00Z",
      bench_kg: null,
      squat_kg: 90,
      deadlift_kg: null,
      five_km_seconds: 1920,
      ten_km_seconds: null,
      hyrox_seconds: null,
    });
    return window.LuxaAccount.syncNow();
  });
  const row = page.locator(".account-history-table tbody tr");
  await expect(row.locator("td").nth(1)).toHaveText("—");
  await expect(row.locator("td").nth(2)).toHaveText("90 kg");
  await expect(row.locator("td").nth(4)).toHaveText("32:00");
  await expect(row.locator("td").nth(6)).toHaveText("—");
});

test("HYROX : sans chrono HYROX, il est estimé d'après le 10 km, sans rang", async ({
  page,
}) => {
  await seedStorage(page, { [KEY]: { ...FULL, hyrox: "", bench: "" } });
  await page.goto("/hyrox.html");
  await expect(page.locator("[data-hyrox-five-km]")).toHaveText("22:30");
  await page
    .getByRole("button", { name: /Valider mon programme HYROX/ })
    .click();
  const results = page.locator("#hyrox-program-results");
  // 47:15 × 1,85.
  await expect(results).toContainText(
    "Chrono de départ 1:27:25 (estimé à partir de ton 10 km, à confirmer en course), pas encore de rang",
  );
  expect(
    await page.evaluate(() => window.luxaFitPerformance.getMemberRanks().hyrox),
  ).toBeNull();
});

test("test de 12 minutes : il estime le niveau, sans rang, et part dans le compte", async ({
  page,
}) => {
  await page.goto("/dashboard.html#saisie");
  const form = page.locator("[data-performance-form]");
  await form.getByLabel("Distance parcourue en 12 minutes").fill("2000");
  await expect(form.locator("[data-run-test-result]")).toContainText(
    "5 km en 32:30, 10 km en 1:10:00, HYROX en 2:10:00 environ",
  );
  await save(page);
  expect(await stored(page)).toMatchObject({ runTest: 2000, fiveKm: "" });
  expect(
    await page.evaluate(() => window.luxaFitPerformance.getMemberRanks()),
  ).toEqual({ strength: null, running: null, hyrox: null });
  await expect
    .poll(() => remote(page))
    .toMatchObject({ run_test_meters: 2000, five_km_seconds: null });
});

test("test de 12 minutes : une distance impossible est refusée", async ({
  page,
}) => {
  await page.goto("/dashboard.html#saisie");
  const form = page.locator("[data-performance-form]");
  await form.getByLabel("Distance parcourue en 12 minutes").fill("9000");
  await form
    .getByRole("button", { name: /Enregistrer mes performances/ })
    .click();
  await expect(form.locator("[data-performance-status]")).toHaveText(
    "Vérifie les champs signalés avant d'enregistrer.",
  );
  expect(await stored(page)).toBeNull();
});

test("test de 12 minutes : il suffit pour les programmes Course et HYROX", async ({
  page,
}) => {
  await seedStorage(page, { [KEY]: { runTest: 2000 } });
  await page.goto("/hyrox.html");
  await expect(
    page.locator("[data-program-checklist]").getByRole("listitem").filter({
      hasText: "Un chrono de course, ou le test de 12 minutes",
    }),
  ).toContainText("fait");
  await expect(page.locator("[data-hyrox-ten-km]")).toHaveText("≈ 1:09:48");
  await page
    .getByRole("button", { name: /Valider mon programme HYROX/ })
    .click();
  const results = page.locator("#hyrox-program-results");
  await expect(results).toContainText(
    "estimé à partir de ton test de 12 minutes",
  );
  await expect(results).toContainText("Ton 10 km estimé");
  await expect(results).not.toContainText(/NaN|undefined|null/);

  await page.evaluate(() => {
    const { LuxaGoals: Goals, LuxaTrainingLog: Log } = window;
    Goals.save("running", {
      distance: 5,
      time: 1800,
      date: Goals.addDays(Goals.today(), 56),
      weeklyKm: 12,
      longestKm: 5,
      frequency: 3,
    });
    // Un seul programme d'entraînement à la fois : HYROX est terminé avant.
    Log.close("hyrox", { reason: "completed" });
    Log.activate("running", { rank: "bronze" });
  });
  await page.goto("/course.html");
  const plan = page.locator("#running-program-results");
  await expect(plan).toContainText("niveau tiré de ton test de 12 minutes");
  await expect(plan).not.toContainText(/NaN|undefined|null/);
});

test("un vrai chrono remplace le test de 12 minutes", async ({ page }) => {
  await page.goto("/dashboard.html");
  const result = await page.evaluate(() => {
    const Goals = window.LuxaGoals;
    const records = { runTest: 1600, tenKm: "50:00" };
    return {
      ten: Goals.currentRunTime(10, records),
      five: Goals.currentRunTime(5, records).from,
      hyrox: Goals.currentHyroxTime(records),
      real: Goals.currentHyroxTime({ ...records, hyrox: "1:30:00" }),
    };
  });
  expect(result).toEqual({
    ten: { seconds: 3000, estimated: false },
    five: "10 km",
    hyrox: { seconds: 5550, estimated: true, from: "10 km" },
    real: { seconds: 5400, estimated: false },
  });
});

test("sans la colonne du test, le reste est envoyé et le test reste signalé", async ({
  page,
}) => {
  await page.addInitScript(() => {
    window.__fakeSupabaseMissingColumns = ["run_test_meters"];
  });
  const warned = page.waitForEvent("console", (message) =>
    message.text().includes("20261213010000_run_test.sql"),
  );
  await page.goto("/dashboard.html#saisie");
  const form = page.locator("[data-performance-form]");
  await form.getByLabel("Squat").fill("80");
  await form.getByLabel("Distance parcourue en 12 minutes").fill("2000");
  await save(page);
  await warned;
  await expect.poll(() => remote(page)).toMatchObject({ squat_kg: 80 });
  expect(await stored(page)).toMatchObject({ runTest: 2000 });
  await expect
    .poll(() => page.evaluate(() => window.LuxaAccount.getState().unsynced))
    .toEqual(["performances"]);
});

test("Course : sans aucun chrono, masque le plan sans erreur, puis il revient", async ({
  page,
}) => {
  await seedStorage(page, { [KEY]: FULL });
  await page.goto("/course.html");
  await page.evaluate(() => {
    const date = window.LuxaGoals.addDays(window.LuxaGoals.today(), 56);
    window.LuxaGoals.save("running", {
      distance: 10,
      time: 2700,
      date,
      weeklyKm: 30,
      longestKm: 10,
      frequency: 3,
    });
    window.LuxaTrainingLog.activate("running", { rank: "or" });
  });
  const results = page.locator("#running-program-results");
  await expect(results).toBeVisible();

  const change = (data) =>
    page.evaluate(
      ([key, value]) => {
        localStorage.setItem(key, value);
        window.dispatchEvent(
          new StorageEvent("storage", {
            key,
            newValue: value,
            storageArea: localStorage,
          }),
        );
      },
      [KEY, JSON.stringify(data)],
    );
  // Un seul chrono suffit : l'autre est estimé.
  await change({ ...FULL, tenKm: "" });
  await expect(results).toContainText("Niveau actuel estimé");
  await change({ ...FULL, fiveKm: "", tenKm: "" });
  await expect(results).toBeHidden();
  await expect(page.locator("[data-running-status]")).toContainText(
    "Enregistre un chrono de course ou fais le test de 12 minutes",
  );
  await change(FULL);
  await expect(results).toBeVisible();
});

test("objectif SBD : un mouvement sans 1RM est signalé dans l'analyse", async ({
  page,
}) => {
  await seedStorage(page, { [KEY]: { ...FULL, bench: "" } });
  await page.goto("/dashboard.html");
  const messages = await page.evaluate(() => {
    const Goals = window.LuxaGoals;
    const goal = Goals.save("sbd", {
      squat: 150,
      bench: 110,
      date: Goals.addDays(Goals.today(), 84),
    });
    return Goals.assess("sbd", goal, window.luxaFitPerformance.getPerformance())
      .messages;
  });
  expect(messages.join(" ")).toContain(
    "Développé couché : enregistre ton 1RM actuel",
  );
});
