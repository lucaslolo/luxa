// Outils communs aux tests de « Classements » : ranking-page.spec.js (Course
// et Force) et ranking-hyrox.spec.js.
import AxeBuilder from "@axe-core/playwright";
import { expect, inDays, SAMPLE_PROFILE, useRankings } from "./fixtures.js";

// ---- Données ----------------------------------------------------------------
export const DAY = inDays(-10);
export const fact = (values) => ({
  category: "homme",
  performed_on: DAY,
  age: 28,
  body_weight_kg: null,
  load_kg: null,
  seconds: null,
  context: null,
  division: null,
  proof: null,
  ...values,
});
export const choice = (kind, value, values = {}) => ({
  kind,
  discipline: null,
  performance_id: null,
  value,
  ...values,
});

// ---- Page -------------------------------------------------------------------
export const view = (page) => page.locator("[data-ranking-view]");
export const card = (page, discipline) =>
  page.locator(`[data-ranking-card="${discipline}"]`);
export const block = (page, event) =>
  page.locator(`[data-ranking-event="${event}"]`);
export const dialog = (page) => page.getByRole("dialog");
export const load = (page) =>
  page.evaluate(() => window.LuxaRankingStore.load());
export const add = (page, gesture) =>
  page.evaluate((rows) => window.LuxaRankingStore.add(rows), gesture);

// Panne simulée : la synchronisation l'écrit dans la console, c'est attendu.
export const allowSyncErrors = (page) =>
  page.addInitScript(() => {
    const original = console.error;
    console.error = (...args) => {
      if (!String(args[0]).startsWith("Synchronisation LUXA FIT"))
        original(...args);
    };
  });

export async function open(page, hash = "", options) {
  await useRankings(page, options);
  await page.goto(`/classements.html${hash}`);
  await expect(page.locator('html[data-account="member"]')).toBeAttached();
  await expect(view(page)).not.toContainText("Chargement");
}
// Homme ou femme corrigé par le propriétaire, dans la base : le profil suit à la
// synchronisation, et la page propose alors de changer de catégorie. Sans profil
// dans le compte, il est créé.
export const correctSex = (page, sex) =>
  page.evaluate(
    async ([profile, value]) => {
      await window.LuxaAccount.syncNow();
      const row = window.__fakeSupabaseTables.profiles?.[0];
      if (row?.goal) {
        row.sex = value;
        row.updated_at = window.__fakeSupabaseStamp();
      } else
        localStorage.setItem(
          "luxa-fit-profile-v1",
          JSON.stringify({ ...profile, sex: value }),
        );
      await window.LuxaAccount.syncNow();
    },
    [SAMPLE_PROFILE, sex],
  );
// Catégorie, distances et versions suivies, puis les performances.
export async function seed(
  page,
  performances = [],
  { distances = [], choices = [] } = {},
) {
  await page.evaluate(
    ([rows, extra, events]) => {
      const { offeredVersion, RANKED } = window.LuxaRankingView;
      const base = { discipline: null, performance_id: null };
      window.LuxaRankingStore.add({
        choices: [
          { ...base, kind: "category", value: { category: "homme" } },
          ...(events.length
            ? [{ ...base, kind: "distances", value: { events } }]
            : []),
          ...RANKED.map((discipline) => ({
            ...base,
            kind: "version",
            discipline,
            value: offeredVersion(discipline),
          })),
          ...extra,
        ],
      });
      if (rows.length) window.LuxaRankingStore.add({ performances: rows });
    },
    [performances, choices, distances],
  );
  await validated(page);
}
// Tout a été calculé par le serveur.
export const validated = (page) =>
  expect
    .poll(() =>
      page.evaluate(() => {
        const { performances } = window.LuxaRankingView.read();
        return performances.every((entry) => entry.isCovered);
      }),
    )
    .toBe(true);

// Saisie à la main, dans le détail de la Force : le squat est proposé.
export async function openForm(page) {
  await page.evaluate(() => (window.location.hash = "force"));
  await page.getByRole("button", { name: "Ajouter une performance" }).click();
}
export const submit = (page) =>
  dialog(page)
    .getByRole("button", { name: "Enregistrer", exact: true })
    .click();
// Ouvre une performance de la liste d'une épreuve.
export async function openRow(page, event, index = 0) {
  await block(page, event).locator(".ranking-performances > summary").click();
  const row = block(page, event).locator(".ranking-performance").nth(index);
  await row.locator("summary").click();
  return row;
}

// ---- Accessibilité et largeur --------------------------------------------------
export const axe = async (page, name) => {
  const { violations } = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  expect(
    violations.map(({ id, nodes }) => `${id} : ${nodes[0].html}`),
    name,
  ).toEqual([]);
};
export const overflow = (page) =>
  page.evaluate(async () => {
    await document.fonts.ready;
    const nodes = [
      document.documentElement,
      ...document.querySelectorAll("dialog[open]"),
    ];
    return nodes.map((node) => node.scrollWidth - node.clientWidth);
  });
