// Teste la migration du podium lu dans le Dashboard, verification.sql et
// retour-arriere.sql sur un PostgreSQL 17 en mémoire (PGlite). Jamais de réseau,
// jamais la base réelle.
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
const here = import.meta.dirname;
const migrations = join(here, "../../../../supabase/migrations");
const read = (path) => readFileSync(join(here, path), "utf8");
const migration = (file) => readFileSync(join(migrations, file), "utf8");
const BOARD = "20261223140000_dashboard_podium.sql";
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
  if (file < BOARD && !SKIPPED.test(file)) await db.exec(migration(file));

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

// ---------- Installation ----------

const existing = async () =>
  (
    await db.query(`
      select c.relname::text as name, c.relacl::text as rights, c.relrowsecurity::text as rls
      from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'r'
      union all
      select tablename || '.' || policyname, cmd || roles::text, coalesce(qual, '') || coalesce(with_check, '')
      from pg_policies
      union all
      select p.oid::regprocedure::text, p.proacl::text, pg_get_functiondef(p.oid)
      from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname <> 'member_board'
      order by 1`)
  ).rows;
await check("vérification : en échec avant l'installation", async () => {
  assert.ok((await verify()).every(({ resultat }) => resultat === "échec"));
});
const before = await existing();
await db.exec(migration(BOARD));
await check("installation : chaque contrôle est ok", async () => {
  assert.deepEqual(
    (await verify()).map(({ resultat }) => resultat),
    ["ok", "ok", "ok", "ok"],
  );
});
await check("tables, droits, règles et fonctions inchangés", async () => {
  assert.ok(before.length > 40, `${before.length} éléments comparés`);
  assert.deepEqual(await existing(), before);
});

// ---------- Membres : seulement ce que le Dashboard enregistre ----------

const ids = {};
async function member(name, { sex = "homme", age = 28, birth = null } = {}) {
  const id = `00000000-0000-4000-9000-${String(Object.keys(ids).length + 1).padStart(12, "0")}`;
  ids[name] = id;
  await db.query("insert into auth.users (id) values ($1)", [id]);
  await as(
    id,
    "update public.profiles set sex = $2, age = $3, birth_date = $4 where id = $1",
    [id, sex, age, birth],
  );
  return id;
}
const COLUMNS = {
  squat: "squat_kg",
  bench: "bench_kg",
  deadlift: "deadlift_kg",
  fiveKm: "five_km_seconds",
  tenKm: "ten_km_seconds",
  halfMarathon: "half_marathon_seconds",
  marathon: "marathon_seconds",
  hyrox: "hyrox_seconds",
};
async function records(name, values) {
  const entries = Object.entries(values).map(([key, value]) => [
    COLUMNS[key],
    value,
  ]);
  const columns = entries.map(([column]) => column);
  await as(
    ids[name],
    `insert into public.performances (user_id, ${columns}) values ($1, ${columns.map((_, i) => `$${i + 2}`)})
     on conflict (user_id) do update set ${columns.map((column) => `${column} = excluded.${column}`)}`,
    [ids[name], ...entries.map(([, value]) => value)],
  );
}
const raw = (name, data) =>
  as(
    ids[name],
    `insert into public.hyrox_race_data (user_id, data) values ($1, $2)
     on conflict (user_id) do update set data = excluded.data`,
    [ids[name], JSON.stringify(data)],
  );
const race = (name, times, profile = {}) =>
  raw(name, {
    version: 1,
    profile: { format: "solo", division: "open", ...profile },
    segments: [
      { id: "run1", kind: "run", seconds: 300 },
      ...Reference.EVENTS.hyrox.map((id) => ({
        id,
        key: id,
        kind: "station",
        seconds: times[id] ?? null,
      })),
    ],
  });
const appear = (name) =>
  as(
    ids[name],
    "insert into public.podium_members (user_id, pseudonym) values ($1, $2)",
    [ids[name], name],
  );
const board = (name, skill, category, division) =>
  as(ids[name], "select * from public.member_board($1, $2, $3)", [
    skill,
    category ?? null,
    division ?? null,
  ]);
const lines = async (...args) =>
  (await board(...args)).map(
    ({ place, pseudonym, load_kg, seconds }) =>
      `${place} ${pseudonym} ${load_kg === null ? seconds : Number(load_kg)}`,
  );

for (const [name, values] of [
  ["Ana", { sex: "femme" }],
  ["Bruno", {}],
  ["Carl", {}],
  ["Dina", { sex: "femme" }],
  ["Eliot", { sex: "autre" }],
])
  await member(name, values);
await records("Bruno", {
  squat: 160,
  bench: 110,
  deadlift: 200,
  fiveKm: 1200,
  tenKm: 2500,
  halfMarathon: 5600,
  marathon: 12000,
  hyrox: 4300,
});
await records("Carl", {
  squat: 160,
  bench: 120.5,
  deadlift: 180,
  tenKm: 2400,
});
await records("Ana", { squat: 100, bench: 60, deadlift: 130, tenKm: 2700 });
await records("Eliot", { squat: 120 });
await race("Bruno", { skiErg: 240, wallBalls: 300 });
await race("Carl", { skiErg: 230 }, { division: "pro" });

await check("personne n'apparaît sans l'avoir choisi", async () => {
  assert.deepEqual(await board("Bruno", "squat"), []);
});
for (const name of ["Ana", "Bruno", "Carl", "Eliot"]) await appear(name);

await check("les records du Dashboard suffisent, sans saisie", async () => {
  assert.deepEqual(await lines("Dina", "squat", "homme"), [
    "1 Bruno 160",
    "1 Carl 160",
  ]);
  assert.deepEqual(await lines("Dina", "bench", "homme"), [
    "1 Carl 120.5",
    "2 Bruno 110",
  ]);
  assert.deepEqual(await lines("Dina", "deadlift", "homme"), [
    "1 Bruno 200",
    "2 Carl 180",
  ]);
  assert.deepEqual(await lines("Dina", "tenKm", "homme"), [
    "1 Carl 2400",
    "2 Bruno 2500",
  ]);
  for (const [skill, seconds] of [
    ["fiveKm", 1200],
    ["halfMarathon", 5600],
    ["marathon", 12000],
    ["hyrox", 4300],
  ])
    assert.deepEqual(await lines("Dina", skill), [`1 Bruno ${seconds}`], skill);
});
await check("total SBD : les trois mouvements, sinon absent", async () => {
  assert.deepEqual(await lines("Ana", "total"), [
    "1 Bruno 470",
    "2 Carl 460.5",
    "3 Ana 290",
  ]);
  assert.deepEqual(await board("Ana", "total", "femme"), [
    {
      place: 1,
      pseudonym: "Ana",
      is_me: true,
      load_kg: "290.0",
      seconds: null,
    },
  ]);
});
await check("sans catégorie : tout le monde, même « autre »", async () => {
  assert.deepEqual(await lines("Ana", "squat"), [
    "1 Bruno 160",
    "1 Carl 160",
    "3 Eliot 120",
    "4 Ana 100",
  ]);
  assert.deepEqual(await lines("Ana", "squat", "femme"), ["1 Ana 100"]);
});
await check("un nouveau record change la place aussitôt", async () => {
  await records("Ana", { squat: 170 });
  assert.equal((await lines("Dina", "squat"))[0], "1 Ana 170");
  await records("Ana", { squat: null });
  assert.equal((await lines("Dina", "squat")).length, 3);
  assert.equal((await lines("Dina", "total")).length, 2);
});

// ---------- HYROX ----------

await check("stations : les huit, par division", async () => {
  assert.deepEqual(await lines("Ana", "skiErg", "homme", "open"), [
    "1 Bruno 240",
  ]);
  assert.deepEqual(await lines("Ana", "skiErg", "homme", "pro"), [
    "1 Carl 230",
  ]);
  assert.deepEqual(await lines("Ana", "skiErg"), ["1 Carl 230", "2 Bruno 240"]);
  const times = Object.fromEntries(
    Reference.EVENTS.hyrox.map((event, index) => [event, 200 + index]),
  );
  await race("Ana", times);
  for (const [event, seconds] of Object.entries(times))
    assert.deepEqual(await lines("Ana", event, "femme", "open"), [
      `1 Ana ${seconds}`,
    ]);
});
await check("chrono HYROX : division de la course, Open sinon", async () => {
  await records("Carl", { hyrox: 4000 });
  await records("Eliot", { hyrox: 5000 });
  assert.deepEqual(await lines("Ana", "hyrox", null, "open"), [
    "1 Bruno 4300",
    "2 Eliot 5000",
  ]);
  assert.deepEqual(await lines("Ana", "hyrox", null, "pro"), ["1 Carl 4000"]);
});
await check("course en duo : pas le temps d'une seule personne", async () => {
  await race("Carl", { skiErg: 230 }, { format: "doubles", division: "pro" });
  assert.deepEqual(await board("Ana", "hyrox", null, "pro"), []);
  assert.deepEqual(await board("Ana", "skiErg", null, "pro"), []);
  // Ses autres records restent.
  assert.equal((await lines("Ana", "bench"))[0], "1 Carl 120.5");
});

// ---------- Valeurs impossibles ou illisibles ----------

await check("au-delà du record connu : absent, puis de retour", async () => {
  for (const [skill, wrong, right] of [
    ["squat", 495, 160],
    ["bench", 360, 110],
    ["deadlift", 500, 200],
    ["fiveKm", 700, 1200],
    ["tenKm", 1500, 2500],
    ["halfMarathon", 3000, 5600],
    ["marathon", 7000, 12000],
    ["hyrox", 430, 4300],
  ]) {
    await records("Bruno", { [skill]: wrong });
    const isIn = async (key) =>
      (await lines("Ana", key)).some((line) => line.includes("Bruno"));
    assert.equal(await isIn(skill), false, skill);
    if (["squat", "bench", "deadlift"].includes(skill))
      assert.equal(await isIn("total"), false, `total, ${skill}`);
    await records("Bruno", { [skill]: right });
    assert.equal(await isIn(skill), true, skill);
  }
  await race("Bruno", { skiErg: 4 });
  assert.deepEqual(await lines("Ana", "skiErg"), ["1 Ana 200"]);
});
await check("limites : celles du moteur, tous poids confondus", async () => {
  const { strength, running } = Reference.LIMITS[Reference.CURRENT_LIMITS];
  for (const [name, sex] of [
    ["Bruno", "homme"],
    ["Ana", "femme"],
  ]) {
    const isIn = async (skill, value) => {
      await records(name, { [skill]: value });
      return (await lines(name, skill, sex)).some((line) =>
        line.includes(name),
      );
    };
    for (const [skill, limits] of Object.entries(strength)) {
      const record = Math.max(...limits[sex].map(([, value]) => value));
      assert.equal(await isIn(skill, record), true, `${sex} ${skill}`);
      assert.equal(await isIn(skill, record + 0.5), false, `${sex} ${skill}`);
    }
    for (const [skill, limits] of Object.entries(running)) {
      const { road } = limits[sex];
      assert.equal(await isIn(skill, road), true, `${sex} ${skill}`);
      assert.equal(await isIn(skill, road - 1), false, `${sex} ${skill}`);
    }
  }
});
await check("contenu illisible : le membre seul est absent", async () => {
  await race("Ana", { skiErg: 250 });
  const forms = [
    {},
    { segments: "texte" },
    { segments: { id: "skiErg", kind: "station", seconds: "240" } },
    { segments: [null, 3, [], { id: "skiErg" }] },
    { segments: [{ id: "skiErg", kind: "station", seconds: "x" }] },
    { segments: [{ id: "skiErg", kind: "station", seconds: { a: 1 } }] },
    { segments: [{ id: "skiErg", kind: "station", seconds: -1 }] },
    { segments: [{ id: "skiErg", kind: "station", seconds: 1e300 }] },
    { profile: 3, segments: [{ id: "skiErg", kind: "station", seconds: [1] }] },
    { profile: { format: {}, division: [] }, segments: [] },
  ];
  for (const form of forms) {
    await raw("Bruno", form);
    assert.deepEqual(
      await lines("Ana", "skiErg"),
      ["1 Ana 250"],
      JSON.stringify(form),
    );
    await board("Ana", "hyrox");
  }
});
await check("compétence inconnue : aucune ligne", async () => {
  for (const skill of ["", "run1", "musculation", "user_id", null])
    assert.deepEqual(await board("Ana", skill), []);
});

// ---------- Âge ----------

await check("à partir de 18 ans, date de naissance d'abord", async () => {
  const birthday = async (years, days) =>
    (
      await db.query(
        "select (current_date - make_interval(years => $1) + make_interval(days => $2))::date::text as day",
        [years, days],
      )
    ).rows[0].day;
  await member("Tom", { age: 30, birth: await birthday(18, 1) });
  await member("Zoe", { age: 14, birth: await birthday(18, 0) });
  await member("Paul", { age: 17 });
  await member("Lea", { age: null });
  for (const name of ["Tom", "Zoe", "Paul", "Lea"]) {
    await records(name, { marathon: 13000 });
    await appear(name);
  }
  const present = (await lines("Ana", "marathon")).join();
  assert.ok(present.includes("Zoe"));
  for (const name of ["Tom", "Paul", "Lea"])
    assert.ok(!present.includes(name), name);
});

// ---------- Droits ----------

await check("quitter ou tout effacer : absent aussitôt", async () => {
  await as(ids.Zoe, "delete from public.podium_members where user_id = $1", [
    ids.Zoe,
  ]);
  assert.ok(!(await lines("Ana", "marathon")).join().includes("Zoe"));
  assert.ok((await lines("Ana", "bench")).join().includes("Carl"));
  await as(ids.Carl, "select public.erase_my_rankings()");
  assert.ok(!(await lines("Ana", "bench")).join().includes("Carl"));
});
await check("visiteur sans compte : refusé ; jeton vide : rien", async () => {
  const sql = "select * from public.member_board('bench')";
  await assert.rejects(withRole("anon", null, sql), DENIED);
  await assert.rejects(withRole("service_role", null, sql), DENIED);
  assert.deepEqual(await as(null, sql), []);
});
await check("les tables des autres restent fermées", async () => {
  for (const table of ["performances", "hyrox_race_data", "podium_members"])
    assert.deepEqual(
      await as(
        ids.Ana,
        `select from public.${table} where user_id <> '${ids.Ana}'`,
      ),
      [],
      table,
    );
});
await check("cinquante places, plus la sienne", async () => {
  for (let index = 0; index < 60; index += 1) {
    const name = `M${String(index).padStart(3, "0")}`;
    await member(name);
    await records(name, { halfMarathon: 6000 + index });
    await appear(name);
  }
  const rows = await board("M059", "halfMarathon");
  assert.equal(rows.filter(({ is_me }) => !is_me).length, 50);
  assert.ok(rows.at(-1).is_me && Number(rows.at(-1).place) > 50);
});

// ---------- Retour en arrière ----------

await check("retour en arrière : la base d'avant", async () => {
  await db.exec(read("retour-arriere.sql"));
  assert.deepEqual(await existing(), before);
  assert.ok((await verify()).every(({ resultat }) => resultat === "échec"));
  await db.exec(migration(BOARD));
});

console.log(`${passed} contrôles réussis`);
