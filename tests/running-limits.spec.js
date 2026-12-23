import {
  test,
  expect,
  seedStorage,
  inDays,
  selectDuration,
  SAMPLE_PROFILE,
} from "./fixtures.js";

// Course : durée des séances plafonnée, volume déclaré conservé, test final
// réaliste et verdict qui ne change pas avec le seul passage du temps.
test.use({ supabaseMode: "member" });

const GOALS = "luxa-fit-goals-v1";
const LOG = "luxa-fit-training-log-v1";
const PERFORMANCE = "luxa-fit-performance-v1";
const PROFILE = "luxa-fit-profile-v1";
const RECORDS = {
  bronze: ["34:00", "1:11:00", "2:38:00", "5:25:00"],
  argent: ["29:00", "1:01:00", "2:15:00", "4:40:00"],
  or: ["25:30", "53:00", "1:58:00", "4:05:00"],
  elite: ["22:00", "45:45", "1:41:30", "3:30:00"],
};
const performanceOf = ([fiveKm, tenKm, halfMarathon, marathon]) => ({
  bench: 60,
  squat: 80,
  deadlift: 100,
  fiveKm,
  tenKm,
  halfMarathon,
  marathon,
  hyrox: "",
});
const DISTANCES = [5, 10, 21, 42];
const INDEX = { 5: 0, 10: 1, 21: 2, 42: 3 };
const seconds = (text) =>
  text.split(":").reduce((total, part) => total * 60 + Number(part), 0);
// Plafonds attendus, en minutes.
const THRESHOLD = { bronze: 20, argent: 20, or: 25, elite: 30 };
const LONG = { 5: 120, 10: 120, 21: 150, 42: 180 };
const EASY = 75;
const QUALITY = 90;

const goalFor = (rank, distance, extra = {}) => ({
  date: inDays(16 * 7 - 1),
  start: inDays(0),
  distance,
  time: Math.round(seconds(RECORDS[rank][INDEX[distance]]) * 0.97),
  weeklyKm: 50,
  longestKm: 16,
  frequency: 5,
  ...extra,
});
const seed = (page, rank, goal, log = {}) =>
  seedStorage(page, {
    [PERFORMANCE]: performanceOf(RECORDS[rank]),
    [PROFILE]: SAMPLE_PROFILE,
    [GOALS]: { running: goal },
    [LOG]: {
      sessions: [],
      starts: { running: goal.start },
      programs: { running: { since: goal.start, settings: { rank } } },
      ...log,
    },
  });

// Lit le plan affiché : durée, distance et minutes au seuil de chaque séance.
const readPlan = (page) =>
  page.evaluate(() => {
    const number = (text) => Number(text.replace(",", "."));
    const clock = (text) =>
      text.split(":").reduce((total, part) => total * 60 + Number(part), 0);
    return [...document.querySelectorAll(".sbd-week-card")].map((card) => {
      const sessions = [...card.querySelectorAll(".custom-session")].map(
        (session) => {
          const cells = session.querySelectorAll("td");
          const [km, duration] = cells[1].textContent.split(" · ");
          const text = session.querySelector(
            ".custom-session-warmup",
          ).textContent;
          const tempo = /Tempo/.test(cells[0].textContent)
            ? text.match(/puis ([\d,]+) km à (\d+:\d\d)/)
            : null;
          return {
            type: cells[0].textContent,
            km: number(km.replace(" km", "")),
            minutes: clock(duration) / 60,
            threshold: tempo ? (number(tempo[1]) * clock(tempo[2])) / 60 : 0,
            thresholdKm: tempo ? number(tempo[1]) : 0,
            text,
          };
        },
      );
      const phase = card.querySelector("h4").textContent;
      return {
        phase,
        sessions,
        km: sessions.reduce((total, session) => total + session.km, 0),
        charge: !/Affûtage|allégée/.test(phase),
      };
    });
  });
const results = (page) => page.locator("#running-program-results");
const openPlan = async (page) => {
  await page.goto("/course.html");
  await expect(page.locator(".sbd-week-card").first()).toBeAttached();
  return readPlan(page);
};

for (const rank of Object.keys(RECORDS)) {
  for (const distance of DISTANCES) {
    test(`${rank}, ${distance} km : séances plafonnées, 50 km déclarés conservés`, async ({
      page,
    }) => {
      await seed(page, rank, goalFor(rank, distance));
      const weeks = await openPlan(page);
      expect(weeks).toHaveLength(16);
      for (const week of weeks) {
        for (const session of week.sessions) {
          const { type, minutes } = session;
          if (/Footing|Rappel/.test(type))
            expect(minutes, type).toBeLessThanOrEqual(EASY);
          if (/Intervalles|Tempo/.test(type))
            expect(minutes, type).toBeLessThanOrEqual(QUALITY);
          if (/longue/.test(type))
            expect(minutes, type).toBeLessThanOrEqual(LONG[distance]);
          if (session.threshold) {
            expect(session.threshold).toBeLessThanOrEqual(
              THRESHOLD[rank] + 0.1,
            );
            // Au plus 10 % des kilomètres de la semaine, sauf les 10 premières
            // minutes, toujours gardées.
            if (session.threshold > 10.1)
              expect(session.thresholdKm).toBeLessThanOrEqual(
                week.km * 0.1 + 0.1,
              );
          }
        }
        if (week.charge) expect(week.km).toBeGreaterThanOrEqual(49.5);
      }
    });
  }
}

test("tempo d'un Or : 25 min au plus, jamais moins de 10 min", async ({
  page,
}) => {
  await seed(
    page,
    "or",
    goalFor("or", 21, { weeklyKm: 80, longestKm: 18, frequency: 6 }),
  );
  const thresholds = (await openPlan(page))
    .flatMap((week) => week.sessions)
    .filter((session) => session.threshold)
    .map((session) => session.threshold);
  expect(Math.max(...thresholds)).toBeGreaterThan(23);
  expect(Math.max(...thresholds)).toBeLessThanOrEqual(25.1);
  expect(Math.min(...thresholds)).toBeGreaterThanOrEqual(9.4);
});

// Plafonds stricts, même quand le volume déclaré ne tient pas : c'est le volume
// qui baisse, jamais les durées qui s'allongent.
const volumeBox = (page) =>
  page.getByRole("region", { name: "Volume hebdomadaire réduit" });
for (const rank of Object.keys(RECORDS)) {
  test(`${rank} : plafonds stricts de 2 à 6 sorties, réduction toujours expliquée`, async ({
    page,
  }) => {
    await seed(page, rank, goalFor(rank, 10));
    await openPlan(page);
    let reduced = 0;
    for (const distance of DISTANCES)
      for (const [weeklyKm, longestKm] of [
        [50, 16],
        [80, 22],
      ])
        for (const frequency of [2, 3, 4, 5, 6]) {
          const goal = goalFor(rank, distance, {
            weeklyKm,
            longestKm,
            frequency,
          });
          await page.evaluate(
            ([key, value]) => {
              localStorage.setItem(key, value);
              window.dispatchEvent(new StorageEvent("storage", { key }));
            },
            [GOALS, JSON.stringify({ running: goal })],
          );
          const label = `${distance} km, ${weeklyKm} km en ${frequency} sorties`;
          const weeks = await readPlan(page);
          const sum = (list) => list.reduce((total, { km }) => total + km, 0);
          for (const week of weeks) {
            const others = week.sessions.filter(
              ({ type }) => !/longue|Test|Course/.test(type),
            );
            const long = week.sessions.find(({ type }) => /longue/.test(type));
            for (const { type, minutes, threshold } of others) {
              expect(minutes, `${label} : ${type}`).toBeLessThanOrEqual(
                /Intervalles|Tempo/.test(type) ? QUALITY : EASY,
              );
              expect(threshold, label).toBeLessThanOrEqual(
                THRESHOLD[rank] + 0.1,
              );
            }
            if (long) {
              expect(long.minutes, label).toBeLessThanOrEqual(LONG[distance]);
              // Semi et marathon : au plus 55 % du volume réellement prévu.
              if (distance >= 21)
                expect(long.km, label).toBeLessThanOrEqual(
                  week.km * 0.55 + 0.1,
                );
            }
            // Une semaine de charge ne descend sous le volume déclaré que si
            // les autres sorties sont toutes à leur durée maximale (à 2 min près ;
            // 6 pour un tempo, dont le plafond est calculé avec 10 min au seuil).
            if (week.charge && week.km < weeklyKm - 0.05)
              for (const { type, minutes } of others)
                expect(minutes, `${label} : ${type}`).toBeGreaterThan(
                  /Tempo/.test(type)
                    ? QUALITY - 6
                    : (/Intervalles/.test(type) ? QUALITY : EASY) - 2,
                );
          }
          const lowest = Math.min(
            ...weeks
              .filter(({ charge }) => charge)
              .map(({ sessions }) => sum(sessions)),
          );
          const isReduced = lowest < weeklyKm - 0.05;
          await expect(volumeBox(page), label).toHaveCount(isReduced ? 1 : 0);
          if (isReduced) {
            reduced += 1;
            await expect(volumeBox(page)).toContainText(`${weeklyKm} km`);
            const advice = expect(volumeBox(page), label);
            await (frequency < 6
              ? advice.toContainText("Ajoute une sortie par semaine")
              : advice.not.toContainText("Ajoute une sortie"));
          }
        }
    expect(reduced).toBeGreaterThan(0);
  });
}

test("3 sorties, 50 km déclarés : volume réduit, expliqué, objectif et chronos intacts", async ({
  page,
}) => {
  const goal = goalFor("or", 21, { frequency: 3 });
  await seed(page, "or", goal);
  const weeks = await openPlan(page);
  const peak = Math.max(...weeks.map((week) => week.km));
  expect(peak).toBeLessThan(50);
  // La semaine allégée reste plus légère que celle d'avant.
  weeks.forEach((week, index) => {
    if (/allégée/.test(week.phase))
      expect(week.km).toBeLessThan(weeks[index - 1].km * 0.9);
  });
  // Visible sans ouvrir « Comprendre mon programme ».
  await expect(volumeBox(page)).toBeVisible();
  await expect(volumeBox(page)).toContainText("3 sorties");
  await expect(volumeBox(page)).toContainText(
    "Ton objectif et tes chronos ne changent pas",
  );
  const stored = await page.evaluate(
    (keys) => keys.map((key) => JSON.parse(localStorage.getItem(key))),
    [GOALS, PERFORMANCE],
  );
  expect(stored[0].running).toMatchObject(goal);
  expect(stored[1]).toMatchObject({ tenKm: "53:00", halfMarathon: "1:58:00" });
});

test("objectif plus lent que le niveau actuel : la fin à allure course respecte aussi le plafond", async ({
  page,
}) => {
  await seed(
    page,
    "bronze",
    goalFor("bronze", 42, { time: 6.9 * 3600, longestKm: 22 }),
  );
  const long = (await openPlan(page))
    .flatMap(({ sessions }) => sessions)
    .filter(({ type }) => /longue/.test(type));
  expect(long.some(({ type }) => /allure course/.test(type))).toBe(true);
  for (const { minutes } of long) expect(minutes).toBeLessThanOrEqual(180);
});

test("marathon Bronze : le texte annonce la vraie sortie longue, pas 32 km", async ({
  page,
}) => {
  await seed(page, "bronze", goalFor("bronze", 42));
  const weeks = await openPlan(page);
  const longest = Math.max(
    ...weeks.flatMap(({ sessions }) =>
      sessions.filter(({ type }) => /longue/.test(type)).map(({ km }) => km),
    ),
  );
  expect(longest).toBeLessThan(25);
  await expect(results(page)).toContainText(
    `jusqu'à ${String(longest).replace(".", ",")} km au total`,
  );
});

test("volume impossible en 2 sorties : réduction annoncée et expliquée", async ({
  page,
}) => {
  await seed(page, "or", goalFor("or", 10, { weeklyKm: 80, frequency: 2 }));
  const weeks = await openPlan(page);
  const peak = Math.max(...weeks.map((week) => week.km));
  expect(peak).toBeLessThan(80);
  const note = results(page).locator("[data-running-volume]");
  await expect(note).toContainText("80 km");
  await expect(note).toContainText("2 sorties");
  await expect(note).toContainText(/Ajoute/);
});

test("volume qui tient dans les plafonds : rien à signaler", async ({
  page,
}) => {
  await seed(
    page,
    "argent",
    goalFor("argent", 10, { weeklyKm: 25, longestKm: 9, frequency: 4 }),
  );
  const weeks = await openPlan(page);
  // La progression habituelle (+5 %, plafond du rang à 1,4) ne change pas.
  expect(weeks[1].km).toBeCloseTo(26.3, 1);
  expect(Math.max(...weeks.map((week) => week.km))).toBeCloseTo(35, 0);
  await expect(results(page).locator("[data-running-volume]")).toHaveCount(0);
});

// ---- Test final et projection --------------------------------------------------
const AMBITIOUS = {
  distance: 10,
  time: 2400,
  weeklyKm: 30,
  longestKm: 10,
  frequency: 3,
};
async function validate(page, goal) {
  await page.goto("/course.html");
  const form = page.locator("[data-running-form]");
  await form.getByLabel("Distance visée").selectOption(String(goal.distance));
  await selectDuration(
    form,
    "Temps visé",
    `${Math.floor(goal.time / 60)}:${String(goal.time % 60).padStart(2, "0")}`,
  );
  await form
    .getByLabel("Kilomètres actuels par semaine")
    .fill(String(goal.weeklyKm));
  await form
    .getByLabel("Sortie la plus longue récente")
    .fill(String(goal.longestKm));
  await form
    .getByLabel("Kilomètres par semaine à la fin du programme")
    .fill(String(goal.weeklyKm + 10));
  await form
    .getByLabel("Séances par semaine")
    .selectOption(String(goal.frequency));
  await form.getByLabel("Date du test ou de la course").fill(inDays(83));
  await form.getByRole("button", { name: /Valider mon plan/ }).click();
  await expect(results(page)).toBeVisible();
}
const finalTest = async (page) =>
  (await readPlan(page)).at(-1).sessions.at(-1).text;
const savedGoal = (page) =>
  page.evaluate((key) => JSON.parse(localStorage.getItem(key)).running, GOALS);
const seedRecords = (page) =>
  seedStorage(page, {
    [PERFORMANCE]: performanceOf(["", "53:00", "", ""]),
    [PROFILE]: SAMPLE_PROFILE,
  });
const verdict = (page) => results(page).locator(".goal-feasibility");

test("objectif peu réaliste : le test vise la projection, l'objectif reste", async ({
  page,
}) => {
  await seedRecords(page);
  await validate(page, AMBITIOUS);
  const goal = await savedGoal(page);
  expect(goal.time).toBe(2400);
  expect(goal.projection).toMatchObject({ on: inDays(0), current: 3180 });
  expect(goal.projection.seconds).toBeGreaterThan(2900);
  expect(goal.projection.seconds).toBeLessThan(3180);

  const clock = await page.evaluate(
    (value) => window.LuxaGoals.formatClock(value),
    goal.projection.seconds,
  );
  const text = await finalTest(page);
  expect(text).toContain(`Test 10 km en ${clock}`);
  expect(text).not.toContain("40:00");
  await expect(
    results(page).getByRole("heading", {
      name: "Plan 10 km · objectif 40:00",
      includeHidden: true,
    }),
  ).toBeAttached();
  await expect(verdict(page)).toContainText("Peu réaliste");
  await expect(verdict(page)).toContainText(
    `Ton objectif reste 40:00. Le test vise ${clock}`,
  );
});

test("objectif réaliste : le test vise l'objectif", async ({ page }) => {
  await seedRecords(page);
  await validate(page, { ...AMBITIOUS, time: 3060 });
  expect(await finalTest(page)).toContain("Test 10 km en 51:00");
  await expect(verdict(page)).toContainText("Réaliste");
  await expect(verdict(page)).not.toContainText("Ton objectif reste");
});

for (const [name, time, label] of [
  ["réaliste", 3060, "Réaliste"],
  ["peu réaliste", 2400, "Peu réaliste"],
]) {
  test(`verdict ${name} : identique jusqu'au jour du test`, async ({
    page,
  }) => {
    await seedRecords(page);
    await validate(page, { ...AMBITIOUS, time });
    const read = async () => ({
      verdict: await verdict(page).textContent(),
      test: await finalTest(page),
      goal: await savedGoal(page),
    });
    const first = await read();
    expect(first.verdict).toContain(label);
    for (const days of [28, 56, 76, 82]) {
      await page.clock.setFixedTime(new Date(Date.now() + days * 864e5));
      await page.reload();
      await expect(results(page)).toBeVisible();
      expect(await read(), `après ${days} jours`).toEqual(first);
    }
    // Progression et l'accueil lisent la même analyse.
    await page.goto("/historique.html#ameliorer");
    await expect(
      page.locator('[data-goal-card="running"] .goal-badge'),
    ).toHaveText(label);
    await page.goto("/index.html");
    await expect(page.locator("#mon-espace")).toContainText(label);
  });
}

test("plan déjà validé sans projection : verdict stable, rien d'effacé", async ({
  page,
}) => {
  const goal = {
    ...AMBITIOUS,
    time: 3060,
    start: inDays(-55),
    date: inDays(28),
  };
  const session = {
    id: `running|${goal.start}_${goal.date}|0|0`,
    program: "running",
    plan: `${goal.start}_${goal.date}`,
    week: 0,
    day: 0,
    title: "Course · semaine 1 · jour 1",
    date: new Date(Date.now() - 55 * 864e5).toISOString(),
    items: [
      {
        key: "run-easy",
        label: "Footing · 7,5 km",
        kind: "run",
        done: true,
        target: { speed: 9 },
        actual: { speed: 9.1 },
      },
    ],
  };
  await seed(page, "or", goal, { sessions: [session] });
  await page.goto("/course.html");
  await expect(verdict(page)).toContainText("Réaliste");
  const sessions = () =>
    page.evaluate((key) => JSON.parse(localStorage.getItem(key)).sessions, LOG);
  expect(await sessions()).toEqual([session]);
  await page.clock.setFixedTime(new Date(Date.now() + 20 * 864e5));
  await page.reload();
  await expect(verdict(page)).toContainText("Réaliste");
  expect(await sessions()).toEqual([session]);
  const stored = await savedGoal(page);
  expect(stored).toEqual(goal);
});

test("chrono modifié : l'analyse n'est refaite qu'à la demande", async ({
  page,
}) => {
  await seedRecords(page);
  await validate(page, AMBITIOUS);
  const before = (await savedGoal(page)).projection;
  const change = (tenKm) =>
    page.evaluate(
      ([key, value]) => {
        const records = { ...JSON.parse(localStorage.getItem(key)), ...value };
        localStorage.setItem(key, JSON.stringify(records));
      },
      [PERFORMANCE, { tenKm }],
    );
  await change("51:30");
  await page.reload();
  const changed = page.getByRole("region", { name: "Tes chronos ont changé" });
  await changed.locator("summary").click();
  const redo = changed.getByRole("button", { name: "Refaire l'analyse" });
  await expect(redo).toBeVisible();
  await expect(verdict(page)).toContainText("Tes chronos ont changé");
  expect((await savedGoal(page)).projection).toEqual(before);

  await redo.click();
  await expect(redo).toHaveCount(0);
  const after = (await savedGoal(page)).projection;
  expect(after).toMatchObject({ on: inDays(0), current: 3090 });
  expect(after.seconds).toBeLessThan(before.seconds);
  // Le départ du plan, donc les séances déjà validées, ne bouge pas.
  expect((await savedGoal(page)).start).toBe(inDays(0));

  // Objectif battu : c'est un fait, pas une projection.
  await change("39:50");
  await page.reload();
  await expect(verdict(page)).toContainText("Déjà atteint");
});

test("projection abîmée : ignorée sans casser la page", async ({ page }) => {
  await seed(page, "or", {
    ...goalFor("or", 10),
    projection: { on: "hier", current: "x", seconds: -4 },
  });
  const weeks = await openPlan(page);
  expect(weeks).toHaveLength(16);
  expect(
    await page.evaluate(
      () => window.LuxaGoals.load("running").projection ?? null,
    ),
  ).toBeNull();
});

test("HYROX et Hybride : analyse inchangée, toujours datée du jour", async ({
  page,
}) => {
  await page.goto("/course.html");
  const read = (start) =>
    page.evaluate(
      ([from, date]) => {
        const records = { fiveKm: "25:30", tenKm: "53:00", hyrox: "1:30:00" };
        const { assess } = window.LuxaGoals;
        const dates = { start: from, date };
        return [
          assess("hyrox", { ...dates, time: 5200 }, records).projected,
          assess(
            "hybrid",
            { ...dates, hyroxTime: 5200, distance: 10, runTime: 3060 },
            records,
          ).running.projected,
        ];
      },
      [start, inDays(28)],
    );
  expect(await read(inDays(-55))).toEqual(await read(inDays(0)));
});
