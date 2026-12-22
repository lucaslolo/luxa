// Teste les copies de sauvegarde et leur restauration sur un PostgreSQL 17 en
// mémoire (PGlite). Jamais de réseau, jamais la base réelle. La planification
// (pg_cron) n'existe pas dans PGlite : elle se vérifie dans Supabase.
//   npm i --prefix <dossier temporaire> @electric-sql/pglite@0.3
//   node test-sauvegardes.mjs <dossier temporaire>
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const { PGlite } = await import(
  pathToFileURL(
    join(process.argv[2], "node_modules/@electric-sql/pglite/dist/index.js"),
  )
);
const migrations = join(import.meta.dirname, "../../../../supabase/migrations");
const files = readdirSync(migrations)
  .filter((name) => name <= "20261222181000_member_backups.sql")
  .sort();

const db = new PGlite();
await db.exec(`
  create role anon nologin; create role authenticated nologin;
  create role service_role nologin bypassrls; create role supabase_auth_admin nologin;
  create schema extensions;
  create function extensions.gen_random_bytes(n integer) returns bytea language sql as
    $$ select substr(sha256(random()::text::bytea), 1, n) $$;
  create schema auth; grant usage on schema auth to anon, authenticated, service_role;
  create table auth.users (id uuid primary key, email text,
    created_at timestamptz default now(), raw_user_meta_data jsonb default '{}');
  create function auth.uid() returns uuid language sql stable as
    $$ select nullif(current_setting('request.jwt.claims', true)::jsonb ->> 'sub', '')::uuid $$;
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
  grant usage on schema public to anon, authenticated, service_role;
`);
for (const file of files)
  await db.exec(readFileSync(join(migrations, file), "utf8"));
// Les comptes d'essai sont créés sans code d'invitation.
await db.exec("update public.invitation_code set active = false");

let passed = 0;
const check = async (name, fn) => {
  await fn();
  passed += 1;
  console.log(`ok - ${name}`);
};
const rows = async (sql, params) => (await db.query(sql, params)).rows;
const value = async (sql, params) =>
  Object.values((await rows(sql, params))[0])[0];

const A = "00000000-0000-0000-0000-00000000000a";
const B = "00000000-0000-0000-0000-00000000000b";
const NEW = "00000000-0000-0000-0000-00000000000c";
const P = "10000000-0000-0000-0000-000000000001";
const TABLES = {
  profiles: "id",
  performances: "user_id",
  performance_history: "user_id",
  hyrox_race_data: "user_id",
  training_goals: "user_id",
  training_log: "user_id",
  nutrition: "user_id",
  ranking_performances: "user_id",
  ranking_choices: "user_id",
  ranking_results: "user_id",
};
const state = async (user) => {
  const all = {};
  for (const [table, column] of Object.entries(TABLES))
    all[table] = await value(
      `select coalesce(jsonb_agg(to_jsonb(t) order by to_jsonb(t)::text), '[]')::text
       from public.${table} t where ${column} = $1`,
      [user],
    );
  return all;
};

for (const [id, name] of [
  [A, "Ana"],
  [B, "Bob"],
]) {
  await db.query(
    "insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, $3)",
    [id, `${name}@example.test`, JSON.stringify({ display_name: name })],
  );
  await db.query(
    "update public.profiles set weight_kg = 81.5, limitations = '{genoux,cardio}' where id = $1",
    [id],
  );
  await db.query(
    "insert into public.performances (user_id, bench_kg) values ($1, 100.5)",
    [id],
  );
  await db.query(
    "update public.performances set bench_kg = 102.5 where user_id = $1",
    [id],
  );
  for (const table of [
    "hyrox_race_data",
    "training_goals",
    "training_log",
    "nutrition",
  ])
    await db.query(
      `insert into public.${table} (user_id, data) values ($1, '{"format":3,"note":"l''été é"}')`,
      [id],
    );
  await db.query(
    `insert into public.ranking_performances (user_id, id, discipline, event, category,
       performed_on, age, body_weight_kg, load_kg, conditions, noted_at)
     values ($1, $2, 'strength', 'bench', 'homme', '2026-12-01', 30, 81.5, 102.5, '{}', now())`,
    [id, P],
  );
  await db.query(
    `insert into public.ranking_choices (user_id, id, kind, performance_id, value, noted_at)
     values ($1, $2, 'confirmation', $2, '{}', now())`,
    [id, P],
  );
  await db.query(
    `insert into public.ranking_results (user_id, discipline, position, cause, covers,
       engine_version, assessments, standing)
     values ($1, 'strength', 1, 'performance', array[$2::uuid], 1, '[]', '{}')`,
    [id, P],
  );
}
const beforeA = await state(A);
const beforeB = await state(B);
let copy;

await check("toutes les tables des membres sont trouvées", async () => {
  const found = await rows("select table_name from backups.member_tables()");
  assert.deepEqual(
    found.map((row) => row.table_name).sort(),
    Object.keys(TABLES).sort(),
  );
});

await check(
  "la copie contient les deux membres, sans mot de passe",
  async () => {
    copy = await value("select backups.take_copy()");
    assert.equal(
      await value(
        "select count(*)::int from backups.member_rows where copy_id = $1",
        [copy],
      ),
      22,
    );
    const account = await value(
      "select rows from backups.member_rows where table_name = 'auth.users' and user_id = $1",
      [A],
    );
    assert.deepEqual(Object.keys(account[0]).sort(), ["created_at", "email"]);
  },
);

await check(
  "tout effacé puis restauré : identique, dates comprises",
  async () => {
    for (const table of Object.keys(TABLES))
      await db.exec(`delete from public.${table}`);
    await db.query("select backups.restore_member($1, $2)", [copy, A]);
    assert.deepEqual(await state(A), beforeA);
    assert.equal((await state(B)).profiles, "[]");
    await db.query("select backups.restore_member($1, $2)", [copy, B]);
    assert.deepEqual(await state(B), beforeB);
  },
);

await check(
  "données abîmées : restaurées, et retour en arrière possible",
  async () => {
    await db.query(
      `update public.training_log set data = '{"format":3}' where user_id = $1`,
      [A],
    );
    await db.query(
      "update public.performances set bench_kg = 1 where user_id = $1",
      [A],
    );
    const damaged = await state(A);
    const undo = await value("select backups.restore_member($1, $2)", [
      copy,
      A,
    ]);
    assert.deepEqual(await state(A), beforeA);
    assert.deepEqual(await state(B), beforeB);
    await db.query("select backups.restore_member($1, $2)", [undo, A]);
    assert.deepEqual(await state(A), damaged);
    await db.query("select backups.restore_member($1, $2)", [copy, A]);
  },
);

await check(
  "les déclencheurs sont réactivés après une restauration",
  async () => {
    assert.equal(
      await value(
        `select count(*)::int from pg_trigger t join pg_class c on c.oid = t.tgrelid
       where c.relnamespace = 'public'::regnamespace and t.tgenabled <> 'O'`,
      ),
      0,
    );
  },
);

await check(
  "une colonne ajoutée depuis la copie garde sa valeur par défaut",
  async () => {
    await db.exec(
      "alter table public.nutrition add column extra text not null default 'x'",
    );
    await db.query("select backups.restore_member($1, $2)", [copy, A]);
    assert.equal(
      await value("select extra from public.nutrition where user_id = $1", [A]),
      "x",
    );
    await db.exec("alter table public.nutrition drop column extra");
  },
);

await check(
  "compte perdu puis recréé : données remises sur le nouveau",
  async () => {
    await db.query("delete from auth.users where id = $1", [B]);
    await assert.rejects(
      db.query("select backups.restore_member($1, $2)", [copy, B]),
      /n'existe plus/,
    );
    await db.query(
      "insert into auth.users (id, email) values ($1, 'Bob@example.test')",
      [NEW],
    );
    await db.query("select backups.restore_member($1, $2, $3)", [copy, B, NEW]);
    const expected = JSON.parse(JSON.stringify(beforeB).replaceAll(B, NEW));
    assert.deepEqual(await state(NEW), expected);
  },
);

await check("membre absent de la copie : refus, rien ne change", async () => {
  const now = await state(NEW);
  await assert.rejects(
    db.query("select backups.restore_member($1, $2)", [copy, NEW]),
    /ne contient pas/,
  );
  assert.deepEqual(await state(NEW), now);
});

await check(
  "copies fermées aux membres, aux visiteurs et à la clé de service",
  async () => {
    for (const role of ["anon", "authenticated", "service_role"])
      for (const sql of [
        "select * from backups.member_rows",
        "select * from backups.copies",
        "select backups.take_copy()",
        "select backups.run_daily()",
        `select backups.restore_member(${copy}, '${A}')`,
      ]) {
        await db.exec(`set role ${role}`);
        try {
          await assert.rejects(db.query(sql), /permission denied/);
        } finally {
          await db.exec("reset role");
        }
      }
  },
);

await check(
  "« Supprimer mon compte » efface aussi ses copies, pas celles des autres",
  async () => {
    await db.query("select set_config('request.jwt.claims', $1, false)", [
      JSON.stringify({ sub: A }),
    ]);
    await db.exec("set role authenticated");
    await db.query("select public.delete_my_account()");
    await db.exec("reset role");
    const left = (user) =>
      value(
        "select count(*)::int from backups.member_rows where user_id = $1",
        [user],
      );
    assert.equal(await left(A), 0);
    assert.equal(
      await value("select count(*)::int from auth.users where id = $1", [A]),
      0,
    );
    assert.ok((await left(B)) > 0);
  },
);

await check(
  "passage quotidien : une copie de plus, les vieilles partent",
  async () => {
    await db.exec("delete from backups.copies");
    await db.exec(`insert into backups.copies (taken_at, tables) values
    (now() - interval '15 days', '{}'), (now() - interval '13 days', '{}')`);
    await db.exec("select backups.run_daily()");
    assert.equal(await value("select count(*)::int from backups.copies"), 2);
  },
);

await check(
  "trop de place : les plus anciennes partent, trois restent",
  async () => {
    // Texte aléatoire, incompressible : environ 45 Mo par copie.
    await db.exec(`
    delete from backups.copies;
    insert into backups.copies (taken_at, tables)
      select now() - make_interval(hours => 10 - n), '{}' from generate_series(1, 6) n;
    insert into backups.member_rows
      select c.id, 'nutrition', gen_random_uuid(), to_jsonb((select string_agg(
        encode(sha256((c.id || ' ' || k || ' ' || n)::text::bytea), 'base64'), '')
        from generate_series(1, 200000) n))
      from backups.copies c, generate_series(1, 5) k`);
    const total = await value(
      "select sum(pg_column_size(rows))::bigint::text from backups.member_rows",
    );
    assert.ok(Number(total) > 200 * 1024 * 1024, total);
    await db.exec("select backups.run_daily()");
    const kept = await value("select count(*)::int from backups.copies");
    assert.ok(kept >= 3 && kept < 7, String(kept));
  },
);

console.log(`${passed} vérifications réussies`);
