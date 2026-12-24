import {
  test,
  expect,
  seedStorage,
  selectDuration,
  inDays,
  SAMPLE_PROFILE,
} from "./fixtures.js";

// Dernier jour d'un programme daté : le membre écrit le résultat de son test
// (Force, Course) ou de sa course (HYROX), puis lit le bilan de son programme.
// Progression des stations HYROX, d'après les temps notés après les séances.
test.use({ supabaseMode: "member" });

const LOG = "luxa-fit-training-log-v1";
const PERF = "luxa-fit-performance-v1";
const PAGES = {
  sbd: "force.html",
  running: "course.html",
  hyrox: "hyrox.html",
  hybrid: "hyrox.html?formule=2",
};
const SETTINGS = {
  sbd: { level: "expert", rank: "or" },
  running: { rank: "or" },
  hyrox: { target: "chad", rank: "or" },
  hybrid: { rank: "or", division: "open", gender: "men" },
};
const STATIONS = [
  "SkiErg",
  "Sled Push",
  "Sled Pull",
  "Burpee Broad Jump",
  "Rameur",
  "Farmers Carry",
  "Sandbag Lunges",
  "Wall Balls",
];

// Programme de 8 semaines commencé il y a `56 - left` jours : la date visée
// tombe dans `left` jours.
async function openProgram(page, program, left = 0) {
  const since = inDays(left - 55);
  const dates = { start: since, date: inDays(left) };
  const goals = {
    sbd: { squat: 150, bench: 105, deadlift: 180, ...dates },
    running: {
      distance: 10,
      time: 2700,
      weeklyKm: 30,
      longestKm: 10,
      frequency: 3,
      ...dates,
    },
    hyrox: { time: 4400, ...dates },
    hybrid: { hyroxTime: 4400, distance: 10, runTime: 2640, ...dates },
  };
  await seedStorage(page, {
    "luxa-fit-profile-v1": SAMPLE_PROFILE,
    [PERF]: {
      bench: 100,
      squat: 140,
      deadlift: 170,
      fiveKm: "22:30",
      tenKm: "46:00",
      hyrox: "1:15:00",
    },
    "luxa-fit-goals-v1": { [program]: goals[program] },
    [LOG]: {
      sessions: [],
      starts: { [program]: since },
      programs: { [program]: { since, settings: SETTINGS[program] } },
    },
  });
  await page.goto(`/${PAGES[program]}`);
  await expect(page.locator(".sbd-week-card").first()).toBeAttached();
}
const card = (page) => page.locator("[data-program-result]");
const debrief = (page) =>
  page.getByRole("region", { name: "Bilan de ton programme" });
const sessions = (page) =>
  page.evaluate((key) => JSON.parse(localStorage.getItem(key)).sessions, LOG);
const save = (page) =>
  card(page).getByRole("button", { name: "Enregistrer mon résultat" }).click();

async function fillSplits(page, { run = "04:40", station = "04:10" } = {}) {
  await page.evaluate(
    ([runTime, stationTime]) => {
      document.querySelectorAll('[name^="split-"]').forEach((input) => {
        input.value = input.name.startsWith("split-run")
          ? runTime
          : stationTime;
        input.dispatchEvent(new Event("change", { bubbles: true }));
      });
    },
    [run, station],
  );
}

test.describe("résultat final", () => {
  test("avant la dernière semaine, rien n'est demandé", async ({ page }) => {
    await openProgram(page, "running", 20);
    await expect(card(page)).toHaveCount(0);
  });

  test("la dernière semaine, la date du test est annoncée", async ({
    page,
  }) => {
    await openProgram(page, "running", 3);
    await expect(card(page)).toContainText("Ton test est le");
    await expect(card(page).locator("form")).toHaveCount(0);
  });

  test("Course : le chrono valide le test, donne le bilan et propose le record", async ({
    page,
  }) => {
    await openProgram(page, "running");
    await save(page);
    await expect(card(page).getByRole("status")).toContainText(
      "Indique ton temps sur 10 km",
    );
    await selectDuration(card(page), "Mon temps sur 10 km", "0:44:30");
    await save(page);

    await expect(debrief(page)).toContainText("44:30");
    await expect(debrief(page)).toContainText(
      "Objectif 45:00 atteint, avec 0:30 d'avance.",
    );
    await expect(debrief(page)).toContainText(
      "Avant ce programme : 46:00, soit 1:30 de gagné.",
    );
    await expect(
      debrief(page).getByRole("heading", { name: "Bilan de ton programme" }),
    ).toBeFocused();
    // Une seule séance : celle du test, validée.
    const list = await sessions(page);
    expect(list).toHaveLength(1);
    expect(list[0].items[0]).toMatchObject({ key: "run-test", done: true });
    await expect(page.locator(".session-record")).toContainText(
      "46:00 → 44:30",
    );
  });

  test("Course : objectif manqué, puis résultat corrigé", async ({ page }) => {
    await openProgram(page, "running");
    await selectDuration(card(page), "Mon temps sur 10 km", "0:47:00");
    await save(page);
    await expect(debrief(page)).toContainText(
      "Objectif 45:00 : il manque 2:00.",
    );
    await debrief(page)
      .getByRole("button", { name: "Modifier mon résultat" })
      .click();
    await selectDuration(card(page), "Mon temps sur 10 km", "0:46:30");
    await save(page);
    await expect(debrief(page)).toContainText("il manque 1:30");
    const list = await sessions(page);
    expect(list).toHaveLength(1);
    expect(list[0].rev).toBe(1);
  });

  test("un champ déjà touché garde le curseur à l'ouverture du formulaire", async ({
    page,
  }) => {
    await openProgram(page, "sbd");
    await card(page).getByRole("spinbutton").first().fill("145");
    await save(page);
    // Ouverture puis champ touché avant l'image suivante (appareil lent).
    const field = await page.evaluate(async () => {
      const zone = () => document.querySelector("[data-program-result]");
      [...zone().querySelectorAll("button")]
        .find((button) => button.textContent === "Compléter mon résultat")
        .click();
      const input = zone().querySelector("input[type=number]");
      input.focus();
      await new Promise((done) =>
        requestAnimationFrame(() => requestAnimationFrame(done)),
      );
      return document.activeElement === input;
    });
    expect(field).toBe(true);
  });

  test("Force : la meilleure barre de chaque mouvement, puis le total", async ({
    page,
  }) => {
    await openProgram(page, "sbd");
    const lift = (name) =>
      card(page).getByRole("spinbutton", {
        name: `${name}, meilleure barre réussie`,
      });
    await lift("Squat").fill("145");
    await save(page);
    await expect(debrief(page)).toContainText("145 kg");
    // Les autres mouvements restent à compléter.
    await debrief(page)
      .getByRole("button", { name: "Compléter mon résultat" })
      .click();
    await expect(lift("Squat")).toHaveValue("145");
    await lift("Développé couché").fill("105");
    await lift("Soulevé de terre").fill("180");
    await save(page);
    await expect(debrief(page)).toContainText(
      "Total des trois mouvements : 430 kg.",
    );
    const items = (await sessions(page)).flatMap((session) => session.items);
    const squat = items.find(({ key }) => key === "squat");
    expect(squat.actual.load).toBe(145);
  });

  for (const program of ["hyrox", "hybrid"])
    test(`${program} : temps total, courses et stations, bilan détaillé`, async ({
      page,
    }) => {
      await openProgram(page, program);
      await expect(page.getByRole("dialog")).toHaveCount(0);
      await selectDuration(card(page), "Temps total", "1:10:00");
      await fillSplits(page, { run: "04:40", station: "04:30" });
      // 8 × 4:40 + 8 × 4:30 = 1:13:20, plus que le total.
      await save(page);
      await expect(card(page).getByRole("status")).toContainText(
        "c'est plus que ton temps total",
      );
      await selectDuration(card(page), "Temps total", "1:18:00");
      await expect(card(page)).toContainText("Il reste 4:40 de transitions");
      await save(page);

      await expect(debrief(page)).toContainText("1:18:00");
      const rows = debrief(page).getByRole("table").locator("tbody tr");
      await expect(rows).toHaveCount(16);
      await expect(rows.nth(0)).toContainText("Course 1");
      await expect(rows.nth(1)).toContainText("SkiErg");
      await expect(rows.nth(1)).toContainText("4:30");
      await expect(debrief(page)).toContainText("Transitions (roxzone) : 4:40");
      await expect(debrief(page)).toContainText("Pour la suite");
      const [session] = await sessions(page);
      expect(session.measures.seconds).toBe(4680);
      expect(session.items).toHaveLength(17);

      // Les temps servent aussi à l'analyse de la page.
      const splits = await page.evaluate(() =>
        window.luxaHyroxRaceData.getSnapshot(),
      );
      expect(splits.roxzoneSeconds).toBe(280);
      expect(splits.segments.every((segment) => segment.seconds > 0)).toBe(
        true,
      );
    });

  test("HYROX : la course ne compte pas parmi les séances, et le programme l'attend", async ({
    page,
  }) => {
    await openProgram(page, "hyrox");
    const closed = await page.evaluate(() => {
      const Log = window.LuxaTrainingLog;
      const { agenda } = Log.activeProgram("hyrox");
      agenda.counts.forEach((count, week) => {
        for (let day = 0; day < count; day += 1)
          Log.record({
            program: "hyrox",
            plan: agenda.plan,
            week,
            day,
            title: "Séance",
            items: [
              { key: "a", label: "A", kind: "check", done: true, target: {} },
            ],
          });
      });
      return Log.settle();
    });
    expect(closed).toEqual([]);
    await selectDuration(card(page), "Temps total", "1:14:00");
    await save(page);
    const text = await debrief(page).textContent();
    const [, done, planned] = /(\d+) séances sur (\d+)/.exec(text);
    expect(done).toBe(planned);
    expect(await page.evaluate(() => window.LuxaTrainingLog.settle())).toEqual([
      "hyrox",
    ]);
  });

  test("programme terminé : le bilan reste dans l'historique et à un clic du programme", async ({
    page,
  }) => {
    await openProgram(page, "running");
    await selectDuration(card(page), "Mon temps sur 10 km", "0:44:30");
    await save(page);
    await debrief(page)
      .getByRole("button", { name: "Terminer ce programme" })
      .click();
    await expect(page).toHaveURL(/historique/);
    await expect(debrief(page)).toContainText("44:30");
    await expect(debrief(page).getByRole("button")).toHaveCount(0);
    await page.goto("/course.html");
    await expect(page.locator("[data-last-debrief]")).toContainText(
      "10 km 44:30",
    );
  });
});

test.describe("progression par station", () => {
  const station = (key, label, seconds, target) => ({
    key: `station-${key}`,
    label,
    kind: "time",
    done: seconds <= target,
    target: { seconds: target },
    actual: { seconds },
  });
  const record = (page, items) =>
    page.evaluate((list) => {
      const Log = window.LuxaTrainingLog;
      const { agenda } = Log.activeProgram("hyrox");
      list.forEach(([week, date, entries]) =>
        Log.record({
          program: "hyrox",
          plan: agenda.plan,
          week,
          day: 2,
          title: "HYROX · séance test",
          date,
          items: entries,
        }),
      );
    }, items);

  test("sans temps noté, la page dit quoi faire", async ({ page }) => {
    await openProgram(page, "hyrox", 30);
    await expect(
      page.getByRole("region", { name: "Ma progression par station" }),
    ).toContainText("note le temps de tes stations");
  });

  test("chaque station : dernier temps, progrès, écart au prévu et courbe", async ({
    page,
  }) => {
    await openProgram(page, "hyrox", 30);
    await record(page, [
      [
        0,
        `${inDays(-20)}T12:00:00.000Z`,
        [
          // Demi-station : ramenée à 5:00.
          station("skiErg", "SkiErg · 500 m · prévu 2:20", 150, 140),
          // Quart : (57 × 4) / 0,95 = 4:00.
          station("row", "Rameur · 4 × 250 m en 1:00", 57, 60),
        ],
      ],
      [
        1,
        `${inDays(-6)}T12:00:00.000Z`,
        [station("skiErg", "SkiErg · station complète · prévu 4:20", 280, 260)],
      ],
    ]);
    const box = page.getByRole("region", {
      name: "Ma progression par station",
    });
    await expect(box).toContainText(
      "Plus gros progrès : SkiErg, 0:20 de gagné",
    );
    await expect(box).toContainText(
      "À travailler en priorité : SkiErg, 8 % plus lent que prévu",
    );
    const row = (key) => box.locator(`[data-station="${key}"]`);
    await expect(row("skiErg")).toContainText("4:40");
    await expect(row("skiErg")).toContainText("0:20 de gagné");
    await expect(row("row")).toContainText("≈ 4:00");
    await expect(row("row")).toContainText("Premier temps noté");
    await expect(row("wallBalls")).toContainText("Aucun temps noté");
    await row("skiErg").locator("summary").first().click();
    await expect(row("skiErg")).toContainText(/Meilleur temps, le .+ : 4:40/);
    await expect(row("skiErg").getByRole("img")).toBeVisible();

    // Même suivi dans l'historique, seulement s'il y a des temps.
    await page.goto("/historique.html");
    await expect(
      page.getByRole("heading", { name: "Mes stations HYROX" }),
    ).toBeVisible();
    await expect(page.locator("[data-station]")).toHaveCount(
      STATIONS.length + 1,
    );
  });

  test("la course de Mes données se compare aux temps d'entraînement", async ({
    page,
  }) => {
    await openProgram(page, "hyrox", 30);
    await page.evaluate(() =>
      window.luxaHyroxRaceData.updateRace({
        run1: 280,
        run2: 300,
        skiErg: 290,
        row: 240,
        wallBalls: 420,
      }),
    );
    const row = (key) => page.locator(`[data-station="${key}"]`);
    // Avant le premier temps d'entraînement, la course s'affiche déjà.
    await expect(row("wallBalls")).toContainText("En course : 7:00");
    await expect(row("run")).toContainText("En course : 4:50/km");
    await expect(row("sledPush")).not.toContainText("En course");

    await record(page, [
      [
        1,
        `${inDays(-6)}T12:00:00.000Z`,
        [
          station("skiErg", "SkiErg · station complète · prévu 4:20", 270, 260),
          // Demi-station : ramenée à 4:20.
          station("row", "Rameur · 500 m · prévu 2:00", 130, 120),
        ],
      ],
    ]);
    for (const path of [null, "/historique.html"]) {
      if (path) await page.goto(path);
      await expect(row("skiErg")).toContainText(
        "En course : 4:50 · entraînement 0:20 plus rapide",
      );
      await expect(row("row")).toContainText(
        "En course : 4:00 · entraînement ≈ 0:20 plus lent",
      );
    }
  });

  test("sans HYROX, l'historique ne montre pas les stations", async ({
    page,
  }) => {
    await openProgram(page, "running", 30);
    await page.goto("/historique.html");
    await expect(
      page.getByRole("heading", { name: "Mes courbes d'entraînement" }),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Mes stations HYROX" }),
    ).toBeHidden();
  });
});

// Vraie police : une police de secours, plus large, fausse les mesures.
test.describe("mise en page", () => {
  test.use({ realFonts: true });

  test("à 320 px, le formulaire et le bilan ne débordent pas", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await openProgram(page, "hyrox");
    await page.evaluate(() =>
      window.luxaHyroxRaceData.updateRace({ skiErg: 290, wallBalls: 420 }),
    );
    // Éléments qui dépassent à droite, hors zones qui défilent.
    const wide = () =>
      page.evaluate(() =>
        [
          ...document.querySelectorAll(
            "[data-program-result] *, .station-progress *",
          ),
        ]
          .filter(
            (node) =>
              node.getBoundingClientRect().right >
                document.documentElement.clientWidth + 1 &&
              !node.closest("[data-mobile-carousel], [hidden]"),
          )
          .map((node) => `${node.tagName}.${node.className}`)
          .slice(0, 5),
      );
    const fits = () =>
      page.evaluate(
        () =>
          document.documentElement.scrollWidth <=
          document.documentElement.clientWidth,
      );
    expect(await wide()).toEqual([]);
    expect(await fits()).toBe(true);
    await selectDuration(card(page), "Temps total", "1:18:00");
    await fillSplits(page);
    await save(page);
    await expect(debrief(page)).toBeVisible();
    expect(await wide()).toEqual([]);
    expect(await fits()).toBe(true);
  });
});
