import {
  test,
  expect,
  inDays,
  seedStorage,
  SAMPLE_PROFILE,
} from "./fixtures.js";

// Version 3 des plans (README, « Version 3 des plans ») : sécurité des profils
// et logique des semaines. Un programme validé avant ne change pas.
test.use({ supabaseMode: "member" });

const PAGES = {
  hybrid: ["/hyrox.html?formule=2", "hybrid-5"],
  hyrox: ["/hyrox.html", "hyrox-4"],
  running: ["/course.html", "running-5"],
  sbd: ["/force.html", "sbd-4"],
  physique: ["/physique.html", "physique-4"],
};
const GOALS = {
  hybrid: { hyroxTime: 4400, distance: 10, runTime: 2760 },
  hyrox: { time: 4400 },
  running: {
    distance: 10,
    time: 2760,
    weeklyKm: 35,
    longestKm: 12,
    frequency: 4,
  },
  sbd: { squat: 145, bench: 105, deadlift: 175 },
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

async function open(
  page,
  program,
  settings,
  { weeks = 10, profile = {}, records = {}, engine } = {},
) {
  const [url, current] = PAGES[program];
  const start = inDays(0);
  const goal = GOALS[program];
  await seedStorage(page, {
    "luxa-fit-profile-v1": { ...SAMPLE_PROFILE, ...profile },
    "luxa-fit-performance-v1": {
      bench: 100,
      squat: 140,
      deadlift: 170,
      fiveKm: "22:30",
      tenKm: "47:00",
      hyrox: "1:15:00",
      ...records,
    },
    ...(goal
      ? {
          "luxa-fit-goals-v1": {
            [program]: { ...goal, start, date: inDays(weeks * 7 - 1) },
          },
        }
      : {}),
    "luxa-fit-training-log-v1": {
      format: 3,
      sessions: [],
      starts: { [program]: start },
      programs: {
        [program]: {
          since: start,
          settings: { rhythm: "performance", rest: "", ...settings },
          config: { engine: engine ?? current },
        },
      },
    },
  });
  await page.goto(url);
  await expect(page.locator(".sbd-week-card").first()).toBeAttached();
}

// Chaque semaine : phase, et séances { title, rows } (cellules de chaque ligne).
const plan = (page) =>
  page.locator(".sbd-week-card").evaluateAll((cards) =>
    cards.map((card) => ({
      phase: card.querySelector("h4").textContent,
      sessions: [...card.querySelectorAll(".custom-session")].map((day) => ({
        title: day.querySelector("h5").textContent,
        rows: [...day.querySelectorAll("tbody tr")].map((row) =>
          [...row.cells].map((cell) => cell.textContent),
        ),
      })),
    })),
  );
const rowsOf = (week) => week.sessions.flatMap(({ rows }) => rows);
const setsOf = (week) =>
  rowsOf(week).reduce(
    (sum, [, dose]) => sum + Number(/^(\d+) ×/.exec(dose)?.[1] ?? 0),
    0,
  );

test("HYROX, 2 séances par jour : une douleur au dos remplace la barre et allège les traîneaux", async ({
  page,
}) => {
  await open(
    page,
    "hybrid",
    { rank: "or", sessions: 6, perDay: 2 },
    { profile: { limitations: ["lombaires"] } },
  );
  const text = JSON.stringify((await plan(page)).map(rowsOf));
  expect(text).toContain("Hip thrust");
  expect(text).not.toMatch(/"Squat|"Soulevé de terre"|lourd|Sauts pogo/);
  await expect(page.locator("#hybrid-program-results")).toContainText(
    "Force adaptée à ton profil",
  );
});

for (const [program, settings] of [
  ["running", { sessions: 4, rank: "or" }],
  ["hyrox", { sessions: 6, rank: "or", target: "auto" }],
  ["hybrid", { sessions: 6, rank: "champion", perDay: 2 }],
]) {
  test(`Problème cardiaque (${program}) : aucune séance rapide et un avis médical demandé`, async ({
    page,
  }) => {
    await open(page, program, settings, {
      profile: { limitations: ["cardio"] },
    });
    // La dernière semaine contient le test ou la course.
    const weeks = (await plan(page)).slice(0, -1);
    const text = JSON.stringify(weeks);
    expect(text).not.toMatch(
      /Intervalles|Tempo|VMA|Seuil|seuil|allure (5|10) km|allure HYROX|accélération/,
    );
    await expect(page.locator("#programme")).toContainText(
      "Demande l'avis de ton médecin",
    );
  });
}

test("Force, moins de 18 ans : pas de tentative maximale le jour du test", async ({
  page,
}) => {
  const settings = { level: "expert", sessions: 4, rank: "or" };
  await open(page, "sbd", settings, { profile: { age: 16 } });
  const last = rowsOf((await plan(page)).at(-1));
  expect(last).toHaveLength(3);
  for (const [name] of last) expect(name).toContain("test de 5 répétitions");
});

for (const weeks of [4, 6, 7, 8, 10, 12, 16]) {
  test(`Force, ${weeks} semaines : décharge juste avant le test`, async ({
    page,
  }) => {
    await open(
      page,
      "sbd",
      { level: "expert", sessions: 4, rank: "or" },
      { weeks },
    );
    const phases = (await plan(page)).map(({ phase }) => phase);
    expect(phases).toHaveLength(weeks);
    expect(phases.slice(-3)).toEqual([
      "Intensification",
      "Décharge",
      "Test des objectifs",
    ]);
    // Jamais plus de quatre semaines de charge de suite.
    expect(phases.join()).not.toMatch(
      /((Accumulation|Progression|Intensification),){5}/,
    );
  });
}

for (const [rank, sessions] of [
  ["bronze", 2],
  ["bronze", 5],
  ["or", 3],
  ["champion", 6],
]) {
  test(`HYROX ${rank}, ${sessions} séances : les huit stations tournent et la veille reste facile`, async ({
    page,
  }) => {
    await open(page, "hyrox", { rank, sessions, target: "auto" });
    const weeks = await plan(page);
    const names = weeks
      .filter(({ phase }) => phase !== "Simulation")
      .flatMap(rowsOf)
      .map(([name]) => name);
    for (const station of STATIONS)
      expect(names.some((name) => name.startsWith(station))).toBe(true);
    const eve = weeks.at(-1).sessions.at(-1);
    expect(eve.title).toContain("Facile");
    expect(eve.rows).toHaveLength(1);
    expect(eve.rows[0][1]).toBe("20 min");
    // Semaine allégée : de vrais intervalles, jamais « 400 m facile ».
    expect(JSON.stringify(weeks)).not.toMatch(/400 m[^\]]*facile/);
    expect(JSON.stringify(weeks)).not.toContain("1 tours");
  });
}

test("HYROX : un squat faible n'alourdit plus les traîneaux", async ({
  page,
}) => {
  await open(
    page,
    "hyrox",
    { rank: "elite", sessions: 5, target: "auto" },
    { records: { squat: 80 } },
  );
  expect(JSON.stringify(await plan(page))).not.toMatch(/lourd|\+ \d+ %/);
});

test("Musculation : leg extension gardé et semaine allégée vraiment plus légère", async ({
  page,
}) => {
  const base = { goal: "muscle", experience: "intermediaire", duration: 60 };
  const settings = {
    ...base,
    days: 4,
    sessions: 4,
    equipment: "salle",
    priority: "aucun",
    rank: "bronze",
  };
  const profile = { ...base, days: 4 };
  await open(page, "physique", settings, { profile });
  const weeks = await plan(page);
  const names = rowsOf(weeks[0]).map(([name]) => name);
  expect(names.some((name) => name.startsWith("Leg extension"))).toBe(true);
  expect(setsOf(weeks[3])).toBeLessThan(setsOf(weeks[2]) * 0.8);
});

// Volume d'une semaine allégée comparé à la semaine de charge précédente.
const kilometres = (week) =>
  rowsOf(week).reduce(
    (sum, [, dose]) =>
      sum + Number(/([\d,]+) km/.exec(dose)?.[1].replace(",", ".") ?? 0),
    0,
  );
const minutes = (week) =>
  rowsOf(week)
    .filter(([name]) => /^(Footing|Sortie longue)/.test(name))
    .reduce(
      (sum, [, dose]) => sum + Number(/^(\d+) min/.exec(dose)?.[1] ?? 0),
      0,
    );
const RECOVERY = {
  running: [{ sessions: 4, rank: "or" }, kilometres, /allégée/],
  hyrox: [{ sessions: 5, rank: "or", target: "auto" }, setsOf, /allégée/],
  hybrid: [{ sessions: 6, rank: "or", perDay: 2 }, setsOf, /allégée/],
  sbd: [{ level: "expert", sessions: 4, rank: "or" }, setsOf, /Décharge/],
  physique: [
    {
      goal: "muscle",
      experience: "intermediaire",
      duration: 60,
      days: 4,
      sessions: 4,
      equipment: "salle",
      priority: "aucun",
      rank: "or",
    },
    setsOf,
    /allégée/,
  ],
};
for (const [program, [settings, volumeOf, phase]] of Object.entries(RECOVERY)) {
  test(`Semaine de récupération (${program}) : environ 40 % de volume en moins`, async ({
    page,
  }) => {
    await open(page, program, settings);
    const weeks = await plan(page);
    const index = weeks.findIndex((week) => phase.test(week.phase));
    expect(index).toBeGreaterThan(0);
    const kept = volumeOf(weeks[index]) / volumeOf(weeks[index - 1]);
    expect(kept).toBeGreaterThan(0.48);
    expect(kept).toBeLessThan(0.68);
  });
}

test("Semaine de récupération : les footings HYROX baissent aussi", async ({
  page,
}) => {
  await open(page, "hyrox", { sessions: 4, rank: "or", target: "auto" });
  const weeks = await plan(page);
  expect(minutes(weeks[3]) / minutes(weeks[2])).toBeCloseTo(0.6, 1);
});

test("Semaine de récupération : un programme validé avant ne change pas", async ({
  page,
}) => {
  const settings = { sessions: 4, rank: "or" };
  await open(page, "running", settings, { engine: "running-3" });
  const weeks = await plan(page);
  expect(kilometres(weeks[3]) / kilometres(weeks[2])).toBeCloseTo(0.8, 1);
});

// Dernière semaine avant la course, comparée à la dernière semaine de charge.
for (const [program, settings, volumeOf] of [
  ["running", { sessions: 4, rank: "or" }, kilometres],
  ["hybrid", { sessions: 6, rank: "or", perDay: 2 }, minutes],
  ["hyrox", { sessions: 3, rank: "or", target: "auto" }, setsOf],
]) {
  test(`Dernière semaine avant le jour J (${program}) : environ 40 % de volume en moins`, async ({
    page,
  }) => {
    await open(page, program, settings);
    const weeks = await plan(page);
    const load = weeks.findLast(
      ({ phase }) => !/allégée|Affûtage|Simulation/.test(phase),
    );
    const kept = volumeOf(weeks.at(-1)) / volumeOf(load);
    expect(kept).toBeGreaterThan(0.4);
    expect(kept).toBeLessThan(0.7);
  });
}

// Choix d'entraînement (README, « Choix d'entraînement »).
const distanceOf = ({ rows }) =>
  Number(/([\d,]+) km/.exec(rows[0][1])[1].replace(",", "."));

test("Course à 4 séances : sortie longue jamais dépassée, seuil en alternance, fractions réduites à l'affûtage", async ({
  page,
}) => {
  await open(page, "running", { sessions: 4, rank: "or" }, { weeks: 12 });
  const weeks = await plan(page);
  for (const week of weeks.slice(0, -2)) {
    const long = week.sessions.find(({ title }) => /longue/.test(title));
    for (const session of week.sessions)
      expect(distanceOf(session)).toBeLessThanOrEqual(distanceOf(long));
  }
  const titles = weeks.map(({ sessions }) =>
    sessions.map(({ title }) => title).join(),
  );
  expect(titles[0]).toContain("Intervalles");
  expect(titles[1]).toContain("Tempo");
  const fractions = (index) =>
    page
      .locator(".sbd-week-card")
      .nth(index)
      .evaluate((card) => Number(/(\d+) × \d+ m/.exec(card.textContent)[1]));
  expect(await fractions(10)).toBeLessThan(await fractions(8));
});

test("Force en douceur : les charges montent de 65 à 70 %", async ({
  page,
}) => {
  await open(page, "sbd", {
    rhythm: "douceur",
    level: "beginner",
    sessions: 3,
    rank: "bronze",
  });
  const heaviest = (await plan(page))
    .slice(0, -1)
    .map((week) =>
      Math.max(
        ...rowsOf(week).map(([, , load]) =>
          Number(/([\d,]+) %/.exec(load)?.[1].replace(",", ".") ?? 0),
        ),
      ),
    );
  expect(heaviest.slice(0, 2)).toEqual([65, 67.5]);
  expect(Math.max(...heaviest)).toBe(70);
});

test("Musculation : mollets chaque semaine dès 60 min, barre en 8 à 12 répétitions pour la santé", async ({
  page,
}) => {
  const base = { goal: "sante", experience: "avance", duration: 60 };
  await open(
    page,
    "physique",
    {
      ...base,
      days: 2,
      sessions: 2,
      equipment: "salle",
      priority: "aucun",
      rank: "or",
    },
    { profile: { ...base, days: 2 } },
  );
  const rows = rowsOf((await plan(page))[2]);
  expect(rows.some(([name]) => /mollets/i.test(name))).toBe(true);
  expect(rows.find(([name]) => name.startsWith("Squat barre"))[1]).toMatch(
    /× 12/,
  );
});

test("HYROX, 2 séances par jour : 2 min de repos entre les 1000 m", async ({
  page,
}) => {
  await open(page, "hybrid", { rank: "or", sessions: 6, perDay: 2 });
  const fast = (await plan(page))
    .flatMap(rowsOf)
    .filter(([name]) => name.startsWith("Fractions 1000 m"));
  expect(fast.length).toBeGreaterThan(0);
  for (const row of fast) expect(row[3]).toMatch(/^2 min/);
});
