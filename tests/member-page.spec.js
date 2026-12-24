import { readFileSync } from "node:fs";
import { expect, test } from "./fixtures.js";
import { axe, overflow } from "./ranking-page-tools.js";

// Page d'un membre, ouverte depuis le classement, et « Ma page » dans Mon compte. La
// base (member_page) est testée à part : docs/superpowers/specs/
// 2026-12-23-page-membre/test-base.mjs.
test.use({ supabaseMode: "member" });

const ID = "0b6f1a2c-3d4e-4f5a-8b6c-7d8e9f0a1b2c";
const PHOTO = {
  name: "moi.jpg",
  mimeType: "image/jpeg",
  buffer: readFileSync(
    new URL("../assets/founder-training.jpeg", import.meta.url),
  ),
};
const MAX = {
  pseudonym: "Max",
  is_me: false,
  sex: "homme",
  division: "open",
  marks: {
    squat: 180,
    bench: 120,
    deadlift: 220,
    tenKm: 2760,
    hyrox: 4500,
    skiErg: 240,
  },
  photo: null,
  bio: "J'ai commencé en 2020.\nPremier HYROX en 2025.",
  age: 28,
  height_cm: 180,
  weight_kg: 78.5,
};
// `answer` : la page renvoyée par la base, ou null.
async function openPage(page, answer, id = ID) {
  await page.addInitScript((shown) => {
    window.__fakeMemberPage = () => shown;
  }, answer);
  await page.goto(`/membre.html?id=${id}`);
}
const content = (page) => page.locator("[data-member-page]");
const card = (page) => page.locator("[data-member-page-card]");
const saved = (page) =>
  page.evaluate(() => window.__fakeSupabaseTables.member_pages?.[0]);

test("classement : le nom ouvre la page du membre", async ({ page }) => {
  await page.addInitScript(
    ({ id, shown }) => {
      window.__fakePodium = () => [
        {
          place: 1,
          pseudonym: "Max",
          is_me: false,
          load_kg: 520,
          seconds: null,
          page_id: id,
        },
      ];
      window.__fakeMemberPage = ({ of_page: asked }) =>
        asked === id ? shown : null;
    },
    { id: ID, shown: MAX },
  );
  await page.goto("/classements.html");
  await page.getByRole("link", { name: "Max", exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`membre\\.html\\?id=${ID}$`));
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Max");
  await expect(page).toHaveTitle("Max — LUXA FIT");
});

test("page : bio, données choisies, badges et performances", async ({
  page,
}) => {
  await openPage(page, MAX);
  const main = content(page);
  await expect(
    main.getByRole("heading", { name: "Bio", exact: true }),
  ).toBeVisible();
  await expect(main.getByText("Premier HYROX en 2025.")).toBeVisible();
  await expect(main.locator(".member-page-facts li")).toHaveText([
    "Homme",
    "28 ans",
    "180 cm",
    "78,5 kg",
    "HYROX Open",
  ]);
  await expect(main.locator(".member-page-badges li")).toHaveText([
    /^MusculationVerrouillé$/,
    /Force/,
    /Course/,
    /HYROX/,
  ]);
  const row = (name) =>
    main.locator(".member-page-marks li").filter({ hasText: name });
  await expect(row("Squat")).toContainText("180 kg");
  await expect(row("10 km")).toContainText("46:00");
  await expect(row("Chrono HYROX")).toContainText("1:15:00");
  await expect(row("SkiErg")).toContainText("4:00");
  // Pas de record : badge verrouillé, sans valeur.
  for (const name of ["5 km", "Semi-marathon", "Sled Push"])
    await expect(row(name)).toHaveText(`${name}Verrouillé`);
  await expect(main.locator(".member-page-marks li")).toHaveCount(16);
  await expect(main.locator(".member-page-marks .badge-lock")).toHaveCount(10);
  // Toutes les images de badge existent.
  for (const image of await main.locator("img").all()) {
    await image.scrollIntoViewIfNeeded();
    await expect
      .poll(() => image.evaluate((node) => node.naturalWidth))
      .toBeGreaterThan(0);
  }
  await expect(
    main.getByRole("link", { name: "Modifier ma page" }),
  ).toHaveCount(0);
});

test("page : sans le poids, aucun rang de force", async ({ page }) => {
  await openPage(page, {
    ...MAX,
    is_me: true,
    weight_kg: null,
    age: null,
    bio: null,
  });
  const main = content(page);
  await expect(main.locator(".member-page-badges li")).toHaveText([
    /^MusculationVerrouillé$/,
    /Course/,
    /HYROX/,
  ]);
  const squat = main
    .locator(".member-page-marks li")
    .filter({ hasText: "Squat" });
  await expect(squat).toHaveText("Squat180 kg");
  await expect(main.getByText(/dépendent de ton poids/)).toBeVisible();
  await expect(main.getByText(/ ans$/)).toHaveCount(0);
  await expect(
    main.getByRole("link", { name: "Modifier ma page" }),
  ).toHaveAttribute("href", "compte.html#ma-page");
});

test("page : rang Musculation affiché si le membre le montre", async ({
  page,
}) => {
  await openPage(page, { ...MAX, muscle_rank: "or" });
  const badge = content(page).locator(".member-page-badges li").first();
  await expect(badge).toHaveText("MusculationOr");
  await expect(badge.locator(".badge-lock")).toHaveCount(0);
  await expect(badge.locator("img")).toHaveAttribute(
    "src",
    "assets/badge-musculation-or.webp",
  );
});

test("page : aucun record, tous les badges verrouillés", async ({ page }) => {
  await openPage(page, { ...MAX, marks: {}, weight_kg: null });
  const main = content(page);
  await expect(main.locator(".member-page-badges li")).toHaveText([
    "MusculationVerrouillé",
    "ForceVerrouillé",
    "CourseVerrouillé",
    "HYROXVerrouillé",
  ]);
  await expect(main.locator(".member-page-marks .badge-lock")).toHaveCount(16);
});

test("page : texte d'un membre affiché tel quel, sans débordement", async ({
  page,
}) => {
  await openPage(page, {
    ...MAX,
    pseudonym: "W".repeat(60),
    bio: `<img src=x onerror=alert(1)> ${"a".repeat(300)}`,
  });
  await expect(content(page).getByText(/<img src=x/)).toBeVisible();
  expect(await overflow(page)).toEqual([0]);
});

const openMyPage = async (page) => {
  await page.goto("/compte.html#ma-page");
  await card(page)
    .getByLabel(/Photo de profil/)
    .setInputFiles(PHOTO);
  await expect(card(page).getByText(/Photo prête/)).toBeVisible();
};

test.describe("Accessibilité (axe-core)", () => {
  // Voir accessibility.spec.js : axe relit les feuilles de style par le réseau.
  test.use({ bypassCSP: true });

  test("page d'un membre", async ({ page }) => {
    await openPage(page, MAX);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Max");
    await axe(page);
  });
  test("Ma page", async ({ page }) => {
    await openMyPage(page);
    await axe(page);
  });
});

test.describe("mise en page", () => {
  // Mesures : avec les polices du site, une police de secours est plus large.
  test.use({ realFonts: true });

  test("page d'un membre", async ({ page }) => {
    await openPage(page, MAX);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Max");
    expect(await overflow(page)).toEqual([0]);
  });
  test("Ma page", async ({ page }) => {
    await openMyPage(page);
    await page.evaluate(() => document.fonts.ready);
    expect(
      await card(page).evaluate((node) => node.scrollWidth - node.clientWidth),
    ).toBe(0);
  });
});

test("page introuvable ou adresse fausse", async ({ page }) => {
  await openPage(page, null);
  await expect(page.getByText(/Cette page n'existe pas/)).toBeVisible();
  await page.goto("/membre.html?id=1");
  await expect(page.getByText(/Cette page n'existe pas/)).toBeVisible();
});

test("lecture impossible : nouvel essai", async ({ page }) => {
  await page.addInitScript((shown) => {
    window.__fakeSupabaseFail = { member_page: "panne" };
    window.__fakeMemberPage = () => shown;
  }, MAX);
  await page.goto(`/membre.html?id=${ID}`);
  await expect(page.getByText(/n'a pas pu être lue/)).toBeVisible();
  await page.evaluate(() => {
    window.__fakeSupabaseFail = {};
  });
  await page.getByRole("button", { name: "Réessayer" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Max");
});

test.describe("visiteur sans compte", () => {
  test.use({ supabaseMode: "fake" });
  test("la page se lit aussi", async ({ page }) => {
    await openPage(page, MAX);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Max");
  });
});

test("Ma page : rien n'est montré au départ, puis photo, texte et choix", async ({
  page,
}) => {
  await page.goto("/compte.html#ma-page");
  const mine = card(page);
  await expect(mine).toBeVisible();
  await expect(mine.getByText(/Personne ne voit ta page/)).toBeVisible();
  for (const box of await mine.getByRole("checkbox").all())
    await expect(box).not.toBeChecked();

  await mine.getByLabel(/Photo de profil/).setInputFiles(PHOTO);
  await expect(mine.getByText(/Photo prête/)).toBeVisible();
  await mine.getByLabel(/^Bio/).fill("Mes débuts en 2020.");
  await mine.getByLabel("Mon âge").check();
  await mine.getByLabel("Mon rang Musculation").check();
  await mine.getByRole("button", { name: "Enregistrer ma page" }).click();
  await expect(mine.getByText("Ta page est enregistrée.")).toBeVisible();
  const row = await saved(page);
  expect(row).toMatchObject({
    bio: "Mes débuts en 2020.",
    show_age: true,
    show_height: false,
    show_weight: false,
    show_muscle_rank: true,
  });
  expect(row.photo).toMatch(/^[A-Za-z0-9+/]+=*$/);
  expect(row.photo.length).toBeLessThanOrEqual(120000);

  // Relue au retour ; la photo se retire.
  await page.reload();
  await expect(mine.getByLabel(/^Bio/)).toHaveValue("Mes débuts en 2020.");
  await expect(
    mine.getByRole("img", { name: "Aperçu de ta photo" }),
  ).toBeVisible();
  await mine.getByRole("button", { name: "Retirer la photo" }).click();
  await mine.getByRole("button", { name: "Enregistrer ma page" }).click();
  await expect(mine.getByText("Ta page est enregistrée.")).toBeVisible();
  expect((await saved(page)).photo).toBeNull();
});

test("Ma page : la photo se déplace et se zoome dans le rond", async ({
  page,
}) => {
  await page.goto("/compte.html#ma-page");
  const mine = card(page);
  const help = mine.getByText("Fais glisser la photo dans le rond");
  const round = mine.getByRole("img", { name: "Aperçu de ta photo" });
  // Le carré de la photo visible dans le rond, tel qu'il est dessiné.
  await page.evaluate(() => {
    const { drawImage } = CanvasRenderingContext2D.prototype;
    CanvasRenderingContext2D.prototype.drawImage = function (...args) {
      if (this.canvas.matches("[data-member-photo]"))
        window.__shown = { x: args[1], y: args[2], side: args[3] };
      return drawImage.apply(this, args);
    };
  });
  const shown = () => page.evaluate(() => window.__shown);
  await expect(help).toBeHidden();
  await mine.getByLabel(/Photo de profil/).setInputFiles(PHOTO);
  await expect(help).toBeVisible();
  await expect(mine.getByRole("slider")).toHaveCount(0);
  const { side: full } = await shown();

  // Molette vers le haut : zoom, sans faire défiler la page.
  const turn = (deltaY) =>
    round.evaluate((canvas, deltaY) => {
      const event = new WheelEvent("wheel", { deltaY, cancelable: true });
      canvas.dispatchEvent(event);
      return event.defaultPrevented;
    }, deltaY);
  for (let n = 0; n < 4; n += 1) expect(await turn(-100)).toBe(true);
  const zoomed = await shown();
  expect(zoomed.side).toBeLessThan(full / 2);

  // Vers la droite et le bas : on voit ce qui était à gauche et en haut.
  await round.scrollIntoViewIfNeeded();
  const box = await round.boundingBox();
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 20, y + 20);
  await page.mouse.up();
  const moved = await shown();
  expect(moved.x).toBeLessThan(zoomed.x);
  expect(moved.y).toBeLessThan(zoomed.y);
  // Bouton relâché : la photo ne suit plus.
  await page.mouse.move(x - 40, y - 40);
  expect(await shown()).toEqual(moved);

  // Deux doigts qui s'écartent d'une fois et demie.
  await round.evaluate((canvas) => {
    canvas.setPointerCapture = () => {};
    const send = (type, pointerId, clientX) =>
      canvas.dispatchEvent(
        new PointerEvent(type, { pointerId, clientX, clientY: 0 }),
      );
    send("pointerdown", 11, 0);
    send("pointerdown", 12, 100);
    send("pointermove", 12, 150);
    send("pointerup", 11, 0);
    send("pointerup", 12, 150);
  });
  expect((await shown()).side).toBeCloseTo(moved.side / 1.5, 1);

  // Au clavier.
  const pinched = await shown();
  await round.press("ArrowRight");
  expect((await shown()).x).toBeLessThan(pinched.x);
  await round.press("-");
  expect((await shown()).side).toBeGreaterThan(pinched.side);
  // Jamais plus petit que le rond.
  for (let n = 0; n < 20; n += 1) await turn(100);
  expect((await shown()).side).toBeCloseTo(full, 1);
  expect(await overflow(page)).toEqual([0]);

  await mine.getByRole("button", { name: "Enregistrer ma page" }).click();
  await expect(mine.getByText("Ta page est enregistrée.")).toBeVisible();
  await expect(help).toBeHidden();
  expect((await saved(page)).photo.length).toBeGreaterThan(1000);
});

test("Ma page : photo affichée sur la page publique", async ({ page }) => {
  await page.goto("/compte.html#ma-page");
  await card(page)
    .getByLabel(/Photo de profil/)
    .setInputFiles(PHOTO);
  await expect(card(page).getByText(/Photo prête/)).toBeVisible();
  await card(page).getByRole("button", { name: "Enregistrer ma page" }).click();
  await expect(card(page).getByText("Ta page est enregistrée.")).toBeVisible();
  const { photo } = await saved(page);
  await openPage(page, { ...MAX, photo });
  await expect(page.getByRole("img", { name: "Photo de Max" })).toBeVisible();
});

test("Ma page : fichier illisible, panne et page déjà publique", async ({
  page,
}) => {
  await page.addInitScript((id) => {
    window.__fakeSupabaseTables.podium_members = [
      { user_id: "member-1", page_id: id },
    ];
  }, ID);
  await page.goto("/compte.html#ma-page");
  const mine = card(page);
  await expect(
    mine.getByRole("link", { name: "Voir ma page" }),
  ).toHaveAttribute("href", `membre.html?id=${ID}`);
  await mine.getByLabel(/Photo de profil/).setInputFiles({
    name: "x.jpg",
    mimeType: "image/jpeg",
    buffer: Buffer.from("non"),
  });
  await expect(mine.getByText(/ne peut pas être lue/)).toBeVisible();
  await page.evaluate(() => {
    window.__fakeSupabaseFail = { member_pages: "panne" };
  });
  await mine.getByRole("button", { name: "Enregistrer ma page" }).click();
  await expect(mine.getByText(/Rien n'a été enregistré/)).toBeVisible();
});

test("Ma page : lecture impossible, le formulaire reste masqué", async ({
  page,
}) => {
  await page.addInitScript(() => {
    window.__fakeSupabaseFail = { member_pages: "panne" };
  });
  await page.goto("/compte.html");
  await expect(page.getByText("Données synchronisées")).toBeVisible();
  await page.getByRole("link", { name: "Ma page", exact: true }).click();
  await expect(card(page)).toBeHidden();
});
