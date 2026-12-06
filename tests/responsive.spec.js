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
    await expect(nav.getByRole("link", { name: /Dashboard$/ })).toBeVisible();

    await page.keyboard.press("Escape");
    await expect(nav).not.toHaveClass(/open/);
    await expect(nav).toBeHidden();
    await expect(toggle).toBeFocused();
    await expect(toggle).toHaveAccessibleName("Ouvrir le menu");
  });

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
        .getByRole("link", { name: "Dashboard" }),
    ).toBeVisible();
  });
});
