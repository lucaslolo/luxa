// Teste 20261223210000_member_pages.sql sur un PostgreSQL 17 en mémoire (PGlite).
// Jamais de réseau, jamais la base réelle.
//   npm i --prefix <dossier temporaire> @electric-sql/pglite@0.3
//   node test-base.mjs <dossier temporaire>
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
const migrations = join(import.meta.dirname, "../../../../supabase/migrations");
const migration = (file) => readFileSync(join(migrations, file), "utf8");
const PAGES = "20261223210000_member_pages.sql";
// Demandent des extensions de Supabase, ou ne concernent pas le classement.
const SKIPPED = /invitation_code|member_backups|daily_backup_schedule/;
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
  if (file < PAGES && !SKIPPED.test(file)) await db.exec(migration(file));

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
const refused = (code) => (error) => {
  assert.equal(error.code, code, error.message);
  return true;
};

// 90 membres tirés au hasard (tirage fixe) : records absents ou impossibles, mineurs,
// courses en duo, formes inattendues, ex æquo.
let seed = 7;
const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const pick = (list) => list[Math.floor(random() * list.length)];
const between = (low, high) => Math.round(low + random() * (high - low));
const ids = [];
for (let index = 0; index < 90; index += 1) {
  const id = `00000000-0000-4000-9000-${String(index + 1).padStart(12, "0")}`;
  ids.push(id);
  await db.query(
    "insert into auth.users (id, raw_user_meta_data) values ($1, $2)",
    [id, JSON.stringify({ display_name: pick([`Membre ${index}`, "Max"]) })],
  );
  await db.query(
    "update public.profiles set sex = $2, age = $3, birth_date = $4, height_cm = 180, weight_kg = 78.5 where id = $1",
    [
      id,
      pick(["homme", "femme", "autre", null]),
      pick([17, 18, 30, null]),
      pick([null, null, "1990-05-02", "2015-05-02"]),
    ],
  );
  const maybe = (value) => (random() < 0.2 ? null : value);
  if (random() < 0.9)
    await db.query(
      `insert into public.performances (user_id, squat_kg, bench_kg, deadlift_kg, five_km_seconds,
        ten_km_seconds, half_marathon_seconds, marathon_seconds, hyrox_seconds)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
      [
        id,
        maybe(between(50, 130) * 4),
        maybe(between(40, 95) * 4),
        maybe(between(50, 130) * 4),
        maybe(between(700, 1900)),
        maybe(between(1500, 4000)),
        maybe(between(3300, 8000)),
        maybe(between(7000, 15000)),
        maybe(between(2500, 7000)),
      ],
    );
  if (random() < 0.8)
    await db.query(
      "insert into public.hyrox_race_data (user_id, data) values ($1, $2)",
      [
        id,
        JSON.stringify(
          pick([
            {},
            { profile: "x", segments: 3 },
            ...Array.from({ length: 6 }, () => ({
              profile: {
                format: pick(["solo", "solo", "solo", "doubles"]),
                division: pick(["open", "pro", undefined]),
              },
              segments: Reference.EVENTS.hyrox.map((station) => ({
                id: station,
                kind: "station",
                seconds: pick([null, "240", between(30, 400), 240]),
              })),
            })),
          ]),
        ),
      ],
    );
  if (random() < 0.9)
    await db.query("insert into public.podium_members (user_id) values ($1)", [
      id,
    ]);
}
const SKILLS = [
  "total",
  ...Reference.EVENTS.strength,
  ...Reference.EVENTS.running,
  "hyrox",
  ...Reference.EVENTS.hyrox,
  "inconnu",
];
const BOARD =
  "select place, pseudonym, is_me, load_kg, seconds from public.member_board($1, $2, $3)";
async function everyBoard() {
  const boards = {};
  for (const skill of SKILLS)
    for (const category of [null, "femme", "homme"])
      for (const division of [null, "open", "pro"]) {
        const rows = await as(ids[3], BOARD, [skill, category, division]);
        // Deux ex æquo du même nom peuvent changer d'ordre.
        boards[[skill, category, division]] = rows
          .map((row) => JSON.stringify(row))
          .sort();
      }
  return boards;
}
const before = await everyBoard();
await db.exec(migration(PAGES));

await check("les 162 classements restent identiques", async () => {
  const filled = Object.values(before).filter((rows) => rows.length);
  assert.ok(filled.length > 120, `${filled.length} classements remplis`);
  assert.deepEqual(await everyBoard(), before);
});

const [{ user_id: me, page_id: page }] = (
  await db.query("select user_id, page_id from public.podium_records() limit 1")
).rows;
const other = ids.find((id) => id !== me);
const PAGE = "select public.member_page($1) as page";
const read = async (id = page) => (await visitor(PAGE, [id]))[0]?.page ?? null;

await check("records impossibles : mêmes limites qu'avant", () => {
  const limits = (file) =>
    migration(file).match(/\('(homme|femme)', [\d., ]+\)/g);
  assert.equal(limits(PAGES).length, 2);
  assert.deepEqual(limits(PAGES), limits("20261223170000_public_board.sql"));
});
await check("page : rien de privé sans l'avoir choisi", async () => {
  const shown = await read();
  assert.deepEqual(Object.keys(shown).sort(), [
    "age",
    "bio",
    "division",
    "height_cm",
    "is_me",
    "marks",
    "photo",
    "pseudonym",
    "sex",
    "weight_kg",
  ]);
  for (const key of ["age", "height_cm", "weight_kg", "photo", "bio"])
    assert.equal(shown[key], null, key);
  assert.equal(shown.is_me, false);
  assert.equal((await as(me, PAGE, [page]))[0].page.is_me, true);
});
const SAVE = `insert into public.member_pages (user_id, photo, bio, show_age, show_height, show_weight)
  values ($1, $2, $3, $4, $5, $6) on conflict (user_id) do update set photo = excluded.photo,
  bio = excluded.bio, show_age = excluded.show_age, show_height = excluded.show_height, show_weight = excluded.show_weight`;
await check("page : chaque choix ne montre que sa donnée", async () => {
  await as(me, SAVE, [me, "QUJD", "Mon parcours", false, true, false]);
  const first = await read();
  assert.deepEqual(
    [first.photo, first.bio, first.age, first.height_cm, first.weight_kg],
    ["QUJD", "Mon parcours", null, 180, null],
  );
  await as(me, SAVE, [me, null, null, true, false, true]);
  const second = await read();
  assert.deepEqual(
    [second.photo, second.bio, second.height_cm, second.weight_kg],
    [null, null, null, 78.5],
  );
  assert.ok(second.age >= 18);
});
await check("droits : tables et records fermés aux autres", async () => {
  await assert.rejects(
    visitor("select * from public.member_pages"),
    refused("42501"),
  );
  await assert.rejects(
    visitor("select * from public.podium_members"),
    refused("42501"),
  );
  for (const call of [visitor, (sql) => as(other, sql)])
    await assert.rejects(
      call("select * from public.podium_records()"),
      refused("42501"),
    );
  assert.deepEqual(await as(other, "select * from public.member_pages"), []);
  await assert.rejects(
    as(other, SAVE, [me, null, "Volé", false, false, false]),
    refused("42501"),
  );
  assert.deepEqual(
    await as(
      other,
      "update public.member_pages set bio = 'Volé' where user_id = $1 returning 1",
      [me],
    ),
    [],
  );
  await assert.rejects(
    as(me, "update public.podium_members set page_id = gen_random_uuid()"),
    refused("42501"),
  );
});
await check("contenu refusé : photo ou texte hors limites", async () => {
  for (const [photo, bio] of [
    ["A".repeat(120001), null],
    ["<svg onload=x>", null],
    [null, "x".repeat(1001)],
    [null, ""],
  ])
    await assert.rejects(
      as(me, SAVE, [me, photo, bio, false, false, false]),
      refused("23514"),
    );
});
await check(
  "quitter le classement ferme la page, son adresse aussi",
  async () => {
    await as(me, "delete from public.podium_members where user_id = $1", [me]);
    assert.equal(await read(), null);
    await as(me, "insert into public.podium_members (user_id) values ($1)", [
      me,
    ]);
    assert.equal(await read(), null);
    const [{ page_id: fresh }] = await as(
      me,
      "select page_id from public.podium_members",
    );
    assert.equal((await read(fresh)).weight_kg, 78.5);
  },
);
await check("moins de 18 ans : pas de page", async () => {
  const [{ page_id: fresh }] = await as(
    me,
    "select page_id from public.podium_members",
  );
  await db.query(
    "update public.profiles set age = 17, birth_date = null where id = $1",
    [me],
  );
  assert.equal(await read(fresh), null);
});
await check("effacer ses données, ou son compte, efface la page", async () => {
  const count = async () =>
    Number(
      (await db.query("select count(*) as n from public.member_pages")).rows[0]
        .n,
    );
  assert.equal(await count(), 1);
  await as(me, "select public.erase_my_rankings()");
  assert.equal(await count(), 0);
  await as(me, SAVE, [me, null, "Moi", false, false, false]);
  await db.query("delete from auth.users where id = $1", [me]);
  assert.equal(await count(), 0);
});
await check("retour en arrière : les mêmes classements", async () => {
  // Le membre supprimé ci-dessus manque des deux côtés.
  const now = await everyBoard();
  await db.exec(
    readFileSync(join(import.meta.dirname, "retour-arriere.sql"), "utf8"),
  );
  assert.deepEqual(await everyBoard(), now);
});
