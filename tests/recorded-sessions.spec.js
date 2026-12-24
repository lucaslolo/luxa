import {
  test,
  expect,
  inDays,
  seedStorage,
  selectDuration,
  SAMPLE_PROFILE,
} from "./fixtures.js";

// Séance validée (Force, Course, Musculation) : son tableau reste celui du
// formulaire « Modifier ma séance », même quand le programme est recalculé.
// HYROX a la même règle, dans hyrox-ease.spec.js.
test.use({ supabaseMode: "member" });

const LOG = "luxa-fit-training-log-v1";
const PROGRAMS = {
  physique: { page: "/physique.html", engine: "physique-4" },
  sbd: {
    page: "/force.html",
    engine: "sbd-4",
    settings: { level: "expert" },
  },
  running: { page: "/course.html", engine: "running-5" },
  douceur: {
    page: "/course.html",
    engine: "running-5",
    key: "running",
    settings: { rhythm: "douceur", startStep: 0, sessions: 3 },
  },
};

async function open(page, name) {
  const { page: url, engine, settings = {}, key = name } = PROGRAMS[name];
  const since = inDays(0);
  await seedStorage(page, {
    "luxa-fit-profile-v1": SAMPLE_PROFILE,
    "luxa-fit-performance-v1": {
      bench: 100,
      squat: 140,
      deadlift: 170,
      fiveKm: "22:30",
      tenKm: "47:00",
      hyrox: "1:15:00",
    },
    ...(name === "running"
      ? {
          "luxa-fit-goals-v1": {
            running: {
              distance: 10,
              time: 2700,
              weeklyKm: 30,
              longestKm: 10,
              frequency: 5,
              start: since,
              date: inDays(83),
            },
          },
        }
      : {}),
    [LOG]: {
      format: 5,
      sessions: [],
      starts: { [key]: since },
      programs: {
        [key]: {
          since,
          settings: { rank: "or", ...settings },
          config: { engine },
        },
      },
    },
  });
  await page.goto(url);
  await expect(page.locator(".sbd-week-card").first()).toBeAttached();
  return key;
}

const session = (page, day) =>
  page.locator(".sbd-week-card").first().locator(".custom-session").nth(day);

// Contenu affiché : consigne et tableau, sans les notes d'adaptation.
const shown = (page, day) =>
  session(page, day).evaluate((block) => {
    const copy = block.cloneNode(true);
    copy
      .querySelectorAll(".program-adapt-note, .session-tracker")
      .forEach((node) => node.remove());
    return [...copy.querySelectorAll(".custom-session-warmup, tbody td")].map(
      (node) => node.textContent,
    );
  });

// Note tous les exercices : manqués (force) ou courus bien plus vite.
async function record(page, day) {
  const block = session(page, day);
  await block.locator(".session-tracker summary").first().click();
  const groups = block.getByRole("radiogroup");
  await block.getByRole("button", { name: "Tout est réussi" }).click();
  for (let index = 0; index < (await groups.count()); index += 1) {
    const missed = groups
      .nth(index)
      .getByRole("radio", { name: "Pas atteint", exact: true });
    if (await missed.count()) await missed.check();
  }
  for (const [label, value] of [
    ["Répétitions réussies par série", "1"],
    ["Charge utilisée", "30"],
  ])
    for (const input of await block.getByLabel(label).all())
      if (await input.isVisible()) await input.fill(value);
  if (await block.locator('[name="pace"]').count())
    await selectDuration(block, "Allure moyenne sur les fractions", "3:30");
  await block.getByRole("button", { name: /^Enregistrer/ }).click();
  await expect(block.locator(".session-tracker-state")).toContainText(
    "objectif",
  );
}

for (const [name, day] of [
  ["physique", 0],
  ["sbd", 0],
  ["running", 1],
]) {
  test(`${name} : le tableau d'une séance validée ne change plus`, async ({
    page,
  }) => {
    const key = await open(page, name);
    const before = await shown(page, day);
    const next = await page
      .locator(".sbd-week-card")
      .nth(1)
      .locator("tbody")
      .allTextContents();
    await record(page, day);
    expect(await shown(page, day)).toEqual(before);
    // Les séances suivantes, elles, s'adaptent.
    expect(
      await page
        .locator(".sbd-week-card")
        .nth(1)
        .locator("tbody")
        .allTextContents(),
    ).not.toEqual(next);

    // Semaine allégée ensuite, puis semaine terminée : rien ne bouge.
    await page.evaluate((program) => {
      const Log = window.LuxaTrainingLog;
      Log.lightenWeek(program, Log.list(program)[0].plan, 0);
    }, key);
    expect(await shown(page, day)).toEqual(before);
    await page.clock.setFixedTime(new Date(`${inDays(8)}T12:00:00`));
    await page.reload();
    await expect(page.locator(".sbd-week-card").first()).toBeAttached();
    expect(await shown(page, day)).toEqual(before);
  });
}

for (const [name, day] of [
  ["sbd", 0],
  ["running", 1],
]) {
  test(`${name} : de nouveaux records ne changent pas la séance validée`, async ({
    page,
  }) => {
    await open(page, name);
    // Course : séance, distance et allure clé, comme le formulaire.
    const kept = async () => {
      const cells = await shown(page, day);
      return name === "running"
        ? [cells[1], cells[2].split(" · ")[0], cells[3]]
        : cells;
    };
    const before = await kept();
    await record(page, day);
    await page.evaluate(() => {
      const key = "luxa-fit-performance-v1";
      const records = JSON.parse(localStorage.getItem(key));
      Object.assign(records, { bench: 120, squat: 165, tenKm: "45:30" });
      localStorage.setItem(key, JSON.stringify(records));
    });
    await page.reload();
    await expect(page.locator(".sbd-week-card").first()).toBeAttached();
    expect(await kept()).toEqual(before);
  });
}

test("Course en douceur : une semaine allégée ensuite ne change pas la séance faite", async ({
  page,
}) => {
  await open(page, "douceur");
  const before = await shown(page, 0);
  const other = await shown(page, 1);
  const block = session(page, 0);
  await block.locator(".session-tracker summary").first().click();
  await block.getByRole("button", { name: "Tout est réussi" }).click();
  await block.getByRole("button", { name: /^Enregistrer/ }).click();
  await expect(block.locator(".session-tracker-state")).toContainText("1/1");
  await page.evaluate(() => {
    const Log = window.LuxaTrainingLog;
    Log.lightenWeek("running", Log.list("running")[0].plan, 0);
  });
  expect(await shown(page, 1)).not.toEqual(other);
  expect(await shown(page, 0)).toEqual(before);
});
