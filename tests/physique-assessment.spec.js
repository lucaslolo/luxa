// Dashboard · Performances, section « Musculation » : une note de 1 à 10 par muscle, couleurs
// de la silhouette, moyenne et rang Musculation, badges, refus d'un envoi vide,
// notes incomplètes sans effet sur le rang, conservation et synchronisation.
import { test, expect, seedStorage, inDays } from "./fixtures.js";

const KEY = "luxa-fit-training-log-v1";
const MAJORS = ["chest", "back", "shoulders", "quads", "hamstrings", "glutes"];
test.use({ supabaseMode: "member" });

const section = (page) => page.locator("#musculation");
const status = (page) => page.locator("[data-assessment-status]");
const preview = (page) => page.locator("[data-assessment-preview]");
const summary = (page) => page.locator("[data-assessment-summary]");
const zone = (page, group) =>
  page.locator(`.body-zone[data-group="${group}"]`).first();
const badges = (page) => page.locator('[data-badge-system="physique"]');
async function rate(page, notes) {
  for (const [group, note] of Object.entries(notes)) {
    await section(page)
      .getByLabel(new RegExp(`^${group}`))
      .selectOption(note);
  }
}
const save = (page) =>
  section(page).getByRole("button", { name: "Enregistrer mes notes" }).click();
/** Passage de rang en plein écran, affiché après l'enregistrement. */
async function closeShow(page, rank, text) {
  const show = page.getByRole("dialog", { name: `Musculation : rang ${rank}` });
  await expect(show).toContainText(text);
  await show.getByRole("button", { name: "Continuer" }).click();
  await expect(show).toHaveCount(0);
}
const stored = (page) =>
  page.evaluate(
    (key) => JSON.parse(localStorage.getItem(key))?.assessments ?? [],
    KEY,
  );
const COMPLETE = {
  Pectoraux: "5",
  Dos: "7",
  Épaules: "3",
  Quadriceps: "5",
  "Ischio-jambiers": "1",
  Fessiers: "8",
  Biceps: "10",
};

test("« Mes niveaux d'entraînement » suit les notes", async ({ page }) => {
  await page.goto("/dashboard.html#saisie");
  const level = page.locator('[data-member-rank="physique"]');
  await expect(level).toContainText("Note tes six grands muscles");
  await rate(page, COMPLETE);
  await save(page);
  await page
    .getByRole("dialog", { name: /Musculation : rang/ })
    .getByRole("button", { name: "Continuer" })
    .click();
  await expect(level.getByRole("img")).toHaveAccessibleName(
    "Rang Musculation : Or",
  );
  // Moyenne 5,5 ; Elite commence à 6.
  await expect(level).toContainText("92 % vers Elite");
  await page.reload();
  await expect(level).toContainText("92 % vers Elite");
  await expect(level).toHaveCount(1);
});

test("sans note, aucun rang ni badge, et un envoi vide est refusé", async ({
  page,
}) => {
  await page.goto("/dashboard.html#musculation");
  await expect(summary(page)).toContainText("Pas encore de rang Musculation");
  await expect(preview(page)).toHaveText("Note au moins un muscle.");
  await save(page);
  await expect(status(page)).toHaveText(
    "Note au moins un muscle avant d'enregistrer.",
  );
  expect(await stored(page)).toEqual([]);
  await page.goto("/historique.html#badges");
  await expect(badges(page)).toContainText("0 sur 7");
});

test("colore le bonhomme, donne le rang et les badges, et garde les notes", async ({
  page,
}) => {
  await page.goto("/dashboard.html#musculation");
  await rate(page, COMPLETE);
  // 7 muscles, somme 39 : moyenne 5,57 → 5,5, rang Or.
  await expect(preview(page)).toHaveText(
    "Moyenne : 5,5 / 10 · Rang Musculation : Or (7 muscles notés sur 11).",
  );
  await expect(zone(page, "biceps")).toHaveCSS("fill", "rgb(243, 53, 55)");
  await expect(zone(page, "hamstrings")).toHaveCSS("fill", "rgb(89, 161, 246)");
  await expect(zone(page, "calves")).toHaveCSS("fill", "rgb(44, 47, 52)");
  await expect(
    page.locator(".body-note").filter({ hasText: "10" }),
  ).toHaveCount(2);
  await save(page);
  await expect(status(page)).toHaveText(
    "Notes enregistrées : 5,5 / 10, rang Or.",
  );
  await closeShow(page, "Or", "Premier badge · Musculation");
  await expect(summary(page).locator(".rank-logo")).toHaveText("Or");
  const [entry] = await stored(page);
  expect(entry.overall).toBe(5.5);
  expect(entry.muscles).toEqual({
    chest: 5,
    back: 7,
    shoulders: 3,
    quads: 5,
    hamstrings: 1,
    glutes: 8,
    biceps: 10,
  });

  // Badges mis à jour dans Progression.
  await page.goto("/historique.html#badges");
  await expect(badges(page)).toContainText("3 sur 7");
  await expect(badges(page).locator(".rank-logo-mark").first()).toHaveCSS(
    "background-image",
    /rangs-musculation\.webp/,
  );

  // Envoyées au compte avec le journal.
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          window.__fakeSupabaseTables.training_log?.[0]?.data?.assessments?.[0]
            ?.muscles.biceps,
      ),
    )
    .toBe(10);

  // Gardées au rechargement, formulaire prérempli pour la prochaine fois.
  await page.goto("/dashboard.html#musculation");
  await expect(summary(page).locator(".rank-logo")).toHaveText("Or");
  await expect(section(page).getByLabel(/^Biceps/)).toHaveValue("10");
  await expect(page.locator("[data-assessment-history] summary")).toHaveText(
    "Mes notes passées (1)",
  );
});

test("des notes incomplètes sont gardées sans changer le rang", async ({
  page,
}) => {
  await page.goto("/dashboard.html#musculation");
  await rate(page, COMPLETE);
  await save(page);
  await expect(status(page)).toContainText("rang Or");
  await closeShow(page, "Or", "Premier badge · Musculation");
  await rate(page, { Dos: "", Fessiers: "", Pectoraux: "10" });
  await expect(preview(page)).toContainText(
    "Pour obtenir ton rang, note aussi : Dos, Fessiers.",
  );
  await save(page);
  await expect(status(page)).toContainText("ton rang ne change pas");
  await expect(summary(page).locator(".rank-logo")).toHaveText("Or");
  await expect(summary(page)).toContainText("(il manque Dos, Fessiers)");
  expect(await stored(page)).toHaveLength(2);
});

test("l'animation suit chaque montée de rang, et elle seule", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/dashboard.html#musculation");
  const show = page.getByRole("dialog");
  // Notes incomplètes : pas de rang.
  await rate(page, { Pectoraux: "9" });
  await save(page);
  await expect(status(page)).toContainText("ton rang ne change pas");
  await expect(show).toHaveCount(0);
  await rate(page, COMPLETE);
  await save(page);
  await closeShow(page, "Or", "Premier badge · Musculation");
  // Au chargement, rien ; un meilleur rang relance l'animation.
  await page.reload();
  await expect(summary(page).locator(".rank-logo")).toHaveText("Or");
  await expect(show).toHaveCount(0);
  await rate(page, { "Ischio-jambiers": "8", Épaules: "8" });
  await save(page);
  await closeShow(page, "Elite", "Or → Elite");
  // Même rang, puis rang plus bas : rien.
  await save(page);
  await expect.poll(async () => (await stored(page)).length).toBe(4);
  await expect(show).toHaveCount(0);
  await rate(page, { "Ischio-jambiers": "1", Épaules: "1" });
  await save(page);
  await expect(status(page)).toContainText("rang Or");
  await expect(show).toHaveCount(0);
});

test("explique ce que vaut chaque note", async ({ page }) => {
  await page.goto("/dashboard.html#musculation");
  const legend = section(page).getByRole("list", {
    name: "Ce que vaut chaque note",
  });
  await expect(legend.getByRole("listitem")).toHaveCount(7);
  await expect(legend).toContainText("Très développé, un vrai point fort");
  await expect(legend.locator('[data-level="10"]')).toHaveCSS(
    "background-color",
    "rgb(243, 53, 55)",
  );
});

test("un clic sur un muscle mène à sa liste", async ({ page }) => {
  await page.goto("/dashboard.html#musculation");
  await zone(page, "glutes").click();
  await expect(section(page).getByLabel(/^Fessiers/)).toBeFocused();
});

test("un badge est daté du jour depuis lequel les notes le tiennent", async ({
  page,
}) => {
  const entry = (days, note) => ({
    id: `a${days}`,
    on: inDays(days),
    overall: note,
    muscles: Object.fromEntries(MAJORS.map((group) => [group, note])),
    at: new Date(`${inDays(days)}T12:00:00`).toISOString(),
  });
  // Or, puis Argent, puis Ultime : Or n'est tenu que depuis la dernière fois.
  await seedStorage(page, {
    [KEY]: {
      format: 3,
      sessions: [],
      starts: {},
      programs: {},
      assessments: [entry(-60, 5), entry(-30, 3), entry(-2, 10)],
    },
  });
  await page.goto("/historique.html#badges");
  await expect(badges(page)).toContainText("7 sur 7");
  const day = (days) =>
    new Date(`${inDays(days)}T12:00:00`).toLocaleDateString("fr-FR", {
      day: "numeric",
      month: "long",
      year: "numeric",
    });
  const badge = (name) =>
    badges(page).getByRole("listitem").filter({ hasText: name });
  await expect(badge("Ultime")).toContainText(`Obtenu le ${day(-2)}`);
  await expect(badge("Or")).toContainText(`Obtenu le ${day(-2)}`);
  await expect(badge("Argent")).toContainText(`Obtenu le ${day(-60)}`);
  await expect(badge("Ultime").locator(".rank-logo-mark")).toHaveCSS(
    "background-image",
    /rang-ultime-musculation\.webp/,
  );
});
