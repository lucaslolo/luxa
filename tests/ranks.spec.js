import {
  test,
  expect,
  seedStorage,
  inDays,
  SAMPLE_PROFILE,
  selectDuration,
} from "./fixtures.js";

const PERFORMANCE_KEY = "luxa-fit-performance-v1";
const BASE = {
  bench: 60,
  squat: 80,
  deadlift: 100,
  fiveKm: "28:00",
  tenKm: "58:30",
  hyrox: "1:50:00",
};

test.describe("Rangs : une échelle pour tout le monde", () => {
  test("chaque rang dit à qui il correspond, de Bronze (débutant) à Chad", async ({
    page,
  }) => {
    await page.goto("/course.html");
    const ladder = page.getByRole("list", { name: "Rangs de course à pied" });
    const bronze = ladder.locator('[data-rank-key="bronze"]');
    await expect(bronze).toContainText("Tu débutes");
    await expect(bronze).toContainText("5 km ≤ 35:00");
    await expect(bronze).toContainText("Semi ≤ 2:41:00");
    await expect(bronze).toContainText("Marathon ≤ 5:30:00");
    await expect(ladder.locator('[data-rank-key="chad"]')).toContainText(
      "top 1 %",
    );

    await page.goto("/force.html");
    await expect(
      page
        .getByRole("list", { name: "Rangs de force" })
        .locator('[data-rank-key="bronze"]'),
    ).toContainText("Développé couché 35 kg (×0,5)");
  });

  test("Musculation : le développement musculaire, sans charge ni rang d'auteur", async ({
    page,
  }) => {
    await page.goto("/physique.html");
    const ladder = page.getByRole("list", { name: "Rangs de musculation" });
    await expect(ladder.locator('[data-rank-key="bronze"]')).toContainText(
      "Tu débutes",
    );
    await expect(ladder.locator('[data-rank-key="or"]')).toContainText(
      "Moyenne 4,5 sur 10",
    );
    await expect(ladder).not.toContainText("kg");
    await expect(ladder).not.toContainText("Rang actuel");
  });
});

test.describe("Badges de rang", () => {
  // Planche et case (0 à 5) réellement affichées par un badge.
  const badgeOf = (locator) =>
    locator.evaluate((element) => {
      const style = getComputedStyle(element);
      return [
        style.backgroundImage.match(/rangs?-[\w-]+\.webp/)?.[0] ?? "aucune",
        parseFloat(style.backgroundPositionX) / 20,
      ];
    });

  for (const [path, sheet] of [
    ["/force.html", "rangs-sbd.webp"],
    ["/course.html", "rangs-course.webp"],
    ["/hyrox.html", "rangs-hyrox-coureur.webp"],
    ["/physique.html", "rangs-musculation.webp"],
  ]) {
    test(`${path} montre les sept badges de son sport, dans l'ordre`, async ({
      page,
    }) => {
      const response = await page.request.get(`/assets/${sheet}`);
      expect(response.status()).toBe(200);
      await page.goto(path);
      const dots = page.locator("[data-performance-ranks] .rank-dot");
      await expect(dots).toHaveCount(7);
      for (let index = 0; index < 6; index += 1) {
        expect(await badgeOf(dots.nth(index))).toEqual([sheet, index]);
      }
      const ultimate = sheet.replace("rangs-", "rang-ultime-");
      expect((await badgeOf(dots.nth(6)))[0]).toBe(ultimate);
      const image = await page.request.get(`/assets/${ultimate}`);
      expect(image.status()).toBe(200);
    });
  }

  test.describe("membre", () => {
    test.use({ supabaseMode: "member" });

    test("chaque sport a son badge ; sans rang, l'étoile neutre reste", async ({
      page,
    }) => {
      await seedStorage(page, {
        "luxa-fit-profile-v1": SAMPLE_PROFILE,
        [PERFORMANCE_KEY]: { ...BASE, hyrox: "" },
      });
      await page.goto("/dashboard.html#saisie");
      const mark = (system) =>
        page.locator(`[data-member-rank="${system}"] .rank-logo-mark`);
      await expect(
        page.getByRole("img", { name: "Rang Force : Argent" }),
      ).toBeVisible();
      expect(await badgeOf(mark("strength"))).toEqual(["rangs-sbd.webp", 1]);
      expect((await badgeOf(mark("running")))[0]).toBe("rangs-course.webp");
      expect((await badgeOf(mark("hyrox")))[0]).toBe("aucune");
    });

    // Profil homme de 75 kg : Ultime demande 150 / 210 / 255 kg.
    for (const [deadlift, name] of [
      [252.5, "Chad"],
      [255, "Ultime"],
    ]) {
      test(`soulevé de terre à ${deadlift} kg : rang ${name}, volume Chad`, async ({
        page,
      }) => {
        await seedStorage(page, {
          "luxa-fit-profile-v1": SAMPLE_PROFILE,
          [PERFORMANCE_KEY]: {
            bench: 150,
            squat: 210,
            deadlift,
            fiveKm: "15:05",
            tenKm: "31:20",
            hyrox: name === "Ultime" ? "0:57:00" : "0:57:01",
          },
        });
        await page.goto("/dashboard.html#saisie");
        const ranks = page.locator("[data-member-ranks]");
        for (const label of [`Force : ${name}`, "Course : Ultime"]) {
          await expect(
            ranks.getByRole("img", { name: `Rang ${label}` }),
          ).toBeVisible();
        }
        await expect(
          ranks.getByRole("img", { name: `Rang HYROX : ${name}` }),
        ).toBeVisible();
        const strength = ranks.locator('[data-member-rank="strength"]');
        await expect(strength).toContainText(
          name === "Ultime" ? "Rang maximal atteint." : "99 % vers Ultime",
        );
        // Les programmes ne connaissent pas Ultime.
        const known = await page.evaluate(() => {
          const performance = window.luxaFitPerformance;
          const tables = performance.getRankTables("homme");
          return {
            ranks: performance.getMemberRanks(),
            tables: [tables.strength, tables.running, tables.hyrox].map(
              (list) => list.map((rank) => rank.key).join(" "),
            ),
          };
        });
        expect(known.ranks).toEqual({
          strength: "chad",
          running: "chad",
          hyrox: "chad",
        });
        for (const keys of known.tables) {
          expect(keys).toBe("bronze argent or elite champion chad");
        }
      });
    }
  });
});

test.describe("Semi-marathon et marathon", () => {
  test.use({ supabaseMode: "member" });

  test("le Dashboard enregistre les chronos facultatifs et refuse une allure impossible", async ({
    page,
  }) => {
    await seedStorage(page, { [PERFORMANCE_KEY]: BASE });
    await page.goto("/dashboard.html#saisie");
    const form = page.locator("[data-performance-form]");
    await selectDuration(form, "Marathon (42,2 km)", "1:30:00");
    await form
      .getByRole("button", { name: /Enregistrer mes performances/ })
      .click();
    await expect(form.locator("[data-performance-status]")).toHaveAttribute(
      "data-state",
      "error",
    );

    await selectDuration(form, "Semi-marathon (21,1 km)", "2:05:00");
    await selectDuration(form, "Marathon (42,2 km)", "4:30:00");
    await form
      .getByRole("button", { name: /Enregistrer mes performances/ })
      .click();
    await expect(form.locator("[data-performance-status]")).toHaveAttribute(
      "data-state",
      "success",
    );
    const saved = await page.evaluate(
      (key) => JSON.parse(localStorage.getItem(key)),
      PERFORMANCE_KEY,
    );
    expect(saved).toMatchObject({
      halfMarathon: "2:05:00",
      marathon: "4:30:00",
    });
    // Les deux chronos partent vers le compte.
    await expect
      .poll(() =>
        page.evaluate(
          () => window.__fakeSupabaseTables.performances?.[0]?.marathon_seconds,
        ),
      )
      .toBe(16200);
  });

  test("sans record de semi, l'objectif est analysé à partir du niveau estimé", async ({
    page,
  }) => {
    await seedStorage(page, {
      "luxa-fit-profile-v1": SAMPLE_PROFILE,
      [PERFORMANCE_KEY]: BASE,
      "luxa-fit-goals-v1": {
        running: {
          distance: 10,
          time: 2700,
          date: inDays(70),
          start: inDays(0),
        },
      },
    });
    await page.goto("/historique.html#ameliorer");
    const card = page.locator('[data-goal-card="running"]');
    await card.getByLabel("Distance").selectOption("21");
    await selectDuration(card, "Chrono visé", "2:05:00");
    await card.getByLabel("Date visée").fill(inDays(84));
    await card.getByRole("button", { name: /Enregistrer l'objectif/ }).click();
    await expect(card.locator("[data-goal-status]")).toHaveAttribute(
      "data-state",
      "success",
    );
    await card.getByText("Pourquoi ce verdict ?").click();
    await expect(card.locator(".coach-analysis")).toContainText(
      "Pas encore de record sur semi-marathon",
    );
  });

  test("un plan marathon prévoit sorties longues à allure course, affûtage et course", async ({
    page,
  }) => {
    await seedStorage(page, {
      "luxa-fit-profile-v1": SAMPLE_PROFILE,
      [PERFORMANCE_KEY]: { ...BASE, fiveKm: "24:00", tenKm: "50:00" },
    });
    await page.goto("/course.html");
    const form = page.locator("[data-running-form]");
    await form.getByLabel("Distance visée").selectOption("42");
    await selectDuration(form, "Temps visé", "4:00:00");
    await form.getByLabel("Kilomètres actuels par semaine").fill("35");
    await form.getByLabel("Sortie la plus longue récente").fill("16");
    await form
      .getByLabel("Kilomètres par semaine à la fin du programme")
      .fill("90");
    await form.getByLabel("Séances par semaine").selectOption("4");
    await form.getByLabel("Date du test ou de la course").fill(inDays(112));
    await form.getByRole("button", { name: /Valider mon plan/ }).click();

    const results = page.locator("#running-program-results");
    await expect(results).toBeVisible();
    // Les explications du programme sont repliées.
    await results.getByText("Comprendre mon programme").click();
    await expect(
      results.getByRole("heading", {
        name: "Plan marathon · objectif 4:00:00",
      }),
    ).toBeVisible();
    const weekSelect = page.getByLabel("Sélectionner une semaine");
    await expect(weekSelect.locator("option")).toHaveCount(16);
    await expect(results).toContainText("Sortie longue · allure course");
    await expect(results).toContainText("Affûtage · jour de course");
    await expect(results).toContainText("Course · marathon");
  });
});
