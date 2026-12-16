// Teste protection-version-site.sql et son retour arrière sur un PostgreSQL 17
// en mémoire (PGlite), après les 8 migrations du projet et le déclencheur
// training_log_keep_format installé en production. Jamais de réseau, jamais
// la base réelle.
//   npm i --prefix <dossier temporaire> @electric-sql/pglite@0.3
//   node test-protection-version.mjs <dossier temporaire>
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const { PGlite } = await import(
  pathToFileURL(
    join(process.argv[2], "node_modules/@electric-sql/pglite/dist/index.js"),
  )
);
const here = import.meta.dirname;
const read = (name) => readFileSync(join(here, name), "utf8");
const migrations = join(here, "../../../../supabase/migrations");
const db = new PGlite();
const one = async (sql, params) => (await db.query(sql, params)).rows[0];
let passed = 0;
const check = async (name, fn) => {
  await fn();
  passed += 1;
  console.log(`ok - ${name}`);
};

// Supabase minimal : rôles, auth.users, auth.uid() lu dans le jeton.
await db.exec(`
  create role anon nologin; create role authenticated nologin;
  create schema auth; grant usage on schema auth to anon, authenticated;
  create table auth.users (id uuid primary key, raw_user_meta_data jsonb default '{}');
  create function auth.uid() returns uuid language sql stable as
    $$ select nullif(current_setting('request.jwt.claims', true)::jsonb ->> 'sub', '')::uuid $$;
  alter default privileges in schema public grant all on tables to anon, authenticated;
  alter default privileges in schema public grant all on functions to anon, authenticated;
  grant usage on schema public to anon, authenticated;
`);
for (const file of readdirSync(migrations).sort())
  await db.exec(readFileSync(join(migrations, file), "utf8"));
// Déclencheur de format, installé en production (hors des migrations).
await db.exec(
  readFileSync(
    join(here, "../2026-12-14-historique-sportif/protection-ancien-onglet.sql"),
    "utf8",
  ),
);

const A = "00000000-0000-0000-0000-00000000000a";
const B = "00000000-0000-0000-0000-00000000000b";
const C = "00000000-0000-0000-0000-00000000000c";
await db.query("insert into auth.users (id) values ($1), ($2)", [A, B]);

// Requête de l'API au nom d'un membre. `client` : valeur de l'en-tête
// x-luxa-client (undefined : en-tête absent, comme une ancienne version).
async function as(user, client, sql, params) {
  const claims = JSON.stringify({ sub: user, role: "authenticated" });
  const headers = JSON.stringify(
    client === undefined
      ? { "user-agent": "test" }
      : { "user-agent": "test", "x-luxa-client": client },
  );
  await db.query("select set_config('request.jwt.claims', $1, false)", [
    claims,
  ]);
  await db.query("select set_config('request.headers', $1, false)", [headers]);
  await db.exec("set role authenticated");
  try {
    return await db.query(sql, params);
  } finally {
    await db.exec(
      "reset role; select set_config('request.jwt.claims', '', false); select set_config('request.headers', '', false);",
    );
  }
}
const log = (sessions) => JSON.stringify({ format: 2, sessions });
const row = (table, user) =>
  one(`select * from public.${table} where user_id = $1`, [user]);
const snapshot = async () => {
  const tables = [
    "profiles",
    "performances",
    "hyrox_race_data",
    "training_goals",
    "training_log",
    "nutrition",
  ];
  const out = {};
  for (const table of tables)
    out[table] = (
      await db.query(`select * from public.${table} order by 1`)
    ).rows;
  return JSON.stringify(out);
};
const OUTDATED = /^luxa-client-outdated/;
const refused = (promise) =>
  assert.rejects(promise, (error) => {
    assert.match(error.message, OUTDATED);
    assert.equal(error.code, "P0001");
    return true;
  });

// Données historiques, écrites avant l'installation (site sans en-tête).
await as(
  A,
  undefined,
  "insert into public.training_log (user_id, data) values ($1, $2)",
  [A, log([1, 2])],
);
await as(
  A,
  undefined,
  "insert into public.training_goals (user_id, data) values ($1, '{}')",
  [A],
);
await as(
  B,
  undefined,
  "insert into public.training_log (user_id, data) values ($1, $2)",
  [B, log([9])],
);
await as(
  A,
  undefined,
  "update public.profiles set weight_kg = 70 where id = $1",
  [A],
);
const before = await snapshot();

await db.exec(read("protection-version-site.sql"));

await check("installation : aucune donnée existante modifiée", async () => {
  assert.equal(await snapshot(), before);
});

await check(
  "site à jour : création, modification conditionnelle, upsert",
  async () => {
    await as(
      A,
      "1",
      "insert into public.nutrition (user_id, data) values ($1, '{}')",
      [A],
    );
    const { updated_at } = await row("training_log", A);
    const { rows } = await as(
      A,
      "1",
      "update public.training_log set data = $2 where user_id = $1 and updated_at = $3 returning updated_at",
      [A, log([1, 2, 3]), updated_at],
    );
    assert.equal(rows.length, 1);
    assert.deepEqual((await row("training_log", A)).data.sessions, [1, 2, 3]);
    await as(
      A,
      "2",
      "insert into public.hyrox_race_data (user_id, data) values ($1, '{}') on conflict (user_id) do update set data = excluded.data",
      [A],
    );
  },
);

await check(
  "lot S (sans en-tête) : modification refusée, rien ne change",
  async () => {
    const kept = await row("training_log", A);
    await refused(
      as(
        A,
        undefined,
        "update public.training_log set data = $2 where user_id = $1 and updated_at = $3",
        [A, log([]), kept.updated_at],
      ),
    );
    assert.deepEqual(await row("training_log", A), kept);
  },
);

await check(
  "avant le lot S (upsert sans condition) : ligne jamais écrasée",
  async () => {
    const kept = await row("training_log", A);
    await refused(
      as(
        A,
        undefined,
        "insert into public.training_log (user_id, data) values ($1, $2) on conflict (user_id) do update set data = excluded.data",
        [A, log([])],
      ),
    );
    assert.deepEqual(await row("training_log", A), kept);
    const profile = await one("select * from public.profiles where id = $1", [
      A,
    ]);
    await refused(
      as(
        A,
        undefined,
        "insert into public.profiles (id, weight_kg) values ($1, 50) on conflict (id) do update set weight_kg = excluded.weight_kg",
        [A],
      ),
    );
    assert.deepEqual(
      await one("select * from public.profiles where id = $1", [A]),
      profile,
    );
  },
);

await check("en-tête invalide ou trop ancien : refusé", async () => {
  for (const value of ["0", "", "abc", "-1", "1.5", "99999999999"])
    await refused(
      as(
        A,
        value,
        "update public.training_goals set data = '{\"x\":1}' where user_id = $1",
        [A],
      ),
    );
});

await check(
  "données effacées : une ancienne version ne les recrée pas",
  async () => {
    await as(
      A,
      undefined,
      "delete from public.training_goals where user_id = $1",
      [A],
    );
    assert.equal(await row("training_goals", A), undefined);
    await refused(
      as(
        A,
        undefined,
        "insert into public.training_goals (user_id, data) values ($1, '{}')",
        [A],
      ),
    );
    await refused(
      as(
        A,
        undefined,
        "insert into public.training_goals (user_id, data) values ($1, '{}') on conflict (user_id) do update set data = excluded.data",
        [A],
      ),
    );
    assert.equal(await row("training_goals", A), undefined);
    // Le site à jour peut la recréer (membre qui renvoie volontairement).
    await as(
      A,
      "1",
      "insert into public.training_goals (user_id, data) values ($1, '{}')",
      [A],
    );
    assert.ok(await row("training_goals", A));
  },
);

await check(
  "ancienne version : nom affiché seul et effacement permis",
  async () => {
    await as(
      A,
      undefined,
      "update public.profiles set display_name = 'Lucas' where id = $1",
      [A],
    );
    assert.equal(
      (await one("select display_name from public.profiles where id = $1", [A]))
        .display_name,
      "Lucas",
    );
    await refused(
      as(
        A,
        undefined,
        "update public.profiles set display_name = 'X', weight_kg = 40 where id = $1",
        [A],
      ),
    );
    await as(A, undefined, "delete from public.nutrition where user_id = $1", [
      A,
    ]);
    assert.equal(await row("nutrition", A), undefined);
  },
);

await check(
  "membre A ne touche jamais aux lignes de B (RLS inchangé)",
  async () => {
    const kept = await row("training_log", B);
    const { rows } = await as(
      A,
      "1",
      "update public.training_log set data = $2 where user_id = $1 returning user_id",
      [B, log([])],
    );
    assert.equal(rows.length, 0);
    await assert.rejects(
      as(
        A,
        "1",
        "insert into public.nutrition (user_id, data) values ($1, '{}')",
        [B],
      ),
      /row-level security/,
    );
    const legacy = await as(
      A,
      undefined,
      "update public.training_log set data = $2 where user_id = $1 returning user_id",
      [B, log([])],
    );
    assert.equal(legacy.rows.length, 0);
    assert.deepEqual(await row("training_log", B), kept);
  },
);

await check("inscription et écritures hors API : jamais bloquées", async () => {
  await db.query("insert into auth.users (id) values ($1)", [C]);
  assert.ok(await one("select id from public.profiles where id = $1", [C]));
  await db.query(
    "update public.training_log set data = $2 where user_id = $1",
    [B, log([9, 10])],
  );
  assert.deepEqual((await row("training_log", B)).data.sessions, [9, 10]);
});

await check("déclencheur de format toujours actif à côté", async () => {
  const kept = await row("training_log", A);
  await assert.rejects(
    as(
      A,
      "1",
      "update public.training_log set data = '{\"sessions\":[]}' where user_id = $1",
      [A],
    ),
    (error) => error.code === "P0001" && !OUTDATED.test(error.message),
  );
  assert.deepEqual(await row("training_log", A), kept);
});

await check(
  "envoi conditionnel du lot S intact : version périmée = 0 ligne",
  async () => {
    const { rows } = await as(
      A,
      "1",
      "update public.training_log set data = $2 where user_id = $1 and updated_at = '2000-01-01' returning updated_at",
      [A, log([])],
    );
    assert.equal(rows.length, 0);
  },
);

await check("refus dans une transaction : tout est annulé", async () => {
  const goals = await row("training_goals", A);
  const claims = JSON.stringify({ sub: A, role: "authenticated" });
  await assert.rejects(
    db.transaction(async (tx) => {
      await tx.query("select set_config('request.jwt.claims', $1, true)", [
        claims,
      ]);
      await tx.query(
        "select set_config('request.headers', '{\"x-luxa-client\":\"1\"}', true)",
      );
      await tx.exec("set local role authenticated");
      await tx.query(
        "update public.training_goals set data = '{\"a\":1}' where user_id = $1",
        [A],
      );
      await tx.query("select set_config('request.headers', '{}', true)");
      await tx.query(
        "update public.training_log set data = $2 where user_id = $1",
        [A, log([])],
      );
    }),
    (error) => OUTDATED.test(error.message),
  );
  await db.exec(
    "reset role; select set_config('request.headers', '', false); select set_config('request.jwt.claims', '', false);",
  );
  assert.deepEqual(await row("training_goals", A), goals);
});

await check(
  "un membre ne peut ni désactiver ni supprimer la protection",
  async () => {
    await assert.rejects(
      as(
        A,
        "1",
        "alter table public.training_log disable trigger training_log_require_current_client",
      ),
      /must be owner/,
    );
    await assert.rejects(
      as(A, "1", "drop function public.require_current_client() cascade"),
      /must be owner/,
    );
    await assert.rejects(
      as(
        A,
        "1",
        "drop trigger training_log_require_current_client on public.training_log",
      ),
      /must be owner/,
    );
    const fn = await one(
      "select prosecdef, proconfig, has_function_privilege('authenticated', oid, 'execute') as exec from pg_proc where proname = 'require_current_client'",
    );
    assert.equal(fn.prosecdef, false);
    assert.deepEqual(fn.proconfig, ['search_path=""']);
    assert.equal(fn.exec, false);
  },
);

const triggers = async () =>
  (
    await db.query(
      "select tgname from pg_trigger t join pg_class c on c.oid = t.tgrelid where c.relnamespace = 'public'::regnamespace and not tgisinternal order by 1",
    )
  ).rows.map((r) => r.tgname);

await check(
  "retour arrière : protection retirée, données et autres déclencheurs intacts, relançable",
  async () => {
    const data = await snapshot();
    const others = (await triggers()).filter(
      (name) => !name.endsWith("_require_current_client"),
    );
    await db.exec(read("protection-version-site-retour.sql"));
    await db.exec(read("protection-version-site-retour.sql"));
    assert.equal(await snapshot(), data);
    assert.deepEqual(await triggers(), others);
    assert.equal(
      await one(
        "select 1 from pg_proc where proname = 'require_current_client'",
      ),
      undefined,
    );
    await as(
      A,
      undefined,
      "update public.training_goals set data = '{\"b\":1}' where user_id = $1",
      [A],
    );
  },
);

await check("réinstallation après retour arrière", async () => {
  await db.exec(read("protection-version-site.sql"));
  assert.equal(
    (await triggers()).filter((name) =>
      name.endsWith("_require_current_client"),
    ).length,
    6,
  );
  await refused(
    as(
      A,
      undefined,
      "update public.training_goals set data = '{}' where user_id = $1",
      [A],
    ),
  );
  await as(
    A,
    "1",
    "update public.training_goals set data = '{}' where user_id = $1",
    [A],
  );
});

console.log(`\n${passed} vérifications réussies`);
