import {
  test,
  expect,
  inDays,
  seedStorage,
  SAMPLE_PROFILE,
} from "./fixtures.js";

const KEY = "luxa-fit-nutrition-v1";
const EMPTY = {
  allergens: [],
  diet: "aucun",
  allergiesConfirmed: null,
  weighIns: [],
  swaps: {},
};

test.describe("données nutrition", () => {
  test.use({ supabaseMode: "member" });

  test.beforeEach(async ({ page }) => {
    await page.goto("/dashboard.html");
  });

  test("les préférences ignorent les allergènes inconnus et datent la confirmation", async ({
    page,
  }) => {
    const state = await page.evaluate(() =>
      window.LuxaNutrition.savePreferences({
        allergens: ["lait", "inconnu"],
        diet: "vegetarien",
      }),
    );
    expect(state.allergens).toEqual(["lait"]);
    expect(state.diet).toBe("vegetarien");
    expect(state.allergiesConfirmed).toBe(inDays(0));
    expect(await page.evaluate(() => window.LuxaNutrition.load())).toEqual(
      state,
    );
  });

  test("chaque écriture émet luxafit:nutritionchange", async ({ page }) => {
    const count = await page.evaluate(() => {
      let events = 0;
      window.addEventListener("luxafit:nutritionchange", () => (events += 1));
      window.LuxaNutrition.savePreferences({ allergens: [], diet: "aucun" });
      window.LuxaNutrition.addWeighIn("2026-01-05", 70);
      window.LuxaNutrition.setSwap("2999-01-01", "diner", "pates-thon");
      window.LuxaNutrition.clearSwap("2999-01-01", "diner");
      return events;
    });
    expect(count).toBe(4);
  });

  test("pesées : une par jour, bornées, arrondies, triées et plafonnées", async ({
    page,
  }) => {
    const result = await page.evaluate(
      ([d1, d2]) => {
        const N = window.LuxaNutrition;
        N.addWeighIn(d2, 71);
        N.addWeighIn(d1, 70);
        N.addWeighIn(d2, 72.44);
        return {
          weighIns: N.load().weighIns,
          tooLight: N.addWeighIn(d1, 25),
          tooHeavy: N.addWeighIn(d1, 301),
          badDate: N.addWeighIn("2026-02-31", 70),
        };
      },
      [inDays(-3), inDays(-1)],
    );
    expect(result.weighIns).toEqual([
      { date: inDays(-3), kg: 70 },
      { date: inDays(-1), kg: 72.4 },
    ]);
    expect(result.tooLight).toBeNull();
    expect(result.tooHeavy).toBeNull();
    expect(result.badDate).toBeNull();

    const dates = Array.from({ length: 110 }, (_, i) => inDays(-120 + i));
    const capped = await page.evaluate((all) => {
      all.forEach((date) => window.LuxaNutrition.addWeighIn(date, 70));
      return window.LuxaNutrition.load().weighIns.map((entry) => entry.date);
    }, dates);
    expect(capped).toHaveLength(104);
    // 110 nouvelles dates + les 2 pesées précédentes : les 8 plus anciennes partent.
    expect(capped[0]).toBe(dates[8]);
    expect(capped[103]).toBe(inDays(-1));
  });

  test("les plats changés de plus de 14 jours sont purgés", async ({
    page,
  }) => {
    const swaps = await page.evaluate(
      ([old, now]) => {
        window.LuxaNutrition.setSwap(old, "dejeuner", "x");
        window.LuxaNutrition.setSwap(now, "diner", "y");
        return window.LuxaNutrition.load().swaps;
      },
      [inDays(-20), inDays(0)],
    );
    expect(swaps).toEqual({ [`${inDays(0)}:diner`]: "y" });

    const cleared = await page.evaluate((now) => {
      window.LuxaNutrition.setSwap(now, "inconnu", "z");
      window.LuxaNutrition.setSwap(now, "diner", "Pas Valide!");
      window.LuxaNutrition.clearSwap(now, "diner");
      return window.LuxaNutrition.load().swaps;
    }, inDays(0));
    expect(cleared).toEqual({});
  });

  test("une valeur stockée corrompue donne l'état vide", async ({ page }) => {
    for (const raw of ["{", "[]", '{"allergens":"lait"}', "null", "3"]) {
      const state = await page.evaluate(
        ([key, value]) => {
          localStorage.setItem(key, value);
          return window.LuxaNutrition.load();
        },
        [KEY, raw],
      );
      expect(state, raw).toEqual(EMPTY);
    }
    expect(
      await page.evaluate(() => window.LuxaNutrition.normalize(42)),
    ).toEqual(EMPTY);
  });

  test("la clé et les listes sont exposées", async ({ page }) => {
    const info = await page.evaluate(() => ({
      key: window.LuxaNutrition.STORAGE_KEY,
      allergens: Object.keys(window.LuxaNutrition.ALLERGENS),
      diets: Object.keys(window.LuxaNutrition.DIETS),
      frozen: Object.isFrozen(window.LuxaNutrition),
    }));
    expect(info.key).toBe(KEY);
    expect(info.allergens).toHaveLength(14);
    expect(info.diets).toEqual(["aucun", "sans-porc", "vegetarien"]);
    expect(info.frozen).toBe(true);
  });

  test("la synchronisation envoie la ligne nutrition au compte", async ({
    page,
  }) => {
    await page.evaluate(() =>
      window.LuxaNutrition.savePreferences({
        allergens: ["lait"],
        diet: "aucun",
      }),
    );
    await expect
      .poll(
        () =>
          page.evaluate(
            () =>
              (window.__fakeSupabaseTables.nutrition || [])[0]?.data.allergens,
          ),
        { timeout: 5000 },
      )
      .toEqual(["lait"]);
  });
});

test.describe("table nutrition absente", () => {
  test.use({ supabaseMode: "member" });

  test("seule la synchronisation nutrition s'arrête", async ({ page }) => {
    await page.addInitScript(() => {
      window.__fakeSupabaseMissing = ["nutrition"];
    });
    await seedStorage(page, {
      "luxa-fit-goals-v1": {
        sbd: { squat: 105, date: inDays(60), start: inDays(0) },
      },
    });
    await page.goto("/dashboard.html");
    await page.evaluate(() =>
      window.LuxaNutrition.savePreferences({
        allergens: ["lait"],
        diet: "aucun",
      }),
    );
    await expect
      .poll(
        () =>
          page.evaluate(
            () => (window.__fakeSupabaseTables.training_goals || []).length,
          ),
        { timeout: 5000 },
      )
      .toBe(1);
    // Les données nutrition restent sur l'appareil.
    expect(
      await page.evaluate(() => window.LuxaNutrition.load().allergens),
    ).toEqual(["lait"]);
    expect(
      await page.evaluate(
        () => (window.__fakeSupabaseTables.nutrition || []).length,
      ),
    ).toBe(0);
  });
});

test.describe("calculs nutrition", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/nutrition.html");
  });

  test("maintien, masse et sèche sans pesée", async ({ page }) => {
    const out = await page.evaluate((profile) => {
      const S = window.LuxaNutritionScience;
      const t = (mode) =>
        S.targets({
          profile,
          weighIns: [],
          settings: { mode, targetKg: 70 },
          since: "2027-01-01",
          today: "2027-01-01",
        });
      return { m: t("maintien"), g: t("masse"), s: t("seche") };
    }, SAMPLE_PROFILE);
    expect(out.m).toMatchObject({
      kcal: 2680,
      protein: 135,
      fat: 74,
      carbs: 369,
    });
    expect(out.g.kcal).toBe(2950);
    expect(out.s.kcal).toBe(2150);
  });

  test("le plancher l'emporte pour une petite dépense", async ({ page }) => {
    const t = await page.evaluate(() =>
      window.LuxaNutritionScience.targets({
        profile: {
          sex: "femme",
          age: 60,
          weight: 45,
          height: 150,
          goal: "sante",
          experience: "debutant",
          days: 2,
          duration: 60,
          equipment: "salle",
          priority: "aucun",
          limitations: [],
        },
        weighIns: [],
        // 42 kg : au-dessus du poids cible minimal (IMC de 18,5) à 1,50 m.
        settings: { mode: "seche", targetKg: 42 },
        since: "2027-01-01",
        today: "2027-01-01",
      }),
    );
    expect(t.kcal).toBe(1200);
    expect(t.floored).toBe(true);
  });

  test("un plancher au-dessus du pas de 10 kcal est arrondi vers le haut", async ({
    page,
  }) => {
    const t = await page.evaluate(() => {
      const weighIns = [];
      for (let d = 0; d < 120; d += 7) {
        const date = new Date(Date.UTC(2027, 0, 1 + d))
          .toISOString()
          .slice(0, 10);
        weighIns.push({ date, kg: 70 });
      }
      const profile = {
        sex: "homme",
        age: 30,
        weight: 70,
        height: 175,
        goal: "sante",
        experience: "debutant",
        days: 2,
        duration: 60,
        equipment: "salle",
        priority: "aucun",
        limitations: [],
      };
      const result = window.LuxaNutritionScience.targets({
        profile,
        weighIns,
        settings: { mode: "seche", targetKg: 60 },
        since: "2027-01-01",
        today: "2027-04-30",
      });
      return { result, bmr: window.LuxaNutritionScience.bmr(profile, 70) };
    });
    expect(t.bmr).toBeCloseTo(1648.75, 2);
    expect(t.result.floored).toBe(true);
    expect(t.result.kcal % 10).toBe(0);
    expect(t.result.kcal).toBeGreaterThanOrEqual(t.bmr);
    expect(t.result.kcal).toBe(1650);
  });

  test("bmr « autre » est la moyenne des deux formules", async ({ page }) => {
    const r = await page.evaluate(() => {
      const S = window.LuxaNutritionScience;
      const p = { age: 30, height: 180 };
      return [
        S.bmr({ ...p, sex: "autre" }, 75),
        S.bmr({ ...p, sex: "homme" }, 75),
        S.bmr({ ...p, sex: "femme" }, 75),
      ];
    });
    expect(r[0]).toBeCloseTo((r[1] + r[2]) / 2, 9);
  });

  test("l'ajustement suit l'exemple de la spec", async ({ page }) => {
    const out = await page.evaluate((profile) => {
      const weighIns = ["01", "08", "15", "22", "29"].map((d) => ({
        date: `2027-01-${d}`,
        kg: 80,
      }));
      const t = (today) =>
        window.LuxaNutritionScience.targets({
          profile,
          weighIns,
          settings: { mode: "seche", targetKg: 70 },
          since: "2027-01-01",
          today,
        });
      return { a: t("2027-01-15"), b: t("2027-01-29"), c: t("2027-01-14") };
    }, SAMPLE_PROFILE);
    expect(out.a).toMatchObject({ adjustment: -150, kcal: 2060 });
    expect(out.b).toMatchObject({
      adjustment: -300,
      kcal: 1910,
      protein: 176,
      fat: 64,
      carbs: 158,
    });
    expect(out.c.adjustment).toBe(0);
  });

  test("une perte de 1,5 %/semaine en sèche ajoute 100 kcal", async ({
    page,
  }) => {
    const adj = await page.evaluate(() =>
      window.LuxaNutritionScience.adjustment({
        mode: "seche",
        targetKg: 70,
        base: 2200,
        weighIns: [
          { date: "2027-01-01", kg: 80 },
          { date: "2027-01-15", kg: 77.6 },
        ],
        since: "2027-01-01",
        today: "2027-01-15",
      }),
    );
    expect(adj).toBe(100);
  });

  test("le cumul reste borné à 20 % de la base", async ({ page }) => {
    const out = await page.evaluate(() => {
      const pad = (n) => String(n).padStart(2, "0");
      const weighIns = [];
      for (let i = 0; i < 26; i += 1) {
        const d = new Date(2027, 0, 1 + i * 7);
        weighIns.push({
          date: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`,
          kg: 80,
        });
      }
      return window.LuxaNutritionScience.adjustment({
        mode: "seche",
        targetKg: 70,
        base: 2000,
        weighIns,
        since: "2027-01-01",
        today: "2027-06-30",
      });
    });
    expect(out).toBe(-400);
  });

  test("date estimée et cible atteinte", async ({ page }) => {
    const out = await page.evaluate((profile) => {
      const t = (kg, targetKg) =>
        window.LuxaNutritionScience.targets({
          profile: { ...profile, weight: kg },
          weighIns: [],
          settings: { mode: "seche", targetKg },
          since: "2027-01-01",
          today: "2027-01-01",
        });
      return { far: t(75, 70), done: t(70, 70) };
    }, SAMPLE_PROFILE);
    expect(out.far).toMatchObject({ estimate: "2027-03-12", reached: false });
    expect(out.done).toMatchObject({ estimate: null, reached: true });
  });

  test("maintien sans cible, pesée du jour et profil incomplet", async ({
    page,
  }) => {
    const out = await page.evaluate((profile) => {
      const S = window.LuxaNutritionScience;
      const noHeight = { ...profile };
      delete noHeight.height;
      const common = {
        weighIns: [],
        settings: { mode: "maintien" },
        since: "2027-01-01",
        today: "2027-01-01",
      };
      return {
        maintien: S.targets({ profile, ...common }),
        noHeight: S.targets({ profile: noHeight, ...common }),
        noProfile: S.targets({ weighIns: [{ date: "2027-01-01", kg: 70 }] }),
        weight: S.currentWeight(
          profile,
          [
            { date: "2027-01-01", kg: 70 },
            { date: "2027-02-01", kg: 60 },
          ],
          "2027-01-10",
        ),
      };
    }, SAMPLE_PROFILE);
    expect(out.maintien).toMatchObject({ reached: false, estimate: null });
    expect(out.noHeight).toBeNull();
    expect(out.noProfile).toBeNull();
    expect(out.weight).toBe(70);
  });
});

test.describe("bibliothèque de plats", () => {
  test.use({ supabaseMode: "member" });

  test.beforeEach(async ({ page }) => {
    await page.goto("/nutrition.html");
  });

  test("intégrité : aliments, allergènes, ids et effectifs par repas", async ({
    page,
  }) => {
    const out = await page.evaluate(() => {
      const M = window.LuxaMeals;
      const keys = Object.keys(window.LuxaNutrition.ALLERGENS);
      const ids = M.DISHES.map((d) => d.id);
      const problems = [];
      M.DISHES.forEach((d) => {
        if (!/^[a-z0-9-]{1,60}$/.test(d.id)) problems.push("id " + d.id);
        d.ingredients.forEach((i) => {
          if (!M.FOODS[i.food]) problems.push(d.id + " aliment " + i.food);
        });
        if (
          !d.ingredients.some(
            (i) => i.role === "proteine" || i.role === "glucide",
          )
        )
          problems.push(d.id + " sans rôle");
        M.dishAllergens(d).forEach((a) => {
          if (!keys.includes(a)) problems.push(d.id + " allergène " + a);
        });
      });
      Object.entries(M.FOODS).forEach(([id, f]) =>
        f.allergens.forEach((a) => {
          if (!keys.includes(a)) problems.push(id + " allergène " + a);
        }),
      );
      const perMeal = M.MEALS.map((meal) => {
        const dishes = M.DISHES.filter((d) => d.meal === meal.key);
        return {
          key: meal.key,
          share: meal.share,
          total: dishes.length,
          veg: dishes.filter((d) => M.isVegetarian(d)).length,
          free: dishes.filter((d) => {
            const a = M.dishAllergens(d);
            return !a.includes("lait") && !a.includes("gluten");
          }).length,
        };
      });
      return {
        problems,
        unique: new Set(ids).size === ids.length,
        total: ids.length,
        perMeal,
      };
    });
    expect(out.problems).toEqual([]);
    expect(out.unique).toBe(true);
    expect(out.total).toBeGreaterThanOrEqual(32);
    expect(out.perMeal.map((m) => [m.key, m.share])).toEqual([
      ["petit-dejeuner", 0.25],
      ["dejeuner", 0.35],
      ["collation", 0.1],
      ["diner", 0.3],
    ]);
    out.perMeal.forEach((m) => {
      expect(m.total).toBeGreaterThanOrEqual(8);
      expect(m.veg).toBeGreaterThanOrEqual(3);
      expect(m.free).toBeGreaterThanOrEqual(3);
    });
  });

  test("filtrage par allergène et par régime", async ({ page }) => {
    const out = await page.evaluate(() => {
      const M = window.LuxaMeals;
      const bad = [];
      Object.keys(window.LuxaNutrition.ALLERGENS).forEach((a) => {
        M.MEALS.forEach((meal) => {
          M.compatible(meal.key, { allergens: [a], diet: "aucun" }).forEach(
            (d) => {
              if (M.dishAllergens(d).includes(a)) bad.push(a + ":" + d.id);
            },
          );
        });
      });
      const veg = [];
      const pork = [];
      let counts = 0;
      M.MEALS.forEach((meal) => {
        const v = M.compatible(meal.key, { allergens: [], diet: "vegetarien" });
        counts += v.length;
        v.forEach((d) => {
          if (!M.isVegetarian(d)) veg.push(d.id);
        });
        M.compatible(meal.key, { allergens: [], diet: "sans-porc" }).forEach(
          (d) => {
            if (M.hasPork(d)) pork.push(d.id);
          },
        );
      });
      const sorted = M.compatible("diner", { allergens: [], diet: "aucun" });
      return {
        bad,
        veg,
        pork,
        counts,
        sorted:
          sorted.map((d) => d.id).join() ===
          sorted
            .map((d) => d.id)
            .sort()
            .join(),
        anyPork: M.DISHES.some((d) => M.hasPork(d)),
      };
    });
    expect(out.bad).toEqual([]);
    expect(out.veg).toEqual([]);
    expect(out.pork).toEqual([]);
    expect(out.counts).toBeGreaterThan(0);
    expect(out.sorted).toBe(true);
    expect(out.anyPork).toBe(true);
  });

  test("les allergènes d'un plat sont dérivés de ses aliments", async ({
    page,
  }) => {
    const allergens = await page.evaluate(() => {
      const M = window.LuxaMeals;
      const milk = Object.keys(M.FOODS).find((id) =>
        M.FOODS[id].allergens.includes("lait"),
      );
      return M.dishAllergens({
        ingredients: [{ food: milk, grams: 100, role: "fixe" }],
      });
    });
    expect(allergens).toContain("lait");
  });

  test("un plat avec un aliment inconnu n'est jamais sûr", async ({ page }) => {
    const out = await page.evaluate(() => {
      const M = window.LuxaMeals;
      const typo = {
        id: "typo",
        name: "Typo",
        meal: "diner",
        ingredients: [{ food: "pouley-cuit", grams: 100, role: "proteine" }],
      };
      return {
        known: M.isKnownDish(typo),
        scaled: M.scaleDish(typo, { kcal: 700, protein: 40 }),
        allKnown: M.DISHES.every((d) => M.isKnownDish(d)),
      };
    });
    expect(out.known).toBe(false);
    expect(out.scaled).toBeNull();
    expect(out.allKnown).toBe(true);
  });

  test("scaleDish vise la cible, par pas de 5 g", async ({ page }) => {
    const out = await page.evaluate(() => {
      const M = window.LuxaMeals;
      return M.DISHES.filter((d) => d.meal === "dejeuner").map((d) => {
        const s = M.scaleDish(d, { kcal: 900, protein: 60 });
        return {
          id: d.id,
          kcal: s.kcal,
          clamped: s.clamped,
          grams: s.ingredients
            .filter((i) => i.grams !== undefined)
            .map((i) => i.grams),
          pieces: s.ingredients
            .filter((i) => i.pieces !== undefined)
            .map((i) => i.pieces),
        };
      });
    });
    let free = 0;
    out.forEach((r) => {
      r.grams.forEach((g) => expect(g % 5).toBe(0));
      r.pieces.forEach((p) => expect(Number.isInteger(p) && p >= 1).toBe(true));
      if (!r.clamped) {
        free += 1;
        expect(r.kcal).toBeGreaterThanOrEqual(810);
        expect(r.kcal).toBeLessThanOrEqual(990);
      }
    });
    expect(free).toBeGreaterThanOrEqual(6);
  });

  test("tous les plats atteignent leur cible sans borne pour 2500 kcal", async ({
    page,
  }) => {
    const clamped = await page.evaluate(() => {
      const M = window.LuxaMeals;
      const out = [];
      M.DISHES.forEach((d) => {
        const share = M.MEALS.find((m) => m.key === d.meal).share;
        const s = M.scaleDish(d, { kcal: 2500 * share, protein: 150 * share });
        if (s.clamped) out.push(d.id);
      });
      return out;
    });
    expect(clamped).toEqual([]);
  });

  test("le total du jour reste à ±10 % de la cible, 14 jours de suite", async ({
    page,
  }) => {
    const out = await page.evaluate(() => {
      const M = window.LuxaMeals;
      const prefs = { allergens: [], diet: "aucun" };
      const rows = {};
      [1500, 1800, 2200, 2500, 3000].forEach((kcal) => {
        const protein = Math.round(kcal * 0.075);
        let min = Infinity;
        let max = 0;
        for (let d = 0; d < 14; d += 1) {
          const date = "2027-01-" + String(1 + d).padStart(2, "0");
          const menu = M.dayMenu({
            date,
            since: "2027-01-01",
            prefs,
            swaps: {},
            targets: { kcal, protein },
          });
          const total = menu.reduce((sum, e) => sum + e.scaled.kcal, 0);
          min = Math.min(min, total / kcal);
          max = Math.max(max, total / kcal);
        }
        rows[kcal] = { min, max };
      });
      return rows;
    });
    for (const kcal of [1800, 2200, 2500, 3000]) {
      expect(out[kcal].min, "min " + kcal).toBeGreaterThanOrEqual(0.9);
      expect(out[kcal].max, "max " + kcal).toBeLessThanOrEqual(1.1);
    }
  });

  test("dayMenu : déterministe, tourne chaque jour, respecte les échanges", async ({
    page,
  }) => {
    const out = await page.evaluate(() => {
      const M = window.LuxaMeals;
      const targets = { kcal: 2500, protein: 150 };
      const prefs = { allergens: [], diet: "aucun" };
      const base = { since: "2027-01-01", prefs, swaps: {}, targets };
      const ids = (menu) => menu.map((m) => m.dish && m.dish.id);
      const a = M.dayMenu({ ...base, date: "2027-01-10" });
      const b = M.dayMenu({ ...base, date: "2027-01-10" });
      const next = M.dayMenu({ ...base, date: "2027-01-11" });
      const before = M.dayMenu({ ...base, date: "2026-12-01" });
      const start = M.dayMenu({ ...base, date: "2027-01-01" });

      const dinner = a[3];
      const other = M.nextDish("diner", dinner.dish.id, prefs);
      const swapped = M.dayMenu({
        ...base,
        date: "2027-01-10",
        swaps: { "2027-01-10:diner": other.id },
      });
      const milk = M.compatible("diner", prefs).find((d) =>
        M.dishAllergens(d).includes("lait"),
      );
      const lactose = { allergens: ["lait"], diet: "aucun" };
      const ignored = M.dayMenu({
        ...base,
        prefs: lactose,
        date: "2027-01-10",
        swaps: { "2027-01-10:diner": milk.id },
      });
      const none = M.dayMenu({
        ...base,
        date: "2027-01-10",
        prefs: {
          allergens: Object.keys(window.LuxaNutrition.ALLERGENS),
          diet: "aucun",
        },
      });
      return {
        same: JSON.stringify(a) === JSON.stringify(b),
        changed: ids(a).join() !== ids(next).join(),
        order: a.map((m) => m.meal.key),
        clampedPast: ids(before).join() === ids(start).join(),
        swapOk: swapped[3].dish.id === other.id && other.id !== dinner.dish.id,
        swapScaled: !!swapped[3].scaled,
        ignoredId: ignored[3].dish && ignored[3].dish.id,
        milkId: milk.id,
        ignoredAllergens: ignored[3].dish
          ? M.dishAllergens(ignored[3].dish)
          : [],
        noneConsistent: none.every((m) => {
          const left = M.compatible(m.meal.key, {
            allergens: Object.keys(window.LuxaNutrition.ALLERGENS),
            diet: "aucun",
          });
          return left.length
            ? m.dish !== null && M.dishAllergens(m.dish).length === 0
            : m.dish === null && m.scaled === null;
        }),
        noPrefsNone: M.dayMenu({
          ...base,
          date: "2027-01-10",
          prefs: { allergens: ["lait"], diet: "vegetarien" },
        }).every((m) => m.dish === null || M.isVegetarian(m.dish)),
        target: a[1].scaled.kcal,
      };
    });
    expect(out.same).toBe(true);
    expect(out.changed).toBe(true);
    expect(out.order).toEqual([
      "petit-dejeuner",
      "dejeuner",
      "collation",
      "diner",
    ]);
    expect(out.clampedPast).toBe(true);
    expect(out.swapOk).toBe(true);
    expect(out.swapScaled).toBe(true);
    expect(out.ignoredId).not.toBe(out.milkId);
    expect(out.ignoredAllergens).not.toContain("lait");
    expect(out.noneConsistent).toBe(true);
    expect(out.noPrefsNone).toBe(true);
    expect(out.target).toBeGreaterThan(600);
  });
});

test.describe("Mon alimentation", () => {
  test.use({ supabaseMode: "member" });

  const readNutrition = (page) =>
    page.evaluate((key) => JSON.parse(localStorage.getItem(key)), KEY);

  test.beforeEach(async ({ page }) => {
    await page.goto("/dashboard.html");
  });

  test("enregistre allergies et régime, et les garde après rechargement", async ({
    page,
  }) => {
    const form = page.locator("form[data-nutrition-preferences]");
    await expect(
      page.getByRole("heading", { name: "Mon alimentation" }),
    ).toBeVisible();
    await expect(form.locator('input[name="allergens"]')).toHaveCount(14);
    await expect(
      page.getByText(
        "Les plats sont filtrés selon tes réponses, mais vérifie toujours les étiquettes de tes ingrédients.",
      ),
    ).toBeVisible();
    await form.getByLabel("Lait", { exact: true }).check();
    await form.getByLabel("Fruits à coque").check();
    await form.getByLabel("Régime").selectOption({ label: "Végétarien" });
    await form
      .getByRole("button", { name: /Enregistrer mes préférences/ })
      .click();
    await expect(
      form.getByText("Préférences alimentaires enregistrées."),
    ).toBeVisible();
    expect(await readNutrition(page)).toMatchObject({
      allergens: ["lait", "fruits-a-coque"],
      diet: "vegetarien",
      allergiesConfirmed: inDays(0),
    });

    await page.reload();
    await expect(form.getByLabel("Lait", { exact: true })).toBeChecked();
    await expect(form.getByLabel("Fruits à coque")).toBeChecked();
    await expect(form.getByLabel("Gluten")).not.toBeChecked();
    await expect(form.getByLabel("Régime")).toHaveValue("vegetarien");
  });

  test("enregistrer sans rien cocher confirme quand même les allergies", async ({
    page,
  }) => {
    const form = page.locator("form[data-nutrition-preferences]");
    await form
      .getByRole("button", { name: /Enregistrer mes préférences/ })
      .click();
    expect(await readNutrition(page)).toMatchObject({
      allergens: [],
      diet: "aucun",
      allergiesConfirmed: inDays(0),
    });
  });

  test.describe("mise en page", () => {
    test.use({ realFonts: true });

    test("ne déborde pas horizontalement", async ({ page }) => {
      await page.evaluate(() => document.fonts.ready);
      await page.locator("#alimentation").scrollIntoViewIfNeeded();
      const overflow = await page.evaluate(() => {
        const width = document.documentElement.clientWidth;
        const form = document.querySelector("form[data-nutrition-preferences]");
        const offenders = [form, ...form.querySelectorAll("*")]
          .filter((el) => el.getBoundingClientRect().right > width + 1)
          .map((el) => el.tagName.toLowerCase());
        return {
          scrollWidth: document.documentElement.scrollWidth,
          width,
          offenders,
        };
      });
      expect(
        overflow.scrollWidth,
        `dépassent : ${overflow.offenders.join(", ")}`,
      ).toBeLessThanOrEqual(overflow.width);
      expect(overflow.offenders).toEqual([]);
    });
  });
});

test.describe("page Nutrition", () => {
  test.describe("membre", () => {
    test.use({ supabaseMode: "member" });

    const PREFS = {
      allergens: [],
      diet: "aucun",
      allergiesConfirmed: inDays(0),
      weighIns: [{ date: inDays(-1), kg: 75 }],
      swaps: {},
    };
    // Les photos des plats sont servies par une route : pas de 404 parasite.
    test.beforeEach(async ({ page }) => {
      await page.route("**/assets/plats/**", (route) =>
        route.fulfill({
          status: 200,
          contentType: "image/svg+xml",
          body: '<svg xmlns="http://www.w3.org/2000/svg" width="4" height="3"/>',
        }),
      );
    });
    const seedReady = (page) =>
      seedStorage(page, {
        "luxa-fit-profile-v1": SAMPLE_PROFILE,
        [KEY]: PREFS,
      });
    const validate = (page) =>
      page.getByRole("button", { name: /Valider mon programme Nutrition/ });
    const target = (page) => page.locator("[data-nutrition-target]");

    test("sans profil ni préférences : deux étapes à faire et validation refusée", async ({
      page,
    }) => {
      await page.goto("/nutrition.html");
      const checklist = page.locator("[data-program-checklist]");
      await expect(checklist).toContainText(
        "Ton profil (sexe, date de naissance, taille, poids, séances)",
      );
      await expect(checklist).toContainText("Tes allergies et ton régime");
      await expect(
        checklist.getByRole("link", { name: /Compléter mon profil/ }),
      ).toHaveAttribute("href", "dashboard.html#profil");
      await expect(
        checklist.getByRole("link", { name: /Renseigner mon alimentation/ }),
      ).toHaveAttribute("href", "dashboard.html#alimentation");
      await expect(
        checklist.getByText(
          "Choisis ton objectif et ton poids cible, puis valide ton programme.",
        ),
      ).toBeVisible();
      await page.getByRole("radio", { name: "Sèche" }).check();
      await page.getByLabel("Poids cible (kg)").fill("70");
      await validate(page).click();
      await expect(
        page.getByText("Complète d'abord les étapes ci-dessus."),
      ).toBeVisible();
      await expect(target(page)).toBeHidden();
    });

    test("des pesées sans profil ne suffisent pas", async ({ page }) => {
      await seedStorage(page, { [KEY]: PREFS });
      await page.goto("/nutrition.html");
      await expect(page.locator("[data-program-checklist]")).toContainText(
        "Ton profil (sexe, date de naissance, taille, poids, séances)",
      );
      await validate(page).click();
      await expect(
        page.getByText("Complète d'abord les étapes ci-dessus."),
      ).toBeVisible();
    });

    test("valider une sèche affiche la cible du jour et persiste", async ({
      page,
    }) => {
      await seedReady(page);
      await page.goto("/nutrition.html");
      await expect(page.locator("[data-program-checklist]")).toContainText(
        "Ton profil",
      );
      await page.getByRole("radio", { name: "Sèche" }).check();
      await page.getByLabel("Poids cible (kg)").fill("70");
      await validate(page).click();

      await expect(page.getByText(/Programme validé le/)).toBeVisible();
      await expect(validate(page)).toBeHidden();
      await expect(
        page.getByRole("heading", { name: "Ma cible du jour" }),
      ).toBeVisible();
      await expect(
        target(page).getByText("2150", { exact: true }),
      ).toBeVisible();
      await expect(
        target(page).getByText("kcal", { exact: true }),
      ).toBeVisible();
      for (const label of ["Protéines", "Glucides", "Lipides"]) {
        await expect(
          target(page).getByText(label, { exact: true }),
        ).toBeVisible();
      }
      await expect(target(page)).toContainText("Calculée pour 75 kg");
      await expect(target(page)).toContainText(
        /Cible estimée vers le \d{1,2} \p{L}+ \d{4}/u,
      );

      await page.reload();
      await expect(page.getByText(/Programme validé le/)).toBeVisible();
      await expect(validate(page)).toBeHidden();
      await expect(
        target(page).getByText("2150", { exact: true }),
      ).toBeVisible();
    });

    test("le maintien préremplit le poids actuel en lecture seule", async ({
      page,
    }) => {
      await seedReady(page);
      await page.goto("/nutrition.html");
      await page.getByRole("radio", { name: "Maintien" }).check();
      const field = page.getByLabel("Poids cible (kg)");
      await expect(field).toHaveValue("75");
      await expect(field).toHaveAttribute("readonly", "");
      await validate(page).click();
      await expect(
        target(page).getByText("2680", { exact: true }),
      ).toBeVisible();
    });

    test("cible incohérente avec l'objectif : refus avec un message", async ({
      page,
    }) => {
      await seedReady(page);
      await page.goto("/nutrition.html");
      await page.getByRole("radio", { name: "Prise de masse" }).check();
      await page.getByLabel("Poids cible (kg)").fill("70");
      await validate(page).click();
      await expect(
        page.getByText(
          "En prise de masse, ton poids cible doit dépasser ton poids actuel.",
        ),
      ).toBeVisible();
      await page.getByRole("radio", { name: "Sèche" }).check();
      await page.getByLabel("Poids cible (kg)").fill("80");
      await validate(page).click();
      await expect(
        page.getByText(
          "En sèche, ton poids cible doit être sous ton poids actuel.",
        ),
      ).toBeVisible();
      await expect(page.getByText(/Programme validé le/)).toBeHidden();
      expect(
        await page.evaluate(() =>
          window.LuxaTrainingLog.activeProgram("nutrition"),
        ),
      ).toBeNull();
    });

    test("abandonner garde les préférences et les pesées", async ({ page }) => {
      await seedReady(page);
      await page.goto("/nutrition.html");
      await page.getByRole("radio", { name: "Sèche" }).check();
      await page.getByLabel("Poids cible (kg)").fill("70");
      await validate(page).click();
      await page
        .getByRole("button", { name: "Abandonner le programme" })
        .click();
      await page.getByRole("button", { name: "Oui, abandonner" }).click();
      await expect(validate(page)).toBeVisible();
      await expect(
        target(page).getByText("2150", { exact: true }),
      ).toBeHidden();
      const stored = await page.evaluate(
        (key) => JSON.parse(localStorage.getItem(key)),
        KEY,
      );
      expect(stored.allergiesConfirmed).toBe(inDays(0));
      expect(stored.weighIns).toEqual([{ date: inDays(-1), kg: 75 }]);
    });

    test("pas d'encart « Ton espace est ailleurs » et h1 membre", async ({
      page,
    }) => {
      await page.goto("/nutrition.html");
      await expect(
        page.getByRole("heading", {
          level: 1,
          name: "Ton programme Nutrition.",
        }),
      ).toBeVisible();
      await expect(page.getByText("Ton espace est ailleurs")).toHaveCount(0);
      await expect(page.locator("h1:visible")).toHaveCount(1);
      await expect(
        page.getByRole("link", { name: /Mon Dashboard/ }).first(),
      ).toBeVisible();
    });
  });

  test.describe("visiteur", () => {
    test.use({ supabaseMode: "fake" });

    test("récit de l'auteur et vitrine d'inscription, aucune cible", async ({
      page,
    }) => {
      await page.goto("/nutrition.html");
      await expect(page.locator('html[data-account="visitor"]')).toBeAttached();
      await expect(page.locator("[data-account-gate]")).toBeVisible();
      await expect(page.locator("[data-nutrition-target]")).toBeHidden();
      await expect(page.getByText("Du vécu, pas des chiffres")).toBeVisible();
      await expect(
        page.getByText(
          "Tes pesées ajustent tes calories toutes les deux semaines, et tes allergies écartent les plats interdits.",
        ),
      ).toBeVisible();
      const hero = page.locator(".detail-page-hero:visible .hero-actions");
      await expect(
        hero.getByRole("link", { name: /Commencer mon programme/ }),
      ).toHaveAttribute("href", "#programme");
    });
  });
});

test.describe("menu du jour", () => {
  test.use({ supabaseMode: "member" });

  const SVG =
    '<svg xmlns="http://www.w3.org/2000/svg" width="4" height="3"><rect width="4" height="3" fill="#333"/></svg>';
  const MEALS = ["Petit-déjeuner", "Déjeuner", "Collation", "Dîner"];
  const menu = (page) => page.locator("[data-nutrition-menu]");

  const seed = (page, allergens = []) =>
    seedStorage(page, {
      "luxa-fit-profile-v1": SAMPLE_PROFILE,
      [KEY]: {
        allergens,
        diet: "aucun",
        allergiesConfirmed: inDays(0),
        weighIns: [{ date: inDays(-1), kg: 75 }],
        swaps: {},
      },
    });

  const validateProgram = async (page) => {
    await page.getByRole("radio", { name: "Sèche" }).check();
    await page.getByLabel("Poids cible (kg)").fill("70");
    await page
      .getByRole("button", { name: /Valider mon programme Nutrition/ })
      .click();
    await expect(page.getByText(/Programme validé le/)).toBeVisible();
  };

  test.beforeEach(async ({ page }) => {
    await page.route("**/assets/plats/**", (route) =>
      route.fulfill({ status: 200, contentType: "image/svg+xml", body: SVG }),
    );
  });

  test("quatre repas avec photo, ingrédients et kcal ; total proche de la cible", async ({
    page,
  }) => {
    await seed(page);
    await page.goto("/nutrition.html");
    await expect(menu(page).locator("article")).toHaveCount(0);
    await validateProgram(page);
    await expect(
      menu(page).getByRole("heading", { name: "Menu du jour" }),
    ).toBeVisible();
    const articles = menu(page).locator("article");
    await expect(articles).toHaveCount(4);
    for (const [i, name] of MEALS.entries()) {
      const article = articles.nth(i);
      await expect(
        article.getByRole("heading", { name, exact: true }),
      ).toBeVisible();
      await expect(article.locator("img")).toHaveCount(1);
      await expect(article.locator("li").first()).toBeVisible();
      await expect(article).toContainText(/\d+ kcal/);
      await expect(
        article.getByRole("button", { name: "Changer ce plat" }),
      ).toBeEnabled();
    }
    await expect(menu(page)).toContainText("Cible : 2150 kcal");
    const total = await menu(page)
      .getByText(/Total du jour : \d+ kcal/)
      .textContent();
    const kcal = Number(/(\d+) kcal/.exec(total)[1]);
    expect(kcal).toBeGreaterThanOrEqual(2150 * 0.9);
    expect(kcal).toBeLessThanOrEqual(2150 * 1.1);
  });

  test("un repas sans plat compatible est signalé dans le total", async ({
    page,
  }) => {
    // Aucune collation sans ces cinq allergènes.
    await seed(page, ["lait", "fruits-a-coque", "sesame", "soja", "poisson"]);
    await page.goto("/nutrition.html");
    await validateProgram(page);
    await expect(menu(page).locator("article")).toHaveCount(4);
    await expect(menu(page)).toContainText(
      /Total du jour : \d+ kcal.*\(1 repas sans plat compatible\)/,
    );
  });

  test("changer le déjeuner garde le nouveau plat après rechargement", async ({
    page,
  }) => {
    await seed(page);
    await page.goto("/nutrition.html");
    await validateProgram(page);
    const lunch = menu(page).locator("article").nth(1);
    const before = await lunch.getByRole("heading", { level: 4 }).textContent();
    await lunch.getByRole("button", { name: "Changer ce plat" }).click();
    const after = await lunch.getByRole("heading", { level: 4 }).textContent();
    expect(after).not.toBe(before);
    await expect(page.locator("[data-nutrition-status]")).toHaveText(
      `Plat changé : ${after}.`,
    );
    await page.reload();
    await expect(
      menu(page).locator("article").nth(1).getByRole("heading", { level: 4 }),
    ).toHaveText(after);
  });

  test("le jour suivant propose un autre menu", async ({ page }) => {
    await seed(page);
    await page.goto("/nutrition.html");
    await validateProgram(page);
    const names = () => menu(page).locator("article h4").allTextContents();
    const today = await names();
    const days = menu(page).getByRole("group", { name: /jour/i });
    await expect(days.getByRole("button")).toHaveCount(7);
    await expect(
      days.getByRole("button", { name: "Aujourd'hui" }),
    ).toHaveAttribute("aria-pressed", "true");
    await days.getByRole("button").nth(1).click();
    await expect(days.getByRole("button").nth(1)).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    const tomorrow = await names();
    expect(tomorrow.join("|")).not.toBe(today.join("|"));
  });

  test("le choix d'un jour garde le focus clavier", async ({ page }) => {
    await seed(page);
    await page.goto("/nutrition.html");
    await validateProgram(page);
    const days = menu(page).getByRole("group", { name: /jour/i });
    await days.getByRole("button").nth(2).focus();
    await page.keyboard.press("Enter");
    const pressed = days.getByRole("button").nth(2);
    await expect(pressed).toHaveAttribute("aria-pressed", "true");
    await expect(pressed).toBeFocused();
  });

  test("allergie au lait : aucun plat sur 7 jours n'en contient", async ({
    page,
  }) => {
    await seed(page, ["lait"]);
    await page.goto("/nutrition.html");
    await validateProgram(page);
    const days = menu(page).getByRole("group", { name: /jour/i });
    const seen = [];
    for (let i = 0; i < 7; i += 1) {
      await days.getByRole("button").nth(i).click();
      seen.push(...(await menu(page).locator("article h4").allTextContents()));
    }
    expect(seen.length).toBeGreaterThanOrEqual(28);
    const milk = await page.evaluate(
      (names) =>
        window.LuxaMeals.DISHES.filter(
          (d) =>
            names.includes(d.name) &&
            window.LuxaMeals.dishAllergens(d).includes("lait"),
        ).map((d) => d.name),
      seen,
    );
    expect(milk).toEqual([]);
  });

  test("photo introuvable : un emplacement neutre porte le nom du plat", async ({
    page,
  }) => {
    test.info().annotations.push({ type: "expected-404" });
    await page.unroute("**/assets/plats/**");
    await page.route("**/assets/plats/**", (route) =>
      route.fulfill({ status: 404, body: "" }),
    );
    await seed(page);
    await page.goto("/nutrition.html");
    await validateProgram(page);
    const first = menu(page).locator("article").first();
    const name = await first.locator("h4").textContent();
    const placeholder = first.locator(".meal-photo-placeholder");
    await expect(placeholder).toBeVisible();
    await expect(placeholder).toContainText(name);
    await expect(first.locator("img")).toBeHidden();
  });

  test.describe("mise en page", () => {
    test.use({ realFonts: true });

    test("ne déborde pas horizontalement", async ({ page }) => {
      await seed(page);
      await page.goto("/nutrition.html");
      await validateProgram(page);
      await page.evaluate(() => document.fonts.ready);
      const out = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        width: document.documentElement.clientWidth,
      }));
      expect(out.scrollWidth).toBeLessThanOrEqual(out.width);
    });
  });
});

test.describe("pesées", () => {
  test.use({ supabaseMode: "member" });

  const LOG = "luxa-fit-training-log-v1";
  const weigh = (page) => page.locator("[data-nutrition-weigh]");
  const status = (page) => page.locator("[data-nutrition-status]");

  test.beforeEach(async ({ page }) => {
    await page.route("**/assets/plats/**", (route) =>
      route.fulfill({
        status: 200,
        contentType: "image/svg+xml",
        body: '<svg xmlns="http://www.w3.org/2000/svg" width="4" height="3"/>',
      }),
    );
  });

  // Sèche validée il y a 15 jours ; pesées stables à 75 kg.
  const seed = (page, weighIns, since = inDays(-15)) =>
    seedStorage(page, {
      "luxa-fit-profile-v1": SAMPLE_PROFILE,
      [LOG]: {
        sessions: [],
        starts: {},
        programs: {
          nutrition: {
            since,
            settings: { mode: "seche", targetKg: 70 },
          },
        },
      },
      [KEY]: {
        allergens: [],
        diet: "aucun",
        allergiesConfirmed: inDays(0),
        weighIns,
        swaps: {},
      },
    });
  const save = async (page, value) => {
    await weigh(page).getByLabel("Mon poids aujourd'hui (kg)").fill(value);
    await weigh(page)
      .getByRole("button", { name: "Enregistrer ma pesée" })
      .click();
  };

  test("une pesée à 74,5 apparaît dans la liste et recalcule la cible", async ({
    page,
  }) => {
    await seed(page, [{ date: inDays(-1), kg: 75 }]);
    await page.goto("/nutrition.html");
    await expect(
      weigh(page).getByRole("heading", { name: "Ma pesée de la semaine" }),
    ).toBeVisible();
    await save(page, "74.5");
    await expect(weigh(page).locator("li").first()).toContainText("74,5 kg");
    await expect(page.locator("[data-nutrition-target]")).toContainText(
      "Calculée pour 74,5 kg",
    );
    await expect(status(page)).toHaveText("Pesée enregistrée.");
  });

  test("une stagnation en sèche retire 150 kcal, et une pesée sans effet reste simple", async ({
    page,
  }) => {
    await seed(page, [
      { date: inDays(-18), kg: 75 },
      { date: inDays(-3), kg: 75 },
    ]);
    await page.goto("/nutrition.html");
    await expect(
      page
        .locator("[data-nutrition-target]")
        .getByText("2000", { exact: true }),
    ).toBeVisible();
    await expect(page.locator("[data-nutrition-target]")).toContainText(
      "Ajustée de \u2212150 kcal selon tes pesées.",
    );
    await save(page, "75");
    await expect(status(page)).toHaveText("Pesée enregistrée.");
  });

  test("une pesée qui change le pas annonce les nouvelles calories", async ({
    page,
  }) => {
    await seed(page, [{ date: inDays(-18), kg: 75 }], inDays(-14));
    await page.goto("/nutrition.html");
    await expect(
      page
        .locator("[data-nutrition-target]")
        .getByText("2150", { exact: true }),
    ).toBeVisible();
    await expect(page.locator("[data-nutrition-target]")).not.toContainText(
      "Ajustée de",
    );
    await save(page, "75");
    await expect(status(page)).toHaveText(
      "Tes calories passent à 2000 kcal : ta perte de poids a ralenti.",
    );
  });

  test("un poids hors limites est refusé", async ({ page }) => {
    await seed(page, [{ date: inDays(-1), kg: 75 }]);
    await page.goto("/nutrition.html");
    await save(page, "12");
    await expect(status(page)).toHaveText(
      "Indique un poids entre 30 et 300 kg.",
    );
    const stored = await page.evaluate(
      (key) => JSON.parse(localStorage.getItem(key)),
      KEY,
    );
    expect(stored.weighIns).toEqual([{ date: inDays(-1), kg: 75 }]);
  });

  test("la courbe décrit l'évolution et la cible", async ({ page }) => {
    await seed(page, [
      { date: inDays(-8), kg: 76 },
      { date: inDays(-1), kg: 75 },
    ]);
    await page.goto("/nutrition.html");
    const curve = weigh(page).getByRole("img");
    await expect(curve).toHaveAttribute(
      "aria-label",
      "Évolution de ton poids : de 76 kg à 75 kg, cible 70 kg",
    );
  });

  test("sans poids cible numérique, la courbe n'a ni ligne ni mention de cible", async ({
    page,
  }) => {
    await seedStorage(page, {
      "luxa-fit-profile-v1": SAMPLE_PROFILE,
      [LOG]: {
        sessions: [],
        starts: {},
        programs: {
          nutrition: {
            since: inDays(-15),
            settings: { mode: "maintien", targetKg: null },
          },
        },
      },
      [KEY]: {
        allergens: [],
        diet: "aucun",
        allergiesConfirmed: inDays(0),
        weighIns: [
          { date: inDays(-8), kg: 76 },
          { date: inDays(-1), kg: 75 },
        ],
        swaps: {},
      },
    });
    await page.goto("/nutrition.html");
    const curve = weigh(page).getByRole("img");
    await expect(curve).toHaveAttribute(
      "aria-label",
      "Évolution de ton poids : de 76 kg à 75 kg",
    );
    await expect(weigh(page).locator(".nutrition-chart-target")).toHaveCount(0);
  });

  test("sous deux pesées, un message remplace la courbe", async ({ page }) => {
    await seed(page, [{ date: inDays(-1), kg: 75 }]);
    await page.goto("/nutrition.html");
    await expect(weigh(page)).toContainText(
      "La courbe apparaît dès ta deuxième pesée.",
    );
    await expect(weigh(page).getByRole("img")).toHaveCount(0);
  });
});
