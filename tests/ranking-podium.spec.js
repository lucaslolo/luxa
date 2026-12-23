import { expect, test } from "./fixtures.js";
import {
  add,
  allowSyncErrors,
  axe,
  card,
  dialog,
  fact,
  open,
  overflow,
  seed,
  validated,
  view,
} from "./ranking-page-tools.js";

// Podium des membres, dans « Classements ». La base (member_podium) est testée à
// part : docs/superpowers/specs/2026-12-22-podium-membres/test-base.mjs. Ici, un
// faux podium range d'autres membres avec celui qui est connecté.
test.use({ supabaseMode: "member" });

const lift = (event, load, values) =>
  fact({
    discipline: "strength",
    event,
    load_kg: load,
    body_weight_kg: 80,
    conditions: {
      rules: 1,
      reps: 1,
      bar: "straight",
      gear: "raw",
      fullRange: true,
      assisted: false,
    },
    ...values,
  });
const SBD = [lift("squat", 150), lift("bench", 100), lift("deadlift", 180)];

// `boards` : lignes des autres par classement, du premier au dernier, par exemple
// { "strength squat homme": [["Max", 180]] }. La charge ou le temps du membre
// vient de ses propres performances, comme dans la base.
async function openPodium(page, { boards = {}, taken = [], hash } = {}) {
  await page.addInitScript(
    ([lists, names]) => {
      window.__fakePodiumTaken = names;
      window.__fakePodium = (args) => {
        const tables = window.__fakeSupabaseTables;
        const { of_discipline: discipline, of_event: event } = args;
        const key = [discipline, event, args.of_category, args.of_division];
        const others = lists[key.filter(Boolean).join(" ")] ?? [];
        const isTime = discipline !== "strength";
        const rows = others.map(([pseudonym, value]) => ({ pseudonym, value }));
        const me = window.LuxaAccount.getState().user.id;
        const entry = (tables.podium_members || []).find(
          (row) => row.user_id === me,
        );
        const last = (tables.ranking_results || [])
          .filter((row) => row.user_id === me && row.discipline === discipline)
          .at(-1)?.standing;
        const own = event
          ? last?.category === args.of_category && last?.events?.[event]?.mark
          : last?.global?.indicative?.rank;
        if (entry && own)
          rows.push({ pseudonym: entry.pseudonym, value: own, is_me: true });
        const { RANKS } = window.LuxaRankingReference;
        const score = ({ value }) =>
          event ? (isTime ? -value : value) : RANKS.indexOf(value);
        rows.sort((a, b) => score(b) - score(a));
        return rows.map((row) => ({
          place: rows.findIndex((other) => score(other) === score(row)) + 1,
          pseudonym: row.pseudonym,
          is_me: Boolean(row.is_me),
          rank: event ? null : row.value,
          load_kg: event && !isTime ? row.value : null,
          seconds: event && isTime ? row.value : null,
        }));
      };
    },
    [boards, taken],
  );
  await open(page, hash);
}
// Par classe et non par rôle : Firefox plante quand Playwright puis la page (axe,
// evaluateAll) lisent tous deux le nom d'une même zone (ariaLabelledByElements).
const podium = (page) => page.locator(".ranking-podium");
const places = (page) => podium(page).locator(".ranking-place");
const pick = (page, name) =>
  podium(page).getByRole("button", { name, exact: true });
const event = (page) => podium(page).getByRole("combobox");
const joined = (page) =>
  page.evaluate(() =>
    (window.__fakeSupabaseTables.podium_members || []).map(
      (row) => row.pseudonym,
    ),
  );
async function join(page, name) {
  await pick(page, "Participer au podium").click();
  await dialog(page).getByLabel("Ton pseudonyme").fill(name);
  await dialog(page)
    .getByRole("button", { name: "Apparaître sur le podium" })
    .click();
}

const GENERAL = [
  ["Max", "champion"],
  ["Léa", "or"],
  ["Tom", "argent"],
  ["Zoé", "bronze"],
];
const BOARDS = {
  strength: GENERAL,
  "strength squat homme": [
    ["Max", 180],
    ["Tom", 150],
    ["Paul", 120.5],
  ],
  "strength squat femme": [["Léa", 95]],
  "running tenKm homme": [["Max", 2465]],
  "hyrox skiErg homme open": [["Max", 238]],
  "hyrox skiErg homme pro": [["Tom", 229]],
};

test("personne ne participe sans l'avoir choisi, puis entre à sa place", async ({
  page,
}) => {
  await openPodium(page, { boards: BOARDS });
  await seed(page, SBD);
  await expect(places(page)).toHaveCount(4);
  await expect(places(page).first()).toContainText("Max");
  await expect(places(page).first()).toContainText("Champion");
  await expect(podium(page)).toContainText(
    "Tu n'y apparais pas : les autres membres ne voient rien de toi.",
  );
  expect(await joined(page)).toEqual([]);
  await expect(
    page.getByRole("region", { name: "Podium des membres" }),
  ).toBeVisible();

  await pick(page, "Participer au podium").click();
  // Ce que les autres verront est dit avant d'accepter.
  await expect(dialog(page)).toContainText("Les autres membres verront");
  await expect(dialog(page)).toContainText("ton âge et ton poids");
  await dialog(page).getByLabel("Ton pseudonyme").fill("  Ana   du 59 ");
  await dialog(page)
    .getByRole("button", { name: "Apparaître sur le podium" })
    .click();
  await expect(dialog(page)).toHaveCount(0);
  expect(await joined(page)).toEqual(["Ana du 59"]);
  await expect(places(page)).toHaveCount(5);
  const mine = podium(page).locator(".is-me");
  await expect(mine).toHaveCount(1);
  await expect(mine).toContainText("Ana du 59");
  await expect(mine).toContainText("Toi");
  await expect(podium(page)).toContainText(
    "Tu participes sous le nom Ana du 59.",
  );
  await expect(pick(page, "Changer de nom")).toBeFocused();
});

test("le focus reste dans le podium quand la page se met à jour", async ({
  page,
  context,
}) => {
  await openPodium(page, { boards: BOARDS });
  await seed(page, SBD);
  await join(page, "Ana");
  await expect(places(page)).toHaveCount(5);
  await expect(pick(page, "Changer de nom")).toBeFocused();

  // Hors ligne : la page est refaite, avec le même classement.
  await pick(page, "Quitter le podium").focus();
  await pick(page, "Quitter le podium").evaluate((node) => {
    node.dataset.previous = "";
  });
  await context.setOffline(true);
  await expect(page.locator("[data-previous]")).toHaveCount(0);
  await expect(pick(page, "Quitter le podium")).toBeFocused();
});

test("classement par épreuve : charge ou temps, catégories séparées", async ({
  page,
}) => {
  await openPodium(page, { boards: BOARDS });
  await seed(page, SBD, { distances: ["tenKm"] });
  await join(page, "Ana");
  await expect(places(page)).toHaveCount(5);

  await event(page).selectOption({ label: "Squat" });
  // Sa catégorie d'abord ; à charge égale, même place.
  await expect(pick(page, "Hommes")).toHaveAttribute("aria-pressed", "true");
  await expect(places(page)).toHaveText([
    /^1Max180 kg$/,
    /^2Tom150 kg$/,
    /^2Ana Toi150 kg$/,
    /^4Paul120,5 kg$/,
  ]);
  await expect(podium(page).getByRole("status")).toHaveText(
    "Force SBD, Squat : Max en tête. Tu es à la place 2.",
  );
  await pick(page, "Femmes").click();
  await expect(places(page)).toHaveText([/^1Léa95 kg$/]);

  await pick(page, "Course").click();
  await expect(event(page)).toHaveValue("");
  await expect(podium(page)).toContainText("Personne dans ce classement");
  await expect(podium(page)).toContainText(
    "il te faut un temps qui compte sur chacune des distances",
  );
  await event(page).selectOption({ label: "10 km" });
  await expect(places(page)).toHaveCount(0);
  await pick(page, "Hommes").click();
  await expect(places(page)).toHaveText([/^1Max41:05$/]);
});

test("HYROX : par station et par division, sans Général", async ({ page }) => {
  await openPodium(page, { boards: BOARDS });
  await seed(page);
  await pick(page, "HYROX").click();
  await expect(event(page).locator("option")).toHaveCount(8);
  await expect(event(page)).toHaveValue("skiErg");
  await expect(places(page)).toHaveText([/^1Max3:58$/]);
  await expect(podium(page)).toContainText(
    "Meilleur temps de station en compétition",
  );
  await pick(page, "Pro").click();
  await expect(places(page)).toHaveText([/^1Tom3:49$/]);
});

test("une nouvelle performance validée met le podium à jour", async ({
  page,
}) => {
  await openPodium(page, { boards: BOARDS });
  await seed(page, SBD);
  await join(page, "Ana");
  await event(page).selectOption({ label: "Squat" });
  await expect(podium(page).locator(".is-me")).toContainText("150 kg");
  await add(page, {
    performances: [lift("squat", 155, { performed_on: "2026-12-01" })],
  });
  await validated(page);
  await expect(podium(page).locator(".is-me")).toContainText("155 kg");
});

test("pseudonyme : règles, nom déjà pris, changement", async ({ page }) => {
  await openPodium(page, { boards: BOARDS, taken: ["max"] });
  await seed(page, SBD);
  await pick(page, "Participer au podium").click();
  const name = dialog(page).getByLabel("Ton pseudonyme");
  const send = dialog(page).getByRole("button", {
    name: "Apparaître sur le podium",
  });
  await expect(name).toBeFocused();
  for (const wrong of ["", "ab", "ana@mail.fr", "a/b/c", "Мax"]) {
    await name.fill(wrong);
    await send.click();
    await expect(dialog(page)).toContainText("Choisis un pseudonyme de 3 à 20");
    await expect(name).toBeFocused();
    await expect(name).toHaveAttribute("aria-invalid", "true");
  }
  await name.fill("Max");
  await send.click();
  await expect(dialog(page)).toContainText("Ce pseudonyme est déjà pris.");
  expect(await joined(page)).toEqual([]);
  await name.fill("Ana");
  await name.press("Enter");
  await expect(dialog(page)).toHaveCount(0);

  await pick(page, "Changer de nom").click();
  await expect(dialog(page).getByLabel("Ton pseudonyme")).toHaveValue("Ana");
  await dialog(page).getByLabel("Ton pseudonyme").fill("Chloé.7");
  await dialog(page).getByRole("button", { name: "Enregistrer" }).click();
  await expect(dialog(page)).toHaveCount(0);
  expect(await joined(page)).toEqual(["Chloé.7"]);
  await expect(podium(page).locator(".is-me")).toContainText("Chloé.7");
});

test("quitter le podium retire aussitôt, les performances restent", async ({
  page,
}) => {
  await openPodium(page, { boards: BOARDS });
  await seed(page, SBD);
  await join(page, "Ana");
  await expect(podium(page).locator(".is-me")).toHaveCount(1);
  await pick(page, "Quitter le podium").click();
  await expect(podium(page).locator(".is-me")).toHaveCount(0);
  await expect(podium(page).getByRole("status")).toHaveText(
    "Tu n'apparais plus sur le podium.",
  );
  await expect(pick(page, "Participer au podium")).toBeFocused();
  expect(await joined(page)).toEqual([]);
  await expect(card(page, "strength")).toContainText("Rang indicatif");
});

test("pannes : rien n'est annoncé à tort", async ({ page }) => {
  await allowSyncErrors(page);
  await openPodium(page, { boards: BOARDS });
  await seed(page, SBD);
  const fail = (name) =>
    page.evaluate((key) => {
      window.__fakeSupabaseFail = key ? { [key]: "Failed to fetch" } : null;
    }, name);

  await fail("podium_members");
  await pick(page, "Participer au podium").click();
  await dialog(page).getByLabel("Ton pseudonyme").fill("Ana");
  await dialog(page)
    .getByRole("button", { name: "Apparaître sur le podium" })
    .click();
  await expect(dialog(page)).toContainText("Rien n'a été enregistré.");
  await fail(null);
  await dialog(page)
    .getByRole("button", { name: "Apparaître sur le podium" })
    .click();
  await expect(podium(page).locator(".is-me")).toHaveCount(1);

  await fail("podium_members");
  await pick(page, "Quitter le podium").click();
  await expect(podium(page)).toContainText("Tu es toujours sur le podium");
  await expect(podium(page).locator(".is-me")).toHaveCount(1);

  await fail("member_podium");
  await event(page).selectOption({ label: "Squat" });
  await expect(podium(page)).toContainText("Le podium n'a pas pu être lu.");
  await fail(null);
  await pick(page, "Réessayer").click();
  await expect(places(page)).toHaveCount(4);
});

test("une réponse en retard ne remplace pas le classement choisi", async ({
  page,
}) => {
  await openPodium(page, { boards: BOARDS });
  await seed(page, SBD);
  await expect(places(page)).toHaveCount(4);
  await page.evaluate(() => {
    const answer = window.__fakePodium;
    window.__fakePodium = async (args) => {
      if (args.of_event === "squat")
        await new Promise((resolve) => (window.__endSquat = resolve));
      return answer(args);
    };
  });
  await event(page).selectOption({ label: "Squat" });
  await expect(podium(page)).toContainText("Chargement du podium…");
  await pick(page, "HYROX").click();
  await expect(places(page)).toHaveText([/^1Max3:58$/]);
  await page.evaluate(() => window.__endSquat());
  await page.evaluate(() => new Promise((resolve) => setTimeout(resolve, 50)));
  await expect(places(page)).toHaveText([/^1Max3:58$/]);
});

test("pas installé dans la base : aucune section, la page reste entière", async ({
  page,
}) => {
  await open(page);
  await seed(page, SBD);
  await expect(card(page, "strength")).toBeVisible();
  await expect(podium(page)).toBeHidden();
});

test("première visite : le podium se consulte avant toute performance", async ({
  page,
}) => {
  await openPodium(page, { boards: BOARDS });
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Où en es-tu vraiment ?",
  );
  await expect(places(page)).toHaveCount(4);
});

test("déconnexion : rien du podium ne reste à l'écran", async ({ page }) => {
  await openPodium(page, { boards: BOARDS });
  await seed(page, SBD);
  await join(page, "Ana");
  await expect(places(page)).toHaveCount(5);
  await page.evaluate(() => window.LuxaAccount.signOut({ force: true }));
  await expect(page.locator(".ranking-place")).toHaveCount(0);
  await expect(view(page)).not.toContainText("Ana");
});

test("effacer ses données retire aussi du podium", async ({ page }) => {
  await openPodium(page, { boards: BOARDS });
  await seed(page, SBD);
  await join(page, "Ana");
  await expect(places(page)).toHaveCount(5);
  await page.evaluate(() => window.LuxaAccount.deleteRemoteData());
  expect(await joined(page)).toEqual([]);
});

// Les plus longs noms permis, et cinq places.
const WIDE = {
  "strength squat homme": [
    ["Maximilien-Alexandre", 180],
    ["W".repeat(20), 170],
    ["Tom", 160],
    ["MAXIMILIEN-ALEXANDRA", 140],
  ],
};
async function wide(page) {
  await openPodium(page, { boards: { ...BOARDS, ...WIDE } });
  await seed(page, SBD);
  await join(page, "Ana");
  await event(page).selectOption({ label: "Squat" });
  await expect(places(page)).toHaveCount(5);
}

test.describe("Accessibilité (axe-core)", () => {
  // Voir accessibility.spec.js : axe relit les feuilles de style par le réseau.
  test.use({ bypassCSP: true });

  test("accessibilité : podium et fenêtre du nom", async ({ page }) => {
    await wide(page);
    await axe(page, "podium");
    await pick(page, "Changer de nom").click();
    await axe(page, "changer de nom");
    await page.keyboard.press("Escape");
    await pick(page, "Quitter le podium").click();
    await pick(page, "Participer au podium").click();
    await axe(page, "participer");
  });
});

test.describe("mise en page", () => {
  test.use({ realFonts: true });

  test("de 320 à 1280 px : rien ne déborde, aucun nom n'est coupé", async ({
    page,
  }) => {
    await wide(page);
    for (const width of [320, 390, 768, 1280]) {
      await page.setViewportSize({ width, height: 900 });
      expect(await overflow(page), `${width} px`).toEqual([0]);
      const cut = await places(page).evaluateAll((items) =>
        items
          .filter((item) => item.scrollWidth > item.clientWidth + 1)
          .map((item) => item.textContent),
      );
      expect(cut, `${width} px`).toEqual([]);
    }
    await page.setViewportSize({ width: 320, height: 568 });
    await pick(page, "Changer de nom").click();
    expect(await overflow(page)).toEqual([0, 0]);
  });
});
