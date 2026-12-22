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
  hybrid: ["/hyrox.html?formule=2", "hybrid-3"],
  hyrox: ["/hyrox.html", "hyrox-3"],
  running: ["/course.html", "running-3"],
  sbd: ["/force.html", "sbd-2"],
  physique: ["/physique.html", "physique-2"],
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
