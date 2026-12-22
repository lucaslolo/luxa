// Teste les trois migrations du 22 décembre 2026 et leur vérification sur un
// PostgreSQL 17 en mémoire (PGlite). Jamais de réseau, jamais la base réelle.
//   npm i --prefix <dossier temporaire> @electric-sql/pglite@0.3
//   node test-protections.mjs <dossier temporaire>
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
const migrations = join(here, "../../../../supabase/migrations");
const migration = (name) => readFileSync(join(migrations, name), "utf8");
const doc = (path) => readFileSync(join(here, path), "utf8");
const TRIGGERS = "20261222100000_protection_triggers.sql";
const LIMITS = "20261222110000_data_size_limits.sql";
const PRIVILEGES = "20261222120000_least_privileges.sql";
const NEW = [TRIGGERS, LIMITS, PRIVILEGES];

let passed = 0;
const check = async (name, fn) => {
  await fn();
  passed += 1;
  console.log(`ok - ${name}`);
};

// Supabase minimal : rôles, auth.users, auth.uid() lu dans le jeton, et droits
// accordés d'office sur tout nouvel objet (le cas le plus large).
async function database(files) {
  const db = new PGlite();
  await db.exec(`
    create role anon nologin; create role authenticated nologin;
    create role supabase_auth_admin nologin;
    create schema auth; grant usage on schema auth to anon, authenticated, supabase_auth_admin;
    create table auth.users (id uuid primary key, raw_user_meta_data jsonb default '{}');
    grant all on auth.users to supabase_auth_admin;
    create function auth.uid() returns uuid language sql stable as
      $$ select nullif(current_setting('request.jwt.claims', true)::jsonb ->> 'sub', '')::uuid $$;
    alter default privileges in schema public grant all on tables to anon, authenticated;
    alter default privileges in schema public grant all on sequences to anon, authenticated;
    alter default privileges in schema public grant all on functions to anon, authenticated;
    grant usage on schema public to anon, authenticated;
  `);
  for (const file of files) await db.exec(migration(file));
  return db;
}
const before = readdirSync(migrations)
  .filter((name) => name < "20261222")
  .sort();

const A = "00000000-0000-0000-0000-00000000000a";
const B = "00000000-0000-0000-0000-00000000000b";
const JSON_TABLES = [
  "hyrox_race_data",
  "training_goals",
  "training_log",
  "nutrition",
];
// Requête de l'API au nom d'un membre, avec l'en-tête du site à jour.
async function as(db, user, sql, params, headers = { "x-luxa-client": "8" }) {
  await db.query(
    "select set_config('request.jwt.claims', $1, false), set_config('request.headers', $2, false)",
    [JSON.stringify({ sub: user }), JSON.stringify(headers)],
  );
  await db.exec("set role authenticated");
  try {
    return (await db.query(sql, params)).rows;
  } finally {
    await db.exec(
      "reset role; select set_config('request.jwt.claims', '', false), set_config('request.headers', '', false);",
    );
  }
}
const code = (expected) => (error) => {
  assert.equal(error.code, expected, error.message);
  return true;
};
const verify = async (db) =>
  (await db.query(doc("verification.sql"))).rows.map((row) => row.resultat);
// Définition complète des fonctions et des déclencheurs du schéma public.
const definitions = async (db) =>
  (
    await db.query(`
      select pg_get_functiondef(p.oid) as definition, p.proacl::text as droits
      from pg_proc p where p.proname in ('keep_training_log_format', 'require_current_client')
      union all
      select pg_get_triggerdef(t.oid), t.tgenabled::text
      from pg_trigger t join pg_class c on c.oid = t.tgrelid
      where c.relnamespace = 'public'::regnamespace and not t.tgisinternal
      order by 1`)
  ).rows;

// Production d'aujourd'hui : migrations, puis les deux scripts du SQL Editor.
const production = await database(before);
await production.exec(
  doc("../2026-12-14-historique-sportif/protection-ancien-onglet.sql"),
);
await production.exec(
  doc("../2026-12-16-sessions-anciennes/protection-version-site.sql"),
);
await production.query("insert into auth.users (id) values ($1), ($2)", [A, B]);
await as(
  production,
  A,
  "insert into public.training_log (user_id, data) values ($1, $2)",
  [A, JSON.stringify({ format: 3, sessions: [1] })],
);
const installed = await definitions(production);

const fresh = await database([...before, TRIGGERS]);

await check("base neuve : mêmes protections qu'en production", async () => {
  // 2 fonctions ; 8 déclencheurs existants et 6 de require_current_client.
  assert.equal(installed.length, 2 + 14);
  assert.deepEqual(await definitions(fresh), installed);
  const strict = await fresh.query(
    doc(
      "../2026-12-16-sessions-anciennes/protection-version-site-verification.sql",
    ),
  );
  assert.deepEqual(
    strict.rows.map((row) => row.resultat),
    Array(7).fill("ok"),
  );
});

await check(
  "production : relancer les déclencheurs ne change rien",
  async () => {
    await production.exec(migration(TRIGGERS));
    assert.deepEqual(await definitions(production), installed);
  },
);

await check("vérification : échecs attendus avant les limites", async () => {
  assert.deepEqual(await verify(production), [
    "ok",
    "ok",
    "échec",
    "échec",
    "échec",
  ]);
});

const data = async (db) =>
  JSON.stringify(
    await Promise.all(
      ["profiles", "training_log"].map(
        async (table) =>
          (await db.query(`select * from public.${table} order by 1`)).rows,
      ),
    ),
  );
await check(
  "limites et droits : aucune donnée modifiée, 5 contrôles ok",
  async () => {
    const kept = await data(production);
    await production.exec(migration(LIMITS));
    await production.exec(migration(PRIVILEGES));
    assert.equal(await data(production), kept);
    await production.exec("begin transaction read only");
    try {
      assert.deepEqual(await verify(production), Array(5).fill("ok"));
    } finally {
      await production.exec("rollback");
    }
  },
);

const db = await database([...before, ...NEW]);

await check("inscription : le profil est créé par le déclencheur", async () => {
  // Comme Supabase Auth, qui n'a aucun droit sur la fonction ni sur la table.
  await db.exec("set role supabase_auth_admin");
  try {
    await db.query(
      `insert into auth.users (id, raw_user_meta_data) values ($1, '{"display_name":"Ana"}'), ($2, '{}')`,
      [A, B],
    );
  } finally {
    await db.exec("reset role");
  }
  const { rows } = await db.query(
    "select display_name from public.profiles order by id",
  );
  assert.deepEqual(rows, [{ display_name: "Ana" }, { display_name: null }]);
});

await check(
  "membre : toutes les opérations du site restent permises",
  async () => {
    await as(
      db,
      A,
      "update public.profiles set weight_kg = 70, limitations = $2 where id = $1",
      [
        A,
        [
          "genoux",
          "lombaires",
          "epaules",
          "coudes-poignets",
          "hanches",
          "cardio",
        ],
      ],
    );
    const [first] = await as(
      db,
      A,
      "insert into public.performances (user_id, bench_kg) values ($1, 100) returning updated_at",
      [A],
    );
    assert.ok(first.updated_at);
    await as(
      db,
      A,
      "update public.performances set bench_kg = 105 where user_id = $1",
      [A],
    );
    const history = await as(
      db,
      A,
      "select bench_kg::float as kg from public.performance_history order by id",
    );
    assert.deepEqual(history, [{ kg: 100 }, { kg: 105 }]);
    for (const table of JSON_TABLES) {
      await as(
        db,
        A,
        `insert into public.${table} (user_id, data) values ($1, '{}')`,
        [A],
      );
      const [row] = await as(
        db,
        A,
        `update public.${table} set data = '{"a":1}' where user_id = $1 returning data`,
        [A],
      );
      assert.deepEqual(row.data, { a: 1 });
      await as(db, A, `delete from public.${table} where user_id = $1`, [A]);
    }
    await as(
      db,
      A,
      "delete from public.performance_history where user_id = $1",
      [A],
    );
    await as(db, A, "delete from public.performances where user_id = $1", [A]);
  },
);

await check("membre : droits inutiles refusés", async () => {
  const refused = [
    "truncate public.training_log",
    "create trigger t before insert on public.training_log for each row execute function public.set_updated_at()",
    "delete from public.profiles",
    "insert into public.performance_history (user_id) values ('" + A + "')",
    "update public.performance_history set bench_kg = 1",
    "select setval('public.performance_history_id_seq', 1)",
  ];
  for (const sql of refused)
    await assert.rejects(as(db, A, sql), code("42501"), sql);
});

await check("visiteur : aucun accès aux 7 tables", async () => {
  await db.exec("set role anon");
  try {
    for (const table of [
      ...JSON_TABLES,
      "profiles",
      "performances",
      "performance_history",
    ])
      await assert.rejects(
        db.query(`select * from public.${table}`),
        code("42501"),
      );
  } finally {
    await db.exec("reset role");
  }
});

await check("isolation : un membre ne voit pas les autres (RLS)", async () => {
  await as(
    db,
    B,
    "insert into public.nutrition (user_id, data) values ($1, '{}')",
    [B],
  );
  assert.deepEqual(await as(db, A, "select * from public.nutrition"), []);
  await assert.rejects(
    as(
      db,
      A,
      "insert into public.training_goals (user_id, data) values ($1, '{}')",
      [B],
    ),
    code("42501"),
  );
});

// Journal de même forme que celui du site, jusqu'à `size` caractères.
const session = (n) => ({
  id: `hybrid|2027-06-12|${n}|3`,
  program: "hybrid",
  title: "Matin · Course à pied, séance au seuil",
  date: "2026-12-22T07:30:00.000Z",
  items: Array.from({ length: 8 }, (_, i) => ({
    key: `squat-${i}`,
    label: "Fentes marchées avec sac, 100 m à allure régulière",
    done: true,
    target: { sets: 4, reps: 8, load: 82.5 },
    actual: { load: 82.5, reps: 8, series: [8, 8, 8, 7] },
  })),
  rpe: 7,
});
function journal(size) {
  const count = Math.floor(size / (JSON.stringify(session(1000)).length + 1));
  return JSON.stringify({
    format: 3,
    sessions: Array.from({ length: count }, (_, n) => session(n)),
  });
}
await check(
  "journal : le plus gros qu'un navigateur garde est accepté",
  async () => {
    const text = journal(5 * 1024 * 1024);
    assert.ok(text.length > 5.1e6 && text.length <= 5 * 1024 * 1024 + 100);
    const [{ bytes }] = await as(
      db,
      A,
      "insert into public.training_log (user_id, data) values ($1, $2) returning octet_length(data::text) as bytes",
      [A, text],
    );
    console.log(
      `     ${text.length} caractères → ${bytes} octets sur ${8 * 1024 * 1024}`,
    );
    assert.ok(bytes < 8 * 1024 * 1024);
  },
);

await check(
  "taille : au-delà de la limite, refus sans rien écrire",
  async () => {
    // Texte JSON de taille exacte : {"a": "xxx"} compte 9 octets autour des x.
    const sized = (bytes) => JSON.stringify({ a: "x".repeat(bytes - 9) });
    const limits = {
      hyrox_race_data: 1,
      training_goals: 1,
      nutrition: 1,
      training_log: 8,
    };
    for (const [table, megabytes] of Object.entries(limits)) {
      const limit = megabytes * 1024 * 1024;
      await as(db, A, `delete from public.${table} where user_id = $1`, [A]);
      const [row] = await as(
        db,
        A,
        `insert into public.${table} (user_id, data) values ($1, $2) returning octet_length(data::text) as bytes`,
        [A, sized(limit)],
      );
      assert.equal(row.bytes, limit, table);
      await assert.rejects(
        as(db, A, `update public.${table} set data = $2 where user_id = $1`, [
          A,
          sized(limit + 1),
        ]),
        code("23514"),
      );
      const [kept] = await as(
        db,
        A,
        `select octet_length(data::text) as bytes from public.${table}`,
      );
      assert.equal(kept.bytes, limit, table);
    }
    await assert.rejects(
      as(db, A, "update public.profiles set limitations = $2 where id = $1", [
        A,
        Array(7).fill("genoux"),
      ]),
      code("23514"),
    );
  },
);

await check("ligne existante trop grande : tout est annulé", async () => {
  const other = await database([...before, TRIGGERS]);
  await other.query("insert into auth.users (id) values ($1)", [A]);
  await other.query(
    "insert into public.nutrition (user_id, data) values ($1, $2)",
    [A, JSON.stringify({ a: "x".repeat(1024 * 1024) })],
  );
  await assert.rejects(other.exec(migration(LIMITS)), code("23514"));
  await other.exec("rollback");
  const { rows } = await other.query(
    "select conname from pg_constraint where conname like '%_size_check' or conname like '%_count_check'",
  );
  assert.deepEqual(rows, []);
  await other.close();
});

await check("suppression du compte : tout part avec lui", async () => {
  await db.query("delete from auth.users where id = $1", [A]);
  for (const table of [...JSON_TABLES, "performances", "performance_history"]) {
    const { rows } = await db.query(
      `select 1 from public.${table} where user_id = $1`,
      [A],
    );
    assert.deepEqual(rows, [], table);
  }
});

console.log(`\n${passed} vérifications réussies.`);
