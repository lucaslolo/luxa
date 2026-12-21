import {
  test,
  expect,
  inDays,
  seedStorage,
  selectDuration,
  SAMPLE_PROFILE,
} from "./fixtures.js";

// Version 2 des plans (README, « Sources ») : course le matin et salle le soir à
// tous les rangs, simulation deux semaines avant la course, affûtage qui baisse
// le volume et garde l'intensité. Un programme validé avant ne change pas
// (plan-fingerprints.spec.js).
test.use({ supabaseMode: "member" });

const LOG = "luxa-fit-training-log-v1";
const URLS = {
  hybrid: "/hyrox.html?formule=2",
  hyrox: "/hyrox.html",
  running: "/course.html",
};

async function open(
  page,
  program,
  settings,
  { weeks = 10, engine = 2, distance = 21, profile = {} } = {},
) {
  const start = inDays(0);
  const date = inDays(weeks * 7 - 2);
  const goals = {
    hybrid: { hyroxTime: 4400, distance: 10, runTime: 2760 },
    hyrox: { time: 4400 },
    running: {
      distance,
      time: 6200,
      weeklyKm: 35,
      longestKm: 13,
      frequency: 4,
    },
  };
  await seedStorage(page, {
    "luxa-fit-profile-v1": { ...SAMPLE_PROFILE, ...profile },
    "luxa-fit-performance-v1": {
      bench: 100,
      squat: 140,
      deadlift: 170,
      fiveKm: "22:30",
      tenKm: "47:00",
      halfMarathon: "1:45:00",
      hyrox: "1:15:00",
    },
    "luxa-fit-goals-v1": { [program]: { ...goals[program], start, date } },
    [LOG]: {
      format: 3,
      sessions: [],
      starts: { [program]: start },
      programs: {
        [program]: {
          since: start,
          settings: { rhythm: "performance", ...settings },
          ...(engine > 1 ? { config: { engine: `${program}-${engine}` } } : {}),
        },
      },
    },
  });
  await page.goto(URLS[program]);
  await expect(page.locator(".sbd-week-card").first()).toBeAttached();
}

// Phase de chaque semaine, et par jour les titres des séances.
const phases = (page) => page.locator(".sbd-week-card > h4").allTextContents();
const days = (page, week) =>
  page
    .locator(".sbd-week-card")
    .nth(week)
    .locator(".custom-session")
    .evaluateAll((list) =>
      list.map((day) =>
        [...day.querySelectorAll("h6")].map((title) => title.textContent),
      ),
    );
// Texte des lignes dont le nom commence par `name`.
const rows = (page, week, name) =>
  page
    .locator(".sbd-week-card")
    .nth(week)
    .locator("tbody tr")
    .evaluateAll(
      (list, start) =>
        list
          .map((row) => [...row.cells].map((cell) => cell.textContent))
          .filter(([first]) => first.startsWith(start)),
      name,
    );
const number = (text) => Number.parseFloat(text.replace(",", "."));

for (const rank of ["bronze", "argent", "or", "elite", "champion", "chad"]) {
  test(`HYROX ${rank} : course le matin, salle le soir, cinq jours de suite`, async ({
    page,
  }) => {
    await open(page, "hybrid", { rank, sessions: 6, perDay: 2 });
    for (const week of [0, 1, 3]) {
      const plan = await days(page, week);
      for (const day of plan.slice(0, 5)) {
        expect(day).toHaveLength(2);
        expect(day[0]).toMatch(/^Matin · (VMA|Seuil|Footing)/);
        expect(day[1]).toMatch(
          /^Soir · (Force jambes|Moteur|Chaîne postérieure|Lacunes|Tours hybrides)$/,
        );
      }
      expect(plan[5][0]).toContain("Sortie longue");
    }
  });
}

test("HYROX : simulation deux semaines avant la course, puis volume en baisse à charge gardée", async ({
  page,
}) => {
  await open(page, "hybrid", { rank: "chad", sessions: 6, perDay: 2 });
  const names = await phases(page);
  expect(names.slice(-3)).toEqual([
    "Simulation",
    "Affûtage",
    "Affûtage · course",
  ]);
  const last = names.length - 1;
  const vma = [];
  const squat = [];
  for (const week of [last - 2, last - 1, last]) {
    vma.push((await rows(page, week, "Fractions"))[0]);
    squat.push((await rows(page, week, "Squat"))[0]);
  }
  // Volume : 6, 5 puis 3 fractions, toujours à la même allure.
  expect(vma.map((row) => number(row[1]))).toEqual([6, 5, 3]);
  expect(new Set(vma.map((row) => row[2])).size).toBe(1);
  expect(squat.map((row) => row[1])).toEqual(["4 × 4", "2 × 4", "2 × 3"]);
  expect(squat.map((row) => number(row[2]))).toEqual([85, 85, 80]);
  // Deux jours avant la course : plus de stations.
  expect((await days(page, last))[3]).toHaveLength(1);
});

test("HYROX : la sortie longue ne gagne jamais plus de 10 % entre deux semaines de charge", async ({
  page,
}) => {
  await open(page, "hybrid", { rank: "chad", sessions: 6, perDay: 2 });
  const names = await phases(page);
  let longest = 0;
  for (const [week, name] of names.entries()) {
    if (!/Base|Développement/.test(name)) continue;
    const minutes = number((await rows(page, week, "Sortie longue"))[0][1]);
    if (longest) expect(minutes).toBeLessThanOrEqual(longest * 1.1);
    longest = minutes;
  }
});

test("HYROX : stations dans l'ordre de la course en seconde moitié de préparation", async ({
  page,
}) => {
  await open(page, "hybrid", { rank: "chad", sessions: 6, perDay: 2 });
  const card = page.locator(".sbd-week-card");
  await expect(card.nth(0)).toContainText("dans l'ordre de tes lacunes");
  await expect(card.nth(5)).toContainText("dans l'ordre de la course");
});

test("HYROX : sauts courts avant le squat", async ({ page }) => {
  await open(page, "hybrid", { rank: "or", sessions: 6, perDay: 2 });
  expect(await rows(page, 0, "Sauts pogo")).toHaveLength(1);
});

test("HYROX : aucun saut avec des genoux fragiles", async ({ page }) => {
  await open(
    page,
    "hybrid",
    { rank: "or", sessions: 6, perDay: 2 },
    { profile: { limitations: ["genoux"] } },
  );
  expect(await rows(page, 0, "Squat")).toHaveLength(1);
  expect(await rows(page, 0, "Sauts pogo")).toHaveLength(0);
});

test("HYROX, une séance par jour : lacunes et seuil gardés à tous les rangs", async ({
  page,
}) => {
  await open(page, "hybrid", { rank: "chad", sessions: 6, perDay: 1 });
  await expect(page.locator(".sbd-week-card").nth(0)).toContainText(
    "Tes lacunes d'abord",
  );
  expect(await rows(page, 1, "Répétitions 2 km")).toHaveLength(1);
});

test("HYROX 1 séance par jour, course datée : affûtage de deux semaines sans exercice secondaire", async ({
  page,
}) => {
  await open(page, "hyrox", { rank: "elite", sessions: 5 });
  const names = await phases(page);
  expect(names.slice(-3)).toEqual([
    "Simulation",
    "Affûtage",
    "Affûtage · course",
  ]);
  for (const week of [names.length - 2, names.length - 1]) {
    expect((await rows(page, week, "Squat"))[0][1]).toBe("2 × 3");
    expect(await rows(page, week, "Step-ups")).toHaveLength(0);
  }
});

test("moins de 8 semaines : une seule semaine d'affûtage", async ({ page }) => {
  await open(page, "hybrid", { rank: "or", sessions: 6 }, { weeks: 7 });
  expect((await phases(page)).slice(-2)).toEqual([
    "Simulation",
    "Affûtage · course",
  ]);
});

test("Course, semi : deux semaines d'affûtage avec une séance rapide gardée", async ({
  page,
}) => {
  await open(page, "running", { rank: "or", sessions: 4 });
  const names = await phases(page);
  expect(names.at(-2)).toBe("Affûtage");
  expect(await rows(page, names.length - 2, "Intervalles")).toHaveLength(1);
});

test("Course, semi validé avant la révision : affûtage d'une semaine", async ({
  page,
}) => {
  await open(page, "running", { rank: "or", sessions: 4 }, { engine: 1 });
  expect((await phases(page)).at(-2)).not.toBe("Affûtage");
});

test("un nouveau programme HYROX enregistre la version 2 du calcul", async ({
  page,
}) => {
  await seedStorage(page, {
    "luxa-fit-profile-v1": SAMPLE_PROFILE,
    "luxa-fit-performance-v1": {
      bench: 100,
      squat: 140,
      deadlift: 180,
      fiveKm: "22:30",
      tenKm: "47:15",
      hyrox: "1:25:00",
    },
  });
  await page.goto(URLS.hybrid);
  const form = page.locator("[data-program-questionnaire]");
  await selectDuration(form, "Temps HYROX visé", "1:20:00");
  await form.getByLabel("Distance course").selectOption("10");
  await selectDuration(form, "Chrono course visé", "45:00");
  await form.getByLabel("Date de la course").fill(inDays(70));
  await form
    .getByRole("button", { name: /Valider mon programme HYROX/ })
    .click();
  await expect(page.locator(".sbd-week-card").first()).toBeAttached();
  const engine = await page.evaluate(
    (key) =>
      JSON.parse(localStorage.getItem(key)).programs.hybrid.config.engine,
    LOG,
  );
  expect(engine).toBe("hybrid-2");
});
