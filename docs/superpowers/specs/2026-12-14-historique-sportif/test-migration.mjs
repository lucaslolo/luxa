// Teste la migration sur un PostgreSQL 17 en mémoire : jamais de réseau, jamais
// la base réelle. PGlite n'est pas une dépendance du projet :
//   npm i --prefix <dossier temporaire> @electric-sql/pglite@0.3
//   node test-migration.mjs <dossier temporaire>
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
const rows = async (sql, params) => (await db.query(sql, params)).rows;
const one = async (sql, params) => (await rows(sql, params))[0];

// Environnement Supabase minimal : rôles, auth.users, auth.uid() et les droits
// accordés d'office sur les nouvelles tables et fonctions.
await db.exec(`
  create role anon nologin; create role authenticated nologin;
  create schema auth; grant usage on schema auth to anon, authenticated;
  create table auth.users (id uuid primary key, raw_user_meta_data jsonb default '{}');
  create function auth.uid() returns uuid language sql stable as
    $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  alter default privileges in schema public grant all on tables to anon, authenticated;
  alter default privileges in schema public grant all on functions to anon, authenticated;
  grant usage on schema public to anon, authenticated;
`);
for (const file of readdirSync(migrations).sort())
  await db.exec(readFileSync(join(migrations, file), "utf8"));

const A = "00000000-0000-0000-0000-00000000000a";
const B = "00000000-0000-0000-0000-00000000000b";
await db.query("insert into auth.users (id) values ($1), ($2)", [A, B]);
async function as(user, sql, params) {
  await db.exec(
    `set role ${user ? "authenticated" : "anon"}; select set_config('request.jwt.claim.sub', '${user ?? ""}', false);`,
  );
  try {
    return await db.query(sql, params);
  } finally {
    await db.exec(
      "reset role; select set_config('request.jwt.claim.sub', '', false);",
    );
  }
}
const refused = (user, sql, params) =>
  assert.rejects(as(user, sql, params), /permission denied|row-level security/);

// Journal avec tous les cas connus : ancien ressenti, effort, mesures, zéro
// répétition, séance non effectuée, doublon, valeurs impossibles.
const item = (done, actual = {}) => ({
  key: "squat",
  label: "Squat",
  kind: "strength",
  done,
  target: { reps: 5 },
  actual,
});
const session = (day, over = {}) => ({
  id: `sbd|bloc|0|${day}`,
  program: "sbd",
  plan: "bloc",
  week: 0,
  day,
  title: `Séance ${day}`,
  date: "2026-12-11T10:00:00.000Z",
  items: [item(true)],
  ...over,
});
const sessions = [
  session(0, { feel: "dur" }),
  session(1, {
    rpe: 8,
    startedAt: "2026-12-11T09:00:00.000Z",
    measures: {
      seconds: 2730,
      distance: 8.2,
      hrAvg: 152,
      hrMax: 176,
      zones: [0, 1800, 0, 600, 0],
      source: "mesure",
    },
  }),
  session(2, { items: [item(false, { reps: 0 })] }),
  session(3, { items: [item(false)], pain: true }),
  session(4, { items: [item(true), item(false, { reps: 2 })] }),
  session(5, { title: "Ancienne version" }),
  session(5, { title: "Corrigée", rev: 1 }),
  session(6, { rpe: 42, measures: { hrAvg: 900, seconds: 3600 }, inconnu: 1 }),
  session(7, { date: "pas une date" }),
  session(8, { items: [] }),
  { program: "autre" },
  "texte",
];
const record = {
  id: "r1",
  key: "squat",
  value: 145,
  previous: 140,
  on: "2026-12-11",
  at: "2026-12-11T10:00:00.000Z",
  source: "seance",
  session: "sbd|bloc|0|0",
};
const vital = {
  id: "v1",
  kind: "vma",
  value: 16.5,
  unit: "km/h",
  on: "2026-12-01",
  source: "test",
  at: "2026-12-01T10:00:00.000Z",
};
const data = {
  sessions,
  records: [record, { ...record, id: "r2", value: null }],
  vitals: [vital],
  starts: {},
  programs: {},
};
// Compte volumineux : environ 16 ans d'entraînement.
const many = Array.from({ length: 5000 }, (_, index) =>
  session(index % 7, {
    plan: `bloc-${Math.floor(index / 7)}`,
    date: new Date(Date.UTC(2020, 0, 1) + index * 864e5).toISOString(),
  }),
);
await db.query(
  "insert into training_log (user_id, data) values ($1, $2), ($3, $4)",
  [A, JSON.stringify(data), B, JSON.stringify({ sessions: many })],
);
const C = "00000000-0000-0000-0000-00000000000c";
await db.query("insert into auth.users (id) values ($1)", [C]);
await db.query("insert into training_log (user_id, data) values ($1, '{}')", [
  C,
]);
const logs = () =>
  one(
    "select md5(string_agg(data::text, '' order by user_id)) h from training_log",
  );
const before = await logs();

const step = async (name, run) => {
  await run();
  console.log("ok", name);
};

await step("migration et copie complètes", async () => {
  const start = performance.now();
  await db.exec(read("migration.sql"));
  console.log(
    `   ${Math.round(performance.now() - start)} ms pour 5 012 entrées`,
  );
  const list = await rows(
    "select day, status, title, rpe, legacy_feel, pain, revision, duration_seconds, hr_avg, distance_km::float d, hr_zone_seconds z, measure_source src, data from training_sessions where user_id = $1 order by day",
    [A],
  );
  assert.deepEqual(
    list.map(({ status }) => status),
    [
      "reussie",
      "reussie",
      "ratee",
      "absente",
      "partielle",
      "reussie",
      "reussie",
    ],
  );
  assert.equal(list[0].legacy_feel, "dur");
  assert.deepEqual(
    [list[1].rpe, list[1].duration_seconds, list[1].d, list[1].src],
    [8, 2730, 8.2, "mesure"],
  );
  assert.deepEqual(list[1].z, [0, 1800, 0, 600, 0]);
  assert.equal(list[3].pain, true);
  assert.deepEqual([list[5].title, list[5].revision], ["Corrigée", 1]);
  // Valeur impossible : colonne vide, mais original gardé en entier.
  assert.deepEqual([list[6].rpe, list[6].hr_avg], [null, null]);
  assert.deepEqual(list[6].data, sessions[7]);
  assert.equal(
    (
      await one(
        "select count(*)::int n from training_sessions where user_id = $1",
        [B],
      )
    ).n,
    5000,
  );
  assert.equal((await rows("select 1 from athlete_records")).length, 2);
  assert.equal((await rows("select 1 from physiology_measures")).length, 1);
});

await step("verification.sql signale les entrées non copiées", async () => {
  const [first, ...others] = await rows(read("verification.sql"));
  // Doublon, date illisible, sans exercice, incomplète, texte.
  assert.deepEqual([first.user_id, Number(first.ecart)], [A, 5]);
  others.forEach((row) => assert.equal(Number(row.ecart), 0));
});

await step("training_log n'est pas modifié", async () =>
  assert.deepEqual(await logs(), before),
);

await step(
  "copie rejouée : aucun doublon, aucune correction écrasée",
  async () => {
    const copy = read("migration.sql");
    const helpers = copy.slice(
      copy.indexOf("create function pg_temp.num"),
      copy.lastIndexOf("commit;"),
    );
    await db.query(
      "update training_sessions set title = 'Corrigé ensuite', revision = 3 where user_id = $1 and day = 0",
      [A],
    );
    await db.exec(`begin; ${helpers} commit;`);
    const row = await one(
      "select (select count(*)::int from training_sessions) n, title from training_sessions where user_id = $1 and day = 0",
      [A],
    );
    assert.deepEqual(row, { n: 5007, title: "Corrigé ensuite" });
  },
);

const TABLES = ["training_sessions", "athlete_records", "physiology_measures"];
await step("isolation : aucun accès aux lignes d'un autre membre", async () => {
  for (const table of TABLES) {
    const seen = await as(B, `select distinct user_id from ${table}`);
    assert.ok(
      seen.rows.every(({ user_id }) => user_id === B),
      table,
    );
    await as(B, `delete from ${table} where user_id = '${A}'`);
    assert.ok(
      (await rows(`select 1 from ${table} where user_id = $1`, [A])).length,
    );
    await refused(null, `select 1 from ${table}`);
    await refused(B, `truncate ${table}`);
  }
  const insert = `insert into training_sessions (user_id, id, program, plan, week, day, title, status, performed_at, data) values ($1, 'x', 'sbd', 'p', 0, 0, 't', 'reussie', now(), '{}')`;
  await refused(B, insert, [A]);
  await as(B, insert, [B]);
  await as(
    B,
    "update training_sessions set title = 'pirate', revision = 99 where user_id = $1",
    [A],
  );
  assert.equal(
    (await rows("select 1 from training_sessions where title = 'pirate'"))
      .length,
    0,
  );
  await refused(
    B,
    "update training_sessions set user_id = $1, revision = 5 where id = 'x'",
    [A],
  );
});

await step(
  "records et valeurs mesurées : ajoutés, jamais réécrits",
  async () => {
    await refused(A, "update athlete_records set value = 999");
    await refused(A, "update physiology_measures set value = 999");
    await as(A, "update physiology_measures set deleted_at = now()");
    assert.equal(
      (
        await rows(
          "select 1 from physiology_measures where deleted_at is not null",
        )
      ).length,
      1,
    );
  },
);

// Envoi d'un appareil, comme le fera le site : upsert puis lecture de la ligne.
const push = async (title, revision, deleted = null) =>
  (
    await as(
      A,
      `insert into training_sessions (user_id, id, program, plan, week, day, title, status, performed_at, data, revision, deleted_at)
       values ($1, 'sbd|duo|0|0', 'sbd', 'duo', 0, 0, $2, 'reussie', now(), '{}', $3, $4)
       on conflict (user_id, id) do update set title = excluded.title, revision = excluded.revision, deleted_at = excluded.deleted_at
       returning title, revision, deleted_at is not null as deleted`,
      [A, title, revision, deleted],
    )
  ).rows[0];
await step("deux appareils : la version ancienne ne gagne jamais", async () => {
  await push("v0", 0);
  assert.equal((await push("téléphone", 1)).title, "téléphone");
  // L'ordinateur envoie sa propre révision 1 : refusée, il reçoit l'autre.
  assert.equal((await push("ordinateur", 1)).title, "téléphone");
  assert.equal((await push("fusion", 2)).title, "fusion");
  assert.equal((await push("vieil onglet", 0)).title, "fusion");
  // Séance annulée : un vieil appareil ne la fait pas revenir.
  assert.equal(
    (await push("fusion", 3, new Date().toISOString())).deleted,
    true,
  );
  assert.equal((await push("fusion", 2)).deleted, true);
});

await step(
  "deux appareils : séances différentes, les deux sont gardées",
  async () => {
    const add = (day) =>
      as(
        A,
        `insert into training_sessions (user_id, id, program, plan, week, day, title, status, performed_at, data) values ($1, $2, 'sbd', 'multi', 0, $3, 't', 'reussie', now(), '{}')`,
        [A, `sbd|multi|0|${day}`, day],
      );
    await add(0);
    await add(1);
    assert.equal(
      (await rows("select 1 from training_sessions where plan = 'multi'"))
        .length,
      2,
    );
  },
);

await step("les index servent aux lectures courantes", async () => {
  await db.exec("analyze training_sessions");
  for (const [where, index] of [
    ["order by performed_at desc limit 50", "performed_idx"],
    ["and updated_at > now() + interval '1 day'", "updated_idx"],
  ]) {
    const plan = await rows(
      `explain select * from training_sessions where user_id = '${B}' ${where}`,
    );
    assert.match(JSON.stringify(plan), new RegExp(index));
  }
});

await step(
  "compte supprimé : ses lignes partent, pas celles des autres",
  async () => {
    await db.query("delete from auth.users where id = $1", [A]);
    for (const table of TABLES)
      assert.equal(
        (await rows(`select 1 from ${table} where user_id = $1`, [A])).length,
        0,
      );
    assert.ok((await rows("select 1 from training_sessions")).length >= 5000);
  },
);

await step(
  "retour arrière : nouvelles tables retirées, journal intact",
  async () => {
    const kept = await logs();
    await db.exec(read("retour-arriere.sql"));
    assert.equal(
      (await one("select to_regclass('public.training_sessions') t")).t,
      null,
    );
    assert.deepEqual(await logs(), kept);
    // Et la migration peut être rejouée ensuite.
    await db.exec(read("migration.sql"));
  },
);

console.log((await one("show server_version")).server_version);
await db.close();
