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
async function openAccount(page, { isIn = true, failure = null } = {}) {
  await page.addInitScript(
    ({ id, isIn, failure }) => {
      const tables = window.__fakeSupabaseTables;
      tables.podium_members = isIn
        ? [{ user_id: "member-1", page_id: id }]
        : [];
      tables.page_photos ||= [];
      if (failure) window.__fakeSupabaseFail = failure;
      window.__fakeProofs = {
        add_page_photo: () => {
          const path = `photo-${tables.page_photos.length + 1}.jpg`;
          tables.page_photos.push({ user_id: "member-1", path });
          return path;
        },
      };
    },
    { id: ID, isIn, failure },
  );
  await page.goto("/compte.html#ma-page");
}
const album = (page) => page.locator("[data-page-photos]");
const files = (page) =>
  page.evaluate(() => window.__fakeSupabaseTables["storage.objects"] || []);
const rows = (page) =>
  page.evaluate(() => window.__fakeSupabaseTables.page_photos);
async function add(page, file = PHOTO) {
  await album(page).getByLabel("Nouvelle photo").setInputFiles(file);
  await album(page).getByRole("button", { name: "Ajouter à ma page" }).click();
}

test("page d'un membre : photos, agrandies au clic", async ({ page }) => {
  await openPage(page, ["a.jpg", "perdue.jpg"]);
  const photo = page.getByRole("button", { name: "Agrandir : Photo 1 de Max" });
  await photo.click();
  const dialog = page.getByRole("dialog", { name: "Photo 1 de Max" });
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: "Fermer" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(photo).toBeFocused();
  await expect(page.getByText("Photo indisponible")).toBeVisible();
  expect(await overflow(page)).toEqual([0]);
});

test("page d'un membre : sans photo, pas de section", async ({ page }) => {
  await openPage(page, []);
  await expect(page.getByRole("heading", { name: "Ses badges" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Ses photos" })).toHaveCount(
    0,
  );
});

test("Ma page : ajouter une photo, puis la retirer", async ({ page }) => {
  await openAccount(page);
  const mine = album(page);
  await add(page);
  await expect(mine.getByRole("status")).toHaveText("Photo ajoutée à ta page.");
  await expect(mine.getByRole("listitem")).toHaveCount(1);
  expect(await files(page)).toMatchObject([
    { name: "photo-1.jpg", type: "image/jpeg" },
  ]);
  expect(await overflow(page)).toEqual([0]);
  await mine.getByRole("button", { name: "Retirer la photo 1" }).click();
  await expect(mine.getByRole("status")).toHaveText("Photo retirée.");
  await expect(mine.getByRole("listitem")).toHaveCount(0);
  expect(await files(page)).toEqual([]);
  expect(await rows(page)).toEqual([]);
});

test("Ma page : vidéo refusée et panne, rien ne reste", async ({ page }) => {
  await openAccount(page, { failure: { upload: "panne" } });
  const status = album(page).getByRole("status");
  await add(page, {
    name: "squat.mp4",
    mimeType: "video/mp4",
    buffer: Buffer.alloc(100),
  });
  await expect(status).toContainText("Choisis une photo JPEG ou PNG");
  await add(page);
  await expect(status).toContainText("n'a pas pu être envoyée");
  expect(await rows(page)).toEqual([]);
  expect(await files(page)).toEqual([]);
});

test("Ma page : 12 photos au plus", async ({ page }) => {
  await openAccount(page, { failure: { add_page_photo: "luxa-photo-count" } });
  await add(page);
  await expect(album(page).getByRole("status")).toContainText("déjà 12 photos");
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
  await add(page);
  await expect(album(page).getByRole("listitem")).toHaveCount(1);
  await page.evaluate(() => window.LuxaAccount.deleteRemoteData());
  expect(await files(page)).toEqual([]);
  expect(await rows(page)).toEqual([]);
  const calls = await page.evaluate(() =>
    window.__fakeSupabaseCalls.map((call) => call.slice(0, 2).join(" ")),
  );
  const removed = calls.indexOf("remove photo-1.jpg");
  expect(removed).toBeGreaterThan(-1);
  expect(removed).toBeLessThan(calls.indexOf("rpc erase_my_rankings"));
});

test.describe("Accessibilité (axe-core)", () => {
  // Voir accessibility.spec.js : axe relit les feuilles de style par le réseau.
  test.use({ bypassCSP: true });

  test("page d'un membre", async ({ page }) => {
    await openPage(page, ["a.jpg"]);
    await expect(page.locator(".member-photo-tile")).toBeEnabled();
    await axe(page);
  });
  test("Ma page", async ({ page }) => {
    await openAccount(page);
    await add(page);
    await expect(album(page).getByRole("listitem")).toHaveCount(1);
    await axe(page);
  });
});
