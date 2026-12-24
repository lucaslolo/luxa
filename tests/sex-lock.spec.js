import { test, expect, SAMPLE_PROFILE, seedStorage } from "./fixtures.js";

// Homme ou femme ne se change plus une fois enregistré : le membre qui s'est
// trompé écrit au propriétaire, qui corrige dans la base.
test.use({ supabaseMode: "member" });

const PROFILE = "luxa-fit-profile-v1";
const form = (page) => page.locator("[data-profile-form]");
const sex = (page) => form(page).getByLabel("Sexe");
const save = (page) =>
  form(page)
    .getByRole("button", { name: /Enregistrer mon profil/ })
    .click();
const localSex = (page) =>
  page.evaluate((key) => JSON.parse(localStorage.getItem(key))?.sex, PROFILE);
const accountRow = (page) =>
  page.evaluate(() => window.__fakeSupabaseTables.profiles?.[0]);

test("premier choix : prévenu avant, verrouillé après, avec l'adresse de contact", async ({
  page,
}) => {
  await seedStorage(page, { [PROFILE]: { ...SAMPLE_PROFILE, sex: "autre" } });
  await page.goto("/dashboard.html#profil");
  await expect(sex(page)).toBeEnabled();
  await expect(sex(page)).toHaveAccessibleDescription(/ne se change plus/);
  await sex(page).selectOption("homme");
  await form(page).getByLabel("Date de naissance").fill("1996-04-12");
  await save(page);
  await expect(sex(page)).toBeDisabled();
  await expect(
    form(page).getByRole("link", { name: "fitluxa@gmail.com" }),
  ).toHaveAttribute("href", /^mailto:fitluxa@gmail\.com/);

  // Le reste du profil se modifie toujours, sans perdre le choix.
  await form(page).getByRole("spinbutton", { name: "Poids" }).fill("81");
  await save(page);
  await expect.poll(async () => (await accountRow(page))?.weight_kg).toBe(81);
  expect((await accountRow(page)).sex).toBe("homme");
});

test("le compte l'emporte : appareil modifié à la main, puis correction du propriétaire", async ({
  page,
}) => {
  await page.goto("/dashboard.html#profil");
  await page.evaluate(
    ([key, profile]) => {
      localStorage.setItem(key, JSON.stringify(profile));
      window.dispatchEvent(new CustomEvent("luxafit:profilechange"));
      return window.LuxaAccount.syncNow();
    },
    [PROFILE, SAMPLE_PROFILE],
  );
  await expect.poll(async () => (await accountRow(page))?.sex).toBe("homme");

  await page.evaluate(
    ([key, profile]) => {
      localStorage.setItem(key, JSON.stringify(profile));
      window.dispatchEvent(new CustomEvent("luxafit:profilechange"));
      return window.LuxaAccount.syncNow();
    },
    [PROFILE, { ...SAMPLE_PROFILE, sex: "femme", weight: 83 }],
  );
  await expect.poll(async () => (await accountRow(page)).weight_kg).toBe(83);
  expect((await accountRow(page)).sex).toBe("homme");
  expect(await localSex(page)).toBe("homme");

  await page.evaluate(() => {
    const [row] = window.__fakeSupabaseTables.profiles;
    row.sex = "femme";
    row.updated_at = window.__fakeSupabaseStamp();
    return window.LuxaAccount.syncNow();
  });
  await expect(sex(page)).toHaveValue("femme");
  await expect(sex(page)).toBeDisabled();
});

test("effacer ses données ne permet pas de changer", async ({ page }) => {
  await seedStorage(page, { [PROFILE]: SAMPLE_PROFILE });
  await page.goto("/compte.html");
  await expect.poll(async () => (await accountRow(page))?.sex).toBe("homme");
  await page.evaluate(() => window.LuxaAccount.deleteRemoteData());
  const row = await accountRow(page);
  expect(row.sex).toBe("homme");
  expect(row.goal).toBeNull();
});

test("page HYROX : la catégorie de l'autre sexe ne se choisit pas", async ({
  page,
}) => {
  await seedStorage(page, { [PROFILE]: SAMPLE_PROFILE });
  for (const [url, select] of [
    ["/hyrox.html?formule=1", "[data-hyrox-program-gender]"],
    ["/hyrox.html?formule=2", "[data-hybrid-gender]"],
  ]) {
    await page.goto(url);
    await expect(
      page.locator(`${select} option[value="women"]`),
    ).toBeDisabled();
    await expect(page.locator(`${select} option[value="men"]`)).toBeEnabled();
  }
  await expect(
    page.locator('[data-hyrox-profile-gender] option[value="women"]'),
  ).toBeDisabled();
});
