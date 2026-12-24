import { test, expect } from "./fixtures.js";

// Page « Installer LUXA » : étapes iPhone et Android, et ses accès.

test.use({ supabaseMode: "member" });

test("les étapes sont données pour iPhone et pour Android", async ({
  page,
}) => {
  await page.goto("/installer.html");
  await expect(
    page.getByRole("heading", { level: 1, name: /Installer LUXA/ }),
  ).toBeVisible();
  const steps = page.getByRole("main").getByRole("list");
  await expect(steps).toHaveCount(2);
  await expect(steps.nth(0)).toContainText("Safari");
  await expect(steps.nth(0)).toContainText("Sur l'écran d'accueil");
  await expect(steps.nth(1)).toContainText("Chrome");
  await expect(steps.nth(1)).toContainText("Ajouter à l'écran d'accueil");
});

test("le membre y va depuis son compte et depuis le pied de page", async ({
  page,
}) => {
  await page.goto("/compte.html");
  await expect(
    page.locator(".footer").getByRole("link", { name: /Installer/ }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Voir comment faire" }).click();
  await expect(page).toHaveURL(/\/installer/);
});
