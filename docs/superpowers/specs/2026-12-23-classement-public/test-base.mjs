// Teste la migration du classement public, verification.sql et retour-arriere.sql sur
// un PostgreSQL 17 en mémoire (PGlite). Jamais de réseau, jamais la base réelle.
//   npm i --prefix <dossier temporaire> @electric-sql/pglite@0.3
//   node test-base.mjs <dossier temporaire>
// Le calcul des places est testé dans ../2026-12-23-podium-dashboard/test-base.mjs ;
// ici, il doit rester identique.
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { Reference } from "../../../../tests/unit/ranking-helpers.mjs";

const { PGlite } = await import(
  pathToFileURL(
    join(
      resolve(process.argv[2]),
      "node_modules/@electric-sql/pglite/dist/index.js",
    ),
  )
);
const here = import.meta.dirname;
const migrations = join(here, "../../../../supabase/migrations");
const read = (path) => readFileSync(join(here, path), "utf8");
const migration = (file) => readFileSync(join(migrations, file), "utf8");
const PUBLIC = "20261223170000_public_board.sql";
// Demandent des extensions de Supabase (tâches planifiées) ou ne concernent pas le
// podium : absentes de cette base.
const SKIPPED = /invitation_code|member_backups|daily_backup_schedule/;

let passed = 0;
const check = async (name, fn) => {
  await fn();
  passed += 1;
  console.log(`ok - ${name}`);
};

// ---------- Base et rôles ----------

// Supabase minimal : rôles, auth.users, auth.uid() lu dans le jeton, et droits
// accordés d'office sur tout nouvel objet (le cas le plus large).
const db = new PGlite();
await db.exec(`
  create role anon nologin; create role authenticated nologin;
  create role service_role nologin bypassrls;
  create role supabase_auth_admin nologin;
  create schema auth;
  grant usage on schema auth to anon, authenticated, service_role, supabase_auth_admin;
  create table auth.users (id uuid primary key, raw_user_meta_data jsonb default '{}');
  create function auth.uid() returns uuid language sql stable as
    $$ select (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')::uuid $$;
  alter default privileges in schema public
    grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public
    grant all on functions to anon, authenticated, service_role;
  grant usage on schema public to anon, authenticated, service_role;
`);
for (const file of readdirSync(migrations).sort())
  if (file < PUBLIC && !SKIPPED.test(file)) await db.exec(migration(file));

async function withRole(role, user, sql, params) {
  await db.query("select set_config('request.jwt.claims', $1, false)", [
    user ? JSON.stringify({ sub: user }) : "",
  ]);
  await db.exec(`set role ${role}`);
  try {
    return (await db.query(sql, params)).rows;
  } finally {
    await db.exec(
      "reset role; select set_config('request.jwt.claims', '', false)",
    );
  }
}
const as = (user, sql, params) => withRole("authenticated", user, sql, params);
const DENIED = (error) => {
  assert.equal(error.code, "42501", error.message);
  return true;
};
const verify = async () => (await db.query(read("verification.sql"))).rows;

const visitor = (sql, params) => withRole("anon", null, sql, params);

// Tables, colonnes, droits, règles et fonctions de la base.
const catalogue = async () =>
  (
    await db.query(`
      select c.relname::text as name, c.relacl::text as rights, c.relrowsecurity::text as rule
      from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'i')
      union all
      select a.attrelid::regclass || '.' || a.attname, a.attacl::text, a.atttypid::regtype || a.attnotnull::text
      from pg_attribute a join pg_class c on c.oid = a.attrelid
      where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' and a.attnum > 0 and not a.attisdropped
      union all
      select tablename || '.' || policyname, cmd || roles::text, coalesce(qual, '') || coalesce(with_check, '')
      from pg_policies
      union all
      select p.oid::regprocedure::text, p.proacl::text, pg_get_functiondef(p.oid)
      from pg_proc p where p.pronamespace = 'public'::regnamespace
      order by 1`)
  ).rows;

// ---------- Avant : un podium entre membres, sous un pseudonyme saisi ----------

const ids = {};
async function member(
  name,
  { shown = name, sex = "homme", age = 28, records } = {},
) {
  const id = `00000000-0000-4000-9000-${String(Object.keys(ids).length + 1).padStart(12, "0")}`;
  ids[name] = id;
  await db.query(
    "insert into auth.users (id, raw_user_meta_data) values ($1, $2)",
    [id, JSON.stringify({ display_name: shown })],
  );
  await as(id, "update public.profiles set sex = $2, age = $3 where id = $1", [
    id,
    sex,
    age,
  ]);
  const [squat, bench, deadlift, tenKm, hyrox] = records ?? [
    100, 80, 150, 2700, 5000,
  ];
  await as(
    id,
    `insert into public.performances
       (user_id, squat_kg, bench_kg, deadlift_kg, ten_km_seconds, hyrox_seconds) values ($1, $2, $3, $4, $5, $6)`,
    [id, squat, bench, deadlift, tenKm, hyrox],
  );
}
await member("Ana", { sex: "femme", records: [100, 60, 130, 2700, 5100] });
await member("Bruno", { records: [160, 110, 200, 2500, 4300] });
await member("Carl", { records: [160, 120.5, 180, 2400, 4500] });
await member("Dina", { sex: "femme" });
await as(
  ids.Bruno,
  "insert into public.hyrox_race_data (user_id, data) values ($1, $2)",
  [
    ids.Bruno,
    JSON.stringify({
      version: 1,
      profile: { format: "solo", division: "open" },
      segments: Reference.EVENTS.hyrox.map((id, index) => ({
        id,
        kind: "station",
        seconds: 240 + index,
      })),
    }),
  ],
);
const SKILLS = [
  "total",
  ...Reference.EVENTS.strength,
  ...Reference.EVENTS.running,
  "hyrox",
  ...Reference.EVENTS.hyrox,
];
const BOARD = "select * from public.member_board($1, $2, $3)";
const everyBoard = async () => {
  const lines = [];
  for (const skill of SKILLS)
    for (const category of [null, "femme", "homme"])
      for (const row of await as(ids.Dina, BOARD, [skill, category, "open"]))
        lines.push({ skill, category, ...row });
  return lines;
};
for (const name of ["Ana", "Bruno", "Carl"])
  await as(
    ids[name],
    "insert into public.podium_members (user_id, pseudonym) values ($1, $2)",
    [ids[name], name],
  );
const boardsBefore = await everyBoard();
const before = await catalogue();
const rowsOf = async () =>
  (
    await db.query(`select (select count(*) from public.profiles) as profiles,
      (select count(*) from public.performances) as performances,
      (select count(*) from public.hyrox_race_data) as races`)
  ).rows[0];
const rowsBefore = await rowsOf();

await check("vérification : en échec avant l'installation", async () => {
  const results = (await verify()).map(({ resultat }) => resultat);
  assert.deepEqual(results, ["ok", "échec", "ok", "échec", "échec", "échec"]);
});

// ---------- Installation ----------

await db.exec(migration(PUBLIC));
await check("installation : chaque contrôle est ok", async () => {
  assert.deepEqual(
    (await verify()).filter(({ resultat }) => resultat !== "ok"),
    [],
  );
});
await check("rien d'autre ne change dans la base", async () => {
  const others = (lines) =>
    lines.filter(({ name }) => !/podium|member_board/i.test(name));
  assert.ok(
    others(before).length > 100,
    `${others(before).length} éléments comparés`,
  );
  assert.deepEqual(others(await catalogue()), others(before));
  assert.deepEqual(await rowsOf(), rowsBefore);
});
await check("l'ancien accord ne vaut pas pour le public", async () => {
  assert.deepEqual(await everyBoard(), []);
  assert.deepEqual(await visitor(BOARD, ["squat", null, null]), []);
});

// ---------- Accepter, sans rien écrire ----------

const accept = (name, user = name) =>
  as(ids[user], "insert into public.podium_members (user_id) values ($1)", [
    ids[name],
  ]);
const leave = (name) =>
  as(ids[name], "delete from public.podium_members where user_id = $1", [
    ids[name],
  ]);
const names = async (skill, ask = visitor) =>
  (await ask(BOARD, [skill, null, null])).map(({ pseudonym }) => pseudonym);

await check(
  "accepter suffit : mêmes places qu'avant, sous le nom du compte",
  async () => {
    for (const name of ["Ana", "Bruno", "Carl"]) await accept(name);
    assert.ok(
      boardsBefore.length > 30,
      `${boardsBefore.length} lignes comparées`,
    );
    assert.deepEqual(await everyBoard(), boardsBefore);
  },
);
await check("le nom suit celui du compte", async () => {
  await as(
    ids.Carl,
    "update public.profiles set display_name = 'Carlito' where id = $1",
    [ids.Carl],
  );
  assert.deepEqual(await names("bench"), ["Carlito", "Bruno", "Ana"]);
});
await check("noms vides, invisibles ou en double", async () => {
  const cases = [
    [null, "Athlète"],
    ["   ", "Athlète"],
    ["\u200b\u2060", "Athlète"],
    ["  Bru\u200bno\u202e ", "Bruno"],
    ["Zoé 🏋️ d'Arc", "Zoé 🏋️ d'Arc"],
  ];
  for (const [shown, expected] of cases) {
    await db.query(
      "update public.profiles set display_name = $2 where id = $1",
      [ids.Ana, shown],
    );
    assert.ok((await names("bench")).includes(expected), JSON.stringify(shown));
  }
  await db.query(
    "update public.profiles set display_name = 'Bruno' where id = $1",
    [ids.Ana],
  );
  assert.deepEqual(await names("bench"), ["Carlito", "Bruno", "Bruno"]);
  const own = await as(ids.Ana, BOARD, ["bench", null, null]);
  assert.deepEqual(
    own.map(({ is_me }) => is_me),
    [false, false, true],
  );
});
await check("personne n'accepte à la place d'un autre", async () => {
  await assert.rejects(accept("Dina", "Ana"), DENIED);
  await assert.rejects(
    visitor("insert into public.podium_members (user_id) values ($1)", [
      ids.Dina,
    ]),
    DENIED,
  );
  await assert.rejects(
    as(ids.Ana, "update public.podium_members set joined_at = now()"),
    DENIED,
  );
  await assert.rejects(accept("Ana"), ({ code }) => code === "23505");
});

// ---------- Ce qu'un visiteur peut lire ----------

await check(
  "visiteur : les mêmes lignes qu'un membre, rien de plus",
  async () => {
    for (const skill of SKILLS) {
      const rows = await visitor(BOARD, [skill, null, null]);
      assert.deepEqual(
        rows,
        await as(ids.Dina, BOARD, [skill, null, null]),
        skill,
      );
      for (const row of rows) {
        assert.deepEqual(Object.keys(row), [
          "place",
          "pseudonym",
          "is_me",
          "load_kg",
          "seconds",
        ]);
        assert.equal(row.is_me, false);
      }
    }
  },
);
await check("visiteur : aucune table ne s'ouvre", async () => {
  const { rows } = await db.query(
    "select relname::text as name from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r'",
  );
  assert.ok(rows.length >= 10, `${rows.length} tables essayées`);
  for (const { name } of rows) {
    const seen = await visitor(`select from public.${name}`).catch(
      (error) => DENIED(error) && [],
    );
    assert.deepEqual(seen, [], name);
  }
});
await check("un membre ne lit que son propre accord", async () => {
  assert.equal(
    (await as(ids.Ana, "select * from public.podium_members")).length,
    1,
  );
  assert.equal(
    (await as(ids.Dina, "select * from public.podium_members")).length,
    0,
  );
});
await check("à partir de 18 ans, même pour ceux qui ont accepté", async () => {
  await member("Paul", { age: 17, records: [200, 150, 250, 2000, 4000] });
  await member("Lea", { age: null, records: [200, 150, 250, 2000, 4000] });
  for (const name of ["Paul", "Lea"]) await accept(name);
  for (const skill of SKILLS)
    assert.ok(!/Paul|Lea/.test(await names(skill)), skill);
});
await check(
  "refuser après coup ou tout effacer : absent aussitôt",
  async () => {
    await leave("Bruno");
    assert.deepEqual(await names("bench"), ["Carlito", "Bruno"]); // le second est Ana
    await as(ids.Carl, "select public.erase_my_rankings()");
    assert.deepEqual(await names("bench"), ["Bruno"]);
    await db.query("delete from auth.users where id = $1", [ids.Ana]);
    assert.deepEqual(await names("bench"), []);
  },
);
await check(
  "cinquante places pour un visiteur, plus la sienne pour un membre",
  async () => {
    for (let index = 0; index < 60; index += 1) {
      const name = `M${String(index).padStart(3, "0")}`;
      await member(name, { records: [200, 100, 200, 2400 + index, 4000] });
      await accept(name);
    }
    assert.equal((await names("tenKm")).length, 50);
    const own = await as(ids.M059, BOARD, ["tenKm", null, null]);
    assert.equal(own.length, 51);
    assert.ok(own.at(-1).is_me && Number(own.at(-1).place) === 60);
  },
);

// ---------- Retour en arrière ----------

await check(
  "retour en arrière : la base d'avant, fermée aux visiteurs",
  async () => {
    await db.exec(read("retour-arriere.sql"));
    assert.deepEqual(await catalogue(), before);
    await assert.rejects(visitor(BOARD, ["squat", null, null]), DENIED);
    await db.exec(migration(PUBLIC));
    assert.ok((await verify()).every(({ resultat }) => resultat === "ok"));
  },
);

console.log(`${passed} contrôles réussis`);
