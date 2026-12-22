// Fonction Supabase « garmin » (supabase/functions/garmin/index.js), face à un
// faux Supabase Auth et un faux Garmin : aucun réseau, aucune vraie clé.
import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";

const OWNER = "11111111-1111-4111-8111-111111111111";
const KEY = "cle-inventee";
let handle;
let calls;
let garmin;
let env;

// Un module neuf par test : le jeton d'accès y est gardé en mémoire.
beforeEach(async () => {
  ({ handle } = await import(
    `../../supabase/functions/garmin/index.js?${Math.random()}`
  ));
  calls = [];
  env = {
    SUPABASE_URL: "https://projet.invalid",
    SUPABASE_PUBLISHABLE_KEYS: '{"default":"sb_publishable_test"}',
    GARMIN_OWNER_ID: OWNER,
    GARMIN_PERSONAL_API_KEY: KEY,
  };
  garmin = {
    token: () => new Response("jeton-1"),
    list: () =>
      Response.json([
        {
          activityId: 42,
          startTimeLocal: "2026-03-04 18:30:00",
          distance: 5000.4,
          duration: 1500.2,
          averageHR: 151,
          startLatitude: 1.5,
          locationName: "Ville inventée",
        },
        { activityId: 43, startTimeLocal: null },
      ]),
    file: () => new Response(new Uint8Array([80, 75, 3, 4])),
  };
});

async function fakeFetch(url, { headers }) {
  calls.push({ url, headers });
  if (url === "https://projet.invalid/auth/v1/user") {
    const id = { "Bearer moi": OWNER, "Bearer autre": "autre" }[
      headers.authorization
    ];
    return id ? Response.json({ id }) : new Response("", { status: 401 });
  }
  assert.ok(url.startsWith("https://personal.connectapi.garmin.com/"), url);
  if (url.endsWith("/token")) return garmin.token(headers);
  return url.includes("/download-service/")
    ? garmin.file(headers)
    : garmin.list(headers);
}
const ask = (body, authorization = "Bearer moi", method = "POST") =>
  handle(
    new Request("https://projet.invalid/functions/v1/garmin", {
      method,
      headers: authorization ? { authorization } : {},
      body: method === "POST" ? JSON.stringify(body) : undefined,
    }),
    { env: (name) => env[name], fetch: fakeFetch },
  );
const toGarmin = () => calls.filter(({ url }) => url.includes("garmin.com"));

test("le propriétaire reçoit ses courses, sans lieu", async () => {
  const response = await ask({ action: "list" });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    runs: [
      {
        id: "42",
        start: "2026-03-04T18:30:00",
        meters: 5000.4,
        seconds: 1500.2,
        hr: 151,
      },
    ],
  });
  const [exchange, list] = toGarmin();
  assert.equal(exchange.headers.Authorization, `ApiKey ${KEY}`);
  assert.equal(list.headers.Authorization, "Bearer jeton-1");
  assert.equal(
    response.headers.get("access-control-allow-origin"),
    "https://luxa.lucaslolo1312.workers.dev",
  );
});

test("un autre membre, un visiteur ou un réglage absent : refus, Garmin n'est pas appelé", async () => {
  for (const authorization of ["Bearer autre", "Bearer faux", null]) {
    const response = await ask({ action: "list" }, authorization);
    assert.equal(response.status, 403);
    assert.deepEqual(await response.json(), { code: "not-owner" });
  }
  delete env.GARMIN_OWNER_ID;
  assert.equal((await ask({ action: "list" }, null)).status, 403);
  assert.equal(toGarmin().length, 0);
});

test("fichier d'une course, et identifiant douteux refusé", async () => {
  const response = await ask({ action: "file", id: "42" });
  assert.equal(
    response.headers.get("content-type"),
    "application/octet-stream",
  );
  assert.deepEqual(
    [...new Uint8Array(await response.arrayBuffer())],
    [80, 75, 3, 4],
  );
  const before = toGarmin().length;
  for (const id of ["../profil", "42?x=1", "", null])
    assert.equal((await ask({ action: "file", id })).status, 400);
  assert.equal(toGarmin().length, before);
});

test("jeton réutilisé, puis renouvelé une fois s'il est refusé", async () => {
  await ask({ action: "list" });
  await ask({ action: "list" });
  assert.equal(calls.filter(({ url }) => url.endsWith("/token")).length, 1);
  const { list } = garmin;
  garmin.token = () => new Response("jeton-2");
  garmin.list = (headers) =>
    headers.Authorization === "Bearer jeton-2"
      ? list()
      : new Response("", { status: 401 });
  assert.equal((await ask({ action: "list" })).status, 200);
});

test("clé absente, refusée ou limite atteinte : un code, jamais la clé", async () => {
  const codeOf = async () => {
    const text = await (await ask({ action: "list" })).text();
    assert.ok(!text.includes(KEY));
    return JSON.parse(text).code;
  };
  garmin.token = () => new Response(`refus de ${KEY}`, { status: 401 });
  assert.equal(await codeOf(), "key-refused");
  garmin.token = () => new Response("jeton");
  garmin.list = () => new Response("", { status: 429 });
  assert.equal(await codeOf(), "busy");
  garmin.list = () => Response.json({ autre: "format" });
  assert.equal(await codeOf(), "format");
  garmin.list = () => Response.json([{ autre: "format" }]);
  assert.equal(await codeOf(), "format");
  delete env.GARMIN_PERSONAL_API_KEY;
  assert.equal(await codeOf(), "no-key");
});

test("question préalable du navigateur (CORS)", async () => {
  const response = await ask(null, null, "OPTIONS");
  assert.equal(response.status, 204);
  assert.equal(calls.length, 0);
});
