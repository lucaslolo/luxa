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

// Podium des membres, dans « Classements », avec ou sans compte. La base
// (member_board) est testée à part : test-base.mjs dans docs/superpowers/specs/
// 2026-12-23-podium-dashboard/ et 2026-12-23-classement-public/. Ici, un faux podium
// range d'autres membres avec celui qui est connecté.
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
async function fakePodium(page, boards) {
  await page.addInitScript((lists) => {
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
    window.__fakePodium = (args) => {
      const tables = window.__fakeSupabaseTables;
      const { of_skill: skill, of_category: sex, of_division: division } = args;
      const others =
        lists[[skill, sex, division].filter(Boolean).join(" ")] ?? [];
      const isTime = !["total", "squat", "bench", "deadlift"].includes(skill);
      const rows = others.map(([pseudonym, value]) => ({ pseudonym, value }));
      const me = window.LuxaAccount.getState().user?.id;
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
      if (own("podium_members") && isPlaced && valueOf())
        rows.push({
          pseudonym: own("profiles", "id").display_name || "Athlète",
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
  }, boards);
}
// Nom du compte, tel que la page Mon compte l'enregistre.
const rename = (page, name) =>
  page.evaluate((text) => window.LuxaAccount.updateDisplayName(text), name);
async function openPodium(
  page,
  {
    boards = {},
    records = RECORDS,
    race = RACE,
    profile = {},
    name = "Ana",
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
  await fakePodium(page, boards);
  await open(page, hash);
  if (name) await rename(page, name);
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
const APPEAR = "Apparaître dans le classement";
const DISAPPEAR = "Ne plus apparaître";
const accepted = (page) =>
  page.evaluate(() =>
    (window.__fakeSupabaseTables.podium_members || []).map(
      (row) => row.user_id,
    ),
  );
const reply = (page, name) =>
  dialog(page).getByRole("button", { name, exact: true });
async function join(page) {
  await pick(page, APPEAR).click();
  await reply(page, "J'accepte").click();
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

test("une seule liste : Musculation, Total SBD, mouvements, distances, chrono HYROX et 8 stations", async ({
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
    ["Musculation", "Rang Musculation"],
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

test("personne n'apparaît sans avoir accepté, puis entre à sa place sans rien saisir", async ({
  page,
}) => {
  await openPodium(page, { boards: BOARDS });
  await expect(places(page)).toHaveText([
    /^1Max610 kg$/,
    /^2Tom425 kg$/,
    /^3Paul302,5 kg$/,
  ]);
  await expect(podium(page)).toContainText(
    "Tu n'y apparais pas : personne ne voit tes records.",
  );
  await expect(
    page.getByRole("region", { name: "Podium des membres" }),
  ).toBeVisible();

  await pick(page, APPEAR).click();
  // Ce que tout le monde verra est dit avant d'accepter, avec le nom exact.
  await expect(dialog(page)).toContainText("Tu y seras sous le nom Ana");
  await expect(dialog(page)).toContainText(
    "Tout le monde verra, même sans compte",
  );
  await expect(dialog(page)).toContainText("tes performances validées");
  await expect(dialog(page)).toContainText(
    "ton âge, ta taille et ton poids, sauf si tu choisis",
  );
  await expect(dialog(page).getByRole("textbox")).toHaveCount(0);

  await reply(page, "Je refuse").click();
  await expect(dialog(page)).toHaveCount(0);
  await expect(pick(page, APPEAR)).toBeFocused();
  expect(await accepted(page)).toEqual([]);
  await expect(places(page)).toHaveCount(3);

  await join(page);
  await expect(dialog(page)).toHaveCount(0);
  expect(await accepted(page)).toEqual(["member-1"]);
  await expect(mine(page)).toHaveText(/^2Ana Toi430 kg$/);
  await expect(podium(page)).toContainText(
    "Tu participes sous le nom Ana : tout le monde voit tes performances validées.",
  );
  await expect(pick(page, DISAPPEAR)).toBeFocused();
});

test("le focus reste dans le podium quand la page se met à jour", async ({
  page,
  context,
}) => {
  await openPodium(page, { boards: BOARDS });
  await join(page);
  await expect(places(page)).toHaveCount(4);
  await expect(pick(page, DISAPPEAR)).toBeFocused();

  // Hors ligne : la page est refaite, avec le même classement.
  await pick(page, DISAPPEAR).focus();
  await pick(page, DISAPPEAR).evaluate((node) => {
    node.dataset.previous = "";
  });
  await context.setOffline(true);
  await expect(page.locator("[data-previous]")).toHaveCount(0);
  await expect(pick(page, DISAPPEAR)).toBeFocused();
});

test("chaque compétence : charge ou temps, hommes, femmes ou tous", async ({
  page,
}) => {
  await openPodium(page, { boards: BOARDS });
  await join(page);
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
  await join(page);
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
  await join(page);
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

test("après une synchronisation, le classement est relu", async ({ page }) => {
  await openPodium(page, { boards: BOARDS });
  await join(page);
  await choose(page, "Squat");
  await expect(mine(page)).toHaveText(/^2Ana Toi150 kg$/);
  await record(page, { squat: 182.5 });
  await expect(mine(page)).toHaveText(/^1Ana Toi182,5 kg$/);
});

test("le nom vient du compte, et le suit", async ({ page }) => {
  await openPodium(page, { boards: BOARDS, name: null });
  // Compte sans nom : le même mot que dans la base.
  await pick(page, APPEAR).click();
  await expect(dialog(page)).toContainText("Tu y seras sous le nom Athlète");
  await expect(
    dialog(page).getByRole("link", { name: "Mon compte" }),
  ).toHaveAttribute("href", "compte.html");
  await reply(page, "J'accepte").click();
  await expect(mine(page)).toHaveText(/^2Athlète Toi430 kg$/);

  await rename(page, "Chloé <b>7</b>");
  await expect(podium(page)).toContainText("sous le nom Chloé <b>7</b> :");
  await page.evaluate(() => window.LuxaAccount.syncNow());
  await expect(mine(page)).toHaveText(/^2Chloé <b>7<\/b> Toi430 kg$/);
});

test("accord déjà donné sur un autre appareil : reconnu", async ({ page }) => {
  await openPodium(page, { boards: BOARDS });
  await pick(page, APPEAR).click();
  await page.evaluate(() => {
    window.__fakeSupabaseTables.podium_members = [{ user_id: "member-1" }];
  });
  await reply(page, "J'accepte").click();
  await expect(dialog(page)).toHaveCount(0);
  await expect(mine(page)).toHaveCount(1);
  expect(await accepted(page)).toHaveLength(1);
});

test("changer d'avis retire aussitôt, les records restent", async ({
  page,
}) => {
  await openPodium(page, { boards: BOARDS });
  await join(page);
  await expect(mine(page)).toHaveCount(1);
  await pick(page, DISAPPEAR).click();
  await expect(mine(page)).toHaveCount(0);
  await expect(podium(page).getByRole("status")).toHaveText(
    "Tu n'apparais plus dans le classement.",
  );
  await expect(pick(page, APPEAR)).toBeFocused();
  expect(await accepted(page)).toEqual([]);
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
  await join(page);
  await expect(dialog(page)).toContainText("Rien n'a été enregistré.");
  await expect(reply(page, "J'accepte")).toBeFocused();
  await fail(null);
  await reply(page, "J'accepte").click();
  await expect(mine(page)).toHaveCount(1);

  await fail("podium_members");
  await pick(page, DISAPPEAR).click();
  await expect(podium(page)).toContainText(
    "Tu apparais encore dans le classement",
  );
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

test("déconnexion : le podium redevient celui d'un visiteur", async ({
  page,
}) => {
  await openPodium(page, { boards: BOARDS });
  await join(page);
  await expect(places(page)).toHaveCount(4);
  await page.evaluate(() => window.LuxaAccount.signOut({ force: true }));
  // La page redevient celle d'un visiteur : le classement seul, sans « Toi ».
  await expect(page.locator('html[data-account="visitor"]')).toBeAttached();
  await expect(podium(page)).toHaveCount(1);
  await expect(places(page)).toHaveCount(4);
  await expect(mine(page)).toHaveCount(0);
  await expect(pick(page, DISAPPEAR)).toHaveCount(0);
  await expect(view(page)).toBeEmpty();
});

test("effacer ses données retire aussi du podium", async ({ page }) => {
  await openPodium(page, { boards: BOARDS });
  await join(page);
  await expect(places(page)).toHaveCount(4);
  await page.evaluate(() => window.LuxaAccount.deleteRemoteData());
  expect(await accepted(page)).toEqual([]);
});

// Noms très longs, et cinq places.
const WIDE = {
  "squat homme": [
    ["Maximilien-Alexandre", 180],
    ["W".repeat(60), 170],
    ["Tom", 160],
    ["MAXIMILIEN-ALEXANDRA", 140],
  ],
};
async function wide(page) {
  await openPodium(page, { boards: { ...BOARDS, ...WIDE } });
  await join(page);
  await choose(page, "Squat");
  await expect(places(page)).toHaveCount(5);
}

test.describe("Accessibilité (axe-core)", () => {
  // Voir accessibility.spec.js : axe relit les feuilles de style par le réseau.
  test.use({ bypassCSP: true });

  test("accessibilité : podium et fenêtre d'accord", async ({ page }) => {
    await wide(page);
    await axe(page, "podium");
    await pick(page, DISAPPEAR).click();
    await pick(page, APPEAR).click();
    await axe(page, "accord");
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
    await pick(page, DISAPPEAR).click();
    await pick(page, APPEAR).click();
    expect(await overflow(page)).toEqual([0, 0]);
  });
});

test.describe("sans compte", () => {
  test.use({ supabaseMode: "fake" });
  const calls = (page) =>
    page.evaluate(() => window.__fakeSupabaseCalls.map(([kind]) => kind));

  test("le classement se lit, sans rien pouvoir y faire", async ({ page }) => {
    await fakePodium(page, BOARDS);
    await page.goto("/classements.html");
    await expect(page.locator('html[data-account="visitor"]')).toBeAttached();
    await expect(podium(page)).toBeVisible();
    // Tout le monde d'abord, hommes et femmes.
    await expect(pick(page, "Tous")).toHaveAttribute("aria-pressed", "true");
    await expect(places(page)).toHaveText([
      /^1Max610 kg$/,
      /^2Tom425 kg$/,
      /^3Léa330 kg$/,
      /^4Paul302,5 kg$/,
    ]);
    await choose(page, "SkiErg");
    await pick(page, "Hommes").click();
    await pick(page, "Pro").click();
    await expect(places(page)).toHaveText([/^1Tom3:49$/]);
    for (const name of [APPEAR, DISAPPEAR])
      await expect(pick(page, name)).toHaveCount(0);
    // Le reste de la page demande toujours un compte.
    await expect(page.locator("[data-account-gate]")).toBeVisible();
    await expect(page.locator("[data-ranking]")).toBeHidden();
    // Aucune table lue, aucune écriture.
    expect([...new Set(await calls(page))]).toEqual(["createClient", "rpc"]);
  });

  test("personne, panne ou base pas prête : la page le dit ou se tait", async ({
    page,
  }) => {
    await fakePodium(page, {});
    await page.goto("/classements.html");
    await expect(podium(page)).toContainText("Personne dans ce classement");
    await page.evaluate(() => {
      window.__fakeSupabaseFail = { member_board: "Failed to fetch" };
    });
    await choose(page, "Squat");
    await expect(podium(page)).toContainText("Le podium n'a pas pu être lu.");
    await page.evaluate(() => {
      window.__fakeSupabaseFail = null;
      window.__fakePodium = null;
    });
    await pick(page, "Réessayer").click();
    await expect(podium(page)).toBeHidden();
    await expect(page.locator("[data-account-gate]")).toBeVisible();
  });

  test.describe("présentation", () => {
    test.use({ bypassCSP: true });

    test("accessibilité et largeur de l'écran", async ({ page }) => {
      await fakePodium(page, BOARDS);
      await page.goto("/classements.html");
      await expect(places(page)).toHaveCount(4);
      await axe(page, "visiteur");
      for (const width of [320, 768, 1280]) {
        await page.setViewportSize({ width, height: 900 });
        expect(
          await page.evaluate(
            () => document.documentElement.scrollWidth - window.innerWidth,
          ),
          `${width} px`,
        ).toBeLessThanOrEqual(0);
      }
    });
  });
});
