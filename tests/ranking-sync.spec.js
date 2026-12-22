import { test, expect, useRankings } from "./fixtures.js";

// Classements : enregistrement sur l'appareil (js/ranking-store.js), envoi au
// compte et demande de calcul (js/account.js). Cas : docs/superpowers/specs/
// 2026-12-21-classements/k2/test-strategy.md, section 5.
test.use({ supabaseMode: "member" });

const KEY = "luxa-fit-rankings-v1";
const META = "luxa-fit-sync-meta-v1";
const uuid = (number) =>
  `00000000-0000-4000-8000-${String(number).padStart(12, "0")}`;

const squat = (load_kg, values = {}) => ({
  discipline: "strength",
  event: "squat",
  category: "homme",
  performed_on: "2026-12-01",
  age: 28,
  body_weight_kg: 80,
  load_kg,
  seconds: null,
  context: null,
  division: null,
  conditions: {
    rules: 1,
    reps: 1,
    bar: "straight",
    gear: "raw",
    fullRange: true,
    assisted: false,
  },
  ...values,
});
const choice = (kind, value, values = {}) => ({
  kind,
  discipline: null,
  performance_id: null,
  value,
  ...values,
});
// Catégorie et version : sans elles, le moteur ne calcule rien.
const SETUP = [
  choice("category", { category: "homme" }),
  choice(
    "version",
    { version: "strength-1", state: "candidate" },
    { discipline: "strength" },
  ),
];

const state = (page) => page.evaluate(() => window.LuxaAccount.getState());
const add = (page, gesture) =>
  page.evaluate((rows) => window.LuxaRankingStore.add(rows), gesture);
const local = (page) =>
  page.evaluate((key) => JSON.parse(localStorage.getItem(key)), KEY);
const load = (page) => page.evaluate(() => window.LuxaRankingStore.load());
const remote = (page, part) =>
  page.evaluate(
    (table) => window.__fakeSupabaseTables[table] || [],
    `ranking_${part}`,
  );
const sync = (page) => page.evaluate(() => window.LuxaAccount.syncNow());
const calls = (page, action, target) =>
  page.evaluate(
    ([kind, name]) =>
      window.__fakeSupabaseCalls.filter(
        ([a, b]) => a === kind && (!name || b === name),
      ).length,
    [action, target],
  );
const squatMark = async (page) => {
  const { results } = await load(page);
  return results.at(-1)?.standing.events.squat.mark ?? null;
};
const cut = (page, failures) =>
  page.evaluate((value) => (window.__fakeSupabaseFail = value), failures);
const OFFLINE = {
  ranking_performances: "Failed to fetch",
  ranking_choices: "Failed to fetch",
  ranking_results: "Failed to fetch",
};
// Une synchronisation en échec s'écrit dans la console : prévu par le test.
const expectSyncErrors = (page) =>
  page.evaluate(() => {
    const original = console.error;
    console.error = (...args) => {
      if (!String(args[0]).startsWith("Synchronisation LUXA FIT impossible"))
        original(...args);
    };
  });

const open = async (page, path = "/dashboard.html") => {
  await page.goto(path);
  await expect
    .poll(async () => {
      const { user, syncing, lastSync, error } = await state(page);
      return Boolean(user && !syncing && (lastSync || error));
    })
    .toBe(true);
};

test.describe("Classements : page qui les utilise", () => {
  test.beforeEach(async ({ page }) => {
    await useRankings(page);
    await open(page);
  });

  test("un geste est enregistré, envoyé une fois, puis calculé par le serveur", async ({
    page,
  }) => {
    await add(page, { choices: SETUP });
    await add(page, { performances: [squat(150)] });
    await expect.poll(() => squatMark(page)).toBe(150);

    const { performances, choices, results } = await load(page);
    expect(performances).toHaveLength(1);
    // Heure du serveur, telle qu'il l'a écrite.
    expect(performances[0].recorded_at).toMatch(/\.\d{6}\+00:00$/);
    expect(choices[0].noted_at).toBe(choices[1].noted_at);
    expect(choices[0].noted_at).not.toBe(performances[0].noted_at);
    expect(results).toEqual(await remote(page, "results"));
    expect((await state(page)).unsynced).toEqual([]);
    // Âge et poids : calcul demandé dans l'Union européenne seulement.
    const regions = await page.evaluate(() =>
      window.__fakeSupabaseCalls
        .filter(([action]) => action === "invoke")
        .map(([, name, { region }]) => [name, region]),
    );
    expect(regions.length).toBeGreaterThan(0);
    for (const call of regions)
      expect(call).toEqual(["ranking-validate", "eu-central-1"]);

    // Rien de nouveau : ni envoi, ni calcul.
    const before = await calls(page, "invoke");
    await sync(page);
    expect(await calls(page, "invoke")).toBe(before);
    expect(await calls(page, "upsert", "ranking_performances")).toBe(1);
  });

  test("ajout hors ligne : aperçu gardé après un rechargement, puis envoi et calcul au retour du réseau", async ({
    page,
  }) => {
    await expectSyncErrors(page);
    await cut(page, OFFLINE);
    await add(page, { choices: SETUP, performances: [squat(150)] });
    await expect
      .poll(async () => (await state(page)).error)
      .toContain("Failed to fetch");
    expect((await state(page)).unsynced).toEqual(["classements"]);
    const facts = await page.evaluate(() => window.LuxaRankingStore.facts());
    expect(facts.performances).toHaveLength(1);
    expect(facts.choices).toHaveLength(2);
    expect((await load(page)).results).toEqual([]);

    // Page rechargée : tout repart seul.
    await open(page);
    await expect.poll(() => squatMark(page)).toBe(150);
    expect((await state(page)).unsynced).toEqual([]);
  });

  test("retour du réseau sans recharger la page", async ({ page }) => {
    await expectSyncErrors(page);
    await cut(page, OFFLINE);
    await add(page, { choices: SETUP, performances: [squat(150)] });
    await expect.poll(async () => (await state(page)).error).not.toBe("");
    await cut(page, {});
    await page.evaluate(() => window.dispatchEvent(new Event("online")));
    await expect.poll(() => squatMark(page)).toBe(150);
    await expect.poll(async () => (await state(page)).error).toBe("");
  });

  test("ordre d'envoi : catégorie et version, performance, puis sa confirmation", async ({
    page,
  }) => {
    const id = uuid(1);
    await add(page, {
      choices: [choice("confirmation", {}, { performance_id: id }), ...SETUP],
      performances: [squat(150, { id })],
    });
    await expect.poll(() => squatMark(page)).toBe(150);
    const { performances, choices } = await load(page);
    const order = [...performances, ...choices]
      .sort((a, b) => (a.recorded_at < b.recorded_at ? -1 : 1))
      .map((row) => row.kind ?? row.event);
    expect(order).toEqual(["category", "version", "squat", "confirmation"]);
  });

  test("deux appareils ajoutent et retirent en même temps : même classement à la fin", async ({
    page,
  }) => {
    const heavy = uuid(1);
    await add(page, {
      choices: SETUP,
      performances: [squat(150, { id: heavy }), squat(120)],
    });
    await expect.poll(() => squatMark(page)).toBe(150);

    // Juste avant l'envoi d'ici, l'autre appareil retire 150 kg et ajoute 130.
    await page.evaluate(
      ([id, other]) => {
        let done = false;
        window.__fakeSupabaseBeforeWrite = (table) => {
          if (done || table !== "ranking_performances") return;
          done = true;
          const tables = window.__fakeSupabaseTables;
          const noted_at = new Date().toISOString();
          const common = { user_id: "member-1", noted_at };
          tables.ranking_performances.push({
            ...tables.ranking_performances[0],
            ...common,
            id: other,
            load_kg: 130,
            recorded_at: window.__fakeSupabaseStamp(),
          });
          tables.ranking_choices.push({
            ...common,
            id: crypto.randomUUID(),
            kind: "withdrawal",
            discipline: null,
            performance_id: id,
            value: {},
            recorded_at: window.__fakeSupabaseStamp(),
          });
        };
      },
      [heavy, uuid(2)],
    );
    await add(page, { performances: [squat(125)] });
    await expect.poll(() => squatMark(page)).toBe(130);
    await sync(page);
    const { performances, choices, results } = await load(page);
    const ids = (rows) => rows.map((row) => row.id).sort();
    expect(ids(performances)).toEqual(ids(await remote(page, "performances")));
    expect(ids(choices)).toEqual(ids(await remote(page, "choices")));
    expect(performances).toHaveLength(4);
    expect(results).toEqual(await remote(page, "results"));
  });

  test("réponse perdue après un ajout réussi : aucun doublon", async ({
    page,
  }) => {
    await expectSyncErrors(page);
    await add(page, { choices: SETUP });
    await expect
      .poll(async () => (await remote(page, "choices")).length)
      .toBe(2);
    await page.evaluate(() => {
      let lost = false;
      window.__fakeSupabaseAfterWrite = () => {
        if (lost) return undefined;
        lost = true;
        return "Failed to fetch";
      };
    });
    await add(page, { performances: [squat(150)] });
    await expect
      .poll(async () => (await state(page)).unsynced)
      .toEqual(["classements"]);
    expect(await remote(page, "performances")).toHaveLength(1);

    await sync(page);
    await expect.poll(() => squatMark(page)).toBe(150);
    expect(await remote(page, "performances")).toHaveLength(1);
    const { performances } = await load(page);
    expect(performances).toHaveLength(1);
    expect(performances[0].recorded_at).toBeTruthy();
    expect((await state(page)).unsynced).toEqual([]);
  });

  test("un autre onglet envoie la même ligne pendant l'envoi : une seule ligne, relue", async ({
    page,
  }) => {
    await page.evaluate(() => {
      window.__fakeSupabaseBeforeWrite = (table) => {
        const rows = (window.__fakeSupabaseTables[table] ||= []);
        if (table !== "ranking_performances" || rows.length) return;
        const copy = JSON.parse(localStorage.getItem("luxa-fit-rankings-v1"));
        rows.push({
          ...copy.performances[0],
          user_id: "member-1",
          recorded_at: window.__fakeSupabaseStamp(),
        });
      };
    });
    await add(page, { choices: SETUP, performances: [squat(150)] });
    await expect.poll(() => squatMark(page)).toBe(150);
    expect(await remote(page, "performances")).toHaveLength(1);
    expect((await load(page)).performances[0].recorded_at).toBeTruthy();
    expect((await state(page)).unsynced).toEqual([]);
  });

  test("ligne envoyée par un autre onglet pendant la lecture : pas prise pour effacée", async ({
    page,
  }) => {
    await add(page, { choices: SETUP });
    await expect.poll(async () => (await state(page)).unsynced.length).toBe(0);
    await page.evaluate(
      ([key, row]) => {
        let done = false;
        // Les performances viennent d'être lues ; les résultats vont l'être.
        window.__fakeSupabaseFail = {
          get ranking_results() {
            if (done) return undefined;
            done = true;
            const sent = { ...row, recorded_at: window.__fakeSupabaseStamp() };
            const tables = window.__fakeSupabaseTables;
            (tables.ranking_performances ||= []).push({
              ...sent,
              user_id: "member-1",
            });
            const copy = JSON.parse(localStorage.getItem(key));
            copy.performances.push(sent);
            localStorage.setItem(key, JSON.stringify(copy));
            return undefined;
          },
        };
      },
      [KEY, squat(150, { id: uuid(1), noted_at: "2026-12-01T10:00:00.000Z" })],
    );
    await sync(page);
    const { performances } = await load(page);
    expect(performances).toHaveLength(1);
    expect(performances[0].erased).toBeUndefined();
    expect((await state(page)).error).toBe("");
  });

  test("ligne ajoutée pendant un envoi : gardée, puis envoyée", async ({
    page,
  }) => {
    await page.evaluate((row) => {
      let done = false;
      window.__fakeSupabaseBeforeWrite = (table) => {
        if (done || table !== "ranking_choices") return;
        done = true;
        window.LuxaRankingStore.add({ performances: [row] });
      };
    }, squat(150));
    await add(page, { choices: SETUP });
    await expect.poll(() => squatMark(page)).toBe(150);
    expect((await state(page)).unsynced).toEqual([]);
  });

  test("tables absentes : données gardées, autres types synchronisés", async ({
    page,
  }) => {
    await page.addInitScript(() => {
      window.__fakeSupabaseMissing = [
        "ranking_performances",
        "ranking_choices",
        "ranking_results",
      ];
    });
    const warnings = [];
    page.on("console", (message) => {
      if (message.type() === "warning") warnings.push(message.text());
    });
    await open(page);
    await add(page, { performances: [squat(150)] });
    await page.evaluate(() =>
      window.LuxaNutrition?.savePreferences({ allergens: [], diet: "aucun" }),
    );
    await sync(page);
    expect((await state(page)).unsynced).toEqual(["classements"]);
    expect((await state(page)).error).toBe("");
    expect((await load(page)).performances).toHaveLength(1);
    expect(warnings).toEqual([
      expect.stringContaining("Classements non synchronisés"),
    ]);
  });

  test("fonction serveur en panne : faits envoyés, en attente, puis calculés au passage suivant", async ({
    page,
  }) => {
    await page.evaluate(() => {
      window.__validate = window.__fakeFunctions["ranking-validate"];
      window.__fakeFunctions["ranking-validate"] = () => ({
        status: 503,
        code: "unavailable",
      });
    });
    await add(page, { choices: SETUP, performances: [squat(150)] });
    await expect.poll(() => calls(page, "invoke")).toBe(1);
    await sync(page);
    const { performances, results } = await load(page);
    expect(performances[0].recorded_at).toBeTruthy();
    expect(results).toEqual([]);
    // Rien ne manque au compte : ni erreur, ni donnée « non envoyée ».
    const { error, unsynced, lastSync } = await state(page);
    expect({ error, unsynced }).toEqual({ error: "", unsynced: [] });
    expect(lastSync).toBeTruthy();

    await page.evaluate(() => {
      window.__fakeFunctions["ranking-validate"] = window.__validate;
    });
    await sync(page);
    await expect.poll(() => squatMark(page)).toBe(150);
    expect(await calls(page, "upsert", "ranking_performances")).toBe(1);
  });

  test("étape enregistrée mais réponse perdue : le résultat est relu", async ({
    page,
  }) => {
    await page.evaluate(() => {
      const validate = window.__fakeFunctions["ranking-validate"];
      window.__fakeFunctions["ranking-validate"] = () => {
        validate();
        return { status: 503, code: "unavailable" };
      };
    });
    await add(page, { choices: SETUP, performances: [squat(150)] });
    await expect.poll(() => squatMark(page)).toBe(150);
  });

  test("fonction lente : elle ne retarde aucun autre envoi", async ({
    page,
  }) => {
    await page.evaluate(() => {
      const validate = window.__fakeFunctions["ranking-validate"];
      window.__fakeFunctions["ranking-validate"] = async () => {
        await new Promise((resolve) => (window.__release = resolve));
        return validate();
      };
    });
    await add(page, { choices: SETUP, performances: [squat(150)] });
    await expect.poll(() => calls(page, "invoke")).toBe(1);
    // La fonction n'a pas répondu : une nouvelle ligne part quand même.
    await add(page, { performances: [squat(160)] });
    await expect
      .poll(async () => (await remote(page, "performances")).length)
      .toBe(2);
    await expect.poll(async () => (await state(page)).syncing).toBe(false);
    expect(await calls(page, "invoke")).toBe(1);
    // Réponse : un second calcul couvre la ligne arrivée entre-temps.
    await page.evaluate(() => window.__release());
    await expect.poll(() => calls(page, "invoke")).toBe(2);
    await page.evaluate(() => window.__release());
    await expect.poll(() => squatMark(page)).toBe(160);
  });

  test("calcul en plusieurs fois : la fonction est rappelée jusqu'au bout", async ({
    page,
  }) => {
    await page.evaluate(() => {
      const validate = window.__fakeFunctions["ranking-validate"];
      let left = 3;
      window.__fakeFunctions["ranking-validate"] = () => {
        left -= 1;
        return left > 0
          ? { data: { results: [], pending: [], more: true } }
          : validate();
      };
    });
    await add(page, { choices: SETUP, performances: [squat(150)] });
    await expect.poll(() => squatMark(page)).toBe(150);
    expect(await calls(page, "invoke")).toBe(3);
  });

  test("calcul impossible (413) : le membre est prévenu, ses performances restent", async ({
    page,
  }) => {
    await page.evaluate(() => {
      window.__fakeFunctions["ranking-validate"] = () => ({
        status: 413,
        code: "too-many-facts",
      });
    });
    await add(page, { choices: SETUP, performances: [squat(150)] });
    await expect
      .poll(async () => (await state(page)).error)
      .toContain("Tes classements ne peuvent pas être calculés (code 413)");
    expect(await remote(page, "performances")).toHaveLength(1);
  });

  test("nouvelle version du site : un recalcul est demandé une fois", async ({
    page,
  }) => {
    await add(page, { choices: SETUP, performances: [squat(150)] });
    await expect.poll(() => squatMark(page)).toBe(150);
    await expect
      .poll(() =>
        page.evaluate(
          (key) => JSON.parse(localStorage.getItem(key)).validated,
          META,
        ),
      )
      .toBeTruthy();
    const before = await calls(page, "invoke");
    // Appareil validé par l'ancienne version du site.
    await page.evaluate(async (key) => {
      const { version } = await (await fetch("/version.json")).json();
      const meta = JSON.parse(localStorage.getItem(key));
      if (!meta.validated.startsWith(`${version} `))
        throw new Error("version du site absente");
      meta.validated = meta.validated.replace(/^\d+/, "1");
      localStorage.setItem(key, JSON.stringify(meta));
    }, META);
    await sync(page);
    await expect.poll(() => calls(page, "invoke")).toBe(before + 1);
    await sync(page);
    expect(await calls(page, "invoke")).toBe(before + 1);
  });

  test("résultat modifié sur l'appareil : celui du serveur le remplace, rien n'est envoyé", async ({
    page,
  }) => {
    await add(page, { choices: SETUP, performances: [squat(150)] });
    await expect.poll(() => squatMark(page)).toBe(150);
    const official = await remote(page, "results");
    await page.evaluate((key) => {
      const copy = JSON.parse(localStorage.getItem(key));
      copy.results.at(-1).standing.events.squat.mark = 400;
      copy.performances[0].load_kg = 400;
      localStorage.setItem(key, JSON.stringify(copy));
    }, KEY);
    expect(await squatMark(page)).toBe(400);
    await sync(page);
    expect((await load(page)).results).toEqual(official);
    expect((await load(page)).performances[0].load_kg).toBe(150);
    expect(await remote(page, "results")).toEqual(official);
    expect(await calls(page, "upsert", "ranking_results")).toBe(0);
  });

  test("une ligne refusée ne bloque pas les autres, et peut être retirée de l'appareil", async ({
    page,
  }) => {
    await expectSyncErrors(page);
    const wrong = uuid(1);
    await add(page, {
      choices: [
        ...SETUP,
        // Désigne la ligne refusée : refusée aussi (clé étrangère).
        choice("confirmation", {}, { performance_id: wrong }),
      ],
      performances: [squat(150), squat(100.3, { id: wrong }), squat(140)],
    });
    await expect
      .poll(async () => (await state(page)).error)
      .toContain("classements : 2 lignes refusées par le serveur");
    await expect.poll(() => squatMark(page)).toBe(150);
    expect(await remote(page, "performances")).toHaveLength(2);
    expect(await remote(page, "choices")).toHaveLength(2);
    const { performances, choices } = await load(page);
    const refusals = [...performances, ...choices]
      .filter((row) => row.refused)
      .map((row) => row.refused);
    expect(refusals).toEqual(["23514", "23503"]);
    const facts = await page.evaluate(() => window.LuxaRankingStore.facts());
    expect(facts.performances).toHaveLength(2);
    expect(facts.choices).toHaveLength(2);
    expect((await state(page)).unsynced).toEqual(["classements"]);

    // Une ligne reçue par le compte ne s'enlève pas ainsi.
    const [received] = facts.performances;
    const discard = (id) =>
      page.evaluate((value) => window.LuxaRankingStore.discard(value), id);
    expect(await discard(received.id)).toBe(false);
    expect(await discard(wrong)).toBe(true);
    await sync(page);
    const { error, unsynced } = await state(page);
    expect({ error, unsynced }).toEqual({ error: "", unsynced: [] });
    expect((await load(page)).performances).toHaveLength(2);
    expect((await load(page)).choices).toHaveLength(2);
  });

  test("plus de 1 000 lignes : toutes lues et envoyées", async ({ page }) => {
    // Le calcul de 1 900 performances n'est pas l'objet de ce test.
    await page.evaluate(() => {
      window.__fakeFunctions["ranking-validate"] = () => ({
        data: { results: [], pending: [], more: false },
      });
    });
    const rows = (first, count) =>
      Array.from({ length: count }, (_, index) =>
        squat(100, { id: uuid(first + index) }),
      );
    // 800 lignes d'un autre appareil, 1 100 d'ici.
    await page.evaluate(
      (list) => {
        // Le serveur peut renvoyer moins de lignes par lecture que demandé.
        window.__fakeSupabaseMaxRows = 700;
        window.__fakeSupabaseTables.ranking_performances = list.map((row) => ({
          ...row,
          user_id: "member-1",
          noted_at: "2026-12-01T10:00:00+00:00",
          recorded_at: window.__fakeSupabaseStamp(),
        }));
      },
      rows(1, 800),
    );
    await add(page, { performances: rows(5000, 1100) });
    await sync(page);
    expect(await remote(page, "performances")).toHaveLength(1900);
    await sync(page);
    const { performances } = await load(page);
    expect(performances).toHaveLength(1900);
    expect(performances.every((row) => row.recorded_at && !row.erased)).toBe(
      true,
    );
    expect((await state(page)).unsynced).toEqual([]);
  });

  test("limite de lignes atteinte : le membre est prévenu, le reste est calculé et synchronisé", async ({
    page,
  }) => {
    await expectSyncErrors(page);
    await page.evaluate(() => (window.__fakeSupabaseRankingLimit = 3));
    await add(page, { choices: SETUP, performances: [squat(150)] });
    await expect.poll(() => squatMark(page)).toBe(150);
    // Reçu par le compte, mais pas encore calculé quand la limite est atteinte.
    await page.evaluate(() => (window.__fakeSupabaseRankingLimit = 4));
    const before = await calls(page, "invoke");
    await add(page, {
      choices: [
        choice("target", { event: "squat" }, { discipline: "strength" }),
      ],
      performances: [squat(160), squat(170)],
    });
    await expect
      .poll(async () => (await state(page)).error)
      .toContain(
        "ton compte a atteint sa limite de 2 000 performances et choix",
      );
    await expect.poll(() => calls(page, "invoke")).toBeGreaterThan(before);
    expect(await remote(page, "performances")).toHaveLength(1);
    expect(await remote(page, "choices")).toHaveLength(3);

    // Rien n'est perdu sur l'appareil, et une seule requête est refaite.
    const waiting = (await load(page)).performances.filter(
      (row) => !row.recorded_at && !row.refused,
    );
    expect(waiting).toHaveLength(2);
    const sent = await calls(page, "upsert", "ranking_performances");
    await sync(page);
    expect(await calls(page, "upsert", "ranking_performances")).toBe(sent + 1);
    const { unsynced } = await state(page);
    expect(unsynced).toEqual(["classements"]);

    // De la place, par exemple après un effacement : tout repart.
    await page.evaluate(() => (window.__fakeSupabaseRankingLimit = 0));
    await sync(page);
    await expect.poll(() => squatMark(page)).toBe(170);
    expect((await state(page)).error).toBe("");
  });

  test("effacées sur un autre appareil : jamais renvoyées, exclues du calcul, signalées, parties à la déconnexion", async ({
    page,
  }) => {
    await expectSyncErrors(page);
    await add(page, { choices: SETUP, performances: [squat(150)] });
    await expect.poll(() => squatMark(page)).toBe(150);
    await page.evaluate(() => {
      for (const part of ["performances", "choices", "results"])
        window.__fakeSupabaseTables[`ranking_${part}`] = [];
    });
    await sync(page);
    expect((await state(page)).error).toContain(
      "classements : effacés du compte depuis un autre appareil",
    );
    const { performances, results } = await load(page);
    expect(performances[0].erased).toBe(true);
    expect(results).toEqual([]);
    expect(await page.evaluate(() => window.LuxaRankingStore.facts())).toEqual({
      performances: [],
      choices: [],
    });

    // Une nouvelle performance part ; les lignes effacées, jamais.
    await add(page, { choices: SETUP, performances: [squat(110)] });
    await expect.poll(() => squatMark(page)).toBe(110);
    expect(await remote(page, "performances")).toHaveLength(1);
    // Rien n'attend : la déconnexion ne demande pas de confirmation.
    await page.evaluate(() => window.LuxaAccount.signOut());
    expect(await local(page)).toBeNull();
  });

  test("déconnexion : copie effacée, confirmation si une ligne attend", async ({
    page,
  }) => {
    await expectSyncErrors(page);
    await cut(page, OFFLINE);
    await add(page, { performances: [squat(150)] });
    const leave = (options) =>
      page.evaluate(
        (value) =>
          window.LuxaAccount.signOut(value).then(
            () => null,
            (error) => error.unsynced,
          ),
        options,
      );
    expect(await leave()).toEqual(["classements"]);
    expect((await load(page)).performances).toHaveLength(1);
    expect(await leave({ force: true })).toBeNull();
    expect(await local(page)).toBeNull();
    // Sans session : rien à lire, rien à enregistrer.
    expect(await load(page)).toEqual({
      outdated: false,
      performances: [],
      choices: [],
      results: [],
    });
    await expect(add(page, { performances: [squat(150)] })).rejects.toThrow(
      "Connecte-toi",
    );
    expect(await local(page)).toBeNull();
  });

  test("copie d'un autre membre : jamais lue ni envoyée, puis effacée", async ({
    page,
  }) => {
    // Déconnexion depuis un ancien onglet : il a tout effacé, sauf cette clé.
    const leaveCopy = () =>
      page.evaluate(
        ([key, meta, row]) => {
          localStorage.removeItem(meta);
          const copy = { format: 1, owner: "member-2", performances: [row] };
          localStorage.setItem(key, JSON.stringify(copy));
        },
        [
          KEY,
          META,
          squat(150, { id: uuid(1), noted_at: "2026-12-01T10:00:00.000Z" }),
        ],
      );
    await leaveCopy();
    expect((await load(page)).performances).toEqual([]);
    await sync(page);
    expect(await local(page)).toMatchObject({
      owner: "member-1",
      performances: [],
    });
    // À la connexion, puis sans session.
    await leaveCopy();
    await open(page);
    expect(await local(page)).toBeNull();
    expect(await remote(page, "performances")).toEqual([]);
    await page.evaluate(() => window.LuxaAccount.signOut());
    await leaveCopy();
    await page.reload();
    await expect.poll(async () => (await state(page)).ready).toBe(true);
    expect(await local(page)).toBeNull();
  });

  test("session expirée : la copie reste si une ligne attend, pour ce compte", async ({
    page,
  }) => {
    await expectSyncErrors(page);
    await add(page, { choices: SETUP });
    await expect
      .poll(async () => (await remote(page, "choices")).length)
      .toBe(2);
    await cut(page, OFFLINE);
    await add(page, { performances: [squat(150)] });
    await page.evaluate(() =>
      window.supabase.createClient("", "").auth.signOut(),
    );
    await expect.poll(async () => (await state(page)).user).toBeNull();
    expect((await local(page)).performances).toHaveLength(1);
    // Même membre : tout part.
    await page.evaluate(() => {
      window.__fakeSupabaseFail = {};
      window.__fakeSupabaseAccounts = {
        "membre@luxa.test": { id: "member-1", email: "membre@luxa.test" },
      };
      return window.LuxaAccount.signIn({ email: "membre@luxa.test" });
    });
    await expect.poll(() => squatMark(page)).toBe(150);
  });

  test("changement de compte pendant une lecture : rien ne passe à l'autre membre", async ({
    page,
  }) => {
    await add(page, { choices: SETUP, performances: [squat(150)] });
    await expect.poll(() => squatMark(page)).toBe(150);
    await page.evaluate(() => {
      window.__fakeSupabaseAccounts = {
        "autre@luxa.test": { id: "member-2", email: "autre@luxa.test" },
      };
      window.__fakeSupabaseBeforeAnswer = (table) =>
        table === "ranking_results" && !window.__answer
          ? new Promise((resolve) => (window.__answer = resolve))
          : undefined;
      window.LuxaAccount.syncNow();
    });
    await page.waitForFunction(() => window.__answer);
    // Session fermée dans un autre onglet, puis un autre membre se connecte.
    await page.evaluate(() =>
      window.supabase.createClient("", "").auth.signOut(),
    );
    await expect.poll(async () => (await state(page)).user).toBeNull();
    await page.evaluate(() =>
      window.LuxaAccount.signIn({ email: "autre@luxa.test" }),
    );
    await expect
      .poll(async () => (await state(page)).user?.id)
      .toBe("member-2");
    await page.evaluate(() => window.__answer());
    // Une erreur écrite dans la console ferait échouer le test (fixture).
    await expect
      .poll(async () => Boolean((await state(page)).lastSync))
      .toBe(true);
    expect((await state(page)).error).toBe("");
    expect(await local(page)).toBeNull();
    const owners = (await remote(page, "performances")).map(
      (row) => row.user_id,
    );
    expect(owners).toEqual(["member-1"]);
  });

  test("« Effacer mes données en ligne » vide les trois tables ; un échec est signalé", async ({
    page,
  }) => {
    await add(page, { choices: SETUP, performances: [squat(150)] });
    await expect.poll(() => squatMark(page)).toBe(150);
    const erase = () =>
      page.evaluate(() =>
        window.LuxaAccount.deleteRemoteData().then(
          () => null,
          ({ kept, partial }) => ({ kept, partial }),
        ),
      );
    await cut(page, { erase_my_rankings: "Failed to fetch" });
    expect(await erase()).toEqual({ kept: ["classements"], partial: true });
    expect((await load(page)).performances).toHaveLength(1);

    // Fonction SQL absente mais tables présentes : rien n'est annoncé effacé.
    await page.evaluate(() => {
      window.__fakeSupabaseFail = {};
      window.__fakeSupabaseMissing = ["erase_my_rankings"];
    });
    expect((await erase()).kept).toEqual(["classements"]);

    await page.evaluate(() => (window.__fakeSupabaseMissing = []));
    expect(await erase()).toBeNull();
    for (const part of ["performances", "choices", "results"])
      expect(await remote(page, part)).toEqual([]);
    expect(await local(page)).toBeNull();
  });

  test("« Supprimer mon compte » emporte les classements, en ligne et sur l'appareil", async ({
    page,
  }) => {
    await add(page, { choices: SETUP, performances: [squat(150)] });
    await expect.poll(() => squatMark(page)).toBe(150);
    await page.evaluate(() => {
      window.__fakeSupabaseDeleteAccount = true;
      return window.LuxaAccount.deleteAccount();
    });
    for (const part of ["performances", "choices", "results"])
      expect(await remote(page, part)).toEqual([]);
    expect(await local(page)).toBeNull();
  });

  test("copie d'une version plus récente du site : rien n'est réécrit ni envoyé", async ({
    page,
  }) => {
    await expectSyncErrors(page);
    const newer = {
      format: 2,
      owner: "member-1",
      performances: [{ id: uuid(1), other: true }],
      choices: [],
      results: [],
    };
    await page.evaluate(
      ([key, copy]) => localStorage.setItem(key, JSON.stringify(copy)),
      [KEY, newer],
    );
    expect((await load(page)).outdated).toBe(true);
    await expect(add(page, { performances: [squat(150)] })).rejects.toThrow(
      "actualise la page",
    );
    await sync(page);
    expect((await state(page)).error).toContain("recharge la page");
    expect(await local(page)).toEqual(newer);
    expect(await calls(page, "upsert", "ranking_performances")).toBe(0);
  });

  test("ligne illisible : ignorée, conservée, jamais envoyée ; copie illisible : remplacée", async ({
    page,
  }) => {
    await add(page, { choices: SETUP, performances: [squat(150)] });
    await expect.poll(() => squatMark(page)).toBe(150);
    await page.evaluate((key) => {
      const copy = JSON.parse(localStorage.getItem(key));
      copy.performances.push(null, "texte", 12);
      copy.results.push({ position: 1 });
      localStorage.setItem(key, JSON.stringify(copy));
    }, KEY);
    expect((await load(page)).performances).toHaveLength(1);
    expect(await squatMark(page)).toBe(150);
    await sync(page);
    expect((await local(page)).performances.slice(1)).toEqual([
      null,
      "texte",
      12,
    ]);
    expect((await state(page)).error).toBe("");
    expect(await remote(page, "performances")).toHaveLength(1);

    await page.evaluate((key) => localStorage.setItem(key, "{cassé"), KEY);
    expect((await load(page)).performances).toEqual([]);
    await sync(page);
    expect((await load(page)).performances).toHaveLength(1);
    expect(await squatMark(page)).toBe(150);
  });

  test("deux gestes dans la même milliseconde restent deux gestes", async ({
    page,
  }) => {
    const instants = await page.evaluate(
      (rows) => {
        Date.now = () => 1766400000000;
        return rows.map(
          (row) =>
            window.LuxaRankingStore.add({ performances: [row] }).performances[0]
              .noted_at,
        );
      },
      [squat(100), squat(110)],
    );
    expect(new Set(instants).size).toBe(2);
  });

  test("corriger à partir d'une ligne reçue : nouvelle ligne à envoyer, l'ancienne intacte", async ({
    page,
  }) => {
    await add(page, { choices: SETUP, performances: [squat(150)] });
    await expect.poll(() => squatMark(page)).toBe(150);
    const [received] = (await load(page)).performances;
    // Même identifiant : refusé, rien n'est écrit.
    await expect(
      add(page, { performances: [{ ...received, load_kg: 155 }] }),
    ).rejects.toThrow("identifiant déjà utilisé");
    expect((await load(page)).performances).toEqual([received]);

    const { performances } = await add(page, {
      performances: [{ ...received, id: undefined, load_kg: 145 }],
      choices: [choice("withdrawal", {}, { performance_id: received.id })],
    });
    expect(performances[0].recorded_at).toBeUndefined();
    await expect.poll(() => squatMark(page)).toBe(145);
    expect((await remote(page, "performances"))[0].load_kg).toBe(150);
  });
});

test.describe("Classements : page qui ne les utilise pas", () => {
  test("aucune requête, sauf pour envoyer ce qui attend", async ({ page }) => {
    await open(page);
    const requests = () =>
      page.evaluate(
        () =>
          window.__fakeSupabaseCalls.filter((call) =>
            JSON.stringify(call).includes("ranking"),
          ).length,
      );
    expect(await requests()).toBe(0);
    expect(await local(page)).toBeNull();

    // Performance ajoutée hors ligne sur la page des classements.
    await page.evaluate(
      ([key, metaKey, row]) => {
        const copy = { format: 1, owner: "member-1", performances: [row] };
        localStorage.setItem(key, JSON.stringify(copy));
        const meta = JSON.parse(localStorage.getItem(metaKey));
        meta.dirty = { ...meta.dirty, rankings: true };
        localStorage.setItem(metaKey, JSON.stringify(meta));
      },
      [
        KEY,
        META,
        squat(150, { id: uuid(1), noted_at: "2026-12-01T10:00:00.000Z" }),
      ],
    );
    await open(page, "/index.html");
    await expect
      .poll(async () => (await remote(page, "performances")).length)
      .toBe(1);
    expect((await state(page)).unsynced).toEqual([]);
  });

  test("classements pas installés : « Effacer mes données en ligne » aboutit", async ({
    page,
  }) => {
    await page.addInitScript(() => {
      window.__fakeSupabaseMissing = [
        "erase_my_rankings",
        "ranking_performances",
        "ranking_choices",
        "ranking_results",
      ];
    });
    await open(page);
    const failure = await page.evaluate(() =>
      window.LuxaAccount.deleteRemoteData().then(
        () => null,
        (error) => error.kept,
      ),
    );
    expect(failure).toBeNull();
  });
});
