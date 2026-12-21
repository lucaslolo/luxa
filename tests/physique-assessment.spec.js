// Dashboard · « Mon évaluation physique » (lot P-E) : niveaux par groupe,
// note et rang général calculés par le moteur, refus d'une évaluation vide,
// évaluation incomplète sans effet sur le rang, conservation et synchronisation.
import { test, expect } from "./fixtures.js";

const KEY = "luxa-fit-training-log-v1";
test.use({ supabaseMode: "member" });

const section = (page) => page.locator("#evaluation");
const status = (page) => page.locator("[data-assessment-status]");
async function rate(page, levels) {
  for (const [group, level] of Object.entries(levels)) {
    await section(page)
      .getByLabel(new RegExp(`^${group}`))
      .selectOption(level);
  }
}
const save = (page) =>
  section(page)
    .getByRole("button", { name: "Enregistrer mon évaluation" })
    .click();
const stored = (page) =>
  page.evaluate(
    (key) => JSON.parse(localStorage.getItem(key))?.assessments ?? [],
    KEY,
  );
const COMPLETE = {
  Pectoraux: "3",
  Dos: "4",
  Épaules: "2",
  Quadriceps: "3",
  "Ischio-jambiers": "1",
  Fessiers: "5",
  Biceps: "6",
};

test.beforeEach(async ({ page }) => {
  await page.goto("/dashboard.html#evaluation");
});

test("sans évaluation, le rang général est Bronze provisoire", async ({
  page,
}) => {
  await expect(page.locator("[data-assessment-summary]")).toContainText(
    "Rang général provisoire",
  );
  await expect(page.locator("[data-assessment-summary]")).toContainText(
    "Aucune évaluation pour l'instant.",
  );
  await expect(page.locator("[data-assessment-history]")).toBeHidden();
});

test("refuse une évaluation sans aucun groupe", async ({ page }) => {
  await expect(page.locator("[data-assessment-preview]")).toHaveText(
    "Évalue au moins un groupe musculaire.",
  );
  await save(page);
  await expect(status(page)).toHaveText(
    "Évalue au moins un groupe musculaire avant d'enregistrer.",
  );
  expect(await stored(page)).toEqual([]);
});

test("calcule la note et le rang, colore la silhouette et enregistre l'évaluation", async ({
  page,
}) => {
  await rate(page, COMPLETE);
  // 7 groupes, somme 24 : moyenne 3,43 → rang Or ; note (3,43 − 1) × 2 = 4,86 → 5.
  await expect(page.locator("[data-assessment-preview]")).toHaveText(
    "Note générale : 5 / 10 · Rang général : Or (note calculée sur 7 groupes sur 11).",
  );
  await expect(
    page.locator('.body-zone[data-group="biceps"]').first(),
  ).toHaveAttribute("data-level", "6");
  await expect(
    page.locator('.body-zone[data-group="calves"]').first(),
  ).not.toHaveAttribute("data-level", /./);
  await save(page);
  await expect(status(page)).toHaveText(
    "Évaluation enregistrée : 5 / 10, rang Or.",
  );
  await expect(page.locator("[data-assessment-summary]")).toContainText(
    "Note générale : 5 / 10",
  );
  await expect(
    page.locator("[data-assessment-summary] .assessment-rank"),
  ).toHaveText("Or");
  const [entry] = await stored(page);
  expect(entry.overall).toBe(5);
  expect(entry.muscles).toEqual({
    chest: 3,
    back: 4,
    shoulders: 2,
    quads: 3,
    hamstrings: 1,
    glutes: 5,
    biceps: 6,
  });

  // Gardée au rechargement, formulaire prérempli pour la prochaine fois.
  await page.reload();
  await expect(
    page.locator("[data-assessment-summary] .assessment-rank"),
  ).toHaveText("Or");
  await expect(section(page).getByLabel(/^Biceps/)).toHaveValue("6");
  await expect(page.locator("[data-assessment-history] summary")).toHaveText(
    "Mes évaluations (1)",
  );

  // Envoyée au compte avec le journal.
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          window.__fakeSupabaseTables.training_log?.[0]?.data?.assessments
            ?.length ?? 0,
      ),
    )
    .toBe(1);
});

test("une évaluation incomplète est gardée sans changer le rang général", async ({
  page,
}) => {
  await rate(page, COMPLETE);
  await save(page);
  await expect(status(page)).toContainText("rang Or");
  await rate(page, { Dos: "", Fessiers: "", Pectoraux: "6" });
  await expect(page.locator("[data-assessment-preview]")).toContainText(
    "Il manque Dos, Fessiers pour obtenir un rang général.",
  );
  await save(page);
  await expect(status(page)).toHaveText(
    "Évaluation incomplète enregistrée : elle ne change pas ton rang général.",
  );
  await expect(
    page.locator("[data-assessment-summary] .assessment-rank"),
  ).toHaveText("Or");
  await expect(page.locator("[data-assessment-summary]")).toContainText(
    "est incomplète (il manque Dos, Fessiers)",
  );
  await expect(page.locator("[data-assessment-history] summary")).toHaveText(
    "Mes évaluations (2)",
  );
  expect(await stored(page)).toHaveLength(2);
});

test("une zone de la silhouette mène à la liste de son groupe", async ({
  page,
}) => {
  await page.locator('.body-zone[data-group="glutes"]').first().click();
  await expect(section(page).getByLabel(/^Fessiers/)).toBeFocused();
});
