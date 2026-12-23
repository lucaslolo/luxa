import { test, expect, PAGES } from "./fixtures.js";

// Ces tests tournent dans chaque projet (desktop et mobiles) de la config.
// Le Dashboard et les programmes sont réservés aux membres connectés.
test.use({ supabaseMode: "member" });

test.describe("Responsive", () => {
  // Mesures de mise en page : les vraies polices sont indispensables.
  test.use({ realFonts: true });

  for (const { path } of PAGES) {
    test(`${path} ne déborde pas horizontalement`, async ({ page }) => {
      await page.goto(path);
      await page.evaluate(() => document.fonts.ready);
      // Le contenu se révèle au défilement : on parcourt la page entière.
      await page.evaluate(async () => {
        for (let y = 0; y < document.body.scrollHeight; y += 600) {
          window.scrollTo(0, y);
          await new Promise((resolve) => requestAnimationFrame(resolve));
        }
        window.scrollTo(0, 0);
      });
      const overflow = await page.evaluate(() => {
        const width = document.documentElement.clientWidth;
        const offenders = [...document.querySelectorAll("body *")]
          .filter((element) => {
            const rect = element.getBoundingClientRect();
            const style = getComputedStyle(element);
            return (
              rect.width > 0 &&
              rect.right > width + 1 &&
              style.position !== "fixed" &&
              !element.closest("[hidden], .loader, .skip-link")
            );
          })
          .slice(0, 5)
          .map(
            (element) =>
              `${element.tagName.toLowerCase()}.${[...element.classList].join(".")}`,
          );
        return {
          scrollWidth: document.documentElement.scrollWidth,
          width,
          offenders,
        };
      });
      expect(
        overflow.scrollWidth,
        `éléments qui dépassent : ${overflow.offenders.join(", ")}`,
      ).toBeLessThanOrEqual(overflow.width);
    });
  }

  test("menu mobile : s'ouvre, se ferme avec Échap et rend le focus", async ({
    page,
    isMobile,
  }) => {
    test.skip(!isMobile, "Menu burger réservé aux écrans étroits.");
    await page.goto("/index.html");
    const toggle = page.locator(".menu-toggle");
    // Menu fermé = masqué : on le cible par sa classe, pas par son rôle.
    const nav = page.locator(".nav");

    await expect(toggle).toBeVisible();
    await expect(nav).toBeHidden();
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    await toggle.click();
    await expect(nav).toHaveClass(/open/);
    await expect(nav).toBeVisible();
    await expect(toggle).toHaveAccessibleName("Fermer le menu");
    await expect(toggle).toHaveAttribute("aria-expanded", "true");
    await expect(nav.getByRole("link", { name: /Mes données$/ })).toBeVisible();

    await page.keyboard.press("Escape");
    await expect(nav).not.toHaveClass(/open/);
    await expect(nav).toBeHidden();
    await expect(toggle).toBeFocused();
    await expect(toggle).toHaveAccessibleName("Ouvrir le menu");
  });

  test("menu mobile membre : les 5 liens sont atteignables, sans débordement", async ({
    page,
    isMobile,
  }) => {
    test.skip(!isMobile, "Menu burger réservé aux écrans étroits.");
    await page.goto("/dashboard.html");
    await expect(page.locator('html[data-account="member"]')).toBeAttached();
    await page.evaluate(() => document.fonts.ready);
    await page.locator(".menu-toggle").click();
    const nav = page.locator(".nav");
    for (const name of [
      "Accueil",
      "Programmes",
      "Progression",
      "Classements",
      "Mes données",
    ]) {
      const link = nav.getByRole("link", { name: new RegExp(`${name}$`) });
      await link.scrollIntoViewIfNeeded();
      await expect(link).toBeInViewport();
    }
    const fits = await nav.evaluate(
      (element) => element.scrollWidth <= element.clientWidth,
    );
    expect(fits).toBe(true);
  });

  // Membre : « Mes données » est le dernier lien du menu.
  test("l'accueil : le lien Mes données tient dans l'en-tête", async ({
    page,
    isMobile,
  }) => {
    await page.goto("/index.html");
    await page.evaluate(() => document.fonts.ready);
    const nav = page.locator(".header .nav");
    if (isMobile) {
      await page.locator(".menu-toggle").click();
      await expect(
        nav.getByRole("link", { name: /Mes données$/ }),
      ).toBeVisible();
      return;
    }
    await expect(nav.getByRole("link", { name: "Mes données" })).toBeVisible();
    const fits = await page.evaluate(() => {
      const header = document.querySelector(".header");
      const nav = document.querySelector(".header .nav");
      return {
        header: header.scrollWidth <= header.clientWidth,
        nav: nav.scrollWidth <= nav.clientWidth,
      };
    });
    expect(fits).toEqual({ header: true, nav: true });
  });

  // Tablette (761 à 960 px) : la navigation complète reste sur une ligne,
  // dans les deux univers (4 rubriques pour le visiteur, 4 liens pour un membre).
  for (const [universe, mode] of [
    ["membre", "member"],
    ["visiteur", "fake"],
  ]) {
    test.describe(`navigation ${universe}`, () => {
      test.use({ supabaseMode: mode });
      for (const width of [761, 800, 960]) {
        test(`tablette ${width} px (${universe}) : les liens de navigation tiennent sur une ligne`, async ({
          page,
          isMobile,
        }) => {
          test.skip(
            isMobile,
            "Largeur de tablette vérifiée sur les projets desktop.",
          );
          await page.setViewportSize({ width, height: 900 });
          for (const path of ["/index.html", "/hyrox.html?formule=2"]) {
            await page.goto(path);
            await expect(
              page.locator(
                `html[data-account="${mode === "member" ? "member" : "visitor"}"]`,
              ),
            ).toBeAttached();
            await page.evaluate(() => document.fonts.ready);
            await expect(
              page.getByRole("button", { name: "Ouvrir le menu" }),
            ).toBeHidden();
            const layout = await page.evaluate(() => {
              const header = document.querySelector(".header");
              const nav = header.querySelector(".nav");
              const links = [...nav.querySelectorAll("a")];
              // « Accueil » ne peut pas passer à la ligne : hauteur d'une ligne.
              const oneLine = links
                .find((link) => link.textContent.trim() === "Accueil")
                .getBoundingClientRect().height;
              return {
                header: header.getBoundingClientRect().height,
                navFits:
                  nav.getBoundingClientRect().height <= header.clientHeight,
                headerFits: header.scrollWidth <= header.clientWidth,
                wrapped: links
                  .filter(
                    (link) => link.getBoundingClientRect().height > oneLine + 1,
                  )
                  .map((link) => link.textContent.trim()),
              };
            });
            expect(layout, path).toEqual({
              header: 78,
              navFits: true,
              headerFits: true,
              wrapped: [],
            });
          }
        });
      }
    });
  }

  test("desktop : la navigation est visible sans menu burger", async ({
    page,
    isMobile,
  }) => {
    test.skip(isMobile, "Vérification desktop uniquement.");
    await page.goto("/index.html");
    await expect(
      page.getByRole("button", { name: "Ouvrir le menu" }),
    ).toBeHidden();
    await expect(
      page
        .getByRole("navigation", { name: "Navigation principale" })
        .getByRole("link", { name: "Programmes", exact: true }),
    ).toBeVisible();
  });
});
