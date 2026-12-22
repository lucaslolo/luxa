import { test, expect, seedStorage, SAMPLE_PROFILE } from "./fixtures.js";

// Objectif principal « Augmenter mes performances ».
test.use({ supabaseMode: "member" });

const chooseGoal = async (page) => {
  await seedStorage(page, {
    "luxa-fit-profile-v1": { ...SAMPLE_PROFILE, birthDate: "1996-04-12" },
  });
  await page.goto("/dashboard.html");
  await page
    .getByLabel("Objectif principal")
    .selectOption({ label: "Augmenter mes performances" });
  await page.getByRole("button", { name: /Enregistrer mon profil/ }).click();
};
const remoteProfile = (page) =>
  page.evaluate(() => window.__fakeSupabaseTables.profiles?.[0]?.goal);

test("il se choisit au Dashboard et règle le programme Physique", async ({
  page,
}) => {
  await chooseGoal(page);
  await expect.poll(() => remoteProfile(page)).toBe("performance");
  await page.goto("/physique.html");
  await page
    .getByRole("button", { name: /Valider mon programme Musculation/ })
    .click();
  const program = page.locator("[data-physique-program]");
  await program.getByText("Comprendre mon programme").click();
  await expect(
    program.getByRole("heading", { name: /Augmenter mes performances/ }),
  ).toBeVisible();
  await expect(program).toContainText("du lourd sur les mouvements de base");
});

test("sans la migration, le profil reste sur l'appareil sans erreur", async ({
  page,
}) => {
  await page.addInitScript(() => {
    window.__fakeSupabaseOldGoals = true;
  });
  const warned = page.waitForEvent("console", (message) =>
    message.text().includes("20261212000000_goal_performance.sql"),
  );
  await chooseGoal(page);
  await warned;
  expect(
    await page.evaluate(
      () => JSON.parse(localStorage.getItem("luxa-fit-profile-v1")).goal,
    ),
  ).toBe("performance");
});
