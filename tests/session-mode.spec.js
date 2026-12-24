import {
  test,
  expect,
  seedStorage,
  inDays,
  validateHybrid,
  SAMPLE_PROFILE,
} from "./fixtures.js";

// Charges du programme Physique et mode séance (plein écran, un exercice à la
// fois, repos, séries cochées en direct).
test.use({ supabaseMode: "member" });

const LOG = "luxa-fit-training-log-v1";
const readStorage = (page, key) =>
  page.evaluate((name) => JSON.parse(localStorage.getItem(name)), key);
const PERFORMANCE = {
  bench: 100,
  squat: 140,
  deadlift: 170,
  fiveKm: "22:30",
  tenKm: "47:00",
  hyrox: "1:15:00",
};
const PROGRAMS = {
  physique: { page: "physique.html", settings: { duration: 60, days: 4 } },
  sbd: { page: "force.html", settings: { level: "expert" } },
  running: { page: "course.html", settings: {} },
  hyrox: { page: "hyrox.html", settings: { target: "chad" } },
};

async function openProgram(page, program, profile = {}) {
  const since = inDays(0);
  await seedStorage(page, {
    "luxa-fit-profile-v1": { ...SAMPLE_PROFILE, ...profile },
    "luxa-fit-performance-v1": PERFORMANCE,
    ...(program === "running"
      ? {
          "luxa-fit-goals-v1": {
            running: {
              distance: 10,
              time: 2700,
              weeklyKm: 30,
              longestKm: 10,
              frequency: 3,
              start: since,
              date: inDays(84),
            },
          },
        }
      : {}),
    [LOG]: {
      sessions: [],
      starts: { [program]: since },
      programs: { [program]: { since, settings: PROGRAMS[program].settings } },
    },
  });
  await page.goto(`/${PROGRAMS[program].page}`);
  await expect(page.locator(".sbd-week-card").first()).toBeAttached();
}

const firstSession = (page) =>
  page.locator(".sbd-week-card:not([hidden]) .custom-session").first();

// Premier exercice suivi de la première séance affichée.
const firstRow = (page) => firstSession(page).locator("tbody tr").first();

// Enregistre le premier exercice, séance après séance, dans la semaine 1.
async function recordFirst(page, entries) {
  const key = await page.evaluate((list) => {
    const Log = window.LuxaTrainingLog;
    const { plan } = Log.activeProgram("physique").agenda;
    const name = document.querySelector(
      ".sbd-week-card:not([hidden]) .custom-session tbody td",
    ).firstChild.textContent;
    const { id } = window.LuxaExercises.LIBRARY.find(
      (exercise) => exercise.name === name,
    );
    list.forEach(({ done, reps, load, feel, pain }, index) =>
      Log.record({
        program: "physique",
        plan,
        week: 5,
        day: index,
        title: "Séance test",
        feel,
        pain,
        items: [
          {
            key: id,
            label: `${name} · 3 × 10`,
            kind: "strength",
            done,
            target: { sets: 3, reps: 30 },
            actual: { ...(done ? {} : { reps }), load },
          },
        ],
      }),
    );
    return id;
  }, entries);
  return key;
}

test.describe("Charges dans Physique", () => {
  test("la charge se note même quand l'objectif est atteint", async ({
    page,
  }) => {
    await openProgram(page, "physique");
    const session = firstSession(page);
    await session.getByText("Valider ma séance").click();
    await session.getByRole("button", { name: "Tout est réussi" }).click();
    const item = session.locator(".session-tracker-item").first();
    await expect(
      item.getByLabel("Répétitions réussies par série"),
    ).toBeHidden();
    await item.getByLabel("Charge utilisée").fill("42.5");
    await session
      .getByRole("button", { name: "Enregistrer la séance" })
      .click();

    // La séance faite ne change pas : la charge est rappelée la semaine suivante.
    await expect(firstRow(page)).not.toContainText("42,5 kg");
    const next = page
      .locator(".sbd-week-card")
      .nth(1)
      .locator(".custom-session")
      .first()
      .locator("tbody tr")
      .first();
    await expect(next).toContainText("Dernière charge : 42,5 kg.");
    await expect(next).toContainText("à 42,5 kg");
    const log = await readStorage(page, LOG);
    expect(log.sessions[0].items[0]).toMatchObject({
      done: true,
      actual: { load: 42.5 },
    });
  });

  test("une charge impossible est refusée", async ({ page }) => {
    await openProgram(page, "physique");
    const session = firstSession(page);
    await session.getByText("Valider ma séance").click();
    await session.getByRole("button", { name: "Tout est réussi" }).click();
    await session.getByLabel("Charge utilisée").first().fill("-5");
    await session
      .getByRole("button", { name: "Enregistrer la séance" })
      .click();
    await expect(session.getByRole("status")).toContainText(
      "la charge doit être comprise entre 0,5 et 1000 kg",
    );
    expect((await readStorage(page, LOG)).sessions).toHaveLength(0);
  });

  const CASES = [
    {
      name: "haut de fourchette réussi : la charge monte",
      entries: [{ done: true, load: 40 }],
      note: "passe à 42,5 kg",
    },
    {
      name: "séance dure : même charge",
      entries: [{ done: true, load: 40, feel: "dur" }],
      dose: "à 40 kg",
      note: "garde la même charge",
    },
    {
      name: "douleur : même charge",
      entries: [{ done: true, load: 40, pain: true }],
      dose: "à 40 kg",
      note: "Douleur signalée",
    },
    {
      name: "manqué une fois : même charge",
      entries: [{ done: false, reps: 6, load: 40 }],
      dose: "à 40 kg",
      note: "6 reps sur 30 à 40 kg",
    },
    {
      name: "manqué deux fois : la charge baisse de 7,5 %",
      entries: [
        { done: false, reps: 6, load: 40 },
        { done: false, reps: 5, load: 40 },
      ],
      dose: "à 37 kg",
      note: "charge baissée à 37 kg",
    },
  ];
  for (const { name, entries, note, dose } of CASES) {
    test(name, async ({ page }) => {
      await openProgram(page, "physique");
      await recordFirst(page, entries);
      await expect(firstRow(page)).toContainText(note);
      if (dose) await expect(firstRow(page)).toContainText(dose);
    });
  }

  test("à la maison, aucune charge n'est demandée", async ({ page }) => {
    await openProgram(page, "physique", { equipment: "maison" });
    const session = firstSession(page);
    await session.getByText("Valider ma séance").click();
    await expect(
      session.getByRole("button", { name: "Enregistrer la séance" }),
    ).toBeVisible();
    await expect(
      session.getByLabel("Charge utilisée").filter({ visible: true }),
    ).toHaveCount(0);
  });

  test("Progression trace la charge utilisée", async ({ page }) => {
    await openProgram(page, "physique");
    const key = await recordFirst(page, [{ done: true, load: 40 }]);
    await page.evaluate(
      ([storageKey, exercise]) => {
        const log = JSON.parse(localStorage.getItem(storageKey));
        const [session] = log.sessions;
        const older = structuredClone(session);
        older.day = 3;
        older.id = `${session.id}-ancien`;
        older.date = new Date(Date.now() - 7 * 864e5).toISOString();
        older.items[0].key = exercise;
        older.items[0].actual.load = 35;
        log.sessions.push(older);
        localStorage.setItem(storageKey, JSON.stringify(log));
      },
      [LOG, key],
    );
    await page.goto("/historique.html");
    await expect(
      page.locator("figure", { hasText: "charge utilisée" }).first(),
    ).toContainText("40 kg · +5 kg");
  });
});

// Demande du propriétaire (2026-12-22) : savoir quand se reposer, et combien de
// temps avant de changer d'exercice, sans ouvrir le mode séance.
for (const [program, rest] of [
  ["physique", /entre les séries.*puis .+ avant l'exercice suivant/],
  ["sbd", /^3 min.*entre les séries.*puis 3 min avant l'exercice suivant/],
  ["hyrox", /^2 à 3 min.*entre les séries.*puis 2 à 3 min avant l'exercice/],
]) {
  test(`${program} : le tableau explique les séries et les repos`, async ({
    page,
  }) => {
    await openProgram(page, program);
    const session = firstSession(page);
    await expect(session.locator(".rest-guide-intro")).toHaveText(
      /^« (\d+) × .+ » : fais 1 série de .+, repose-toi, puis recommence jusqu'à \1 séries\. Après la dernière série/,
    );
    const label = program === "hyrox" ? "Récupération" : "Repos";
    const cells = session.locator(`td[data-label="${label}"]`);
    await expect(cells.first()).toHaveText(rest);
    // Rien ne suit le dernier exercice.
    await expect(cells.last()).not.toContainText("exercice suivant");
  });
}

test("SBD : la barre montre les disques de la charge", async ({ page }) => {
  await openProgram(page, "sbd");
  const table = firstSession(page).locator("tbody");
  await expect(table.locator(".performance-barbell").first()).toBeVisible();
  await firstSession(page)
    .getByRole("button", { name: "Lancer ma séance" })
    .click();
  const dialog = page.getByRole("dialog");
  // Les disques suivent la charge saisie : quatre de chaque côté, puis aucun.
  await dialog.getByLabel("Charge utilisée").fill("142.5");
  await expect(dialog).toContainText(
    "Barre de 20 kg, puis 25 + 25 + 10 + 1,25 kg de chaque côté",
  );
  await expect(dialog.locator(".performance-plate")).toHaveCount(8);
  await dialog.getByLabel("Charge utilisée").fill("20");
  await expect(dialog).toContainText("Barre de 20 kg, sans disque");
  // Une charge impossible à monter exactement n'annonce pas de disques.
  await dialog.getByLabel("Charge utilisée").fill("101");
  await expect(dialog).not.toContainText("Barre de 20 kg");
});

test("Course : l'allure visée est sur un cadran", async ({ page }) => {
  await openProgram(page, "running");
  await expect(
    firstSession(page).locator("tbody .performance-dial-text strong"),
  ).toHaveAttribute("data-text", /^\d:\d\d$/);
});

test("HYROX : chaque station montre le badge du membre", async ({ page }) => {
  await openProgram(page, "hyrox");
  await expect(
    page.getByRole("img", { name: "Badge à débloquer" }).first(),
  ).toBeAttached();
});

test.describe("Mode séance", () => {
  const launch = (page) =>
    firstSession(page).getByRole("button", { name: "Lancer ma séance" });
  const dialogOf = (page) => page.getByRole("dialog");
  const validateSets = async (dialog) => {
    for (const set of await dialog
      .getByRole("button", { name: /^Valider : / })
      .all())
      await set.click();
  };

  test("Physique : séries, charge, repos, puis validation", async ({
    page,
  }) => {
    await openProgram(page, "physique");
    await launch(page).click();
    const dialog = dialogOf(page);
    await expect(dialog).toContainText(/Exercice 1 sur \d/);

    // Première série validée : le repos démarre, puis on le passe.
    await dialog.getByLabel("Charge utilisée").fill("40");
    const sets = dialog.getByRole("button", { name: /^Valider : / });
    await sets.first().click();
    await expect(sets.first()).toHaveAttribute("aria-pressed", "true");
    await expect(dialog.getByRole("timer")).toBeVisible();
    await dialog.getByRole("button", { name: "Passer" }).click();
    await expect(dialog.getByRole("timer")).toBeHidden();

    // Le reste de la séance : tout réussi sauf le deuxième exercice, passé.
    const total = Number(
      /sur (\d+)/.exec(await dialog.textContent())?.[1] ?? 0,
    );
    expect(total).toBeGreaterThan(2);
    for (let index = 0; index < total; index += 1) {
      if (index === 0) {
        const others = await sets.all();
        for (const set of others.slice(1)) await set.click();
      } else if (index !== 1) await validateSets(dialog);
      await dialog
        .getByRole("button", { name: /Exercice suivant|Terminer la séance/ })
        .click();
    }

    const answers = dialog.getByRole("radiogroup");
    await expect(
      answers.nth(0).getByRole("radio", { name: "Objectif atteint" }),
    ).toBeChecked();
    await expect(
      answers.nth(1).getByRole("radio", { name: "Non fait" }),
    ).toBeChecked();
    await dialog.getByRole("radio", { name: /^6 sur 10/ }).check();
    await dialog.getByRole("button", { name: "Enregistrer la séance" }).click();

    await expect(dialog).toHaveCount(0);
    await expect(
      firstSession(page).locator(".session-tracker-state"),
    ).toContainText(`${total - 1}/${total} objectifs atteints`);
    await expect(launch(page)).toHaveCount(0);
    const { sessions } = await readStorage(page, LOG);
    expect(sessions[0].rpe).toBe(6);
    expect(sessions[0].items[0]).toMatchObject({
      done: true,
      actual: { load: 40 },
    });
    // Exercice passé : ni répétitions ni charge, donc aucune baisse ensuite.
    expect(sessions[0].items[1].done).toBe(false);
    expect(sessions[0].items[1].actual.reps ?? null).toBeNull();
    expect(
      await page.evaluate(() => sessionStorage.getItem("luxa-session-draft")),
    ).toBeNull();
  });

  test("Force : des répétitions manquées donnent « Pas atteint »", async ({
    page,
  }) => {
    await openProgram(page, "sbd");
    await launch(page).click();
    const dialog = dialogOf(page);
    await expect(dialog).toContainText("Échauffement 8 à 10 min");
    await dialog
      .getByRole("button", { name: "Série 1 : une répétition de moins" })
      .click();
    await validateSets(dialog);
    const next = dialog.getByRole("button", {
      name: /Exercice suivant|Terminer la séance/,
    });
    while (await next.count()) {
      await next.click();
    }
    const item = dialog.locator(".session-tracker-item").first();
    await expect(
      item.getByRole("radio", { name: "Pas atteint" }),
    ).toBeChecked();
    await expect(item.getByLabel("Répétitions réussies par série")).toHaveValue(
      /^\d+$/,
    );
    await expect(item.getByLabel("Charge utilisée")).toHaveValue(/^\d/);
    await dialog.getByRole("button", { name: "Enregistrer la séance" }).click();
    await expect(dialog).toHaveCount(0);
    expect((await readStorage(page, LOG)).sessions).toHaveLength(1);
  });

  test("quitter ou recharger garde la séance en cours", async ({ page }) => {
    await openProgram(page, "physique");
    await launch(page).click();
    const dialog = dialogOf(page);
    await dialog.getByLabel("Charge utilisée").fill("32.5");
    await dialog
      .getByRole("button", { name: "Valider : série 1", exact: true })
      .click();
    await dialog.getByRole("button", { name: "Quitter" }).click();
    await expect(dialog).toHaveCount(0);

    await page.reload();
    await firstSession(page)
      .getByRole("button", { name: "Reprendre ma séance" })
      .click();
    await expect(dialog.getByLabel("Charge utilisée")).toHaveValue("32.5");
    await expect(
      dialog.getByRole("button", { name: "Valider : série 1", exact: true }),
    ).toHaveAttribute("aria-pressed", "true");
    await expect(dialog.getByRole("timer")).toBeVisible();

    // Déconnexion : la séance en cours disparaît de l'appareil.
    await page.evaluate(() =>
      window.dispatchEvent(new StorageEvent("storage", { key: null })),
    );
    await expect(dialog).toHaveCount(0);
    expect(
      await page.evaluate(() => sessionStorage.getItem("luxa-session-draft")),
    ).toBeNull();
  });

  test("le repos se prolonge et annonce sa fin", async ({ page }) => {
    await openProgram(page, "sbd");
    await page.clock.install();
    await launch(page).click();
    const dialog = dialogOf(page);
    await dialog
      .getByRole("button", { name: "Valider : série 1", exact: true })
      .click();
    await expect(dialog.getByRole("timer")).toHaveText(/^(3:00|2:5\d)$/);
    await dialog.getByRole("button", { name: "+15 s" }).click();
    await expect(dialog.getByRole("timer")).toHaveText(/^3:(15|1\d|0\d)$/);
    await page.clock.fastForward(200_000);
    await expect(dialog.getByRole("timer")).toBeHidden();
    await expect(
      dialog.getByText("Repos terminé : série suivante."),
    ).toBeAttached();
  });

  test("le repos dit ce qui suit : série, puis exercice suivant", async ({
    page,
  }) => {
    await openProgram(page, "sbd");
    const names = await firstSession(page)
      .locator("tbody td:first-child")
      .evaluateAll((cells) => cells.map((cell) => cell.firstChild.textContent));
    await launch(page).click();
    const dialog = dialogOf(page);
    const checks = dialog.getByRole("button", { name: /^Valider : série/ });
    const count = await checks.count();
    await checks.first().click();
    await expect(
      dialog.getByText("Repos avant : série suivante"),
    ).toBeVisible();
    for (let index = 1; index < count; index += 1)
      await checks.nth(index).click();
    await expect(
      dialog.getByText(`Repos avant : ${names[1]}`, { exact: true }),
    ).toBeVisible();
  });

  test("HYROX propose aussi le mode séance", async ({ page }) => {
    await openProgram(page, "hyrox");
    await expect(
      page
        .locator(".sbd-week-card:not([hidden])")
        .getByRole("button", { name: "Lancer ma séance", includeHidden: true })
        .first(),
    ).toBeAttached();
  });

  test("Hybride : les stations décrivent le tour au lieu de compter à part", async ({
    page,
  }) => {
    await seedStorage(page, {
      "luxa-fit-profile-v1": SAMPLE_PROFILE,
      "luxa-fit-performance-v1": PERFORMANCE,
    });
    await page.goto("/hyrox.html?formule=2");
    await validateHybrid(page, { rank: "chad" });
    // Séance qui contient des tours : 1 km, puis cinq exercices.
    const slot = page
      .locator(".sbd-week-card:not([hidden]) section")
      .filter({ hasText: "Tours sous fatigue" })
      .last();
    await slot.locator(".session-tracker-launch").evaluate((b) => b.click());
    const dialog = dialogOf(page);
    const title = dialog.getByRole("heading", { name: "Tours sous fatigue" });
    for (let index = 0; index < 8 && !(await title.count()); index += 1)
      await dialog.getByRole("button", { name: "Exercice suivant" }).click();
    await expect(title).toBeVisible();
    await expect(
      dialog.getByRole("button", { name: "Valider : tour 1", exact: true }),
    ).toBeVisible();
    await expect(dialog.getByRole("listitem")).toContainText([
      "Burpees",
      "Sandbag Lunges",
      "Sled Push",
      "Farmers Carry",
      "Wall Balls",
    ]);
  });

  test("Course : une sortie se valide sans mode séance", async ({ page }) => {
    await openProgram(page, "running");
    await expect(
      firstSession(page).getByText("Valider ma séance"),
    ).toBeVisible();
    await expect(
      page.getByRole("button", {
        name: "Lancer ma séance",
        includeHidden: true,
      }),
    ).toHaveCount(0);
  });

  test.describe("Mise en page du mode séance", () => {
    test.use({ realFonts: true });
    test("tient sur l'écran, sans débordement", async ({ page }) => {
      await openProgram(page, "physique");
      await launch(page).click();
      const dialog = dialogOf(page);
      await dialog
        .getByRole("button", { name: "Valider : série 1", exact: true })
        .click();
      const sizes = await dialog.evaluate((node) => ({
        width: node.scrollWidth - node.clientWidth,
        height: node.scrollHeight - node.clientHeight,
        body:
          node.querySelector(".session-mode-body").scrollWidth -
          node.querySelector(".session-mode-body").clientWidth,
      }));
      expect(sizes).toEqual({ width: 0, height: 0, body: 0 });
    });
  });
});
