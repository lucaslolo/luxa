import {
  test,
  expect,
  seedStorage,
  inDays,
  SAMPLE_PROFILE,
} from "./fixtures.js";

// « Mes badges » (js/rank-badges.js) : rangs obtenus et date tirée du registre
// des records, jamais inventée. Profil de 75 kg : Bronze 37,5 / 57,5 / 75 kg,
// Argent 57,5 / 75 / 95 kg, Or 75 / 102,5 / 120 kg.
const LOG_KEY = "luxa-fit-training-log-v1";
const ARGENT = { bench: 60, squat: 80, deadlift: 100 };

let count = 0;
/** Record du registre, noté le jour même sauf indication contraire. */
const record = (key, value, previous, on, noted = on) => ({
  id: `${key}|${(count += 1)}`,
  key,
  value,
  previous,
  on,
  at: new Date(
    `${noted}T12:00:${String(count % 60).padStart(2, "0")}`,
  ).toISOString(),
  source: "saisie",
});
const day = (iso) =>
  new Date(`${iso}T12:00:00`).toLocaleDateString("fr-FR", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });

async function open(page, performance, records = []) {
  await seedStorage(page, {
    "luxa-fit-profile-v1": SAMPLE_PROFILE,
    "luxa-fit-performance-v1": performance,
    [LOG_KEY]: { format: 3, sessions: [], starts: {}, programs: {}, records },
  });
  await page.goto("/historique.html#badges");
}
const card = (page, system) => page.locator(`[data-badge-system="${system}"]`);
const locked = (page, system) =>
  card(page, system).locator("> .badge-list .is-locked");
const part = (page, name) =>
  page
    .locator(".badge-part")
    .filter({ has: page.getByText(name, { exact: true }) });
const badge = (page, system, name) =>
  card(page, system)
    .getByRole("listitem")
    .filter({ hasText: new RegExp(`^${name}`) });

test.describe("Progression : mes badges", () => {
  test.use({ supabaseMode: "member" });

  test("sans date connue, le badge s'affiche sans date inventée", async ({
    page,
  }) => {
    await open(page, ARGENT);
    await expect(card(page, "strength")).toContainText("2 sur 7");
    // De gauche à droite, du premier rang au plus haut.
    await expect(card(page, "strength").getByRole("listitem")).toHaveText([
      /Bronze\s*Date inconnue/,
      /Argent\s*Date inconnue/,
      /Or\s*À débloquer/,
      /Elite\s*À débloquer/,
      /Champion\s*À débloquer/,
      /Chad\s*À débloquer/,
      /Ultime\s*À débloquer/,
    ]);
    await expect(locked(page, "strength")).toHaveCount(5);
    await expect(card(page, "running")).toContainText("0 sur 7");
    await expect(card(page, "running")).toContainText("premier badge");
    await expect(locked(page, "running")).toHaveCount(7);
  });

  test("un rang est daté du jour où la dernière performance requise l'a atteint", async ({
    page,
  }) => {
    await open(page, { bench: 80, squat: 105, deadlift: 125 }, [
      record("bench", 80, 60, inDays(-30)),
      record("squat", 105, 80, inDays(-20)),
      record("deadlift", 125, 100, inDays(-10)),
    ]);
    await expect(badge(page, "strength", "Or")).toContainText(
      `Obtenu le ${day(inDays(-10))}`,
    );
    await expect(badge(page, "strength", "Argent")).toContainText(
      "Date inconnue",
    );
  });

  test("une première valeur laissée à la date du jour est « enregistrée », pas « obtenue »", async ({
    page,
  }) => {
    await open(page, { fiveKm: "25:30", hyrox: "1:30:00" }, [
      record("fiveKm", 1530, null, inDays(-5)),
      record("hyrox", 5400, null, inDays(-40), inDays(-5)),
    ]);
    await expect(badge(page, "running", "Or")).toContainText(
      `Enregistré le ${day(inDays(-5))}`,
    );
    await expect(badge(page, "hyrox", "Or")).toContainText(
      `Obtenu le ${day(inDays(-40))}`,
    );
  });

  test("une nouvelle distance au bon niveau ne change pas la date du rang", async ({
    page,
  }) => {
    await open(page, { fiveKm: "25:30", tenKm: "53:00" }, [
      record("fiveKm", 1530, 1700, inDays(-50)),
      record("tenKm", 3180, null, inDays(-5)),
    ]);
    await expect(badge(page, "running", "Or")).toContainText(
      `Obtenu le ${day(inDays(-50))}`,
    );
  });

  test("une faute de frappe corrigée ne laisse ni badge ni date", async ({
    page,
  }) => {
    await open(page, { bench: 80, squat: 105, deadlift: 125 }, [
      record("squat", 105, 80, inDays(-60)),
      record("deadlift", 125, 100, inDays(-60)),
      record("bench", 800, 60, inDays(-50)),
      record("bench", 65, 800, inDays(-49)),
      record("bench", 80, 65, inDays(-10)),
    ]);
    await expect(card(page, "strength")).toContainText("3 sur 7");
    await expect(badge(page, "strength", "Or")).toContainText(
      `Obtenu le ${day(inDays(-10))}`,
    );
  });

  test("un record antidaté remplace celui noté avant lui", async ({ page }) => {
    await open(page, { hyrox: "1:30:00" }, [
      record("hyrox", 6000, null, inDays(-10)),
      record("hyrox", 5400, 6000, inDays(-90), inDays(-5)),
    ]);
    await expect(badge(page, "hyrox", "Or")).toContainText(
      `Obtenu le ${day(inDays(-90))}`,
    );
  });

  test("antidaté avant le registre, avec une autre charge sans date : inconnue", async ({
    page,
  }) => {
    await open(page, { bench: 80, squat: 105, deadlift: 125 }, [
      record("squat", 105, 80, inDays(-300), inDays(-10)),
    ]);
    await expect(badge(page, "strength", "Or")).toContainText("Date inconnue");
  });

  test("un registre qui ne mène pas à la valeur actuelle ne date rien", async ({
    page,
  }) => {
    await open(page, { hyrox: "1:30:00" }, [
      record("hyrox", 6000, null, inDays(-10)),
    ]);
    await expect(badge(page, "hyrox", "Or")).toContainText("Date inconnue");
  });

  test("chaque badge, obtenu ou non, dit le temps, la charge ou la note qu'il demande", async ({
    page,
  }) => {
    // Homme de 75 kg.
    await open(page, { ...ARGENT, fiveKm: "24:00", hyrox: "1:30:00" });
    await expect(badge(page, "physique", "Or")).toContainText("Moyenne 4,5/10");
    await expect(badge(page, "strength", "Argent")).toHaveText(
      /Date inconnue\s*Squat 75\skg\s*Développé 57,5\skg\s*Soulevé 95\skg/,
    );
    await expect(badge(page, "running", "Or")).toHaveText(
      /Date inconnue\s*5 km 26:00\s*10 km 54:00\s*Semi 2:00:00\s*Marathon 4:08:00/,
    );
    await expect(badge(page, "hyrox", "Bronze")).toContainText(
      "Course terminée",
    );
    await expect(badge(page, "hyrox", "Or")).toHaveText(
      /Date inconnue\s*1:40:00/,
    );
    await expect(badge(page, "hyrox", "Ultime")).toHaveText(
      /À débloquer\s*57:00/,
    );
    // Sous-badges compris : sept badges pour chacun des 4 sports et 16 lignes.
    const goals = await page
      .locator(".badge-item")
      .evaluateAll((items) =>
        items.map((item) =>
          [...item.querySelectorAll(".badge-goal")].map(
            (goal) => goal.textContent,
          ),
        ),
      );
    expect(goals).toHaveLength(20 * 7);
    for (const lines of goals) {
      expect(lines.length).toBeGreaterThan(0);
      for (const line of lines)
        expect(line).toMatch(/\d:\d\d$|\d\skg$|^Moyenne [\d,]+\/10$|terminée$/);
    }
  });

  test("toucher un badge obtenu rejoue son animation, sans rien enregistrer", async ({
    page,
  }) => {
    await openStations(page, "solo");
    await page.evaluate(() =>
      window.luxaFitPerformance.saveRecord("fiveKm", 1440),
    );
    // Ce premier chrono fait lui-même passer un rang.
    await expect(page.getByRole("dialog")).toBeVisible();
    await page.keyboard.press("Escape");
    const stored = () =>
      page.evaluate(() =>
        [
          "luxa-fit-performance-v1",
          "luxa-fit-training-log-v1",
          "luxa-fit-hyrox-race-v1",
        ].map((key) => localStorage.getItem(key)),
      );
    const before = await stored();
    const five = part(page, "5 km");
    await five.locator("summary").click();
    // Trois rangs obtenus : trois boutons. Les autres badges restent inertes.
    await expect(five.getByRole("button")).toHaveCount(3);

    const or = five.getByRole("button", {
      name: "Or, 5 km : revoir l'animation",
    });
    await or.click();
    const show = page.getByRole("dialog", { name: "5 km : rang Or" });
    await expect(show).toContainText("Argent → Or");
    await page.keyboard.press("Escape");
    await expect(show).toHaveCount(0);

    // Au clavier aussi, et le focus revient sur le badge.
    await expect(or).toBeFocused();
    await five.getByRole("button", { name: /^Bronze/ }).focus();
    await page.keyboard.press("Enter");
    await expect(
      page.getByRole("dialog", { name: "5 km : rang Bronze" }),
    ).toContainText("Premier badge");
    await page.keyboard.press("Escape");

    // Une station montre ses propres images.
    const images = [];
    page.on("request", (request) => {
      if (/badge-.*\.webp/.test(request.url()))
        images.push(request.url().split("/").at(-1));
    });
    const row = part(page, "Rameur");
    await row.locator("summary").click();
    await row.getByRole("button", { name: /^Champion/ }).click();
    await expect(
      page.getByRole("dialog", { name: "Rameur : rang Champion" }),
    ).toBeVisible();
    expect(images.sort()).toEqual([
      "badge-station-row-champion.webp",
      "badge-station-row-elite.webp",
    ]);
    await page.keyboard.press("Escape");
    expect(await stored()).toEqual(before);
  });

  test("chaque mouvement, distance et station a ses images", async ({
    page,
  }) => {
    const parts = [
      ...["bench", "squat", "deadlift"].map((key) => `mouvement-${key}`),
      ...["fiveKm", "tenKm", "halfMarathon", "marathon"].map(
        (key) => `distance-${key}`,
      ),
      ...[...STATION_IDS, "runRoxzone"].map((key) => `station-${key}`),
    ];
    const ranks = "bronze argent or elite champion chad ultime".split(" ");
    for (const file of [...parts, "sbd", "course", "hyrox-coureur"])
      for (const rank of ranks)
        for (const url of [
          `/assets/badge-${file}-${rank}.webp`,
          ...(parts.includes(file) ? [`/assets/${file}-${rank}.webp`] : []),
        ])
          expect((await page.request.head(url)).status(), url).toBe(200);

    // Sans rang : le badge Bronze du mouvement, grisé.
    await open(page, { bench: 60 });
    await expect(
      part(page, "Squat").locator("summary .rank-logo.is-locked"),
    ).toBeVisible();
    await expect(
      part(page, "Squat").locator("summary .rank-logo-mark"),
    ).toHaveCSS("background-image", /mouvement-squat-bronze\.webp/);
    await expect(
      part(page, "10 km").locator("summary .rank-logo-mark"),
    ).toHaveCSS("background-image", /distance-tenKm-bronze\.webp/);
  });

  test("sous-badges : chaque mouvement et chaque distance se juge seul", async ({
    page,
  }) => {
    await open(
      page,
      { bench: 80, squat: 80, fiveKm: "15:00", tenKm: "53:00" },
      [
        record("bench", 80, 60, inDays(-30)),
        record("tenKm", 3180, null, inDays(-5)),
      ],
    );
    // Le sport reste au niveau de sa performance la plus faible.
    await expect(card(page, "strength")).toContainText("0 sur 7");
    await expect(card(page, "running")).toContainText("3 sur 7");
    await expect(page.locator(".badge-part-name")).toHaveText([
      "Squat",
      "Développé couché",
      "Soulevé de terre",
      "5 km",
      "10 km",
      "Semi-marathon",
      "Marathon",
      "Course + Roxzone",
      "SkiErg",
      "Sled Push",
      "Sled Pull",
      "Burpee Broad Jump",
      "Rameur",
      "Farmers Carry",
      "Sandbag Lunges",
      "Wall Balls",
    ]);
    await expect(part(page, "Squat").locator("summary")).toContainText(
      /Argent\s*2 sur 7/,
    );
    await expect(
      part(page, "Soulevé de terre").locator("summary"),
    ).toContainText(/À renseigner\s*0 sur 7/);
    await expect(part(page, "5 km").locator("summary")).toContainText(
      /Ultime\s*7 sur 7/,
    );
    await expect(part(page, "Marathon").locator("summary")).toContainText(
      /À renseigner\s*0 sur 7/,
    );

    // Au clavier, la ligne déplie ses sept badges et leurs dates.
    const bench = part(page, "Développé couché");
    await expect(bench.getByRole("listitem")).toHaveCount(0);
    await bench.locator("summary").focus();
    await page.keyboard.press("Enter");
    await expect(bench.getByRole("listitem")).toHaveCount(7);
    await expect(
      bench.getByRole("listitem").filter({ hasText: /^Or/ }),
    ).toContainText(`Obtenu le ${day(inDays(-30))}`);
    await expect(
      bench.getByRole("listitem").filter({ hasText: /^Argent/ }),
    ).toContainText("Date inconnue");
    await part(page, "10 km").locator("summary").click();
    await expect(
      part(page, "10 km").getByRole("listitem").filter({ hasText: /^Or/ }),
    ).toContainText(`Enregistré le ${day(inDays(-5))}`);

    // Une mise à jour ne referme pas la ligne.
    await page.evaluate(() =>
      window.dispatchEvent(new Event("luxafit:performancechange")),
    );
    await expect(bench.getByRole("listitem")).toHaveCount(7);
  });

  // Rameur, homme : Argent 6:36, Or 5:50, Elite 5:13, Champion 4:41.
  const station = (key, label, seconds, on, week) => ({
    program: "hyrox",
    plan: "essai",
    week,
    day: 1,
    title: "Lacunes",
    date: new Date(`${on}T12:00:00`).toISOString(),
    items: [
      { key, label, kind: "time", done: true, target: {}, actual: { seconds } },
    ],
  });
  const STATION_IDS =
    "skiErg sledPush sledPull burpees row farmersCarry sandbagLunges wallBalls".split(
      " ",
    );
  async function openStations(page, format, totals = {}) {
    await seedStorage(page, {
      "luxa-fit-profile-v1": SAMPLE_PROFILE,
      "luxa-fit-hyrox-race-v1": {
        version: 1,
        profile: { format, division: "open", gender: "men", ageGroup: "25-29" },
        segments: STATION_IDS.flatMap((id, index) => [
          { id: `run${index + 1}`, seconds: null },
          { id, seconds: id === "sledPush" ? 180 : null },
        ]),
        runTotalSeconds: null,
        roxzoneSeconds: null,
        bestRunSeconds: null,
        penaltySeconds: 0,
        ...totals,
      },
      [LOG_KEY]: {
        format: 3,
        starts: {},
        programs: {},
        records: [],
        sessions: [
          station(
            "station-row",
            "Rameur · station complète · prévu 6:00",
            345,
            inDays(-20),
            1,
          ),
          station(
            "station-row",
            "Rameur · station complète · prévu 5:00",
            280,
            inDays(-5),
            2,
          ),
          station(
            "station-skiErg",
            "SkiErg · 4 × 250 m · prévu 1:00",
            50,
            inDays(-3),
            3,
          ),
        ],
      },
    });
    await page.goto("/historique.html#badges");
  }
  const rank = (row, name) =>
    row.getByRole("listitem").filter({ hasText: new RegExp(`^${name}`) });

  test("stations HYROX : temps complets seulement, dates connues, seuils annoncés comme estimés", async ({
    page,
  }) => {
    await openStations(page, "solo");
    await expect(card(page, "hyrox")).toContainText("estimés");
    const row = part(page, "Rameur");
    await expect(row.locator("summary")).toContainText(/Champion\s*5 sur 7/);
    await row.locator("summary").click();
    await expect(rank(row, "Or")).toContainText(
      `Obtenu le ${day(inDays(-20))}`,
    );
    await expect(rank(row, "Elite")).toContainText(
      `Obtenu le ${day(inDays(-5))}`,
    );
    await expect(rank(row, "Chad")).toContainText(/À débloquer\s*4:14/);
    // Temps de course du Dashboard : la date n'est pas connue.
    const sled = part(page, "Sled Push");
    await expect(sled.locator("summary")).toContainText(/Champion\s*5 sur 7/);
    await sled.locator("summary").click();
    await expect(rank(sled, "Champion")).toContainText("Date inconnue");
    // Un quart de station ne donne aucun badge.
    await expect(part(page, "SkiErg").locator("summary")).toContainText(
      /À renseigner\s*0 sur 7/,
    );
    // Toutes les images de la station existent.
    const urls = await row
      .locator(".badge-item .rank-logo-mark")
      .evaluateAll((marks) =>
        marks.map((mark) =>
          getComputedStyle(mark).backgroundImage.slice(5, -2),
        ),
      );
    expect(new Set(urls).size).toBe(7);
    for (const url of urls)
      expect((await page.request.get(url)).status()).toBe(200);
  });

  test("stations HYROX : Ultime demande les temps des Elite 15, et chaque rang est plus dur que le précédent", async ({
    page,
  }) => {
    await openStations(page, "solo");
    const row = part(page, "Rameur");
    await row.locator("summary").click();
    await expect(rank(row, "Ultime")).toContainText(/À débloquer\s*3:55/);
    await expect(card(page, "hyrox")).toContainText("Elite 15");
    const limits = await page.evaluate(
      ({ profile, keys }) =>
        ["homme", "femme"].map((sex) => {
          localStorage.setItem(
            "luxa-fit-profile-v1",
            JSON.stringify({ ...profile, sex }),
          );
          return keys.map((key) =>
            window.luxaFitPerformance
              .getStationLimits(key)
              .slice(1)
              .map((limit) => limit.seconds),
          );
        }),
      { profile: SAMPLE_PROFILE, keys: STATION_IDS },
    );
    expect(limits.map((rows) => rows.map((row) => row.at(-1)))).toEqual([
      [226, 140, 189, 165, 235, 84, 189, 251],
      [258, 150, 212, 209, 266, 97, 205, 241],
    ]);
    for (const seconds of limits.flat())
      expect(seconds).toEqual(
        [...new Set(seconds)].sort((first, second) => second - first),
      );
  });

  test("course HYROX + Roxzone : la moyenne par kilomètre donne son badge", async ({
    page,
  }) => {
    // (41:13 + 8:25) ÷ 8 = 6:12
    const totals = { runTotalSeconds: 2473, roxzoneSeconds: 505 };
    const limits = (sex) =>
      page.evaluate(
        ({ profile, sex }) => {
          localStorage.setItem(
            "luxa-fit-profile-v1",
            JSON.stringify({ ...profile, sex }),
          );
          return window.luxaFitPerformance
            .getStationLimits("runRoxzone")
            .map(({ seconds }) => seconds);
        },
        { profile: SAMPLE_PROFILE, sex },
      );
    await openStations(page, "solo", totals);
    const row = part(page, "Course + Roxzone");
    await expect(row.locator("summary")).toContainText(/Or\s*3 sur 7/);
    await row.locator("summary").click();
    await expect(rank(row, "Bronze")).toContainText("Course terminée");
    await expect(rank(row, "Or")).toContainText(/Date inconnue\s*6:56/);
    await expect(rank(row, "Elite")).toContainText(/À débloquer\s*5:54/);
    await expect(rank(row, "Ultime")).toContainText(/À débloquer\s*3:54/);
    await row.getByRole("button", { name: /^Or/ }).click();
    await expect(
      page.getByRole("dialog", { name: "Course + Roxzone : rang Or" }),
    ).toBeVisible();
    expect(await limits("homme")).toEqual([null, 479, 416, 354, 300, 258, 234]);
    expect(await limits("femme")).toEqual([null, 541, 466, 400, 342, 292, 254]);
  });

  test("course HYROX + Roxzone : rien sans la Roxzone", async ({ page }) => {
    const summary = part(page, "Course + Roxzone").locator("summary");
    await openStations(page, "solo", { runTotalSeconds: 2473 });
    await expect(summary).toContainText(/À renseigner\s*0 sur 7/);
  });

  test("course HYROX + Roxzone : une course en doubles ne compte pas", async ({
    page,
  }) => {
    await openStations(page, "doubles", {
      runTotalSeconds: 2473,
      roxzoneSeconds: 505,
    });
    await expect(
      part(page, "Course + Roxzone").locator("summary"),
    ).toContainText(/À renseigner\s*0 sur 7/);
  });

  test("stations HYROX : une course en doubles ne donne pas de badge", async ({
    page,
  }) => {
    await openStations(page, "doubles");
    await expect(part(page, "Sled Push").locator("summary")).toContainText(
      /À renseigner\s*0 sur 7/,
    );
    await expect(part(page, "Rameur").locator("summary")).toContainText(
      /5 sur 7/,
    );
  });

  test("un record enregistré ajoute le badge et sa date", async ({ page }) => {
    await open(page, { ...ARGENT, fiveKm: "15:00" });
    await expect(badge(page, "running", "Ultime")).toBeVisible();
    await expect(card(page, "running")).toContainText("7 sur 7");
    await expect(locked(page, "running")).toHaveCount(0);
    await expect(badge(page, "strength", "Or")).toContainText("À débloquer");
    await page.goto("/dashboard.html#saisie");
    const form = page.locator("[data-performance-form]");
    await form.getByLabel("Développé couché").fill("80");
    await form.getByLabel("Squat").fill("105");
    await form.getByLabel("Soulevé de terre").fill("125");
    await form.getByLabel("Date de cette performance").fill(inDays(0));
    await form
      .getByRole("button", { name: /Enregistrer mes performances/ })
      .click();
    await page
      .getByRole("dialog", { name: "Force : rang Or" })
      .getByRole("button", { name: "Continuer" })
      .click();
    await page.goto("/historique.html#badges");
    await expect(badge(page, "strength", "Or")).toContainText(
      `Obtenu le ${day(inDays(0))}`,
    );
    await expect(badge(page, "strength", "Argent")).toContainText(
      "Date inconnue",
    );
    // Chaque badge a son image.
    const images = await page
      .locator(".badge-item .rank-logo-mark")
      .evaluateAll((marks) =>
        marks.map((mark) => getComputedStyle(mark).backgroundImage),
      );
    // Quatre sports, trois mouvements, quatre distances, huit stations et la
    // course HYROX avec la Roxzone.
    expect(images).toHaveLength(140);
    expect(
      images.every((image) =>
        /(rangs?|mouvement|distance|station)-[\w-]+\.webp/.test(image),
      ),
    ).toBe(true);
  });
});

test("un visiteur ne voit pas la partie « Mes badges »", async ({ page }) => {
  await page.goto("/historique.html#badges");
  await expect(page.locator("#badges")).toBeHidden();
});
