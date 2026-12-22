import { test, expect, seedStorage, inDays } from "./fixtures.js";

// Page HYROX unique (fusion HYROX / Hybride) : une question, deux formules, et
// l'ancienne adresse du programme Hybride qui y mène toujours.
test.use({ supabaseMode: "member" });

const LOG = "luxa-fit-training-log-v1";
const choice = (page) =>
  page.getByRole("navigation", { name: "Combien de séances par jour ?" });

test("le choix des séances par jour change de questionnaire", async ({
  page,
}) => {
  await page.goto("/hyrox.html");
  const links = choice(page).getByRole("link");
  await expect(links).toHaveCount(2);
  await expect(links.nth(0)).toHaveAttribute("aria-current", "true");
  await expect(page.getByLabel("Rang visé")).toBeVisible();

  await links.nth(1).click();
  await expect(page).toHaveURL(/hyrox\.html\?formule=2#seances-par-jour$/);
  await expect(links.nth(1)).toHaveAttribute("aria-current", "true");
  await expect(links.nth(0)).not.toHaveAttribute("aria-current", "true");
  await expect(page.getByLabel("Distance course")).toBeVisible();
  await expect(page.getByLabel("Rang visé")).toHaveCount(0);
  // L'analyse des splits reste disponible dans les deux formules.
  await expect(page.locator("#analyse-temps")).toBeVisible();
});

for (const formula of [1, 2]) {
  test(`formule ${formula} : le choix est la première question, juste au-dessus du rythme`, async ({
    page,
  }) => {
    await page.goto(`/hyrox.html?formule=${formula}#seances-par-jour`);
    const block = page.locator("[data-hyrox-formulas]");
    const rhythm = page.locator("[data-program-rhythm]");
    // Au changement de formule, la page revient sur le choix.
    await expect(block).toBeInViewport({ ratio: 1 });
    await expect(rhythm).toBeVisible();
    const [above, below] = [
      await block.boundingBox(),
      await rhythm.boundingBox(),
    ];
    const gap = below.y - (above.y + above.height);
    expect(gap).toBeGreaterThanOrEqual(0);
    expect(gap).toBeLessThan(60);
    expect(Math.abs(above.width - below.width)).toBeLessThan(2);
  });
}

test("ancienne adresse : hybride.html ouvre la formule à 2 séances par jour", async ({
  page,
}) => {
  await page.goto("/hybride.html#programme").catch(() => {});
  await expect(page).toHaveURL(/hyrox\.html\?formule=2#programme$/);
  await expect(page.locator("[data-hybrid-validate]")).toBeVisible();
});

test("programme reçu d'un autre onglet : la page passe à sa formule", async ({
  page,
}) => {
  await page.goto("/hyrox.html#seances-par-jour");
  await expect(page.locator("[data-hyrox-validate]")).toBeVisible();
  await page.evaluate(
    ([key, since]) => {
      localStorage.setItem(
        key,
        JSON.stringify({
          format: 3,
          sessions: [],
          programs: { hybrid: { since, settings: { perDay: 2 } } },
        }),
      );
      window.dispatchEvent(new StorageEvent("storage", { key }));
    },
    [LOG, inDays(0)],
  );
  await expect(page).toHaveURL(/formule=2#programme$/);
  await expect(page.locator("#hybrid-program-results")).toBeAttached();
  await expect(choice(page)).toBeHidden();
});

test("après l'abandon, le choix revient", async ({ page }) => {
  await seedStorage(page, {
    [LOG]: {
      format: 3,
      sessions: [],
      programs: { hybrid: { since: inDays(-3), settings: { perDay: 2 } } },
    },
  });
  await page.goto("/hyrox.html");
  await expect(choice(page)).toBeHidden();
  await page.getByRole("button", { name: "Abandonner le programme" }).click();
  await page.getByRole("button", { name: "Oui, abandonner" }).click();
  await expect(choice(page)).toBeVisible();
});

test("deux programmes d'avant la règle : les deux restent accessibles", async ({
  page,
}) => {
  const program = { since: inDays(-3), settings: {} };
  await seedStorage(page, {
    [LOG]: {
      format: 3,
      sessions: [],
      programs: { hyrox: program, hybrid: program },
    },
  });
  await page.goto("/hyrox.html?formule=1");
  await expect(page.locator("#hyrox-program-results")).toBeAttached();
  await choice(page)
    .getByRole("link", { name: /2 séances par jour/ })
    .click();
  await expect(page.locator("#hybrid-program-results")).toBeAttached();
});
