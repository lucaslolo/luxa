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
  page.getByRole("navigation", { name: "Vue de la semaine" });
const session = (page, index) =>
  page.locator(".sbd-week-card:not([hidden]) .custom-session").nth(index);

test.describe("programme validé", () => {
  test.use({ supabaseMode: "member" });

  test("un bouton par jour, celui d'aujourd'hui est signalé, et il mène à la séance", async ({
    page,
    isMobile,
  }) => {
    test.skip(
      isMobile,
      "Sur mobile, les pastilles du carrousel servent de vue.",
    );
    await open(page);
    const days = strip(page).getByRole("button");
    await expect(days).toHaveCount(4);
    await expect(days.first()).toHaveAttribute("aria-current", "date");
    await expect(days.first()).toHaveAccessibleName(
      /^Jour 1 \(aujourd'hui\) : .+ Aller à ce jour$/,
    );
    await days.nth(2).click();
    await expect(session(page, 2)).toBeFocused();
    await expect(session(page, 2)).toBeInViewport();
  });

  test("la vue suit la semaine choisie et coche une séance validée", async ({
    page,
    isMobile,
  }) => {
    test.skip(
      isMobile,
      "Sur mobile, les pastilles du carrousel servent de vue.",
    );
    await open(page);
    await session(page, 0).getByText("Valider ma séance").click();
    await session(page, 0)
      .getByRole("button", { name: "Tout est réussi" })
      .click();
    await session(page, 0)
      .getByRole("button", { name: "Enregistrer la séance" })
      .click();
    await expect(strip(page).getByRole("button").first()).toHaveAccessibleName(
      /validé/,
    );
    await page.getByLabel("Sélectionner une semaine").selectOption("1");
    await expect(strip(page)).toHaveCount(1);
    await expect(strip(page).getByRole("button").first()).toHaveAccessibleName(
      /^Jour 8 : /,
    );
  });

  test("mobile : la vue est masquée et le carrousel prend la hauteur du jour affiché", async ({
    page,
    isMobile,
  }) => {
    test.skip(!isMobile, "Le carrousel n'existe que sur mobile.");
    await open(page);
    await expect(strip(page)).toBeHidden();
    const track = page.locator(
      ".sbd-week-card:not([hidden]) .custom-session-list",
    );
    const gap = () =>
      track.evaluate(
        (list) => list.offsetHeight - list.children[0].offsetHeight,
      );
    await expect.poll(gap).toBeGreaterThanOrEqual(0);
    await expect.poll(gap).toBeLessThan(40);
    // Le formulaire ouvert agrandit la séance : rien n'est coupé.
    await session(page, 0).getByText("Valider ma séance").click();
    await expect.poll(gap).toBeGreaterThanOrEqual(0);
    await expect.poll(gap).toBeLessThan(40);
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
