import {
  test,
  expect,
  seedStorage,
  inDays,
  SAMPLE_PROFILE,
} from "./fixtures.js";

// Explication d'un exercice (js/exercise-demos.js), ouverte depuis la séance.
test.use({ supabaseMode: "member" });

const PROGRAMS = {
  hyrox: { page: "hyrox.html", settings: { target: "chad" } },
  hybrid: {
    page: "hyrox.html?formule=2",
    settings: { rank: "chad", rhythm: "performance", sessions: 6 },
    // Toutes les séances, avec les tendons, la mobilité et les tours sous fatigue.
    config: {
      engine: "hybrid-3",
      contentFrom: inDays(0),
      tendonsFrom: inDays(0),
      mixFrom: inDays(0),
    },
  },
  sbd: { page: "force.html", settings: { level: "expert" } },
  physique: { page: "physique.html", settings: { duration: 60, days: 4 } },
};

async function openProgram(page, program) {
  const since = inDays(0);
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
      hybrid: {
        hyroxTime: 4400,
        distance: 10,
        runTime: 2760,
        start: since,
        date: inDays(70),
      },
    },
    "luxa-fit-training-log-v1": {
      format: 3,
      sessions: [],
      starts: { [program]: since },
      programs: {
        [program]: {
          since,
          settings: PROGRAMS[program].settings,
          ...(PROGRAMS[program].config && { config: PROGRAMS[program].config }),
        },
      },
    },
  });
  await page.goto(`/${PROGRAMS[program].page}`);
  await expect(page.locator(".sbd-week-card").first()).toBeAttached();
}

// Noms des fiches proposées dans tout le programme affiché.
const offered = (page) =>
  page
    .locator(".sbd-week-card .exercise-demo-open")
    .evaluateAll((nodes) => [
      ...new Set(
        nodes.map((node) =>
          node.getAttribute("aria-label").replace("Voir la vidéo : ", ""),
        ),
      ),
    ]);

const openSquat = (page) =>
  page
    .getByRole("button", { name: "Voir la vidéo : Squat" })
    .locator("visible=true")
    .first()
    .click();

const LIFTS = ["Squat", "Développé couché", "Soulevé de terre"];
const STATIONS = [
  "SkiErg",
  "Sled Push",
  "Sled Pull",
  "Burpee Broad Jump",
  "Rameur",
  "Farmers Carry",
  "Sandbag Lunges",
  "Wall Balls",
];

test("HYROX : les 8 stations et les 3 mouvements ont leur fiche", async ({
  page,
}) => {
  await openProgram(page, "hyrox");
  expect(await offered(page)).toEqual(
    expect.arrayContaining([...LIFTS, ...STATIONS]),
  );
});

test("Force : une fiche pour les 3 mouvements, aucune pour le renforcement", async ({
  page,
}) => {
  await openProgram(page, "sbd");
  expect((await offered(page)).sort()).toEqual([...LIFTS].sort());
  await expect(
    page.locator(".sbd-accessory-row .exercise-demo-open"),
  ).toHaveCount(0);
});

test("Musculation : le squat barre a sa fiche", async ({ page }) => {
  await openProgram(page, "physique");
  expect(await offered(page)).toContain("Squat");
});

// Demande du propriétaire (24 décembre 2026) : le bouton est à droite du repos.
for (const [program, rest] of [
  ["hyrox", "Récupération"],
  ["hybrid", "Récupération"],
  ["sbd", "Repos"],
  ["physique", "Repos"],
])
  test(`${program} : le bouton est dans la colonne à droite de « ${rest} »`, async ({
    page,
  }) => {
    await openProgram(page, program);
    const tables = await page
      .locator(".sbd-week-card table:has(.exercise-demo-open)")
      .evaluateAll((nodes) =>
        nodes.map((table) => {
          const headings = [...table.tHead.rows[0].cells].map(
            (cell) => cell.textContent,
          );
          return {
            before: headings[headings.indexOf("Vidéo") - 1],
            aligned: [...table.tBodies[0].rows].every(
              (row) => row.cells.length === headings.length,
            ),
            columns: [...table.querySelectorAll(".exercise-demo-open")].map(
              (open) => headings[open.closest("td").cellIndex],
            ),
          };
        }),
      );
    expect(tables.length).toBeGreaterThan(0);
    for (const table of tables) {
      expect(table.before).toBe(rest);
      expect(table.aligned).toBe(true);
      expect(new Set(table.columns)).toEqual(new Set(["Vidéo"]));
    }
  });

// Demande du propriétaire (24 décembre 2026) : une vidéo pour tous les
// exercices des séances HYROX, sauf la course.
const RUNNING =
  /^(Footing|Sortie longue|Fractions|Intervalles|Répétitions|Efforts de 4 min|Tours|Simulation|Transitions|Course)/;
for (const program of ["hyrox", "hybrid"])
  test(`${program} : seule la course n'a pas de vidéo`, async ({ page }) => {
    await openProgram(page, program);
    const names = await page
      .locator(".sbd-week-card tbody tr:not(:has(.exercise-demo-open))")
      .evaluateAll((rows) => [
        ...new Set(rows.map((row) => row.cells[0].firstChild.textContent)),
      ]);
    expect(names.length).toBeGreaterThan(0);
    expect(names.filter((name) => !RUNNING.test(name))).toEqual([]);
  });

test("un remplacement a la fiche de son propre mouvement", async ({ page }) => {
  await openProgram(page, "sbd");
  const label = (name) =>
    page.evaluate(
      (value) =>
        window.LuxaExerciseDemos.button({
          key: "squat-variante",
          name: value,
        })?.getAttribute("aria-label") ?? null,
      name,
    );
  expect(await label("Goblet squat")).toBe("Voir la vidéo : Goblet squat");
  expect(await label("Squat inconnu")).toBeNull();
});

test("la fenêtre s'ouvre depuis le tableau, au clavier, et rend le focus", async ({
  page,
}) => {
  await openProgram(page, "sbd");
  const open = page
    .locator(".sbd-week-card:not([hidden]) .custom-session")
    .first()
    .getByRole("button", { name: /^Voir la vidéo/ })
    .first();
  await open.focus();
  await page.keyboard.press("Enter");
  const dialog = page.locator(".exercise-demo");
  await expect(dialog).toBeVisible();
  for (const name of ["Le bon geste", "L'erreur fréquente", "Le conseil"])
    await expect(dialog.getByRole("heading", { name })).toBeVisible();
  expect(
    await dialog.evaluate((node) => node.scrollWidth <= node.clientWidth),
  ).toBe(true);
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(open).toBeFocused();
});

test("mode séance : la fiche s'ouvre par-dessus sans quitter la séance", async ({
  page,
}) => {
  await openProgram(page, "sbd");
  await page
    .getByRole("button", { name: "Lancer ma séance" })
    .locator("visible=true")
    .first()
    .click();
  const mode = page.locator(".session-mode");
  await mode.getByRole("button", { name: /^Voir la vidéo/ }).click();
  await page
    .locator(".exercise-demo")
    .getByRole("button", { name: "Fermer" })
    .click();
  await expect(page.locator(".exercise-demo")).toHaveCount(0);
  await expect(mode).toBeVisible();
  await expect(mode).toContainText("Exercice 1 sur");
});

// La vidéo est lue depuis la mémoire : Safari n'accepte pas une adresse que
// Cloudflare ne sait pas envoyer par morceaux.
test("la vidéo du squat est chargée puis lue en boucle, sans son", async ({
  page,
}) => {
  await openProgram(page, "sbd");
  await openSquat(page);
  const video = page.locator(".exercise-demo video");
  await expect(video).toBeVisible();
  await expect(video).toHaveAttribute("src", /^blob:/);
  await expect(video).toHaveJSProperty("muted", true);
  await expect(video).toHaveJSProperty("loop", true);
  await expect(video).toHaveJSProperty("playsInline", true);
});

test("animations réduites : la vidéo attend que le membre la lance", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openProgram(page, "sbd");
  await openSquat(page);
  const video = page.locator(".exercise-demo video");
  await expect(video).toHaveAttribute("src", /^blob:/);
  await expect(video).toHaveJSProperty("paused", true);
});

test("vidéo introuvable : le texte reste seul", async ({ page }) => {
  await page.addInitScript(() => {
    const { fetch } = window;
    window.fetch = (address, ...rest) =>
      String(address).startsWith("assets/videos/")
        ? Promise.reject(new TypeError("hors ligne"))
        : fetch(address, ...rest);
  });
  await openProgram(page, "sbd");
  await openSquat(page);
  const dialog = page.locator(".exercise-demo");
  await expect(dialog.locator("video")).toHaveCount(0);
  await expect(
    dialog.getByRole("heading", { name: "Le bon geste" }),
  ).toBeVisible();
});

test("sans vidéo, le bouton annonce « Comment faire »", async ({ page }) => {
  await page.route("**/js/exercise-demos.js", async (route) => {
    const response = await route.fetch();
    const body = (await response.text()).replace(
      '"assets/videos/squat.mp4"',
      "null",
    );
    await route.fulfill({ response, body });
  });
  await openProgram(page, "sbd");
  await page
    .getByRole("button", { name: "Comment faire : Squat" })
    .locator("visible=true")
    .first()
    .click();
  await expect(page.locator(".exercise-demo")).toBeVisible();
  await expect(page.locator(".exercise-demo video")).toHaveCount(0);
});
