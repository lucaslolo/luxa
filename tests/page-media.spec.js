import { readFileSync } from "node:fs";
import { expect, test } from "./fixtures.js";
import { axe, overflow } from "./ranking-page-tools.js";

// Photos et vidéos de la page d'un membre : membre.html, « Ma page » et l'envoi d'une
// preuve. La base est testée à part : docs/superpowers/specs/
// 2026-12-24-photos-videos-page/test-base.mjs.
test.use({ supabaseMode: "member" });

const ID = "0b6f1a2c-3d4e-4f5a-8b6c-7d8e9f0a1b2c";
const PHOTO = "assets/founder-training.jpeg";
const photo = (path = "selfie.jpg") => ({
  path,
  kind: "photo",
  skill: null,
  amount: null,
  size: 90000,
});
const lift = {
  path: "lift.mp4",
  kind: "video",
  skill: "squat",
  amount: 180,
  size: 21 * 1024 * 1024,
};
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

// Blocs d'un fichier MP4 : taille, nom, contenu.
const box = (type, ...content) => {
  const body = Buffer.concat(content.map((part) => Buffer.from(part)));
  const head = Buffer.alloc(8);
  head.writeUInt32BE(body.length + 8);
  head.write(type, 4, "latin1");
  return Buffer.concat([head, body]);
};
const PLACE = "+50.8503+004.3517/";
const movie = (track = "images") =>
  Buffer.concat([
    box("ftyp", "qt  "),
    box("uuid", PLACE),
    box("mdat", "les images"),
    box(
      "moov",
      box("mvhd", "durée"),
      box("trak", box("tkhd", "piste"), box("mdia", track), box("udta", PLACE)),
      box("meta", `com.apple.quicktime.location.ISO6709${PLACE}`),
      box("udta", box("\u00a9xyz", PLACE)),
    ),
  ]);
const video = (buffer, name = "squat.mov", mimeType = "video/quicktime") => ({
  name,
  mimeType,
  buffer,
});

async function openPage(page, media) {
  const bytes = readFileSync(PHOTO).toString("base64");
  await page.addInitScript(
    ({ shown, bytes }) => {
      window.__fakeMemberPage = () => shown;
      window.__fakeFile = async (path) =>
        path.endsWith(".jpg")
          ? new Blob([Uint8Array.from(atob(bytes), (c) => c.charCodeAt(0))], {
              type: "image/jpeg",
            })
          : new Blob(["illisible"], { type: "video/mp4" });
    },
    { shown: { ...MAX, media }, bytes },
  );
  await page.goto(`/membre.html?id=${ID}`);
}

// « Ma page » d'un membre classé, avec une base de test qui suit add_page_media.
async function openAccount(
  page,
  { marks = { squat: 150, fiveKm: 1200 } } = {},
) {
  await page.addInitScript((marks) => {
    const tables = window.__fakeSupabaseTables;
    tables.page_media ||= [];
    const stored = () => tables["storage.objects"] || [];
    window.__fakeProofs = {
      my_page_media: () => ({
        marks,
        media: tables.page_media
          .filter(({ path }) => stored().some(({ name }) => name === path))
          .map((row) => ({ ...row, is_shown: !row.skill })),
      }),
      add_page_media: ({ of_extension: extension, of_skill: skill }) => {
        const path = `fichier-${tables.page_media.length + 1}.${extension}`;
        tables.page_media.push({
          user_id: "member-1",
          path,
          kind: extension === "jpg" ? "photo" : "video",
          skill,
          amount: skill ? marks[skill] : null,
        });
        return path;
      },
    };
  }, marks);
  await page.goto("/compte.html#ma-page");
}
const album = (page) => page.locator("[data-page-media]");
const files = (page) =>
  page.evaluate(() => window.__fakeSupabaseTables["storage.objects"] || []);
const rows = (page) =>
  page.evaluate(() => window.__fakeSupabaseTables.page_media);

test("page d'un membre : photos, vidéo d'une performance validée", async ({
  page,
}) => {
  await openPage(page, [lift, photo()]);
  const items = page.locator(".member-page-media > li");
  await expect(items).toHaveCount(2);
  await expect(items.first()).toContainText("Squat : 180 kg");
  await expect(items.first()).toContainText("Performance validée");
  await expect(items.first()).toContainText("21 Mo");
  await expect(items.last()).not.toContainText("validée");
  const enlarge = page.getByRole("button", {
    name: "Agrandir : photo 2 de Max",
  });
  await enlarge.scrollIntoViewIfNeeded();
  await enlarge.click();
  const dialog = page.getByRole("dialog", { name: "photo 2 de Max" });
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: "Fermer" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(enlarge).toBeFocused();
  expect(await overflow(page)).toEqual([0]);
});

test("page d'un membre : vidéo illisible", async ({ page }) => {
  await openPage(page, [lift]);
  const play = page.locator(".member-media-play");
  await play.click();
  await expect(play).toContainText("ne peut pas être lue ici");
  await expect(play).toBeEnabled();
});

test("page d'un membre : sans photo ni vidéo, pas de section", async ({
  page,
}) => {
  await openPage(page, []);
  await expect(page.getByRole("heading", { name: "Ses badges" })).toBeVisible();
  await expect(page.getByText("Ses photos et vidéos")).toHaveCount(0);
});

test("Ma page : ajouter une photo de soi, puis la retirer", async ({
  page,
}) => {
  await openAccount(page);
  const mine = album(page);
  await expect(mine.getByLabel("Ce qu'elle montre")).toHaveText(
    "MoiSquat : 150 kg5 km : 20:00",
  );
  await mine.getByLabel(/Photo ou vidéo/).setInputFiles(PHOTO);
  await mine.getByRole("button", { name: "Ajouter à ma page" }).click();
  await expect(mine.getByRole("status")).toHaveText("Ajoutée à ta page.");
  await expect(mine.getByRole("listitem")).toContainText("Visible sur ta page");
  expect((await files(page))[0]).toMatchObject({
    name: "fichier-1.jpg",
    type: "image/jpeg",
  });
  expect(await overflow(page)).toEqual([0]);

  await mine.getByRole("button", { name: "Retirer : Photo" }).click();
  await expect(mine.getByRole("status")).toHaveText("Photo retirée.");
  await expect(mine.getByRole("listitem")).toHaveCount(0);
  expect(await files(page)).toEqual([]);
  expect(await rows(page)).toEqual([]);
});

test("Ma page : une vidéo part sans le lieu du tournage", async ({ page }) => {
  await openAccount(page);
  const mine = album(page);
  const source = movie();
  const bytes = await page.evaluate(
    async (data) => {
      let sent;
      window.__fakeSupabaseBeforeUpload = async (file) => {
        sent = [...new Uint8Array(await file.arrayBuffer())];
      };
      await window.LuxaPageMedia.send(
        new File([Uint8Array.from(data)], "squat.mov", {
          type: "video/quicktime",
        }),
        "squat",
      );
      return sent;
    },
    [...source],
  );
  const sent = Buffer.from(bytes).toString("latin1");
  expect(bytes).toHaveLength(source.length);
  expect(sent).not.toContain("50.85");
  expect(sent).not.toContain("location");
  expect(sent).toContain("les images");
  expect(sent.indexOf("mdat")).toBe(source.indexOf("mdat"));
  await page.reload();
  await expect(mine.getByRole("listitem")).toContainText(
    "Cachée tant que cette performance n'est pas validée",
  );
});

test("Ma page : fichiers refusés et panne, rien ne reste", async ({ page }) => {
  await openAccount(page);
  const mine = album(page);
  const status = mine.getByRole("status");
  const picker = mine.getByLabel(/Photo ou vidéo/);
  const add = mine.getByRole("button", { name: "Ajouter à ma page" });
  for (const [file, message] of [
    [video(Buffer.from("non")), "n'a pas pu en être retiré"],
    [video(movie("gpmd")), "n'a pas pu en être retiré"],
    [video(Buffer.alloc(9), "a.webm", "video/webm"), "MP4 ou MOV"],
    [video(Buffer.alloc(9), "a.jpg", "image/jpeg"), "ne peut pas être lu"],
  ]) {
    await picker.setInputFiles(file);
    await add.click();
    await expect(status).toContainText(message);
  }
  await picker.setInputFiles(video(Buffer.alloc(20 * 1024 * 1024 + 1)));
  await add.click();
  await expect(status).toContainText("dépasse 20 Mo");
  expect(await rows(page)).toEqual([]);
  await page.evaluate(() => {
    window.__fakeSupabaseFail = { upload: "panne" };
  });
  await picker.setInputFiles(PHOTO);
  await add.click();
  await expect(status).toContainText("n'a pas pu être envoyé");
  expect(await rows(page)).toEqual([]);
  expect(await files(page)).toEqual([]);
});

test("Ma page : hors du classement, rien à ajouter", async ({ page }) => {
  await openAccount(page, { marks: null });
  await expect(page.locator("[data-member-page-card]")).toBeVisible();
  await expect(album(page)).toBeHidden();
});

test("effacer ses données : les fichiers de sa page partent avant leurs lignes", async ({
  page,
}) => {
  await openAccount(page);
  const mine = album(page);
  await mine.getByLabel(/Photo ou vidéo/).setInputFiles(PHOTO);
  await mine.getByRole("button", { name: "Ajouter à ma page" }).click();
  await expect(mine.getByRole("status")).toHaveText("Ajoutée à ta page.");
  await page.evaluate(() => window.LuxaAccount.deleteRemoteData());
  expect(await files(page)).toEqual([]);
  expect(await rows(page)).toEqual([]);
  const calls = await page.evaluate(() =>
    window.__fakeSupabaseCalls.map((call) => call.slice(0, 2).join(" ")),
  );
  expect(calls.indexOf("remove fichier-1.jpg")).toBeGreaterThan(-1);
  expect(calls.indexOf("remove fichier-1.jpg")).toBeLessThan(
    calls.indexOf("rpc erase_my_rankings"),
  );
});

test.describe("Accessibilité (axe-core)", () => {
  // Voir accessibility.spec.js : axe relit les feuilles de style par le réseau.
  test.use({ bypassCSP: true });

  test("page d'un membre", async ({ page }) => {
    await openPage(page, [lift, photo()]);
    await expect(page.locator(".member-page-media > li")).toHaveCount(2);
    await axe(page);
  });
  test("Ma page", async ({ page }) => {
    await openAccount(page);
    await expect(album(page)).toBeVisible();
    await axe(page);
  });
});
