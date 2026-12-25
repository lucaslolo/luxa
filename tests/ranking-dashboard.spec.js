import {
  test,
  expect,
  inDays,
  SAMPLE_PROFILE,
  seedStorage,
  useRankings,
} from "./fixtures.js";
import {
  axe,
  block,
  card,
  correctSex,
  dialog,
  load,
  open,
  openRow,
  overflow,
  seed,
  validated,
  view,
} from "./ranking-page-tools.js";

// Classements remplis tout seuls avec les records du Dashboard
// (js/ranking-dashboard.js) : le membre ne ressaisit rien. Règles : docs/superpowers/
// specs/2026-12-23-podium-dashboard/README.md.
test.use({ supabaseMode: "member" });

// Homme de 30 ans, 75 kg.
const RECORDS = {
  squat: 140,
  bench: 100,
  deadlift: 170,
  fiveKm: "22:30",
  tenKm: "46:00",
};
const record = (key, value, on) => ({
  id: `${key}|${on}`,
  key,
  value,
  on,
  at: `${on}T10:00:00.000Z`,
  previous: null,
  source: "saisie",
});
const dashboard = (
  performance = RECORDS,
  { profile = {}, records = [] } = {},
) => ({
  "luxa-fit-profile-v1": { ...SAMPLE_PROFILE, ...profile },
  "luxa-fit-performance-v1": performance,
  ...(records.length
    ? { "luxa-fit-training-log-v1": { sessions: [], records } }
    : {}),
});
// Nouveau record noté dans le Dashboard, ou lu dans le compte pendant la visite.
const change = (page, values) =>
  page.evaluate((performance) => {
    const key = "luxa-fit-performance-v1";
    const saved = JSON.parse(localStorage.getItem(key));
    localStorage.setItem(key, JSON.stringify({ ...saved, ...performance }));
    window.dispatchEvent(new StorageEvent("storage", { key }));
  }, values);
const alive = (page) =>
  page.evaluate(() =>
    window.LuxaRankingView.read()
      .performances.filter((entry) => entry.isAlive)
      .map(({ row }) => [row.event, row.load_kg ?? row.seconds])
      .sort(),
  );

test("aucune saisie : les rangs sont là dès l'ouverture", async ({ page }) => {
  await seedStorage(
    page,
    dashboard(RECORDS, { records: [record("squat", 140, inDays(-40))] }),
  );
  await open(page);
  await validated(page);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Classements",
  );
  await expect(card(page, "strength")).toContainText("Rang indicatif");
  await expect(card(page, "strength")).toContainText(
    "Sur les trois mouvements",
  );
  await expect(card(page, "running")).toContainText("Sur 5 km et 10 km");
  await expect(
    page.getByRole("link", { name: "Mettre à jour mes records" }).first(),
  ).toHaveAttribute("href", "dashboard.html#saisie");

  const { performances, choices } = await load(page);
  expect(performances).toHaveLength(5);
  expect(choices.map(({ kind }) => kind).sort()).toEqual([
    "category",
    "distances",
    "version",
    "version",
  ]);
  const squat = performances.find(({ event }) => event === "squat");
  expect(squat).toMatchObject({
    category: "homme",
    performed_on: inDays(-40),
    age: 30,
    body_weight_kg: 75,
    load_kg: 140,
    proof: null,
    conditions: { origin: "dashboard", dated: true, reps: 1, gear: "raw" },
  });
  // Enregistré dans le compte, comme une performance ajoutée à la main.
  const sent = await page.evaluate(
    () => window.__fakeSupabaseTables.ranking_performances.length,
  );
  expect(sent).toBe(5);

  // Ouvrir de nouveau la page n'ajoute rien.
  await page.reload();
  await expect(card(page, "strength")).toContainText("Rang indicatif");
  await page.evaluate(() => window.LuxaAccount.syncNow());
  expect((await load(page)).performances).toHaveLength(5);
  expect((await load(page)).choices).toHaveLength(4);
});

test("le détail dit d'où vient la performance, et ce qui est supposé", async ({
  page,
}) => {
  await seedStorage(page, dashboard({ squat: 140 }));
  await open(page, "#force");
  await validated(page);
  const row = await openRow(page, "squat");
  await expect(row).toContainText(
    "Reprise de « Mes données », à la date de la reprise. Conditions supposées : mouvement complet, barre droite, sans matériel d'assistance.",
  );
  await expect(row).not.toContainText("Répétitions");
  await expect(
    block(page, "squat").getByRole("link", { name: "Mettre à jour mon squat" }),
  ).toBeVisible();
  await expect(
    block(page, "bench").getByRole("link", { name: "Ajouter mon bench" }),
  ).toHaveAttribute("href", "dashboard.html#saisie");
});

test("un nouveau record s'ajoute, un record corrigé retire l'erreur", async ({
  page,
}) => {
  await seedStorage(page, dashboard({ squat: 140, fiveKm: "22:30" }));
  await open(page);
  await validated(page);
  await change(page, { squat: 145 });
  await expect
    .poll(() => alive(page))
    .toEqual([
      ["fiveKm", 1350],
      ["squat", 140],
      ["squat", 145],
    ]);

  // Faute de frappe, puis correction : l'erreur ne compte plus.
  await change(page, { squat: 154, fiveKm: "21:30" });
  await expect.poll(async () => (await alive(page)).length).toBe(5);
  await change(page, { squat: 145, fiveKm: "22:30" });
  await expect
    .poll(() => alive(page))
    .toEqual([
      ["fiveKm", 1350],
      ["squat", 140],
      ["squat", 145],
    ]);
  await page.goto("/classements.html#force");
  const row = await openRow(page, "squat");
  await expect(row).toContainText(
    "Retirée : ce record a changé dans « Mes données ».",
  );

  // Atteint pour de vrai plus tard : il revient, une seule fois.
  await change(page, { squat: 154 });
  await expect.poll(() => alive(page)).toContainEqual(["squat", 154]);
  await validated(page);
  // Effacé du Dashboard : plus rien ne compte.
  await change(page, { squat: "" });
  await expect.poll(() => alive(page)).toEqual([["fiveKm", 1350]]);
});

test("les choix du membre restent : performance retirée, distance écartée", async ({
  page,
}) => {
  await seedStorage(
    page,
    dashboard({ squat: 140, fiveKm: "22:30", tenKm: "46:00" }),
  );
  await open(page, "#force");
  await validated(page);
  const row = await openRow(page, "squat");
  await row.getByRole("button", { name: "Retirer" }).click();
  await dialog(page).getByRole("button", { name: "Retirer" }).click();
  await expect(dialog(page)).toHaveCount(0);
  await page.goto("/classements.html#course");
  await page.getByRole("button", { name: "Choisir mes distances" }).click();
  await dialog(page).getByLabel("5 km", { exact: true }).uncheck();
  await dialog(page).getByRole("button", { name: "Enregistrer" }).click();
  await validated(page);

  await change(page, { fiveKm: "22:00" });
  await expect
    .poll(() => alive(page))
    .toEqual([
      ["fiveKm", 1320],
      ["fiveKm", 1350],
      ["tenKm", 2760],
    ]);
  const chosen = await page.evaluate(
    () => window.LuxaRankingView.read().distances,
  );
  expect(chosen).toEqual(["tenKm"]);
});

test("une performance ajoutée à la main n'est ni doublée ni retirée", async ({
  page,
}) => {
  await open(page);
  const lift = (load_kg) => ({
    discipline: "strength",
    event: "squat",
    category: "homme",
    performed_on: inDays(-10),
    age: 30,
    body_weight_kg: 74,
    load_kg,
    seconds: null,
    context: null,
    division: null,
    conditions: {
      rules: 1,
      reps: 1,
      bar: "straight",
      gear: "raw",
      fullRange: true,
      assisted: false,
    },
    proof: null,
  });
  await seed(page, [lift(140), lift(150)]);
  await page.evaluate(
    ([profile, performance]) => {
      localStorage.setItem("luxa-fit-profile-v1", JSON.stringify(profile));
      localStorage.setItem(
        "luxa-fit-performance-v1",
        JSON.stringify(performance),
      );
      window.dispatchEvent(new StorageEvent("storage", { key: null }));
    },
    [SAMPLE_PROFILE, { squat: 140, bench: 100 }],
  );
  await expect
    .poll(() => alive(page))
    .toEqual([
      ["bench", 100],
      ["squat", 140],
      ["squat", 150],
    ]);
});

test("deux appareils reprennent le même record : une seule ligne", async ({
  page,
}) => {
  await seedStorage(page, dashboard({ squat: 140 }));
  await open(page);
  await validated(page);
  const [first] = (await load(page)).performances;
  // Copie vide, comme sur un appareil neuf, avant la lecture du compte.
  const again = await page.evaluate(() => {
    localStorage.removeItem("luxa-fit-rankings-v1");
    window.LuxaRankingDashboard.fill(window.LuxaRankingView.read());
    return window.LuxaRankingStore.load().performances;
  });
  expect(again.map(({ id }) => id)).toEqual([first.id]);
  await page.evaluate(() => window.LuxaAccount.syncNow());
  const rows = await page.evaluate(
    () => window.__fakeSupabaseTables.ranking_performances.length,
  );
  expect(rows).toBe(1);
});

test("rien n'est repris avant la lecture du compte, ni s'il est illisible", async ({
  page,
}) => {
  await seedStorage(page, dashboard());
  await page.addInitScript(() => {
    const reading = new Promise((resolve) => (window.__endReading = resolve));
    window.__fakeSupabaseBeforeAnswer = (table) =>
      table.startsWith("ranking_") ? reading : null;
  });
  await useRankings(page);
  await page.goto("/classements.html");
  await expect(view(page)).toContainText("Chargement de tes classements…");
  expect((await load(page)).performances).toEqual([]);
  await page.evaluate(() => window.__endReading());
  await expect(card(page, "strength")).toContainText("Rang indicatif");
});

test("record inhabituel : gardé à confirmer, sans rang en attendant", async ({
  page,
}) => {
  await seedStorage(page, dashboard({ squat: 300 }));
  await open(page);
  await validated(page);
  await expect(card(page, "strength")).toContainText("À confirmer");
  await page.getByRole("button", { name: "Relire mon squat" }).click();
  await dialog(page)
    .getByRole("button", { name: "Confirmer cette performance" })
    .click();
  await expect(card(page, "strength")).toContainText("Tendance");
});

test("effacé depuis un autre appareil : rien n'est repris sans le membre", async ({
  page,
}) => {
  await seedStorage(page, dashboard({ squat: 140 }));
  await page.addInitScript(() => {
    const original = console.error;
    console.error = (...args) => {
      if (!String(args[0]).startsWith("Synchronisation LUXA FIT"))
        original(...args);
    };
  });
  await open(page);
  await validated(page);
  await page.evaluate(async () => {
    for (const name of ["performances", "choices", "results"])
      window.__fakeSupabaseTables[`ranking_${name}`] = [];
    await window.LuxaAccount.syncNow();
  });
  await expect(page.locator("[data-ranking-notices]")).toContainText(
    "Tes classements ont été effacés de ton compte",
  );
  expect((await load(page)).performances).toHaveLength(1);
});

test("changer de catégorie : les records suivent, sans doublon au retour", async ({
  page,
}) => {
  await seedStorage(page, dashboard({ squat: 140 }));
  await open(page);
  await validated(page);
  const swap = async (name) => {
    await correctSex(page, name === "Passer à Femme" ? "femme" : "homme");
    await page.getByRole("button", { name: "Changer de catégorie" }).click();
    await dialog(page).getByRole("button", { name }).click();
    await expect(dialog(page)).toHaveCount(0);
  };
  await swap("Passer à Femme");
  await expect(card(page, "strength")).toContainText("Tendance");
  await validated(page);
  await swap("Passer à Homme");
  await validated(page);
  const rows = (await load(page)).performances;
  expect(rows.map(({ category }) => category)).toEqual(["homme", "femme"]);
});

test.describe("Accessibilité (axe-core)", () => {
  // Voir accessibility.spec.js : axe relit les feuilles de style par le réseau.
  test.use({ bypassCSP: true });

  test("accessibilité : page remplie avec les records", async ({ page }) => {
    await seedStorage(page, dashboard());
    await open(page);
    await validated(page);
    await axe(page, "vue d'ensemble remplie");
  });
});

test.describe("mise en page", () => {
  test.use({ realFonts: true });

  test("à 320 px : rien ne déborde, détails ouverts", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await seedStorage(page, dashboard());
    await open(page);
    await validated(page);
    for (const hash of ["", "#force", "#course"]) {
      await page.goto(`/classements.html${hash}`);
      await expect(view(page)).not.toContainText("Chargement");
      for (const node of await view(page).locator("details > summary").all())
        if (await node.isVisible()) await node.click();
      expect(await overflow(page), hash).toEqual([0]);
    }
  });
});

test("ajouter à la main reste possible, avec une date et une preuve", async ({
  page,
}) => {
  await seedStorage(page, dashboard({ squat: 140 }));
  await open(page, "#force");
  await validated(page);
  await page.getByRole("button", { name: "Ajouter une performance" }).click();
  await expect(dialog(page).getByLabel("Squat")).toBeChecked();
  await expect(dialog(page).getByLabel("Preuve")).toBeVisible();
});
