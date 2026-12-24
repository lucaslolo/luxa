import { readFileSync } from "node:fs";
import { expect, test } from "./fixtures.js";
import { axe, overflow } from "./ranking-page-tools.js";

// Photos de son physique : membre.html et « Ma page » (Mon compte). La base est testée à
// part : docs/superpowers/specs/2026-12-24-photos-page/test-base.mjs.
test.use({ supabaseMode: "member" });

const ID = "0b6f1a2c-3d4e-4f5a-8b6c-7d8e9f0a1b2c";
const PHOTO = "assets/founder-training.jpeg";
const MAX = {
  pseudonym: "Max",
  is_me: false,
  sex: "homme",
  division: "open",
  marks: { squat: 180 },
  photo: null,
  bio: null,
  age: null,
  height_cm: null,
  weight_kg: null,
};

async function openPage(page, photos) {
  await page.addInitScript(
    ({ shown, bytes }) => {
      window.__fakeMemberPage = () => shown;
      window.__fakeFile = async (path) =>
        path === "perdue.jpg"
          ? null
          : new Blob([Uint8Array.from(atob(bytes), (c) => c.charCodeAt(0))], {
              type: "image/jpeg",
            });
    },
    {
      shown: { ...MAX, photos },
      bytes: readFileSync(PHOTO).toString("base64"),
    },
  );
  await page.goto(`/membre.html?id=${ID}`);
}

// « Ma page » d'un membre classé, avec une base de test qui suit add_page_photo.
async function openAccount(page, { isIn = true } = {}) {
  await page.addInitScript(
    ({ id, isIn }) => {
      const tables = window.__fakeSupabaseTables;
      tables.podium_members = isIn
        ? [{ user_id: "member-1", page_id: id }]
        : [];
      tables.page_photos ||= [];
      window.__fakeProofs = {
        add_page_photo: ({ of_pose: pose }) => {
          window.__added = (window.__added ?? 0) + 1;
          const path = `${pose}-${window.__added}.jpg`;
          tables.page_photos.push({
            user_id: "member-1",
            path,
            pose,
            added_at: new Date(
              2026,
              11,
              24,
              12,
              0,
              window.__added,
            ).toISOString(),
          });
          return path;
        },
      };
    },
    { id: ID, isIn },
  );
  await page.goto("/compte.html#ma-page");
}
const album = (page) => page.locator("[data-page-photos]");
const files = (page) =>
  page.evaluate(() => window.__fakeSupabaseTables["storage.objects"] || []);
const rows = (page) =>
  page.evaluate(() => window.__fakeSupabaseTables.page_photos);
const slot = (page, name) =>
  album(page)
    .getByRole("listitem")
    .filter({ has: page.getByRole("heading", { name }) });
const pick = (page, name, file = PHOTO) =>
  slot(page, name).locator('input[type="file"]').setInputFiles(file);
const save = (page, name) =>
  slot(page, name).getByRole("button", { name: /^Enregistrer/ });
async function add(page, name) {
  await pick(page, name);
  await save(page, name).click();
}

test("page d'un membre : photos, agrandies au clic", async ({ page }) => {
  await openPage(page, { cote: "perdue.jpg", face: "a.jpg" });
  const photo = page.getByRole("button", { name: "Agrandir : Max, de face" });
  await photo.click();
  const dialog = page.getByRole("dialog", { name: "Max, de face" });
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: "Fermer" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(photo).toBeFocused();
  await expect(page.getByText("Photo indisponible")).toBeVisible();
  await expect(page.locator(".member-page-photos > li")).toHaveText([
    "Vue de face",
    /Vue de profil$/,
  ]);
  expect(await overflow(page)).toEqual([0]);
});

test("page d'un membre : sans photo, pas de section", async ({ page }) => {
  await openPage(page, {});
  await expect(page.getByRole("heading", { name: "Ses badges" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Ses photos" })).toHaveCount(
    0,
  );
});

test("Ma page : trois cadres, la silhouette, puis la photo", async ({
  page,
}) => {
  await openAccount(page);
  const mine = album(page);
  const status = mine.getByRole("status");
  await expect(mine.getByRole("heading", { level: 5 })).toHaveText([
    "Vue de face",
    "Vue de dos",
    "Vue de profil",
  ]);
  const face = slot(page, "Vue de face");
  const guide = face.locator("img");
  const photo = face.getByRole("img", { name: "Ma photo de face" });
  await expect(guide).toBeVisible();
  expect(await guide.evaluate((img) => img.decode().then(() => true))).toBe(
    true,
  );
  await expect(photo).toBeHidden();

  // Pendant le cadrage, la silhouette reste par-dessus la photo.
  await pick(page, "Vue de face");
  await expect(photo).toBeVisible();
  await expect(guide).toBeVisible();
  expect(await files(page)).toEqual([]);
  await face.getByRole("button", { name: /^Annuler/ }).click();
  await expect(photo).toBeHidden();

  await add(page, "Vue de face");
  await expect(status).toHaveText("Photo de face ajoutée à ta page.");
  await expect(guide).toBeHidden();
  await add(page, "Vue de dos");
  await expect(status).toHaveText("Photo de dos ajoutée à ta page.");
  expect(await files(page)).toMatchObject([
    { name: "face-1.jpg", type: "image/jpeg" },
    { name: "dos-2.jpg", type: "image/jpeg" },
  ]);
  expect(await overflow(page)).toEqual([0]);

  // Changer : la nouvelle prend la place de l'ancienne.
  await add(page, "Vue de face");
  await expect
    .poll(async () => (await files(page)).map(({ name }) => name))
    .toEqual(["dos-2.jpg", "face-3.jpg"]);
  await face.getByRole("button", { name: /^Retirer/ }).click();
  await expect(status).toHaveText("Photo de face retirée.");
  await expect(guide).toBeVisible();
  expect((await rows(page)).map(({ path }) => path)).toEqual(["dos-2.jpg"]);
});

test("Ma page : vidéo refusée et panne, la photo d'avant reste", async ({
  page,
}) => {
  await openAccount(page);
  const status = album(page).getByRole("status");
  await add(page, "Vue de profil");
  await expect(status).toContainText("ajoutée");
  await pick(page, "Vue de profil", {
    name: "squat.mp4",
    mimeType: "video/mp4",
    buffer: Buffer.alloc(100),
  });
  await expect(status).toContainText("Choisis une photo JPEG ou PNG");
  await page.evaluate(() => {
    window.__fakeSupabaseFail = { upload: "panne" };
  });
  await add(page, "Vue de profil");
  await expect(status).toContainText("n'a pas pu être envoyée");
  // Le cadrage n'est pas perdu : il peut réessayer.
  await expect(save(page, "Vue de profil")).toBeEnabled();
  expect((await rows(page)).map(({ path }) => path)).toEqual(["cote-1.jpg"]);
  expect(await files(page)).toHaveLength(1);
});

test("Ma page : hors du classement, rien à ajouter", async ({ page }) => {
  await openAccount(page, { isIn: false });
  await expect(page.locator("[data-member-page-card]")).toBeVisible();
  await expect(album(page)).toBeHidden();
});

test("effacer ses données : les photos partent avant leurs lignes", async ({
  page,
}) => {
  await openAccount(page);
  await add(page, "Vue de dos");
  await expect(album(page).getByRole("status")).toContainText("ajoutée");
  await page.evaluate(() => window.LuxaAccount.deleteRemoteData());
  expect(await files(page)).toEqual([]);
  expect(await rows(page)).toEqual([]);
  const calls = await page.evaluate(() =>
    window.__fakeSupabaseCalls.map((call) => call.slice(0, 2).join(" ")),
  );
  const removed = calls.indexOf("remove dos-1.jpg");
  expect(removed).toBeGreaterThan(-1);
  expect(removed).toBeLessThan(calls.indexOf("rpc erase_my_rankings"));
});

test.describe("Accessibilité (axe-core)", () => {
  // Voir accessibility.spec.js : axe relit les feuilles de style par le réseau.
  test.use({ bypassCSP: true });

  test("page d'un membre", async ({ page }) => {
    await openPage(page, { face: "a.jpg" });
    await expect(page.locator(".member-photo-tile")).toBeEnabled();
    await axe(page);
  });
  test("Ma page", async ({ page }) => {
    await openAccount(page);
    await add(page, "Vue de dos");
    await expect(album(page).getByRole("status")).toContainText("ajoutée");
    await pick(page, "Vue de face");
    await expect(save(page, "Vue de face")).toBeVisible();
    await axe(page);
  });
});
