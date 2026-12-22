import { test, expect, openRunningSession } from "./fixtures.js";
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
