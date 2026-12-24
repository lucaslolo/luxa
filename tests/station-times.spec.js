import {
  test,
  expect,
  seedStorage,
  inDays,
  selectDuration,
  durationOf,
  SAMPLE_PROFILE,
} from "./fixtures.js";

// Temps de station notés à la validation, et jours numérotés d'une semaine à
// l'autre (jour 8 au début de la semaine 2).
test.use({ supabaseMode: "member" });

const LOG = "luxa-fit-training-log-v1";
const PAGES = {
  physique: ["physique.html", { duration: 60, days: 4 }],
  sbd: ["force.html", { level: "expert" }],
  running: ["course.html", {}],
  hyrox: ["hyrox.html", { target: "chad" }],
  hybrid: ["hyrox.html?formule=2", {}],
};

async function openProgram(page, program) {
  const since = inDays(0);
  const dates = { start: since, date: inDays(84) };
  const [url, settings] = PAGES[program];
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
    "luxa-fit-goals-v1": {
      running:
        program === "running"
          ? {
              distance: 10,
              time: 2700,
              weeklyKm: 30,
              longestKm: 10,
              frequency: 3,
              ...dates,
            }
          : null,
      hybrid:
        program === "hybrid"
          ? { hyroxTime: 4400, distance: 10, runTime: 2760, ...dates }
          : null,
    },
    [LOG]: {
      sessions: [],
      starts: { [program]: since },
      programs: { [program]: { since, settings } },
    },
  });
  await page.goto(`/${url}`);
  await expect(page.locator(".sbd-week-card").first()).toBeAttached();
}

const week = (page, index) => page.locator(".sbd-week-card").nth(index);
const seconds = (text) => {
  const [, minutes, rest] = /en (\d+):(\d{2})/.exec(text);
  return Number(minutes) * 60 + Number(rest);
};

for (const program of Object.keys(PAGES)) {
  test(`${program} : la semaine 2 commence au jour 8`, async ({ page }) => {
    await openProgram(page, program);
    const titles = (index) =>
      week(page, index).locator(".custom-session h5").allTextContents();
    expect((await titles(0))[0]).toMatch(/^Jour 1\b/);
    const second = await titles(1);
    expect(second[0]).toMatch(/^Jour 8\b/);
    expect(second[1]).toMatch(/^Jour 9\b/);
    expect((await titles(2))[0]).toMatch(/^Jour 15\b/);
  });
}

// Première ligne du tableau pour une station, dans les semaines 1 et suivantes.
const wallBalls = (page) =>
  page
    .locator(".custom-session tr")
    .filter({ hasText: "Wall Balls" })
    .evaluateAll((rows) => rows.map((row) => row.textContent));

test("Hybride : un temps de station bien plus rapide change les séances suivantes", async ({
  page,
}) => {
  await openProgram(page, "hybrid");
  const before = (await wallBalls(page)).map(seconds);

  const slot = week(page, 0)
    .locator(".hybrid-moment")
    .filter({ hasText: "Wall Balls" })
    .filter({ hasText: "Moteur" })
    .first();
  await slot.getByText("Valider ma séance").click();
  await slot.getByRole("button", { name: "Tout est réussi" }).click();
  // Objectif atteint : le temps réel se note quand même.
  const item = slot
    .locator(".session-tracker-item")
    .filter({ hasText: "Wall Balls" });
  await selectDuration(item, "Série 1", "0:30");
  await slot.getByRole("button", { name: "Enregistrer la séance" }).click();
  await expect(slot.getByText("Modifier ma séance")).toBeVisible();

  const texts = await wallBalls(page);

  const after = texts.map(seconds);
  expect(after).toHaveLength(before.length);
  // Toutes les séances visent bien moins long, et la raison est écrite.
  after
    .slice(1)
    .forEach((value, index) =>
      expect(value).toBeLessThan(before[index + 1] * 0.9),
    );
  expect(texts.at(-1)).toContain("tu es plus rapide que prévu");
});

test("HYROX : temps des stations d'un tour, facultatifs, relus et corrigés", async ({
  page,
}) => {
  await openProgram(page, "hyrox");
  const block = week(page, 0)
    .locator(".custom-session")
    .filter({ hasText: "Course + lacunes" });
  await block.getByText("Valider ma séance").click();
  await block.getByRole("button", { name: "Tout est réussi" }).click();
  const stations = block.getByRole("group", {
    name: "Temps de tes stations (facultatif)",
  });
  const first = stations.locator("label.session-tracker-field").first();
  const name = (
    await first.getByRole("combobox").first().getAttribute("aria-label")
  ).replace(", minutes", "");
  await selectDuration(stations, name, "1:00");
  await block.getByRole("button", { name: "Enregistrer la séance" }).click();
  // Le temps noté ne change pas le compte des objectifs.
  await expect(block.locator(".session-tracker-state")).toContainText(
    "1/1 objectif atteint",
  );
  const items = await page.evaluate(
    (key) => JSON.parse(localStorage.getItem(key)).sessions[0].items,
    LOG,
  );
  expect(items).toHaveLength(2);
  expect(items[1]).toMatchObject({ kind: "time", actual: { seconds: 60 } });

  // Correction : le temps est relu, et peut être retiré.
  await block.getByText("Modifier ma séance").click();
  expect(await durationOf(stations, name)).toBe("1:00");
  await selectDuration(stations, name, "0:00");
  await block.getByRole("button", { name: "Enregistrer la séance" }).click();
  await expect
    .poll(() =>
      page.evaluate(
        (key) => JSON.parse(localStorage.getItem(key)).sessions[0].items.length,
        LOG,
      ),
    )
    .toBe(1);
});

test("mode séance : les stations restent des détails du tour", async ({
  page,
}) => {
  await openProgram(page, "hyrox");
  const block = week(page, 0)
    .locator(".custom-session")
    .filter({ hasText: "Course + lacunes" });
  await block.getByRole("button", { name: "Lancer ma séance" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("Exercice 1 sur 1");
  const rounds = dialog.getByRole("button", { name: /^Valider : / });
  for (let left = await rounds.count(); left > 0; left -= 1)
    await rounds.first().click();
  await dialog.getByRole("button", { name: "Terminer la séance" }).click();
  await expect(
    dialog.getByRole("group", { name: "Temps de tes stations (facultatif)" }),
  ).toHaveCount(1);
});

test("un temps par série : la moyenne est calculée, jamais saisie", async ({
  page,
}) => {
  // Sans défilement animé : le clic qui suit une erreur tomberait à côté.
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openProgram(page, "hybrid");
  const slot = week(page, 0)
    .locator(".hybrid-moment")
    .filter({ hasText: "Moteur" })
    .first();
  const item = slot
    .locator(".session-tracker-item")
    .filter({ hasText: "Wall Balls" });
  const mean = item.locator(".session-tracker-mean");
  const save = () =>
    slot.getByRole("button", { name: "Enregistrer la séance" }).click();
  const saved = () =>
    page.evaluate(
      (key) =>
        JSON.parse(localStorage.getItem(key)).sessions[0].items.find(
          (entry) => entry.key === "station-wallBalls",
        ),
      LOG,
    );

  await slot.getByText("Valider ma séance").click();
  await slot.getByRole("button", { name: "Tout est réussi" }).click();
  // Autant de temps que de séries annoncées.
  const label = await item.locator(".session-tracker-name").textContent();
  const count = Number(/ · (\d+) × /.exec(label)[1]);
  expect(count).toBeGreaterThan(1);
  const sets = item.getByRole("group", { name: "Temps de chaque série" });
  await expect(sets.getByRole("combobox")).toHaveCount(2 * count);
  await expect(mean).toHaveText(
    "Temps moyen par série : calculé avec tes séries",
  );
  // Aucune case pour la moyenne : seulement les séries.
  await expect(item.getByRole("combobox")).toHaveCount(2 * count);

  // Pas atteint : au moins une série est demandée.
  await item.getByRole("radio", { name: "Pas atteint", exact: true }).check();
  await save();
  await expect(slot.getByRole("status")).toContainText("au moins une série");
  await item
    .getByRole("radio", { name: "Objectif atteint", exact: true })
    .check();

  await selectDuration(sets, "Série 1", "1:00");
  await expect(mean).toHaveText("Temps moyen par série : 1:00");
  await selectDuration(sets, "Série 2", "1:21");
  // Seules les séries remplies comptent : (60 + 81) / 2, arrondi.
  await expect(mean).toHaveText("Temps moyen par série : 1:11");
  await save();
  await expect(slot.getByText("Modifier ma séance")).toBeVisible();
  const times = [60, 81, ...Array(count - 2).fill(0)];
  expect(await saved()).toMatchObject({
    actual: { seconds: 71 },
    setSeconds: times,
  });

  // Relu après un rechargement.
  await page.reload();
  await slot.getByText("Modifier ma séance").click();
  expect(await durationOf(sets, "Série 2")).toBe("1:21");
  await expect(mean).toHaveText("Temps moyen par série : 1:11");

  // Ancienne séance, avec une moyenne seule : lisible, gardée, complétable.
  await page.evaluate((key) => {
    const log = JSON.parse(localStorage.getItem(key));
    const entry = log.sessions[0].items.find(
      ({ key: id }) => id === "station-wallBalls",
    );
    delete entry.setSeconds;
    entry.actual.seconds = 50;
    localStorage.setItem(key, JSON.stringify(log));
  }, LOG);
  await page.reload();
  await slot.getByText("Modifier ma séance").click();
  await expect(mean).toHaveText(
    "Temps moyen par série : 0:50 (noté sans le détail des séries)",
  );
  await save();
  await expect.poll(async () => (await saved()).actual.seconds).toBe(50);
  await slot.getByText("Modifier ma séance").click();
  await selectDuration(sets, "Série 1", "0:55");
  await save();
  await expect.poll(async () => (await saved()).actual.seconds).toBe(55);
});
