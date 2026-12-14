import {
  test,
  expect,
  seedStorage,
  inDays,
  validateHybrid,
  selectDuration,
  durationOf,
  SAMPLE_PROFILE,
} from "./fixtures.js";

// Le Dashboard et les programmes sont réservés aux membres connectés.
test.use({ supabaseMode: "member" });

const RECORDS = {
  bench: 100,
  squat: 140,
  deadlift: 180,
  fiveKm: "22:30",
  tenKm: "47:15",
  hyrox: "1:25:00",
};

test.describe("Programme hybride : données", () => {
  test.beforeEach(async ({ page }) => {
    await seedStorage(page, { "luxa-fit-performance-v1": RECORDS });
    await page.goto("/dashboard.html");
  });

  test("objectif hybride : enregistré et relu", async ({ page }) => {
    const date = inDays(56);
    const result = await page.evaluate((d) => {
      window.LuxaGoals.save("hybrid", {
        date: d,
        hyroxTime: 4800,
        distance: 10,
        runTime: 2700,
      });
      return {
        goal: window.LuxaGoals.load("hybrid"),
        today: window.LuxaGoals.today(),
      };
    }, date);
    expect(result.goal).toMatchObject({
      date,
      hyroxTime: 4800,
      distance: 10,
      runTime: 2700,
      start: result.today,
    });
  });

  test("objectif hybride : valeurs invalides refusées", async ({ page }) => {
    const date = inDays(56);
    const errors = await page.evaluate((d) => {
      const attempt = (value) => {
        try {
          window.LuxaGoals.save("hybrid", { date: d, ...value });
          return null;
        } catch (error) {
          return error.message;
        }
      };
      return [
        attempt({ hyroxTime: 2000, distance: 10, runTime: 2700 }),
        attempt({ hyroxTime: 4800, distance: 21, runTime: 6000 }),
        attempt({ hyroxTime: 4800, distance: 10, runTime: 1200 }),
      ];
    }, date);
    errors.forEach((message) => expect(message).toMatch(/Objectif invalide/));

    // Contrôle : un objectif 5 km valide s'enregistre sans erreur.
    const control = await page.evaluate((d) => {
      try {
        window.LuxaGoals.save("hybrid", {
          date: d,
          hyroxTime: 4800,
          distance: 5,
          runTime: 1200,
        });
        return null;
      } catch (error) {
        return error.message;
      }
    }, date);
    expect(control).toBeNull();
  });

  test("objectif hybride : même cible garde le départ", async ({ page }) => {
    const date = inDays(56);
    const starts = await page.evaluate((d) => {
      const value = { date: d, hyroxTime: 4800, distance: 10, runTime: 2700 };
      const first = window.LuxaGoals.save("hybrid", value);
      const second = window.LuxaGoals.save("hybrid", value);
      return [first.start, second.start];
    }, date);
    expect(starts[1]).toBe(starts[0]);
  });

  test("analyse hybride : verdict le plus prudent", async ({ page }) => {
    const date = inDays(56);
    const result = await page.evaluate(
      ({ d, records }) => {
        const goal = {
          date: d,
          start: window.LuxaGoals.today(),
          hyroxTime: 5040,
          distance: 10,
          runTime: 2280,
        };
        return window.LuxaGoals.assess("hybrid", goal, records);
      },
      { d: date, records: RECORDS },
    );
    expect(result.kind).toBe("hybrid");
    expect(result.verdict).toBe("irrealiste");
    expect(result.messages.length).toBeGreaterThanOrEqual(2);
    expect(result.hyrox.kind).toBe("hyrox");
    expect(result.running.kind).toBe("running");
    expect(result.hyrox.verdict).not.toBe("irrealiste");
    expect(result.running.verdict).toBe("irrealiste");
  });

  test("analyse hybride : sans chrono HYROX, pas d'analyse", async ({
    page,
  }) => {
    const date = inDays(56);
    const results = await page.evaluate(
      ({ d, records }) => {
        const goal = {
          date: d,
          start: window.LuxaGoals.today(),
          hyroxTime: 5040,
          distance: 10,
          runTime: 2280,
        };
        return {
          with: window.LuxaGoals.assess("hybrid", goal, records),
          without: window.LuxaGoals.assess("hybrid", goal, {
            ...records,
            hyrox: "",
          }),
        };
      },
      { d: date, records: RECORDS },
    );
    expect(results.with).not.toBeNull();
    expect(results.without).toBeNull();
  });

  test("journal : une séance hybrid est conservée", async ({ page }) => {
    const count = await page.evaluate(() => {
      window.LuxaTrainingLog.record({
        program: "hybrid",
        plan: "p",
        week: 0,
        day: 13,
        title: "t",
        items: [{ key: "k", label: "l", kind: "check", target: {} }],
      });
      return window.LuxaTrainingLog.list("hybrid").length;
    });
    expect(count).toBe(1);
  });
});

test.describe("Programme hybride : données de suivi", () => {
  test.beforeEach(async ({ page }) => {
    await seedStorage(page, { "luxa-fit-performance-v1": RECORDS });
    await page.goto("/dashboard.html");
  });

  test("updateSettings garde since et starts", async ({ page }) => {
    const result = await page.evaluate(() => {
      const log = window.LuxaTrainingLog;
      const first = log.activate("hybrid", { days: 5 });
      const startsBefore = JSON.parse(
        localStorage.getItem(log.STORAGE_KEY),
      ).starts;
      const updated = log.updateSettings("hybrid", { choice: "adapt" });
      const stored = JSON.parse(localStorage.getItem(log.STORAGE_KEY));
      return {
        first,
        updated,
        startsBefore,
        starts: stored.starts,
        active: log.activeProgram("hybrid"),
      };
    });
    expect(result.updated.since).toBe(result.first.since);
    expect(result.active.since).toBe(result.first.since);
    expect(result.active.settings).toEqual({ days: 5, choice: "adapt" });
    expect(result.starts).toEqual(result.startsBefore);
  });

  test("updateSettings sans programme actif : null", async ({ page }) => {
    const result = await page.evaluate(() =>
      window.LuxaTrainingLog.updateSettings("hybrid", { a: 1 }),
    );
    expect(result).toBeNull();
  });

  test("sessionVerdict : réussie, partielle, ratée", async ({ page }) => {
    const verdicts = await page.evaluate(() => {
      const make = (flags) => ({
        items: flags.map((done, i) => ({ key: `k${i}`, done })),
      });
      const verdict = window.LuxaTrainingLog.sessionVerdict;
      return [
        verdict(make([true, true, true])),
        verdict(make([true, true, false])),
        verdict(make([true, false, false])),
        verdict(make([true, false])),
      ];
    });
    expect(verdicts).toEqual(["reussie", "partielle", "ratee", "partielle"]);
  });

  // Enregistre des séances de course datées (jour i = i-ème jour passé).
  const seed = (page, specs) =>
    page.evaluate((list) => {
      const log = window.LuxaTrainingLog;
      list.forEach((spec, index) => {
        log.record({
          program: "hybrid",
          plan: "p",
          week: 0,
          day: index,
          title: "t",
          date: new Date(Date.UTC(2026, 0, 1 + index)).toISOString(),
          items: spec.map((item) => ({
            key: item.key,
            label: "l",
            kind: item.kind || "run",
            done: item.done,
            target: item.kind === "check" ? {} : { speed: 12 },
            actual: item.speed ? { speed: item.speed } : {},
          })),
        });
      });
      return log.struggle("hybrid", "p");
    }, specs);

  const failed = { key: "run-vma", done: false, speed: 10 };
  const ok = { key: "run-vma", done: true, speed: 12 };

  test("struggle : 3 séances ratées -> trop dur", async ({ page }) => {
    const result = await seed(page, [[failed], [failed], [failed]]);
    expect(result.tooHard).toBe(true);
    expect(result.failed).toBe(3);
    expect(result.considered).toBe(3);
    expect(result.total).toBe(3);
    expect(result.ratio).toBeCloseTo(0.833, 2);
  });

  test("struggle : 3 séances réussies -> pas trop dur", async ({ page }) => {
    const result = await seed(page, [[ok], [ok], [ok]]);
    expect(result.tooHard).toBe(false);
    expect(result.failed).toBe(0);
  });

  test("struggle : 2 séances seulement -> faux", async ({ page }) => {
    const result = await seed(page, [[failed], [failed]]);
    expect(result.considered).toBe(2);
    expect(result.tooHard).toBe(false);
  });

  test("struggle : footings faciles et mobilité ignorés", async ({ page }) => {
    const easy = { key: "run-easy", done: false, speed: 5 };
    const check = { key: "mobility", kind: "check", done: false };
    const result = await seed(page, [
      [failed],
      [easy],
      [check],
      [failed],
      [easy, check],
    ]);
    expect(result.considered).toBe(2);
    expect(result.total).toBe(5);
    expect(result.tooHard).toBe(false);
    expect(result.ratio).toBeCloseTo(0.833, 2);
  });

  test("struggle : 2 séances ratées suffisent, même sans retard de vitesse", async ({
    page,
  }) => {
    const miss = (key) => ({ key, kind: "strength", done: false });
    const session = [ok, miss("s1"), miss("s2")];
    const result = await seed(page, [session, session, session]);
    expect(result.failed).toBe(3);
    expect(result.ratio).toBeCloseTo(1, 2);
    expect(result.tooHard).toBe(true);
  });

  test("struggle : vitesse sous 95 % suffit, même sans séance ratée", async ({
    page,
  }) => {
    const slow = { key: "run-vma", done: true, speed: 11 };
    const result = await seed(page, [[slow], [slow], [slow]]);
    expect(result.failed).toBe(0);
    expect(result.ratio).toBeCloseTo(0.917, 2);
    expect(result.tooHard).toBe(true);
  });

  test("struggle : sinceCount ramène au silence", async ({ page }) => {
    await seed(page, [[failed], [failed], [failed]]);
    const results = await page.evaluate(() => {
      const struggle = window.LuxaTrainingLog.struggle;
      return [
        struggle("hybrid", "p", 1).tooHard,
        struggle("hybrid", "p", 2).tooHard,
      ];
    });
    expect(results).toEqual([true, false]);
  });

  // Après un choix (sinceCount), seules les séances prises en compte et
  // validées depuis comptent comme nouvelles.
  const since = (page, count) =>
    page.evaluate(
      (c) => window.LuxaTrainingLog.struggle("hybrid", "p", c),
      count,
    );

  test("struggle : après un choix, footings faciles et mobilité ne rouvrent pas l'alerte", async ({
    page,
  }) => {
    const easy = { key: "run-easy", done: false, speed: 5 };
    const check = { key: "mobility", kind: "check", done: false };
    await seed(page, [[failed], [failed], [failed], [easy], [check]]);
    const result = await since(page, 3);
    expect(result.total).toBe(5);
    expect(result.fresh).toBe(0);
    expect(result.tooHard).toBe(false);
  });

  test("struggle : après un choix, 2 séances réussies ne rouvrent pas l'alerte", async ({
    page,
  }) => {
    await seed(page, [[failed], [failed], [failed], [ok], [ok]]);
    const result = await since(page, 3);
    // La fenêtre des 3 dernières garde une ancienne séance ratée (83 %) :
    // sans le filtre « nouvelles séances », la moyenne passerait sous 95 %.
    expect(result.ratio).toBeLessThan(0.95);
    expect(result.fresh).toBe(2);
    expect(result.freshFailed).toBe(0);
    expect(result.tooHard).toBe(false);
  });

  test("struggle : après un choix, 2 nouvelles séances ratées rouvrent l'alerte", async ({
    page,
  }) => {
    await seed(page, [[failed], [failed], [failed], [ok], [failed], [failed]]);
    const result = await since(page, 3);
    expect(result.fresh).toBe(3);
    expect(result.freshFailed).toBe(2);
    expect(result.tooHard).toBe(true);
  });
});

const LOG_KEY = "luxa-fit-training-log-v1";

// Allure « m:ss/km » d'une cellule -> secondes par km.
function paceOf(text) {
  const match = /(\d+):(\d{2})\/km/.exec(text);
  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
}
// Charge « ≈ 105 kg » d'une ligne de tableau -> kg.
function loadOf(text) {
  const match = /≈ ([\d,]+) kg/.exec(text);
  return match ? Number(match[1].replace(",", ".")) : null;
}

test.describe("Programme hybride : page", () => {
  test.beforeEach(async ({ page }) => {
    await seedStorage(page, { "luxa-fit-performance-v1": RECORDS });
  });

  test("génère le plan : deux séances par jour", async ({ page }) => {
    await page.goto("/hybride.html");
    const results = page.locator("#hybrid-program-results");
    await expect(results).toBeHidden();
    await validateHybrid(page, { days: 70 });
    await expect(results).toBeVisible();
    await expect(page.locator("[data-hybrid-status]")).toHaveAttribute(
      "data-state",
      "success",
    );
    const week = results.locator(".sbd-week-card.is-current");
    await expect(week).toHaveCount(1);
    const days = week.locator("section.custom-session");
    await expect(days).toHaveCount(6);
    const monday = days.first();
    await expect(monday.locator("h5")).toHaveText("Jour 1");
    // Semaine 1 : le jour 1 est aujourd'hui, avec sa date réelle.
    await expect(monday.locator(".session-date time")).toHaveAttribute(
      "datetime",
      inDays(0),
    );
    await expect(monday.locator(".session-date")).toContainText("Aujourd'hui");
    await expect(monday).toContainText("Matin");
    await expect(monday).toContainText("Soir");
    await expect(monday.locator(".session-tracker")).toHaveCount(2);
    await expect(monday.getByText("Valider ma séance")).toHaveCount(2);
  });

  test("matin et soir : blocs distincts, intensité et écart conseillé", async ({
    page,
  }) => {
    await page.goto("/hybride.html");
    await validateHybrid(page, { rank: "chad", days: 70 });
    const days = page
      .locator("#hybrid-program-results .sbd-week-card.is-current")
      .locator("section.custom-session");
    const monday = days.first();
    await expect(monday.locator(".hybrid-day-tag")).toHaveText("Jour dur");
    await expect(monday.locator("h6")).toHaveText([
      "Matin · VMA",
      "Soir · Force jambes",
    ]);
    await expect(monday.getByText("Intense", { exact: true })).toHaveCount(2);
    await expect(monday.locator(".hybrid-gap")).toContainText(
      "Au moins 6 h de récupération",
    );
    await expect(days.nth(1).locator(".hybrid-day-tag")).toHaveText(
      "Jour facile",
    );
    // Vendredi : l'allure HYROX n'est courue qu'une fois, le soir.
    const friday = days.nth(4);
    await expect(friday.locator("h6")).toHaveText([
      "Matin · Footing d'activation",
      "Soir · Tours hybrides",
    ]);
    await expect(friday.getByText(/allure HYROX/)).toHaveCount(0);
  });

  test("valider la séance du soir adapte la suite", async ({ page }) => {
    await page.goto("/hybride.html");
    await validateHybrid(page, { days: 70 });
    const results = page.locator("#hybrid-program-results");
    const squatWeek2 = () =>
      results
        .locator(".sbd-week-card")
        .nth(1)
        .locator("tr", { hasText: "Squat" })
        .first()
        .textContent();
    const before = loadOf(await squatWeek2());
    expect(before).toBeGreaterThan(0);

    const evening = results
      .locator(".sbd-week-card")
      .first()
      .locator("section.custom-session")
      .first()
      .locator(".session-tracker")
      .nth(1);
    await evening.getByText("Valider ma séance").click();
    await evening.getByRole("button", { name: "Tout est réussi" }).click();
    await evening
      .getByRole("radiogroup", { name: /^Squat ·/ })
      .getByRole("radio", { name: "Pas atteint", exact: true })
      .check();
    await evening
      .getByLabel("Répétitions réussies par série")
      .first()
      .fill("2");
    await evening
      .getByRole("button", { name: "Enregistrer la séance" })
      .click();

    await expect
      .poll(() =>
        page.evaluate(
          (key) =>
            (JSON.parse(localStorage.getItem(key))?.sessions ?? []).filter(
              (session) => session.program === "hybrid" && session.day === 1,
            ).length,
          LOG_KEY,
        ),
      )
      .toBe(1);
    await expect
      .poll(async () => loadOf(await squatWeek2()))
      .toBeLessThan(before);
  });

  // Valide la séance du soir du jour 1 en manquant `missed` objectifs
  // (null = tous), puis renvoie le bloc de validation.
  async function saveEvening(page, missed) {
    await page.goto("/hybride.html");
    await validateHybrid(page, { days: 70 });
    // Première séance de la semaine en cours avec au moins deux objectifs.
    const trackers = page
      .locator("#hybrid-program-results .sbd-week-card")
      .first()
      .locator(".session-tracker");
    let evening = null;
    for (let t = 0; t < (await trackers.count()); t += 1) {
      const candidate = trackers.nth(t);
      await candidate.getByText("Valider ma séance").click();
      if ((await candidate.getByRole("radiogroup").count()) > 1) {
        evening = candidate;
        break;
      }
    }
    expect(evening).not.toBeNull();
    await evening.getByRole("button", { name: "Tout est réussi" }).click();
    const total = await evening.getByRole("radiogroup").count();
    const count = missed === null ? total : missed;
    for (let i = 0; i < count; i += 1) {
      const item = evening.locator(".session-tracker-item").nth(i);
      // Une action (mobilité) n'a pas de résultat : elle est « Non fait ».
      const notReached = item.getByRole("radio", { name: "Pas atteint" });
      if (await notReached.count()) await notReached.check();
      else await item.getByRole("radio", { name: "Non fait" }).check();
      const fields = item.getByRole("spinbutton");
      for (let f = 0; f < (await fields.count()); f += 1) {
        await fields.nth(f).fill("5");
      }
      // Temps réalisé : listes minutes / secondes.
      const lists = item.getByRole("combobox");
      if ((await lists.count()) === 2) {
        await lists.nth(0).selectOption("1");
        await lists.nth(1).selectOption("5");
      }
    }
    await evening
      .getByRole("button", { name: "Enregistrer la séance" })
      .click();
    return evening;
  }

  for (const [name, missed, label, css] of [
    ["réussie", 0, "Séance réussie", "is-reussie"],
    ["partielle", 1, "Séance partielle", "is-partielle"],
    ["ratée", null, "Séance ratée", "is-ratee"],
  ]) {
    test(`verdict : ${name}`, async ({ page }) => {
      const evening = await saveEvening(page, missed);
      const state = evening.locator(".session-tracker-state");
      await expect(state).toContainText(label);
      await expect(state).toHaveClass(new RegExp(css));
      await expect(
        page.getByRole("status").filter({ hasText: label }),
      ).toHaveCount(1);
    });
  }

  test("verdict : absent des autres programmes (Course)", async ({ page }) => {
    await seedStorage(page, {
      "luxa-fit-performance-v1": RECORDS,
      "luxa-fit-goals-v1": {
        sbd: null,
        hyrox: null,
        running: {
          distance: 5,
          time: 1290,
          date: inDays(56),
          start: inDays(0),
          weeklyKm: 25,
          longestKm: 8,
          frequency: 3,
        },
      },
      "luxa-fit-training-log-v1": {
        sessions: [],
        starts: { running: inDays(0) },
        programs: { running: { since: inDays(0), settings: {} } },
      },
    });
    await page.goto("/course.html");
    const session = page
      .locator(
        "#running-program-results .sbd-week-card:not([hidden]) .custom-session",
      )
      .nth(1);
    await session.getByText("Valider ma séance").click();
    await session
      .getByRole("radio", { name: "Pas atteint", exact: true })
      .check();
    await session.getByRole("radio", { name: "km/h" }).check();
    await session.getByRole("spinbutton").fill("12");
    await session
      .getByRole("button", { name: "Enregistrer la séance" })
      .click();
    const state = session.locator(".session-tracker-state");
    await expect(state).toContainText("Validée le");
    await expect(state).toContainText("Séance terminée");
    await expect(state).not.toContainText(/Séance (réussie|partielle|ratée)/);
  });

  test("allures : la VMA est plus rapide que le seuil", async ({ page }) => {
    await page.goto("/hybride.html");
    await validateHybrid(page, { rank: "chad", days: 70 });
    const days = page
      .locator("#hybrid-program-results .sbd-week-card")
      .first()
      .locator("section.custom-session");
    const morningPace = async (index) =>
      paceOf(
        await days
          .nth(index)
          .locator("table")
          .first()
          .locator("tbody tr")
          .first()
          .locator("td")
          .nth(2)
          .textContent(),
      );
    const vma = await morningPace(0);
    const threshold = await morningPace(2);
    expect(vma).toBeGreaterThan(0);
    expect(threshold).toBeGreaterThan(0);
    expect(vma).toBeLessThan(threshold);
  });

  test("plan de 3 semaines : simulation puis affûtage, sans semaine allégée", async ({
    page,
  }) => {
    await page.goto("/hybride.html");
    await validateHybrid(page, { days: 14 });
    const cards = page.locator("#hybrid-program-results .sbd-week-card");
    await expect(cards).toHaveCount(3);
    for (let index = 0; index < 3; index += 1) {
      await expect(cards.nth(index)).not.toContainText("Semaine allégée");
    }
    await expect(cards.nth(1)).toContainText("Simulation");
    await expect(cards.nth(2)).toContainText("Jour de course");
  });

  // Quel que soit le jour de la course, la dernière séance tombe à sa date,
  // la veille est l'activation, et les semaines ne se chevauchent pas.
  for (const extra of [0, 1, 3, 5]) {
    test(`course à J+${28 + extra} : jour de course à la date réelle`, async ({
      page,
    }) => {
      const days = 28 + extra;
      await page.goto("/hybride.html");
      await validateHybrid(page, { days });
      const last = page
        .locator("#hybrid-program-results .sbd-week-card")
        .last()
        .locator("section.custom-session");
      await expect(last.last().locator("h6")).toHaveText("Jour de course");
      await expect(last.last().locator(".session-date time")).toHaveAttribute(
        "datetime",
        inDays(days),
      );
      await expect(last.nth(4).locator(".session-date time")).toHaveAttribute(
        "datetime",
        inDays(days - 1),
      );
      const dates = await page
        .locator("#hybrid-program-results .session-date time")
        .evaluateAll((nodes) => nodes.map((node) => node.dateTime));
      expect(dates[0]).toBe(inDays(0));
      expect([...dates].sort()).toEqual(dates);
      expect(new Set(dates).size).toBe(dates.length);
    });
  }

  test("allure HYROX : jamais plus rapide que le seuil", async ({ page }) => {
    await page.goto("/hybride.html");
    // 1:10:00 visé : à la dernière semaine de charge, la demi-allure
    // (4200 × 0,5 / 8 ≈ 4:23/km) est plus rapide que le seuil du VDOT de
    // 45:00 : l'allure HYROX est alors bornée au seuil.
    await validateHybrid(page, {
      rank: "chad",
      days: 77,
      hyroxTime: "1:10:00",
    });
    const cards = page.locator("#hybrid-program-results .sbd-week-card");
    await expect(cards).toHaveCount(11);
    // `table` : 0 = séance du matin, 1 = séance du soir.
    const firstPace = async (weekIndex, dayIndex, table = 0) =>
      paceOf(
        await cards
          .nth(weekIndex)
          .locator("section.custom-session")
          .nth(dayIndex)
          .locator("table")
          .nth(table)
          .locator("tbody tr")
          .first()
          .locator("td")
          .nth(2)
          .textContent(),
      );
    // Semaines de charge (0, 1, 2, 4, 5, 6, 8) : jamais plus rapide que le seuil.
    for (const weekIndex of [0, 1, 2, 4, 5, 6, 8]) {
      const threshold = await firstPace(weekIndex, 2);
      // Allure HYROX : tours hybrides du vendredi soir.
      const hyroxPace = await firstPace(weekIndex, 4, 1);
      expect(threshold).toBeGreaterThan(0);
      expect(hyroxPace).toBeGreaterThanOrEqual(threshold);
    }
    // Dernière semaine de charge : bornée exactement au seuil.
    expect(await firstPace(8, 4, 1)).toBe(await firstPace(8, 2));
  });

  test("questionnaire : une saisie en cours survit à une mise à jour des performances", async ({
    page,
  }) => {
    await page.goto("/hybride.html");
    const form = page.locator("[data-program-questionnaire]");
    await selectDuration(form, "Temps HYROX visé", "1:18:00");
    await page.evaluate(() => {
      window.dispatchEvent(
        new CustomEvent("luxafit:performancechange", {
          detail: window.luxaFitPerformance.getPerformance(),
        }),
      );
      window.dispatchEvent(
        new StorageEvent("storage", { key: "luxa-fit-performance-v1" }),
      );
    });
    expect(await durationOf(form, "Temps HYROX visé")).toBe("1:18:00");
  });

  test("affûtage : activation et jour de course sans « Matin » ni « Soir »", async ({
    page,
  }) => {
    await page.goto("/hybride.html");
    await validateHybrid(page, { days: 14 });
    const taper = page
      .locator("#hybrid-program-results .sbd-week-card")
      .last()
      .locator("section.custom-session");
    for (const index of [4, 5]) {
      await expect(taper.nth(index).locator("h6")).toHaveCount(1);
      await expect(taper.nth(index).locator("h6")).not.toContainText(
        /Matin|Soir/,
      );
    }
    await expect(taper.nth(4).locator("h6")).toHaveText("Activation");
  });

  test("déconnexion : le plan disparaît sans erreur", async ({ page }) => {
    await page.goto("/hybride.html");
    await validateHybrid(page, { days: 70 });
    const results = page.locator("#hybrid-program-results");
    await expect(results).toBeVisible();
    await page.evaluate(() => {
      localStorage.clear();
      window.dispatchEvent(new StorageEvent("storage", { key: null }));
    });
    await expect(results).toBeHidden();
    await expect(results).toBeEmpty();
  });

  test("mobile : la pastille d'un jour est cochée quand ses deux séances sont validées", async ({
    page,
  }, testInfo) => {
    test.skip(
      testInfo.project.name !== "mobile-chrome",
      "Carrousel vérifié sur mobile-chrome.",
    );
    await page.goto("/hybride.html");
    await validateHybrid(page, { days: 70 });
    const week = () => page.locator(".sbd-week-card:not([hidden])");
    for (let day = 1; day <= 6; day += 1) {
      await expect(
        week().getByRole("button", { name: new RegExp(`^Jour ${day} ·`) }),
      ).toHaveText(`J${day}`);
    }
    const save = async (index) => {
      const tracker = week()
        .locator("section.custom-session")
        .first()
        .locator(".session-tracker")
        .nth(index);
      await tracker.getByText("Valider ma séance").click();
      await tracker.getByRole("button", { name: "Tout est réussi" }).click();
      await tracker
        .getByRole("button", { name: "Enregistrer la séance" })
        .click();
    };
    await save(0);
    await expect(
      week().getByRole("button", { name: /^Jour 1 · .*\(validée\)$/ }),
    ).toHaveCount(0);
    await save(1);
    await expect(
      week().getByRole("button", { name: /^Jour 1 · .*\(validée\)$/ }),
    ).toBeVisible();
  });
});

// Le chrono HYROX fait partie des six repères du Dashboard, enregistrés
// ensemble (un enregistrement sans lui est refusé) : sans repères, aucun
// plan n'est généré et la liste dit ce qui manque.
test.describe("Programme hybride : prérequis", () => {
  test("sans chrono HYROX, pas de plan", async ({ page }) => {
    await page.goto("/hybride.html");
    const checklist = page.locator("[data-program-checklist]");
    await expect(checklist.getByText(/chrono HYROX.*à faire/)).toBeAttached();
    await validateHybrid(page, { days: 70 });
    await expect(page.locator("#hybrid-program-results")).toBeHidden();
    await expect(page.locator("[data-hybrid-status]")).toContainText(
      "chrono HYROX",
    );
    await expect(page.locator("[data-program-questionnaire]")).toBeVisible();
  });
});

// L'Hybride remplace Course et HYROX : jamais deux à la fois.
test.describe("Programme hybride : exclusivité avec Course et HYROX", () => {
  const logWith = (program) => ({
    sessions: [],
    starts: {},
    programs: { [program]: { since: inDays(0), settings: {} } },
  });
  const programsOf = (page) =>
    page.evaluate(() =>
      Object.keys(
        JSON.parse(localStorage.getItem("luxa-fit-training-log-v1")).programs,
      ),
    );
  // Objectif Hybride enregistré (null si aucun) : un refus n'en crée pas.
  const hybridGoalOf = (page) =>
    page.evaluate(() => {
      const goals = JSON.parse(localStorage.getItem("luxa-fit-goals-v1"));
      return goals?.hybrid ?? null;
    });

  test("refusé si Course est actif", async ({ page }) => {
    await seedStorage(page, {
      "luxa-fit-performance-v1": RECORDS,
      "luxa-fit-training-log-v1": logWith("running"),
    });
    await page.goto("/hybride.html");
    const checklist = page.locator("[data-program-checklist]");
    await expect(
      checklist.getByText(/Aucun programme Course ou HYROX en cours.*à faire/),
    ).toBeAttached();
    await expect(
      checklist.getByRole("link", { name: /Abandonner ce programme/ }),
    ).toHaveAttribute("href", "course.html#programme");
    await validateHybrid(page, { days: 70 });
    const status = page.locator("[data-hybrid-status]");
    await expect(status).toHaveAttribute("data-state", "error");
    await expect(status).toHaveText(
      "Le programme Hybride remplace les programmes Course et HYROX : abandonne d'abord Course.",
    );
    expect(await programsOf(page)).toEqual(["running"]);
    expect(await hybridGoalOf(page)).toBeNull();
    await expect(page.locator("#hybrid-program-results")).toBeHidden();
  });

  test("refusé si HYROX est actif", async ({ page }) => {
    await seedStorage(page, {
      "luxa-fit-performance-v1": RECORDS,
      "luxa-fit-training-log-v1": logWith("hyrox"),
    });
    await page.goto("/hybride.html");
    await expect(
      page
        .locator("[data-program-checklist]")
        .getByRole("link", { name: /Abandonner ce programme/ }),
    ).toHaveAttribute("href", "hyrox.html#programme");
    await validateHybrid(page, { days: 70 });
    const status = page.locator("[data-hybrid-status]");
    await expect(status).toHaveAttribute("data-state", "error");
    await expect(status).toHaveText(
      "Le programme Hybride remplace les programmes Course et HYROX : abandonne d'abord HYROX.",
    );
    expect(await programsOf(page)).toEqual(["hyrox"]);
    expect(await hybridGoalOf(page)).toBeNull();
    await expect(page.locator("#hybrid-program-results")).toBeHidden();
  });

  test("Course refusée si Hybride est actif", async ({ page }) => {
    await seedStorage(page, {
      "luxa-fit-performance-v1": RECORDS,
      "luxa-fit-training-log-v1": logWith("hybrid"),
    });
    await page.goto("/course.html");
    const checklist = page.locator("[data-program-checklist]");
    await expect(
      checklist.getByText(/Aucun programme Hybride en cours.*à faire/),
    ).toBeAttached();
    await expect(
      checklist.getByRole("link", { name: /Abandonner/ }),
    ).toHaveAttribute("href", "hybride.html#programme");
    const form = page.locator("[data-running-form]");
    await form.getByLabel("Distance visée").selectOption("10");
    await selectDuration(form, "Temps visé", "45:00");
    await form.getByLabel("Kilomètres actuels par semaine").fill("30");
    await form.getByLabel("Sortie la plus longue récente").fill("10");
    await form.getByLabel("Date du test ou de la course").fill(inDays(56));
    await form.getByRole("button", { name: /Valider mon plan/ }).click();
    const status = page.locator("[data-running-status]");
    await expect(status).toHaveAttribute("data-state", "error");
    await expect(status).toHaveText(
      "Le programme Hybride remplace les programmes Course et HYROX : abandonne d'abord Hybride.",
    );
    expect(await programsOf(page)).toEqual(["hybrid"]);
  });

  test("HYROX refusé si Hybride est actif", async ({ page }) => {
    await seedStorage(page, {
      "luxa-fit-performance-v1": RECORDS,
      "luxa-fit-training-log-v1": logWith("hybrid"),
    });
    await page.goto("/hyrox.html");
    await expect(
      page
        .locator("[data-program-checklist]")
        .getByText(/Aucun programme Hybride en cours.*à faire/),
    ).toBeAttached();
    await page
      .getByRole("button", { name: /Valider mon programme HYROX/ })
      .click();
    const status = page.locator("[data-hyrox-status]");
    await expect(status).toHaveAttribute("data-state", "error");
    await expect(status).toHaveText(
      "Le programme Hybride remplace les programmes Course et HYROX : abandonne d'abord Hybride.",
    );
    expect(await programsOf(page)).toEqual(["hybrid"]);
  });
});

// Corrections de la revue finale : allures, catégorie, plans courts, profil prudent.
test.describe("Programme hybride : corrections", () => {
  test.beforeEach(async ({ page }) => {
    await seedStorage(page, { "luxa-fit-performance-v1": RECORDS });
  });

  // Allure VMA (cellule « Intensité ») de la séance du lundi matin d'une semaine.
  const vmaPaceOf = async (page, weekIndex) =>
    paceOf(
      await page
        .locator("#hybrid-program-results .sbd-week-card")
        .nth(weekIndex)
        .locator("section.custom-session")
        .first()
        .locator("table")
        .first()
        .locator("tbody tr")
        .first()
        .locator("td")
        .nth(2)
        .textContent(),
    );

  test("sortie longue courue lentement : les allures ne bougent pas", async ({
    page,
  }) => {
    await page.goto("/hybride.html");
    await validateHybrid(page, { days: 70 });
    const before = await vmaPaceOf(page, 1);
    expect(before).toBeGreaterThan(0);

    // Samedi de la semaine 1 : la sortie longue est la séance du matin.
    const tracker = page
      .locator("#hybrid-program-results .sbd-week-card")
      .first()
      .locator("section.custom-session")
      .nth(5)
      .locator(".session-tracker")
      .first();
    await tracker.getByText("Valider ma séance").click();
    await tracker.getByRole("button", { name: "Tout est réussi" }).click();
    await tracker.getByRole("radio", { name: "km/h" }).check();
    await tracker.getByLabel("Vitesse moyenne").fill("6");
    await tracker
      .getByRole("button", { name: "Enregistrer la séance" })
      .click();
    await expect
      .poll(() =>
        page.evaluate(
          (key) =>
            (JSON.parse(localStorage.getItem(key))?.sessions ?? []).filter(
              (session) => session.program === "hybrid" && session.day === 10,
            ).length,
          LOG_KEY,
        ),
      )
      .toBe(1);
    await expect(
      page
        .locator("#hybrid-program-results .sbd-week-card")
        .first()
        .locator("section.custom-session")
        .nth(5)
        .locator(".session-tracker.is-logged"),
    ).toHaveCount(1);
    expect(await vmaPaceOf(page, 1)).toBe(before);
  });

  test("catégorie choisie : prioritaire sur le sexe du profil", async ({
    page,
  }) => {
    await seedStorage(page, {
      "luxa-fit-performance-v1": RECORDS,
      "luxa-fit-profile-v1": { ...SAMPLE_PROFILE, sex: "femme" },
    });
    await page.goto("/hybride.html");
    const form = page.locator("[data-program-questionnaire]");
    await expect(form.getByLabel("Catégorie")).toHaveValue("women");
    await form.getByLabel("Catégorie").selectOption("men");
    await validateHybrid(page, { days: 70 });
    const results = page.locator("#hybrid-program-results");
    await expect(results).toBeVisible();
    const settings = await page.evaluate(
      (key) => JSON.parse(localStorage.getItem(key)).programs.hybrid.settings,
      LOG_KEY,
    );
    expect(settings.gender).toBe("men");
    await expect(results).toContainText(
      "Poids de course Open Homme : traîneau poussé 152 kg",
    );
    // Semaine 1, lundi soir : 152 kg + 15 % ≈ 175 kg (Homme).
    await expect(
      results
        .locator(".sbd-week-card")
        .first()
        .locator("tr", { hasText: "Sled Push lourd" }),
    ).toContainText("175 kg");
  });

  test("plan de 4 semaines : la semaine 2 reste sous le pic", async ({
    page,
  }) => {
    await page.goto("/hybride.html");
    // La course tombe le dernier jour de la dernière semaine : 3 × 7 + 6 jours.
    await validateHybrid(page, { rank: "chad", days: 27 });
    const cards = page.locator("#hybrid-program-results .sbd-week-card");
    await expect(cards).toHaveCount(4);
    const week2 = cards.nth(1);
    const longRun = await week2
      .locator("tr", { hasText: "Sortie longue" })
      .first()
      .locator("td")
      .nth(1)
      .textContent();
    expect(Number.parseInt(longRun, 10)).toBeLessThan(100);
    const vma = await week2
      .locator("tr", { hasText: "Fractions 1000 m" })
      .first()
      .locator("td")
      .nth(1)
      .textContent();
    expect(Number.parseInt(vma, 10)).toBeLessThan(8);
  });

  test("profil prudent : traîneaux au poids de course, sans surcharge", async ({
    page,
  }) => {
    await seedStorage(page, {
      "luxa-fit-performance-v1": RECORDS,
      "luxa-fit-profile-v1": { ...SAMPLE_PROFILE, age: 62 },
    });
    await page.goto("/hybride.html");
    await validateHybrid(page, { days: 70 });
    const results = page.locator("#hybrid-program-results");
    await expect(results).toBeVisible();
    await expect(results).not.toContainText("course + 15 %");
    await expect(
      results
        .locator(".sbd-week-card")
        .first()
        .locator("tr", { hasText: "Sled Push" })
        .first(),
    ).toContainText("152 kg");
  });

  test("validation : le formulaire se construit à l'ouverture et garde la saisie", async ({
    page,
  }) => {
    await page.goto("/hybride.html");
    await validateHybrid(page, { days: 70 });
    const results = page.locator("#hybrid-program-results");
    // Aucun champ tant qu'aucune séance n'est ouverte.
    await expect(results.locator(".session-tracker-form")).toHaveCount(0);
    const evening = () =>
      results
        .locator(".sbd-week-card")
        .first()
        .locator("section.custom-session")
        .first()
        .locator(".session-tracker")
        .nth(1);
    await evening().getByText("Valider ma séance").click();
    await evening().getByRole("button", { name: "Tout est réussi" }).click();
    await evening()
      .getByRole("radiogroup", { name: /^Squat ·/ })
      .getByRole("radio", { name: "Pas atteint", exact: true })
      .check();
    await evening()
      .getByLabel("Répétitions réussies par série")
      .first()
      .fill("2");
    await evening()
      .getByRole("button", { name: "Enregistrer la séance" })
      .click();
    await expect(evening().locator(".session-tracker-state")).toContainText(
      "Validée le",
    );
    await expect(evening().locator("summary")).toBeFocused();
    await evening().getByText("Modifier ma séance").click();
    await expect(
      evening()
        .getByRole("radiogroup", { name: /^Squat ·/ })
        .getByRole("radio", { name: "Pas atteint" }),
    ).toBeChecked();
    await expect(
      evening().getByLabel("Répétitions réussies par série").first(),
    ).toHaveValue("2");
  });

  test("semaine de simulation : traîneaux sans surcharge", async ({ page }) => {
    await page.goto("/hybride.html");
    await validateHybrid(page, { days: 14 });
    const simulation = page
      .locator("#hybrid-program-results .sbd-week-card")
      .nth(1);
    await expect(simulation).toContainText("Simulation");
    await expect(simulation).not.toContainText("course + 15 %");
    await expect(
      simulation.locator("tr", { hasText: "Sled Push" }).first(),
    ).toContainText("152 kg");
  });
});

// Le plan vise les temps cibles : montée linéaire du niveau actuel (semaine 1)
// jusqu'à la cible (dernière semaine de charge, ni simulation ni affûtage).
// Plan de 11 semaines (77 jours) : gabarits 0,1,2,allégée,4,5,5,allégée,4,
// simulation, affûtage ; dernière semaine de charge = index 8.
const IRREALISTIC = { days: 77, hyroxTime: "1:10:00", runTime: "38:00" };
const REALISTIC = { days: 70, hyroxTime: "1:24:00", runTime: "46:30" };
const BUILD_WEEKS = [0, 1, 2, 4, 5, 6, 8];
const LAST_LOAD = 8;

// Allure de la première ligne de la séance du matin (jour `dayIndex`), ou
// du soir avec `table` = 1.
const morningPaceOf = async (page, weekIndex, dayIndex, table = 0) =>
  paceOf(
    await page
      .locator("#hybrid-program-results .sbd-week-card")
      .nth(weekIndex)
      .locator("section.custom-session")
      .nth(dayIndex)
      .locator("table")
      .nth(table)
      .locator("tbody tr")
      .first()
      .locator("td")
      .nth(2)
      .textContent(),
  );

// Allures intervalles (s/km) du VDOT d'un chrono 10 km.
const intervalPace = (page, seconds) =>
  page.evaluate((s) => {
    const science = window.LuxaTrainingScience;
    return science.paces(science.vdot(10000, s)).interval;
  }, seconds);

test.describe("Programme hybride : temps cibles", () => {
  test.beforeEach(async ({ page }) => {
    await seedStorage(page, { "luxa-fit-performance-v1": RECORDS });
  });

  test("cible irréaliste : semaine 1 au niveau actuel, dernière semaine de charge à la cible", async ({
    page,
  }) => {
    await page.goto("/hybride.html");
    await validateHybrid(page, IRREALISTIC);
    await expect(
      page.locator("#hybrid-program-results .sbd-week-card"),
    ).toHaveCount(11);
    const now = await intervalPace(page, 47 * 60 + 15);
    const goal = await intervalPace(page, 38 * 60);
    expect(
      Math.abs((await morningPaceOf(page, 0, 0)) - now),
    ).toBeLessThanOrEqual(1);
    expect(
      Math.abs((await morningPaceOf(page, LAST_LOAD, 0)) - goal),
    ).toBeLessThanOrEqual(1);
  });

  test("simulation au temps visé", async ({ page }) => {
    await page.goto("/hybride.html");
    await validateHybrid(page, { ...IRREALISTIC, rank: "chad" });
    const results = page.locator("#hybrid-program-results");
    const simulation = results.locator(".sbd-week-card").nth(9);
    await expect(simulation).toContainText("Simulation");
    await expect(simulation).toContainText("1:10:00");
    await expect(results).not.toContainText("plan 1:");
  });

  test("bandeau de faisabilité : annonce le temps visé, pas la projection", async ({
    page,
  }) => {
    await page.goto("/hybride.html");
    await validateHybrid(page, IRREALISTIC);
    const feasibility = page.locator(
      "#hybrid-program-results .goal-feasibility",
    );
    await expect(feasibility).toContainText(
      "Le programme Hybride vise quand même 1:10:00.",
    );
    await expect(feasibility).not.toContainText("Le programme vise");
    await expect(feasibility).not.toContainText("pour cette course");
    // La date réaliste proposée par l'analyse reste affichée.
    await expect(feasibility).toContainText("Date réaliste pour 1:10:00");
  });

  test("progression monotone", async ({ page }) => {
    await page.goto("/hybride.html");
    await validateHybrid(page, { ...IRREALISTIC, rank: "chad" });
    let previous = Infinity;
    for (const weekIndex of BUILD_WEEKS) {
      const current = await morningPaceOf(page, weekIndex, 0);
      expect(current).toBeGreaterThan(0);
      expect(current).toBeLessThanOrEqual(previous);
      previous = current;
    }
    // La montée est réelle : la dernière semaine de charge est plus rapide.
    expect(await morningPaceOf(page, LAST_LOAD, 0)).toBeLessThan(
      await morningPaceOf(page, 0, 0),
    );
  });

  test("plan de 10 semaines : cible atteinte à la dernière semaine de charge, pas sur l'allégée", async ({
    page,
  }) => {
    // Gabarits 0,1,2,allégée,4,5,5,allégée,simulation,affûtage : la dernière
    // semaine de charge est l'index 6 (l'allégée qui suit n'en est pas une).
    await page.goto("/hybride.html");
    await validateHybrid(page, { rank: "chad", ...IRREALISTIC, days: 70 });
    await expect(
      page.locator("#hybrid-program-results .sbd-week-card"),
    ).toHaveCount(10);
    const goal = await intervalPace(page, 38 * 60);
    expect(
      Math.abs((await morningPaceOf(page, 6, 0)) - goal),
    ).toBeLessThanOrEqual(1);
    // HYROX : (5100 − 4200) / 6 = 150 s = 2 min 30 par semaine.
    await expect(
      page.getByRole("dialog", { name: "Objectif très ambitieux" }),
    ).toContainText("−2 min 30 par semaine");
  });

  test("cible déjà atteinte : les allures restent au niveau actuel", async ({
    page,
  }) => {
    await page.goto("/hybride.html");
    await validateHybrid(page, {
      rank: "chad",
      days: 77,
      hyroxTime: "1:30:00",
      runTime: "50:00",
    });
    const vma = await morningPaceOf(page, 0, 0);
    // Allure HYROX : tours hybrides du vendredi soir.
    const hyroxPace = await morningPaceOf(page, 0, 4, 1);
    const now = await intervalPace(page, 47 * 60 + 15);
    expect(Math.abs(vma - now)).toBeLessThanOrEqual(1);
    for (const weekIndex of BUILD_WEEKS) {
      expect(await morningPaceOf(page, weekIndex, 0)).toBe(vma);
      expect(await morningPaceOf(page, weekIndex, 4, 1)).toBe(hyroxPace);
    }
  });

  test("plan de 3 semaines : semaine 1 à la cible", async ({ page }) => {
    await page.goto("/hybride.html");
    await validateHybrid(page, { ...IRREALISTIC, days: 14 });
    await expect(
      page.locator("#hybrid-program-results .sbd-week-card"),
    ).toHaveCount(3);
    const goal = await intervalPace(page, 38 * 60);
    expect(
      Math.abs((await morningPaceOf(page, 0, 0)) - goal),
    ).toBeLessThanOrEqual(1);
  });
});

test.describe("Programme hybride : pop-up objectif ambitieux", () => {
  test.beforeEach(async ({ page }) => {
    await seedStorage(page, { "luxa-fit-performance-v1": RECORDS });
  });

  const dialogOf = (page) =>
    page.getByRole("dialog", { name: "Objectif très ambitieux" });

  test("pop-up : objectif irréaliste", async ({ page }) => {
    await page.goto("/hybride.html");
    await validateHybrid(page, IRREALISTIC);
    const dialog = dialogOf(page);
    await expect(dialog).toBeVisible();
    // Gain d'allure 10 km par semaine, sur 8 semaines de montée.
    const runGain = await page.evaluate((lastLoad) => {
      const science = window.LuxaTrainingScience;
      const tenKm = (s) => science.predict(science.vdot(10000, s), 10000) / 10;
      return Math.round((tenKm(47 * 60 + 15) - tenKm(38 * 60)) / lastLoad);
    }, LAST_LOAD);
    await expect(dialog).toContainText(`−${runGain} s/km par semaine`);
    // HYROX : (5100 − 4200) / 8 = 112,5 s ≈ 1 min 53 par semaine.
    await expect(dialog).toContainText("−1 min 53 par semaine");
    await expect(
      dialog.getByRole("button", { name: "J'ai compris" }),
    ).toBeFocused();
    await expect(page.locator("[data-hybrid-status]")).toContainText(
      "Objectif très ambitieux : la difficulté augmente nettement au fil des semaines.",
    );
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(
      page.locator("#hybrid-program-results .ambition-warning"),
    ).toContainText("Objectif très ambitieux");
  });

  test("pop-up : une fois par session", async ({ page }) => {
    await page.goto("/hybride.html");
    await validateHybrid(page, IRREALISTIC);
    const dialog = dialogOf(page);
    await expect(dialog).toBeVisible();
    await dialog.getByRole("button", { name: "J'ai compris" }).click();
    await expect(dialog).toBeHidden();
    await page.reload();
    const warning = page.locator("#hybrid-program-results .ambition-warning");
    await expect(warning).toBeVisible();
    await expect(dialog).toBeHidden();
  });

  test("pop-up : texte atteignable au clavier seulement s'il défile", async ({
    page,
  }) => {
    await page.goto("/hybride.html");
    await validateHybrid(page, IRREALISTIC);
    await expect(dialogOf(page)).toBeVisible();
    const state = await page
      .locator(".ambition-dialog-text")
      .evaluate((element) => ({
        overflows: element.scrollHeight > element.clientHeight,
        tabStop: element.getAttribute("tabindex") === "0",
      }));
    expect(state.tabStop).toBe(state.overflows);
  });

  test("pop-up : fermée par Échap, pas de retour dans la session", async ({
    page,
  }) => {
    await page.goto("/hybride.html");
    await validateHybrid(page, IRREALISTIC);
    const dialog = dialogOf(page);
    await expect(dialog).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await page.reload();
    await expect(
      page.locator("#hybrid-program-results .ambition-warning"),
    ).toBeVisible();
    await expect(dialog).toBeHidden();
  });

  test("pop-up : course irréaliste → allures jamais tenues", async ({
    page,
  }) => {
    await page.goto("/hybride.html");
    await validateHybrid(page, IRREALISTIC);
    const dialog = dialogOf(page);
    await expect(dialog).toContainText("des allures que tu n'as jamais tenues");
    await expect(dialog).not.toContainText("des temps que tu n'as jamais");
  });

  test("pop-up : HYROX seul irréaliste → temps jamais réalisés", async ({
    page,
  }) => {
    await page.goto("/hybride.html");
    await validateHybrid(page, {
      days: 77,
      hyroxTime: "1:10:00",
      runTime: "46:30",
    });
    const verdicts = await page.evaluate(() => {
      const goal = window.LuxaGoals.load("hybrid");
      const records = window.luxaFitPerformance.getPerformance();
      const result = window.LuxaGoals.assess("hybrid", goal, records);
      return [result.hyrox.verdict, result.running.verdict];
    });
    expect(verdicts[0]).toBe("irrealiste");
    expect(verdicts[1]).not.toBe("irrealiste");
    const dialog = dialogOf(page);
    await expect(dialog).toContainText("des temps que tu n'as jamais réalisés");
    await expect(dialog).not.toContainText("des allures que tu n'as jamais");
  });

  test("pop-up : rouverte à l'ouverture tant qu'elle n'a pas été fermée", async ({
    page,
  }) => {
    await page.goto("/hybride.html");
    await validateHybrid(page, IRREALISTIC);
    await expect(dialogOf(page)).toBeVisible();
    await page.reload();
    await expect(dialogOf(page)).toBeVisible();
  });

  test("pop-up : objectif réaliste", async ({ page }) => {
    await page.goto("/hybride.html");
    await validateHybrid(page, REALISTIC);
    const results = page.locator("#hybrid-program-results");
    await expect(results).toBeVisible();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(results.locator(".ambition-warning")).toHaveCount(0);
    await expect(page.locator("[data-hybrid-status]")).not.toContainText(
      "Objectif très ambitieux",
    );
  });

  test("pop-up : mouvement réduit", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/hybride.html");
    await validateHybrid(page, IRREALISTIC);
    const dialog = dialogOf(page);
    await expect(dialog).toBeVisible();
    const animations = await dialog.evaluate((element) => {
      const icon = element.querySelector(".ambition-dialog-icon");
      return [
        getComputedStyle(element).animationName,
        getComputedStyle(element, "::backdrop").animationName,
        getComputedStyle(icon).animationName,
        getComputedStyle(icon, "::after").animationName,
      ];
    });
    animations.forEach((name) => expect(name).toBe("none"));
  });

  test("pop-up : animée sans mouvement réduit", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await page.goto("/hybride.html");
    await validateHybrid(page, IRREALISTIC);
    const dialog = dialogOf(page);
    await expect(dialog).toBeVisible();
    const name = await dialog.evaluate(
      (element) => getComputedStyle(element).animationName,
    );
    expect(name).not.toBe("none");
  });

  test("pop-up : déconnexion", async ({ page }) => {
    await page.goto("/hybride.html");
    await validateHybrid(page, IRREALISTIC);
    const dialog = dialogOf(page);
    await expect(dialog).toBeVisible();
    await page.evaluate(() => {
      localStorage.clear();
      window.dispatchEvent(new StorageEvent("storage", { key: null }));
    });
    await expect(dialog).toBeHidden();
    await expect(page.locator("#hybrid-program-results")).toBeHidden();
  });
});

// Écart trop grand : l'encadré « Ça devient trop dur » propose d'adapter le
// programme (projection réaliste) ou de garder les temps cibles.
test.describe("Programme hybride : ça devient trop dur", () => {
  test.beforeEach(async ({ page }) => {
    await seedStorage(page, { "luxa-fit-performance-v1": RECORDS });
  });

  const boxOf = (page) =>
    page.getByRole("region", { name: "Ça devient trop dur" });
  const settingsOf = (page) =>
    page.evaluate(
      (key) => JSON.parse(localStorage.getItem(key)).programs.hybrid.settings,
      LOG_KEY,
    );
  const goalsOf = (page) =>
    page.evaluate(() => localStorage.getItem("luxa-fit-goals-v1"));

  // Ajoute `count` séances du plan en cours (semaine `week + 1`, à partir de
  // la séance `from`) : fractions VMA prévues à 12 km/h, courues à `speed`.
  // `item` remplace l'exercice (footing facile, mobilité…).
  const seedRuns = (
    page,
    { from = 0, count = 3, speed = 10, week = 0, item = null } = {},
  ) =>
    page.evaluate(
      ({ from, count, speed, week, item }) => {
        const goal = window.LuxaGoals.load("hybrid");
        const { plan } = window.LuxaGoals.schedule(goal, 3, 24);
        for (let index = from; index < from + count; index += 1) {
          window.LuxaTrainingLog.record({
            program: "hybrid",
            plan,
            week,
            day: index,
            title: `Séance ${index}`,
            date: new Date(Date.now() - (20 - index) * 60000).toISOString(),
            items: [
              item || {
                key: "hybrid-vma",
                label: "VMA",
                kind: "run",
                done: speed >= 12,
                target: { speed: 12 },
                actual: { speed },
              },
            ],
          });
        }
      },
      { from, count, speed, week, item },
    );
  const EASY_RUN = {
    key: "hybrid-footing-easy",
    label: "Footing facile",
    kind: "run",
    done: false,
    target: { speed: 10 },
    actual: { speed: 8 },
  };
  const MOBILITY = {
    key: "hybrid-mobility",
    label: "Mobilité",
    kind: "check",
    done: false,
    target: {},
    actual: {},
  };

  // Garde les temps cibles après 3 séances ratées.
  async function keepTargets(page) {
    await start(page);
    await seedRuns(page);
    await boxOf(page)
      .getByRole("button", { name: "Garder mes temps cibles" })
      .click();
    await expect(boxOf(page)).toHaveCount(0);
  }

  // Plan irréaliste validé, pop-up fermée.
  async function start(page) {
    await page.goto("/hybride.html");
    await validateHybrid(page, IRREALISTIC);
    const dialog = page.getByRole("dialog", {
      name: "Objectif très ambitieux",
    });
    await expect(dialog).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
  }

  test("écart trop grand → encadré", async ({ page }) => {
    await start(page);
    await expect(boxOf(page)).toHaveCount(0);
    await seedRuns(page);
    const box = boxOf(page);
    await expect(box).toBeVisible();
    await expect(box).toContainText("83 %");
    await expect(
      box.getByRole("button", { name: "Adapter le programme" }),
    ).toBeVisible();
    await expect(
      box.getByRole("button", { name: "Garder mes temps cibles" }),
    ).toBeVisible();
    await expect(page.locator("[data-hybrid-status]")).toContainText(
      "Ça devient trop dur",
    );
  });

  test("adapter : vise la projection à partir de la semaine en cours", async ({
    page,
  }) => {
    await start(page);
    const goalsBefore = await goalsOf(page);
    await seedRuns(page);
    await expect(boxOf(page)).toBeVisible();
    const week1Before = await morningPaceOf(page, 0, 0);
    const lastLoadBefore = await morningPaceOf(page, LAST_LOAD, 0);

    await boxOf(page)
      .getByRole("button", { name: "Adapter le programme" })
      .click();
    await expect(boxOf(page)).toHaveCount(0);
    const settings = await settingsOf(page);
    expect(settings).toMatchObject({
      division: "open",
      gender: "men",
      mode: "adapte",
      adaptedFrom: 0,
      keptAt: 3,
    });
    expect(settings.adaptedOn).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    // Projection HYROX : plus lente que 1:10:00, plus rapide que 1:25:00.
    expect(settings.adaptedHyrox).toBeGreaterThan(4200);
    expect(settings.adaptedHyrox).toBeLessThan(5100);
    expect(settings.adaptedVdot).toBeGreaterThan(0);

    const banner = page.getByRole("region", { name: /Programme adapté le/ });
    await expect(banner).toBeVisible();
    const adaptedClock = await page.evaluate((s) => {
      const h = Math.floor(s / 3600);
      const m = String(Math.floor((s % 3600) / 60)).padStart(2, "0");
      return `${h}:${m}:${String(s % 60).padStart(2, "0")}`;
    }, settings.adaptedHyrox);
    await expect(banner).toContainText(adaptedClock);
    await expect(banner).toContainText("au lieu de 1:10:00");
    // Le bandeau de faisabilité annonce la cible adaptée.
    await expect(
      page.locator("#hybrid-program-results .goal-feasibility"),
    ).toContainText(`Le programme Hybride adapté vise ${adaptedClock}.`);
    await expect(
      banner.getByRole("button", { name: "Revenir à mes temps cibles" }),
    ).toBeFocused();

    // Semaine 1 inchangée, dernière semaine de charge moins rapide.
    expect(await morningPaceOf(page, 0, 0)).toBe(week1Before);
    expect(await morningPaceOf(page, LAST_LOAD, 0)).toBeGreaterThan(
      lastLoadBefore,
    );
    // Plus d'avertissement « très ambitieux » : le plan vise la projection.
    await expect(
      page.locator("#hybrid-program-results .ambition-warning"),
    ).toHaveCount(0);
    // L'objectif du Dashboard n'a pas changé.
    expect(await goalsOf(page)).toBe(goalsBefore);

    // Le choix survit au rechargement.
    await page.reload();
    await expect(
      page.getByRole("region", { name: /Programme adapté le/ }),
    ).toBeVisible();
    expect(await morningPaceOf(page, LAST_LOAD, 0)).toBeGreaterThan(
      lastLoadBefore,
    );
  });

  test("revenir aux cibles", async ({ page }) => {
    await start(page);
    await seedRuns(page);
    const lastLoadBefore = await morningPaceOf(page, LAST_LOAD, 0);
    await boxOf(page)
      .getByRole("button", { name: "Adapter le programme" })
      .click();
    const banner = page.getByRole("region", { name: /Programme adapté le/ });
    await banner
      .getByRole("button", { name: "Revenir à mes temps cibles" })
      .click();
    await expect(banner).toHaveCount(0);
    expect((await settingsOf(page)).mode).toBe("cible");
    // Allures de nouveau calées sur 38:00.
    expect(await morningPaceOf(page, LAST_LOAD, 0)).toBe(lastLoadBefore);
    await expect(
      page.locator("#hybrid-program-results .ambition-warning"),
    ).toBeVisible();
    // Retour choisi : l'encadré ne revient pas aussitôt.
    await expect(boxOf(page)).toHaveCount(0);
  });

  test("garder : l'encadré ne revient qu'après 2 nouvelles séances", async ({
    page,
  }) => {
    await start(page);
    await seedRuns(page);
    await boxOf(page)
      .getByRole("button", { name: "Garder mes temps cibles" })
      .click();
    await expect(boxOf(page)).toHaveCount(0);
    const settings = await settingsOf(page);
    expect(settings.keptAt).toBe(3);
    expect(settings.mode ?? "cible").toBe("cible");
    await expect(page.locator("[data-hybrid-status]")).toContainText(
      "temps cibles",
    );

    await seedRuns(page, { from: 3, count: 1 });
    await expect(page.locator("#hybrid-program-results")).toBeVisible();
    await expect(boxOf(page)).toHaveCount(0);
    await seedRuns(page, { from: 4, count: 1 });
    await expect(boxOf(page)).toBeVisible();
  });

  test("pop-up ouverte au chargement : l'encadré est annoncé à sa fermeture", async ({
    page,
  }) => {
    await start(page);
    await seedRuns(page);
    await expect(boxOf(page)).toBeVisible();
    await page.evaluate(() => sessionStorage.clear());
    await page.reload();
    const dialog = page.getByRole("dialog", {
      name: "Objectif très ambitieux",
    });
    await expect(dialog).toBeVisible();
    const status = page.locator("[data-hybrid-status]");
    await expect(status).toContainText("Programme chargé");
    await expect(status).not.toContainText("Ça devient trop dur");
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(status).toContainText("Ça devient trop dur");
  });

  test("garder : footing facile et mobilité ne rouvrent pas l'encadré", async ({
    page,
  }) => {
    await keepTargets(page);
    await seedRuns(page, { from: 3, count: 1, item: EASY_RUN });
    await seedRuns(page, { from: 4, count: 1, item: MOBILITY });
    await expect(
      page.locator("#hybrid-program-results .session-tracker.is-logged"),
    ).toHaveCount(5);
    await expect(boxOf(page)).toHaveCount(0);
  });

  test("garder : 2 séances réussies ne rouvrent pas l'encadré", async ({
    page,
  }) => {
    await keepTargets(page);
    await seedRuns(page, { from: 3, count: 2, speed: 12 });
    await expect(
      page.locator("#hybrid-program-results .session-tracker.is-logged"),
    ).toHaveCount(5);
    await expect(boxOf(page)).toHaveCount(0);
  });

  test("garder : 2 nouvelles séances ratées rouvrent l'encadré", async ({
    page,
  }) => {
    await keepTargets(page);
    await seedRuns(page, { from: 3, count: 2 });
    await expect(boxOf(page)).toBeVisible();
  });

  test("adapter : les semaines passées ne changent pas", async ({ page }) => {
    await start(page);
    // Plan commencé il y a 3 semaines : la semaine en cours est la 4e.
    const past = inDays(-21);
    await page.evaluate(
      ({ past, logKey }) => {
        const goals = JSON.parse(localStorage.getItem("luxa-fit-goals-v1"));
        goals.hybrid.start = past;
        localStorage.setItem("luxa-fit-goals-v1", JSON.stringify(goals));
        const log = JSON.parse(localStorage.getItem(logKey));
        log.starts.hybrid = past;
        log.programs.hybrid.since = past;
        localStorage.setItem(logKey, JSON.stringify(log));
        // Pop-up déjà vue pour ce plan (son identifiant change avec le départ).
        const plan = `${past}_${goals.hybrid.date}`;
        sessionStorage.setItem(`luxa-hybride-warning-${plan}`, "1");
      },
      { past, logKey: LOG_KEY },
    );
    await page.reload();
    await seedRuns(page, { week: 2 });
    const box = boxOf(page);
    await expect(box).toBeVisible();
    await expect(box).toContainText("à partir de la semaine 4");
    // Semaines 1 à 3 : allures, charges et temps visés, au caractère près.
    const cards = page.locator("#hybrid-program-results .sbd-week-card");
    await expect(cards).toHaveCount(14);
    const weekTexts = () => cards.allTextContents();
    const before = await weekTexts();
    const vmaBefore = await morningPaceOf(page, 2, 0);
    await box.getByRole("button", { name: "Adapter le programme" }).click();
    await expect(
      page.getByRole("region", { name: /Programme adapté le/ }),
    ).toBeVisible();
    expect((await settingsOf(page)).adaptedFrom).toBe(3);
    const after = await weekTexts();
    expect(after.slice(0, 3)).toEqual(before.slice(0, 3));
    expect(await morningPaceOf(page, 2, 0)).toBe(vmaBefore);
    // Contrôle : la suite du plan, elle, a bien changé.
    expect(after.slice(4)).not.toEqual(before.slice(4));
  });

  test("pas d'écart : 3 séances réussies, pas d'encadré", async ({ page }) => {
    await start(page);
    await seedRuns(page, { speed: 12 });
    await expect(
      page.locator("#hybrid-program-results .session-tracker.is-logged"),
    ).toHaveCount(3);
    await expect(boxOf(page)).toHaveCount(0);
  });
});
