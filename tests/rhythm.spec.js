import {
  validateMusculation,
  validateOldMusculation,
  test,
  expect,
  seedStorage,
  selectDuration,
  inDays,
  validateHybrid,
  SAMPLE_PROFILE,
} from "./fixtures.js";

// Rythme, nombre de séances et jours de repos, choisis dans les cinq
// programmes d'entraînement, à tous les rangs.
test.use({ supabaseMode: "member" });

const CHAD = {
  bench: 140,
  squat: 200,
  deadlift: 240,
  fiveKm: "16:30",
  tenKm: "34:30",
  hyrox: "1:00:30",
};
const DAYS = [
  "Lundi",
  "Mardi",
  "Mercredi",
  "Jeudi",
  "Vendredi",
  "Samedi",
  "Dimanche",
];

const PAGES = {
  physique: {
    url: "/physique.html",
    button: /Valider mon programme Musculation/,
  },
  sbd: { url: "/force.html", button: /Valider mon bloc SBD/ },
  hyrox: { url: "/hyrox.html", button: /Valider mon programme HYROX/ },
};

// Musculation (moteur physique-2) demande aussi une approche.
const validate = (page, program) =>
  program === "physique"
    ? validateMusculation(page)
    : page.getByRole("button", { name: PAGES[program].button }).click();
const form = (page) => page.locator("[data-program-questionnaire]");
const pickRhythm = (page, name) =>
  form(page)
    .getByRole("radio", { name: new RegExp(name) })
    .check();
const rest = async (page, names) => {
  for (const name of names)
    await form(page).getByRole("checkbox", { name, exact: true }).check();
};
const settings = (page, program) =>
  page.evaluate(
    (key) => window.LuxaTrainingLog.activeProgram(key).settings,
    program,
  );
const seed = (page, profile = {}, records = CHAD) =>
  seedStorage(page, {
    "luxa-fit-profile-v1": { ...SAMPLE_PROFILE, ...profile },
    ...(records ? { "luxa-fit-performance-v1": records } : {}),
  });
// Jour de la semaine (0 = lundi) de chaque séance affichée, semaine par semaine.
const sessionDays = (page) =>
  page.evaluate(() =>
    [...document.querySelectorAll(".sbd-week-card")].map((card) =>
      [...card.querySelectorAll("[data-session-date]")].map(
        (node) =>
          (new Date(`${node.dataset.sessionDate}T12:00:00`).getDay() + 6) % 7,
      ),
    ),
  );

for (const [program, { url }] of Object.entries(PAGES)) {
  test(`${program} : un Chad choisit 3 séances et ses jours de repos`, async ({
    page,
  }) => {
    await seed(page, { goal: "performance" });
    await page.goto(url);
    await form(page).getByLabel("Séances par semaine").selectOption("3");
    await rest(page, ["Mercredi", "Samedi", "Dimanche"]);
    await validate(page, program);
    expect(await settings(page, program)).toMatchObject({
      rhythm: "performance",
      sessions: 3,
      rest: "367",
    });
    for (const week of await sessionDays(page)) {
      expect(week).toHaveLength(3);
      for (const day of week) expect([2, 5, 6]).not.toContain(day);
    }
  });
}

test("Hybride : 4 jours, une séance par jour, la course garde sa date", async ({
  page,
}) => {
  await seed(page);
  await page.goto("/hyrox.html?formule=2");
  await form(page)
    .getByLabel("Jours d'entraînement par semaine")
    .selectOption("4");
  await form(page).getByLabel("Séances par jour").selectOption("1");
  await rest(page, ["Mardi", "Dimanche"]);
  await validateHybrid(page, {
    days: 45,
    hyroxTime: "1:00:00",
    runTime: "34:00",
  });
  expect(await settings(page, "hybrid")).toMatchObject({
    rank: "chad",
    sessions: 4,
    perDay: 1,
    rest: "27",
  });
  const weeks = await sessionDays(page);
  for (const [index, week] of weeks.entries()) {
    expect(week).toHaveLength(4);
    // La course peut tomber un jour de repos, pas les autres séances.
    const last = index === weeks.length - 1;
    for (const day of last ? week.slice(0, -1) : week)
      expect([1, 6]).not.toContain(day);
  }
  const cards = page.locator(".sbd-week-card");
  await expect(cards.first().getByText("Valider ma séance")).toHaveCount(4);
  await expect(
    page.locator(`[data-session-date="${inDays(45)}"]`),
  ).toContainText("Jour de course");
});

test("Hybride en douceur : pas de VMA ni d'avertissement, temps atteignables", async ({
  page,
}) => {
  await seed(page, { goal: "forme" }, { ...CHAD, hyrox: "1:30:00" });
  await page.goto("/hyrox.html?formule=2");
  await expect(form(page).getByLabel("Séances par jour")).toHaveValue("1");
  await validateHybrid(page, {
    days: 41,
    hyroxTime: "1:05:00",
    runTime: "33:00",
  });
  const results = page.locator("#hybrid-program-results");
  await expect(results).toContainText("rythme « En douceur »");
  await expect(results).not.toContainText("Fractions 1000 m");
  await expect(page.getByRole("dialog")).toBeHidden();
});

test("trop de jours de repos : message, rien n'est validé", async ({
  page,
}) => {
  await seed(page);
  await page.goto("/physique.html");
  await form(page).getByLabel("Séances par semaine").selectOption("5");
  await rest(page, ["Lundi", "Mardi", "Mercredi"]);
  await expect(form(page)).toContainText("garde 2 jours de repos au plus");
  await validateMusculation(page);
  await expect(form(page)).toBeVisible();
  await expect(page.locator("[data-program-lock]")).toBeHidden();
  await form(page)
    .getByRole("checkbox", { name: "Mercredi", exact: true })
    .uncheck();
  await expect(form(page)).toContainText(
    "Jours prévus : mercredi, jeudi, vendredi, samedi et dimanche.",
  );
});

test("rythme proposé : en douceur pour une remise en forme, équilibré pour un débutant", async ({
  page,
}) => {
  await seed(page, { goal: "forme", days: 5 });
  await page.goto("/physique.html");
  await expect(
    form(page).getByRole("radio", { name: /En douceur/ }),
  ).toBeChecked();
  await expect(form(page).getByLabel("Séances par semaine")).toHaveValue("3");
  await page.evaluate(
    (profile) => {
      localStorage.setItem("luxa-fit-profile-v1", JSON.stringify(profile));
      window.dispatchEvent(new CustomEvent("luxafit:profilechange"));
    },
    { ...SAMPLE_PROFILE, experience: "debutant" },
  );
  await expect(
    form(page).getByRole("radio", { name: /Équilibré/ }),
  ).toBeChecked();
});

const totalSets = async (page) => {
  const cells = await page
    .locator(".sbd-week-card")
    .first()
    .locator('td[data-label="Séries × reps"]')
    .allTextContents();
  return cells.reduce((sum, text) => sum + (Number.parseInt(text, 10) || 0), 0);
};
for (const program of ["physique", "sbd"]) {
  test(`${program} : le volume monte avec le rythme`, async ({ page }) => {
    // Rang Force Champion.
    await seed(page, {}, { ...CHAD, bench: 115, squat: 155, deadlift: 185 });
    await page.goto(PAGES[program].url);
    await pickRhythm(page, "En douceur");
    await form(page).getByLabel("Séances par semaine").selectOption("4");
    // Ancien moteur : le rang Force y dose les séries (V2 : musculation.spec.js).
    if (program === "physique") await validateOldMusculation(page);
    else await validate(page, program);
    const sets = [await totalSets(page)];
    await expect(page.locator(".sbd-program-results")).toContainText(
      "Rythme « En douceur »",
    );
    for (const rhythm of ["equilibre", "performance"]) {
      await page.evaluate(
        ([key, value]) =>
          window.LuxaTrainingLog.updateSettings(key, { rhythm: value }),
        [program, rhythm],
      );
      sets.push(await totalSets(page));
    }
    expect(sets[1]).toBeGreaterThan(sets[0]);
    expect(sets[2]).toBeGreaterThan(sets[1]);
  });
}

test("Force en douceur : possible sans 1RM, sans barre visée", async ({
  page,
}) => {
  await seed(page, { goal: "forme" }, null);
  await page.goto("/force.html");
  await expect(form(page).getByLabel("Squat visé")).toBeHidden();
  await expect(page.locator("[data-program-checklist]")).toContainText(
    "conseillé, pas obligatoire",
  );
  await page.getByRole("button", { name: PAGES.sbd.button }).click();
  const results = page.locator("#sbd-program-results");
  await expect(results).toBeVisible();
  await expect(results).toContainText("Charge libre");
  await expect(results).not.toContainText("NaN");
  await expect(page.locator(".sbd-week-card")).toHaveCount(4);
});

test("Course en douceur : marche et course, sans chrono ni objectif", async ({
  page,
}) => {
  await seed(page, { goal: "forme" }, null);
  await page.goto("/course.html");
  await expect(form(page).getByLabel("Distance visée")).toBeHidden();
  await rest(page, ["Samedi", "Dimanche"]);
  await page.getByRole("button", { name: /Valider mon plan/ }).click();
  const results = page.locator("#running-program-results");
  await expect(results).toBeVisible();
  const cards = page.locator(".sbd-week-card");
  await expect(cards).toHaveCount(12);
  await expect(cards.first()).toContainText(
    "8 × (1 min de course + 2 min de marche)",
  );
  await expect(cards.last()).toContainText("30 min de course lente");
  await expect(results).not.toContainText("min/km");
  for (const week of await sessionDays(page))
    for (const day of week) expect([5, 6]).not.toContain(day);

  // Validation d'une séance, puis rechargement : le plan reste.
  const first = cards.first().locator(".custom-session").first();
  await first.getByText("Valider ma séance").click();
  await first.getByRole("button", { name: "Tout est réussi" }).click();
  await first.getByRole("button", { name: /Enregistrer/ }).click();
  expect(
    await page.evaluate(() => window.LuxaTrainingLog.list("running").length),
  ).toBe(1);
  await page.reload();
  await expect(cards).toHaveCount(12);
  // L'accueil et le Dashboard lisent ce programme sans objectif.
  await page.goto("/index.html");
  await expect(page.locator("#mon-espace")).toContainText("Course");
  await page.goto("/dashboard.html#ameliorer");
  await expect(page.locator("#ameliorer")).toBeVisible();
});

test("Course en douceur : le point de départ raccourcit le plan", async ({
  page,
}) => {
  await seed(page);
  await page.goto("/course.html");
  await pickRhythm(page, "En douceur");
  await form(page)
    .getByLabel("Aujourd'hui, je peux courir sans m'arrêter")
    .selectOption("8");
  await form(page).getByLabel("Séances par semaine").selectOption("5");
  await page.getByRole("button", { name: /Valider mon plan/ }).click();
  const cards = page.locator(".sbd-week-card");
  await expect(cards).toHaveCount(4);
  // Trois courses au plus, le reste en marche.
  await expect(
    cards.first().getByRole("heading", { name: /Marche active/ }),
  ).toHaveCount(2);
});

test("Course : 6 séances par semaine jusqu'au test", async ({ page }) => {
  await seed(page);
  await page.goto("/course.html");
  await form(page).getByLabel("Séances par semaine").selectOption("6");
  await form(page).getByLabel("Distance visée").selectOption("10");
  await selectDuration(form(page), "Temps visé", "34:00");
  await form(page).getByLabel("Kilomètres actuels par semaine").fill("60");
  await form(page).getByLabel("Sortie la plus longue récente").fill("16");
  await form(page).getByLabel("Date du test ou de la course").fill(inDays(60));
  await rest(page, ["Vendredi"]);
  await page.getByRole("button", { name: /Valider mon plan/ }).click();
  const weeks = await sessionDays(page);
  for (const week of weeks) expect(week).toHaveLength(6);
  for (const day of weeks.slice(0, -1).flat()) expect(day).not.toBe(4);
  await expect(
    page.locator(`[data-session-date="${inDays(60)}"]`),
  ).toContainText("Test final");
});

test("les jours de repos se changent en cours de programme", async ({
  page,
}) => {
  await seed(page);
  await page.goto("/physique.html");
  await form(page).getByLabel("Séances par semaine").selectOption("3");
  await validateMusculation(page);
  const bar = page.locator("[data-program-lock]");
  await expect(bar).toContainText("Aucun jour de repos imposé");
  const title = page.locator(".sbd-week-card h5").first();
  const before = await title.textContent();
  await bar.getByRole("button", { name: "Changer mes jours de repos" }).click();
  for (const name of ["Lundi", "Jeudi"])
    await bar.getByRole("checkbox", { name, exact: true }).check();
  await bar.getByRole("button", { name: "Enregistrer mes jours" }).click();
  await expect(bar).toContainText("Jours de repos choisis : lundi et jeudi.");
  await expect(
    bar.getByRole("button", { name: "Changer mes jours de repos" }),
  ).toBeFocused();
  for (const week of await sessionDays(page))
    for (const day of week) expect([0, 3]).not.toContain(day);
  expect(await title.textContent()).toBe(before);
});

test("dates : jamais un jour de repos, une séance par jour, la course à sa date", async ({
  page,
}) => {
  await page.goto("/force.html");
  const errors = await page.evaluate(() => {
    const { read, dates } = window.LuxaProgramRhythm;
    const Log = window.LuxaTrainingLog;
    const weekday = (iso) => new Date(`${iso}T12:00:00`).getDay() || 7;
    const found = [];
    const rests = Array.from({ length: 128 }, (_, mask) =>
      [1, 2, 3, 4, 5, 6, 7].filter((day) => mask & (1 << (day - 1))).join(""),
    );
    for (const rest of rests)
      for (let count = 2; count <= 7 - rest.length; count += 1)
        for (let from = 0; from < 7; from += 1) {
          const start = Log.addDaysISO("2027-03-01", from);
          const choice = read({
            settings: { rhythm: "equilibre", sessions: count, rest },
          });
          for (const days of [7, 20, 34, 45]) {
            const weeks = Math.max(3, Math.floor((days - 6) / 7) + 1);
            const final = {
              date: Log.addDaysISO(start, days),
              endOffset: 6,
              weeks,
            };
            const all = Array.from({ length: weeks }, (_, weekIndex) =>
              dates({ choice, start, weekIndex, count, final }),
            );
            const flat = all.flat();
            const late = flat.some((day, i) => i && day <= flat[i - 1]);
            const onRest = flat
              .slice(0, -1)
              .some((day) => rest.includes(String(weekday(day))));
            if (
              late ||
              onRest ||
              flat.at(-1) !== final.date ||
              all.some((week) => week.length !== count)
            )
              found.push({ rest, count, start, days, all });
          }
        }
    return found.slice(0, 3);
  });
  expect(errors).toEqual([]);
});

test("noms des jours dans l'ordre de la semaine", async ({ page }) => {
  await seed(page);
  await page.goto("/physique.html");
  const names = await form(page)
    .getByRole("checkbox")
    .evaluateAll((nodes) => nodes.map((node) => node.ariaLabel));
  expect(names).toEqual(DAYS);
});
