import {
  test,
  expect,
  seedStorage,
  inDays,
  validateMusculation,
  SAMPLE_PROFILE,
} from "./fixtures.js";

// Musculation V2 (moteur `physique-2`, lot P-2b) : questionnaire, réglages
// enregistrés et affichage. Le générateur lui-même est couvert par
// tests/unit/musculation-v2.unit.mjs.
test.use({ supabaseMode: "member" });

const PROFILE = "luxa-fit-profile-v1";
const RECORDS = "luxa-fit-performance-v1";
const LOG = "luxa-fit-training-log-v1";
// 75 kg : rang Force Or ou plus, avec les trois mouvements.
const LIFTS = { bench: 115, squat: 155, deadlift: 185 };
const GROUPS = [
  "chest",
  "back",
  "shoulders",
  "quads",
  "hamstrings",
  "glutes",
  "biceps",
  "triceps",
  "abs",
  "calves",
];
// Évaluation complète : `level` partout, sauf les groupes donnés.
const assessment = (level, others = {}) => ({
  id: "eval-1",
  on: inDays(-3),
  at: `${inDays(-3)}T10:00:00.000Z`,
  muscles: {
    ...Object.fromEntries(GROUPS.map((group) => [group, level])),
    ...others,
  },
  overall: 5,
});
const open = async (page, { profile = {}, records, assessments } = {}) => {
  await seedStorage(page, {
    [PROFILE]: { ...SAMPLE_PROFILE, ...profile },
    ...(records ? { [RECORDS]: records } : {}),
    ...(assessments
      ? { [LOG]: { sessions: [], starts: {}, programs: {}, assessments } }
      : {}),
  });
  await page.goto("/physique.html");
};
const form = (page) => page.locator("[data-program-questionnaire]");
const program = (page) => page.locator("[data-physique-program]");
const active = (page) =>
  page.evaluate(() => window.LuxaTrainingLog.activeProgram("physique"));
const validateButton = (page) =>
  page.getByRole("button", { name: /Valider mon programme Musculation/ });
const pick = (page, name) =>
  form(page)
    .getByRole("radio", { name: new RegExp(`^${name}`) })
    .check();
const cells = (page, week) =>
  page
    .locator(".sbd-week-card")
    .nth(week)
    .locator('td[data-label="Séries × reps"]')
    .allTextContents();
const totalSets = async (page, week = 0) =>
  (await cells(page, week)).reduce(
    (sum, text) => sum + (Number.parseInt(text, 10) || 0),
    0,
  );

test("l'approche est obligatoire : message, focus, rien n'est validé", async ({
  page,
}) => {
  await open(page);
  await validateButton(page).click();
  await expect(form(page).getByRole("alert")).toHaveText(
    "Choisis ton approche pour continuer.",
  );
  await expect(
    form(page).getByRole("radio", { name: /^Powerbuilding/ }),
  ).toBeFocused();
  expect(await active(page)).toBeNull();
  await pick(page, "Hypertrophie");
  await expect(form(page).getByRole("alert")).toBeHidden();
});

test("les réglages du moteur sont enregistrés et relus après rechargement", async ({
  page,
}) => {
  await open(page, {
    records: LIFTS,
    assessments: [assessment(4, { calves: 2, biceps: 3 })],
  });
  await pick(page, "Powerbuilding");
  await form(page).getByLabel("Première priorité").selectOption("calves");
  await form(page).getByLabel("Deuxième priorité").selectOption("chest");
  await form(page).getByRole("checkbox", { name: "Squat" }).check();
  await form(page).getByRole("checkbox", { name: "Développé couché" }).check();
  await validateButton(page).click();

  const { config, settings } = await active(page);
  expect(config).toEqual({
    engine: "physique-2",
    approach: "powerbuilding",
    priorities: ["calves", "chest"],
    technique: ["deadlift"],
    generalRank: "or",
    generalSource: "evaluation",
    forceSource: "record",
    days: ["0", "1", "3", "4"],
  });
  expect(settings.rank).toBeTruthy();
  const before = await program(page).innerText();
  await page.reload();
  await expect(form(page)).toBeHidden();
  expect(await program(page).innerText()).toBe(before);
});

test("les suggestions viennent de l'évaluation et ne sont jamais présélectionnées", async ({
  page,
}) => {
  await open(page, {
    profile: { priority: "dos" },
    assessments: [assessment(4, { calves: 2, glutes: 2 })],
  });
  const first = form(page).getByLabel("Première priorité");
  await expect(first).toHaveValue("");
  await expect(form(page).getByLabel("Deuxième priorité")).toHaveValue("");
  const hint = form(page).getByRole("button", { name: /Mollets/ });
  await expect(hint).toContainText("d'après ton évaluation du");
  await expect(form(page).getByRole("button", { name: /^Dos/ })).toHaveCount(0);
  await hint.click();
  await expect(first).toHaveValue("calves");
  await expect(first).toBeFocused();
  await form(page)
    .getByRole("button", { name: /Fessiers/ })
    .click();
  await expect(form(page).getByLabel("Deuxième priorité")).toHaveValue(
    "glutes",
  );
  // Le même muscle ne se choisit pas deux fois.
  await expect(
    form(page)
      .getByLabel("Deuxième priorité")
      .locator('option[value="calves"]'),
  ).toBeDisabled();
});

test("sans évaluation : rang provisoire affiché, priorité du profil suggérée", async ({
  page,
}) => {
  await open(page, { profile: { priority: "epaules" } });
  await expect(form(page)).toContainText("Rang général Bronze (provisoire)");
  await expect(
    form(page).getByRole("button", { name: /Épaules.*d'après ton profil/ }),
  ).toBeVisible();
  await expect(page.locator("[data-program-checklist]")).toContainText(
    "Ton évaluation physique",
  );
  await validateMusculation(page);
  expect((await active(page)).config).toMatchObject({
    generalRank: "bronze",
    generalSource: "provisoire",
    forceSource: "provisoire",
    priorities: [],
  });
  await page.getByText("Comprendre mon programme").click();
  await expect(program(page)).toContainText("Rang général provisoire : Bronze");
});

test("nombre de séances conseillé, le membre garde le choix final", async ({
  page,
}) => {
  await open(page, { assessments: [assessment(5)] });
  const advice = form(page).locator(".rhythm-advice");
  await expect(advice).toBeHidden();
  await pick(page, "Force");
  await expect(advice).toHaveText(/^Conseillé : 3 séances/);
  await pick(page, "Hypertrophie");
  await expect(advice).toHaveText(/^Conseillé : [2-6] séances/);
  await form(page).getByLabel("Séances par semaine").selectOption("2");
  await validateButton(page).click();
  expect((await active(page)).settings.sessions).toBe(2);
  await expect(
    page.locator(".sbd-week-card").first().locator(".custom-session"),
  ).toHaveCount(2);
});

test("Force : charges en % du record, 5 séances au plus", async ({ page }) => {
  await open(page, { records: LIFTS, assessments: [assessment(3)] });
  await pick(page, "Force");
  for (const name of ["Squat", "Développé couché", "Soulevé de terre"])
    await form(page).getByRole("checkbox", { name }).check();
  await form(page).getByLabel("Séances par semaine").selectOption("6");
  await validateButton(page).click();
  await expect(form(page).getByRole("alert")).toContainText(
    "5 séances par semaine au plus",
  );
  expect(await active(page)).toBeNull();
  await form(page).getByLabel("Séances par semaine").selectOption("3");
  await validateButton(page).click();
  await expect(program(page)).toContainText("% de ton record");
  await expect(program(page)).toContainText("RPE");
  await expect(
    program(page).getByRole("cell", { name: /Squat/ }).first(),
  ).toBeVisible();
});

test("sans record : aucune charge inventée", async ({ page }) => {
  await open(page);
  await validateMusculation(page, "Powerbuilding");
  await expect(program(page)).toContainText("Charge libre");
  await expect(program(page)).not.toContainText("% de ton record");
  expect(await program(page).innerText()).not.toMatch(/\d kg(?! sur)/);
});

test("sans barre : approche permise, remplacement expliqué", async ({
  page,
}) => {
  await open(page, { profile: { equipment: "halteres" }, records: LIFTS });
  await pick(page, "Powerbuilding");
  await expect(form(page)).toContainText("se font avec une barre");
  await expect(
    form(page).getByText("Les mouvements que je maîtrise"),
  ).toBeHidden();
  await validateButton(page).click();
  await page.getByText("Comprendre mon programme").click();
  await expect(program(page)).toContainText("Exercices remplacés pour toi");
});

test("profil prudent : pas de séries courtes et lourdes, même en Force", async ({
  page,
}) => {
  await open(page, { profile: { age: 64 }, records: LIFTS });
  await validateMusculation(page, "Force");
  for (const week of [0, 1, 2])
    for (const text of await cells(page, week)) {
      const reps = /^\d+ × (\d+)(?: à \d+)?$/.exec(text);
      if (reps) expect(Number(reps[1]), text).toBeGreaterThanOrEqual(5);
    }
  await expect(program(page)).not.toContainText("% de ton record");
  await expect(program(page)).toContainText("8 à 12");
});

test("le volume suit le rang général et le rythme", async ({ page }) => {
  await open(page, { assessments: [assessment(5)] });
  await pick(page, "Hypertrophie");
  await form(page)
    .getByRole("radio", { name: /^En douceur/ })
    .check();
  await form(page).getByLabel("Séances par semaine").selectOption("4");
  await validateButton(page).click();
  const sets = [await totalSets(page)];
  await page.evaluate(() =>
    window.LuxaTrainingLog.updateSettings("physique", {
      rhythm: "performance",
    }),
  );
  sets.push(await totalSets(page));
  expect(sets[1]).toBeGreaterThan(sets[0]);
  // La semaine 4 est allégée.
  expect(await totalSets(page, 3)).toBeLessThan(sets[1]);
});

test("changer ses jours de repos déplace les dates, pas le contenu", async ({
  page,
}) => {
  await open(page);
  await validateMusculation(page);
  const content = () => page.locator(".sbd-week-card table").allTextContents();
  const before = await content();
  await page.evaluate(() =>
    window.LuxaTrainingLog.updateSettings("physique", { rest: "37" }),
  );
  expect(await content()).toEqual(before);
});

test("séance validée : le bas de la fourchette suffit, la charge est rappelée", async ({
  page,
}) => {
  await open(page);
  await validateMusculation(page);
  const session = page.locator(".custom-session").first();
  await session.getByText("Valider ma séance").click();
  await session.getByRole("button", { name: "Tout est réussi" }).click();
  const loads = session.getByLabel(/Charge/);
  for (const input of await loads.all())
    if (await input.isVisible()) await input.fill("40");
  await session.getByRole("button", { name: "Enregistrer la séance" }).click();
  await expect(page.locator(".session-tracker-state").first()).toContainText(
    "Validée le",
  );
  await expect(program(page)).toContainText("Dernière charge : 40 kg.");
  const [saved] = await page.evaluate(() =>
    window.LuxaTrainingLog.list("physique"),
  );
  for (const { kind, target } of saved.items)
    if (kind === "strength") expect(target.reps).toBeGreaterThanOrEqual(5);
  await page.reload();
  await expect(program(page)).toContainText("Dernière charge : 40 kg.");
});

test("un programme validé avant la V2 garde l'ancien moteur", async ({
  page,
}) => {
  await seedStorage(page, {
    [PROFILE]: SAMPLE_PROFILE,
    [LOG]: {
      sessions: [],
      starts: { physique: inDays(0) },
      programs: { physique: { since: inDays(0), settings: {} } },
    },
  });
  await page.goto("/physique.html");
  await page.getByText("Comprendre mon programme").click();
  await expect(
    program(page).getByRole("heading", { name: /Prendre du muscle/ }),
  ).toBeVisible();
  await expect(program(page)).toContainText("Haut du corps A");
});

test("à 320 px, rien ne déborde", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await open(page, {
    records: LIFTS,
    assessments: [assessment(4, { calves: 2 })],
  });
  await pick(page, "Powerbuilding");
  const overflow = () =>
    page.evaluate(
      () =>
        document.documentElement.scrollWidth -
        document.documentElement.clientWidth,
    );
  expect(await overflow()).toBeLessThanOrEqual(0);
  await validateButton(page).click();
  await expect(program(page)).toBeVisible();
  expect(await overflow()).toBeLessThanOrEqual(0);
});
