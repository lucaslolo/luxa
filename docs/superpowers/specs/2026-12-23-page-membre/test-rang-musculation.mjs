// Teste 20261223231000_muscle_rank.sql sur un PostgreSQL 17 en mémoire (PGlite).
// Jamais de réseau, jamais la base réelle.
//   npm i --prefix <dossier temporaire> @electric-sql/pglite@0.3
//   node test-rang-musculation.mjs <dossier temporaire>
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { runInNewContext } from "node:vm";

const root = join(import.meta.dirname, "../../../..");
const { PGlite } = await import(
  pathToFileURL(
    join(
      resolve(process.argv[2]),
      "node_modules/@electric-sql/pglite/dist/index.js",
    ),
  )
);
const window = {};
for (const file of ["exercise-library", "physique-engine"])
  runInNewContext(readFileSync(join(root, `js/${file}.js`), "utf8"), {
    window,
  });
const Engine = window.LuxaPhysiqueEngine;
const migrations = join(root, "supabase/migrations");
const migration = (file) => readFileSync(join(migrations, file), "utf8");
const RANK = "20261223231000_muscle_rank.sql";
// Demandent des extensions de Supabase, ou ne concernent pas cette page.
const SKIPPED =
  /invitation_code|member_backups|daily_backup_schedule|ranking_proofs/;
const check = async (name, fn) => {
  await fn();
  console.log(`ok - ${name}`);
};

// Supabase minimal, avec des droits accordés d'office sur tout nouvel objet.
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
  if (file < RANK && !SKIPPED.test(file)) await db.exec(migration(file));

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
const visitor = (sql, params) => withRole("anon", null, sql, params);
const denied = (error) => {
  assert.equal(error.code, "42501", error.message);
  return true;
};

const me = "00000000-0000-4000-9000-000000000001";
const other = "00000000-0000-4000-9000-000000000002";
for (const id of [me, other]) {
  await db.query("insert into auth.users (id) values ($1)", [id]);
  await db.query("update public.profiles set age = 30 where id = $1", [id]);
}
await as(me, "insert into public.podium_members (user_id) values ($1)", [me]);
await as(
  me,
  "insert into public.member_pages (user_id, bio, show_weight) values ($1, 'Moi', true)",
  [me],
);
const [{ page_id: page }] = await as(
  me,
  "select page_id from public.podium_members",
);
const read = async () =>
  (await visitor("select public.member_page($1) as page", [page]))[0].page;
const before = await read();
await db.exec(migration(RANK));

const MAJORS = [...Engine.MAJOR_GROUPS];
const notes = (note) => Object.fromEntries(MAJORS.map((key) => [key, note]));
const SECRET = { ...notes(7), biceps: 3 };
await as(
  me,
  "insert into public.training_log (user_id, data) values ($1, $2)",
  [
    me,
    JSON.stringify({
      assessments: [
        {
          id: "a",
          on: "2026-12-01",
          at: "2026-12-01T10:00:00.000Z",
          muscles: SECRET,
        },
      ],
    }),
  ],
);

await check(
  "au départ : la page ne change pas, le rang reste caché",
  async () => {
    assert.deepEqual(await read(), { ...before, muscle_rank: null });
  },
);
await check("choix coché : le rang seul, jamais les notes", async () => {
  await as(
    me,
    "update public.member_pages set show_muscle_rank = true where user_id = $1",
    [me],
  );
  const rank = Engine.scoreAssessment({ muscles: SECRET }).rank;
  assert.equal(rank, "elite");
  assert.deepEqual(await read(), { ...before, muscle_rank: rank });
});
await check("sans journal, ou sans notes complètes : aucun rang", async () => {
  await db.query("update public.training_log set data = '{}'");
  assert.equal((await read()).muscle_rank, null);
  await db.query("delete from public.training_log");
  assert.equal((await read()).muscle_rank, null);
});
await check("droits : fonction, notes et choix fermés aux autres", async () => {
  for (const call of [visitor, (sql) => as(other, sql)])
    await assert.rejects(call("select public.muscle_rank('{}')"), denied);
  await assert.rejects(visitor("select * from public.training_log"), denied);
  assert.deepEqual(
    await as(
      other,
      "update public.member_pages set show_muscle_rank = false returning 1",
    ),
    [],
  );
});

// Tirage fixe : notes absentes ou refusées, dates égales, formes inattendues.
let seed = 11;
const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const pick = (list) => list[Math.floor(random() * list.length)];
const rankOf = async (log) =>
  (
    await db.query("select public.muscle_rank($1) as rank", [
      JSON.stringify(log),
    ])
  ).rows[0].rank;
const expected = (log) => {
  const latest = Engine.latestComplete(log);
  return latest ? Engine.scoreAssessment(latest).rank : null;
};
await check("3 000 journaux : même rang que « Mes badges »", async () => {
  const seen = new Map();
  for (let index = 0; index < 3000; index += 1) {
    const base = pick([1, 3, 4, 5, 6, 7, 8, 9, 10]);
    const note = () =>
      random() < 0.03
        ? pick([null, "7", 0, 11, 5.5, -1])
        : Math.min(10, Math.max(1, base + pick([0, 0, 0, 1, -1])));
    const log = {
      assessments: Array.from(
        { length: Math.floor(random() * 4) },
        (_, at) => ({
          id: `assessment|${at}`,
          on: pick(["2026-12-01", "2026-12-02"]),
          at: pick(["2026-12-02T08:00:00.000Z", "2026-12-02T09:00:00.000Z"]),
          muscles: Object.fromEntries(
            [...MAJORS, "biceps", "triceps", "forearms", "abs", "calves"]
              .filter((key) => MAJORS.includes(key) || random() < 0.5)
              .map((key) => [key, note()]),
          ),
        }),
      ),
    };
    const rank = await rankOf(log);
    assert.equal(rank, expected(log), JSON.stringify(log));
    seen.set(rank, (seen.get(rank) ?? 0) + 1);
  }
  assert.equal(seen.size, 8, "les sept rangs et l'absence de rang");
});
await check("seuils exacts, et formes inattendues sans erreur", async () => {
  for (const { key, from } of Engine.ASSESSMENT_RANKS) {
    // Moyenne exacte : la moitié des groupes un cran plus haut pour « ,5 ».
    const muscles = Object.fromEntries(
      MAJORS.map((name, index) => [
        name,
        index % 2 ? Math.ceil(from) : Math.floor(from),
      ]),
    );
    const log = {
      assessments: [{ id: "a", on: "2026-12-01", at: "x", muscles }],
    };
    assert.equal(await rankOf(log), key);
    assert.equal(expected(log), key);
  }
  for (const log of [
    {},
    [],
    "x",
    { assessments: {} },
    { assessments: [null, 3, "x", [], { muscles: "x" }, { muscles: [1] }] },
  ])
    assert.equal(await rankOf(log), null);
});
await check("retour en arrière : la page d'avant", async () => {
  await db.exec(
    readFileSync(
      join(import.meta.dirname, "retour-rang-musculation.sql"),
      "utf8",
    ),
  );
  assert.deepEqual(await read(), before);
});
