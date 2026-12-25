import {
  test,
  expect,
  inDays,
  seedStorage,
  selectDuration,
} from "./fixtures.js";
import {
  DAY,
  fact,
  view,
  card,
  correctSex,
  block,
  dialog,
  load,
  add,
  open,
  openForm,
  seed,
  validated,
  submit,
  openRow,
  axe,
  overflow,
} from "./ranking-page-tools.js";

// « Classements », écran HYROX : des temps par station, jamais un rang, et
// rien de mélangé entre contextes, divisions, catégories ou matériels. Cas :
// docs/superpowers/specs/2026-12-21-classements/k7/README.md.
test.use({ supabaseMode: "member" });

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
const station = (event, seconds, values = {}) =>
  fact({
    discipline: "hyrox",
    event,
    seconds,
    context: "isolated",
    division: "open",
    ...values,
    conditions: {
      rules: 1,
      season: "2026/27",
      fullStation: true,
      ...values.conditions,
    },
  });
const SLED = {
  loadKg: 152,
  totalLoadKg: 152,
  surface: "turf",
  sledModel: "Rogue Dog Sled",
  lengthM: 12.5,
};
const RACE = { eventName: "HYROX Paris" };
const race = (event, seconds, values = {}) =>
  station(event, seconds, {
    context: "competition",
    ...values,
    conditions: { ...RACE, ...values.conditions },
  });

const tab = (page, name) => page.getByRole("tab", { name });
const division = (page, name) =>
  page.getByRole("group", { name: "Division" }).getByRole("button", { name });
const times = (page) => view(page).locator(".ranking-time");
const answer = (page, question, value) =>
  dialog(page)
    .getByRole("group", { name: question })
    .getByLabel(value, { exact: true })
    .check();
// Champ libre, ou liste des noms déjà écrits quand il y en a.
const raceName = (page) =>
  dialog(page)
    .getByRole("textbox", { name: "Compétition" })
    .or(dialog(page).getByRole("combobox", { name: "Compétition" }));
const close = (page) =>
  dialog(page).getByRole("button", { name: "Fermer" }).last().click();

// ---- Aucun rang ---------------------------------------------------------------
test.describe("Aucun rang", () => {
  test("ni sur la page, ni dans l'historique, ni dans le compte", async ({
    page,
  }) => {
    await open(page);
    // Des temps très rapides, partout.
    const fast = STATIONS.flatMap((event) =>
      ["open", "pro"].flatMap((name) => [
        station(event, 90, { division: name, conditions: SLED }),
        race(event, 95, { division: name, conditions: { loadKg: 50 } }),
      ]),
    );
    await seed(page, fast);
    await expect(card(page, "hyrox")).toContainText("Référentiel indisponible");
    await expect(card(page, "hyrox").locator(".ranking-events li")).toHaveText([
      /Tests isolés, Open\s*8 stations sur 8/,
      /Tests isolés, Pro\s*8 stations sur 8/,
      /Compétition, Open\s*8 stations sur 8/,
      /Compétition, Pro\s*8 stations sur 8/,
    ]);
    // Une couleur de rang est toujours une classe « rank-… ».
    const ranks = view(page).locator(
      ["bronze", "argent", "or", "elite", "champion", "chad"]
        .map((rank) => `.rank-${rank}`)
        .join(", "),
    );
    for (const hash of ["", "#hyrox", "#historique"]) {
      await page.goto(`/classements.html${hash}`);
      await expect(view(page)).not.toContainText("Chargement");
      await expect(ranks).toHaveCount(0);
    }
    const results = await page.evaluate(
      () => window.__fakeSupabaseTables.ranking_results,
    );
    const assessments = results.flatMap((step) => step.assessments);
    expect(assessments.length).toBeGreaterThanOrEqual(fast.length);
    for (const { rank, level, reasons } of assessments)
      expect({ rank, level, reasons }).toEqual({
        rank: null,
        level: null,
        reasons: ["no-reference"],
      });
  });

  test("premier temps : la page explique, et la station est proposée", async ({
    page,
  }) => {
    await open(page);
    await seed(page);
    await card(page, "hyrox")
      .getByRole("link", { name: "Pourquoi HYROX n'a pas encore de rang" })
      .click();
    await expect(view(page)).toContainText(
      "Nous n'avons pas encore de données assez fiables, et autorisées, pour classer chaque station.",
    );
    await expect(view(page).getByRole("listitem")).toHaveCount(8);
    await page
      .getByRole("button", { name: "Ajouter un temps : Rameur" })
      .click();
    await expect(dialog(page).getByLabel("Rameur")).toBeChecked();
    await expect(
      dialog(page).getByLabel("Test isolé", { exact: true }),
    ).toBeChecked();
    await expect(dialog(page).getByLabel("Homme Open")).toBeChecked();
  });

  test("sans catégorie : elle est demandée d'abord", async ({ page }) => {
    await open(page, "#hyrox");
    await expect(page.getByRole("tab")).toHaveCount(0);
    await page.getByRole("link", { name: "Choisir ma catégorie" }).click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(
      "Où en es-tu vraiment ?",
    );
  });
});

// ---- Rien de mélangé ------------------------------------------------------------
test.describe("Rien de mélangé", () => {
  test("contextes et divisions : chacun ses temps", async ({ page }) => {
    await open(page);
    await seed(page, [
      station("skiErg", 281),
      station("skiErg", 251, { division: "pro" }),
      race("skiErg", 292, { division: "pro" }),
      race("skiErg", 301),
    ]);
    await page.goto("/classements.html#hyrox");
    // L'écran s'ouvre sur le dernier temps ajouté.
    for (const [context, name, time] of [
      ["Compétition", "Homme Open", "5:01"],
      ["Compétition", "Homme Pro", "4:52"],
      ["Tests isolés", "Homme Pro", "4:11"],
      ["Tests isolés", "Homme Open", "4:41"],
    ]) {
      await tab(page, context).click();
      await division(page, name).click();
      await expect(tab(page, context)).toHaveAttribute("aria-selected", "true");
      await expect(division(page, name)).toHaveAttribute(
        "aria-pressed",
        "true",
      );
      await expect(times(page)).toHaveText([time]);
      await expect(block(page, "skiErg")).toContainText("Mes temps (1)");
      await expect(block(page, "skiErg")).toContainText(
        "Ajoute un deuxième temps dans les mêmes conditions pour voir ton évolution.",
      );
    }
  });

  test("sled : une série par charge, sol, modèle et longueur", async ({
    page,
  }) => {
    await open(page);
    await seed(page, [
      station("sledPush", 170, { performed_on: inDays(-60), conditions: SLED }),
      station("sledPush", 160, { performed_on: inDays(-30), conditions: SLED }),
      ...[
        { loadKg: 125, totalLoadKg: 125 },
        { surface: "carpet" },
        { sledModel: "Sled du club" },
        { lengthM: 25 },
      ].map((change, index) =>
        station("sledPush", 100 + index, {
          performed_on: inDays(-20 - index),
          conditions: { ...SLED, ...change },
        }),
      ),
    ]);
    await page.goto("/classements.html#hyrox");
    // Le matériel utilisé en dernier est en premier.
    await expect(times(page)).toHaveText([
      "1:40",
      "1:41",
      "1:42",
      "1:43",
      "2:40",
    ]);
    const chart = block(page, "sledPush").getByRole("figure");
    await expect(chart).toHaveCount(1);
    await expect(chart).toContainText("Évolution : Sled Push, 152 kg");
    await chart.locator("summary").click();
    await expect(chart.locator("tbody tr")).toHaveText([/2:40/, /2:50/]);
  });

  test("autre catégorie : visible, hors de l'évolution, même après un changement", async ({
    page,
  }) => {
    await open(page, "#hyrox");
    await seed(page, [
      station("row", 260, { category: "femme", performed_on: inDays(-20) }),
      station("row", 300),
    ]);
    await expect(times(page)).toHaveText(["5:00"]);
    const row = await openRow(page, "row", 1);
    await expect(row).toContainText("Autre catégorie");
    await expect(row).toContainText(
      "Ne compte pas : enregistrée dans l'autre catégorie de référence.",
    );
    // Changer de catégorie échange les deux, sans rien effacer.
    await page.goto("/classements.html");
    await correctSex(page, "femme");
    await page.getByRole("button", { name: "Changer de catégorie" }).click();
    await dialog(page).getByRole("button", { name: "Passer à Femme" }).click();
    await page.goto("/classements.html#hyrox");
    await expect(times(page)).toHaveText(["4:20"]);
    await expect(block(page, "row")).toContainText("Mes temps (2)");
  });

  test("comparaison annoncée : seulement avec le même matériel", async ({
    page,
  }) => {
    await open(page, "#hyrox");
    await seed(page, [
      station("wallBalls", 300, { conditions: { loadKg: 6 } }),
      race("wallBalls", 240, { conditions: { loadKg: 6 } }),
    ]);
    await tab(page, "Tests isolés").click();
    await page
      .getByRole("button", { name: "Ajouter un temps : Wall Balls" })
      .click();
    const form = dialog(page);
    const preview = form.getByRole("region", { name: "Aperçu" });
    await selectDuration(form, "Temps de la station", "4:50");
    await form.getByLabel("Âge ce jour-là").fill("28");
    await answer(page, /Station complète/, "Oui");
    await expect(preview).toContainText("Complète la saisie");
    await form.getByLabel("Poids du ballon").fill("9");
    await expect(preview).toContainText("Premier temps dans ces conditions.");
    await form.getByLabel("Poids du ballon").fill("6");
    await expect(preview).toContainText(
      "0:10 de mieux que ton meilleur temps (5:00).",
    );
    await expect(preview).toContainText("sans rang pour l'instant");
  });
});

// ---- Ajouter ----------------------------------------------------------------------
test.describe("Ajouter un temps", () => {
  test("sled isolé : tout le matériel est demandé, rien n'est rempli d'avance", async ({
    page,
  }) => {
    await open(page);
    await seed(page);
    await openForm(page);
    const form = dialog(page);
    await form.getByLabel("HYROX", { exact: true }).check();
    await form.getByLabel("Sled Push").check();
    await expect(
      form.getByLabel("Test isolé", { exact: true }),
    ).not.toBeChecked();
    await submit(page);
    for (const text of [
      "Choisis ton temps.",
      "Entre un âge entre 14 et 99 ans.",
      "Entre un poids jusqu'à 500 kg, au dixième près.",
    ])
      await expect(form.getByText(text)).toBeVisible();
    await expect(form.getByText("Choisis une réponse.")).toHaveCount(3);
    await expect(form.getByLabel("Test isolé", { exact: true })).toBeFocused();

    await form.getByLabel("Test isolé", { exact: true }).check();
    await form.getByLabel("Homme Pro").check();
    await selectDuration(form, "Temps de la station", "2:36");
    await form.getByLabel("Âge ce jour-là").fill("28");
    const weight = form.getByLabel("Poids total, sled compris");
    await expect(weight).toHaveValue("");
    await expect(weight).toHaveAccessibleDescription(
      /Homme Pro, règlement 2025\/26 : 202 kg\./,
    );
    await weight.fill("152");
    await submit(page);
    await expect(form.getByText("Écris le modèle du sled.")).toBeVisible();
    await expect(
      form.getByText("Entre une longueur jusqu'à 50 m, au dixième près."),
    ).toBeVisible();
    expect((await load(page)).performances).toEqual([]);

    await form.getByLabel("Longueur de chaque passage").fill("12.5");
    await form.getByLabel("Modèle du sled").fill("  Rogue   Dog Sled ");
    await answer(page, /Station complète/, "Oui");
    await answer(page, /Sur quel sol/, "Gazon synthétique");
    const season = await form.getByLabel("Saison du règlement").inputValue();
    await submit(page);
    await expect(form.getByRole("heading")).toHaveText(
      "Performance enregistrée",
    );
    await expect(form).toContainText(
      "Premier temps dans ces conditions. Aucun rang HYROX pour l'instant.",
    );
    await expect(page.locator("[data-ranking-status]")).toHaveText(
      "Sled Push : 2:36. Enregistré dans ton compte.",
    );
    const { performances, choices } = await load(page);
    expect(performances).toHaveLength(1);
    expect(performances[0]).toMatchObject({
      ...station("sledPush", 156, { division: "pro" }),
      performed_on: inDays(0),
      conditions: { rules: 1, season, fullStation: true, ...SLED },
    });
    // Aucune version de seuils n'est suivie pour HYROX.
    expect(choices.some(({ discipline }) => discipline === "hyrox")).toBe(
      false,
    );
    await close(page);
    await page.goto("/classements.html#hyrox");
    await expect(division(page, "Homme Pro")).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect(times(page)).toHaveText(["2:36"]);
  });

  test("même matériel : repris d'un geste, même écrit autrement", async ({
    page,
  }) => {
    await open(page, "#hyrox");
    await seed(page, [station("sledPull", 200, { conditions: SLED })]);
    const form = dialog(page);
    const start = async (time) => {
      await page
        .getByRole("button", { name: "Ajouter un temps : Sled Pull" })
        .click();
      await selectDuration(form, "Temps de la station", time);
      await form.getByLabel("Âge ce jour-là").fill("28");
      await answer(page, /Station complète/, "Oui");
    };
    await start("3:10");
    await form.getByRole("button", { name: /^Comme le .* : 152 kg/ }).click();
    const weight = form.getByLabel("Poids total, sled compris");
    await expect(weight).toHaveValue("152");
    await expect(weight).toBeFocused();
    await expect(form.getByLabel("Gazon synthétique")).toBeChecked();
    await submit(page);
    await expect(form).toContainText(
      "0:10 de mieux que ton meilleur temps (3:20).",
    );
    await close(page);

    // Sans le bouton, avec une autre écriture du même modèle.
    await start("3:05");
    await weight.fill("152");
    await form.getByLabel("Longueur de chaque passage").fill("12.5");
    await form.getByLabel("Modèle du sled").fill("rogue dog sled");
    await answer(page, /Sur quel sol/, "Gazon synthétique");
    await submit(page);
    await expect(form).toContainText(
      "0:05 de mieux que ton meilleur temps (3:10).",
    );
    await close(page);
    await expect(times(page)).toHaveText(["3:05"]);
    await expect(block(page, "sledPull").getByRole("figure")).toBeVisible();
  });

  test("compétition : une course, station après station", async ({ page }) => {
    await open(page, "#hyrox");
    await seed(page);
    await tab(page, "Compétition").click();
    await page
      .getByRole("button", { name: "Ajouter un temps : SkiErg" })
      .click();
    const form = dialog(page);
    await expect(
      form.getByLabel("Compétition", { exact: true }).first(),
    ).toBeChecked();
    await expect(form.getByText("Station complète ?")).toHaveCount(0);
    await selectDuration(form, "Temps de la station", "4:39");
    await form.getByLabel("Date").fill(DAY);
    await form.getByLabel("Âge ce jour-là").fill("28");
    await submit(page);
    const name = raceName(page);
    await expect(name).toBeFocused();
    await expect(name).toHaveAccessibleDescription(
      /Écris le nom de la compétition\./,
    );
    await name.fill("HYROX Paris");
    await submit(page);

    await form
      .getByRole("button", { name: "Station suivante : Sled Push" })
      .click();
    await expect(form.getByLabel("Sled Push")).toBeChecked();
    await expect(form.getByLabel("Date")).toHaveValue(DAY);
    await expect(form.getByLabel("Âge ce jour-là")).toHaveValue("28");
    await expect(name).toHaveValue("HYROX Paris");
    // En course, le sled de l'organisation : seule la charge est demandée.
    await expect(form.getByLabel("Modèle du sled")).toHaveCount(0);
    await expect(form.getByText("Sur quel sol ?")).toHaveCount(0);
    await selectDuration(form, "Temps de la station", "2:51");
    await form.getByLabel("Poids total, sled compris").fill("152");
    await submit(page);
    await expect(
      form.getByRole("button", { name: "Station suivante : Sled Pull" }),
    ).toBeVisible();
    await close(page);
    await expect(times(page)).toHaveText(["4:39", "2:51"]);
    const { performances } = await load(page);
    expect(performances).toHaveLength(2);
    for (const { conditions, context, performed_on } of performances) {
      expect({ context, performed_on }).toEqual({
        context: "competition",
        performed_on: DAY,
      });
      expect(conditions).toMatchObject({ ...RACE, fullStation: true });
    }
    expect(performances[1].conditions).not.toHaveProperty("sledModel");
  });

  test("saison : calculée avec la date, sauf si elle est choisie", async ({
    page,
  }) => {
    await open(page, "#hyrox");
    await seed(page);
    await page
      .getByRole("button", { name: "Ajouter un temps : SkiErg" })
      .click();
    const form = dialog(page);
    const season = form.getByLabel("Saison du règlement");
    const date = form.getByLabel("Date");
    for (const [day, expected] of [
      ["2026-06-30", "2025/26"],
      ["2026-07-01", "2026/27"],
      ["2025-12-31", "2025/26"],
      // Avant la première saison : rien n'est inventé.
      ["2015-05-01", ""],
    ]) {
      await date.fill(day);
      await expect(season).toHaveValue(expected);
    }
    await submit(page);
    await expect(form.getByText("Choisis une saison.")).toBeVisible();
    await season.selectOption("2023/24");
    await date.fill("2026-01-10");
    await expect(season).toHaveValue("2023/24");
  });

  test("changer de station : ni temps ni charge ne passent de l'une à l'autre", async ({
    page,
  }) => {
    await open(page, "#hyrox");
    await seed(page);
    await page
      .getByRole("button", { name: "Ajouter un temps : Farmers Carry" })
      .click();
    const form = dialog(page);
    await selectDuration(form, "Temps de la station", "1:50");
    await form.getByLabel("Poids d'une kettlebell").fill("24");
    await answer(page, /Station complète/, "Oui");
    await form.getByLabel("Sandbag Lunges").check();
    await expect(form.getByLabel("Poids du sac")).toHaveValue("");
    await expect(form.getByRole("region", { name: "Aperçu" })).toContainText(
      "Entre un temps",
    );
    await expect(
      form.getByRole("group", { name: /Station complète/ }).getByLabel("Oui"),
    ).not.toBeChecked();
    // Le contexte et la division, eux, restent.
    await expect(form.getByLabel("Homme Open")).toBeChecked();
  });
});

// ---- Temps qui ne comptent pas -----------------------------------------------------
test.describe("Temps gardés à part", () => {
  test("station incomplète : gardée, hors de l'évolution", async ({ page }) => {
    await open(page, "#hyrox");
    await seed(page);
    await page
      .getByRole("button", { name: "Ajouter un temps : Burpee Broad Jump" })
      .click();
    const form = dialog(page);
    await selectDuration(form, "Temps de la station", "2:00");
    await form.getByLabel("Âge ce jour-là").fill("28");
    await answer(page, /Station complète/, "Non");
    await expect(form.getByRole("region", { name: "Aperçu" })).toContainText(
      "Hors de ton évolution : la station est incomplète.",
    );
    await submit(page);
    await expect(form).toContainText("Gardée à part");
    await close(page);
    await expect(times(page)).toHaveCount(0);
    await expect(block(page, "burpees")).toContainText(
      "Aucun temps dans ton évolution. Ouvre tes temps pour voir pourquoi.",
    );
    const row = await openRow(page, "burpees");
    await expect(row.locator("summary")).toContainText("Incomplète");
  });

  test("progrès très rapide : à confirmer avant de compter", async ({
    page,
  }) => {
    await open(page, "#hyrox");
    await seed(page, [station("row", 300)]);
    await page
      .getByRole("button", { name: "Ajouter un temps : Rameur" })
      .click();
    const form = dialog(page);
    await selectDuration(form, "Temps de la station", "3:20");
    await form.getByLabel("Âge ce jour-là").fill("28");
    await answer(page, /Station complète/, "Oui");
    await submit(page);
    await expect(form.getByRole("heading")).toHaveText("Vérifie ta saisie");
    await form.getByRole("button", { name: "Décider plus tard" }).click();
    await close(page);
    await validated(page);
    await expect(times(page)).toHaveText(["5:00"]);

    // Relire depuis la vue d'ensemble, puis confirmer.
    await page.goto("/classements.html");
    await page
      .getByRole("button", { name: "Relire mon temps : Rameur" })
      .click();
    await form
      .getByRole("button", { name: "Confirmer cette performance" })
      .click();
    await page.goto("/classements.html#hyrox");
    await expect(times(page)).toHaveText(["3:20"]);
  });

  test("corriger puis retirer : l'évolution suit, rien n'est effacé", async ({
    page,
  }) => {
    await open(page, "#hyrox");
    await seed(page, [station("sledPush", 160, { conditions: SLED })]);
    let row = await openRow(page, "sledPush");
    for (const text of ["Test isolé", "2026/27", "152 kg", "Rogue Dog Sled"])
      await expect(row).toContainText(text);
    await expect(row).toContainText("Enregistré dans ton compte.");
    await row.getByRole("button", { name: "Corriger" }).click();
    const form = dialog(page);
    await expect(form.getByLabel("Poids total, sled compris")).toHaveValue(
      "152",
    );
    await expect(form.getByLabel("Modèle du sled")).toHaveValue(
      "Rogue Dog Sled",
    );
    await submit(page);
    await expect(form).toContainText("Rien n'a changé.");
    await form.getByLabel("Poids total, sled compris").fill("102");
    await submit(page);
    await expect(form.getByRole("heading")).toHaveText("Performance corrigée");
    await close(page);
    await expect(block(page, "sledPush").locator(".ranking-series")).toHaveText(
      /^102 kg · Gazon synthétique · Rogue Dog Sled · passages de 12,5 m2:40/,
    );
    await expect(block(page, "sledPush")).toContainText("Mes temps (2)");

    row = block(page, "sledPush").locator(
      ".ranking-performance:not(.is-withdrawn)",
    );
    await row.locator("summary").click();
    await row.getByRole("button", { name: "Retirer" }).click();
    await expect(form).toContainText(
      "Elle ne comptera plus dans ton évolution.",
    );
    await form.getByRole("button", { name: "Retirer", exact: true }).click();
    await expect(times(page)).toHaveCount(0);
    expect((await load(page)).performances).toHaveLength(2);
  });
});

// ---- Course du Dashboard --------------------------------------------------------------
const dashboardRace = (format) => {
  const seconds = { skiErg: 270, sledPush: 180 };
  return {
    "luxa-fit-hyrox-race-v1": {
      version: 1,
      profile: { format, division: "pro", gender: "men", ageGroup: "25-29" },
      segments: STATIONS.flatMap((id, index) => [
        { id: `run${index + 1}`, seconds: 300 },
        { id, seconds: seconds[id] ?? null },
      ]),
      runTotalSeconds: null,
      roxzoneSeconds: null,
      bestRunSeconds: null,
      penaltySeconds: 0,
    },
  };
};
test.describe("Course de « Mes données »", () => {
  test("solo : ses stations sont proposées, à compléter", async ({ page }) => {
    await seedStorage(page, dashboardRace("solo"));
    await open(page);
    await seed(page);
    // Ses temps sont déjà sur la vue d'ensemble, sans rien saisir.
    await expect(card(page, "hyrox")).toContainText(
      "reprise de « Mes données »",
    );
    await expect(card(page, "hyrox").locator(".ranking-events li")).toHaveText([
      /SkiErg\s*4:30/,
      /Sled Push\s*3:00/,
    ]);
    await page.goto("/classements.html#hyrox");
    await expect(view(page)).toContainText("Aucun temps daté pour l'instant");
    const again = page.getByRole("button", { name: "Dater ma course" });
    await again.click();
    const form = dialog(page);
    const list = form.getByRole("listitem");
    await expect(list).toHaveCount(2);
    await expect(list.first()).toContainText("SkiErg · 4:30");
    await expect(list.first()).toContainText("date et compétition");
    await list.first().getByRole("button").click();
    await expect(form.getByLabel("Homme Pro")).toBeChecked();
    // Aucune date connue : rien n'est inventé.
    await expect(form.getByLabel("Date")).toHaveValue("");
    await form.getByLabel("Date").fill(DAY);
    await form.getByLabel("Âge ce jour-là").fill("28");
    await raceName(page).fill("HYROX Paris");
    await submit(page);
    // La station suivante reprend aussi son temps.
    await form
      .getByRole("button", { name: "Station suivante : Sled Push" })
      .click();
    await expect(form.getByLabel("Date")).toHaveValue(DAY);
    await form.getByLabel("Poids total, sled compris").fill("202");
    await submit(page);
    await close(page);
    const { performances } = await load(page);
    expect(performances.map(({ seconds }) => seconds)).toEqual([270, 180]);
    await again.click();
    await expect(list.first()).toContainText("Déjà dans ton évolution.");
  });

  test("en double : jamais proposée", async ({ page }) => {
    await seedStorage(page, dashboardRace("doubles"));
    await open(page);
    await seed(page);
    await expect(card(page, "hyrox").locator(".ranking-events")).toHaveCount(0);
    await page.goto("/classements.html#hyrox");
    await expect(page.getByRole("tab")).toHaveCount(2);
    await expect(
      page.getByRole("button", { name: "Dater ma course" }),
    ).toHaveCount(0);
  });
});

// ---- Compte, clavier, accessibilité ------------------------------------------------------
test("hors ligne : le temps compte déjà, puis part dans le compte", async ({
  page,
}) => {
  await open(page, "#hyrox");
  await seed(page);
  await page.evaluate(() => {
    const names = ["performances", "choices", "results"];
    window.__fakeSupabaseFail = Object.fromEntries(
      names.map((name) => [`ranking_${name}`, "Failed to fetch"]),
    );
  });
  await add(page, { performances: [station("skiErg", 280)] });
  await expect(times(page)).toHaveText(["4:40"]);
  const row = await openRow(page, "skiErg");
  await expect(row).toContainText(
    "Gardé sur cet appareil, pas encore dans ton compte.",
  );
  await page.evaluate(async () => {
    window.__fakeSupabaseFail = null;
    await window.LuxaAccount.syncNow();
  });
  await expect(row).toContainText("Enregistré dans ton compte.");
});

test("déconnexion : plus aucun temps dans la page", async ({ page }) => {
  await open(page, "#hyrox");
  await seed(page, [race("skiErg", 280)]);
  await expect(times(page)).toHaveText(["4:40"]);
  await page.evaluate(() => window.LuxaAccount.signOut());
  await expect(page.locator('html[data-account="visitor"]')).toBeAttached();
  await expect(view(page)).toBeEmpty();
});

test("clavier : les flèches changent d'onglet et gardent le focus", async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, "Clavier physique");
  await open(page, "#hyrox");
  await seed(page, [station("skiErg", 280), race("skiErg", 290)]);
  await tab(page, "Compétition").click();
  await page.keyboard.press("ArrowLeft");
  await expect(tab(page, "Tests isolés")).toBeFocused();
  await expect(
    page.getByRole("tabpanel", { name: "Tests isolés" }),
  ).toContainText("4:40");
  await page.keyboard.press("ArrowRight");
  await expect(tab(page, "Compétition")).toBeFocused();
  await expect(times(page)).toHaveText(["4:50"]);
  // Un seul onglet dans l'ordre de tabulation, puis la division.
  await page.keyboard.press("Tab");
  await expect(division(page, "Homme Open")).toBeFocused();
  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");
  await expect(division(page, "Homme Pro")).toBeFocused();
  await expect(times(page)).toHaveCount(0);
});

const FILLED = [
  station("skiErg", 290, { performed_on: inDays(-40) }),
  station("skiErg", 280),
  station("sledPush", 170, { performed_on: inDays(-40), conditions: SLED }),
  station("sledPush", 160, { conditions: SLED }),
  station("sledPush", 150, { conditions: { ...SLED, loadKg: 125.5 } }),
  station("burpees", 120, { conditions: { fullStation: false } }),
];
const openAll = async (page) => {
  for (const node of await view(page).locator("details > summary").all())
    if (await node.isVisible()) await node.click();
};
const openSledForm = async (page) => {
  await page
    .getByRole("button", { name: "Ajouter un temps : Sled Push" })
    .click();
  await submit(page);
};

test.describe("Accessibilité (axe-core)", () => {
  // Voir accessibility.spec.js : axe relit les feuilles de style par le réseau.
  test.use({ bypassCSP: true });

  test("écran rempli, puis fenêtre avec ses erreurs", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await open(page, "#hyrox");
    await seed(page, FILLED);
    await openAll(page);
    await axe(page, "écran");
    await openSledForm(page);
    await axe(page, "fenêtre");
  });
});

test.describe("Petit écran", () => {
  test.use({ realFonts: true, viewport: { width: 320, height: 640 } });

  test("320 px : rien ne déborde", async ({ page }) => {
    await open(page, "#hyrox");
    await seed(page, FILLED);
    await openAll(page);
    expect(await overflow(page)).toEqual([0]);
    await openSledForm(page);
    expect(await overflow(page)).toEqual([0, 0]);
  });
});
