import { test, expect, PAGES } from "./fixtures.js";

test.describe("Pages et navigation", () => {
  for (const { path, title } of PAGES) {
    test(`${path} se charge sans erreur`, async ({ page }) => {
      const response = await page.goto(path);
      expect(response.status()).toBe(200);
      await expect(page).toHaveTitle(title);
      await expect(page).toHaveTitle(/LUXA FIT/);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await expect(page.getByRole("banner")).toBeVisible();
      await expect(page.locator("html")).toHaveAttribute("lang", "fr");
    });
  }

  test("une adresse inconnue affiche la page 404", async ({ page }) => {
    // Le navigateur journalise lui-même le statut 404 du document : attendu ici.
    test.info().annotations.push({ type: "expected-404" });
    const response = await page.goto("/cette-page-n-existe-pas");
    expect(response.status()).toBe(404);
    await expect(page).toHaveTitle(/Page introuvable/);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  });

  test("la navigation principale mène aux pages du site", async ({ page }) => {
    // Quatre rubriques, identiques pour le visiteur et le membre.
    const targets = [
      { name: "Entraînement", url: /training\.html$/ },
      { name: "Nutrition", url: /nutrition\.html$/ },
      { name: "Mentalité", url: /mentalite\.html$/ },
    ];
    for (const { name, url } of targets) {
      await page.goto("/index.html");
      const link = page
        .locator(".nav")
        .getByRole("link", { name: new RegExp(`${name}$`) });
      await link.click();
      await expect(page).toHaveURL(url);
      await expect(
        page.locator(".nav").getByRole("link", {
          name: new RegExp(`${name}$`),
          includeHidden: true,
        }),
      ).toHaveAttribute("aria-current", "page");
    }
  });

  test("un programme d'entraînement est marqué dans la rubrique Entraînement", async ({
    page,
  }) => {
    await page.goto("/physique.html");
    await expect(
      page.locator(".nav").getByRole("link", {
        name: /Entraînement$/,
        includeHidden: true,
      }),
    ).toHaveAttribute("aria-current", "true");
  });

  const PROGRAMS = {
    Musculation: /physique\.html$/,
    "Force SBD": /force\.html$/,
    HYROX: /hyrox\.html$/,
    "Course à pied": /course\.html$/,
  };

  test("la liste « Entraînement » mène aux quatre programmes", async ({
    page,
    isMobile,
  }) => {
    test.skip(isMobile, "Sur téléphone, la barre mène à la page Entraînement.");
    await page.goto("/index.html");
    const list = page.locator(".nav-programs");
    for (const [name, url] of Object.entries(PROGRAMS)) {
      await page.mouse.move(0, 400);
      await expect(list).toBeHidden();
      await page
        .locator(".nav")
        .getByRole("link", { name: "Entraînement" })
        .hover();
      await list.getByRole("link", { name }).click();
      await expect(page).toHaveURL(url);
      await expect(
        list.getByRole("link", { name, includeHidden: true }),
      ).toHaveAttribute("aria-current", "page");
    }
  });

  test("la liste « Entraînement » s'utilise au clavier", async ({
    page,
    isMobile,
  }) => {
    test.skip(isMobile, "Sur téléphone, la barre mène à la page Entraînement.");
    await page.goto("/index.html");
    const toggle = page.getByRole("button", {
      name: "Programmes d'entraînement",
    });
    const list = page.locator(".nav-programs");
    await toggle.focus();
    await page.keyboard.press("Enter");
    await expect(toggle).toHaveAttribute("aria-expanded", "true");
    await list.getByRole("link", { name: "Musculation" }).focus();
    await page.keyboard.press("Escape");
    await expect(list).toBeHidden();
    await expect(toggle).toBeFocused();
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
  });

  test("le lien « Mon compte » de l'en-tête ouvre la page Compte", async ({
    page,
  }) => {
    await page.goto("/index.html");
    await page
      .getByRole("banner")
      .getByRole("link", { name: "Mon compte" })
      .click();
    await expect(page).toHaveURL(/compte\.html$/);
  });

  test("le lien d'évitement donne le focus au contenu", async ({ page }) => {
    await page.goto("/dashboard.html");
    const skip = page.getByRole("link", { name: "Aller au contenu" });
    // Premier élément atteignable au clavier.
    const firstFocusable = await page.evaluate(
      () =>
        document.querySelector(
          'a[href], button, input, select, textarea, [tabindex]:not([tabindex="-1"])',
        )?.textContent,
    );
    expect(firstFocusable?.trim()).toBe("Aller au contenu");
    // Safari ne parcourt pas les liens avec Tab par défaut : focus direct.
    await skip.focus();
    await page.keyboard.press("Enter");
    await expect(page.locator("main")).toBeFocused();
  });
});

test.describe("Écran d'intro", () => {
  test.use({ skipIntro: false });

  test("l'intro disparaît puis n'est plus rejouée dans la session", async ({
    page,
  }) => {
    await page.goto("/index.html");
    const loader = page.locator("#loader");
    await expect(loader).toHaveClass(/done/, { timeout: 5_000 });
    expect(
      await page.evaluate(() => sessionStorage.getItem("luxa-intro-seen")),
    ).toBe("1");

    await page.reload();
    await expect(page.locator("html")).toHaveClass(/intro-seen/);
  });

  // Chaque navigateur de test a sa règle pour le son : un faux AudioContext
  // la fixe et note les sons lancés.
  const fakeAudio = (page, allowed) =>
    page.addInitScript((startsAllowed) => {
      window.__sounds = [];
      let touched = startsAllowed;
      window.AudioContext = class extends EventTarget {
        state = "suspended";
        destination = {};
        resume() {
          if (!touched) return new Promise(() => {});
          this.state = "running";
          this.dispatchEvent(new Event("statechange"));
          return Promise.resolve();
        }
        close() {
          this.state = "closed";
          return Promise.resolve();
        }
        decodeAudioData = async (data) => data.byteLength;
        createGain = () => ({ gain: {}, connect: (next) => next });
        createBufferSource = () => ({
          connect: (next) => next,
          start(_when, offset) {
            window.__sounds.push(offset < 2.5 ? "lettres" : "coupure");
          },
        });
      };
      window.addEventListener("click", () => (touched = true), true);
    }, allowed);
  const sounds = (page) => page.evaluate(() => window.__sounds);

  test("son autorisé : il part avec les lettres, puis avec la coupure", async ({
    page,
  }) => {
    await fakeAudio(page, true);
    await page.goto("/index.html");
    const loader = page.locator("#loader");
    await expect(loader).toHaveClass(/done/, { timeout: 5_000 });
    await expect(page.locator(".loader-hint")).toBeHidden();
    await expect.poll(() => sounds(page)).toEqual(["lettres", "coupure"]);
  });

  test("son bloqué : muet, puis un toucher relance l'animation avec le son", async ({
    page,
  }) => {
    await fakeAudio(page, false);
    await page.goto("/index.html", { waitUntil: "commit" });
    const loader = page.locator("#loader");
    await expect(page.getByText("Appuie pour le son")).toBeVisible();
    expect(await sounds(page)).toEqual([]);
    await loader.dispatchEvent("click");
    await expect.poll(() => sounds(page)).toContain("lettres");
    await expect(page.locator(".loader-hint")).toBeHidden();
    await expect(loader).toHaveClass(/done/, { timeout: 5_000 });
    await expect.poll(() => sounds(page)).toEqual(["lettres", "coupure"]);
  });

  test("son bloqué et écran jamais touché : la page s'ouvre sans bruit", async ({
    page,
  }) => {
    await fakeAudio(page, false);
    await page.goto("/index.html");
    await expect(page.locator("#loader")).toBeHidden({ timeout: 5_000 });
    expect(await sounds(page)).toEqual([]);
  });

  test("l'intro s'ouvre sur la page, et un toucher la passe", async ({
    page,
  }) => {
    await fakeAudio(page, true);
    await page.goto("/index.html");
    const loader = page.locator("#loader");
    await expect(loader).toHaveClass(/is-playing/);
    // Un logo entier et ses quatre lettres, dans chaque moitié de l'écran.
    await expect(loader.locator(".loader-half")).toHaveCount(2);
    await expect(loader.locator(".loader-letter")).toHaveCount(8);
    await loader.dispatchEvent("click");
    await expect(loader).toHaveClass(/done/, { timeout: 500 });
    await expect(loader).toBeHidden();
    await expect(page.getByRole("heading", { level: 1 })).toBeInViewport();
  });

  test("mouvement réduit : aucune animation, la page s'affiche", async ({
    page,
  }) => {
    await fakeAudio(page, true);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/index.html");
    const loader = page.locator("#loader");
    await expect(loader).toBeHidden({ timeout: 5_000 });
    expect(
      await loader.evaluate(
        (element) => element.getAnimations({ subtree: true }).length,
      ),
    ).toBe(0);
    expect(await sounds(page)).toEqual([]);
  });
});
