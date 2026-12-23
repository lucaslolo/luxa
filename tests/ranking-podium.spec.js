import { expect, SAMPLE_PROFILE, seedStorage, test } from "./fixtures.js";
import {
  allowSyncErrors,
  axe,
  card,
  dialog,
  load,
  open,
  overflow,
  view,
} from "./ranking-page-tools.js";

// Podium des membres, dans « Classements ». La base (member_board) est testée à
// part : docs/superpowers/specs/2026-12-23-podium-dashboard/test-base.mjs. Ici, un
// faux podium range d'autres membres avec celui qui est connecté.
test.use({ supabaseMode: "member" });

const RECORDS = {
  squat: 150,
  bench: 100,
  deadlift: 180,
  tenKm: "46:00",
  hyrox: "1:15:00",
};
// Course HYROX du Dashboard, avec le seul temps du SkiErg.
const STATIONS = [
  "skiErg",
  "sledPush",
  "sledPull",
  "burpees",
  "row",
  "farmersCarry",
  "sandbagLunges",
  "wallBalls",
];
const RACE = {
  version: 1,
  profile: {
    format: "solo",
    division: "open",
    gender: "men",
    ageGroup: "30-34",
  },
  segments: STATIONS.flatMap((id, index) => [
    { id: `run${index + 1}`, seconds: null },
    { id, seconds: id === "skiErg" ? 240 : null },
  ]),
  runTotalSeconds: null,
  roxzoneSeconds: null,
  bestRunSeconds: null,
  penaltySeconds: 0,
};

// `boards` : lignes des autres par classement, du premier au dernier, par exemple
// { "squat homme": [["Max", 180]] }. La charge ou le temps du membre vient de son
// Dashboard, dans le compte, comme dans la base.
async function openPodium(
  page,
  {
    boards = {},
    taken = [],
    records = RECORDS,
    race = RACE,
    profile = {},
    hash,
  } = {},
) {
  await seedStorage(page, {
    ...(profile
      ? { "luxa-fit-profile-v1": { ...SAMPLE_PROFILE, ...profile } }
      : {}),
    ...(records ? { "luxa-fit-performance-v1": records } : {}),
    ...(race ? { "luxa-fit-hyrox-race-v1": race } : {}),
  });
  await page.addInitScript(
    ([lists, names]) => {
      const COLUMNS = {
        squat: "squat_kg",
        bench: "bench_kg",
        deadlift: "deadlift_kg",
        fiveKm: "five_km_seconds",
        tenKm: "ten_km_seconds",
        halfMarathon: "half_marathon_seconds",
        marathon: "marathon_seconds",
        hyrox: "hyrox_seconds",
      };
      window.__fakePodiumTaken = names;
      window.__fakePodium = (args) => {
        const tables = window.__fakeSupabaseTables;
        const {
          of_skill: skill,
          of_category: sex,
          of_division: division,
        } = args;
        const others =
          lists[[skill, sex, division].filter(Boolean).join(" ")] ?? [];
        const isTime = !["total", "squat", "bench", "deadlift"].includes(skill);
        const rows = others.map(([pseudonym, value]) => ({ pseudonym, value }));
        const me = window.LuxaAccount.getState().user.id;
        const own = (table, key = "user_id") =>
          (tables[table] || []).find((row) => row[key] === me);
        const kept = own("performances") ?? {};
        const course = own("hyrox_race_data")?.data;
        const valueOf = () => {
          const lifts = [kept.squat_kg, kept.bench_kg, kept.deadlift_kg];
          if (skill === "total")
            return lifts.every(Boolean)
              ? lifts.reduce((sum, load) => sum + load)
              : null;
          if (skill in COLUMNS) return kept[COLUMNS[skill]];
          return course?.segments.find(({ id }) => id === skill)?.seconds;
        };
        const isPlaced =
          (!sex || own("profiles", "id")?.sex === sex) &&
          (!division || (course?.profile.division ?? "open") === division);
        const entry = own("podium_members");
        if (entry && isPlaced && valueOf())
          rows.push({
            pseudonym: entry.pseudonym,
            value: valueOf(),
            is_me: true,
          });
        const score = ({ value }) => (isTime ? -value : value);
        rows.sort((a, b) => score(b) - score(a));
        return rows.map((row) => ({
          place: rows.findIndex((other) => score(other) === score(row)) + 1,
          pseudonym: row.pseudonym,
          is_me: Boolean(row.is_me),
          load_kg: isTime ? null : row.value,
          seconds: isTime ? row.value : null,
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
const mine = (page) => podium(page).locator(".is-me");
const pick = (page, name) =>
  podium(page).getByRole("button", { name, exact: true });
const skill = (page) => podium(page).getByLabel("Compétence");
const choose = (page, label) => skill(page).selectOption({ label });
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
// Record noté dans le Dashboard, puis envoyé au compte.
const record = (page, values) =>
  page.evaluate(async (performance) => {
    const key = "luxa-fit-performance-v1";
    const saved = JSON.parse(localStorage.getItem(key));
    localStorage.setItem(key, JSON.stringify({ ...saved, ...performance }));
    window.dispatchEvent(new StorageEvent("storage", { key }));
    window.dispatchEvent(new CustomEvent("luxafit:performancechange"));
    await window.LuxaAccount.syncNow();
  }, values);

const BOARDS = {
  "total homme": [
    ["Max", 610],
    ["Tom", 425],
    ["Paul", 302.5],
  ],
  "total femme": [["Léa", 330]],
  total: [
    ["Max", 610],
    ["Tom", 425],
    ["Léa", 330],
    ["Paul", 302.5],
  ],
  "squat homme": [
    ["Max", 180],
    ["Tom", 150],
    ["Paul", 120.5],
  ],
  "squat femme": [["Léa", 95]],
  "tenKm homme": [["Max", 2465]],
  "hyrox homme open": [["Max", 3900]],
  "skiErg homme open": [["Max", 238]],
  "skiErg homme pro": [["Tom", 229]],
};

test("une seule liste : Total SBD, mouvements, distances, chrono HYROX et 8 stations", async ({
  page,
}) => {
  await openPodium(page, { boards: BOARDS });
  await expect(skill(page)).toHaveValue("total");
  const groups = await skill(page)
    .locator("optgroup")
    .evaluateAll((nodes) =>
      nodes.map((node) => [
        node.label,
        ...[...node.children].map((option) => option.textContent),
      ]),
    );
  expect(groups).toEqual([
    ["Force SBD", "Total SBD", "Squat", "Bench", "Deadlift"],
    ["Course à pied", "5 km", "10 km", "Semi-marathon", "Marathon"],
    [
      "HYROX",
      "Chrono HYROX",
      "SkiErg",
      "Sled Push",
      "Sled Pull",
      "Burpee Broad Jump",
      "Rameur",
      "Farmers Carry",
      "Sandbag Lunges",
      "Wall Balls",
    ],
  ]);
});

test("personne ne participe sans l'avoir choisi, puis entre à sa place sans rien saisir", async ({
  page,
}) => {
  await openPodium(page, { boards: BOARDS });
  await expect(places(page)).toHaveText([
    /^1Max610 kg$/,
    /^2Tom425 kg$/,
    /^3Paul302,5 kg$/,
  ]);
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
  await expect(dialog(page)).toContainText("tes records de « Mes données »");
  await expect(dialog(page)).toContainText("ton âge et ton poids");
  await dialog(page).getByLabel("Ton pseudonyme").fill("  Ana   du 59 ");
  await dialog(page)
    .getByRole("button", { name: "Apparaître sur le podium" })
    .click();
  await expect(dialog(page)).toHaveCount(0);
  expect(await joined(page)).toEqual(["Ana du 59"]);
  await expect(places(page)).toHaveCount(4);
  await expect(mine(page)).toHaveText(/^2Ana du 59 Toi430 kg$/);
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
  await join(page, "Ana");
  await expect(places(page)).toHaveCount(4);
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

test("chaque compétence : charge ou temps, hommes, femmes ou tous", async ({
  page,
}) => {
  await openPodium(page, { boards: BOARDS });
  await join(page, "Ana");
  await expect(places(page)).toHaveCount(4);

  await choose(page, "Squat");
  // Sa catégorie d'abord ; à charge égale, même place.
  await expect(pick(page, "Hommes")).toHaveAttribute("aria-pressed", "true");
  await expect(places(page)).toHaveText([
    /^1Max180 kg$/,
    /^2Tom150 kg$/,
    /^2Ana Toi150 kg$/,
    /^4Paul120,5 kg$/,
  ]);
  await expect(podium(page).getByRole("status")).toHaveText(
    "Squat, Hommes : Max en tête. Tu es à la place 2.",
  );
  await pick(page, "Femmes").click();
  await expect(places(page)).toHaveText([/^1Léa95 kg$/]);
  await choose(page, "Total SBD");
  await pick(page, "Tous").click();
  await expect(places(page)).toHaveText([
    /Max610/,
    /Ana Toi430/,
    /Tom425/,
    /Léa330/,
    /Paul302,5/,
  ]);

  await pick(page, "Hommes").click();
  await choose(page, "10 km");
  await expect(places(page)).toHaveText([/^1Max41:05$/, /^2Ana Toi46:00$/]);
});

test("record absent : la page dit lequel ajouter, et où", async ({ page }) => {
  await openPodium(page, {
    boards: BOARDS,
    records: { squat: 150 },
    race: null,
  });
  await join(page, "Ana");
  await expect(podium(page)).toContainText(
    "Pour y entrer, ajoute ton bench et ton deadlift dans « Mes données ».",
  );
  await expect(
    podium(page).getByRole("link", { name: "Mettre à jour mes records" }),
  ).toHaveAttribute("href", "dashboard.html#saisie");
  await choose(page, "Marathon");
  await expect(podium(page)).toContainText("Personne dans ce classement");
  await expect(podium(page)).toContainText("ajoute ton marathon");
  await choose(page, "Chrono HYROX");
  await expect(podium(page)).toContainText("ajoute ton chrono HYROX");
  await choose(page, "SkiErg");
  await expect(podium(page)).toContainText("ajoute ton temps de SkiErg");
});

test("HYROX : chrono et stations, par division", async ({ page }) => {
  await openPodium(page, { boards: BOARDS });
  await join(page, "Ana");
  await expect(pick(page, "Pro")).toHaveCount(0);
  await choose(page, "Chrono HYROX");
  await expect(places(page)).toHaveText([/^1Max1:05:00$/, /^2Ana Toi1:15:00$/]);
  await choose(page, "SkiErg");
  await expect(pick(page, "Open")).toHaveAttribute("aria-pressed", "true");
  await expect(places(page)).toHaveText([/^1Max3:58$/, /^2Ana Toi4:00$/]);
  await expect(podium(page)).toContainText("Temps d'une course HYROX en solo.");
  await pick(page, "Pro").click();
  await expect(places(page)).toHaveText([/^1Tom3:49$/]);
});

test("un nouveau record de « Mes données » change la place tout seul", async ({
  page,
}) => {
  await openPodium(page, { boards: BOARDS });
  await join(page, "Ana");
  await choose(page, "Squat");
  await expect(mine(page)).toHaveText(/^2Ana Toi150 kg$/);
  await record(page, { squat: 182.5 });
  await expect(mine(page)).toHaveText(/^1Ana Toi182,5 kg$/);
});

test("pseudonyme : règles, nom déjà pris, changement", async ({ page }) => {
  await openPodium(page, { boards: BOARDS, taken: ["max"] });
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
  await expect(mine(page)).toContainText("Chloé.7");
});

test("quitter le podium retire aussitôt, les records restent", async ({
  page,
}) => {
  await openPodium(page, { boards: BOARDS });
  await join(page, "Ana");
  await expect(mine(page)).toHaveCount(1);
  await pick(page, "Quitter le podium").click();
  await expect(mine(page)).toHaveCount(0);
  await expect(podium(page).getByRole("status")).toHaveText(
    "Tu n'apparais plus sur le podium.",
  );
  await expect(pick(page, "Participer au podium")).toBeFocused();
  expect(await joined(page)).toEqual([]);
  await expect(card(page, "strength")).toContainText("Rang indicatif");
  expect((await load(page)).performances.length).toBeGreaterThan(0);
});

test("pannes : rien n'est annoncé à tort", async ({ page }) => {
  await allowSyncErrors(page);
  await openPodium(page, { boards: BOARDS });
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
  await expect(mine(page)).toHaveCount(1);

  await fail("podium_members");
  await pick(page, "Quitter le podium").click();
  await expect(podium(page)).toContainText("Tu es toujours sur le podium");
  await expect(mine(page)).toHaveCount(1);

  await fail("member_board");
  await choose(page, "Squat");
  await expect(podium(page)).toContainText("Le podium n'a pas pu être lu.");
  await fail(null);
  await pick(page, "Réessayer").click();
  await expect(places(page)).toHaveCount(4);
});

test("une réponse en retard ne remplace pas le classement choisi", async ({
  page,
}) => {
  await openPodium(page, { boards: BOARDS });
  await expect(places(page)).toHaveCount(3);
  await page.evaluate(() => {
    const answer = window.__fakePodium;
    window.__fakePodium = async (args) => {
      if (args.of_skill === "squat")
        await new Promise((resolve) => (window.__endSquat = resolve));
      return answer(args);
    };
  });
  await choose(page, "Squat");
  await expect(podium(page)).toContainText("Chargement du podium…");
  await choose(page, "SkiErg");
  await expect(places(page)).toHaveText([/^1Max3:58$/]);
  await page.evaluate(() => window.__endSquat());
  await page.evaluate(() => new Promise((resolve) => setTimeout(resolve, 50)));
  await expect(places(page)).toHaveText([/^1Max3:58$/]);
});

test("pas installé dans la base : aucune section, la page reste entière", async ({
  page,
}) => {
  await seedStorage(page, {
    "luxa-fit-profile-v1": SAMPLE_PROFILE,
    "luxa-fit-performance-v1": RECORDS,
  });
  await open(page);
  await expect(card(page, "strength")).toBeVisible();
  await expect(podium(page)).toBeHidden();
});

test("première visite : le podium se consulte avant de remplir son profil", async ({
  page,
}) => {
  await openPodium(page, {
    boards: BOARDS,
    profile: null,
    records: null,
    race: null,
  });
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Où en es-tu vraiment ?",
  );
  await expect(places(page)).toHaveCount(4);
});

test("déconnexion : rien du podium ne reste à l'écran", async ({ page }) => {
  await openPodium(page, { boards: BOARDS });
  await join(page, "Ana");
  await expect(places(page)).toHaveCount(4);
  await page.evaluate(() => window.LuxaAccount.signOut({ force: true }));
  await expect(page.locator(".ranking-place")).toHaveCount(0);
  await expect(view(page)).not.toContainText("Ana");
});

test("effacer ses données retire aussi du podium", async ({ page }) => {
  await openPodium(page, { boards: BOARDS });
  await join(page, "Ana");
  await expect(places(page)).toHaveCount(4);
  await page.evaluate(() => window.LuxaAccount.deleteRemoteData());
  expect(await joined(page)).toEqual([]);
});

// Les plus longs noms permis, et cinq places.
const WIDE = {
  "squat homme": [
    ["Maximilien-Alexandre", 180],
    ["W".repeat(20), 170],
    ["Tom", 160],
    ["MAXIMILIEN-ALEXANDRA", 140],
  ],
};
async function wide(page) {
  await openPodium(page, { boards: { ...BOARDS, ...WIDE } });
  await join(page, "Ana");
  await choose(page, "Squat");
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
