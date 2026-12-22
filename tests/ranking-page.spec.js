import AxeBuilder from "@axe-core/playwright";
import {
  test,
  expect,
  inDays,
  seedStorage,
  selectDuration,
  useRankings,
} from "./fixtures.js";

// Page « Mes classements » (classements.html) : parcours, messages, badges,
// clavier et petits écrans. Cas : docs/superpowers/specs/2026-12-21-classements/
// k2/test-strategy.md, section 6. Les seuils du site sont candidats : OFFICIAL
// les déclare officiels, pour les seuls tests qui en ont besoin.
test.use({ supabaseMode: "member" });

const FROM = "2026-01-01T00:00:00Z";
const setState = (id, state) => (text) => {
  const before = `"${id}": { state: "candidate" }`;
  if (!text.includes(before)) throw new Error(`${id} n'est plus candidate`);
  return text.replace(before, `"${id}": ${JSON.stringify(state)}`);
};
const OFFICIAL = (text) =>
  ["running-1", "strength-1"].reduce(
    (result, id) =>
      setState(id, { state: "official", officialFrom: FROM })(result),
    text,
  );
// Version 2 des seuils SBD : Elite demande 90 % de la référence au lieu de 85 %.
const SECOND_VERSION = (text) =>
  setState("strength-1", {
    state: "superseded",
    officialFrom: FROM,
    supersededAt: "2026-12-01T00:00:00Z",
  })(text).replace(
    "  const deepFreeze",
    `  VERSIONS["strength-2"] = {
    ...VERSIONS["strength-1"],
    id: "strength-2",
    percents: [35, 55, 70, 90, 100],
  };
  STATES["strength-2"] = {
    state: "official",
    officialFrom: "2026-12-01T00:00:00Z",
  };
  const deepFreeze`,
  );

// ---- Données ----------------------------------------------------------------
// Homme de 28 ans, 70 kg. Squat : Or 121,5 kg, Elite 147,5, Champion 173,5,
// Chad 225,5 ; inhabituel dès 277,5, à vérifier dès 348, impossible dès 355,5.
const DAY = inDays(-10);
const fact = (values) => ({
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
const lift = (event, load_kg, values = {}) =>
  fact({
    discipline: "strength",
    event,
    load_kg,
    body_weight_kg: 70,
    ...values,
    conditions: {
      rules: 1,
      reps: 1,
      bar: "straight",
      gear: "raw",
      fullRange: true,
      assisted: false,
      ...values.conditions,
    },
  });
const run = (event, seconds, values = {}) =>
  fact({
    discipline: "running",
    event,
    seconds,
    ...values,
    conditions: {
      rules: 1,
      surface: "road",
      fullDistance: true,
      elapsedTime: true,
      downhill: false,
      ...values.conditions,
    },
  });
const choice = (kind, value, values = {}) => ({
  kind,
  discipline: null,
  performance_id: null,
  value,
  ...values,
});
const SBD = [lift("squat", 150), lift("bench", 100), lift("deadlift", 180)];

const view = (page) => page.locator("[data-ranking-view]");
const card = (page, discipline) =>
  page.locator(`[data-ranking-card="${discipline}"]`);
const block = (page, event) => page.locator(`[data-ranking-event="${event}"]`);
const dialog = (page) => page.getByRole("dialog");
const load = (page) => page.evaluate(() => window.LuxaRankingStore.load());
const add = (page, gesture) =>
  page.evaluate((rows) => window.LuxaRankingStore.add(rows), gesture);

// Panne simulée : la synchronisation l'écrit dans la console, c'est attendu.
const allowSyncErrors = (page) =>
  page.addInitScript(() => {
    const original = console.error;
    console.error = (...args) => {
      if (!String(args[0]).startsWith("Synchronisation LUXA FIT"))
        original(...args);
    };
  });

async function open(page, hash = "", options) {
  await useRankings(page, options);
  await page.goto(`/classements.html${hash}`);
  await expect(page.locator('html[data-account="member"]')).toBeAttached();
  await expect(view(page)).not.toContainText("Chargement");
}
// Catégorie, distances et versions suivies, puis les performances.
async function seed(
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
const validated = (page) =>
  expect
    .poll(() =>
      page.evaluate(() => {
        const { performances } = window.LuxaRankingView.read();
        return performances.every((entry) => entry.isCovered);
      }),
    )
    .toBe(true);

// Remplit la fenêtre d'ajout ; tout est facultatif sauf le résultat.
async function fill(page, { load, time, age = 28, weight = 70, no = [] }) {
  const form = dialog(page);
  if (load !== undefined) await form.getByLabel(/^Charge/).fill(String(load));
  if (time) await selectDuration(form, "Temps total, pauses comprises", time);
  await form.getByLabel("Âge ce jour-là").fill(String(age));
  if (!time) await form.getByLabel("Poids ce jour-là").fill(String(weight));
  for (const question of await form.locator(".ranking-condition").all()) {
    const name = await question.locator("legend").textContent();
    if (name === "Où as-tu couru ?") await question.getByLabel("Route").check();
    else
      await question
        .getByLabel(no.some((text) => name.includes(text)) ? "Non" : "Oui")
        .check();
  }
}
const submit = (page) =>
  dialog(page)
    .getByRole("button", { name: "Enregistrer", exact: true })
    .click();

// ---- Première visite ----------------------------------------------------------
test.describe("Première visite", () => {
  test("rien n'est choisi d'avance, et la catégorie est demandée", async ({
    page,
  }) => {
    await open(page);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(
      "Où en es-tu vraiment ?",
    );
    await expect(view(page).locator("input:checked")).toHaveCount(0);
    await expect(view(page).locator(".ranking-ladder li")).toHaveText([
      "Bronze",
      "Argent",
      "Or",
      "Elite",
      "Champion",
      "Chad",
    ]);

    await page.getByRole("button", { name: "Ajouter une performance" }).click();
    await expect(dialog(page)).toHaveCount(0);
    await expect(
      view(page).getByText("Choisis une catégorie pour commencer."),
    ).toBeVisible();
    await expect(page.getByLabel("Femme")).toBeFocused();
    expect((await load(page)).choices).toEqual([]);
  });

  test("premier squat : catégorie, saisie, résultat validé, puis vue d'ensemble", async ({
    page,
  }) => {
    await open(page);
    await page.getByLabel("Homme").check();
    await page.getByLabel("5 km", { exact: true }).check();
    await page.getByRole("button", { name: "Ajouter une performance" }).click();
    await fill(page, { load: 150 });
    const preview = dialog(page).getByRole("region", { name: "Aperçu" });
    await expect(preview).toContainText(
      "Aperçu, seuils encore en vérification",
    );
    await expect(preview).toContainText("Elite");
    await expect(preview).toContainText("vers Champion (173,5 kg)");
    await submit(page);

    await expect(dialog(page)).toContainText("Résultat validé, rang indicatif");
    await expect(page.locator("[data-ranking-status]")).toHaveText(
      "Squat : Elite. Résultat validé.",
    );
    const { performances, choices } = await load(page);
    expect(choices.map(({ kind }) => kind)).toEqual([
      "category",
      "distances",
      "version",
    ]);
    expect(performances).toHaveLength(1);
    expect(performances[0]).toMatchObject({
      ...lift("squat", 150),
      performed_on: inDays(0),
    });

    await dialog(page).getByRole("button", { name: "Fermer" }).last().click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(
      "Mes classements",
    );
    await expect(view(page).locator("[data-ranking-card] h2")).toHaveText([
      "Force SBD",
      "Course",
      "HYROX",
    ]);
    await expect(card(page, "strength")).toContainText(
      "Provisoire : 1 mouvement sur 3. Il manque ton bench et ton deadlift, la tendance peut changer.",
    );
    await expect(card(page, "running")).toContainText("Non évalué");
    await expect(view(page)).toContainText(
      "Tes classements comparent tes performances. Tes niveaux d'entraînement règlent tes programmes. Ils peuvent être différents.",
    );
  });

  test("nouvel appareil : pas de première visite avant la lecture du compte", async ({
    page,
  }) => {
    await page.addInitScript(() => {
      const reading = new Promise((resolve) => (window.__endReading = resolve));
      window.__fakeSupabaseBeforeAnswer = (table) =>
        table.startsWith("ranking_") ? reading : null;
    });
    await useRankings(page);
    await page.goto("/classements.html");
    await expect(view(page)).toContainText("Chargement de tes classements…");
    await expect(page.getByLabel("Homme")).toHaveCount(0);
    await page.evaluate(() => window.__endReading());
    await expect(page.getByLabel("Homme")).toBeVisible();
  });

  test("compte illisible : message, puis nouvel essai", async ({ page }) => {
    await allowSyncErrors(page);
    await page.addInitScript(() => {
      const fail = "Failed to fetch";
      window.__fakeSupabaseFail = Object.fromEntries(
        ["profiles", "ranking_performances", "ranking_choices"].map((name) => [
          name,
          fail,
        ]),
      );
    });
    await open(page);
    await expect(view(page)).toContainText(
      "Tes classements n'ont pas pu être lus.",
    );
    await page.evaluate(() => (window.__fakeSupabaseFail = null));
    await page.getByRole("button", { name: "Réessayer" }).click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(
      "Où en es-tu vraiment ?",
    );
  });
});

// ---- Ajouter --------------------------------------------------------------------
test.describe("Ajouter une performance", () => {
  test("course : marathon de plus de 9 h, distance pas encore comptée", async ({
    page,
  }) => {
    await open(page);
    await seed(page, [], { distances: ["fiveKm"] });
    await page.getByRole("button", { name: "Ajouter une performance" }).click();
    await dialog(page).getByLabel("Course").check();
    await expect(
      dialog(page).getByLabel("5 km", { exact: true }),
    ).toBeChecked();
    await dialog(page).getByLabel("Marathon", { exact: true }).check();
    await fill(page, { time: "10:12:05" });
    await submit(page);
    await expect(dialog(page)).toContainText(
      "Le marathon ne compte pas encore dans ton rang de course.",
    );
    expect((await load(page)).performances[0]).toMatchObject({
      ...run("marathon", 36725),
      performed_on: inDays(0),
    });
    await dialog(page)
      .getByRole("button", { name: "Compter cette distance" })
      .click();
    await expect(dialog(page)).not.toContainText("ne compte pas encore");
    const { choices } = await load(page);
    expect(choices.findLast(({ kind }) => kind === "distances").value).toEqual({
      events: ["fiveKm", "marathon"],
    });
  });

  test("saisie incomplète : chaque erreur sous son champ, rien n'est effacé", async ({
    page,
  }) => {
    await open(page);
    await seed(page);
    await page.getByRole("button", { name: "Ajouter une performance" }).click();
    const form = dialog(page);
    await form.getByLabel(/^Charge/).fill("150.3");
    await form.getByLabel("Date").fill(inDays(1));
    await form.getByLabel("Poids ce jour-là").fill("12");
    await submit(page);
    for (const text of [
      "Entre une charge jusqu'à 1 000 kg, au demi-kilo près (172 ou 172,5).",
      "La date ne peut pas être dans le futur.",
      "Entre un âge entre 14 et 99 ans.",
      "Entre un poids entre 30 et 300 kg, au dixième près.",
    ])
      await expect(form.getByText(text)).toBeVisible();
    await expect(form.getByText("Choisis une réponse.")).toHaveCount(3);
    const field = form.getByLabel(/^Charge/);
    await expect(field).toBeFocused();
    await expect(field).toHaveAttribute("aria-invalid", "true");
    await expect(field).toHaveValue("150.3");
    await expect(field).toHaveAccessibleDescription(/au demi-kilo près/);
    expect((await load(page)).performances).toEqual([]);
  });

  test("âge et poids : repris du profil et de la pesée du jour, jamais devinés", async ({
    page,
  }) => {
    await seedStorage(page, {
      "luxa-fit-profile-v1": {
        sex: "homme",
        birthDate: "1998-06-15",
        age: 28,
        weight: 71.24,
        height: 180,
        goal: "muscle",
        experience: "intermediaire",
        days: 4,
        duration: 60,
        equipment: "salle",
        priority: "aucun",
        limitations: [],
      },
    });
    await open(page);
    await seed(page);
    const profile = await page.evaluate(() => window.LuxaAthleteProfile.load());
    expect(profile.saved).toBe(true);
    await page.getByRole("button", { name: "Ajouter une performance" }).click();
    const form = dialog(page);
    await expect(form.getByLabel("Poids ce jour-là")).toHaveValue("71.2");
    await expect(form).toContainText(
      "Repris de ton profil, car la date est aujourd'hui.",
    );
    // Avant l'anniversaire : un an de moins. Poids inconnu : champ vide.
    await form.getByLabel("Date").fill("2025-06-14");
    await expect(form.getByLabel("Âge ce jour-là")).toHaveValue("26");
    await expect(form.getByLabel("Poids ce jour-là")).toHaveValue("");
    // Une valeur tapée reste quand la date change.
    await form.getByLabel("Poids ce jour-là").fill("69");
    await form.getByLabel("Date").fill("2025-06-15");
    await expect(form.getByLabel("Âge ce jour-là")).toHaveValue("27");
    await expect(form.getByLabel("Poids ce jour-là")).toHaveValue("69");
    await form.getByLabel("Âge ce jour-là").fill("30");
    await form.getByLabel("Date").fill("2025-06-14");
    await expect(form.getByLabel("Âge ce jour-là")).toHaveValue("30");
  });

  test("progression arrondie vers le bas", async ({ page }) => {
    await open(page);
    await seed(page);
    await page.getByRole("button", { name: "Ajouter une performance" }).click();
    await fill(page, { load: 110 });
    // Calcul à la main, sans le moteur : à 28 ans et 70 kg, la référence du squat
    // est de 173,24 kg. 110 kg en font 63,50 %, soit 56,65 % du chemin entre
    // Argent (55 %) et Or (70 %).
    await expect(
      dialog(page).getByRole("region", { name: "Aperçu" }),
    ).toContainText("56 % vers Or");
  });

  test("conditions non respectées : enregistrée sans rang, avec la raison", async ({
    page,
  }) => {
    await open(page, "#force");
    await seed(page);
    await page.getByRole("button", { name: "Ajouter mon deadlift" }).click();
    await expect(dialog(page).getByLabel("Deadlift")).toBeChecked();
    await fill(page, { load: 200, no: ["matériel"] });
    await expect(
      dialog(page).getByRole("region", { name: "Aperçu" }),
    ).toContainText("Gardée sans rang");
    await submit(page);
    await expect(dialog(page)).toContainText(
      "Enregistré sans rang : le deadlift avec sangles n'est pas classé.",
    );
    await dialog(page).getByRole("button", { name: "Fermer" }).last().click();
    await expect(block(page, "deadlift")).toContainText(
      "Tes performances sont gardées, mais aucune ne peut être classée.",
    );
  });

  test("performance inhabituelle : corriger, décider plus tard, puis confirmer", async ({
    page,
  }) => {
    await open(page);
    await seed(page);
    await page.getByRole("button", { name: "Ajouter une performance" }).click();
    await fill(page, { load: 280 });
    await submit(page);
    const form = dialog(page);
    await expect(form.getByRole("heading")).toHaveText("Vérifie ta saisie");
    await expect(form).toContainText(
      "Cette performance est très élevée. Elle est peut-être exacte : relis-la avant de l'enregistrer.",
    );
    // Corriger ramène à la saisie, intacte.
    await form.getByRole("button", { name: "Corriger" }).click();
    await expect(form.getByLabel(/^Charge/)).toHaveValue("280");
    await submit(page);
    await form.getByRole("button", { name: "Décider plus tard" }).click();
    await expect(form).toContainText(
      "À confirmer : relis cette performance pour qu'elle compte.",
    );
    await form.getByRole("button", { name: "Fermer" }).last().click();
    await validated(page);
    await expect(card(page, "strength")).toContainText("Non évalué");

    await page.getByRole("button", { name: "Relire mon squat" }).click();
    await form
      .getByRole("button", { name: "Confirmer cette performance" })
      .click();
    await expect(form).toHaveCount(0);
    await expect(
      card(page, "strength").locator(".ranking-events li").first(),
    ).toContainText("280 kg");
    const { performances, choices } = await load(page);
    expect(choices.at(-1)).toMatchObject({
      kind: "confirmation",
      performance_id: performances[0].id,
      value: { alerts: ["reference"], settings: "alerts-1" },
    });
  });

  for (const [load_kg, preview, message] of [
    [
      350,
      "Au-delà du record du monde : elle sera enregistrée, sans rang tant qu'elle n'est pas vérifiée.",
      "Au-delà du record du monde : enregistrée, sans rang tant qu'elle n'est pas vérifiée.",
    ],
    [
      400,
      "Ce résultat dépasse la limite possible : il sera enregistré sans rang.",
      "Enregistré sans rang : ce résultat dépasse la limite possible. Vérifie ta saisie.",
    ],
  ])
    test(`squat à ${load_kg} kg : aucune confirmation ne donne un rang`, async ({
      page,
    }) => {
      await open(page);
      await seed(page);
      await page
        .getByRole("button", { name: "Ajouter une performance" })
        .click();
      await fill(page, { load: load_kg });
      await submit(page);
      const form = dialog(page);
      await expect(form).toContainText(preview);
      await expect(
        form.getByRole("button", { name: "Confirmer cette performance" }),
      ).toHaveCount(0);
      await form.getByRole("button", { name: "Enregistrer sans rang" }).click();
      await expect(form).toContainText(message);
      await form.getByRole("button", { name: "Fermer" }).last().click();
      await validated(page);
      await expect(card(page, "strength")).toContainText("Non évalué");
    });

  test("records du Dashboard : repris un par un, complétés par le membre", async ({
    page,
  }) => {
    await seedStorage(page, {
      "luxa-fit-performance-v1": { squat: 150, fiveKm: "21:50" },
    });
    await open(page);
    await page.getByLabel("Homme").check();
    await page.getByRole("button", { name: "Partir de mes records" }).click();
    const list = dialog(page).getByRole("listitem");
    await expect(list).toHaveCount(2);
    await expect(list.first()).toContainText("Squat · 150 kg");
    await expect(list.first()).toContainText("poids du jour et conditions");
    // Rien n'est ajouté tant que le membre n'a pas complété.
    expect((await load(page)).performances).toEqual([]);
    await list.first().getByRole("button").click();
    await expect(dialog(page).getByLabel(/^Charge/)).toHaveValue("150");
    if (!(await dialog(page).getByLabel("Date").inputValue()))
      await dialog(page).getByLabel("Date").fill(DAY);
    await fill(page, {});
    await submit(page);
    await expect(dialog(page)).toContainText("Résultat validé");
    await dialog(page).getByRole("button", { name: "Fermer" }).last().click();
    await page.getByRole("button", { name: "Partir de mes records" }).click();
    await expect(list.first()).toContainText("Déjà dans tes classements.");
    await expect(list.first().getByRole("button")).toHaveCount(0);
  });

  test("double refusé, et espace plein signalé sans perdre la saisie", async ({
    page,
  }) => {
    await open(page);
    await seed(page, [lift("squat", 150, { performed_on: inDays(0) })]);
    await page.getByRole("button", { name: "Ajouter une performance" }).click();
    await fill(page, { load: 150 });
    await submit(page);
    await expect(dialog(page)).toContainText(
      "Tu as déjà enregistré cette performance.",
    );
    await dialog(page)
      .getByLabel(/^Charge/)
      .fill("152.5");
    await page.evaluate(() => {
      Storage.prototype.setItem = () => {
        throw new DOMException("plein", "QuotaExceededError");
      };
    });
    await submit(page);
    await expect(dialog(page)).toContainText(
      "Rien n'a été enregistré : l'espace de ce navigateur est plein ou bloqué.",
    );
    await expect(dialog(page).getByLabel(/^Charge/)).toHaveValue("152.5");
  });
});

// ---- Corriger, retirer, changer --------------------------------------------------
test.describe("Mes performances", () => {
  const openRow = async (page, event, index = 0) => {
    await block(page, event).locator(".ranking-performances > summary").click();
    const row = block(page, event).locator(".ranking-performance").nth(index);
    await row.locator("summary").click();
    return row;
  };

  test("corriger garde l'ancienne ligne, retirée, et l'historique dit pourquoi", async ({
    page,
  }) => {
    await open(page, "#force");
    await seed(page, [lift("squat", 150)]);
    const row = await openRow(page, "squat");
    await expect(row).toContainText("Résultat validé.");
    await expect(row).toContainText("version 1, en cours de vérification");
    await row.getByRole("button", { name: "Corriger" }).click();
    await submit(page);
    await expect(dialog(page)).toContainText("Rien n'a changé.");
    await dialog(page)
      .getByLabel(/^Charge/)
      .fill("130");
    await submit(page);
    await expect(dialog(page).getByRole("heading")).toHaveText(
      "Performance corrigée",
    );
    await expect(dialog(page)).toContainText("Résultat validé");
    await dialog(page).getByRole("button", { name: "Fermer" }).last().click();

    await expect(block(page, "squat")).toContainText("130 kg à 70 kg");
    const old = block(page, "squat").locator(".is-withdrawn");
    await expect(old.locator("summary")).toContainText("Retirée");
    await expect(old).toContainText(
      "Retirée : tu l'as corrigée. Elle ne compte plus.",
    );
    await page.goto("/classements.html#historique");
    const first = view(page).locator(".ranking-history li").first();
    await expect(first).toContainText("Squat : Elite → Or");
    await expect(first).toContainText("Performance corrigée");
  });

  test("retirer : confirmation, puis la performance ne compte plus", async ({
    page,
  }) => {
    await open(page, "#force");
    await seed(page, [lift("squat", 150)]);
    const row = await openRow(page, "squat");
    await row.getByRole("button", { name: "Retirer" }).click();
    await dialog(page).getByRole("button", { name: "Annuler" }).click();
    await expect(block(page, "squat")).toContainText("Elite");
    await row.getByRole("button", { name: "Retirer" }).click();
    await dialog(page)
      .getByRole("button", { name: "Retirer", exact: true })
      .click();
    await expect(row.locator("summary")).toContainText("Retirée");
    await expect(row).toContainText("Retirée : elle ne compte plus.");
    await expect(
      block(page, "squat").locator(".ranking-summary"),
    ).toContainText("Non évalué");
  });

  test("changer de catégorie : effet annoncé, rien n'est effacé, retour possible", async ({
    page,
  }) => {
    await open(page);
    await seed(page, SBD);
    await page.getByRole("button", { name: "Changer de catégorie" }).click();
    await expect(dialog(page)).toContainText(
      "Tes 3 performances enregistrées dans la catégorie Homme restent visibles, mais ne compteront plus dans ton classement actuel. Tu pourras revenir en arrière. Rien n'est effacé.",
    );
    await dialog(page).getByRole("button", { name: "Passer à Femme" }).click();
    await expect(view(page)).toContainText("Catégorie de référence : Femme");
    await expect(card(page, "strength")).toContainText("Non évalué");
    expect((await load(page)).performances).toHaveLength(3);
    await page.goto("/classements.html#force");
    const row = await openRow(page, "squat");
    await expect(row).toContainText(
      "Ne compte pas : enregistrée dans l'autre catégorie de référence.",
    );
    await page.goto("/classements.html#historique");
    await expect(
      view(page).locator(".ranking-history li").first(),
    ).toContainText(
      "Catégorie de référence changée · 3 performances ne comptent plus",
    );
    await page.goto("/classements.html");
    await page.getByRole("button", { name: "Changer de catégorie" }).click();
    await dialog(page).getByRole("button", { name: "Passer à Homme" }).click();
    await expect(card(page, "strength")).toContainText("Elite");
  });

  test("distances : au moins une, et les autres temps sont gardés", async ({
    page,
  }) => {
    await open(page, "#course");
    await seed(page, [run("fiveKm", 1310), run("tenKm", 3600)], {
      distances: ["fiveKm", "tenKm"],
    });
    await expect(view(page)).toContainText("Sur 5 km et 10 km");
    await page.getByRole("button", { name: "Choisir mes distances" }).click();
    await dialog(page).getByLabel("5 km", { exact: true }).uncheck();
    await dialog(page).getByLabel("10 km").uncheck();
    await dialog(page).getByRole("button", { name: "Enregistrer" }).click();
    await expect(dialog(page)).toContainText("Choisis au moins une distance.");
    await dialog(page).getByLabel("5 km", { exact: true }).check();
    await dialog(page).getByRole("button", { name: "Enregistrer" }).click();
    await expect(view(page)).toContainText("Sur 5 km");
    await expect(block(page, "tenKm")).toContainText("Ne compte pas");
    await expect(block(page, "tenKm")).toContainText("1:00:00");
  });

  test("preuve : du HTML ou « javascript: » reste du texte, https devient un lien", async ({
    page,
  }) => {
    const html = '<img src=x onerror="document.title=1">';
    const script = "javascript:alert(1)";
    const safe = "https://example.com/video?a=1&b=2";
    await open(page, "#force");
    await seed(page, [
      lift("squat", 150, { proof: html }),
      lift("squat", 140, { proof: script }),
      lift("squat", 130, { proof: safe }),
    ]);
    const list = block(page, "squat");
    await list.locator(".ranking-performances > summary").click();
    for (const summary of await list
      .locator(".ranking-performance > summary")
      .all())
      await summary.click();
    await expect(list.getByText(html)).toBeVisible();
    await expect(list.getByText(script)).toBeVisible();
    await expect(list.locator("img")).toHaveCount(0);
    const links = list.locator(".ranking-facts a");
    await expect(links).toHaveCount(1);
    await expect(links).toHaveAttribute("href", safe);
    await expect(links).toHaveAttribute("rel", "noopener noreferrer");
  });
});

// ---- Badges ----------------------------------------------------------------------
test.describe("Badges : un rang définitif seulement quand tout est réuni", () => {
  const badge = (page) =>
    card(page, "strength").locator(".ranking-summary .ranking-badge");
  const tag = (page) => card(page, "strength").locator(".ranking-tag");

  test("tout est réuni : badge plein", async ({ page }) => {
    await open(page, "", { reference: OFFICIAL });
    await seed(page, SBD);
    await expect(badge(page)).toHaveClass(/is-definitif/);
    await expect(tag(page)).toHaveText("Rang définitif");
    await expect(view(page)).not.toContainText("Pourquoi « indicatif » ?");
    await page.goto("/classements.html#historique");
    await expect(view(page)).toContainText(
      "Meilleur rang définitif atteint en Force SBD : Elite · seuils version 1",
    );
  });

  for (const [name, options, performances, kind, text] of [
    ["seuils candidats", undefined, SBD, "indicatif", "Rang indicatif"],
    [
      "un mouvement manque",
      { reference: OFFICIAL },
      SBD.slice(0, 2),
      "tendance",
      "Tendance",
    ],
    [
      "un seuil à confirmer",
      { reference: OFFICIAL },
      // Deadlift Or à 70 kg : seuil à confirmer en K-1.
      [...SBD.slice(0, 2), lift("deadlift", 150)],
      "indicatif",
      "Rang indicatif",
    ],
  ])
    test(`${name} : ${text}`, async ({ page }) => {
      await open(page, "", options);
      await seed(page, performances);
      await expect(badge(page)).toHaveClass(new RegExp(`is-${kind}`));
      await expect(tag(page)).toHaveText(text);
      await expect(page.locator(".is-definitif")).toHaveCount(0);
    });

  test("calcul du serveur absent : en attente, puis définitif", async ({
    page,
  }) => {
    await open(page, "", { reference: OFFICIAL });
    await seed(page);
    await page.evaluate(() => {
      window.__validate = window.__fakeFunctions["ranking-validate"];
      window.__fakeFunctions["ranking-validate"] = () => ({
        status: 503,
        code: "unavailable",
      });
    });
    await add(page, { performances: SBD });
    await expect(tag(page)).toHaveText("En attente de validation");
    await expect(badge(page)).toHaveClass(/is-attente/);
    await expect(card(page, "strength")).toContainText(
      "Validation impossible pour l'instant. Ta performance est gardée.",
    );
    await expect(page.locator(".is-definitif")).toHaveCount(0);
    await page.evaluate(async () => {
      window.__fakeFunctions["ranking-validate"] = window.__validate;
      await window.LuxaAccount.syncNow();
    });
    await expect(badge(page)).toHaveClass(/is-definitif/);
  });

  test("Chad à un seul mouvement : jamais affiché en tendance", async ({
    page,
  }) => {
    await open(page);
    await seed(page, [lift("squat", 230)]);
    const summary = card(page, "strength").locator(".ranking-summary");
    await expect(tag(page)).toHaveText("Tendance");
    await expect(summary).not.toContainText("Chad");
    await expect(summary.locator(".rank-chad")).toHaveCount(0);
  });

  test("montée d'un rang définitif : animée une fois, jamais en mouvement réduit", async ({
    page,
  }) => {
    await open(page, "", { reference: OFFICIAL });
    await seed(page, [
      lift("squat", 125),
      lift("bench", 80),
      lift("deadlift", 176),
    ]);
    await expect(badge(page)).toHaveClass(/rank-or/);
    for (const [event, load_kg] of [
      ["squat", 150],
      ["bench", 100],
    ]) {
      await expect(badge(page)).not.toHaveClass(/is-leveling-up/);
      await page
        .getByRole("button", { name: "Ajouter une performance" })
        .click();
      await dialog(page)
        .getByLabel(event === "squat" ? "Squat" : "Bench")
        .check();
      await fill(page, { load: load_kg });
      await submit(page);
      const confirm = dialog(page).getByRole("button", {
        name: "Confirmer cette performance",
      });
      await expect(dialog(page).getByRole("heading")).toHaveText(
        /Vérifie ta saisie|Performance enregistrée/,
      );
      if (await confirm.isVisible()) await confirm.click();
      await expect(dialog(page)).toContainText("Résultat validé");
      await dialog(page).getByRole("button", { name: "Fermer" }).last().click();
    }
    await expect(badge(page)).toHaveClass(/is-leveling-up/);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await expect(badge(page)).toHaveCSS("animation-name", "none");
  });

  test("HYROX : aucun rang, et la raison", async ({ page }) => {
    await open(page);
    await seed(page, SBD);
    await expect(card(page, "hyrox")).toContainText("Référentiel indisponible");
    await expect(card(page, "hyrox").locator('[class*=" rank-"]')).toHaveCount(
      0,
    );
    await page
      .getByRole("link", { name: "Pourquoi HYROX n'a pas encore de rang" })
      .click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("HYROX");
    await expect(page.getByRole("heading", { level: 1 })).toBeFocused();
  });
});

// ---- Seuils et nouvelle version -----------------------------------------------------
test.describe("Seuils", () => {
  test("six seuils pour ma situation, modifiables sans rien enregistrer", async ({
    page,
  }) => {
    await open(page, "#seuils");
    await seed(page);
    const before = await load(page);
    await page.getByLabel("Âge (ans)").fill("28");
    await page.getByLabel("Poids (kg)").fill("70");
    const groups = await view(page)
      .locator("optgroup")
      .evaluateAll((nodes) => nodes.map(({ label }) => label));
    expect(groups).toEqual(["Force SBD", "Course"]);
    const rows = view(page).locator(".ranking-scale tbody tr");
    await expect(rows).toHaveText([
      /Bronze\s*61 kg\s*Confirmé/,
      /Argent\s*95,5 kg/,
      /Or\s*121,5 kg/,
      /Elite\s*147,5 kg/,
      /Champion\s*173,5 kg/,
      /Chad\s*225,5 kg/,
    ]);
    const scale = view(page).locator(".ranking-scale");
    for (const [age, weight, text] of [
      ["68", "70", "Provisoire : nous avons moins de résultats"],
      ["28", "142", "À confirmer : nous manquons de données fiables"],
      ["28", "40", "Pas encore de référentiel fiable pour ce poids de corps."],
      ["80", "70", "Pas encore de référentiel fiable pour cet âge."],
      ["16", "70", "Les classements commencent à 18 ans."],
      ["", "70", "Entre un âge entier."],
    ]) {
      await page.getByLabel("Âge (ans)").fill(age);
      await page.getByLabel("Poids (kg)").fill(weight);
      await expect(scale).toContainText(text);
    }
    await page.getByLabel("Épreuve").selectOption("fiveKm");
    await expect(page.getByLabel("Poids (kg)")).toBeHidden();
    await page.getByLabel("Âge (ans)").fill("28");
    await expect(rows.nth(2)).toHaveText(/Or\s*25:38/);
    await expect(view(page)).toContainText(
      "Ce ne sont pas des normes officielles.",
    );
    expect(await load(page)).toEqual(before);
  });

  test("nouvelle version : comparée, remise à plus tard, puis appliquée", async ({
    page,
  }) => {
    // Seuils version 1 choisis en novembre, remplacés le 1er décembre.
    const at = "2026-11-01T10:00:00.000000+00:00";
    const sent = (row) => ({
      user_id: "member-1",
      id: crypto.randomUUID(),
      ...row,
      noted_at: at,
      recorded_at: at,
    });
    const store = {
      ranking_choices: [
        choice("category", { category: "homme" }),
        choice(
          "version",
          { version: "strength-1", state: "official" },
          { discipline: "strength" },
        ),
      ].map(sent),
      ranking_performances: SBD.map((row) => ({
        ...row,
        performed_on: "2026-10-20",
      })).map(sent),
    };
    await page.addInitScript((tables) => {
      const fake = window.__fakeSupabaseTables;
      if (!fake.ranking_choices) Object.assign(fake, tables);
    }, store);
    await open(page, "", { reference: SECOND_VERSION });
    await validated(page);
    await expect(card(page, "strength")).toContainText("Rang définitif");
    const box = page.getByRole("heading", {
      name: "De nouveaux seuils Force SBD sont disponibles (version 2)",
    });
    await expect(box).toBeVisible();
    await expect(page.locator(".ranking-version tbody tr")).toHaveText([
      /Squat\s*Elite\s*Or/,
      /Bench\s*Elite\s*Or/,
      /Deadlift\s*Elite\s*Or/,
      /Global\s*Elite\s*Or/,
    ]);
    await page.getByRole("button", { name: "Plus tard" }).click();
    await expect(box).toHaveCount(0);
    await expect(card(page, "strength")).toContainText("Elite");

    await page.reload();
    await page
      .getByRole("button", { name: "Appliquer les nouveaux seuils" })
      .click();
    await expect(box).toHaveCount(0);
    await expect(card(page, "strength")).toContainText("Or");
    await page.goto("/classements.html#historique");
    await expect(
      view(page).locator(".ranking-history li").first(),
    ).toContainText("Nouveaux seuils appliqués");
    await expect(view(page)).toContainText(
      "Meilleur rang définitif atteint en Force SBD : Elite · seuils version 1",
    );
  });
});

// ---- Messages d'état --------------------------------------------------------------
test.describe("États du compte et de l'appareil", () => {
  test("hors ligne : gardé sur l'appareil, puis validé au retour du réseau", async ({
    page,
  }) => {
    await open(page, "#force");
    await seed(page);
    await page.evaluate(
      () =>
        (window.__fakeSupabaseFail = {
          ranking_performances: "Failed to fetch",
          ranking_choices: "Failed to fetch",
          ranking_results: "Failed to fetch",
        }),
    );
    await add(page, { performances: [lift("squat", 150)] });
    await expect(block(page, "squat")).toContainText(
      "En attente de validation",
    );
    await block(page, "squat").locator("summary").first().click();
    await block(page, "squat").locator("summary").nth(1).click();
    await expect(block(page, "squat")).toContainText(
      "Gardé sur cet appareil, pas encore dans ton compte.",
    );
    await page.evaluate(async () => {
      window.__fakeSupabaseFail = null;
      await window.LuxaAccount.syncNow();
    });
    // Le détail ouvert le reste pendant la mise à jour.
    await expect(block(page, "squat")).toContainText("Résultat validé.");
  });

  test("aperçu différent du résultat validé : signalé", async ({ page }) => {
    await open(page);
    await seed(page);
    await page.evaluate(() => {
      const validate = window.__fakeFunctions["ranking-validate"];
      window.__fakeFunctions["ranking-validate"] = () => {
        const answer = validate();
        for (const step of answer.data.results)
          for (const entry of step.assessments)
            Object.assign(entry, { rank: "or", level: 3.9 });
        const rows = window.__fakeSupabaseTables.ranking_results;
        rows.splice(
          -answer.data.results.length,
          Infinity,
          ...answer.data.results,
        );
        return answer;
      };
    });
    await page.getByRole("button", { name: "Ajouter une performance" }).click();
    await fill(page, { load: 150 });
    await submit(page);
    await expect(page.locator("[data-ranking-status]")).toHaveText(
      "Résultat recalculé : ton rang validé est Or.",
    );
    await expect(page.locator("[data-ranking-notices]")).toContainText(
      "Squat : Résultat recalculé : ton rang validé est Or.",
    );
  });

  test("copie écrite par un site plus récent : aucun rang, page à actualiser", async ({
    page,
  }) => {
    await open(page);
    await seed(page, SBD);
    await page.evaluate(() => {
      const key = "luxa-fit-rankings-v1";
      const copy = JSON.parse(localStorage.getItem(key));
      localStorage.setItem(key, JSON.stringify({ ...copy, format: 99 }));
      window.dispatchEvent(new Event("storage"));
    });
    await expect(view(page)).toContainText(
      "Actualise la page pour voir ton classement validé.",
    );
    await expect(view(page).locator(".ranking-badge")).toHaveCount(0);
  });

  test("ligne refusée par le compte : expliquée, puis retirée de l'appareil", async ({
    page,
  }) => {
    await allowSyncErrors(page);
    await open(page, "#force");
    await seed(page);
    // Âge hors des bornes de la base : seule cette ligne est refusée.
    await add(page, { performances: [lift("squat", 150, { age: 120 })] });
    const notice = page.locator("[data-ranking-notices]");
    await expect(notice).toContainText(
      "Ton compte a refusé une performance (Squat).",
    );
    await block(page, "squat").locator("summary").first().click();
    await block(page, "squat").locator("summary").nth(1).click();
    await block(page, "squat")
      .getByRole("button", { name: "Retirer de cet appareil" })
      .click();
    await expect(notice).toBeEmpty();
    expect((await load(page)).performances).toEqual([]);
  });

  test("effacé depuis un autre appareil : signalé, puis effacé de celui-ci", async ({
    page,
  }) => {
    await allowSyncErrors(page);
    await open(page);
    await seed(page, SBD);
    await page.evaluate(async () => {
      for (const name of ["performances", "choices", "results"])
        window.__fakeSupabaseTables[`ranking_${name}`] = [];
      await window.LuxaAccount.syncNow();
    });
    const notice = page.locator("[data-ranking-notices]");
    await expect(notice).toContainText(
      "Tes classements ont été effacés de ton compte depuis un autre appareil.",
    );
    await page
      .getByRole("button", { name: "Effacer aussi cette copie" })
      .click();
    await expect(notice).toBeEmpty();
    const { performances, choices } = await load(page);
    expect([...performances, ...choices]).toEqual([]);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(
      "Où en es-tu vraiment ?",
    );
  });

  test("déconnexion : plus rien du membre dans la page", async ({ page }) => {
    await open(page);
    await seed(page, SBD);
    await expect(card(page, "strength")).toContainText("Elite");
    // Dans un autre onglet, par exemple : une fenêtre est restée ouverte.
    await page.getByRole("button", { name: "Ajouter une performance" }).click();
    await page.evaluate(() => window.LuxaAccount.signOut());
    await expect(dialog(page)).toHaveCount(0);
    await expect(page.locator('html[data-account="visitor"]')).toBeAttached();
    await expect(view(page)).toBeEmpty();
    await expect(page.locator("[data-ranking-actions]")).toBeEmpty();
    await expect(page.locator("[data-account-gate]")).toBeVisible();
  });
});

// ---- Accessibilité et petits écrans ---------------------------------------------------
const SCREENS = ["", "#course", "#force", "#hyrox", "#seuils", "#historique"];
const axe = async (page, name) => {
  const { violations } = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  expect(
    violations.map(({ id, nodes }) => `${id} : ${nodes[0].html}`),
    name,
  ).toEqual([]);
};
const overflow = (page) =>
  page.evaluate(async () => {
    await document.fonts.ready;
    const nodes = [
      document.documentElement,
      ...document.querySelectorAll("dialog[open]"),
    ];
    return nodes.map((node) => node.scrollWidth - node.clientWidth);
  });

test.describe("Accessibilité (axe-core)", () => {
  // Voir accessibility.spec.js : axe relit les feuilles de style par le réseau.
  test.use({ bypassCSP: true });

  test("aucune erreur sur chaque écran et dans chaque fenêtre", async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await open(page);
    await axe(page, "première visite");
    await seed(page, [...SBD, run("fiveKm", 1310)], { distances: ["fiveKm"] });
    for (const hash of SCREENS) {
      await page.goto(`/classements.html${hash}`);
      await expect(view(page)).not.toContainText("Chargement");
      for (const node of await view(page).locator("details > summary").all())
        if (await node.isVisible()) await node.click();
      await axe(page, hash || "vue d'ensemble");
    }
    await page.goto("/classements.html");
    for (const name of [
      "Changer de catégorie",
      "Partir de mes records",
      "Ajouter une performance",
    ]) {
      await page.getByRole("button", { name }).click();
      if (name.startsWith("Ajouter")) await submit(page);
      await axe(page, name);
      if (!name.startsWith("Ajouter")) await page.keyboard.press("Escape");
    }
    await fill(page, { load: 280 });
    await submit(page);
    await axe(page, "performance inhabituelle");
  });
});

test.describe("Petit écran", () => {
  test.use({ realFonts: true, viewport: { width: 320, height: 640 } });

  test("320 px : rien ne déborde, écrans et fenêtres", async ({ page }) => {
    await open(page);
    expect(await overflow(page)).toEqual([0]);
    await seed(page, [...SBD, run("marathon", 36725)], {
      distances: ["halfMarathon", "marathon"],
    });
    for (const hash of SCREENS) {
      await page.goto(`/classements.html${hash}`);
      await expect(view(page)).not.toContainText("Chargement");
      for (const node of await view(page).locator("details > summary").all())
        if (await node.isVisible()) await node.click();
      expect(await overflow(page), hash).toEqual([0]);
    }
    await page.goto("/classements.html");
    await page.getByRole("button", { name: "Ajouter une performance" }).click();
    expect(await overflow(page)).toEqual([0, 0]);
    await dialog(page).getByLabel("Course").check();
    await fill(page, { time: "10:12:05" });
    expect(await overflow(page)).toEqual([0, 0]);
  });
});

test.describe("Clavier et menu", () => {
  test("clavier : la fenêtre garde le focus, le rend, et protège la saisie", async ({
    page,
    isMobile,
  }) => {
    test.skip(isMobile, "Clavier physique");
    await open(page);
    await seed(page);
    const opener = page.getByRole("button", {
      name: "Ajouter une performance",
    });
    await opener.focus();
    await page.keyboard.press("Enter");
    const title = dialog(page).getByRole("heading");
    await expect(title).toBeFocused();
    // Sans saisie, Échap ferme tout de suite.
    await page.keyboard.press("Escape");
    await expect(dialog(page)).toHaveCount(0);
    await expect(opener).toBeFocused();

    await page.keyboard.press("Enter");
    await dialog(page)
      .getByLabel(/^Charge/)
      .focus();
    await page.keyboard.type("150");
    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");
    await expect(dialog(page)).toContainText(
      "Fermer sans enregistrer ? Ta saisie sera perdue.",
    );
    const keep = dialog(page).getByRole("button", {
      name: "Continuer la saisie",
    });
    await expect(keep).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(dialog(page).getByLabel(/^Charge/)).toHaveValue("150");
    // Les réponses se choisissent aux flèches.
    await dialog(page).getByLabel("Squat").focus();
    await page.keyboard.press("ArrowRight");
    await expect(dialog(page).getByLabel("Bench")).toBeChecked();
    await expect(dialog(page).getByLabel("Bench")).toBeFocused();
    await page.keyboard.press("Escape");
    await dialog(page)
      .getByRole("button", { name: "Fermer sans enregistrer" })
      .click();
    await expect(dialog(page)).toHaveCount(0);
    expect((await load(page)).performances).toEqual([]);
  });

  test("menu membre sur une ligne entre 761 et 960 px", async ({
    page,
    isMobile,
  }) => {
    test.skip(isMobile, "Menu de bureau");
    for (const width of [761, 860, 960]) {
      await page.setViewportSize({ width, height: 800 });
      await open(page);
      const tops = await page
        .locator(".header .nav a:visible")
        .evaluateAll((links) =>
          links.map((link) => Math.round(link.getBoundingClientRect().top)),
        );
      expect(tops).toHaveLength(5);
      expect(new Set(tops).size).toBe(1);
      expect(await overflow(page)).toEqual([0]);
    }
  });
});

test.describe("Visiteur", () => {
  test.use({ supabaseMode: "fake" });

  test("vitrine, sans aucune donnée ni classement", async ({ page }) => {
    await page.goto("/classements.html");
    await expect(page.locator("[data-account-gate]")).toBeVisible();
    await expect(view(page)).toBeHidden();
    await expect(view(page)).toBeEmpty();
  });
});
