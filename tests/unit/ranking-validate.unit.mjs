// Validation des classements par le serveur, face à un faux Supabase en mémoire.
// Le vrai parcours (Auth, API, base, environnement des fonctions) est testé par
// docs/superpowers/specs/2026-12-21-classements/k5a/test-supabase.mjs.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import {
  createHandler,
  keyFrom,
  nextSteps,
} from "../../supabase/functions/ranking-validate/handler.js";
import {
  category,
  choice,
  distances,
  Engine,
  lift,
  Reference,
  run,
  version,
  withdrawal,
} from "./ranking-helpers.mjs";

const MEMBER = "11111111-1111-4111-8111-111111111111";
const TOKEN = "jeton-du-membre";
const URL_ = "https://projet.example.test";
const TABLES = ["ranking_results", "ranking_choices", "ranking_performances"];

const json = (status, body, headers) =>
  new Response(JSON.stringify(body), { status, headers });

// Faux Supabase : mêmes adresses, mêmes codes et même pagination que le vrai.
// before(nom) est appelé avant chaque réponse et peut la remplacer.
function server({ performances = [], choices = [], maxRows = 1000 } = {}) {
  const db = {
    ranking_performances: performances,
    ranking_choices: choices,
    ranking_results: [],
  };
  const state = { db, calls: [], logs: [], before: () => {} };
  const byKey = (a, b) =>
    a.discipline === b.discipline
      ? a.position - b.position
      : a.discipline < b.discipline
        ? -1
        : 1;

  function select(table, query) {
    assert.equal(query.get("user_id"), `eq.${MEMBER}`);
    let rows = [...db[table]];
    if (table === "ranking_results") {
      assert.equal(query.get("order"), "discipline,position");
      rows.sort(byKey);
      const wanted = [
        ...(query.get("or") ?? "").matchAll(
          /discipline\.eq\.(\w+),position\.gte\.(\d+)/g,
        ),
      ];
      if (wanted.length)
        rows = rows.filter((row) =>
          wanted.some(
            ([, discipline, position]) =>
              row.discipline === discipline && row.position >= position,
          ),
        );
    } else {
      assert.equal(query.get("order"), "id");
      rows.sort((a, b) => (a.id < b.id ? -1 : 1));
      const after = query.get("id")?.replace("gt.", "");
      if (after) rows = rows.filter((row) => row.id > after);
    }
    const start = Number(query.get("offset") ?? 0);
    if (start && start >= rows.length)
      return json(416, { code: "PGRST103" }, { "Content-Range": "*/0" });
    const page = rows.slice(
      start,
      start + Math.min(maxRows, Number(query.get("limit"))),
    );
    return json(200, page, { "Content-Range": `x/${rows.length}` });
  }

  function save({ member, steps }) {
    assert.equal(member, MEMBER);
    const taken = new Set(
      db.ranking_results.map((row) => `${row.discipline} ${row.position}`),
    );
    if (steps.some((step) => taken.has(`${step.discipline} ${step.position}`)))
      return json(409, { code: "23505", message: "duplicate key" });
    const ids = new Set(
      [...db.ranking_performances, ...db.ranking_choices].map((row) => row.id),
    );
    if (steps.some((step) => step.covers.some((id) => !ids.has(id))))
      return json(400, { code: "P0001", message: "luxa-ranking-stale" });
    db.ranking_results.push(
      ...steps.map((step) => ({ ...step, user_id: MEMBER, computed_at: "T" })),
    );
    return new Response(null, { status: 204 });
  }

  state.fetch = async (address, options) => {
    const { origin, pathname, searchParams } = new URL(address);
    assert.equal(origin, URL_);
    const name = pathname.split("/").pop();
    state.calls.push({ name, ...options });
    const replaced = await state.before(name);
    if (replaced) return replaced;
    if (name === "user")
      return options.headers.Authorization === `Bearer ${TOKEN}`
        ? json(200, { id: MEMBER, email: "prive@example.test" })
        : json(403, { error_code: "bad_jwt" });
    if (name === "save_ranking_results") return save(JSON.parse(options.body));
    assert.ok(TABLES.includes(name), name);
    return select(name, searchParams);
  };

  const create = (options) =>
    createHandler({
      engine: Engine,
      states: Reference.STATES,
      url: URL_,
      publicKey: "sb_publishable_x",
      secretKey: "sb_secret_x",
      fetch: state.fetch,
      log: (entry) => state.logs.push(entry),
      pause: async () => {},
      ...options,
    });
  state.call = async ({ token = TOKEN, options, ...init } = {}) => {
    const response = await create(options)(
      new Request(`${URL_}/functions/v1/ranking-validate`, {
        method: "POST",
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        ...init,
      }),
    );
    const text = await response.text();
    return {
      status: response.status,
      headers: response.headers,
      body: text && JSON.parse(text),
    };
  };
  state.count = (name) => state.calls.filter((c) => c.name === name).length;
  return state;
}

const member = (loads = [100, 120]) => ({
  choices: [category("homme"), version("strength-1")],
  performances: loads.map((load) => lift("squat", load)),
});

// ---------- Requête et identité ----------

test("sans jeton, jeton refusé ou authentification en panne : aucune lecture", async () => {
  const luxa = server(member());
  assert.equal((await luxa.call({ token: null })).status, 401);
  assert.equal(luxa.calls.length, 0);
  assert.equal((await luxa.call({ token: "faux" })).status, 401);
  assert.deepEqual(luxa.logs, []);
  for (const [answer, status] of [
    [json(500, {}), 503],
    [json(429, {}), 503],
    [json(200, {}), 503],
    [json(401, { message: "Invalid API key" }), 401],
  ]) {
    luxa.before = () => answer;
    assert.equal((await luxa.call()).status, status);
  }
  luxa.before = () => {
    throw new TypeError("réseau");
  };
  assert.equal((await luxa.call()).status, 503);
  assert.equal(luxa.logs.length, 5);
  assert.deepEqual([...new Set(luxa.calls.map((c) => c.name))], ["user"]);
});

test("méthodes, origine et en-têtes du site", async () => {
  const luxa = server();
  const preflight = await luxa.call({ method: "OPTIONS", token: null });
  assert.equal(preflight.status, 204);
  const allowed = preflight.headers
    .get("access-control-allow-headers")
    .split(", ");
  for (const name of [
    "authorization",
    "apikey",
    "content-type",
    "x-client-info",
    "x-luxa-client",
    "x-region",
  ])
    assert.ok(allowed.includes(name), name);
  const get = await luxa.call({ method: "GET" });
  assert.equal(get.status, 405);
  assert.equal(luxa.calls.length, 0);
  const refused = await luxa.call({ token: null });
  assert.equal(refused.headers.get("access-control-allow-origin"), "*");
  assert.equal(refused.headers.get("cache-control"), "no-store");
});

test("corps de la requête jamais lu", async () => {
  const luxa = server(member());
  let read = false;
  const body = new ReadableStream(
    {
      pull() {
        read = true;
      },
    },
    { highWaterMark: 0 },
  );
  assert.equal((await luxa.call({ body, duplex: "half" })).status, 200);
  assert.equal(read, false);
});

test("clés : lectures avec les droits du membre, écriture avec la clé privilégiée", async () => {
  for (const secretKey of ["sb_secret_x", "eyJ.ancienne.cle"]) {
    const luxa = server(member());
    const { body } = await luxa.call({ options: { secretKey } });
    assert.equal(body.results.length, 2);
    for (const { name, headers } of luxa.calls) {
      const isSave = name === "save_ranking_results";
      assert.equal(headers.apikey, isSave ? secretKey : "sb_publishable_x");
      assert.equal(
        headers.Authorization,
        !isSave
          ? `Bearer ${TOKEN}`
          : secretKey.startsWith("sb_")
            ? undefined
            : `Bearer ${secretKey}`,
      );
    }
    assert.ok(!JSON.stringify([body, luxa.logs]).includes(secretKey));
  }
  assert.equal(keyFrom('{"default":"nouvelle"}', "ancienne"), "nouvelle");
  assert.equal(keyFrom("{}", "ancienne"), "ancienne");
  assert.equal(keyFrom(undefined, "ancienne"), "ancienne");
  assert.throws(() => createHandler({ url: URL_, publicKey: "x", states: {} }));
});

// ---------- Calcul ----------

test("mêmes étapes que le moteur, puis plus rien à écrire", async () => {
  const facts = member([100, 120, 90]);
  const luxa = server(facts);
  const { body } = await luxa.call();
  const expected = Engine.steps(facts).steps;
  assert.deepEqual(
    body.results.map(({ user_id, computed_at, ...step }) => {
      assert.deepEqual([user_id, computed_at], [MEMBER, "T"]);
      return step;
    }),
    JSON.parse(JSON.stringify(expected)),
  );
  assert.equal(body.engine, Engine.ENGINE);
  assert.equal(body.versions["strength-1"], "candidate");
  assert.deepEqual([body.pending, body.more], [[], false]);
  const again = await luxa.call();
  assert.deepEqual(again.body.results, []);
  assert.equal(luxa.count("save_ranking_results"), 1);
});

test("calcul en plusieurs appels : identique à un calcul en une fois", () => {
  const performances = Array.from({ length: 330 }, (_, index) =>
    index % 2
      ? lift(["squat", "bench", "deadlift"][index % 3], 60 + (index % 50))
      : run(["fiveKm", "tenKm"][index % 4 ? 1 : 0], 1500 + index),
  );
  // Un geste de deux lignes : ne doit jamais être coupé.
  performances[301].noted_at = performances[300].noted_at;
  const facts = {
    performances,
    choices: [
      category("homme"),
      distances(["fiveKm", "tenKm"]),
      version("strength-1"),
      version("running-1"),
      withdrawal(performances[7]),
    ],
  };
  // Les choix sont arrivés avant les performances.
  facts.choices.forEach((row, index) => {
    row.recorded_at = row.noted_at = `2025-12-31T00:00:0${index}.000Z`;
  });
  const official = [];
  let calls = 0;
  for (let more = true; more; calls++) {
    const next = nextSteps(Engine, { ...facts, official });
    assert.ok(next.steps.length || !next.more, "aucun progrès");
    official.push(...next.steps);
    more = next.more;
  }
  assert.ok(calls > 1, "un seul lot : le découpage n'est pas testé");
  const order = (a, b) =>
    a.discipline < b.discipline
      ? -1
      : a.discipline > b.discipline
        ? 1
        : a.position - b.position;
  assert.deepEqual(official.sort(order), Engine.steps(facts).steps.sort(order));
});

test("faits sans effet : ils ne cachent pas les suivants", () => {
  const choices = [category("homme"), version("strength-1")];
  // Assez de lignes pour que les objectifs remplissent toute la première part.
  const goals = Array.from({ length: 300 }, () => choice("target", {}));
  const { steps } = nextSteps(Engine, {
    choices: [...choices, ...goals],
    performances: Array.from({ length: 400 }, () => lift("squat", 120)),
    official: [],
  });
  assert.ok(steps.length > 0);
});

test("discipline sans version : calcul court, les autres avancent", () => {
  const facts = {
    choices: [category("homme"), version("strength-1")],
    performances: [
      ...Array.from({ length: 700 }, () => run("marathon", 12000)),
      lift("squat", 120),
    ],
    official: [],
  };
  // Le moteur seul mettrait plusieurs minutes : compter le travail demandé.
  let received = 0;
  const engine = {
    ...Engine,
    steps(given, official) {
      received += given.performances.length;
      return Engine.steps(given, official);
    },
  };
  const { steps, pending } = nextSteps(engine, facts);
  assert.deepEqual(
    steps.map((step) => step.discipline),
    ["strength"],
  );
  assert.deepEqual(pending, [{ discipline: "running", reason: "no-version" }]);
  assert.ok(received < 10, `${received} performances données au moteur`);
});

test("la base n'accepte pas plus de lignes que la fonction n'en calcule", () => {
  const read = (path) =>
    readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");
  const [, accepted] = /user_id = member\.user_id\) > (\d+)\n/.exec(
    read("docs/superpowers/specs/2026-12-21-classements/k4/classements.sql"),
  );
  const [, computed] = /const MAX_FACTS = (\d+);/.exec(
    read("supabase/functions/ranking-validate/handler.js"),
  );
  assert.equal(accepted, computed);
});

test("version choisie après les performances : même résultat, ou refus clair", () => {
  const facts = (count) => ({
    choices: [category("homme")],
    performances: Array.from({ length: count }, (_, i) =>
      lift("squat", 60 + i / 2),
    ),
  });
  const few = facts(30);
  few.choices.push(version("strength-1"));
  few.performances.push(lift("bench", 90));
  assert.deepEqual(
    nextSteps(Engine, { ...few, official: [] }).steps,
    Engine.steps(few).steps,
  );
  const many = facts(601);
  many.choices.push(version("strength-1"));
  assert.throws(() => nextSteps(Engine, { ...many, official: [] }), {
    message: "too-many-facts",
  });
});

test("choix manquant ou version inconnue : en attente, rien n'est écrit", async () => {
  const [, chosen] = member().choices;
  for (const [choices, reason] of [
    [[chosen], "no-category"],
    [[category("homme")], "no-version"],
    [
      [
        category("homme"),
        { ...chosen, value: { version: "strength-99", state: "candidate" } },
      ],
      "unknown-version",
    ],
  ]) {
    const luxa = server({ choices, performances: [lift("squat", 100)] });
    const { status, body } = await luxa.call();
    assert.equal(status, 200);
    assert.deepEqual(body.pending, [{ discipline: "strength", reason }]);
    assert.equal(luxa.count("save_ranking_results"), 0);
  }
});

test("erreur du moteur : rien n'est écrit, rien de personnel dans les journaux", async () => {
  const luxa = server(member([123.5]));
  const engine = {
    ...Engine,
    steps() {
      throw new RangeError("charge 123.5 refusée");
    },
  };
  const { status, body } = await luxa.call({ options: { engine } });
  assert.deepEqual([status, body], [500, { error: "engine-error" }]);
  assert.equal(luxa.count("save_ranking_results"), 0);
  assert.deepEqual(luxa.logs, [
    {
      function: "ranking-validate",
      step: "engine",
      code: "RangeError",
      place: null,
    },
  ]);
});

// ---------- Lecture ----------

test("pages plus courtes que demandé : tout est lu", async () => {
  const facts = member(Array.from({ length: 23 }, (_, i) => 80 + i));
  const luxa = server({ ...facts, maxRows: 5 });
  const { body } = await luxa.call();
  assert.equal(body.results.length, 23);
  assert.deepEqual((await luxa.call()).body.results, []);
});

test("fait ajouté ou calcul d'un autre appel pendant la lecture", async () => {
  // L'autre appel écrit juste après chaque lecture possible.
  for (const moment of TABLES) {
    const facts = member([100]);
    const luxa = server(facts);
    let done = false;
    luxa.before = (name) => {
      if (done || name !== moment) return;
      done = true;
      facts.performances.push(lift("squat", 130));
      const { steps } = Engine.steps(facts, luxa.db.ranking_results);
      luxa.db.ranking_results.push(
        ...steps.map((step) => ({ ...step, user_id: MEMBER })),
      );
    };
    assert.equal((await luxa.call()).status, 200, moment);
    assert.deepEqual(
      luxa.db.ranking_results.map((row) => row.position),
      [1, 2],
      moment,
    );
  }
});

test("effacement pendant le calcul : aucun résultat ne réapparaît", async () => {
  const names = [...TABLES, "save_ranking_results"];
  // Une étape par page : l'effacement tombe aussi entre deux pages.
  for (const [moment, turn] of [
    ...names.map((name) => [name, 1]),
    ["ranking_results", 2],
  ]) {
    const luxa = server({ ...member([100, 110, 120]), maxRows: 1 });
    assert.equal((await luxa.call()).status, 200);
    luxa.db.ranking_performances.push(lift("squat", 130));
    let seen = 0;
    luxa.before = (name) => {
      if (name !== moment || ++seen !== turn) return;
      TABLES.forEach((table) => (luxa.db[table].length = 0));
    };
    const { status, body } = await luxa.call();
    assert.deepEqual([status, body.results], [200, []], moment);
    assert.deepEqual(luxa.db.ranking_results, [], moment);
  }
});

test("effacement puis nouveau départ pendant la lecture : pas de mélange", async () => {
  const luxa = server(member([200]));
  assert.equal((await luxa.call()).status, 200);
  let done = false;
  luxa.before = (name) => {
    if (done || name !== "ranking_choices") return;
    done = true;
    // Un autre appareil efface tout, recommence, et son calcul est enregistré.
    TABLES.forEach((table) => (luxa.db[table].length = 0));
    const { choices, performances } = member([100]);
    luxa.db.ranking_choices.push(...choices);
    luxa.db.ranking_performances.push(...performances);
    const { steps } = Engine.steps({ choices, performances });
    luxa.db.ranking_results.push(...steps);
    luxa.db.ranking_performances.push(lift("squat", 90));
  };
  assert.equal((await luxa.call()).status, 200);
  assert.equal(luxa.db.ranking_results.length, 2);
  assert.deepEqual(
    luxa.db.ranking_results[1].standing,
    JSON.parse(
      JSON.stringify(
        Engine.standing(
          {
            choices: luxa.db.ranking_choices,
            performances: luxa.db.ranking_performances,
          },
          { discipline: "strength" },
        ),
      ),
    ),
  );
});

test("conflits répétés : trois essais, puis réponse « occupé »", async () => {
  for (const answer of [
    { code: "23505" },
    { code: "P0001", message: "luxa-ranking-stale" },
  ]) {
    const luxa = server(member());
    let refusals = 0;
    luxa.before = (name) =>
      name === "save_ranking_results" && refusals++ < 2 && json(400, answer);
    assert.equal((await luxa.call()).status, 200);
    assert.equal(luxa.count("save_ranking_results"), 3);

    const busy = server(member());
    busy.before = (name) =>
      name === "save_ranking_results" && json(400, answer);
    const { status, body } = await busy.call();
    assert.deepEqual([status, body], [409, { error: "busy" }]);
    assert.equal(busy.count("save_ranking_results"), 3);
  }
});

test("panne de la base : réponse 503, journal sans donnée personnelle", async () => {
  for (const name of [...TABLES, "save_ranking_results"]) {
    const luxa = server(member([123.5]));
    luxa.before = (called) =>
      called === name &&
      json(500, {
        code: "XX000",
        message: `${MEMBER} ${TOKEN}`,
        details: "Failing row contains (28, 80, 123.5)",
      });
    const { status, body } = await luxa.call();
    assert.deepEqual([status, body], [503, { error: "unavailable" }], name);
    assert.deepEqual(luxa.logs, [
      {
        function: "ranking-validate",
        step: name === "save_ranking_results" ? "save" : name,
        status: 500,
        code: "XX000",
      },
    ]);
    // Une erreur dont le code n'en est pas un ne sort pas non plus.
    luxa.logs.length = 0;
    luxa.before = (called) =>
      called === name && json(500, { code: `poids 80 ${TOKEN}` });
    await luxa.call();
    assert.equal(luxa.logs[0].code, null);
  }
  // Une page vide alors qu'il reste des lignes ne doit pas tourner sans fin.
  const luxa = server(member());
  luxa.before = (name) =>
    name === "ranking_choices" && json(200, [], { "Content-Range": "*/5" });
  assert.equal((await luxa.call()).status, 409);
});

test("même identifiant deux fois, ou trop de lignes : refus clair, rien n'est écrit", async () => {
  const facts = member();
  facts.choices.push({
    ...withdrawal(facts.performances[0]),
    id: facts.performances[0].id,
  });
  const luxa = server(facts);
  const twice = await luxa.call();
  assert.deepEqual(
    [twice.status, twice.body],
    [422, { error: "duplicate-id" }],
  );
  assert.equal(luxa.count("save_ranking_results"), 0);

  const { choices } = member();
  const row = lift("squat", 100);
  const big = server({
    choices,
    performances: Array.from({ length: 1999 }, () => ({
      ...row,
      id: randomUUID(),
    })),
  });
  const refused = await big.call();
  assert.deepEqual(
    [refused.status, refused.body],
    [413, { error: "too-many-facts" }],
  );
  assert.equal(big.count("save_ranking_results"), 0);
});

// ---------- Fichier d'entrée ----------

// Dans Deno, ce fichier est exécuté pour de vrai par test-supabase.mjs.
const inDeno = "Deno" in globalThis;
test(
  "fichier d'entrée : scripts du site et clés de Supabase",
  { skip: inDeno },
  async () => {
    const luxa = server(member());
    const variables = {
      SUPABASE_URL: URL_,
      SUPABASE_PUBLISHABLE_KEYS: '{"default":"sb_publishable_x"}',
      SUPABASE_SECRET_KEYS: '{"default":"sb_secret_x"}',
    };
    let handler;
    const { fetch } = globalThis;
    globalThis.Deno = {
      env: { get: (name) => variables[name] },
      serve: (value) => (handler = value),
    };
    globalThis.fetch = luxa.fetch;
    try {
      await import("../../supabase/functions/ranking-validate/index.ts");
    } finally {
      delete globalThis.Deno;
      globalThis.fetch = fetch;
    }
    const response = await handler(
      new Request(URL_, {
        method: "POST",
        headers: { Authorization: `Bearer ${TOKEN}` },
      }),
    );
    assert.equal((await response.json()).results.length, 2);
  },
);
