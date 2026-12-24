// Teste 20261223230000_ranking_proofs.sql sur un PostgreSQL 17 en mémoire (PGlite).
// Jamais de réseau, jamais la base réelle.
//   npm i --prefix <dossier temporaire> @electric-sql/pglite@0.3
//   node test-base.mjs <dossier temporaire>
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const { PGlite } = await import(
  pathToFileURL(
    join(
      resolve(process.argv[2]),
      "node_modules/@electric-sql/pglite/dist/index.js",
    ),
  )
);
const migrations = join(import.meta.dirname, "../../../../supabase/migrations");
const PROOFS = "20261223230000_ranking_proofs.sql";
// Demandent des extensions de Supabase, ou ne concernent pas le classement.
const SKIPPED = /invitation_code|member_backups|daily_backup_schedule/;
const check = async (name, fn) => {
  await fn();
  console.log(`ok - ${name}`);
};

// Supabase minimal, avec des droits accordés d'office sur tout nouvel objet. Storage :
// les colonnes et la fonction dont se sert la migration.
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
  create schema storage;
  create table storage.buckets (id text primary key, name text, public boolean,
    file_size_limit bigint, allowed_mime_types text[]);
  create table storage.objects (id uuid primary key default gen_random_uuid(),
    bucket_id text references storage.buckets, name text, metadata jsonb,
    created_at timestamptz default now());
  alter table storage.objects enable row level security;
  create function storage.foldername(name text) returns text[] language sql immutable as
    $$ select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1] $$;
  grant usage on schema storage to anon, authenticated, service_role;
  grant all on storage.objects, storage.buckets to anon, authenticated, service_role;
  alter default privileges in schema public
    grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public
    grant all on functions to anon, authenticated, service_role;
  grant usage on schema public to anon, authenticated, service_role;
`);
for (const file of readdirSync(migrations).sort())
  if (file < PROOFS && !SKIPPED.test(file))
    await db.exec(readFileSync(join(migrations, file), "utf8"));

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
const refused = (code, message) => (error) => {
  assert.equal(error.code, code, error.message);
  if (message) assert.match(error.message, message);
  return true;
};

const race = (format, division) =>
  JSON.stringify({
    profile: { format, division },
    segments: [{ id: "skiErg", kind: "station", seconds: 240 }],
  });
const id = (n) => `00000000-0000-4000-9000-00000000000${n}`;
const [owner, ana, max, outsider] = [1, 2, 3, 4].map(id);
for (const [user, name, squat] of [
  [owner, "tshoney", 160],
  [ana, "Ana", 150],
  // Même nom que l'administrateur : cela ne donne aucun droit.
  [max, "tshoney", 180],
  [outsider, "Tom", 200],
]) {
  await db.query(
    "insert into auth.users (id, raw_user_meta_data) values ($1, $2)",
    [user, JSON.stringify({ display_name: name })],
  );
  await db.query(
    "update public.profiles set sex = 'homme', birth_date = '1990-05-02', age = 36 where id = $1",
    [user],
  );
  await db.query(
    `insert into public.performances (user_id, squat_kg, bench_kg, deadlift_kg, five_km_seconds, hyrox_seconds)
     values ($1, $2, 100, 200, 1200, 4500)`,
    [user, squat],
  );
  await db.query("insert into public.hyrox_race_data values ($1, $2)", [
    user,
    race("solo", "open"),
  ]);
  if (user !== outsider)
    await db.query("insert into public.podium_members (user_id) values ($1)", [
      user,
    ]);
}
const board = async (skill, division = null) =>
  (
    await visitor(
      "select pseudonym, load_kg, seconds from public.member_board($1, null, $2)",
      [skill, division],
    )
  ).map((row) => [row.pseudonym, Number(row.load_kg ?? row.seconds)]);
const before = await board("squat");
await db.exec(readFileSync(join(migrations, PROOFS), "utf8"));
await db.query("insert into public.admins values ($1)", [owner]);

const upload = (user, path) =>
  as(
    user,
    `insert into storage.objects (bucket_id, name, metadata) values ('preuves', $1, '{"size": 1000}')`,
    [path],
  );
const submit = (user, path, skills) =>
  as(user, "select public.submit_proof($1, $2)", [path, skills]);
const send = async (user, file, skills) => {
  const path = `${user}/${file}`;
  await upload(user, path);
  await submit(user, path, skills);
  return path;
};
const decide = async (user, path, skills, ok, reason = null) =>
  (
    await as(user, "select public.decide_proof($1, $2, $3, $4) as n", [
      path,
      skills,
      ok,
      reason,
    ])
  )[0].n;
const own = async (user) =>
  (await as(user, "select public.my_proofs() as mine"))[0].mine;
const queue = (user) => as(user, "select * from public.proof_queue()");
const unused = async (user) =>
  (await as(user, "select * from public.unused_proofs() as name"))
    .map(({ name }) => name)
    .sort();

await check("installation : seul l'administrateur reste classé", async () => {
  assert.equal(before.length, 3);
  assert.deepEqual(await board("squat"), [["tshoney", 160]]);
});
await check(
  "le nom de l'administrateur, recopié, ne donne aucun droit",
  async () => {
    assert.equal((await own(max)).is_admin, false);
    assert.equal((await own(owner)).is_admin, true);
    assert.deepEqual(await queue(max), []);
    for (const sql of [
      "select * from public.admins",
      `insert into public.admins values ('${max}')`,
      "select * from public.declared_records()",
      "select * from public.podium_records()",
    ])
      await assert.rejects(as(max, sql), refused("42501"));
  },
);

let first;
await check(
  "envoi : la valeur vient de « Mes données », et rien n'est classé",
  async () => {
    first = await send(ana, "a.mp4", ["squat", "bench", "skiErg"]);
    assert.deepEqual(await board("squat"), [["tshoney", 160]]);
    const { proofs, marks } = await own(ana);
    assert.equal(marks.squat, 150);
    assert.deepEqual(
      proofs.map(({ skill, status, amount, division }) => [
        skill,
        status,
        amount,
        division,
      ]),
      [
        ["bench", "pending", 100, null],
        ["skiErg", "pending", 240, "open"],
        ["squat", "pending", 150, null],
      ],
    );
    assert.deepEqual(
      (await queue(owner)).map((row) => [row.pseudonym, row.skill]),
      [
        ["Ana", "bench"],
        ["Ana", "skiErg"],
        ["Ana", "squat"],
      ],
    );
  },
);
await check("un membre ne se valide pas lui-même", async () => {
  for (const user of [ana, max])
    await assert.rejects(
      decide(user, first, ["squat"], true),
      refused("42501"),
    );
  for (const sql of [
    "update public.ranking_proofs set status = 'approved'",
    `insert into public.ranking_proofs (user_id, skill, status, amount, path) values ('${ana}', 'marathon', 'approved', 9000, 'x')`,
  ])
    await assert.rejects(as(ana, sql), refused("42501"));
});
await check(
  "fichiers : lus par le membre et l'administrateur seulement",
  async () => {
    const files = (user) => as(user, "select name from storage.objects");
    assert.equal((await files(ana)).length, 1);
    assert.equal((await files(owner)).length, 1);
    assert.deepEqual(await files(max), []);
    assert.deepEqual(await visitor("select name from storage.objects"), []);
    assert.deepEqual(
      await as(max, "delete from storage.objects returning name"),
      [],
    );
    // Dossier d'un autre, ou membre hors du classement.
    await assert.rejects(upload(max, `${ana}/b.mp4`), refused("42501"));
    await assert.rejects(
      upload(outsider, `${outsider}/b.mp4`),
      refused("42501"),
    );
  },
);
await check("envoi refusé : fichier ou record invalide", async () => {
  const file = refused("P0001", /luxa-proof-file/);
  const record = refused("P0001", /luxa-proof-record/);
  await assert.rejects(submit(max, first, ["squat"]), file);
  await assert.rejects(submit(max, `${max}/absent.mp4`, ["squat"]), file);
  await assert.rejects(submit(ana, first, ["deadlift"]), file);
  await upload(max, `${max}/m.mp4`);
  for (const skills of [["marathon"], ["inconnu"], ["total"], [], null])
    await assert.rejects(submit(max, `${max}/m.mp4`, skills), record);
  await assert.rejects(
    visitor("select public.submit_proof('x', '{squat}')"),
    refused("42501"),
  );
});
await check("décision : chaque performance à part", async () => {
  assert.equal(await decide(owner, first, ["squat", "skiErg"], true), 2);
  assert.equal(
    await decide(owner, first, ["bench"], false, " Barre coupée "),
    1,
  );
  assert.equal(await decide(owner, first, ["squat"], false), 0);
  assert.deepEqual(await board("squat"), [
    ["tshoney", 160],
    ["Ana", 150],
  ]);
  assert.deepEqual(await board("bench"), [["tshoney", 100]]);
  assert.deepEqual(await board("skiErg", "open"), [
    ["Ana", 240],
    ["tshoney", 240],
  ]);
  const { proofs } = await own(ana);
  assert.equal(
    proofs.find(({ skill }) => skill === "bench").reason,
    "Barre coupée",
  );
  // Le total demande les trois mouvements validés.
  assert.deepEqual(await board("total"), [["tshoney", 460]]);
});
await check("le fichier jugé est à effacer, celui des autres non", async () => {
  assert.deepEqual(await unused(ana), [first]);
  // m.mp4 n'a aucune ligne depuis moins d'une heure : peut-être en cours d'envoi.
  assert.deepEqual(await unused(owner), [first]);
  await db.query(
    "update storage.objects set created_at = now() - interval '2 hours' where name = $1",
    [`${max}/m.mp4`],
  );
  assert.deepEqual(await unused(owner), [first, `${max}/m.mp4`].sort());
  assert.equal(
    (await as(owner, "delete from storage.objects returning name")).length,
    2,
  );
});
await check("nouveau record : l'ancien reste, puis cède sa place", async () => {
  await assert.rejects(
    send(ana, "same.mp4", ["squat"]),
    refused("P0001", /luxa-proof-record/),
  );
  await db.query(
    "update public.performances set squat_kg = 170 where user_id = $1",
    [ana],
  );
  assert.deepEqual(await board("squat"), [
    ["tshoney", 160],
    ["Ana", 150],
  ]);
  const path = await send(ana, "c.mp4", ["squat"]);
  assert.equal(Number((await queue(owner))[0].previous), 150);
  assert.deepEqual((await board("squat"))[1], ["Ana", 150]);
  // Refusé : la performance déjà validée n'est pas perdue.
  await decide(owner, path, ["squat"], false);
  assert.deepEqual((await board("squat"))[1], ["Ana", 150]);
  // Un nouvel envoi remplace le refus.
  const next = await send(ana, "d.mp4", ["squat"]);
  // Un ancien fichier ne valide pas le nouvel envoi.
  assert.equal(await decide(owner, path, ["squat"], true), 0);
  await decide(owner, next, ["squat"], true);
  assert.deepEqual((await board("squat"))[0], ["Ana", 170]);
  // Un chiffre plus haut dans « Mes données » ne suffit plus.
  await db.query(
    "update public.performances set squat_kg = 300 where user_id = $1",
    [ana],
  );
  assert.deepEqual((await board("squat"))[0], ["Ana", 170]);
});
await check("HYROX : Open ne vaut ni en Pro, ni en duo", async () => {
  for (const [format, division] of [
    ["solo", "pro"],
    ["doubles", "open"],
  ]) {
    await db.query(
      "update public.hyrox_race_data set data = $2 where user_id = $1",
      [ana, race(format, division)],
    );
    assert.deepEqual(await board("skiErg"), [["tshoney", 240]]);
  }
  await db.query(
    "update public.hyrox_race_data set data = $2 where user_id = $1",
    [ana, race("solo", "open")],
  );
});
await check("8 fichiers au plus par membre, 900 Mo en tout", async () => {
  await db.exec("delete from storage.objects");
  for (let index = 0; index < 8; index += 1)
    await upload(max, `${max}/${index}.mp4`);
  await assert.rejects(upload(max, `${max}/8.mp4`), refused("42501"));
  await upload(ana, `${ana}/z.mp4`);
  await db.exec(`update storage.objects set metadata = '{"size": 100000000}'`);
  await assert.rejects(upload(ana, `${ana}/y.mp4`), refused("42501"));
  await db.exec("delete from storage.objects");
});
await check(
  "retrait, départ, effacement et suppression du compte",
  async () => {
    const count = async () =>
      (await db.query("select 1 from public.ranking_proofs")).rows.length;
    const path = await send(max, "e.mp4", ["squat"]);
    await as(ana, "delete from public.ranking_proofs where user_id = $1", [
      max,
    ]);
    assert.equal((await queue(owner)).length, 1);
    await as(max, "delete from public.podium_members");
    assert.deepEqual(await queue(owner), []);
    await as(max, "delete from public.ranking_proofs where status = 'pending'");
    assert.deepEqual(await unused(max), [path]);
    assert.ok((await count()) > 0);
    await as(ana, "select public.erase_my_rankings()");
    assert.equal(await count(), 0);
    await as(ana, "insert into public.podium_members (user_id) values ($1)", [
      ana,
    ]);
    await send(ana, "f.mp4", ["bench"]);
    assert.equal(await count(), 1);
    await db.query("delete from auth.users where id = $1", [ana]);
    assert.equal(await count(), 0);
  },
);
await check("page d'un membre : performances validées seulement", async () => {
  await as(max, "insert into public.podium_members (user_id) values ($1)", [
    max,
  ]);
  const marks = async (user) =>
    (
      await db.query(
        "select public.member_page(page_id) -> 'marks' as marks from public.podium_members where user_id = $1",
        [user],
      )
    ).rows[0].marks;
  assert.deepEqual(await marks(max), {});
  assert.equal((await marks(owner)).squat, 160);
});
await check("retour en arrière : le classement d'avant", async () => {
  await db.exec(
    readFileSync(join(import.meta.dirname, "retour-arriere.sql"), "utf8"),
  );
  assert.deepEqual(
    await board("squat"),
    before.filter(([name]) => name !== "Ana"),
  );
});
