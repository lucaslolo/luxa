import {
  test,
  expect,
  seedStorage,
  inDays,
  PAGES,
  SAMPLE_PROFILE,
} from "./fixtures.js";

// Défauts d'affichage corrigés avec le lot D-3 : textes coupés, identifiants
// en double, vitrine de « Mes programmes » non accessible au clavier.
test.use({ realFonts: true });

const cutTexts = (page, selector) =>
  page
    .locator(selector)
    .evaluateAll((nodes) =>
      nodes
        .filter(
          (node) => node.offsetWidth && node.scrollWidth > node.offsetWidth + 2,
        )
        .map((node) => node.textContent.trim()),
    );

for (const width of [320, 768, 1024, 1280]) {
  test(`accueil : aucun titre ni réseau coupé à ${width} px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.goto("/");
    await page.evaluate(() => document.fonts.ready);
    expect(
      await cutTexts(
        page,
        ".pillar-row h3, .social-name, .social-card strong, .social-action",
      ),
    ).toEqual([]);
  });
}

test("accueil : pas de flèche sur les réseaux sociaux en mobile", async ({
  page,
}) => {
  await page.goto("/");
  const arrows = page.locator(".social-arrow");
  await expect(arrows).toHaveCount(3);
  for (const width of [320, 390, 760]) {
    await page.setViewportSize({ width, height: 800 });
    for (const arrow of await arrows.all()) await expect(arrow).toBeHidden();
  }
  await page.setViewportSize({ width: 1280, height: 800 });
  await expect(arrows.first()).toBeVisible();
});

for (const width of [320, 390, 768, 1024, 1280]) {
  test(`accueil : les semaines types tiennent à ${width} px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.goto("/");
    await page.evaluate(() => document.fonts.ready);
    expect(
      await cutTexts(
        page,
        ".week-board td, .week-board td strong, .week-board th, .week-board button, .week-board-controls",
      ),
    ).toEqual([]);
    expect(
      await page.evaluate(
        () =>
          document.documentElement.scrollWidth -
          document.documentElement.clientWidth,
      ),
    ).toBeLessThanOrEqual(0);
  });
}

// Le rendu des polices varie d'un système à l'autre (GitHub : texte plus large).
test("accueil : les boutons des semaines types passent à la ligne si le texte est plus large", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await page.goto("/");
  await page.evaluate(() => document.fonts.ready);
  await page.addStyleTag({
    content: ".week-board-controls button { letter-spacing: 0.8px; }",
  });
  expect(
    await cutTexts(page, ".week-board button, .week-board-controls"),
  ).toEqual([]);
});

test("Mentalité : le titre tient à 320 px", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto("/mentalite.html");
  await page.evaluate(() => document.fonts.ready);
  expect(await cutTexts(page, "h1")).toEqual([]);
});

test.describe("membre", () => {
  test.use({ supabaseMode: "member" });

  test("deux objectifs sur la même mesure gardent des identifiants uniques", async ({
    page,
  }) => {
    const dates = { start: inDays(0), date: inDays(70) };
    await seedStorage(page, {
      "luxa-fit-profile-v1": SAMPLE_PROFILE,
      "luxa-fit-performance-v1": {
        bench: 100,
        squat: 140,
        deadlift: 170,
        fiveKm: "22:30",
        tenKm: "47:00",
        hyrox: "1:15:00",
      },
      "luxa-fit-goals-v1": {
        hyrox: { time: 4400, ...dates },
        hybrid: { hyroxTime: 4400, distance: 10, runTime: 2760, ...dates },
      },
    });
    await page.goto("/historique.html#ameliorer");
    const ids = await page
      .locator(".coach-progress-label")
      .evaluateAll((nodes) => nodes.map((node) => node.id));
    expect(ids.length).toBeGreaterThan(2);
    expect(new Set(ids).size).toBe(ids.length);
    // Objectif de 47:00 à 46:00 sans record antérieur : le cadran part de zéro.
    const run = page.getByRole("progressbar", { name: "10 km" });
    await expect(run).toHaveAttribute("aria-valuenow", "0");
    await expect(run).toContainText("47:00");
  });
});

for (const name of ["programmes", "classements", "historique"]) {
  test(`${name}.html : la vitrine défile au clavier sur mobile`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await page.goto(`/${name}.html`);
    await expect(page.locator(".account-gate-features")).toHaveAttribute(
      "tabindex",
      "0",
    );
  });
}

// L'iPhone dessine ↗ et ↘ comme des pastilles bleues : aucune sur téléphone.
const visibleArrows = (page) =>
  page.evaluate(() => {
    const walker = document.createTreeWalker(
      document.body,
      NodeFilter.SHOW_TEXT,
    );
    const found = [];
    while (walker.nextNode()) {
      const parent = walker.currentNode.parentElement;
      if (
        /[↗↘]/.test(walker.currentNode.data) &&
        parent.checkVisibility() &&
        !parent.closest("script, style")
      )
        found.push(parent.parentElement.textContent.trim());
    }
    return found;
  });

for (const mode of ["fake", "member"]) {
  test.describe(`flèches des liens, ${mode === "member" ? "membre" : "visiteur"}`, () => {
    test.use({ supabaseMode: mode });

    test("aucune sur téléphone, toujours là sur ordinateur", async ({
      page,
    }) => {
      test.slow();
      for (const path of [
        "index",
        "training",
        "physique",
        "force",
        "course",
        "hyrox",
        "nutrition",
        "mentalite",
        "programmes",
        "dashboard",
        "historique",
        "compte",
        "404",
      ]) {
        await page.setViewportSize({ width: 390, height: 844 });
        await page.goto(`/${path}.html`);
        await expect(page.locator("body")).toBeVisible();
        await expect(page.locator(".link-arrow").first()).toBeAttached();
        expect(await visibleArrows(page), path).toEqual([]);
      }
      await page.setViewportSize({ width: 1280, height: 800 });
      await page.goto("/mentalite.html");
      expect(await visibleArrows(page)).not.toEqual([]);
    });
  });
}

// Zoom du navigateur : un téléphone de 390 px n'a plus que 260 px à 150 %,
// 195 px à 200 %. Un seul élément trop large laisse un vide sur le côté.
for (const mode of ["fake", "member"]) {
  test.describe(`zoom du téléphone, ${mode === "member" ? "membre" : "visiteur"}`, () => {
    test.use({ supabaseMode: mode });

    for (const { path } of PAGES) {
      test(`${path} tient dans l'écran`, async ({ page }) => {
        if (mode === "member")
          await seedStorage(page, {
            "luxa-fit-profile-v1": SAMPLE_PROFILE,
            "luxa-fit-performance-v1": {
              bench: 100,
              squat: 140,
              deadlift: 170,
              fiveKm: "22:30",
              tenKm: "47:00",
              hyrox: "1:15:00",
            },
            "luxa-fit-training-log-v1": {
              sessions: [],
              starts: { physique: inDays(0) },
              programs: {
                physique: {
                  since: inDays(0),
                  settings: { duration: 60, days: 4 },
                },
              },
            },
          });
        await page.setViewportSize({ width: 390, height: 844 });
        await page.goto(path);
        await page.evaluate(() => document.fonts.ready);
        for (const width of [780, 260, 195]) {
          await page.setViewportSize({ width, height: 2 * width });
          await expect
            .poll(
              () =>
                page.evaluate(
                  () =>
                    document.documentElement.scrollWidth -
                    document.documentElement.clientWidth,
                ),
              { message: `${width} px` },
            )
            .toBeLessThanOrEqual(0);
        }
      });
    }
  });
}
