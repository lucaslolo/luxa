// Dashboard · « Mes douleurs » (lot R-D1, R-0 § 3.6) : déclaration, effet sur
// les programmes (comme une limitation du profil), « Autre » sans exclusion,
// douleur close, anciennes limitations présentées au membre, synchronisation.
import { test, expect, seedStorage, SAMPLE_PROFILE } from "./fixtures.js";

const KEY = "luxa-fit-training-log-v1";
const PROFILE_KEY = "luxa-fit-profile-v1";
test.use({ supabaseMode: "member" });

const section = (page) => page.locator("#douleurs");
const status = (page) => page.locator("[data-pains-status]");
const journal = (page) =>
  page.evaluate((key) => JSON.parse(localStorage.getItem(key)) ?? {}, KEY);
const flags = (page) =>
  page.evaluate(() =>
    window.LuxaAthleteProfile.flags(window.LuxaAthleteProfile.load().profile),
  );
async function declare(page, zone, comment = "") {
  await section(page).getByLabel("Zone").selectOption({ label: zone });
  if (comment)
    await section(page).getByLabel("Commentaire (facultatif)").fill(comment);
  await section(page)
    .getByRole("button", { name: "Déclarer cette douleur" })
    .click();
}

test.describe("Dashboard : mes douleurs", () => {
  test.beforeEach(async ({ page }) => {
    await seedStorage(page, { [PROFILE_KEY]: SAMPLE_PROFILE });
    await page.goto("/dashboard.html#douleurs");
  });

  test("une douleur aux genoux agit comme la limitation du profil, jusqu'à ce qu'elle soit close", async ({
    page,
  }) => {
    expect((await flags(page)).knees).toBe(false);
    await declare(page, "Genoux", "Douleur en descendant les escaliers.");
    await expect(status(page)).toContainText(
      "tes programmes évitent désormais les exercices qui sollicitent cette zone (genoux)",
    );
    const card = page.locator("[data-pains-list] > li");
    await expect(card).toHaveCount(1);
    await expect(card).toContainText("Douleur en descendant les escaliers.");
    expect((await flags(page)).knees).toBe(true);
    expect((await flags(page)).lowImpact).toBe(true);

    await card
      .getByRole("button", { name: "Genoux : je n'ai plus mal" })
      .click();
    await card
      .getByRole("button", { name: /Confirmer : plus de douleur/ })
      .click();
    await expect(status(page)).toContainText("douleur close aujourd'hui");
    await expect(page.locator("[data-pains-list]")).toBeHidden();
    await expect(page.locator("[data-pains-history] summary")).toHaveText(
      "Douleurs passées (1)",
    );
    expect((await flags(page)).knees).toBe(false);
    const log = await journal(page);
    expect(log.pains).toHaveLength(1);
    expect(Object.values(log.painsResolved)).toHaveLength(1);
    // Envoyée au compte avec le journal.
    await expect
      .poll(() =>
        page.evaluate(
          () =>
            window.__fakeSupabaseTables.training_log?.[0]?.data?.pains
              ?.length ?? 0,
        ),
      )
      .toBe(1);
  });

  test("« Autre » est gardée sans rien exclure, avec le message médical", async ({
    page,
  }) => {
    await declare(page, "Autre");
    await expect(status(page)).toContainText(
      "tes programmes ne changent pas d'eux-mêmes",
    );
    await expect(page.locator("[data-pains-list] > li")).toContainText(
      "Fais-la examiner avant de forcer dessus.",
    );
    const result = await flags(page);
    expect([
      result.knees,
      result.lowerBack,
      result.shoulders,
      result.elbows,
      result.hips,
    ]).toEqual([false, false, false, false, false]);
  });

  test("refuse une déclaration sans zone et limite le commentaire à 500 caractères", async ({
    page,
  }) => {
    await section(page)
      .getByRole("button", { name: "Déclarer cette douleur" })
      .click();
    await expect(status(page)).toHaveText("Choisis la zone de la douleur.");
    const comment = section(page).getByLabel("Commentaire (facultatif)");
    await comment.fill("x".repeat(600));
    await expect(comment).toHaveValue("x".repeat(500));
    await expect(page.locator("[data-pains-count]")).toHaveText("500 / 500");
    expect((await journal(page)).pains ?? []).toEqual([]);
  });
});

test.describe("Dashboard : anciennes limitations", () => {
  test.beforeEach(async ({ page }) => {
    await seedStorage(page, {
      [PROFILE_KEY]: {
        ...SAMPLE_PROFILE,
        limitations: ["genoux", "epaules", "cardio"],
      },
    });
    await page.goto("/dashboard.html#douleurs");
  });

  test("le membre garde ou retire chaque limitation ; le cardio reste dans le profil", async ({
    page,
  }) => {
    const legacy = page.locator("[data-pains-legacy]");
    await expect(legacy).toContainText("Sont-elles toujours d'actualité ?");
    await expect(legacy.getByRole("listitem")).toHaveCount(2);

    await legacy
      .getByRole("button", { name: "Genoux : oui, toujours" })
      .click();
    await expect(status(page)).toContainText("Genoux : suivie comme douleur.");
    await legacy
      .getByRole("button", { name: "Épaules : non, c'est fini" })
      .click();
    await expect(legacy).toBeHidden();

    const profile = await page.evaluate(
      (key) => JSON.parse(localStorage.getItem(key)),
      PROFILE_KEY,
    );
    expect(profile.limitations).toEqual(["cardio"]);
    const log = await journal(page);
    expect(log.pains).toHaveLength(1);
    expect(log.pains[0]).toMatchObject({ zone: "genoux", origin: "profil" });
    expect(log.acks.limitations).toBeTruthy();
    await expect(page.locator("[data-pains-list] > li")).toContainText(
      "reprise de ton profil",
    );
    // Le formulaire du profil suit : seule la case « cardio » reste cochée.
    await expect(
      page.locator("[data-profile-form]").getByLabel("Genoux", { exact: true }),
    ).not.toBeChecked();
    const result = await flags(page);
    expect([result.knees, result.shoulders, result.cardio]).toEqual([
      true,
      false,
      true,
    ]);

    // Question posée une seule fois.
    await page.reload();
    await expect(page.locator("[data-pains-legacy]")).toBeHidden();
  });
});

test("Musculation : une douleur déclarée remplace les exercices comme une limitation", async ({
  page,
}) => {
  await seedStorage(page, { [PROFILE_KEY]: SAMPLE_PROFILE });
  await page.goto("/physique.html");
  await page
    .getByRole("button", { name: /Valider mon programme Musculation/ })
    .click();
  const program = page.locator("[data-physique-program]");
  await expect(program.getByText("Semaine 1", { exact: true })).toBeVisible();
  await expect(program).not.toContainText("Exercices remplacés pour toi");
  await page.evaluate(() =>
    window.LuxaTrainingLog.addPain({ zone: "genoux", on: "2026-01-01" }),
  );
  await expect(program).toContainText("Exercices remplacés pour toi");
});
