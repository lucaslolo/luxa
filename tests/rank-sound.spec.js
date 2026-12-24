import { test, expect } from "./fixtures.js";

// Sons des passages de rang (js/rank-sound.js) : un faux AudioContext note ce
// qui est joué, [début, durée] en secondes, et le volume demandé.
const RANKS = ["bronze", "argent", "or", "elite", "champion", "chad", "ultime"];

test.use({ supabaseMode: "member" });

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    window.__played = [];
    window.__volume = 1;
    window.AudioContext = class extends EventTarget {
      state = "running";
      currentTime = 0;
      destination = {};
      resume = async () => {};
      close = async () => {};
      decodeAudioData = async (data) => data.byteLength;
      createGain = () => ({
        gain: { setTargetAtTime: (value) => (window.__volume = value) },
        connect: (next) => next,
        disconnect() {},
      });
      createBufferSource = () => ({
        connect: (next) => next,
        start: (_when, offset, length) =>
          window.__played.push([offset, length ?? null]),
        stop() {},
      });
    };
  });
});

const play = (page, to) =>
  page.evaluate((rank) => {
    window.__played = [];
    window.LuxaRankShow.play({ system: "strength", label: "Force", to: rank });
  }, to);
const played = (page) => page.evaluate(() => window.__played);
const show = (page) => page.getByRole("dialog", { name: /^Force : rang/ });
const next = (page) => page.getByRole("button", { name: "Continuer" });

test("chaque rang a son fichier, calé sur l'explosion", async ({ page }) => {
  test.slow();
  await page.goto("/dashboard.html");
  for (const rank of RANKS) {
    const file = page.waitForResponse(`**/assets/son-badge-${rank}.mp3`);
    await play(page, rank);
    expect((await file).ok()).toBe(true);
    await expect(show(page)).toBeVisible();
    // Un toucher passe à l'explosion : le son saute au même endroit.
    await show(page)
      .locator("canvas")
      .click({ position: { x: 20, y: 300 } });
    await expect.poll(async () => (await played(page)).length).toBe(2);
    const [[start, charge], [boom, end]] = await played(page);
    expect(start).toBe(0);
    expect(boom).toBeCloseTo(charge + 0.24, 5);
    expect(end).toBeNull();
    await next(page).click();
    await expect(show(page)).toBeHidden();
  }
});

test("« Couper le son » vaut aussi pour le badge suivant", async ({ page }) => {
  await page.goto("/dashboard.html");
  await play(page, "bronze");
  await page.getByRole("button", { name: "Couper le son" }).click();
  expect(await page.evaluate(() => window.__volume)).toBe(0);
  await page.keyboard.press("Escape");
  await expect(show(page)).toBeHidden();
  await page.evaluate(() => (window.__volume = 1));
  await play(page, "argent");
  await expect(
    page.getByRole("button", { name: "Activer le son" }),
  ).toBeVisible();
  expect(await page.evaluate(() => window.__volume)).toBe(0);
});

test("mouvement réduit : l'explosion seule, sans la montée", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/dashboard.html");
  await play(page, "or");
  await expect(next(page)).toBeVisible();
  expect(await played(page)).toEqual([[2.5, null]]);
});

test("son illisible : l'animation se joue sans bruit", async ({ page }) => {
  await page.goto("/dashboard.html");
  await page.evaluate(() => {
    window.fetch = () => Promise.reject(new Error("hors ligne"));
  });
  await play(page, "bronze");
  await expect(show(page)).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Couper le son" }),
  ).toBeHidden();
  expect(await played(page)).toEqual([]);
});
