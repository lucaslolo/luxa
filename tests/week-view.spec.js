import {
  test,
  expect,
  seedStorage,
  inDays,
  SAMPLE_PROFILE,
} from "./fixtures.js";

// « La semaine » (lot D-3) : vue d'ensemble dans les programmes, semaine type
// sur l'accueil visiteur.
const open = async (page) => {
  await seedStorage(page, {
    "luxa-fit-profile-v1": SAMPLE_PROFILE,
    "luxa-fit-training-log-v1": {
      sessions: [],
      starts: { physique: inDays(0) },
      programs: {
        physique: { since: inDays(0), settings: { duration: 60, days: 4 } },
      },
    },
  });
  await page.goto("/physique.html");
};
const strip = (page) =>
  page.getByRole("group", { name: "Séances de la semaine" });
const session = (page, index) =>
  page.locator(".sbd-week-card:not([hidden]) .custom-session").nth(index);

test.describe("programme validé", () => {
  test.use({ supabaseMode: "member", foldedDays: true });

  test("tout est replié ; un jour ouvre sa séance et referme l'autre", async ({
    page,
  }) => {
    await open(page);
    const days = strip(page).getByRole("button", { name: /^Jour \d/ });
    await expect(days).toHaveCount(4);
    await expect(days.first()).toHaveAttribute("aria-current", "date");
    await expect(days.first()).toHaveAccessibleName(
      /^Jour 1 \(aujourd'hui\) : /,
    );
    for (const index of [0, 1, 2, 3])
      await expect(session(page, index)).toBeHidden();

    await days.first().click();
    await expect(days.first()).toHaveAttribute("aria-expanded", "true");
    await expect(session(page, 0)).toBeVisible();

    await days.nth(2).click();
    await expect(session(page, 0)).toBeHidden();
    await expect(days.first()).toHaveAttribute("aria-expanded", "false");
    await expect(session(page, 2)).toBeInViewport();
    await expect(days.nth(2)).toBeInViewport();

    await days.nth(2).press("Enter");
    await expect(session(page, 2)).toBeHidden();
  });

  test("le jour choisi reste ouvert quand le programme se recalcule", async ({
    page,
  }) => {
    await open(page);
    await strip(page)
      .getByRole("button", { name: /^Jour 2/ })
      .click();
    await page.evaluate(() =>
      window.dispatchEvent(new CustomEvent("luxafit:trainingchange")),
    );
    await expect(session(page, 1)).toBeVisible();
    await expect(session(page, 0)).toBeHidden();
  });

  test("les jours suivent la semaine choisie, une séance validée est cochée et reste ouverte", async ({
    page,
  }) => {
    await open(page);
    await strip(page)
      .getByRole("button", { name: /^Jour 1/ })
      .click();
    await session(page, 0).getByText("Valider ma séance").click();
    await session(page, 0)
      .getByRole("button", { name: "Tout est réussi" })
      .click();
    await session(page, 0)
      .getByRole("button", { name: "Enregistrer la séance" })
      .click();
    await expect(
      strip(page).getByRole("button", { name: /^Jour 1 .*, validé$/ }),
    ).toBeVisible();
    await expect(session(page, 0)).toBeVisible();
    await page.getByLabel("Sélectionner une semaine").selectOption("1");
    await expect(strip(page)).toHaveCount(1);
    await expect(
      strip(page).getByRole("button", { name: /^Jour 8 : / }),
    ).toBeVisible();
    await expect(session(page, 0)).toBeHidden();
  });

  test("« Voir le détail » ouvre la séance du jour", async ({ page }) => {
    await open(page);
    await page
      .locator("[data-program-today]")
      .getByRole("button", { name: "Voir le détail" })
      .click();
    await expect(session(page, 0)).toBeVisible();
    await expect(session(page, 0)).toBeInViewport();
  });

  test("à l'impression, toutes les séances sont là, sans les boutons", async ({
    page,
  }) => {
    await open(page);
    await page.emulateMedia({ media: "print" });
    await expect(session(page, 0)).toBeVisible();
    await expect(session(page, 3)).toBeVisible();
    await expect(
      strip(page).getByRole("button", { name: /^Jour 1/ }),
    ).toBeHidden();
  });

  test.describe("mise en page", () => {
    test.use({ realFonts: true });
    test("à 320 px, un jour par ligne, sa séance juste dessous, sans débordement", async ({
      page,
    }) => {
      await page.setViewportSize({ width: 320, height: 640 });
      await open(page);
      const second = strip(page).getByRole("button", { name: /^Jour 2/ });
      await second.click();
      // Mesuré d'un coup : la page défile encore vers le jour choisi.
      const gap = await second.evaluate(
        (button) =>
          button.nextElementSibling.getBoundingClientRect().top -
          button.getBoundingClientRect().bottom,
      );
      expect(gap).toBeGreaterThanOrEqual(0);
      expect(gap).toBeLessThan(40);
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBe(320);
    });
  });
});

test("l'accueil visiteur montre une semaine type, course le matin et salle le soir", async ({
  page,
}) => {
  await page.goto("/");
  // L'accueil s'ouvre sur la Musculation, première discipline du site.
  await page
    .getByRole("figure", { name: /Une semaine type/ })
    .getByRole("button", { name: "HYROX" })
    .click();
  const table = page.getByRole("table").first();
  await expect(
    table.getByRole("columnheader", { name: "Matin, course" }),
  ).toBeVisible();
  await expect(
    table.getByRole("columnheader", { name: "Soir, salle" }),
  ).toBeVisible();
  await expect(table.getByRole("rowheader")).toHaveCount(6);
});

test.describe("semaines types de l'accueil", () => {
  const board = (page) =>
    page.getByRole("figure", { name: /Une semaine type/ });
  const choice = (page, name) => board(page).getByRole("button", { name });
  // Termine tout de suite la barre de 7 secondes du programme affiché.
  const finishTimer = (page) =>
    page.evaluate(() =>
      document
        .getAnimations()
        .filter((item) => item.animationName === "week-board-timer")
        .forEach((item) => item.finish()),
    );

  test("les quatre programmes se suivent seuls, puis recommencent", async ({
    page,
  }) => {
    await page.goto("/");
    for (const [name, header] of [
      ["Musculation", "Exercices clés"],
      ["Force SBD", "Barre principale"],
      ["Course", "Allure"],
      ["HYROX", "Soir, salle"],
      ["Musculation", "Exercices clés"],
    ]) {
      await expect(choice(page, name)).toHaveAttribute("aria-pressed", "true");
      await expect(board(page).getByRole("table")).toHaveCount(1);
      await expect(
        board(page).getByRole("columnheader", { name: header }),
      ).toBeVisible();
      await expect(board(page).getByRole("rowheader")).toHaveCount(6);
      await finishTimer(page);
    }
  });

  test("choisir un programme arrête le défilement, qui peut reprendre", async ({
    page,
  }) => {
    await page.goto("/");
    await choice(page, "Force SBD").click();
    await finishTimer(page);
    await expect(choice(page, "Force SBD")).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await choice(page, /Reprendre/).click();
    await expect(choice(page, /Mettre en pause/)).toBeVisible();
    await finishTimer(page);
    await expect(choice(page, "Course")).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });

  test("sans animation : rien ne défile, les boutons suffisent", async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/");
    await expect(choice(page, /pause/)).toBeHidden();
    await finishTimer(page);
    await expect(choice(page, "Musculation")).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await choice(page, "Course").click();
    await expect(
      board(page).getByRole("columnheader", { name: "Allure" }),
    ).toBeVisible();
  });
});
