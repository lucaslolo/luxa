// Teste la fonction ranking-validate sur un Supabase LOCAL complet : vraie
// authentification, vraie API, vraie base, vrai environnement des fonctions.
// Refuse toute autre adresse que cet ordinateur. Mode d'emploi : README.md.
//   node test-supabase.mjs <état.json> [adresse de la fonction]
// état.json : sortie de « supabase status --output json ».
import assert from "node:assert/strict";
import { createHmac, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";

const status = JSON.parse(readFileSync(process.argv[2], "utf8"));
const API = status.API_URL;
const FUNCTION = process.argv[3] ?? `${API}/functions/v1/ranking-validate`;
[API, FUNCTION].forEach((address) =>
  assert.equal(new URL(address).hostname, "127.0.0.1", "adresse non locale"),
);

let passed = 0;
const check = async (name, run) => {
  await run();
  passed += 1;
  console.log(`ok - ${name}`);
};

// ---------- Membres et requêtes ----------

async function member() {
  const response = await fetch(`${API}/auth/v1/signup`, {
    method: "POST",
    headers: {
      apikey: status.PUBLISHABLE_KEY,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      email: `${randomUUID()}@example.test`,
      password: randomUUID(),
    }),
  });
  const { access_token: token, user } = await response.json();
  assert.ok(token, `inscription refusée (${response.status})`);
  return { token, id: user.id };
}
const headersOf = ({ token }) => ({
  apikey: status.PUBLISHABLE_KEY,
  Authorization: `Bearer ${token}`,
  "Content-Type": "application/json",
});
const rest = (who, path, options) =>
  fetch(`${API}/rest/v1/${path}`, { headers: headersOf(who), ...options });
async function add(who, table, rows) {
  const response = await rest(who, table, {
    method: "POST",
    body: JSON.stringify([rows].flat()),
  });
  assert.equal(response.status, 201, await response.clone().text());
}
const results = async (who) =>
  (await rest(who, "ranking_results?order=discipline,position")).json();
const erase = (who) =>
  rest(who, "rpc/erase_my_rankings", { method: "POST", body: "{}" });
async function validate(who, options = {}) {
  const response = await fetch(FUNCTION, {
    method: "POST",
    headers: { ...headersOf(who), "x-luxa-client": "10" },
    ...options,
  });
  return { status: response.status, body: await response.json() };
}

// ---------- Faits ----------

let clock = Date.UTC(2026, 0, 1);
const gesture = () => new Date((clock += 1000)).toISOString();
const choice = (who, kind, value, extra = {}) => ({
  user_id: who.id,
  id: randomUUID(),
  kind,
  discipline: null,
  performance_id: null,
  value,
  noted_at: gesture(),
  ...extra,
});
const lift = (who, event, load, extra = {}) => ({
  user_id: who.id,
  id: randomUUID(),
  discipline: "strength",
  event,
  category: "homme",
  performed_on: "2026-01-01",
  age: 28,
  body_weight_kg: 80,
  load_kg: load,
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
  noted_at: gesture(),
  ...extra,
});
const version = (who, id) =>
  choice(
    who,
    "version",
    { version: id, state: "candidate" },
    {
      discipline: "strength",
    },
  );
async function ready() {
  const who = await member();
  await add(who, "ranking_choices", [
    choice(who, "category", { category: "homme" }),
    version(who, "strength-1"),
  ]);
  return who;
}
const isSuite = (rows) =>
  assert.deepEqual(
    rows.map((row) => row.position),
    rows.map((_, index) => index + 1),
  );

// ---------- Identité ----------

const sign = (payload, secret) => {
  const encode = (value) =>
    Buffer.from(JSON.stringify(value)).toString("base64url");
  const text = `${encode({ alg: "HS256", typ: "JWT" })}.${encode(payload)}`;
  return `${text}.${createHmac("sha256", secret).update(text).digest("base64url")}`;
};
const now = Math.floor(Date.now() / 1000);

await check(
  "sans jeton, jeton expiré ou falsifié, clé seule : refusés",
  async () => {
    const who = await member();
    const claims = { sub: who.id, role: "authenticated", aud: "authenticated" };
    const [head, body, signature] = who.token.split(".");
    const tokens = {
      expiré: sign({ ...claims, exp: now - 60 }, status.JWT_SECRET),
      "autre secret": sign({ ...claims, exp: now + 3600 }, "x".repeat(40)),
      "signature modifiée": `${head}.${body}.${signature.slice(0, -4)}AAAA`,
      "contenu modifié": `${head}.${Buffer.from(JSON.stringify({ ...claims, sub: randomUUID(), exp: now + 3600 })).toString("base64url")}.${signature}`,
      "sans signature": `${Buffer.from('{"alg":"none","typ":"JWT"}').toString("base64url")}.${body}.`,
      "clé publique": status.PUBLISHABLE_KEY,
      "ancienne clé publique": status.ANON_KEY,
    };
    for (const [name, token] of Object.entries(tokens))
      assert.equal((await validate({ token })).status, 401, name);
    const missing = await fetch(FUNCTION, { method: "POST" });
    assert.equal(missing.status, 401);
  },
);

await check("membre déconnecté ou compte supprimé : refusé", async () => {
  const gone = await member();
  await fetch(`${API}/auth/v1/logout`, {
    method: "POST",
    headers: headersOf(gone),
  });
  assert.equal((await validate(gone)).status, 401);
  const deleted = await member();
  const response = await fetch(`${API}/auth/v1/admin/users/${deleted.id}`, {
    method: "DELETE",
    headers: { apikey: status.SECRET_KEY },
  });
  assert.equal(response.status, 200);
  assert.equal((await validate(deleted)).status, 401);
});

// ---------- Calcul ----------

await check(
  "premier calcul, puis même appel : une seule écriture",
  async () => {
    const who = await ready();
    await add(who, "ranking_performances", lift(who, "squat", 140));
    const first = await validate(who);
    assert.equal(first.status, 200, JSON.stringify(first.body));
    assert.equal(first.body.results.length, 1);
    assert.ok(first.body.results[0].computed_at);
    assert.equal(first.body.more, false);
    const stored = await results(who);
    assert.deepEqual(stored, first.body.results);
    const again = await validate(who);
    assert.deepEqual(again.body.results, []);
    assert.deepEqual(await results(who), stored);
  },
);

await check(
  "rang, niveau ou autre membre dans la requête : sans effet",
  async () => {
    const [who, other] = [await ready(), await ready()];
    await add(who, "ranking_performances", lift(who, "squat", 100));
    await add(other, "ranking_performances", lift(other, "squat", 100));
    const { body } = await validate(who, {
      body: JSON.stringify({
        member: other.id,
        user_id: other.id,
        steps: [
          { discipline: "strength", position: 1, standing: { rank: "chad" } },
        ],
        rank: "chad",
      }),
    });
    assert.equal(body.results[0].user_id, who.id);
    assert.ok(!JSON.stringify(body.results).includes("chad"));
    assert.deepEqual(await results(other), []);
  },
);

await check(
  "fait accepté par la base mais refusé par le moteur : aucun rang",
  async () => {
    const who = await ready();
    await add(who, "ranking_performances", [
      lift(who, "squat", 140, { conditions: {} }),
      lift(who, "bench", 900),
    ]);
    const { body } = await validate(who);
    body.results
      .flatMap((step) => step.assessments)
      .forEach((assessment) => {
        assert.equal(assessment.counts, false);
        assert.equal(assessment.control, "rejected");
      });
    assert.equal(body.results.at(-1).standing.global, null);
  },
);

await check(
  "choix manquant ou version inconnue : rien n'est écrit",
  async () => {
    const who = await member();
    await add(who, "ranking_performances", lift(who, "squat", 140));
    const missing = await validate(who);
    assert.deepEqual(missing.body.pending, [
      { discipline: "strength", reason: "no-category" },
    ]);
    await add(who, "ranking_choices", [
      choice(who, "category", { category: "homme" }),
      version(who, "strength-99"),
    ]);
    const unknown = await validate(who);
    assert.deepEqual(unknown.body.pending, [
      { discipline: "strength", reason: "unknown-version" },
    ]);
    assert.deepEqual(await results(who), []);
    await add(who, "ranking_choices", version(who, "strength-1"));
    assert.equal((await validate(who)).body.results.length, 1);
  },
);

await check(
  "même identifiant pour une performance et un choix : refusé",
  async () => {
    const who = await ready();
    const performance = lift(who, "squat", 140);
    await add(who, "ranking_performances", performance);
    await add(who, "ranking_choices", {
      ...choice(who, "distances", { events: ["fiveKm"] }),
      id: performance.id,
    });
    const { status: code, body } = await validate(who);
    assert.deepEqual([code, body], [422, { error: "duplicate-id" }]);
    assert.deepEqual(await results(who), []);
  },
);

// ---------- Accès simultanés ----------

await check("douze appels simultanés : une seule suite d'étapes", async () => {
  const who = await ready();
  for (const load of [100, 110, 120, 130])
    await add(who, "ranking_performances", lift(who, "squat", load));
  const answers = await Promise.all(
    Array.from({ length: 12 }, () => validate(who)),
  );
  answers.forEach(({ status: code }) => assert.ok([200, 409].includes(code)));
  assert.ok(answers.some(({ status: code }) => code === 200));
  const rows = await results(who);
  isSuite(rows);
  assert.equal(rows.length, 4);
});

await check(
  "effacements pendant les calculs : aucun résultat ne réapparaît",
  async () => {
    const who = await member();
    for (let round = 0; round < 12; round++) {
      await add(who, "ranking_choices", [
        choice(who, "category", { category: "homme" }),
        version(who, "strength-1"),
      ]);
      await add(who, "ranking_performances", [
        lift(who, "squat", 100 + round),
        lift(who, "bench", 80 + round),
      ]);
      const calls = [validate(who), validate(who)];
      await new Promise((resolve) => setTimeout(resolve, round * 6));
      assert.equal((await erase(who)).status, 204);
      await Promise.all(calls);
      assert.deepEqual(await results(who), [], `tour ${round}`);
    }
  },
);

// ---------- Volume ----------

await check(
  "1 200 performances d'un coup : tout est calculé, en plusieurs appels",
  async () => {
    const who = await ready();
    const rows = Array.from({ length: 1200 }, (_, index) =>
      lift(
        who,
        ["squat", "bench", "deadlift"][index % 3],
        60 + (index % 80) / 2,
      ),
    );
    for (let start = 0; start < rows.length; start += 300)
      await add(who, "ranking_performances", rows.slice(start, start + 300));
    let calls = 0;
    let slowest = 0;
    for (let more = true; more; calls++) {
      assert.ok(calls < 40, "trop d'appels");
      const start = performance.now();
      const { status: code, body } = await validate(who);
      slowest = Math.max(slowest, performance.now() - start);
      assert.equal(code, 200, JSON.stringify(body));
      more = body.more;
    }
    console.log(
      `     ${calls} appels, le plus long : ${Math.round(slowest)} ms`,
    );
    let covers = 0;
    let last = 0;
    for (let offset = 0; offset < 1200; offset += 1000) {
      const page = await (
        await rest(
          who,
          `ranking_results?select=position,covers&order=position&offset=${offset}`,
        )
      ).json();
      page.forEach((row) => {
        assert.equal(row.position, ++last);
        covers += row.covers.length;
      });
    }
    assert.equal(covers, 1202);
  },
);

console.log(`${passed} vérifications réussies`);
