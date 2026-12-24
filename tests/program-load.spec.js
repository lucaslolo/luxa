import {
  test,
  expect,
  seedStorage,
  inDays,
  selectDuration,
  SAMPLE_PROFILE,
} from "./fixtures.js";

// Cumul des programmes : semaine commune, séances le même jour, jours sans
// séance, propositions (jours, allègement), fatigue tous programmes confondus.
test.use({ supabaseMode: "member" });

const PERFORMANCE = "luxa-fit-performance-v1";
const PROFILE = "luxa-fit-profile-v1";
const GOALS = "luxa-fit-goals-v1";
const LOG = "luxa-fit-training-log-v1";
const RECORDS = {
  bench: 90,
  squat: 120,
  deadlift: 150,
  fiveKm: "24:00",
  tenKm: "50:00",
  hyrox: "1:30:00",
};
const PAGES = {
  physique: "physique.html",
  sbd: "force.html",
  running: "course.html",
  hyrox: "hyrox.html",
  hybrid: "hyrox.html?formule=2",
};
const NAMES = {
  physique: "Musculation",
  sbd: "Force",
  running: "Course",
  hyrox: "HYROX",
  hybrid: "HYROX 2 séances par jour",
};
const OWN = {
  physique: { rank: "or", duration: 60 },
  sbd: { rank: "or", level: "expert" },
  running: { rank: "or" },
  hyrox: { rank: "or", target: "elite" },
  hybrid: { rank: "or", division: "open", gender: "men" },
};
const DAYS = [
  "lundi",
  "mardi",
  "mercredi",
  "jeudi",
  "vendredi",
  "samedi",
  "dimanche",
];

// programmes : { physique: { sessions, rest, ago, rhythm, legacy } }
async function seed(page, programs, { sessions = [], goals = {} } = {}) {
  const since = (name) => inDays(-(programs[name].ago ?? 0));
  const runs = programs.running;
  await seedStorage(page, {
    [PERFORMANCE]: RECORDS,
    [PROFILE]: SAMPLE_PROFILE,
    [GOALS]: {
      sbd: null,
      hyrox: null,
      running:
        runs && runs.rhythm !== "douceur"
          ? {
              distance: 10,
              time: 2940,
              weeklyKm: 30,
              longestKm: 9,
              frequency: runs.sessions,
              start: since("running"),
              date: inDays(runs.end ?? 83),
            }
          : null,
      hybrid: programs.hybrid
        ? {
            hyroxTime: 5100,
            distance: 10,
            runTime: 2880,
            start: since("hybrid"),
            date: inDays(83),
          }
        : null,
      ...goals,
    },
    [LOG]: {
      sessions,
      starts: Object.fromEntries(
        Object.keys(programs).map((name) => [name, since(name)]),
      ),
      programs: Object.fromEntries(
        Object.entries(programs).map(([name, choice]) => [
          name,
          {
            since: since(name),
            ...(choice.config ? { config: choice.config } : {}),
            settings: {
              ...OWN[name],
              ...choice.settings,
              ...(name === "physique" ? { days: choice.sessions } : {}),
              ...(choice.legacy
                ? {}
                : {
                    rhythm: choice.rhythm ?? "performance",
                    sessions: choice.sessions,
                    rest: choice.rest ?? "",
                  }),
            },
          },
        ]),
      ),
    },
  });
  // Chaque page écrit le calendrier de son programme.
  for (const name of Object.keys(programs)) await open(page, name);
}
const open = async (page, name) => {
  await page.goto(`/${PAGES[name]}`);
  await expect(page.locator(".sbd-week-card").first()).toBeAttached();
};
const stored = (page) =>
  page.evaluate((key) => JSON.parse(localStorage.getItem(key)), LOG);
const box = (page) =>
  page.getByRole("region", { name: "Mes programmes ensemble" });
const agenda = (page) => page.locator("[data-member-load]");
// Jours de la semaine (1 = lundi) à cocher pour ne garder que `offsets`
// (0 = aujourd'hui).
const restExcept = (...offsets) => {
  const first = new Date().getDay() || 7;
  return [0, 1, 2, 3, 4, 5, 6]
    .filter((offset) => !offsets.includes(offset))
    .map((offset) => ((first - 1 + offset) % 7) + 1)
    .sort()
    .join("");
};
const item = (done = true) => ({
  key: "test",
  label: "Test",
  kind: "check",
  done,
  target: {},
  actual: {},
});
const record = (page, program, extra) =>
  page.evaluate(
    ([name, value, entry]) => {
      const Log = window.LuxaTrainingLog;
      Log.record({
        program: name,
        plan: Log.activeProgram(name).agenda.plan,
        week: 0,
        day: 0,
        title: "Séance test",
        items: [entry],
        ...value,
      });
    },
    [program, extra, extra.items ? null : item()],
  );

// ---- Calendrier commun -----------------------------------------------------
const CALENDARS = {
  "Physique, jours de repos choisis": { physique: { sessions: 4, rest: "67" } },
  "Physique, programme d'avant le choix du rythme": {
    physique: { sessions: 5, legacy: true },
  },
  "Force, 5 séances": { sbd: { sessions: 5, rest: "3" } },
  "Course datée": { running: { sessions: 4, rest: "1" } },
  "Course datée, ancien programme": { running: { sessions: 4, legacy: true } },
  "Course en douceur": {
    running: { sessions: 4, rhythm: "douceur", rest: "7" },
  },
  "HYROX, 6 séances": { hyrox: { sessions: 6 } },
  "HYROX, course datée": { hyrox: { sessions: 5, rest: "3" } },
  "HYROX, ancien programme avec une course datée": {
    hyrox: { sessions: 5, legacy: true },
  },
  "Force, barre visée à une date": { sbd: { sessions: 4, rest: "7" } },
  "Hybride, deux séances par jour": { hybrid: { sessions: 5, rest: "7" } },
  "Hybride, ancien programme": { hybrid: { sessions: 6, legacy: true } },
};
// Objectifs datés de ces calendriers.
const DATED = { hyrox: { time: 5100 }, sbd: { squat: 130 } };
for (const [name, programs] of Object.entries(CALENDARS)) {
  for (const ago of [0, 10]) {
    test(`même calendrier que la page : ${name}, validé il y a ${ago} jours`, async ({
      page,
    }) => {
      const [key] = Object.keys(programs);
      const goals =
        DATED[key] && /date/.test(name)
          ? {
              [key]: { ...DATED[key], start: inDays(-ago), date: inDays(60) },
            }
          : {};
      await seed(page, { [key]: { ...programs[key], ago } }, { goals });
      const { shown, computed } = await page.evaluate((program) => {
        const pages = [
          ...document.querySelectorAll(".sbd-week-card [data-session-date]"),
        ].flatMap((day) =>
          [...day.querySelectorAll(".session-tracker")].map(
            () => day.dataset.sessionDate,
          ),
        );
        const { plan } = window.LuxaTrainingLog.activeProgram(program).agenda;
        return {
          shown: pages.sort(),
          computed: window.LuxaProgramLoad.entries({
            from: "2000-01-01",
            to: "2100-01-01",
            plan,
          })
            .filter((entry) => !entry.race)
            .map((entry) => entry.date)
            .sort(),
        };
      }, key);
      expect(shown.length).toBeGreaterThan(8);
      expect(computed).toEqual(shown);
    });
  }
}

// « Ma semaine » de l'accueil colore les courses sans ouvrir le programme : la
// nature de chaque séance se déduit de sa place dans la semaine.
const single = { perDay: 1 };
const RUN_CALENDARS = {
  "HYROX, 2 séances": { hyrox: { sessions: 2 } },
  "HYROX, 6 séances": { hyrox: { sessions: 6 } },
  "HYROX daté, calcul 4": {
    hyrox: { sessions: 6, config: { engine: "hyrox-4" } },
  },
  "HYROX daté, calcul 2": {
    hyrox: { sessions: 5, config: { engine: "hyrox-2" } },
  },
  "Hybride, ancien programme": { hybrid: { sessions: 6, legacy: true } },
  ...Object.fromEntries(
    [3, 4, 5, 6].flatMap((sessions) =>
      ["hybrid-1", "hybrid-5"].flatMap((engine) => [
        [
          `Hybride ${engine}, ${sessions} jours`,
          { hybrid: { sessions, config: { engine } } },
        ],
        [
          `Hybride ${engine}, ${sessions} jours, une séance par jour`,
          { hybrid: { sessions, config: { engine }, settings: single } },
        ],
      ]),
    ),
  ),
};
for (const [name, programs] of Object.entries(RUN_CALENDARS)) {
  test(`courses reconnues : ${name}`, async ({ page }) => {
    const [key] = Object.keys(programs);
    const goals = /daté/.test(name)
      ? { hyrox: { time: 5100, start: inDays(0), date: inDays(60) } }
      : {};
    await seed(page, programs, { goals });
    const { shown, computed } = await page.evaluate((program) => {
      const RUNS =
        /^(Matin · )?(VMA|Seuil|Footing|Sortie longue|Activation|Course · |Endurance|Fractionné|Allure|4 × 4)/;
      const titles = [
        ...document.querySelectorAll(".sbd-week-card [data-session-date]"),
      ].flatMap((day) => {
        const moments = [...day.querySelectorAll("h6")];
        const names = moments.length
          ? moments.map((node) => node.textContent)
          : [day.querySelector("h5").textContent.replace(/^Jour \d+ · /, "")];
        return names.map((title) => ({ date: day.dataset.sessionDate, title }));
      });
      const { plan } = window.LuxaTrainingLog.activeProgram(program).agenda;
      const text = (date, run, title) => `${date} ${title} : ${run}`;
      const entries = window.LuxaProgramLoad.entries({
        from: "2000-01-01",
        to: "2100-01-01",
        plan,
      }).filter((entry) => !entry.race);
      return {
        shown: titles.map(({ date, title }) =>
          text(date, RUNS.test(title), title),
        ),
        computed: entries.map(({ date, run }, index) =>
          text(date, run, titles[index]?.title),
        ),
      };
    }, key);
    expect(shown.length).toBeGreaterThan(8);
    expect(computed).toEqual(shown);
  });
}

test("difficulté des séances : jambes, haut du corps, facile", async ({
  page,
}) => {
  await seed(page, {
    physique: { sessions: 4 },
    sbd: { sessions: 4 },
    running: { sessions: 5 },
    hyrox: { sessions: 5 },
  });
  const loads = await page.evaluate(() =>
    Object.fromEntries(
      ["physique", "sbd", "running", "hyrox"].map((name) => [
        name,
        window.LuxaTrainingLog.activeProgram(name).agenda.loads[0],
      ]),
    ),
  );
  expect(loads).toEqual({
    physique: "d j d j",
    sbd: "j j d j",
    running: "f j f j j",
    hyrox: "j j j f j",
  });
});

test("Hybride : compté une seule fois, deux séances le même jour ne sont pas un conflit", async ({
  page,
}) => {
  await seed(page, { hybrid: { sessions: 5 } });
  await page.goto("/index.html");
  // Un seul programme : rien à comparer.
  await expect(agenda(page)).toBeHidden();
  const week = await page.evaluate(() => window.LuxaProgramLoad.week());
  expect(week.shared).toEqual([]);
  expect(week.programs).toEqual(["hybrid"]);
});

test("Hybride et Course actifs ensemble (deux appareils) : Course n'est pas comptée deux fois", async ({
  page,
}) => {
  await seed(page, {
    physique: { sessions: 2 },
    running: { sessions: 4 },
    hybrid: { sessions: 5 },
  });
  const before = await stored(page);
  await page.goto("/index.html");
  await expect(agenda(page)).toContainText(
    "Ton programme HYROX à 2 séances par jour contient déjà la course et les stations",
  );
  const week = await page.evaluate(() => window.LuxaProgramLoad.week());
  expect(week.programs).toEqual(["physique", "hybrid"]);
  expect(week.duplicates).toEqual(["running"]);
  // Rien n'est supprimé : le membre choisit.
  expect((await stored(page)).programs).toEqual(before.programs);
});

// ---- Combinaisons ------------------------------------------------------------
const COMBOS = [
  { physique: 3, running: 3 },
  { physique: 3, hyrox: 3 },
  { running: 3, hyrox: 3 },
  { sbd: 3, running: 3 },
  { physique: 3, sbd: 3 },
  { physique: 2, running: 2, hyrox: 2 },
];
for (const combo of COMBOS) {
  const keys = Object.keys(combo);
  const label = keys.map((key) => `${NAMES[key]} ${combo[key]}`).join(" + ");
  test(`${label} : conflit signalé, jours proposés, jour de repos gardé`, async ({
    page,
  }) => {
    const total = Object.values(combo).reduce((sum, count) => sum + count, 0);
    await seed(
      page,
      Object.fromEntries(
        keys.map((key) => [key, { sessions: combo[key], rest: "" }]),
      ),
    );
    await page.goto("/index.html");
    const before = await stored(page);
    const view = agenda(page);
    await expect(view).toContainText(`${total} séances`);
    await expect(view).toContainText("le même jour");
    // Conseil seulement : rien ne change avant le clic.
    expect((await stored(page)).programs).toEqual(before.programs);
    await view
      .getByRole("button", { name: "Appliquer cette répartition" })
      .click();
    // La semaine qui vient n'a plus deux séances le même jour et garde un jour
    // sans séance.
    const week = await page.evaluate(() =>
      window.LuxaProgramLoad.week(
        window.LuxaTrainingLog.addDaysISO(
          new Intl.DateTimeFormat("fr-CA").format(new Date()),
          7,
        ),
      ),
    );
    expect(week.total).toBe(total);
    expect(week.shared).toEqual([]);
    expect(week.restDays).toBe(1);
    // Seuls les jours de repos ont bougé : ni séances, ni dates de départ.
    const after = await stored(page);
    expect(after.starts).toEqual(before.starts);
    keys.forEach((key) => {
      const strip = ({ settings, ...program }) => ({
        ...program,
        settings: { ...settings, rest: null },
      });
      expect(strip(after.programs[key])).toEqual(strip(before.programs[key]));
    });
    await page.reload();
    await expect(
      view.getByRole("button", { name: "Appliquer cette répartition" }),
    ).toHaveCount(0);
  });
}

test("les jours de repos choisis par le membre ne sont jamais utilisés", async ({
  page,
}) => {
  await seed(page, {
    physique: { sessions: 3, rest: "67" },
    running: { sessions: 3, rest: "7" },
  });
  await page.goto("/index.html");
  const changes = await page.evaluate(
    () => window.LuxaProgramLoad.suggest()?.changes ?? [],
  );
  expect(changes.length).toBeGreaterThan(0);
  for (const { program, rest } of changes) {
    const wanted = program === "physique" ? ["6", "7"] : ["7"];
    wanted.forEach((day) => expect(rest).toContain(day));
  }
});

for (const ago of [1, 2, 3, 4, 5, 6]) {
  test(`répartition appliquée en cours de semaine (jour ${ago + 1}) : aucune séance à venir perdue`, async ({
    page,
  }) => {
    await seed(page, {
      physique: { sessions: 4, ago },
      running: { sessions: 3, ago },
    });
    await page.goto("/index.html");
    const upcoming = () =>
      page.evaluate(
        ([from, to]) =>
          window.LuxaProgramLoad.entries({ from, to }).map(
            ({ program, week, day }) => `${program}|${week}|${day}`,
          ),
        [inDays(0), inDays(13 - ago)],
      );
    const before = await upcoming();
    const changes = await page.evaluate(
      () => window.LuxaProgramLoad.suggest()?.changes.length ?? 0,
    );
    if (changes)
      await agenda(page)
        .getByRole("button", { name: "Appliquer cette répartition" })
        .click();
    expect(await upcoming()).toEqual(expect.arrayContaining(before));
  });
}

test("charge cumulée trop forte : compromis expliqué, semaine allégée au choix", async ({
  page,
}) => {
  await seed(page, {
    physique: { sessions: 5 },
    running: { sessions: 5 },
    hyrox: { sessions: 5 },
  });
  await page.goto("/index.html");
  const view = agenda(page);
  await expect(view).toContainText("15 séances");
  await expect(view).toContainText("Ton profil prévoit 4 séances par semaine");
  await expect(view).toContainText("Tout ne rentre pas");
  // Course a l'objectif daté le plus proche : elle est gardée entière.
  await expect(view).toContainText(/garde Course en entier/);
  await expect(
    view.getByRole("button", { name: /Alléger Course/ }),
  ).toHaveCount(0);
  // Course et HYROX : la formule à 2 séances par jour est proposé, sans rien imposer.
  await expect(
    view.getByRole("link", { name: /formule HYROX à 2 séances par jour/ }),
  ).toBeVisible();
  await view
    .getByRole("button", { name: "Alléger Musculation la semaine prochaine" })
    .click();
  const { programs } = await stored(page);
  expect(programs.physique.light).toEqual([
    `${programs.physique.agenda.plan}|1`,
  ]);
  expect(programs.hyrox.light).toBeUndefined();
  await open(page, "physique");
  await expect(
    page.locator(".sbd-week-card").nth(1).locator(".sbd-week-meta"),
  ).toContainText(/allégée à ta demande/);
});

test("page d'un programme : conflits avec les autres programmes", async ({
  page,
}) => {
  await seed(page, {
    physique: { sessions: 3 },
    running: { sessions: 3 },
  });
  await open(page, "physique");
  await expect(box(page)).toContainText("Musculation + Course");
  await box(page).locator("summary").click();
  await box(page)
    .getByRole("button", { name: "Appliquer cette répartition" })
    .click();
  await expect(
    box(page).getByRole("button", { name: "Appliquer cette répartition" }),
  ).toHaveCount(0);
});

test("programmes compatibles : aucun encadré sur les pages", async ({
  page,
}) => {
  await seed(page, {
    physique: { sessions: 2, rest: restExcept(0, 3) },
    running: { sessions: 2, rest: restExcept(1, 5) },
  });
  await open(page, "physique");
  await expect(box(page)).toHaveCount(0);
  await page.goto("/index.html");
  // L'accueil garde la semaine commune, sans avertissement.
  await expect(agenda(page).getByRole("listitem")).toHaveCount(7);
  await expect(agenda(page)).not.toContainText("le même jour");
});

test("un seul programme : rien ne change", async ({ page }) => {
  await seed(page, { physique: { sessions: 6 } });
  await expect(box(page)).toHaveCount(0);
  await page.goto("/index.html");
  await expect(agenda(page)).toBeHidden();
});

test("veille et jour de course : séance dure d'un autre programme signalée", async ({
  page,
}) => {
  // Course dans 3 jours : Physique a une séance dure la veille.
  await seed(page, {
    running: { sessions: 2, end: 3, ago: 24 },
    physique: { sessions: 2, rest: restExcept(0, 2) },
  });
  await page.goto("/index.html");
  await expect(agenda(page)).toContainText(
    /veille de ton test ou de ta course/,
  );
});

test("course dans huit jours : la séance du même jour reste hors de la semaine affichée", async ({
  page,
}) => {
  await seed(page, {
    running: { sessions: 2, end: 7, ago: 24 },
    physique: { sessions: 2, rest: restExcept(0, 4) },
  });
  await page.goto("/index.html");
  const races = await page.evaluate(() => window.LuxaProgramLoad.week().races);
  expect(races).toEqual([]);
});

// ---- Un seul programme d'entraînement à la fois (R-A) ---------------------
// La fenêtre « Ta semaine serait chargée » ne s'ouvre plus pour un nouveau
// programme : un second programme d'entraînement est refusé avant tout
// enregistrement, avec un message clair et sans erreur.
const dialog = (page) =>
  page.getByRole("dialog", { name: "Ta semaine serait chargée" });

test("validation : un second programme d'entraînement est refusé, rien n'est enregistré", async ({
  page,
}) => {
  await seed(page, { running: { sessions: 4 } });
  await page.goto("/physique.html");
  const before = await stored(page);
  const step = page
    .locator("[data-program-checklist]")
    .getByRole("listitem")
    .filter({ hasText: "Aucun autre programme d'entraînement en cours" });
  await expect(step).toContainText("à faire");
  await expect(
    step.getByRole("link", { name: /Le terminer ou l'abandonner/ }),
  ).toHaveAttribute("href", "course.html#programme");
  await page.getByRole("button", { name: /Valider mon programme/ }).click();
  await expect(
    page.getByText(
      "Ton programme Course est en cours : un seul programme d'entraînement à la fois. Termine-le ou abandonne-le d'abord sur sa page.",
    ),
  ).toBeVisible();
  await expect(dialog(page)).toHaveCount(0);
  expect(await stored(page)).toEqual(before);
});

test("deux programmes d'entraînement d'avant la règle : tous deux lisibles, aucun clôturé d'office", async ({
  page,
}) => {
  await seed(page, {
    running: { sessions: 3, ago: 7 },
    physique: { sessions: 3, ago: 7 },
  });
  await page.goto("/physique.html");
  await expect(page.locator("[data-program-lock]")).toContainText(
    "Ton programme Course est aussi en cours.",
  );
  await expect(page.locator(".sbd-week-card").first()).toBeAttached();
  await page.goto("/course.html");
  await expect(page.locator("[data-program-lock]")).toContainText(
    "Ton programme Musculation est aussi en cours.",
  );
  await page.goto("/index.html");
  const after = await stored(page);
  expect(Object.keys(after.programs).sort()).toEqual(["physique", "running"]);
  expect(after.past ?? []).toEqual([]);
});

const VALIDATIONS = {
  sbd: async (page) =>
    page.getByRole("button", { name: /Valider mon (bloc|programme)/ }).click(),
  running: async (page) => {
    const form = page.locator("[data-program-questionnaire]");
    await selectDuration(form, "Temps visé", "49:00");
    await form.locator("#running-weekly-km").fill("30");
    await form.locator("#running-longest-km").fill("9");
    await form.locator("#running-km-goal").fill("40");
    await form.locator("#running-date").fill(inDays(83));
    await form.getByRole("button", { name: /Valider mon/ }).click();
  },
  hyrox: async (page) =>
    page.getByRole("button", { name: /Valider mon programme/ }).click(),
  hybrid: async (page) => {
    const form = page.locator("[data-program-questionnaire]");
    await selectDuration(form, "Temps HYROX visé", "1:25:00");
    await selectDuration(form, "Chrono course visé", "48:00");
    await form.getByLabel("Date de la course").fill(inDays(70));
    await form.getByRole("button", { name: /Valider mon/ }).click();
  },
};
for (const [name, submit] of Object.entries(VALIDATIONS)) {
  test(`validation de ${NAMES[name]} : refusée tant que Physique est en cours, possible après sa fin`, async ({
    page,
  }) => {
    await seed(page, { physique: { sessions: 5 } });
    await page.goto(`/${PAGES[name]}`);
    const read = () =>
      page.evaluate(
        (keys) => keys.map((key) => localStorage.getItem(key)),
        [LOG, GOALS],
      );
    const before = await read();
    await submit(page);
    await expect(
      page.getByText(
        /Ton programme Musculation est en cours : un seul programme/,
      ),
    ).toBeVisible();
    await expect(dialog(page)).toHaveCount(0);
    expect(await read()).toEqual(before);

    // Physique terminé : la validation passe, sans fenêtre de conflit.
    await page.evaluate(() =>
      window.LuxaTrainingLog.close("physique", { reason: "completed" }),
    );
    await submit(page);
    await expect(page.locator(".sbd-week-card").first()).toBeAttached();
    await expect(dialog(page)).toHaveCount(0);
    const after = await stored(page);
    expect(Object.keys(after.programs)).toEqual([name]);
    expect(after.past).toMatchObject([
      { program: "physique", reason: "completed", closedBy: "member" },
    ]);
  });
}

// ---- Séances validées, séances manquées, fatigue ---------------------------------
test("séances validées : jamais modifiées par un changement de jours", async ({
  page,
}) => {
  await seed(page, {
    physique: { sessions: 3, ago: 7 },
    running: { sessions: 3, ago: 7 },
  });
  await record(page, "running", {
    day: 0,
    date: `${inDays(-7)}T09:00:00.000Z`,
  });
  await record(page, "physique", {
    day: 1,
    date: `${inDays(-5)}T18:00:00.000Z`,
    feel: "dur",
  });
  const before = (await stored(page)).sessions;
  await page.goto("/index.html");
  await agenda(page)
    .getByRole("button", { name: "Appliquer cette répartition" })
    .click();
  await page.reload();
  expect((await stored(page)).sessions).toEqual(before);
});

// Physique : séance d'hier manquée, rien aujourd'hui ni demain. Course : une
// séance dans `offset` jours.
for (const [offset, when, allowed] of [
  [null, "sans autre programme", true],
  [2, "autre séance dans deux jours", true],
  [0, "autre séance aujourd'hui", false],
  [1, "grosse séance d'un autre programme demain", false],
]) {
  test(`séance manquée, ${when} : rattrapage ${allowed ? "possible" : "déconseillé"}`, async ({
    page,
  }) => {
    await seed(page, {
      ...(offset === null
        ? {}
        : { running: { sessions: 2, rest: restExcept(offset, offset + 3) } }),
      physique: { sessions: 2, ago: 1, rest: restExcept(6, 3) },
    });
    const missed = page.getByRole("region", { name: "Séance non validée" });
    await expect(missed).toContainText(
      allowed ? "tu peux la faire aujourd'hui" : "laisse-la",
    );
  });
}

test("fatigue répartie sur deux programmes : allègement conseillé", async ({
  page,
}) => {
  await seed(page, {
    physique: { sessions: 3 },
    running: { sessions: 3 },
  });
  await record(page, "running", { day: 0, feel: "trop-dur" });
  await open(page, "physique");
  const review = page.getByRole("region", { name: /^Bilan de la semaine/ });
  await record(page, "physique", { day: 0, pain: true });
  await expect(review).not.toContainText("Tu accumules de la fatigue");
  await record(page, "physique", { day: 1, feel: "trop-dur" });
  await expect(review).toContainText("tous programmes confondus");
  await expect(review).toContainText(/Musculation et Course/);
  await review.getByRole("button", { name: "Garder le programme" }).click();
  await expect(review).toContainText("Tu as choisi de garder");
});

// ---- Données -------------------------------------------------------------------
test("calendrier abîmé ou ancien : ignoré sans perte", async ({ page }) => {
  await seed(page, { physique: { sessions: 4 }, running: { sessions: 3 } });
  await page.evaluate((key) => {
    const log = JSON.parse(localStorage.getItem(key));
    log.programs.physique.agenda.loads = ["<b>", 3, "jjjjjj"];
    delete log.programs.running.agenda.loads;
    localStorage.setItem(key, JSON.stringify(log));
  }, LOG);
  await page.goto("/index.html");
  await expect(agenda(page)).toContainText("7 séances");
  const active = await page.evaluate(() => [
    window.LuxaTrainingLog.activeProgram("physique").agenda,
    window.LuxaTrainingLog.activeProgram("running").agenda,
  ]);
  expect(active[0].loads).toBeUndefined();
  expect(active[0].counts).toHaveLength(4);
  expect(active[1].counts.length).toBeGreaterThan(8);
});

test("gros journal : il n'est pas relu pour chaque répartition essayée", async ({
  page,
}) => {
  await seed(page, {
    physique: { sessions: 4 },
    running: { sessions: 4 },
    hyrox: { sessions: 4 },
  });
  const reads = await page.evaluate((key) => {
    const original = Storage.prototype.getItem;
    let count = 0;
    Storage.prototype.getItem = function getItem(name) {
      if (name === key) count += 1;
      return original.call(this, name);
    };
    window.LuxaProgramLoad.box();
    Storage.prototype.getItem = original;
    return count;
  }, LOG);
  expect(reads).toBeLessThan(25);
});

test("synchronisation : l'ouverture d'une page ne marque aucune modification", async ({
  page,
}) => {
  await seed(page, { physique: { sessions: 3 }, running: { sessions: 3 } });
  await page.goto("/index.html");
  await expect(agenda(page)).toContainText("6 séances");
  const meta = () =>
    page.evaluate(
      () => JSON.parse(localStorage.getItem("luxa-fit-sync-meta-v1"))?.dirty,
    );
  await expect.poll(async () => Boolean((await meta())?.log)).toBe(false);
  // Un changement de jours, lui, part vers le compte.
  await agenda(page)
    .getByRole("button", { name: "Appliquer cette répartition" })
    .click();
  const rests = (programs) =>
    Object.values(programs).map(({ settings }) => settings.rest);
  const local = rests((await stored(page)).programs);
  expect(local.join("")).not.toBe("");
  await expect
    .poll(() =>
      page.evaluate(() => {
        const row = window.__fakeSupabaseTables.training_log?.[0];
        return Object.values(row?.data?.programs ?? {})
          .map(({ settings }) => settings.rest)
          .join("|");
      }),
    )
    .toBe(local.join("|"));
});

test("semaine commune lisible à 320 px et jours nommés", async ({ page }) => {
  await seed(page, {
    physique: { sessions: 5 },
    running: { sessions: 5 },
  });
  await page.setViewportSize({ width: 320, height: 700 });
  await page.goto("/index.html");
  const days = agenda(page).getByRole("listitem");
  await expect(days.first()).toContainText("Aujourd'hui");
  const tomorrow = DAYS[(new Date().getDay() || 7) % 7];
  await expect(days.nth(1)).toContainText(new RegExp(tomorrow, "i"));
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(320);
});
