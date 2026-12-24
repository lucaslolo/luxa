import {
  test,
  expect,
  inDays,
  seedStorage,
  SAMPLE_PROFILE,
} from "./fixtures.js";

// Station trop facile d'après les temps notés : moins de récupération, puis
// plus de distance. Samedi : tendons et mobilité. Un programme validé avant ce
// contenu ne change qu'à la demande du membre.
test.use({ supabaseMode: "member" });

const LOG = "luxa-fit-training-log-v1";
const URLS = { hybrid: "/hyrox.html?formule=2", hyrox: "/hyrox.html" };

// Séance de la première semaine : temps réel / temps prévu de chaque station.
const session = (program, ratios, extra = {}) => ({
  id: `${program}|essai|0|3`,
  program,
  plan: "essai",
  week: 0,
  day: 3,
  title: "Essai",
  date: `${inDays(-1)}T10:00:00.000Z`,
  items: Object.entries(ratios).map(([key, ratio]) => ({
    key: `station-${key}`,
    label: `${key} · 2 × 250 m en 1:40`,
    kind: "time",
    done: true,
    target: { seconds: 100 },
    actual: { seconds: ratio * 100 },
  })),
  ...extra,
});

async function open(
  page,
  program,
  ratios,
  {
    updated = true,
    tendons,
    mix,
    extra,
    settings = {},
    engine = true,
    records = {},
  } = {},
) {
  const start = inDays(-7);
  const dates = { start, date: inDays(63) };
  const config = {
    ...(engine ? { engine: `${program}-2` } : {}),
    ...(updated ? { contentFrom: start } : {}),
    ...(tendons ? { tendonsFrom: start } : {}),
    ...(mix ? { mixFrom: start } : {}),
  };
  await seedStorage(page, {
    "luxa-fit-profile-v1": SAMPLE_PROFILE,
    "luxa-fit-performance-v1": {
      bench: 100,
      squat: 140,
      deadlift: 170,
      fiveKm: "22:30",
      tenKm: "47:00",
      hyrox: "1:15:00",
      ...records,
    },
    "luxa-fit-goals-v1": {
      hybrid: { hyroxTime: 4400, distance: 10, runTime: 2760, ...dates },
      hyrox: { time: 4400, ...dates },
    },
    [LOG]: {
      format: 3,
      sessions: [session(program, ratios, extra)],
      starts: { [program]: start },
      programs: {
        [program]: {
          since: start,
          settings: {
            rank: "or",
            rhythm: "performance",
            sessions: 6,
            ...settings,
          },
          ...(Object.keys(config).length ? { config } : {}),
        },
      },
    },
  });
  await page.goto(URLS[program]);
  await expect(page.locator(".sbd-week-card").first()).toBeAttached();
}

const week = (page, index) => page.locator(".sbd-week-card").nth(index);
// Lignes d'un exercice dans une semaine : [volume, récupération, texte entier].
const rows = (page, index, name) =>
  week(page, index)
    .locator(".custom-session tbody tr")
    .evaluateAll(
      (list, wanted) =>
        list
          .filter((row) => row.cells[0].firstChild.textContent === wanted)
          .map((row) => [
            row.cells[1].textContent,
            row.cells[3].firstChild.textContent,
            row.textContent,
          ]),
      name,
    );

test("2 séances par jour : récupération raccourcie, distance doublée, station allongée", async ({
  page,
}) => {
  await open(page, "hybrid", { skiErg: 0.85, wallBalls: 0.6, row: 0.95 });
  // 15 % plus rapide : mêmes répétitions, moins de repos.
  const ski = (await rows(page, 1, "SkiErg"))[0];
  expect(ski[0]).toMatch(/^\d × 250 m$/);
  expect(ski[1]).toBe("40 s");
  expect(ski[2]).toContain("récupération raccourcie");
  // 40 % plus rapide : répétitions deux fois plus longues.
  const wall = await rows(page, 1, "Wall Balls");
  expect(wall[0][0]).toMatch(/^\d × 50 répétitions$/);
  expect(wall[0][2]).toContain("deux fois plus longues");
  // Dans les tours enchaînés : trois quarts de station.
  expect(wall.at(-1)[0]).toBe("75 répétitions");
  // Moins de 10 % : seul le temps visé bouge.
  const row = (await rows(page, 1, "Rameur"))[0];
  expect(row[0]).toMatch(/250 m$/);
  expect(row[1]).toBe("60 s");
  // La semaine passée et la semaine allégée gardent leur contenu.
  for (const index of [0, 3]) {
    const [first] = await rows(page, index, "Wall Balls");
    expect(first[0]).toMatch(/25 répétitions$/);
    expect(first[1]).toBe("45 s");
  }
  await expect(page.locator(".program-adapt-summary")).toContainText(
    "stations trop faciles rendues plus exigeantes : SkiErg, Wall Balls",
  );
});

test("1 séance par jour : mêmes règles", async ({ page }) => {
  await open(page, "hyrox", { skiErg: 0.85, sledPush: 0.6 });
  // Tour enchaîné d'abord, puis travail ciblé des lacunes.
  const [lap, ski] = await rows(page, 1, "SkiErg");
  expect(lap[0]).toBe("750 m");
  expect(ski[0]).toMatch(/× 250 m$/);
  expect(ski[1]).toBe("40 s");
  const laps = await rows(page, 1, "Sled Push");
  expect(laps.map((cells) => cells[0])).toContain("37,5 m");
});

for (const [name, options] of [
  ["après une séance dure", { extra: { rpe: 9 } }],
  ["avec une douleur", { extra: { pain: true } }],
  ["en douceur", { settings: { rhythm: "douceur", sessions: 6 } }],
]) {
  test(`jamais plus exigeant ${name}`, async ({ page }) => {
    await open(page, "hybrid", { wallBalls: 0.6 }, options);
    const [first] = await rows(page, 1, "Wall Balls");
    expect(first[0]).toMatch(/25 répétitions$/);
    expect(first[1]).toBe("45 s");
  });
}

test("samedi : tendons et mobilité, une série de moins en semaine allégée", async ({
  page,
}) => {
  await open(page, "hybrid", {});
  await expect(week(page, 1).locator("h6")).toContainText([
    "Soir · Tendons et mobilité",
  ]);
  const calf = "Mollets debout, jambe tendue";
  expect((await rows(page, 1, calf))[0][0]).toBe("3 × 8 / jambe");
  expect((await rows(page, 3, calf))[0][0]).toBe("2 × 8 / jambe");
  expect(await rows(page, 1, "Cheville, genou vers le mur")).toHaveLength(1);
  expect(await rows(page, 1, "Mobilité")).toHaveLength(0);
});

test("programme déjà validé : inchangé, puis mis à jour à la demande", async ({
  page,
}) => {
  await open(
    page,
    "hybrid",
    { wallBalls: 0.6 },
    { updated: false, engine: false },
  );
  expect(await rows(page, 1, "Mobilité")).toHaveLength(1);
  expect((await rows(page, 1, "Wall Balls"))[0][0]).toMatch(/25 répétitions$/);

  await updateBox(page).locator("summary").click();
  await page
    .getByRole("button", { name: "Mettre à jour mon programme" })
    .click();
  await expect(page.locator("[data-hybrid-status]")).toContainText(
    "Programme mis à jour",
  );
  await expect(
    page.getByRole("button", { name: "Mettre à jour mon programme" }),
  ).toHaveCount(0);
  // La semaine passée garde sa séance, la semaine en cours change.
  expect(await rows(page, 0, "Mobilité")).toHaveLength(1);
  expect(await rows(page, 1, "Mobilité")).toHaveLength(0);
  expect((await rows(page, 1, "Wall Balls"))[0][0]).toMatch(/50 répétitions$/);

  await page.reload();
  await expect(week(page, 1).locator("h6")).toContainText([
    "Soir · Tendons et mobilité",
  ]);
  const { config, since } = await page.evaluate(
    (key) => JSON.parse(localStorage.getItem(key)).programs.hybrid,
    LOG,
  );
  expect(config).toEqual({
    contentFrom: inDays(0),
    tendonsFrom: inDays(0),
    fullDaysFrom: inDays(1),
    mixFrom: inDays(1),
  });
  expect(since).toBe(inDays(-7));
});

const CALF = "Mollets debout, jambe tendue";
const recall = (page, index) =>
  week(page, index)
    .locator(".hybrid-moment")
    .filter({ hasText: "Chaîne postérieure" });

// L'encadré des kilomètres (weekly-km.spec.js) a la même présentation.
const updateBox = (page) =>
  page.getByRole("region", { name: "Mise à jour de ton programme" });

test("mercredi : rappel tendons et souplesse, deux séances par semaine", async ({
  page,
}) => {
  await open(page, "hybrid", {}, { tendons: true, mix: true });
  await expect(updateBox(page)).toHaveCount(0);
  // Mercredi puis samedi ; deux séries en semaine allégée.
  expect((await rows(page, 1, CALF)).map(([dose]) => dose)).toEqual([
    "3 × 8 / jambe",
    "3 × 8 / jambe",
  ]);
  expect((await rows(page, 3, CALF)).map(([dose]) => dose)).toEqual([
    "2 × 8 / jambe",
    "2 × 8 / jambe",
  ]);
  await expect(recall(page, 1)).toContainText("Fente basse");
  // Rien la semaine de la course.
  const last = (await page.locator(".sbd-week-card").count()) - 1;
  expect(await rows(page, last, CALF)).toHaveLength(0);

  // Une seule réponse pour tout le rappel ; le sauter ne rate pas la séance.
  const slot = recall(page, 1);
  await slot.getByText("Valider ma séance").click();
  await slot.getByRole("button", { name: "Tout est réussi" }).click();
  await slot
    .locator(".session-tracker-item")
    .filter({ hasText: "Tendons et souplesse" })
    .getByText("Non fait", { exact: true })
    .click();
  await slot.getByRole("button", { name: "Enregistrer la séance" }).click();
  await expect(slot.getByText("Modifier ma séance")).toBeVisible();
  const verdict = await page.evaluate(() => {
    const Log = window.LuxaTrainingLog;
    return Log.sessionVerdict(Log.list("hybrid").at(-1));
  });
  expect(verdict).toBe("partielle");
});

for (const [name, settings] of [
  ["avec une séance par jour", { perDay: 1 }],
  ["au rang Argent", { rank: "argent" }],
]) {
  test(`pas de rappel du mercredi ${name}`, async ({ page }) => {
    await open(page, "hybrid", {}, { tendons: true, settings });
    expect(await rows(page, 1, CALF)).toHaveLength(0);
  });
}

test("programme déjà mis à jour : les stations ne sont plus proposées", async ({
  page,
}) => {
  await open(page, "hybrid", {}, { engine: false });
  expect(await rows(page, 1, CALF)).toHaveLength(1);
  const box = updateBox(page);
  await expect(box).toContainText("Chaîne postérieure");
  await expect(box).not.toContainText("station trop facile");
  await box.locator("summary").click();
  await box
    .getByRole("button", { name: "Mettre à jour mon programme" })
    .click();
  await expect(box).toHaveCount(0);
  expect(await rows(page, 1, CALF)).toHaveLength(2);
  const config = await page.evaluate(
    (key) => JSON.parse(localStorage.getItem(key)).programs.hybrid.config,
    LOG,
  );
  expect(config).toEqual({
    contentFrom: inDays(-7),
    tendonsFrom: inDays(0),
    fullDaysFrom: inDays(1),
    mixFrom: inDays(1),
  });
});

// Séances de chaque jour d'une semaine, avec tout leur contenu.
const daysOf = (page, index) =>
  week(page, index)
    .locator(".hybrid-day")
    .evaluateAll((days) =>
      days.map((day) =>
        [...day.querySelectorAll(".hybrid-moment")].map((slot) => ({
          title: slot.querySelector("h6").textContent,
          // Sans la colonne « Vidéo », ajoutée à l'affichage seulement.
          text: slot
            .querySelector("table")
            .textContent.replaceAll(/Voir la vidéo|Vidéo/g, ""),
        })),
      ),
    );
const counts = (days) => days.map((day) => day.length);

test("ancien calcul : les jours à venir reçoivent leur seconde séance, pas aujourd'hui", async ({
  page,
}) => {
  await open(page, "hybrid", {}, { tendons: true, mix: true, engine: false });
  const past = await daysOf(page, 0);
  const before = await daysOf(page, 1);
  expect(counts(before)).toEqual([2, 2, 1, 1, 1, 2]);
  const box = updateBox(page);
  await expect(box).toContainText("Dès demain");
  await box.locator("summary").click();
  await box
    .getByRole("button", { name: "Mettre à jour mon programme" })
    .click();
  await expect(box).toHaveCount(0);
  await expect(page.locator("[data-hybrid-status]")).toContainText(
    "à partir de demain",
  );

  expect(await daysOf(page, 0)).toEqual(past);
  const after = await daysOf(page, 1);
  // Aujourd'hui est le premier jour de la semaine 2.
  expect(after[0]).toEqual(before[0]);
  expect(counts(after)).toEqual([2, 2, 2, 2, 2, 2]);
  // Les séances déjà prévues gardent leur contenu.
  expect(after[2][1].text).toBe(before[2][0].text);
  expect(after[3][0].text).toBe(before[3][0].text);
  expect(after[4][1].text).toBe(before[4][0].text);
  expect(after[5]).toEqual(before[5]);
  expect(after[2][0].title).toBe("Matin · Footing facile");
  expect(after[3][1].title).toBe("Soir · Lacunes");
  expect(after[3][1].text).not.toContain("Gainage");
  expect(after[4][0].title).toBe("Matin · Footing d'activation");
  await expect(page.locator(".sbd-result-heading").first()).toContainText(
    "12 séances par semaine",
  );
});

test("ancien calcul : une séance validée d'avance ne change pas", async ({
  page,
}) => {
  // Séance du jour 3 de la semaine 2, faite avant la mise à jour.
  await open(page, "hybrid", {}, { tendons: true, engine: false });
  const slot = recall(page, 1);
  await slot.getByText("Valider ma séance").click();
  await slot.getByRole("button", { name: "Tout est réussi" }).click();
  await slot.getByRole("button", { name: "Enregistrer la séance" }).click();
  await expect(slot.getByText("Modifier ma séance")).toBeVisible();
  await updateBox(page).locator("summary").click();
  await updateBox(page)
    .getByRole("button", { name: "Mettre à jour mon programme" })
    .click();
  expect(counts(await daysOf(page, 1))).toEqual([2, 2, 1, 2, 2, 2]);
  await expect(recall(page, 1).getByText("Modifier ma séance")).toBeVisible();
});

for (const [name, options] of [
  ["calcul récent", {}],
  ["une séance par jour", { engine: false, settings: { perDay: 1 } }],
  ["rang Chad, déjà complet", { engine: false, settings: { rank: "chad" } }],
]) {
  test(`pas de seconde séance à proposer : ${name}`, async ({ page }) => {
    await open(page, "hybrid", {}, { tendons: true, mix: true, ...options });
    await expect(updateBox(page)).toHaveCount(0);
  });
}

// Course rapide variée et tours sous fatigue (`config.mixFrom`).
const pressUpdate = async (page) => {
  await updateBox(page).locator("summary").click();
  await updateBox(page)
    .getByRole("button", { name: "Mettre à jour mon programme" })
    .click();
  await expect(updateBox(page)).toHaveCount(0);
};
const titles = (page, index) =>
  week(page, index).locator("h6").allTextContents();
const CIRCUIT = "Tours sous fatigue";

test("2 séances par jour : 4 × 4 min, fractions et tours, dès demain", async ({
  page,
}) => {
  await open(page, "hybrid", {}, { tendons: true });
  const before = [await daysOf(page, 0), await daysOf(page, 1)];
  expect(before[1][4].at(-1).title).toBe("Soir · Tours hybrides");
  await expect(updateBox(page)).toContainText("Dès demain");
  await pressUpdate(page);

  // Rien ne change jusqu'à aujourd'hui, premier jour de la semaine 2 ; ensuite,
  // seuls les tours de cette semaine changent.
  expect(await daysOf(page, 0)).toEqual(before[0]);
  const after = await daysOf(page, 1);
  expect(after.slice(0, 4)).toEqual(before[1].slice(0, 4));
  expect(after[4].at(-1).title).toBe(`Soir · ${CIRCUIT}`);
  expect(after[5]).toEqual(before[1][5]);
  const [[rounds, rest]] = await rows(page, 1, CIRCUIT);
  expect([rounds, rest]).toEqual(["2 tours", "2 à 3 min"]);
  const evening = after[4].at(-1).text;
  const order = [
    "20 répétitions",
    "Sandbag Lunges25 m",
    "Sled Push12,5 m",
    "Farmers Carry50 m",
    "Wall Balls25 répétitions",
  ].map((text) => evening.indexOf(text));
  expect(order.every((at, i) => at > (order[i - 1] ?? -1))).toBe(true);

  // Semaines de charge suivantes : 4 × 4 min et fractions, tour à tour.
  expect(await rows(page, 2, "Efforts de 4 min")).toHaveLength(1);
  const count = await page.locator(".sbd-week-card").count();
  const all = [];
  for (let i = 2; i < count; i += 1) {
    const names = await titles(page, i);
    // Au moins un footing facile par semaine.
    expect(names.some((name) => /Footing|Sortie longue/.test(name))).toBe(true);
    all.push(...names);
  }
  expect(all.some((name) => /Fractionné (800|1000) m/.test(name))).toBe(true);
  // Semaine allégée : pas de tours sous fatigue.
  expect(await rows(page, 3, CIRCUIT)).toHaveLength(0);
});

test("1 séance par jour : contenu varié dès la semaine prochaine", async ({
  page,
}) => {
  await open(page, "hyrox", {});
  const text = (index) => week(page, index).locator("table").allTextContents();
  const before = [await text(0), await text(1)];
  await expect(updateBox(page)).toContainText("Dès la semaine prochaine");
  await pressUpdate(page);
  expect([await text(0), await text(1)]).toEqual(before);
  expect((await rows(page, 2, "Efforts de 4 min"))[0][0]).toBe("4 × 4 min");
  expect((await rows(page, 2, CIRCUIT))[0][0]).toBe("2 tours");
});

for (const [rank, rounds] of [
  ["argent", []],
  ["elite", ["2 tours", "3 tours"]],
  ["champion", ["4 tours", "5 tours"]],
]) {
  for (const program of ["hybrid", "hyrox"])
    test(`tours sous fatigue, ${program}, rang ${rank}`, async ({ page }) => {
      await open(
        page,
        program,
        {},
        { tendons: true, mix: true, settings: { rank } },
      );
      const count = await page.locator(".sbd-week-card").count();
      const found = [];
      for (let i = 0; i < count; i += 1)
        found.push(...(await rows(page, i, CIRCUIT)).map(([dose]) => dose));
      expect([...new Set(found)]).toEqual(rounds);
    });
}

test("tours sous fatigue : pas « En douceur »", async ({ page }) => {
  await open(
    page,
    "hybrid",
    {},
    { tendons: true, settings: { rhythm: "douceur" } },
  );
  await expect(updateBox(page)).toHaveCount(0);
});

test("tours sous fatigue : tours manqués, la suite est plafonnée", async ({
  page,
}) => {
  await open(
    page,
    "hybrid",
    {},
    { tendons: true, mix: true, settings: { rank: "champion" } },
  );
  await page.evaluate(() =>
    window.LuxaTrainingLog.record({
      program: "hybrid",
      plan: "tours",
      week: 0,
      day: 9,
      title: "Essai",
      items: [
        {
          key: "hybrid-circuit",
          label: "Tours sous fatigue · 4 tours",
          kind: "rounds",
          done: false,
          target: { rounds: 4 },
          actual: { rounds: 2 },
        },
      ],
    }),
  );
  await page.reload();
  expect((await rows(page, 2, CIRCUIT))[0][0]).toBe("3 tours");
});

test("temps d'un quart de station : ramené à la station complète", async ({
  page,
}) => {
  await open(page, "hybrid", {});
  const value = await page.evaluate(() => {
    window.LuxaTrainingLog.record({
      program: "hybrid",
      plan: "temps",
      week: 0,
      day: 9,
      title: "Essai",
      items: [
        {
          key: "station-sledPush",
          label: "Sled Push · quart de station (12,5 m) · prévu 0:50",
          kind: "time",
          done: true,
          target: { seconds: 50 },
          actual: { seconds: 45 },
        },
      ],
    });
    return window.LuxaHyroxStations.points("sledPush")[0].value;
  });
  expect(value).toBe(180);
});

test("progression : une distance allongée est ramenée à la station complète", async ({
  page,
}) => {
  await open(page, "hybrid", {});
  const values = await page.evaluate(() => {
    const Log = window.LuxaTrainingLog;
    const record = (day, label) =>
      Log.record({
        program: "hybrid",
        plan: "temps",
        week: 0,
        day,
        title: "Essai",
        items: [
          {
            key: "station-row",
            label,
            kind: "time",
            done: true,
            target: { seconds: 60 },
            actual: { seconds: 60 },
          },
        ],
      });
    record(0, "Rameur · 2 × 500 m (demi-station) en 1:00");
    record(1, "Rameur · trois quarts (750 m) · prévu 1:00");
    return window.LuxaHyroxStations.points("row").map(({ value }) => value);
  });
  expect(values.sort()).toEqual([120, 80].sort());
});

// Le tableau d'une séance et son formulaire doivent annoncer la même chose,
// avant et après l'enregistrement : un temps noté ne change que la suite.
const SLOT = ".hybrid-moment, .custom-session:not(:has(.hybrid-moment))";
const slots = (page, index) => week(page, index).locator(SLOT);
// Lignes du tableau liées à un exercice du formulaire dont le volume, le temps
// ou la charge n'est pas celui de son libellé ; `compared` : lignes comparées.
const compare = (blocks) =>
  blocks.evaluateAll((list) => {
    const out = { compared: 0, wrong: [] };
    list.forEach((block) => {
      // Le formulaire est construit à la première ouverture.
      if (!block.querySelector(".session-tracker-form"))
        block.querySelector(".session-tracker-summary").click();
      const labels = [
        ...block.querySelectorAll(
          ".session-tracker-name, .session-tracker-stations label",
        ),
      ].map((node) => node.textContent);
      block.querySelectorAll("tbody tr").forEach((row) => {
        const [name, dose, intensity] = [...row.cells]
          .slice(0, 3)
          .map((cell) => cell.firstChild.textContent.trim());
        const label = labels.find((text) =>
          text.startsWith(`${name.replace(" au poids de course", "")} · `),
        );
        const value = label?.match(/ (?:en|à|prévu) ([\d,:]+(?: kg)?)/)?.[1];
        if (!value) return;
        out.compared += 1;
        if (
          !label.toLowerCase().includes(dose.toLowerCase()) ||
          !intensity.includes(value)
        )
          out.wrong.push(`${label} ≠ ${dose}, ${intensity}`);
      });
    });
    return out;
  });
const expectSame = async (blocks) => {
  const { compared, wrong } = await compare(blocks);
  expect(wrong).toEqual([]);
  expect(compared).toBeGreaterThan(1);
};

for (const [name, program, stations] of [
  ["2 séances par jour", "hybrid", ["Farmers Carry", "Sandbag Lunges"]],
  ["1 séance par jour", "hyrox", ["SkiErg", "Sled Push"]],
]) {
  test(`séance validée, ${name} : le tableau garde les distances notées`, async ({
    page,
  }) => {
    await open(page, program, {});
    const slot = slots(page, 1)
      .filter({ has: page.locator(".session-tracker") })
      .filter({
        has: page.locator("tbody td:nth-child(2)", { hasText: /^\d × \d+/ }),
      })
      .filter({ hasText: stations[0] })
      .filter({ hasText: stations[1] })
      .last();
    const id = await slot
      .locator(".session-tracker")
      .getAttribute("data-session-id");
    const saved = slots(page, 1).filter({
      has: page.locator(`[data-session-id="${id}"]`),
    });
    const before = await saved.locator("tbody").innerText();
    await expectSame(saved);

    // Moitié du temps prévu à chaque station : les suivantes s'allongent.
    await page.evaluate((sessionId) => {
      const [program, plan, week, day] = sessionId.split("|");
      const block = document.querySelector(`[data-session-id="${sessionId}"]`);
      const items = [...block.querySelectorAll(".session-tracker-name")].map(
        (node) => node.textContent,
      );
      const keys = window.LuxaHyroxStations.STATIONS;
      window.LuxaTrainingLog.record({
        program,
        plan,
        week: Number(week),
        day: Number(day),
        title: "Essai",
        rpe: 4,
        items: items.flatMap((label) => {
          const time = label.match(/ en (\d+):(\d+)$/);
          const key = Object.keys(keys).find((one) =>
            label.startsWith(keys[one]),
          );
          if (!time || !key) return [];
          const seconds = Number(time[1]) * 60 + Number(time[2]);
          return [
            {
              key: `station-${key}`,
              label,
              kind: "time",
              done: true,
              target: { seconds },
              actual: { seconds: Math.round(seconds / 2) },
            },
          ];
        }),
      });
    }, id);
    await expect(saved.getByText("Modifier ma séance")).toBeAttached();
    expect(await saved.locator("tbody").innerText()).toBe(before);
    await expectSame(saved);
    // La suite du programme, elle, devient plus exigeante.
    await expect(week(page, 2)).toContainText("deux fois plus longues");
    // Et rien ne change après un rechargement.
    await page.reload();
    await expect(saved.getByText("Modifier ma séance")).toBeAttached();
    expect(await saved.locator("tbody").innerText()).toBe(before);
  });
}

for (const [name, program, options] of [
  ["2 séances par jour", "hybrid", {}],
  ["1 séance par jour", "hyrox", {}],
  // Traîneaux lourds, puis au poids de course.
  [
    "1 séance par jour, squat limitant",
    "hyrox",
    { engine: false, records: { squat: 80 } },
  ],
]) {
  test(`${name} : tableau et formulaire annoncent la même chose dans tout le programme`, async ({
    page,
  }) => {
    const easy = {
      skiErg: 0.6,
      sledPush: 0.6,
      sledPull: 0.85,
      sandbagLunges: 0.6,
      wallBalls: 0.85,
    };
    await open(page, program, easy, options);
    if (options.records)
      await expect(week(page, 1)).toContainText("au poids de course");
    await expectSame(
      page
        .locator(".sbd-week-card")
        .locator(SLOT)
        .filter({ has: page.locator(".session-tracker") }),
    );
  });
}
