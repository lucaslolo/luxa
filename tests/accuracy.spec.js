import {
  test,
  expect,
  seedStorage,
  selectDuration,
  inDays,
  SAMPLE_PROFILE,
} from "./fixtures.js";

// Exactitude des calculs : les ajustements convergent vers le niveau réel, et
// aucun chiffre ne vient d'une autre personne que le membre.
const PERFORMANCE = {
  bench: 100,
  squat: 140,
  deadlift: 180,
  fiveKm: "27:00",
  tenKm: "56:00",
  hyrox: "2:05:00",
};

test.use({ supabaseMode: "member" });

test.describe("Ajustement selon les séances", () => {
  test("une allure tenue à −5 % reste à −5 %, une charge aussi", async ({
    page,
  }) => {
    await page.goto("/course.html");
    const factors = await page.evaluate(() => {
      const Log = window.LuxaTrainingLog;
      const out = { speed: [], load: [], time: [] };
      for (let day = 0; day < 6; day += 1) {
        const speed = Log.speedAdjustment("hyrox").factor;
        const load = Log.strengthAdjustment("hyrox", "squat").factor;
        const time = Log.timeAdjustment("hyrox", "station-row").factor;
        Log.record({
          program: "hyrox",
          plan: "essai",
          week: 0,
          day,
          title: "Essai",
          date: `2026-01-0${day + 1}T10:00:00.000Z`,
          items: [
            {
              // L'athlète court toujours à 95 % de l'allure d'origine.
              key: "course",
              label: "Course",
              kind: "run",
              done: false,
              target: { speed: 12 * speed, ...Log.appliedTarget(speed) },
              actual: { speed: 12 * 0.95 },
            },
            {
              // Il soulève toujours 95 kg pour 100 kg prévus au départ.
              key: "squat",
              label: "Squat",
              kind: "strength",
              done: false,
              target: {
                sets: 3,
                reps: 5,
                load: 100 * load,
                ...Log.appliedTarget(load),
              },
              actual: { reps: 5, load: 95 },
            },
            {
              key: "station-row",
              label: "Rameur",
              kind: "time",
              done: false,
              target: { seconds: 60 * time, ...Log.appliedTarget(time) },
              actual: { seconds: 63 },
            },
          ],
        });
        out.speed.push(Log.speedAdjustment("hyrox").factor);
        out.load.push(Log.strengthAdjustment("hyrox", "squat").factor);
        out.time.push(Log.timeAdjustment("hyrox", "station-row").factor);
      }
      return out;
    });
    factors.speed.forEach((value) => expect(value).toBeCloseTo(0.95, 3));
    factors.load.forEach((value) => expect(value).toBeCloseTo(0.95, 3));
    factors.time.forEach((value) => expect(value).toBeCloseTo(1.05, 3));
  });

  test("des réussites répétées ne cumulent pas les hausses", async ({
    page,
  }) => {
    await page.goto("/course.html");
    const factor = await page.evaluate(() => {
      const Log = window.LuxaTrainingLog;
      for (let day = 0; day < 6; day += 1) {
        Log.record({
          program: "hyrox",
          plan: "essai",
          week: 0,
          day,
          title: "Essai",
          date: `2026-01-0${day + 1}T10:00:00.000Z`,
          items: [
            {
              key: "squat",
              label: "Squat",
              kind: "strength",
              done: true,
              target: {
                reps: 5,
                load: 100,
                ...Log.appliedTarget(
                  Log.strengthAdjustment("hyrox", "squat").factor,
                ),
              },
            },
          ],
        });
      }
      return Log.strengthAdjustment("hyrox", "squat").factor;
    });
    expect(factor).toBeCloseTo(1.01, 3);
  });
});

test.describe("HYROX sans splits saisis", () => {
  const validate = async (page) => {
    await page.goto("/hyrox.html");
    await page.getByRole("button", { name: /Valider mon programme/ }).click();
    await expect(page.locator("#hyrox-program-results")).toBeVisible();
  };

  test("la course est estimée d'après le chrono du membre, sans pénalité", async ({
    page,
  }) => {
    await seedStorage(page, {
      "luxa-fit-profile-v1": SAMPLE_PROFILE,
      "luxa-fit-performance-v1": PERFORMANCE,
    });
    await validate(page);
    // Tableau replié dans « Comprendre mon programme ».
    const table = page.locator(".hyrox-target-table");
    // 47 % de 2 h 05 : 58 min 45 s, et non les 41 min de l'auteur.
    await expect(
      table.locator("tr").filter({ hasText: "8 × 1 km" }),
    ).toContainText("58:45 *");
    await expect(table).not.toContainText("Pénalités");
    await expect(table.locator("tfoot")).toContainText("2:05:00");
    // L'analyse n'affiche aucun temps tant que rien n'est saisi.
    await expect(page.locator("[data-hyrox-run-total]")).toHaveText("—");
    await expect(page.locator("[data-hyrox-overall-total]")).toHaveText("—");
  });

  test("les temps se saisissent au Dashboard et s'analysent sur la page HYROX", async ({
    page,
  }) => {
    await page.goto("/hyrox.html");
    const analysis = page.locator("#analyse-temps");
    await expect(analysis.getByText("Aucun temps enregistré")).toBeVisible();
    await expect(analysis.locator("[data-hyrox-analysis]")).toBeHidden();
    await analysis.getByRole("link", { name: "Saisir mes temps" }).click();

    const times = page.locator("[data-hyrox-times]");
    await selectDuration(times, "Temps 1000m SkiErg, facultatif", "05:30");

    await page.goto("/hyrox.html");
    await expect(analysis.getByText("Aucun temps enregistré")).toBeHidden();
    await analysis.getByText("Voir chaque temps").click();
    await expect(
      analysis.getByRole("row", { name: /1000m SkiErg/ }),
    ).toContainText("05:30");
    // Une seule saisie : seuls les choix de catégorie restent modifiables ici.
    await expect(analysis.locator("input")).toHaveCount(0);
  });

  test("les anciennes valeurs de départ enregistrées sont ignorées, les vrais temps gardés", async ({
    page,
  }) => {
    await page.goto("/dashboard.html");
    const result = await page.evaluate(() => {
      const data = window.luxaHyroxRaceData;
      const runs = [204, 364, 311, 323, 312, 310, 309, 344];
      const snapshot = data.getSnapshot();
      const stored = (skiErg) => ({
        version: 1,
        profile: { ...snapshot.profile, division: "pro" },
        segments: snapshot.segments.map((segment) => ({
          ...segment,
          seconds:
            segment.kind === "run"
              ? runs[Number(segment.id.slice(3)) - 1]
              : segment.id === "skiErg"
                ? skiErg
                : null,
        })),
        runTotalSeconds: 2473,
        roxzoneSeconds: 505,
        bestRunSeconds: 309,
        penaltySeconds: 15,
      });
      const read = (value) => {
        localStorage.setItem(data.storageKey, JSON.stringify(value));
        data.reload();
        const { runTimesEntered, roxzoneSeconds, profile } = data.analyze();
        return [runTimesEntered, roxzoneSeconds, profile.division];
      };
      return { old: read(stored(null)), real: read(stored(270)) };
    });
    expect(result.old).toEqual([0, null, "pro"]);
    expect(result.real).toEqual([8, 505, "pro"]);
  });
});

test("Course : de nouveaux chronos recalculent le plan validé", async ({
  page,
}) => {
  await seedStorage(page, {
    "luxa-fit-profile-v1": SAMPLE_PROFILE,
    "luxa-fit-performance-v1": PERFORMANCE,
    "luxa-fit-goals-v1": {
      running: {
        distance: 10,
        time: 3000,
        start: inDays(0),
        date: inDays(70),
        weeklyKm: 25,
        longestKm: 8,
        frequency: 3,
      },
    },
    "luxa-fit-training-log-v1": {
      sessions: [],
      starts: { running: inDays(0) },
      programs: { running: { since: inDays(0), settings: {} } },
    },
  });
  await page.goto("/course.html");
  const results = page.locator("#running-program-results");
  await expect(results).toBeVisible();
  const before = await results.textContent();
  await page.evaluate((performance) => {
    const next = { ...performance, fiveKm: "24:00", tenKm: "50:30" };
    const newValue = JSON.stringify(next);
    localStorage.setItem("luxa-fit-performance-v1", newValue);
    window.dispatchEvent(
      new StorageEvent("storage", { key: "luxa-fit-performance-v1", newValue }),
    );
  }, PERFORMANCE);
  await expect(results).toBeVisible();
  expect(await results.textContent()).not.toBe(before);
  await expect(results).toContainText("50:30");
});
