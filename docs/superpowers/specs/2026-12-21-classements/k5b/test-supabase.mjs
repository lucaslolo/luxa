// Essaie la synchronisation des classements avec le vrai SDK, dans Chromium, sur
// un Supabase LOCAL complet : deux appareils, un même membre. Refuse toute autre
// adresse que cet ordinateur. Mode d'emploi : README.md.
//   node test-supabase.mjs <état.json> [supabase.js]
// état.json : sortie de « supabase status --output-format json ».
// supabase.js : copie locale du SDK, si le CDN est injoignable (son empreinte
// est vérifiée par le navigateur comme celle du CDN).
// CHROMIUM=<chemin> : autre navigateur que celui de Playwright.
/* global window */
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";

const ROOT = fileURLToPath(new URL("../../../../../", import.meta.url));
const PORT = 4399;
const SITE = `http://127.0.0.1:${PORT}`;
const [, , statusFile, sdkFile] = process.argv;
const status = JSON.parse(readFileSync(statusFile, "utf8"));
assert.equal(new URL(status.API_URL).hostname, "127.0.0.1");

let passed = 0;
const check = async (name, run) => {
  await run();
  passed += 1;
  console.log(`ok - ${name}`);
};
const until = async (name, probe, expected) => {
  let value;
  for (let attempt = 0; attempt < 100; attempt += 1) {
    value = await probe();
    if (JSON.stringify(value) === JSON.stringify(expected)) return;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  assert.deepEqual(value, expected, name);
};

const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM,
});
const server = spawn("node", ["scripts/serve.mjs"], {
  cwd: ROOT,
  env: { ...process.env, PORT: String(PORT) },
});
process.on("exit", () => server.kill());
await new Promise((resolve, reject) => {
  server.stdout.once("data", resolve);
  server.once("exit", () => reject(new Error(`port ${PORT} déjà pris ?`)));
});

// ---------- Appareils ----------

const account = {
  email: `${randomUUID()}@example.test`,
  password: randomUUID(),
};
const outside = [];
const requests = [];

async function device() {
  // La règle de sécurité du site n'autorise que le projet en ligne.
  const context = await browser.newContext({ bypassCSP: true });
  await context.route("**/*", (route) => {
    const url = new URL(route.request().url());
    if (url.hostname === "127.0.0.1") return route.continue();
    if (url.hostname === "cdn.jsdelivr.net" && sdkFile)
      return route.fulfill({
        path: sdkFile,
        contentType: "text/javascript",
        headers: { "Access-Control-Allow-Origin": "*" },
      });
    if (url.hostname === "cdn.jsdelivr.net") return route.continue();
    if (!url.hostname.startsWith("fonts.")) outside.push(url.href);
    return route.abort();
  });
  await context.route("**/js/supabase-config.js", (route) =>
    route.fulfill({
      contentType: "text/javascript",
      body: `window.LUXA_SUPABASE_CONFIG = ${JSON.stringify({
        url: status.API_URL,
        anonKey: status.PUBLISHABLE_KEY,
      })};`,
    }),
  );
  for (const name of ["reference", "engine", "store"])
    await context.addInitScript({ path: `${ROOT}js/ranking-${name}.js` });
  const page = await context.newPage();
  page.on("request", (request) => requests.push(request));
  await page.goto(`${SITE}/mentalite.html`);
  return page;
}
const state = (page) => page.evaluate(() => window.LuxaAccount.getState());
const idle = (page) =>
  until(
    "synchronisation terminée",
    async () => {
      const { user, syncing, unsynced, error } = await state(page);
      return { user: Boolean(user), syncing, unsynced, error };
    },
    { user: true, syncing: false, unsynced: [], error: "" },
  );
const signIn = async (page) => {
  await page.evaluate((who) => window.LuxaAccount.signIn(who), account);
  await idle(page);
};
const add = (page, gesture) =>
  page.evaluate((rows) => window.LuxaRankingStore.add(rows), gesture);
const load = (page) => page.evaluate(() => window.LuxaRankingStore.load());
const sync = (page) => page.evaluate(() => window.LuxaAccount.syncNow());
const mark = async (page) =>
  (await load(page)).results.at(-1)?.standing.events.squat.mark ?? null;

// ---------- Faits ----------

const squat = (load_kg, values = {}) => ({
  discipline: "strength",
  event: "squat",
  category: "homme",
  performed_on: "2026-01-01",
  age: 28,
  body_weight_kg: 80.5,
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
const SETUP = [
  choice("category", { category: "homme" }),
  choice(
    "version",
    { version: "strength-1", state: "candidate" },
    { discipline: "strength" },
  ),
];

try {
  const phone = await device();
  await phone.evaluate(
    (who) => window.LuxaAccount.signUp({ ...who, displayName: "Essai" }),
    account,
  );
  await idle(phone);

  await check("ajout, envoi, puis calcul par la vraie fonction", async () => {
    await add(phone, { choices: SETUP, performances: [squat(150)] });
    await until("rang calculé", () => mark(phone), 150);
    await idle(phone);
    const { performances } = await load(phone);
    assert.equal(performances[0].body_weight_kg, 80.5);
    assert.match(performances[0].recorded_at, /\.\d+\+00:00$/);
  });

  await check("région demandée : Union européenne", () => {
    const calls = requests.filter(
      (request) =>
        request.method() === "POST" &&
        request.url().includes("/functions/v1/ranking-validate"),
    );
    assert.ok(calls.length);
    for (const call of calls) {
      assert.equal(call.headers()["x-region"], "eu-central-1");
      assert.match(call.url(), /forceFunctionRegion=eu-central-1/);
    }
  });

  const laptop = await device();
  await check("second appareil : mêmes faits et mêmes résultats", async () => {
    await signIn(laptop);
    const [a, b] = [await load(phone), await load(laptop)];
    const byId = (x, y) => (x.id < y.id ? -1 : 1);
    for (const part of ["performances", "choices"])
      assert.deepEqual(b[part].sort(byId), a[part].sort(byId));
    assert.deepEqual(b.results, a.results);
  });

  await check("deux appareils ajoutent en même temps", async () => {
    await Promise.all([
      add(phone, { performances: [squat(155)] }),
      add(laptop, { performances: [squat(160)] }),
    ]);
    await idle(phone);
    await idle(laptop);
    for (const page of [phone, laptop]) {
      await until(
        "classement commun",
        async () => {
          await sync(page);
          const { performances } = await load(page);
          return [performances.length, await mark(page)];
        },
        [3, 160],
      );
    }
    assert.deepEqual((await load(phone)).results, (await load(laptop)).results);
  });

  await check("réponse perdue : aucun doublon", async () => {
    let lost = false;
    await phone.route("**/rest/v1/ranking_performances?*", async (route) => {
      if (lost || route.request().method() !== "POST") return route.fallback();
      lost = true;
      await route.fetch();
      return route.abort();
    });
    await add(phone, { performances: [squat(162.5)] });
    await until("ligne en attente", async () => (await state(phone)).unsynced, [
      "classements",
    ]);
    await sync(phone);
    await idle(phone);
    await until("rang calculé", () => mark(phone), 162.5);
    assert.equal((await load(phone)).performances.length, 4);
  });

  await check("ligne refusée par la base : les autres passent", async () => {
    const id = randomUUID();
    await add(phone, {
      performances: [squat(100.3, { id }), squat(165)],
      choices: [choice("confirmation", {}, { performance_id: id })],
    });
    await until("rang calculé", () => mark(phone), 165);
    const { performances, choices } = await load(phone);
    const refused = [...performances, ...choices].filter((row) => row.refused);
    assert.deepEqual(
      refused.map((row) => row.refused),
      ["23514", "23503"],
    );
    assert.match((await state(phone)).error, /2 lignes refusées/);
    await phone.evaluate((value) => window.LuxaRankingStore.discard(value), id);
    await sync(phone);
    await idle(phone);
  });

  await check("plus de 1 000 lignes : lues par pages", async () => {
    // Beaucoup de choix sans effet : le calcul n'est pas l'objet du contrôle.
    const target = choice("target", { rank: "or" }, { discipline: "strength" });
    await add(phone, { choices: Array(1300).fill(target) });
    await sync(phone);
    await idle(phone);
    await sync(laptop);
    const { choices } = await load(laptop);
    assert.equal(choices.length, 1302);
    assert.ok(choices.every((row) => row.recorded_at && !row.erased));
    assert.ok((await load(phone)).choices.every((row) => row.recorded_at));
  });

  await check("limite de 2 000 lignes : envoi refusé en entier", async () => {
    const target = choice("target", { rank: "or" }, { discipline: "strength" });
    const answer = phone.waitForResponse(
      (response) =>
        response.url().includes("/ranking_choices") &&
        response.request().method() === "POST",
    );
    await add(phone, { choices: Array(700).fill(target) });
    assert.equal((await answer).status(), 413);
    await until(
      "limite signalée",
      async () => /limite de 2 000/.test((await state(phone)).error),
      true,
    );
    const { choices } = await load(phone);
    assert.equal(choices.filter((row) => !row.recorded_at).length, 700);
    assert.ok(choices.every((row) => !row.refused));
    await sync(laptop);
    assert.equal((await load(laptop)).choices.length, 1302);
  });

  await check("effacement : rien ne revient de l'autre appareil", async () => {
    await phone.evaluate(() => window.LuxaAccount.deleteRemoteData());
    await sync(laptop);
    assert.match((await state(laptop)).error, /effacés du compte/);
    const facts = await laptop.evaluate(() => window.LuxaRankingStore.facts());
    assert.deepEqual(facts, { performances: [], choices: [] });
    await sync(phone);
    assert.deepEqual(await load(phone), {
      outdated: false,
      performances: [],
      choices: [],
      results: [],
    });
    await laptop.evaluate(() => window.LuxaAccount.signOut({ force: true }));
    assert.equal(
      await laptop.evaluate(() => localStorage.getItem("luxa-fit-rankings-v1")),
      null,
    );
  });

  await check("aucune requête hors de cet ordinateur", () =>
    assert.deepEqual(outside, []),
  );
  console.log(`${passed} vérifications réussies`);
} finally {
  await browser.close();
  server.removeAllListeners("exit").kill();
}
