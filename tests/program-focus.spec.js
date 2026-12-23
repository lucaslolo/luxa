import {
  test,
  expect,
  seedStorage,
  inDays,
  SAMPLE_PROFILE,
} from "./fixtures.js";

// Programme validé : prochaine séance en tête, explications repliées.
test.use({ supabaseMode: "member" });

const open = async (page, since = inDays(0)) => {
  await seedStorage(page, {
    "luxa-fit-profile-v1": SAMPLE_PROFILE,
    "luxa-fit-training-log-v1": {
      sessions: [],
      starts: { physique: since },
      programs: { physique: { since, settings: { duration: 60, days: 4 } } },
    },
  });
  await page.goto("/physique.html");
};
const today = (page) => page.locator("[data-program-today]");

test("la séance du jour se lance depuis le haut de la page", async ({
  page,
}) => {
  await open(page);
  await expect(today(page)).toContainText("Aujourd'hui");
  await expect(today(page)).toContainText("Jour 1");
  const start = today(page).getByRole("button", { name: "Lancer ma séance" });
  await start.click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("Exercice 1 sur");
  await dialog.getByRole("button", { name: "Quitter" }).click();
  await expect(
    today(page).getByRole("button", { name: "Reprendre ma séance" }),
  ).toBeVisible();
});

test("une fois validée, la carte passe à la séance suivante", async ({
  page,
}) => {
  await open(page);
  const session = page
    .locator(".sbd-week-card:not([hidden]) .custom-session")
    .first();
  await session.getByText("Valider ma séance").click();
  await session.getByRole("button", { name: "Tout est réussi" }).click();
  await session.getByRole("button", { name: "Enregistrer la séance" }).click();
  await expect(today(page)).toContainText("Prochaine séance");
  await expect(today(page)).toContainText("Jour 2");
});

test("« Voir le détail » affiche la bonne semaine", async ({ page }) => {
  await open(page);
  await page.getByLabel("Sélectionner une semaine").selectOption("2");
  await today(page).getByRole("button", { name: "Voir le détail" }).click();
  await expect(page.getByLabel("Sélectionner une semaine")).toHaveValue("0");
  await expect(
    page.locator(".sbd-week-card:not([hidden]) h5").first(),
  ).toBeInViewport();
});

test("explications et réglages sont repliés, puis rendus à l'abandon", async ({
  page,
}) => {
  await open(page);
  const intro = page.getByText(/Les séances sont construites à partir/);
  await expect(intro).toBeHidden();
  await page.getByText("Mon profil et mes repères").click();
  await expect(intro).toBeVisible();
  const method = page.getByText("Comment progresser");
  await expect(method).toBeHidden();
  await page.getByText("Comprendre mon programme").click();
  await expect(method).toBeVisible();

  await page.getByRole("button", { name: "Abandonner le programme" }).click();
  await page.getByRole("button", { name: "Oui, abandonner" }).click();
  await expect(today(page)).toHaveCount(0);
  await expect(intro).toBeVisible();
  await expect(
    page.getByRole("button", { name: /Valider mon programme Musculation/ }),
  ).toBeVisible();
  await expect(page.getByText("Mon profil et mes repères")).toHaveCount(0);
});

test("la semaine suit la prochaine séance, les messages sont repliés dessous", async ({
  page,
}) => {
  await open(page, inDays(-2));
  const notices = page.getByRole("region", { name: "À savoir" });
  const order = await page
    .locator("#programme .sbd-program-results")
    .evaluate((results) =>
      [
        "[data-program-today]",
        ".program-notices-link",
        ".program-week-picker",
        ".program-week-grid",
        ".program-notices",
        ".program-more",
      ].map((name) =>
        [...results.children].indexOf(results.querySelector(name)),
      ),
    );
  expect(order).toEqual([...order].sort((a, b) => a - b));
  expect(order[0]).toBe(0);

  await page.getByRole("button", { name: /^À savoir : 2 messages/ }).click();
  await expect(notices.locator("summary").first()).toBeFocused();
  await expect(notices).toBeInViewport();

  const missed = notices.getByRole("region", { name: /non validée/ });
  const advice = missed.getByText(/valide-la dans sa semaine/);
  await expect(advice).toBeHidden();
  await missed.locator("summary").click();
  await expect(advice).toBeVisible();
  // Le programme se recalcule : la ligne reste ouverte.
  await page.evaluate(() =>
    window.dispatchEvent(new CustomEvent("luxafit:trainingchange")),
  );
  await expect(advice).toBeVisible();
});

test("fatigue signalée : son message reste ouvert", async ({ page }) => {
  await open(page);
  await page.evaluate(() => {
    const log = window.LuxaTrainingLog;
    const { agenda } = log.activeProgram("physique");
    for (const day of [0, 1])
      log.record({
        program: "physique",
        plan: agenda.plan,
        week: 0,
        day,
        title: `Séance ${day + 1}`,
        pain: true,
        items: [
          { key: "a", label: "A", kind: "check", target: {}, done: true },
        ],
      });
  });
  await expect(
    page.getByRole("button", { name: "Alléger la semaine 2" }),
  ).toBeVisible();
});
