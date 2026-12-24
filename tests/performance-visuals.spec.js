// Mes données · Performances : SBD, course à pied et HYROX illustrés
// (js/performance-visuals.js).
import { expect, SAMPLE_PROFILE, seedStorage, test } from "./fixtures.js";

test.use({ supabaseMode: "member" });

const mark = (page, key) => page.locator(`[data-performance-mark="${key}"]`);
const summary = (page, system) =>
  page.locator(`[data-performance-summary="${system}"]`);

async function open(page, performance) {
  await seedStorage(page, {
    "luxa-fit-profile-v1": SAMPLE_PROFILE,
    ...(performance ? { "luxa-fit-performance-v1": performance } : {}),
  });
  await page.goto("/dashboard.html#saisie");
}

test("sans performance : badges verrouillés, et les champs pour commencer", async ({
  page,
}) => {
  await open(page);
  for (const [system, name] of [
    ["strength", "Force"],
    ["running", "Course"],
    ["hyrox", "HYROX"],
  ]) {
    await expect(summary(page, system)).toContainText(
      `Pas encore de rang ${name}`,
    );
  }
  await expect(page.locator(".performance-medal.is-locked")).toHaveCount(16);
  await expect(page.locator("[data-performance-course]")).toBeHidden();
  await expect(page.locator("#saisie")).not.toContainText(
    /NaN|undefined|Infinity|Aucun chrono/,
  );
  await expect(page.getByLabel("Squat")).toBeEditable();
});

test("SBD : barre, badge et charge du rang suivant suivent la saisie", async ({
  page,
}) => {
  await open(page, { bench: 95, squat: 140, deadlift: 170 });
  await expect(mark(page, "squat")).toContainText("140 kg");
  await expect(mark(page, "squat")).toContainText(
    "Barre de 20 kg + 60 kg de chaque côté",
  );
  await expect(summary(page, "strength")).toContainText("Total : 405 kg");
  await expect(summary(page, "strength")).not.toContainText("Aperçu");

  const limits = await page.evaluate(() =>
    window.luxaFitPerformance.getRankLimits("squat"),
  );
  const chad = limits.find(({ key }) => key === "chad").value;
  await page.getByLabel("Squat").fill(String(chad));
  await expect(mark(page, "squat").locator(".performance-rank")).toHaveText(
    "Chad",
  );
  await expect(mark(page, "squat").locator("img")).toHaveAttribute(
    "src",
    "assets/mouvement-squat-chad.webp",
  );
  await expect(mark(page, "squat")).toContainText("Ultime :");
  await expect(summary(page, "strength")).toContainText("Aperçu");
  await page
    .getByRole("button", { name: /Enregistrer mes performances/ })
    .click();
  await expect(summary(page, "strength")).not.toContainText("Aperçu");
});

test("SBD : la barre porte les bons disques, du plus lourd au plus léger", async ({
  page,
}) => {
  // (127,5 - 20) / 2 = 53,75 = 25 + 25 + 2,5 + 1,25 ; (90 - 20) / 2 = 35 = 25 + 10.
  await open(page, { bench: 90, squat: 127.5, deadlift: 110 });
  const plates = (key) =>
    mark(page, key)
      .locator(".performance-plate")
      .evaluateAll((all) => all.map((plate) => plate.getAttribute("fill")));
  const both = (...side) => [...side, ...side];
  const [red, blue, green, black, silver] = [
    "#d9262e",
    "#1f6fe0",
    "#1fa34a",
    "#08090a",
    "#c3c9ce",
  ];
  expect(await plates("squat")).toEqual(both(red, red, black, silver));
  expect(await plates("bench")).toEqual(both(red, green));
  expect(await plates("deadlift")).toEqual(both(red, blue));
});

test("course : allure par kilomètre, et le rang de la distance la moins avancée", async ({
  page,
}) => {
  await open(page, { fiveKm: "25:00", halfMarathon: "2:00:00" });
  await expect(mark(page, "fiveKm")).toContainText("5:00");
  await expect(mark(page, "fiveKm")).toContainText("12 km/h de moyenne");
  await expect(mark(page, "tenKm")).toContainText("Pas encore noté");
  const rank = await page.evaluate(
    () => window.luxaFitPerformance.getMemberRanks().running,
  );
  await expect(
    summary(page, "running").locator(`.rank-logo.rank-${rank}`),
  ).toBeVisible();
  await expect(summary(page, "running")).toContainText("Semi-marathon");
});

test("HYROX : frise de la course et badges des stations", async ({ page }) => {
  await open(page, { hyrox: "1:18:00" });
  await page.evaluate(() => {
    const race = window.luxaHyroxRaceData;
    const times = race
      .getSnapshot()
      .segments.map(({ id, kind }) => [id, kind === "run" ? 300 : 240]);
    race.updateRace(Object.fromEntries(times), 360, {});
  });
  const course = page.locator("[data-performance-course]");
  await expect(course).toContainText("8 courses");
  await expect(course.locator(".performance-course-line span")).toHaveCount(16);
  await expect(course).toContainText("40:00");
  await expect(course).toContainText("32:00");
  const badges = await page.evaluate(() =>
    window.LuxaRankBadges.detail("hyrox")
      .filter(({ part }) => part)
      .map(({ rank }) => window.luxaFitPerformance.getRankName(rank)),
  );
  const stations = page.getByRole("list", { name: "Mes badges de station" });
  await expect(stations.locator(".performance-rank")).toHaveText(badges);
  await expect(summary(page, "hyrox")).toContainText("Chrono : 1:18:00");
});

test.describe("alignement des stations", () => {
  test.use({ realFonts: true });

  test("HYROX : temps, rang et objectif alignés dans chaque rangée de badges", async ({
    page,
  }) => {
    await open(page, { hyrox: "1:18:00" });
    await page.evaluate(() => {
      const race = window.luxaHyroxRaceData;
      const times = race
        .getSnapshot()
        .segments.map(({ id, kind }) => [id, kind === "run" ? 309 : 296]);
      race.updateRace(Object.fromEntries(times), 360, {});
    });
    const cards = page
      .getByRole("list", { name: "Mes badges de station" })
      .getByRole("listitem");
    await expect(cards).toHaveCount(9);
    // Le plus long des objectifs : il doit prendre autant de lignes que les autres.
    await expect(cards.filter({ hasText: "Champion : " })).not.toHaveCount(0);
    await page.evaluate(() => document.fonts.ready);
    const tops = await cards.evaluateAll((all) =>
      all.map((card) =>
        [
          card,
          ...card.querySelectorAll(
            "strong, .performance-station-value, .performance-rank, .performance-mark-goal",
          ),
        ].flatMap((node) => {
          const { top, bottom } = node.getBoundingClientRect();
          return node.matches("strong")
            ? [Math.round(top)]
            : [Math.round(top), Math.round(bottom)];
        }),
      ),
    );
    // Les cartes d'une même rangée ont le même haut : tout le reste aussi.
    const rows = Map.groupBy(tops, ([top]) => top);
    expect(rows.size).toBeLessThan(9);
    for (const row of rows.values()) {
      for (const card of row) expect(card).toEqual(row[0]);
    }
  });
});

test("questionnaire d'inscription : les champs seuls", async ({ page }) => {
  await page.goto("/dashboard.html?questionnaire");
  await expect(page.locator("html")).toHaveClass(/is-questionnaire/);
  for (const visual of [
    summary(page, "strength"),
    mark(page, "squat"),
    page.locator("[data-performance-stations]"),
  ]) {
    await expect(visual).toHaveCSS("display", "none");
  }
});
