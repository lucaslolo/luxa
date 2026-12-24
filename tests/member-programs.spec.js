import {
  test,
  expect,
  seedStorage,
  inDays,
  SAMPLE_PROFILE,
} from "./fixtures.js";

// Navigation membre et pages « Mes programmes » / « Historique » (refonte, R-B).
// Le menu membre (Accueil, Programmes, Progression, Classements,
// Mes données ; le profil est
// dans le bouton de compte) remplace celui de l'auteur ; les programmes sont rangés par pilier, avec un
// programme en cours au plus par pilier, et l'historique montre les programmes
// en cours et terminés, pas les abandonnés.

const LOG = "luxa-fit-training-log-v1";
const MEMBER = 'html[data-account="member"]';
const VISITOR = 'html[data-account="visitor"]';
const MEMBER_MENU = {
  Accueil: "index.html",
  Programmes: "programmes.html",
  Progression: "historique.html",
  Classements: "classements.html",
  "Mes données": "dashboard.html",
};
const HTML_PAGES = [
  "confidentialite",
  "installer",
  "index",
  "training",
  "physique",
  "force",
  "course",
  "hyrox",
  "nutrition",
  "mentalite",
  "dashboard",
  "compte",
  "programmes",
  "classements",
  "membre",
  "historique",
];
const journal = (extra) => ({ [LOG]: { format: 3, sessions: [], ...extra } });
const menuLinks = (page) =>
  page.locator(".nav").getByRole("link").filter({ visible: true });

test.describe("menu membre", () => {
  test.use({ supabaseMode: "member" });

  for (const slug of HTML_PAGES) {
    test(`${slug} : le menu membre, dans l'ordre`, async ({ page }) => {
      await page.goto(`/${slug}.html`);
      await expect(page.locator(MEMBER)).toBeAttached();
      const links = menuLinks(page);
      await expect(links).toHaveCount(5);
      const names = Object.keys(MEMBER_MENU);
      for (const [index, name] of names.entries()) {
        await expect(links.nth(index)).toHaveText(new RegExp(`${name}$`));
        await expect(links.nth(index)).toHaveAttribute(
          "href",
          MEMBER_MENU[name],
        );
      }
      // Pas de lien « Mes données » séparé à côté du bouton de compte.
      await expect(
        page
          .locator(".header-account")
          .getByRole("link", { name: "Mes données" }),
      ).toHaveCount(0);
      // Le profil a un seul accès : le bouton de compte, toujours visible.
      await expect(
        page
          .locator(".header-account")
          .getByRole("link", { name: /^Mon compte/ }),
      ).toHaveAttribute("href", "compte.html");
    });
  }

  test("la page 404 a le même menu membre, en chemins absolus", async ({
    page,
  }) => {
    test.info().annotations.push({ type: "expected-404" });
    await page.goto("/cette-page-n-existe-pas");
    await expect(page.locator(MEMBER)).toBeAttached();
    const links = menuLinks(page);
    await expect(links).toHaveCount(5);
    for (const [index, href] of Object.values(MEMBER_MENU).entries()) {
      await expect(links.nth(index)).toHaveAttribute("href", `/${href}`);
    }
  });

  test("page courante marquée : bouton de compte sur le profil, Programmes sur un programme", async ({
    page,
  }) => {
    const link = (name) =>
      page.locator(".nav").getByRole("link", {
        name: new RegExp(`${name}$`),
        includeHidden: true,
      });
    await page.goto("/compte.html");
    const account = page.locator("[data-account-link]");
    await expect(account).toHaveAttribute("aria-current", "page");
    for (const slug of ["physique", "nutrition", "mentalite"]) {
      await page.goto(`/${slug}.html`);
      await expect(link("Programmes")).toHaveAttribute("aria-current", "true");
    }
    await page.goto("/historique.html");
    await expect(link("Progression")).toHaveAttribute("aria-current", "page");
    await expect(account).not.toHaveAttribute("aria-current", "page");
  });

  test("la barre du téléphone mène à « Programmes »", async ({
    page,
    isMobile,
  }) => {
    test.skip(!isMobile, "Menu mobile");
    await page.goto("/index.html");
    await expect(page.locator(MEMBER)).toBeAttached();
    await page
      .locator(".nav")
      .getByRole("link", { name: /Programmes$/ })
      .click();
    await expect(page).toHaveURL(/programmes\.html$/);
  });
});

test.describe("menu visiteur", () => {
  test.use({ supabaseMode: "fake" });

  test("le visiteur garde le menu de l'auteur, sans les liens membres", async ({
    page,
  }) => {
    await page.goto("/index.html");
    await expect(page.locator(VISITOR)).toBeAttached();
    // Le classement est ouvert à tous.
    for (const name of [
      "Accueil",
      "Entraînement",
      "Nutrition",
      "Mentalité",
      "Classements",
    ]) {
      await expect(
        page
          .locator(".nav")
          .getByRole("link", { name: new RegExp(`${name}$`) }),
      ).toBeVisible();
    }
    for (const name of ["Programmes", "Progression", "Mes données"]) {
      await expect(
        page
          .locator(".nav")
          .getByRole("link", { name: new RegExp(`${name}$`) }),
      ).toBeHidden();
    }
  });

  for (const slug of ["programmes", "historique"]) {
    test(`${slug} : la vitrine remplace le contenu membre`, async ({
      page,
    }) => {
      await page.goto(`/${slug}.html`);
      await expect(page.locator(VISITOR)).toBeAttached();
      await expect(page.locator("[data-account-gate]")).toBeVisible();
      await expect(
        page
          .locator(`[data-requires-account="${slug}"]`)
          .filter({ visible: true }),
      ).toHaveCount(0);
    });
  }
});

// Une rubrique à la fois (js/main.js) : la page s'ouvre sur Entraînement.
const openPillar = (page, name) =>
  page
    .getByRole("navigation", { name: "Rubriques de mes programmes" })
    .getByRole("link", { name })
    .click();

test.describe("Mes programmes", () => {
  test.use({ supabaseMode: "member" });

  test("Entraînement seul à l'ouverture, Nutrition dans son onglet ou par son lien", async ({
    page,
  }) => {
    await page.goto("/programmes.html");
    await expect(page.locator(MEMBER)).toBeAttached();
    const pillar = (name) => page.getByRole("region", { name, exact: true });
    await expect(pillar("Entraînement")).toBeVisible();
    await expect(pillar("Nutrition")).toBeHidden();
    await expect(pillar("Mentalité")).toBeHidden();
    await openPillar(page, "Nutrition");
    await expect(pillar("Nutrition")).toBeVisible();
    await expect(pillar("Entraînement")).toBeHidden();
    // Lien de l'accueil membre.
    await page.goto("/index.html");
    await page.goto("/programmes.html#nutrition");
    await expect(pillar("Nutrition")).toBeVisible();
    await expect(pillar("Entraînement")).toBeHidden();
    // Le titre ne passe pas sous l'en-tête et les onglets collants.
    const bar = await page
      .getByRole("navigation", { name: "Rubriques de mes programmes" })
      .boundingBox();
    const title = await pillar("Nutrition")
      .getByRole("heading", { name: "Nutrition", level: 2 })
      .boundingBox();
    expect(title.y).toBeGreaterThanOrEqual(bar.y + bar.height);
  });

  test("sans programme : les catégories de chaque pilier, Mentalité bientôt disponible", async ({
    page,
  }) => {
    await page.goto("/programmes.html");
    await expect(page.locator(MEMBER)).toBeAttached();
    const training = page.getByRole("region", { name: "Entraînement" });
    const choices = training.getByRole("navigation", {
      name: "Choisir un programme : Entraînement",
    });
    for (const [name, href] of [
      [/^Musculation/, "physique.html#programme"],
      [/^Force \(SBD\)/, "force.html#programme"],
      [/^Course à pied/, "course.html#programme"],
      [/^HYROX .*1 ou 2 séances par jour/, "hyrox.html#programme"],
    ]) {
      await expect(choices.getByRole("link", { name })).toHaveAttribute(
        "href",
        href,
      );
    }
    await openPillar(page, "Nutrition");
    const nutrition = page.getByRole("region", { name: "Nutrition" });
    for (const name of [/^Sèche/, /^Maintien calorique/, /^Prise de masse/]) {
      await expect(nutrition.getByRole("link", { name })).toHaveAttribute(
        "href",
        "nutrition.html#programme",
      );
    }
    await openPillar(page, "Mentalité");
    const mindset = page.getByRole("region", { name: "Mentalité" });
    await expect(mindset.getByText("Bientôt disponible")).toBeVisible();
    await expect(mindset.getByRole("link")).toHaveCount(0);
  });

  test("cartes : rang du membre par sport, comme dans « Mes données »", async ({
    page,
  }) => {
    await seedStorage(page, {
      "luxa-fit-profile-v1": SAMPLE_PROFILE,
      "luxa-fit-performance-v1": { bench: 100, squat: 140, deadlift: 170 },
    });
    await page.goto("/programmes.html");
    const choices = page.getByRole("navigation", {
      name: "Choisir un programme : Entraînement",
    });
    await expect(choices.getByRole("link", { name: /^Force/ })).toContainText(
      /Ton rang Force :\s*Elite/,
    );
    for (const name of [/^Musculation/, /^Course à pied/, /^HYROX/])
      await expect(choices.getByRole("link", { name })).toContainText(
        "Pas encore de rang",
      );
    await openPillar(page, "Nutrition");
    await expect(
      page.getByRole("link", { name: /^Prise de masse/ }),
    ).toContainText("Au-dessus de ta dépense");
  });

  test("programme daté : la semaine en cours sur le total", async ({
    page,
  }) => {
    const start = inDays(-15);
    const end = inDays(68);
    await seedStorage(
      page,
      journal({
        programs: {
          hybrid: {
            since: start,
            settings: {},
            agenda: {
              plan: `${start}_${end}`,
              start,
              end,
              counts: Array(12).fill(9),
              fixed: [],
            },
          },
        },
      }),
    );
    await page.goto("/programmes.html");
    await expect(page.getByRole("article", { name: "HYROX" })).toContainText(
      "Semaine 3 sur 12",
    );
  });

  test("un programme d'entraînement et un plan nutrition en même temps", async ({
    page,
  }) => {
    await seedStorage(
      page,
      journal({
        programs: {
          hybrid: { since: inDays(-14), settings: { perDay: 2 } },
          nutrition: {
            since: inDays(-3),
            settings: { mode: "seche", targetKg: 68 },
          },
        },
      }),
    );
    await page.goto("/programmes.html");
    await expect(page.locator(MEMBER)).toBeAttached();
    const training = page.getByRole("region", { name: "Entraînement" });
    const card = training.getByRole("article", { name: "HYROX" });
    await expect(card.getByText("Programme en cours")).toBeVisible();
    await expect(card).toContainText(
      "Formule 2 séances par jour : course le matin, salle le soir",
    );
    await expect(
      card.getByRole("link", { name: /Voir mon programme/ }),
    ).toHaveAttribute("href", "hyrox.html?formule=2#programme");
    // Pas de catalogue tant qu'un programme est en cours : on le clôture d'abord.
    await expect(training.getByRole("navigation")).toHaveCount(0);
    await expect(training).toContainText(
      "termine-le depuis sa page ou abandonne-le ici",
    );
    await openPillar(page, "Nutrition");
    const nutrition = page.getByRole("region", { name: "Nutrition" });
    const plan = nutrition.getByRole("article", { name: "Nutrition" });
    await expect(plan).toContainText("Sèche");
    await expect(
      plan.getByRole("link", { name: /Voir mon programme/ }),
    ).toHaveAttribute("href", "nutrition.html#programme");
    await expect(nutrition.getByRole("navigation")).toHaveCount(0);
  });

  test("paire d'avant la règle : les deux programmes restent affichés", async ({
    page,
  }) => {
    await seedStorage(
      page,
      journal({
        programs: {
          physique: { since: inDays(-30), settings: {} },
          running: { since: inDays(-20), settings: {} },
        },
      }),
    );
    await page.goto("/programmes.html");
    const training = page.getByRole("region", { name: "Entraînement" });
    await expect(training.getByRole("article")).toHaveCount(2);
    await expect(
      training.getByRole("article", { name: "Musculation" }),
    ).toBeVisible();
    await expect(
      training.getByRole("article", { name: "Course à pied" }),
    ).toBeVisible();
    await expect(training).toContainText(
      "validés avant la règle d'un programme à la fois",
    );
  });

  test("un programme Mentalité en cours reste visible", async ({ page }) => {
    await seedStorage(
      page,
      journal({
        programs: {
          mentalite: { since: inDays(-7), settings: { priority: "stress" } },
        },
      }),
    );
    await page.goto("/programmes.html");
    await openPillar(page, "Mentalité");
    const mindset = page.getByRole("region", { name: "Mentalité" });
    await expect(
      mindset.getByRole("article", { name: "Mentalité" }),
    ).toBeVisible();
    await expect(mindset.getByText("Bientôt disponible")).toHaveCount(0);
  });

  test("abandonner sur la page du programme le retire de « Mes programmes »", async ({
    page,
  }) => {
    await seedStorage(
      page,
      journal({ programs: { sbd: { since: inDays(-10), settings: {} } } }),
    );
    await page.goto("/programmes.html");
    const training = page.getByRole("region", { name: "Entraînement" });
    await expect(
      training.getByRole("article", { name: "Force (SBD)" }),
    ).toBeVisible();
    await page.evaluate(() =>
      window.LuxaTrainingLog.close("sbd", {
        reason: "abandoned",
        by: "member",
      }),
    );
    await expect(training.getByRole("article")).toHaveCount(0);
    await expect(
      training.getByRole("navigation", {
        name: "Choisir un programme : Entraînement",
      }),
    ).toBeVisible();
    await expect(page.locator("[data-programs-status]")).toHaveText(
      "Tes programmes sont à jour.",
    );
  });
});

test.describe("Historique", () => {
  test.use({ supabaseMode: "member" });

  test("sans programme : un message, rien d'inventé", async ({ page }) => {
    await page.goto("/historique.html#programmes-passes");
    await expect(page.locator(MEMBER)).toBeAttached();
    await expect(
      page.getByText("Aucun programme en cours ou terminé pour l'instant."),
    ).toBeVisible();
  });

  test("programmes en cours puis terminés ; les abandonnés ne sont pas affichés", async ({
    page,
  }) => {
    await seedStorage(
      page,
      journal({
        programs: { nutrition: { since: "2026-12-05", settings: {} } },
        past: [
          {
            id: "running|2026-12-02|1",
            program: "running",
            since: "2026-12-02",
            until: "2026-12-04",
            settings: {},
            reason: "abandoned",
            closedBy: "member",
          },
          // Ancienne clôture sans motif : lue comme un abandon, jamais réécrite.
          {
            id: "physique|2026-09-01|1",
            program: "physique",
            since: "2026-09-01",
            until: "2026-10-01",
            settings: {},
          },
          {
            id: "hybrid|2026-10-05|1",
            program: "hybrid",
            since: "2026-10-05",
            until: "2026-12-01",
            settings: {},
            reason: "completed",
            closedBy: "auto",
          },
        ],
      }),
    );
    await page.goto("/historique.html#programmes-passes");
    const items = page.locator(".history-list > li");
    await expect(items).toHaveCount(2);
    await expect(items.nth(0)).toContainText("Nutrition");
    await expect(items.nth(0)).toContainText("En cours");
    await expect(items.nth(0)).toContainText("Depuis le 5 décembre 2026");
    await expect(items.nth(1)).toContainText("HYROX");
    await expect(items.nth(1)).toContainText("Terminé");
    await expect(items.nth(1)).toContainText(
      "Du 5 octobre 2026 au 1er décembre 2026",
    );
    await expect(items.nth(1)).toContainText("Clôturé automatiquement");
    // Les abandonnés restent dans le journal, sans être réécrits.
    const past = await page.evaluate(
      (key) => JSON.parse(localStorage.getItem(key)).past,
      LOG,
    );
    expect(past).toHaveLength(3);
    expect(
      past.find((entry) => entry.program === "physique").reason,
    ).toBeUndefined();
  });
});

test.describe("Historique : progression, records et séances", () => {
  test.use({ supabaseMode: "member" });

  const strength = (date, day, done, load) => ({
    program: "physique",
    plan: "bloc-test",
    week: 0,
    day,
    title: `Musculation · semaine 1 · jour ${day + 1}`,
    date,
    items: [
      {
        key: "squat",
        label: "Squat",
        kind: "strength",
        done,
        target: { sets: 3, reps: 8, load: 60 },
        actual: done ? { load } : {},
      },
    ],
  });
  // Midi en heure locale, pour que le jour affiché ne dépende pas du fuseau.
  const noon = (iso) => new Date(`${iso}T12:00:00`).toISOString();

  test("sans données : des messages, rien d'inventé", async ({ page }) => {
    await page.goto("/historique.html");
    await expect(page.locator(MEMBER)).toBeAttached();
    const progress = page.getByRole("region", {
      name: "Mes courbes d'entraînement",
    });
    await expect(progress).toContainText("Aucune courbe pour l'instant");
    await page.getByRole("link", { name: "Records", exact: true }).click();
    const records = page.getByRole("region", { name: "Mes records" });
    await expect(records).toContainText(
      "Aucun record enregistré pour l'instant.",
    );
  });

  test.describe("mise en page des courbes", () => {
    // Vraie police : une police de secours, plus large, fausse les mesures.
    test.use({ realFonts: true });

    test("à 320 px, onze courbes ne débordent pas de l'écran", async ({
      page,
    }) => {
      const at = (weeks, days) =>
        new Date(Date.now() - (weeks * 7 + days) * 86400000).toISOString();
      const lift = (key, label, load) => ({
        key,
        label,
        kind: "strength",
        done: true,
        target: { sets: 3, reps: 5, load },
        actual: { load, reps: 5 },
      });
      const run = (key, speed) => ({
        key,
        label: "Intervalles",
        kind: "run",
        done: true,
        target: { speed },
        actual: { speed },
      });
      const session = (program, week, days, items) => ({
        program,
        plan: "bloc-test",
        week,
        day: 0,
        title: "Séance",
        date: at(3 - week, days),
        items,
      });
      const sessions = [0, 1, 2].flatMap((week) => [
        session(
          "physique",
          week,
          1,
          ["Développé incliné", "Tirage", "Presse", "Élévations"].map(
            (label, index) => lift(`exo-${index}`, label, 60 + week),
          ),
        ),
        session("running", week, 2, [
          run("run-quality", 15 + week / 5),
          run("run-tempo", 13 + week / 5),
        ]),
        session("hyrox", week, 3, [run("hyrox-run-interval", 14 + week / 5)]),
        session(
          "sbd",
          week,
          4,
          ["squat", "bench", "deadlift"].map((key) =>
            lift(key, key, 100 + week),
          ),
        ),
      ]);
      await seedStorage(page, journal({ sessions }));
      await page.setViewportSize({ width: 320, height: 640 });
      await page.goto("/historique.html");
      const zone = page.locator("[data-history-progress]");
      const charts = zone.locator(".progress-chart");
      await expect(charts).toHaveCount(11);
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBe(320);
      // Une courbe entière à l'écran, la suivante avec la flèche.
      await charts.first().scrollIntoViewIfNeeded();
      await expect(charts.first()).toBeInViewport({ ratio: 0.5 });
      expect((await charts.first().boundingBox()).width).toBeLessThan(290);
      await zone.getByRole("button", { name: /^Élément suivant/ }).click();
      await expect(charts.nth(1)).toBeInViewport({ ratio: 0.5 });
      // Aucun point du carrousel n'est coupé.
      const cut = await zone
        .locator(".mobile-carousel-dots")
        .evaluate((dots) => {
          const box = dots.getBoundingClientRect();
          return [...dots.children].filter((dot) => {
            const { left, right, bottom } = dot.getBoundingClientRect();
            return (
              left < box.left - 1 ||
              right > box.right + 1 ||
              bottom > box.bottom + 1
            );
          }).length;
        });
      expect(cut).toBe(0);
    });
  });

  test("une carte par record, la dernière notée d'abord, avec son dessin et les précédentes", async ({
    page,
  }) => {
    await seedStorage(
      page,
      journal({
        records: [
          {
            id: "squat|a",
            key: "squat",
            value: 100,
            on: "2026-10-01",
            at: "2026-10-01T10:00:00.000Z",
            source: "saisie",
          },
          {
            id: "squat|b",
            key: "squat",
            value: 107.5,
            previous: 100,
            on: "2026-11-15",
            at: "2026-11-15T10:00:00.000Z",
            source: "seance",
            session: "physique|bloc|0|0",
          },
          {
            id: "fiveKm|a",
            key: "fiveKm",
            value: 1290,
            on: "2026-11-20",
            at: "2026-11-20T10:00:00.000Z",
            source: "saisie",
          },
          {
            id: "hyrox|a",
            key: "hyrox",
            value: 5100,
            on: "2026-09-01",
            at: "2026-09-01T10:00:00.000Z",
            source: "saisie",
          },
        ],
      }),
    );
    await page.goto("/historique.html#records");
    const items = page.locator(".history-records > li");
    await expect(items).toHaveCount(3);
    await expect(items.nth(0)).toContainText("5 km");
    await expect(items.nth(0)).toContainText("21:30");
    await expect(items.nth(1)).toContainText("Squat");
    await expect(items.nth(1)).toContainText("107,5 kg");
    await expect(items.nth(1)).toContainText(
      "Le 15 novembre 2026 · avant : 100 kg · tiré d'une séance",
    );
    await expect(items.nth(1).locator(".performance-barbell")).toBeVisible();
    await expect(items.nth(0).locator(".performance-dial")).toBeVisible();
    const older = items.nth(1).getByText(/^100 kg · Le 1er octobre 2026/);
    await expect(older).toBeHidden();
    await items.nth(1).getByText("Mon record précédent").click();
    await expect(older).toBeVisible();
    await expect(items.nth(2)).toContainText("HYROX");
    await expect(items.nth(2)).toContainText("1:25:00");
  });

  test("programme terminé : ses séances, dans l'ordre, avec leur verdict", async ({
    page,
  }) => {
    await seedStorage(
      page,
      journal({
        sessions: [
          strength(noon("2026-09-03"), 0, true, 60),
          strength(noon("2026-09-05"), 1, false, 0),
          // Après la clôture : n'appartient pas à ce programme passé.
          strength(noon("2026-10-20"), 2, true, 65),
        ],
        past: [
          {
            id: "physique|2026-09-01|1",
            program: "physique",
            since: "2026-09-01",
            until: "2026-10-01",
            settings: {},
            reason: "completed",
            closedBy: "member",
          },
        ],
      }),
    );
    await page.goto("/historique.html#programmes-passes");
    const past = page.getByRole("region", { name: "Mes programmes" });
    const summary = past.getByText(
      "Voir les séances (1 faite sur 2 enregistrées)",
    );
    await summary.click();
    const rows = past.locator(".history-session");
    await expect(rows).toHaveCount(2);
    await expect(rows.nth(0)).toContainText("3 septembre 2026");
    await expect(rows.nth(0)).toContainText("Musculation · semaine 1 · jour 1");
    await expect(rows.nth(0)).toContainText("Séance réussie");
    await expect(rows.nth(1)).toContainText("5 septembre 2026");
    await expect(rows.nth(1)).toContainText("Non effectuée");
  });

  test("progression : les courbes du journal", async ({ page }) => {
    const sessions = [-20, -13, -6].map((days, index) =>
      strength(
        new Date(Date.now() + days * 86400000).toISOString(),
        index,
        true,
        60 + index * 5,
      ),
    );
    await seedStorage(
      page,
      journal({
        programs: { physique: { since: inDays(-21), settings: {} } },
        sessions,
      }),
    );
    await page.goto("/historique.html");
    const progress = page.getByRole("region", {
      name: "Mes courbes d'entraînement",
    });
    await expect(progress.locator(".progress-chart-grid-box")).toBeVisible();
    await expect(progress).not.toContainText("Aucune courbe");
  });
});

test.describe("Mes programmes : abandonner", () => {
  test.use({ supabaseMode: "member" });

  test("bouton rouge à droite, confirmation, programme rangé et objectif effacé", async ({
    page,
    isMobile,
  }) => {
    const today = inDays(0);
    await seedStorage(page, {
      ...journal({
        programs: {
          hybrid: { since: inDays(-14), settings: { perDay: 2 } },
          nutrition: { since: inDays(-3), settings: { mode: "seche" } },
        },
      }),
      "luxa-fit-goals-v1": {
        hybrid: {
          hyroxTime: 4400,
          distance: 10,
          runTime: 2760,
          start: inDays(-14),
          date: inDays(70),
        },
      },
    });
    await page.goto("/programmes.html");
    await expect(page.locator(MEMBER)).toBeAttached();
    const training = page.getByRole("region", { name: "Entraînement" });
    const abandon = training.getByRole("button", {
      name: "Abandonner le programme",
    });
    await expect(abandon).toHaveCSS("color", "rgb(255, 138, 127)");
    if (!isMobile) {
      const [go, red] = await Promise.all([
        training
          .getByRole("link", { name: /Voir mon programme/ })
          .boundingBox(),
        abandon.boundingBox(),
      ]);
      expect(red.x).toBeGreaterThan(go.x + go.width);
    }

    // Renoncer ne change rien.
    await abandon.click();
    await training
      .getByRole("button", { name: "Garder mon programme" })
      .click();
    await expect(abandon).toBeFocused();

    await abandon.click();
    await training.getByRole("button", { name: "Oui, abandonner" }).click();
    await expect(
      training.getByRole("navigation", { name: /Choisir un programme/ }),
    ).toBeVisible();
    await expect(page.getByRole("status")).toHaveText(
      "Programme HYROX abandonné. Tes séances validées restent enregistrées.",
    );
    const stored = await page.evaluate(() => ({
      log: JSON.parse(localStorage.getItem("luxa-fit-training-log-v1")),
      goals: JSON.parse(localStorage.getItem("luxa-fit-goals-v1")),
    }));
    // Nutrition continue ; seul l'entraînement est clôturé.
    expect(Object.keys(stored.log.programs)).toEqual(["nutrition"]);
    expect(stored.log.past).toHaveLength(1);
    expect(stored.log.past[0]).toMatchObject({
      program: "hybrid",
      until: today,
      reason: "abandoned",
      closedBy: "member",
    });
    expect(stored.goals.hybrid).toBeNull();
  });
});
