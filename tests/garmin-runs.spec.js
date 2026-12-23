import {
  test,
  expect,
  openRunningSession,
  seedStorage,
  SAMPLE_PROFILE,
} from "./fixtures.js";
import { fitFile, zipFile } from "./run-file-builder.js";

// Courses lues chez Garmin par la fonction Supabase « garmin », ici simulée
// avec des courses inventées : « Valider ma séance » et historique.
test.use({ supabaseMode: "member" });

// `code` : refus de la fonction. Sinon, une course faite hier.
const install = (page, { code, status = 502 } = {}) => {
  const start = new Date(Date.now() - 864e5);
  return page.addInitScript(
    ({ code, status, start, bytes }) => {
      window.__garminCalls = [];
      window.__fakeFunctions = {
        garmin(body) {
          window.__garminCalls.push(body);
          if (code) return { code, status };
          if (body.action === "list")
            return {
              data: {
                runs: [{ id: "42", start, meters: 3000, seconds: 1050 }],
              },
            };
          return { data: new Blob([new Uint8Array(bytes)]) };
        },
      };
    },
    {
      code,
      status,
      start: start.toISOString().slice(0, 19),
      bytes: [...zipFile("42_ACTIVITY.fit", fitFile({ start }))],
    },
  );
};
const historyBlock = (page) => page.locator("[data-history-runs-block]");

test("séance : la course de la montre se choisit d'un geste, sans fichier", async ({
  page,
}) => {
  await install(page);
  const tracker = await openRunningSession(page);
  await tracker.getByRole("button", { name: /· 3 km$/ }).click();
  await expect(tracker.locator(".session-tracker-report")).toContainText(
    "3 km · 17:30 · 5:50/km",
  );
  await expect(
    tracker.getByRole("radio", { name: "Objectif atteint" }),
  ).not.toBeChecked();
  await tracker.getByRole("radio", { name: "Objectif atteint" }).check();
  await tracker.getByRole("button", { name: "Enregistrer la séance" }).click();
  await expect(tracker.locator(".session-tracker-state")).toContainText(
    "3 km, 18 min, 5:50/km, 150 bpm",
  );
});

test("historique : une course hors programme arrive et s'analyse", async ({
  page,
}) => {
  await install(page);
  await page.goto("/historique.html");
  const block = historyBlock(page);
  await expect(block.getByRole("listitem")).toHaveCount(1);
  await block.getByRole("button", { name: /Voir l'analyse/ }).click();
  await expect(block).toContainText("5:50/km · 150 bpm en moyenne");
  await expect(block).toContainText("Pour recevoir des conseils, choisis");
  await block.getByText("Voir tour par tour").click();
  await expect(block.getByRole("row")).toHaveCount(4);
  // La liste n'est demandée qu'une fois par page.
  expect(await page.evaluate(() => window.__garminCalls)).toEqual([
    { action: "list" },
    { action: "file", id: "42" },
  ]);
});

test("historique : la course validée ce jour-là reçoit ses conseils", async ({
  page,
}) => {
  await install(page);
  const tracker = await openRunningSession(page);
  await tracker.getByRole("button", { name: /· 3 km$/ }).click();
  await expect(tracker.locator(".session-tracker-report")).toContainText(
    "Conseils pour la prochaine fois",
  );
  await tracker.getByRole("radio", { name: "Objectif atteint" }).check();
  await tracker.getByRole("button", { name: "Enregistrer la séance" }).click();
  await expect(tracker.locator(".session-tracker-state")).toContainText("3 km");
  await page.goto("/historique.html");
  const block = historyBlock(page);
  await block.getByRole("button", { name: /Voir l'analyse/ }).click();
  await expect(block).toContainText("Comparée à ta séance validée ce jour-là");
  await expect(block).toContainText("Conseils pour la prochaine fois");
});

// Dix courses en 40 jours, de plus en plus rapides au même cardio.
const installMany = (page, { failAfter = Infinity } = {}) => {
  const runs = Array.from({ length: 10 }, (_, index) => {
    const start = new Date(Date.now() - (1 + (9 - index) * 4) * 864e5);
    const splits = [{ km: 7, pace: 370 - index * 4, hr: 160 }];
    const watch = { max: 190, rest: 55, lactate: 172, vo2: 44 + index / 4 };
    return {
      id: String(100 + index),
      start: start.toISOString().slice(0, 19),
      meters: 7000,
      seconds: 7 * splits[0].pace,
      bytes: [...zipFile("1_ACTIVITY.fit", fitFile({ start, splits, watch }))],
    };
  }).reverse();
  return page.addInitScript(
    ({ runs, failAfter }) => {
      let files = 0;
      window.__fakeFunctions = {
        garmin(body) {
          if (body.action === "list")
            return {
              data: {
                runs: runs.map(({ id, start, meters, seconds }) => ({
                  id,
                  start,
                  meters,
                  seconds,
                })),
              },
            };
          files += 1;
          if (files > failAfter) return { code: "busy", status: 502 };
          const { bytes } = runs.find(({ id }) => id === body.id);
          return { data: new Blob([new Uint8Array(bytes)]) };
        },
      };
    },
    { runs, failAfter: failAfter === Infinity ? 1e6 : failAfter },
  );
};
const analyseAll = (page) =>
  historyBlock(page)
    .getByRole("button", { name: "Analyser toutes mes courses" })
    .click();

test("bilan : progression, seuils, volume, conseils, et seuils gardés à la demande", async ({
  page,
}) => {
  await installMany(page);
  await page.goto("/historique.html");
  await analyseAll(page);
  const report = historyBlock(page).locator(".run-report");
  await expect(report).toContainText("Tu progresses.");
  await expect(report).toContainText("À 160 bpm, tu cours");
  await expect(report.locator(".progress-chart")).toHaveCount(1);
  await expect(report).toContainText("143 à 162 bpm");
  await expect(report).toContainText("171 à 179 bpm");
  await expect(report).toContainText("172 bpm");
  await expect(report).toContainText("+2 sur la période");
  await expect(report).toContainText("Cours plus souvent en zone 2");
  await expect(report).toContainText("test en laboratoire");

  const vitals = () =>
    page.evaluate(() =>
      window.LuxaTrainingLog.vitals().map(({ kind, value, source }) => [
        kind,
        value,
        source,
      ]),
    );
  expect(await vitals()).toEqual([]);
  await report.getByRole("button", { name: /Garder ces seuils/ }).click();
  await expect(report).toContainText("Seuils ajoutés");
  expect(await vitals()).toEqual([
    ["sv1", 152, "estimation"],
    ["sv2", 175, "estimation"],
    ["lactate", 172, "montre"],
  ]);
});

test("bilan : Garmin limite les demandes, les courses déjà lues servent", async ({
  page,
}) => {
  await installMany(page, { failAfter: 3 });
  await page.goto("/historique.html");
  await analyseAll(page);
  const block = historyBlock(page);
  await expect(block).toContainText("3 courses lues sur 10");
  await expect(block).toContainText("Réessaie dans quelques minutes");
  await expect(block).toContainText("Pas encore assez de courses");
});

test("bilan : problème cardiaque signalé, ni seuil ni conseil", async ({
  page,
}) => {
  await installMany(page);
  await seedStorage(page, {
    "luxa-fit-profile-v1": { ...SAMPLE_PROFILE, limitations: ["cardio"] },
  });
  await page.goto("/historique.html");
  await analyseAll(page);
  const report = historyBlock(page).locator(".run-report");
  await expect(report).toContainText("Demande les tiens à ton médecin");
  await expect(report).not.toContainText("SV1");
  await expect(report).not.toContainText("conseille");
});

test("bilan : à 320 px, tout tient dans la page", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await installMany(page);
  await page.goto("/historique.html");
  await analyseAll(page);
  const report = historyBlock(page).locator(".run-report");
  await expect(report).toContainText("Tes seuils");
  const wide = await report.evaluate((box) => {
    const { right } = box.getBoundingClientRect();
    return [...box.querySelectorAll("*")]
      .filter((node) => node.getBoundingClientRect().right > right + 1)
      .map((node) => node.className || node.tagName);
  });
  expect(wide).toEqual([]);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(320);
});

test("Mes données : les valeurs de la montre sont proposées, le membre choisit", async ({
  page,
}) => {
  await installMany(page);
  await page.goto("/dashboard.html#physiologie");
  const box = page.locator("[data-vitals-watch]");
  await box
    .getByRole("button", { name: "Remplir avec ma montre Garmin" })
    .click();
  await expect(box.getByRole("checkbox")).toHaveCount(5);
  const choice = (name) => box.getByRole("checkbox", { name });
  await expect(choice(/maximale : 190 bpm/)).toBeChecked();
  await expect(choice(/lactique : 172 bpm/)).toBeChecked();
  // Ni une estimation, ni la FC au repos ne sont cochées d'avance.
  await expect(choice(/repos : 55 bpm/)).not.toBeChecked();
  await expect(choice(/SV1.*≈ 152 bpm/)).not.toBeChecked();
  const vitals = () =>
    page.evaluate(() =>
      window.LuxaTrainingLog.vitals().map(({ kind, value, source }) => [
        kind,
        value,
        source,
      ]),
    );
  expect(await vitals()).toEqual([]);
  await box
    .getByRole("button", { name: "Ajouter les valeurs cochées" })
    .click();
  await expect(page.locator("[data-vitals-status]")).toContainText("ajoutées");
  await expect(box).toBeHidden();
  expect(await vitals()).toEqual([
    ["fcmax", 190, "montre"],
    ["lactate", 172, "montre"],
  ]);
});

test("Mes données : Garmin n'est interrogé que dans la rubrique des seuils", async ({
  page,
}) => {
  await install(page);
  await page.goto("/dashboard.html#profil");
  await expect(page.locator("#profil")).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("data-account", "member");
  const calls = () => page.evaluate(() => window.__garminCalls.length);
  expect(await calls()).toBe(0);
  await page
    .getByRole("navigation", { name: "Rubriques" })
    .getByRole("link", { name: "Physiologie" })
    .click();
  await expect(page.locator("[data-vitals-watch]")).toBeVisible();
  expect(await calls()).toBe(1);
});

test("Mes données : rien de la montre avec un problème cardiaque signalé", async ({
  page,
}) => {
  await installMany(page);
  await seedStorage(page, {
    "luxa-fit-profile-v1": { ...SAMPLE_PROFILE, limitations: ["cardio"] },
  });
  await page.goto("/dashboard.html#physiologie");
  await expect(page.locator("[data-vitals-use]")).toContainText("ton médecin");
  await expect(page.locator("[data-vitals-watch]")).toBeHidden();
});

for (const [name, options] of [
  ["un autre membre", { code: "not-owner", status: 403 }],
  ["la fonction absente", null],
])
  test(`${name} : aucune trace de Garmin, l'import d'un fichier reste`, async ({
    page,
  }) => {
    if (options) await install(page, options);
    const tracker = await openRunningSession(page);
    await expect(tracker.getByLabel("Fichier de ta montre")).toBeVisible();
    await expect(tracker.locator(".session-tracker-runs")).toBeHidden();
    await page.goto("/historique.html");
    await expect(page.locator("[data-history-records]")).not.toBeEmpty();
    await expect(historyBlock(page)).toBeHidden();
  });

test("clé expirée : dit quoi faire", async ({ page }) => {
  await install(page, { code: "key-refused" });
  await page.goto("/historique.html");
  await expect(historyBlock(page)).toContainText("Crée-en une nouvelle");
  const tracker = await openRunningSession(page);
  await expect(tracker.locator(".session-tracker-runs")).toContainText(
    "Garmin refuse la clé",
  );
});
