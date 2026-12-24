// Fonction Supabase « proof-alert » (supabase/functions/proof-alert/index.js), face
// à un faux Supabase et un faux Resend : aucun réseau, aucun e-mail.
import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { handle } from "../../supabase/functions/proof-alert/index.js";

const MEMBER = "22222222-2222-4222-8222-222222222222";
let env;
let mails;
let pending;
let resend;
let time;

beforeEach(() => {
  env = {
    SUPABASE_URL: "https://projet.invalid",
    SUPABASE_PUBLISHABLE_KEYS: '{"default":"sb_publishable_test"}',
    RESEND_API_KEY: "cle-inventee",
    ALERT_EMAIL: "admin@exemple.invalid",
  };
  mails = [];
  pending = [{ skill: "squat" }];
  resend = () => Response.json({ id: "1" });
  time = Date.parse("2026-12-25T10:05:00Z");
});

async function fakeFetch(url, { headers, body }) {
  if (url === "https://api.resend.com/emails") {
    mails.push({ headers, body: JSON.parse(body) });
    return resend();
  }
  assert.equal(headers.apikey, "sb_publishable_test");
  if (url === "https://projet.invalid/auth/v1/user") {
    return headers.authorization === "Bearer membre"
      ? Response.json({ id: MEMBER, email: "membre@exemple.invalid" })
      : new Response("", { status: 401 });
  }
  assert.ok(
    url.startsWith("https://projet.invalid/rest/v1/ranking_proofs?"),
    url,
  );
  assert.equal(headers.authorization, "Bearer membre");
  return Response.json(pending);
}
const ask = (authorization = "Bearer membre", method = "POST") =>
  handle(
    new Request("https://projet.invalid/functions/v1/proof-alert", {
      method,
      headers: authorization ? { authorization } : {},
    }),
    { env: (name) => env[name], fetch: fakeFetch, now: () => time },
  );
const codeOf = async (response) => [
  response.status,
  (await response.json()).code,
];

test("une preuve en attente : un e-mail, sans rien dire du membre", async () => {
  const response = await ask();
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { sent: true });
  assert.equal(mails.length, 1);
  assert.deepEqual(mails[0].body.to, ["admin@exemple.invalid"]);
  assert.match(mails[0].body.text, /\/classements/);
  const sent = JSON.stringify(mails[0]);
  [MEMBER, "membre@exemple", "squat"].forEach((secret) =>
    assert.ok(!sent.includes(secret), secret),
  );
});

test("même clé d'envoi pendant une heure, une autre ensuite", async () => {
  await ask();
  time += 10 * 60000;
  await ask();
  time += 60 * 60000;
  await ask();
  const keys = mails.map(({ headers }) => headers["Idempotency-Key"]);
  assert.equal(keys[0], keys[1]);
  assert.notEqual(keys[1], keys[2]);
  assert.deepEqual(mails[0].body, mails[1].body);
});

test("sans membre, sans preuve en attente ou sans secret : aucun e-mail", async () => {
  assert.deepEqual(await codeOf(await ask("")), [401, "not-member"]);
  assert.deepEqual(await codeOf(await ask("Bearer faux")), [401, "not-member"]);
  assert.deepEqual(await codeOf(await ask("Bearer membre", "GET")), [
    405,
    "method",
  ]);
  pending = [];
  assert.deepEqual(await codeOf(await ask()), [409, "nothing-pending"]);
  delete env.ALERT_EMAIL;
  assert.deepEqual(await codeOf(await ask()), [503, "no-key"]);
  assert.equal(mails.length, 0);
});

test("refus de Resend : un code court, jamais la clé", async () => {
  resend = () => new Response("cle-inventee refusée", { status: 403 });
  assert.deepEqual(await codeOf(await ask()), [502, "key-refused"]);
  resend = () => new Response("", { status: 429 });
  assert.deepEqual(await codeOf(await ask()), [502, "mail-down"]);
});

test("le navigateur du site peut appeler la fonction", async () => {
  const response = await ask("", "OPTIONS");
  assert.equal(response.status, 204);
  assert.equal(
    response.headers.get("access-control-allow-origin"),
    "https://luxa.lucaslolo1312.workers.dev",
  );
});
