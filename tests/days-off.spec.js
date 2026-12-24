import { test, expect, seedStorage, SAMPLE_PROFILE } from "./fixtures.js";

// Jours de congé (25 décembre 2026 et 1er janvier 2027) : la séance prévue est
// annulée dans tous les programmes, sans être déplacée ni comptée comme non
// faite. README, « Jours de congé ».
test.use({ supabaseMode: "member", daysOff: true });

const LOG = "luxa-fit-training-log-v1";
const CIRCUIT = "Tours sous fatigue";
const DATES = { start: "2026-12-21", date: "2027-02-20" };
const PROGRAMS = {
  physique: { url: "/physique.html", settings: { duration: 60, days: 5 } },
  sbd: {
    url: "/force.html",
    settings: { level: "expert" },
    goal: { bench: 105, squat: 145, deadlift: 185 },
  },
  running: {
    url: "/course.html",
    settings: { sessions: 5 },
    goal: {
      distance: 10,
      time: 2760,
      weeklyKm: 40,
      longestKm: 14,
      frequency: 5,
    },
  },
  hyrox: { url: "/hyrox.html", goal: { time: 4900 } },
  hybrid: {
    url: "/hyrox.html?formule=2",
    settings: { sessions: 6, rest: "7" },
    goal: { hyroxTime: 4900, distance: 10, runTime: 2760 },
  },
};

const done = (program, plan, week, day, date) => ({
  id: `${program}|${plan}|${week}|${day}`,
  program,
  plan,
  week,
  day,
  title: "Essai",
  date: `${date}T12:00:00.000Z`,
  items: [
    { key: "a", label: "A", kind: "check", target: {}, actual: {}, done: true },
  ],
});

async function open(
  page,
  program,
  {
    now = "2026-12-24",
    sessions = [],
    start = DATES.start,
    config = null,
  } = {},
) {
  const { url, goal, settings = {} } = PROGRAMS[program];
  await page.clock.setFixedTime(new Date(`${now}T12:00:00`));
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
    ...(goal
      ? { "luxa-fit-goals-v1": { [program]: { ...goal, ...DATES, start } } }
      : {}),
    [LOG]: {
      format: 3,
      sessions,
      starts: { [program]: start },
      programs: {
        [program]: {
          since: start,
          ...(config ? { config } : {}),
          settings: {
            rank: "or",
            rhythm: "performance",
            sessions: 5,
            rest: "67",
            ...settings,
          },
        },
      },
    },
  });
  await page.goto(url);
  await expect(page.locator(".sbd-week-card").first()).toBeAttached();
}
const day = (page, date) => page.locator(`[data-session-date="${date}"]`);

for (const program of Object.keys(PROGRAMS)) {
  test(`${program} : séances du 25 décembre et du 1er janvier annulées`, async ({
    page,
  }) => {
    await open(page, program);
    for (const [date, name] of [
      ["2026-12-25", "Noël"],
      ["2027-01-01", "Nouvel An"],
    ]) {
      const off = day(page, date);
      await expect(off).toHaveCount(1);
      await expect(off).toContainText(`Jour de congé (${name})`);
      await expect(off.locator(".session-tracker, table")).toHaveCount(0);
      // Son bouton n'annonce plus la séance annulée.
      await expect(
        page.locator(`.week-strip-day:has(+ [data-session-date="${date}"])`),
      ).toHaveAttribute("aria-label", /^Jour \d+.* : Repos \(jour de congé\)$/);
    }
    // Les autres jours ne bougent pas.
    for (const date of ["2026-12-24", "2026-12-31", "2027-01-08"])
      await expect(
        day(page, date).locator(".session-tracker").first(),
      ).toBeAttached();
  });
}

test("le jour même : la prochaine séance est celle d'après, rien à rattraper", async ({
  page,
}) => {
  await open(page, "physique", { now: "2026-12-25" });
  const next = page.locator("[data-program-today]");
  await expect(next).toContainText("Prochaine séance");
  await expect(next).toContainText(/lundi 28/i);
});

test("après le congé : ni séance manquée, ni séance prévue en trop", async ({
  page,
}) => {
  await open(page, "physique", { now: "2026-12-26" });
  const missed = page.locator(".coach-box-list");
  await expect(missed).toContainText("24 décembre");
  await expect(missed).not.toContainText("25 décembre");

  await page.goto("/");
  const home = page.locator("#mon-espace");
  await expect(
    home.getByRole("group", { name: "Ma semaine" }).getByRole("listitem"),
  ).toContainText([
    "lundi 21 : non faite",
    "mardi 22 : non faite",
    "mercredi 23 : non faite",
    "jeudi 24 : non faite",
    "vendredi 25 : repos",
    "samedi 26 : repos",
    "dimanche 27 : repos",
  ]);
  await expect(home).toContainText("0 / 4");
});

test("semaine complète sans le jour de congé : le bilan est prêt", async ({
  page,
}) => {
  const plan = "bloc-2026-12-21-0";
  await open(page, "physique", {
    now: "2026-12-24",
    sessions: [0, 1, 2, 3].map((index) =>
      done("physique", plan, 0, index, `2026-12-${21 + index}`),
    ),
  });
  await expect(page.locator(".coach-box-facts").first()).toContainText(
    "4 séances sur 4",
  );
});

test("une séance déjà validée d'avance garde son contenu", async ({ page }) => {
  await open(page, "physique", {
    sessions: [done("physique", "bloc-2026-12-21-0", 0, 4, "2026-12-24")],
  });
  const off = day(page, "2026-12-25");
  await expect(off.locator(".session-tracker.is-logged")).toHaveCount(1);
  await expect(off).not.toContainText("Jour de congé");
});

test("la course ou le test final d'un jour de congé a lieu", async ({
  page,
}) => {
  await page.goto("/physique.html");
  expect(
    await page.evaluate(() => {
      const { isOff } = window.LuxaProgramRhythm;
      return [isOff("2027-01-01"), isOff("2027-01-01", "2027-01-01")];
    }),
  ).toEqual([true, false]);
});

test("bilan d'un programme terminé : les séances annulées ne sont pas prévues", async ({
  page,
}) => {
  await open(page, "hybrid");
  const planned = await page.evaluate(() => {
    const Log = window.LuxaTrainingLog;
    const active = { program: "hybrid", ...Log.activeProgram("hybrid") };
    const total = active.agenda.counts.reduce((sum, count) => sum + count, 0);
    // Jour 5 : combien de séances, deux semaines de suite.
    const off = [0, 1].reduce(
      (sum, week) => sum + active.agenda.loads[week].split(" ")[4].length,
      0,
    );
    const debrief = window.LuxaProgramResult.debriefOf(active);
    return { debrief: debrief.planned, expected: total - off, off };
  });
  expect(planned.off).toBeGreaterThan(1);
  expect(planned.debrief).toBe(planned.expected);
});

test("tours sous fatigue annulés par un congé : deux tours la semaine allégée", async ({
  page,
}) => {
  // Semaine 3 (de charge) : vendredi 1er janvier ; semaine 4 : allégée.
  await open(page, "hybrid", {
    start: "2026-12-14",
    config: { mixFrom: "2026-12-25" },
  });
  await expect(day(page, "2027-01-01")).not.toContainText(CIRCUIT);
  const evening = day(page, "2027-01-08").locator(".hybrid-moment").last();
  await expect(evening).toContainText(CIRCUIT);
  await expect(evening).toContainText("2 tours");
  await expect(day(page, "2027-01-08")).not.toContainText("Tours hybrides");
});
