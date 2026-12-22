// Teste la migration des classements, verification.sql et retour-arriere.sql sur un PostgreSQL
// 17 en mémoire (PGlite). Jamais de réseau, jamais la base réelle.
//   npm i --prefix <dossier temporaire> @electric-sql/pglite@0.3
//   node test-base.mjs <dossier temporaire> [autre dossier de migrations]
//
// Toute la suite est exécutée deux fois : sur les migrations du dépôt, puis avec
// les deux protections installées en production depuis le SQL Editor.
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import {
  Engine,
  OFFICIAL,
  Reference,
  engineWith,
} from "../../../../../tests/unit/ranking-helpers.mjs";

const { PGlite } = await import(
  pathToFileURL(
    join(
      resolve(process.argv[2]),
      "node_modules/@electric-sql/pglite/dist/index.js",
    ),
  )
);
const here = import.meta.dirname;
const read = (path) => readFileSync(join(here, path), "utf8");
const migrations = resolve(
  process.argv[3] ?? join(here, "../../../../../supabase/migrations"),
);
const RANKINGS = readdirSync(migrations).find((file) =>
  file.endsWith("_rankings.sql"),
);
const INSTALL = readFileSync(join(migrations, RANKINGS), "utf8");
const VERIFY = read("verification.sql");
const ROLLBACK = read("retour-arriere.sql");
const PROTECTIONS = [
  "../../2026-12-14-historique-sportif/protection-ancien-onglet.sql",
  "../../2026-12-16-sessions-anciennes/protection-version-site.sql",
].map(read);

let passed = 0;
const check = async (name, fn) => {
  await fn();
  passed += 1;
  console.log(`ok - ${name}`);
};

// ---------- Base et rôles ----------

// Supabase minimal : rôles, auth.users, auth.uid() lu dans le jeton, et droits
// accordés d'office sur tout nouvel objet (le cas le plus large).
async function database(withProtections) {
  const db = new PGlite();
  await db.exec(`
    create role anon nologin; create role authenticated nologin;
    create role service_role nologin bypassrls;
    create role supabase_auth_admin nologin;
    create schema auth;
    grant usage on schema auth to anon, authenticated, service_role, supabase_auth_admin;
    create table auth.users (id uuid primary key, raw_user_meta_data jsonb default '{}');
    grant all on auth.users to supabase_auth_admin;
    create function auth.uid() returns uuid language sql stable as
      $$ select (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')::uuid $$;
    alter default privileges in schema public
      grant all on tables to anon, authenticated, service_role;
    alter default privileges in schema public
      grant all on sequences to anon, authenticated, service_role;
    alter default privileges in schema public
      grant all on functions to anon, authenticated, service_role;
    grant usage on schema public to anon, authenticated, service_role;
  `);
  // Les tests installent eux-mêmes les classements, dans l'état où était la base :
  // les migrations suivantes en dépendent ou ne les concernent pas.
  for (const file of readdirSync(migrations).sort())
    if (file < RANKINGS)
      await db.exec(readFileSync(join(migrations, file), "utf8"));
  if (withProtections) for (const script of PROTECTIONS) await db.exec(script);
  return db;
}

const A = "00000000-0000-4000-8000-00000000000a";
const B = "00000000-0000-4000-8000-00000000000b";
let counter = 0;
const newId = () =>
  `00000000-0000-4000-9000-${String(++counter).padStart(12, "0")}`;

// Exécute une action avec le rôle et le jeton d'une requête de l'API.
async function withRole(db, role, user, action) {
  await db.query("select set_config('request.jwt.claims', $1, false)", [
    user ? JSON.stringify({ sub: user }) : "",
  ]);
  await db.exec(`set role ${role}`);
  try {
    return await action();
  } finally {
    await db.exec(
      "reset role; select set_config('request.jwt.claims', '', false)",
    );
  }
}
const as = (db, user, sql, params) =>
  withRole(
    db,
    "authenticated",
    user,
    async () => (await db.query(sql, params)).rows,
  );
const asServer = (db, sql, params) =>
  withRole(
    db,
    "service_role",
    null,
    async () => (await db.query(sql, params)).rows,
  );
const asVisitor = (db, sql, params) =>
  withRole(db, "anon", null, async () => (await db.query(sql, params)).rows);

const code = (expected, message) => (error) => {
  assert.equal(error.code, expected, error.message);
  if (message) assert.match(error.message, message);
  return true;
};
const DENIED = code("42501");
const STALE = code("P0001", /^luxa-ranking-stale$/);

// ---------- Requêtes de la même forme que l'API de Supabase ----------

const FACT_TABLES = ["ranking_performances", "ranking_choices"];
const TABLES = [...FACT_TABLES, "ranking_results"];

// upsert(rows, { onConflict: "user_id,id", ignoreDuplicates: true }).select()
const insertSql = (table, rows) => {
  const columns = Object.keys(rows[0]).join(", ");
  return `insert into public.${table} (${columns})
    select ${columns} from jsonb_populate_recordset(null::public.${table}, $1)
    on conflict (user_id, id) do nothing returning *`;
};
const send = (db, user, table, rows) =>
  as(db, user, insertSql(table, rows), [JSON.stringify(rows)]);
// Lignes au format JSON de l'API : nombres, dates et heures compris.
const listJson = async (db, table, user) =>
  (
    await db.query(
      `select coalesce(jsonb_agg(to_jsonb(t)), '[]') as rows from public.${table} t where user_id = $1`,
      [user],
    )
  ).rows[0].rows;
const count = async (db, table, user) =>
  (await listJson(db, table, user)).length;

// ---------- Lignes valides ----------

const NOTED = "2026-12-22T08:00:00.000Z";
const VALID = {
  strength: {
    discipline: "strength",
    event: "squat",
    body_weight_kg: 70,
    load_kg: 120,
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
  },
  running: {
    discipline: "running",
    event: "tenKm",
    body_weight_kg: null,
    load_kg: null,
    seconds: 2700,
    context: null,
    division: null,
    conditions: {
      rules: 1,
      surface: "road",
      fullDistance: true,
      elapsedTime: true,
      downhill: false,
    },
  },
  hyrox: {
    discipline: "hyrox",
    event: "row",
    body_weight_kg: null,
    load_kg: null,
    seconds: 280,
    context: "isolated",
    division: "open",
    conditions: { rules: 1, season: "2026", fullStation: true },
  },
};
const performance = (discipline, changes = {}, user = A) => ({
  user_id: user,
  id: newId(),
  category: "homme",
  performed_on: "2026-12-01",
  age: 28,
  proof: null,
  noted_at: NOTED,
  ...VALID[discipline],
  ...changes,
});
const choice = (kind, value, changes = {}, user = A) => ({
  user_id: user,
  id: newId(),
  kind,
  discipline: null,
  performance_id: null,
  value,
  noted_at: NOTED,
  ...changes,
});
const step = (changes) => ({
  discipline: "strength",
  position: 1,
  cause: "performance",
  covers: [],
  reference_version: "strength-1",
  reference_state: "candidate",
  engine_version: 1,
  assessments: [],
  standing: {},
  ...changes,
});
const save = (db, member, steps) =>
  asServer(db, "select public.save_ranking_results($1, $2)", [
    member,
    JSON.stringify(steps),
  ]);

// ---------- Description complète du schéma public, hors classements ----------

const describeSchema = async (db) =>
  (
    await db.query(`
      with tables as (
        select c.oid, c.relname, c.relacl, c.relrowsecurity, c.relforcerowsecurity
        from pg_class c
        where c.relnamespace in ('public'::regnamespace, 'auth'::regnamespace)
          and c.relkind in ('r', 'S') and c.relname not like 'ranking\\_%'
      )
      select 'table' as kind, relname::text as name, relacl::text as a,
             relrowsecurity::text || relforcerowsecurity::text as b
      from tables
      union all
      select 'colonne', t.relname || '.' || c.attname,
             format_type(c.atttypid, c.atttypmod) || c.attnotnull || coalesce(c.attacl::text, ''),
             pg_get_expr(d.adbin, d.adrelid)
      from tables t
      join pg_attribute c on c.attrelid = t.oid and c.attnum > 0 and not c.attisdropped
      left join pg_attrdef d on d.adrelid = t.oid and d.adnum = c.attnum
      union all
      select 'contrainte', t.relname || '.' || k.conname, pg_get_constraintdef(k.oid), k.convalidated::text
      from tables t join pg_constraint k on k.conrelid = t.oid
      union all
      select 'index', indexname, indexdef, null from pg_indexes
      where schemaname in ('public', 'auth') and tablename not like 'ranking\\_%'
      union all
      select 'politique', tablename || '.' || policyname, cmd || roles::text || permissive,
             coalesce(qual, '') || ' / ' || coalesce(with_check, '')
      from pg_policies where tablename not like 'ranking\\_%'
      union all
      select 'déclencheur', t.relname || '.' || g.tgname, pg_get_triggerdef(g.oid), g.tgenabled::text
      from tables t join pg_trigger g on g.tgrelid = t.oid and not g.tgisinternal
      union all
      select 'fonction', p.oid::regprocedure::text, pg_get_functiondef(p.oid), p.proacl::text
      from pg_proc p
      where p.pronamespace in ('public'::regnamespace, 'auth'::regnamespace)
        and p.proname not in ('save_ranking_results', 'erase_my_rankings', 'check_ranking_limit')
      order by 1, 2`)
  ).rows;
const verify = async (db) => {
  await db.exec("begin transaction read only");
  try {
    return (await db.query(VERIFY)).rows;
  } finally {
    await db.exec("rollback");
  }
};
const results = (rows) => rows.map((row) => row.resultat);
const OK = Array(8).fill("ok");
const failsAsOne = async (db, sql, expected) => {
  await assert.rejects(db.exec(sql), expected);
  await db.exec("rollback");
};

// ---------- La suite ----------

async function suite(label, withProtections) {
  console.log(`\n${label}`);
  const db = await database(withProtections);
  await db.query("insert into auth.users (id) values ($1), ($2)", [A, B]);
  await as(
    db,
    A,
    "update public.profiles set display_name = 'Ana' where id = $1",
    [A],
  );
  const before = await describeSchema(db);
  const profiles = async () =>
    (await db.query("select * from public.profiles order by id")).rows;
  const keptProfiles = await profiles();

  await check(
    "vérification : en échec avant l'installation, sauf Supabase",
    async () => {
      assert.deepEqual(results(await verify(db)), [
        ...Array(7).fill("échec"),
        "ok",
      ]);
    },
  );

  await db.exec(INSTALL);

  await check("installation : 8 contrôles ok en lecture seule", async () => {
    const rows = await verify(db);
    assert.deepEqual(results(rows), OK, JSON.stringify(rows));
  });

  await check("tables existantes : rien n'a changé", async () => {
    assert.ok(before.length > 100, `${before.length} éléments comparés`);
    assert.deepEqual(await describeSchema(db), before);
    assert.deepEqual(await profiles(), keptProfiles);
  });

  await check("relance : refusée, rien n'a changé", async () => {
    await failsAsOne(db, INSTALL, code("42P07"));
    assert.deepEqual(results(await verify(db)), OK);
  });

  await check("vérification : chaque écart est détecté", async () => {
    const gaps = [
      [1, "alter table public.ranking_choices add column note text"],
      [
        1,
        "alter table public.ranking_performances alter column age drop not null",
      ],
      [
        2,
        "alter table public.ranking_performances drop constraint ranking_performances_not_future",
      ],
      [3, "alter table public.ranking_results disable row level security"],
      [3, "alter table public.ranking_choices force row level security"],
      [
        4,
        'drop policy "Classements, choix : lecture par son propriétaire" on public.ranking_choices',
      ],
      [
        4,
        "create policy tout on public.ranking_results for select to authenticated using (true)",
      ],
      [
        4,
        'alter policy "Classements, résultats : lecture par son propriétaire" on public.ranking_results using (true)',
      ],
      [
        4,
        'alter policy "Classements, choix : ajout par son propriétaire" on public.ranking_choices with check ((select auth.uid()) = user_id or true)',
      ],
      [
        4,
        'alter policy "Classements, choix : lecture par son propriétaire" on public.ranking_choices to anon',
      ],
      [5, "grant update on public.ranking_performances to authenticated"],
      [5, "grant truncate on public.ranking_results to service_role"],
      [5, "grant select on public.ranking_choices to public"],
      [
        5,
        "grant insert (recorded_at) on public.ranking_performances to authenticated",
      ],
      [5, "grant update (proof) on public.ranking_performances to anon"],
      [5, "revoke insert on public.ranking_results from service_role"],
      [
        6,
        "grant execute on function public.save_ranking_results(uuid, jsonb) to authenticated",
      ],
      [6, "grant execute on function public.erase_my_rankings() to anon"],
      [6, "alter function public.erase_my_rankings() security invoker"],
      [6, "alter function public.erase_my_rankings() set search_path = public"],
      [6, "alter function public.erase_my_rankings() owner to anon"],
      [
        6,
        "grant execute on function public.check_ranking_limit() to authenticated",
      ],
      [
        7,
        "alter table public.ranking_choices disable trigger ranking_choices_limit",
      ],
      [
        7,
        "drop trigger ranking_performances_limit on public.ranking_performances",
      ],
      [8, "alter role service_role nobypassrls"],
    ];
    for (const [n, sql] of gaps) {
      await db.exec(`begin; ${sql};`);
      const failed = (await db.query(VERIFY)).rows.filter(
        (row) => row.resultat !== "ok",
      );
      await db.exec("rollback");
      assert.deepEqual(
        failed.map((row) => row.n),
        [n],
        sql,
      );
    }
    assert.deepEqual(results(await verify(db)), OK);
  });

  // ---------- Contraintes ----------

  const accepts = async (table, row, label) => {
    const [saved] = await send(db, A, table, [row]);
    assert.equal(saved?.id, row.id, label);
  };
  const refuses = (table, row, expected, label) =>
    assert.rejects(send(db, A, table, [row]), code(expected), label);
  const sizedJson = (characters) => ({ a: "x".repeat(characters - 9) });

  await check(
    "performances : bornes exactes, comme celles du moteur",
    async () => {
      const cases = [
        // [discipline, valeurs, code du refus ou null si accepté, champ en trop]
        ["strength", {}, null],
        ["running", {}, null],
        ["hyrox", {}, null],
        ["strength", { category: "femme" }, null],
        ["strength", { category: "autre" }, "23514"],
        ["strength", { age: 13 }, "23514"],
        ["strength", { age: 14 }, null],
        ["strength", { age: 99 }, null],
        ["strength", { age: 100 }, "23514"],
        ["strength", { age: 28.5 }, "22P02"],
        ["strength", { body_weight_kg: 29.9 }, "23514"],
        ["strength", { body_weight_kg: 30 }, null],
        ["strength", { body_weight_kg: 70.1 }, null],
        ["strength", { body_weight_kg: 70.04 }, "23514"],
        ["strength", { body_weight_kg: 29.96 }, "23514"],
        ["strength", { body_weight_kg: 300 }, null],
        ["strength", { body_weight_kg: 300.1 }, "23514"],
        ["strength", { load_kg: 0 }, "23514"],
        ["strength", { load_kg: -20 }, "23514"],
        ["strength", { load_kg: 0.5 }, null],
        ["strength", { load_kg: 100.3 }, "23514"],
        ["strength", { load_kg: 102.46 }, "23514"],
        ["strength", { load_kg: 102.5 }, null],
        ["strength", { load_kg: 1000 }, null],
        ["strength", { load_kg: 1000.04 }, "23514"],
        ["strength", { load_kg: 1000.5 }, "23514"],
        ["strength", { load_kg: "NaN" }, "23514"],
        ["running", { seconds: 0 }, "23514"],
        ["running", { seconds: 1 }, null],
        ["running", { seconds: 359999 }, null],
        ["running", { seconds: 360000 }, "23514"],
        ["running", { seconds: 1500.5 }, "22P02"],
        // Une épreuve appartient à une seule discipline.
        ["running", { event: "squat" }, "23514"],
        ["strength", { event: "row" }, "23514"],
        ["hyrox", { event: "fiveKm" }, "23514"],
        ["running", { discipline: "swimming" }, "23514"],
        // Mesures d'une autre discipline, ou absentes.
        ["strength", { seconds: 60 }, "23514", true],
        ["strength", { load_kg: null }, "23514"],
        ["strength", { body_weight_kg: null }, "23514"],
        ["running", { seconds: null }, "23514"],
        ["running", { load_kg: 60 }, "23514", true],
        ["running", { body_weight_kg: 70 }, "23514", true],
        ["running", { context: "competition" }, "23514", true],
        ["strength", { division: "pro" }, "23514", true],
        ["hyrox", { seconds: null }, "23514"],
        ["hyrox", { body_weight_kg: 70 }, "23514", true],
        ["hyrox", { context: null }, "23514"],
        ["hyrox", { division: null }, "23514"],
        ["hyrox", { context: "race" }, "23514"],
        ["hyrox", { division: "elite" }, "23514"],
        ["hyrox", { context: "competition", division: "pro" }, null],
        ["running", { performed_on: "1969-12-31" }, "23514"],
        ["running", { performed_on: "1970-01-01" }, null],
        ["running", { performed_on: "2026-02-30" }, "22008"],
        ["running", { performed_on: "infinity" }, "23514"],
      ];
      for (const [discipline, changes, refused, extra] of cases) {
        const row = performance(discipline, changes);
        const label = `${discipline} ${JSON.stringify(changes)}`;
        if (refused) await refuses("ranking_performances", row, refused, label);
        else await accepts("ranking_performances", row, label);
        // Le moteur et la base refusent les mêmes saisies. Seule différence : le
        // moteur ignore un champ en trop, la base le refuse.
        const version = { strength: "strength-1", running: "running-1" }[
          row.discipline
        ];
        const { recordable } = Engine.check(row, { version });
        assert.equal(
          recordable,
          !refused || extra === true,
          `moteur : ${label}`,
        );
      }
      for (const [discipline, events] of Object.entries(Reference.EVENTS))
        for (const event of events)
          await accepts(
            "ranking_performances",
            performance(discipline, { event }),
            event,
          );
    },
  );

  await check("performances : champs obligatoires et tailles", async () => {
    for (const [field, expected] of [
      ["id", "23502"],
      ["discipline", "23502"],
      ["event", "23502"],
      ["category", "23502"],
      ["performed_on", "23502"],
      ["age", "23502"],
      ["conditions", "23502"],
      ["noted_at", "23502"],
      // Sans membre, la politique refuse avant la contrainte.
      ["user_id", "42501"],
    ])
      await refuses(
        "ranking_performances",
        performance("running", { [field]: null }),
        expected,
        field,
      );
    for (const conditions of [[], "texte", 1, sizedJson(2001)])
      await refuses(
        "ranking_performances",
        performance("running", { conditions }),
        "23514",
      );
    await accepts(
      "ranking_performances",
      performance("running", { conditions: sizedJson(2000) }),
    );
    for (const proof of ["", "x".repeat(501)])
      await refuses(
        "ranking_performances",
        performance("running", { proof }),
        "23514",
      );
    for (const proof of ["x", "é".repeat(500)])
      await accepts("ranking_performances", performance("running", { proof }));
    // Heures que le moteur ne sait pas lire.
    for (const noted_at of [
      "infinity",
      "-infinity",
      "10000-01-01T00:00:00Z",
      "1969-12-31T23:59:59Z",
    ]) {
      await refuses(
        "ranking_performances",
        performance("running", { noted_at }),
        "23514",
        noted_at,
      );
      await refuses(
        "ranking_choices",
        choice("category", { category: "homme" }, { noted_at }),
        "23514",
        noted_at,
      );
    }
    for (const noted_at of ["1970-01-01T00:00:00Z", "9999-12-31T23:59:59Z"])
      await accepts(
        "ranking_performances",
        performance("running", { noted_at }),
      );
  });

  await check(
    "valeurs extrêmes : 260 % de la référence et marathon de 12 h acceptés",
    async () => {
      const [{ percent, loadKg }] = Engine.thresholds(
        "squat",
        { category: "homme", age: 28, bodyWeight: 70 },
        "strength-1",
      );
      const load_kg = Math.ceil((loadKg / percent) * 260 * 2) / 2;
      assert.ok(load_kg > 300, `${load_kg} kg`);
      await accepts(
        "ranking_performances",
        performance("strength", { load_kg }),
      );
      await accepts(
        "ranking_performances",
        performance("running", { event: "marathon", seconds: 12 * 3600 }),
      );
    },
  );

  await check(
    "fuseau : lendemain UTC accepté, deux jours d'avance refusés",
    async () => {
      const day = async (offset) =>
        (
          await db.query(
            `select ((clock_timestamp() at time zone 'UTC')::date + ${offset})::text as day`,
          )
        ).rows[0].day;
      // Quel que soit le fuseau de la connexion.
      for (const zone of ["UTC", "Pacific/Kiritimati", "Pacific/Pago_Pago"]) {
        await db.exec(`set timezone to '${zone}'`);
        await accepts(
          "ranking_performances",
          performance("running", { performed_on: await day(1) }),
          zone,
        );
        await refuses(
          "ranking_performances",
          performance("running", { performed_on: await day(2) }),
          "23514",
          zone,
        );
      }
      await db.exec("reset timezone");
    },
  );

  await check(
    "restauration : la date est comparée à la ligne, pas à aujourd'hui",
    async () => {
      const restore = (performed_on) => {
        const row = {
          ...performance("running", { performed_on }),
          recorded_at: "2026-03-10T23:30:00+00:00",
        };
        return db.query(insertSql("ranking_performances", [row]), [
          JSON.stringify([row]),
        ]);
      };
      assert.equal((await restore("2026-03-11")).rows.length, 1);
      await assert.rejects(restore("2026-03-12"), code("23514"));
    },
  );

  await check(
    "choix : chaque type avec ses champs, et rien d'autre",
    async () => {
      const target = performance("strength");
      await accepts("ranking_performances", target);
      const own = { performance_id: target.id };
      const strength = { discipline: "strength" };
      const valid = [
        choice("category", { category: "femme" }),
        choice("distances", { events: ["fiveKm", "tenKm"] }),
        choice(
          "version",
          { version: "strength-1", state: "candidate" },
          strength,
        ),
        choice("target", { event: "squat", rank: "elite" }, strength),
        choice("target", {}, strength),
        choice(
          "confirmation",
          { alerts: ["reference"], settings: "alerts-1" },
          own,
        ),
        choice("withdrawal", { reason: "error" }, own),
        choice("category", sizedJson(500)),
      ];
      for (const row of valid) await accepts("ranking_choices", row, row.kind);
      const invalid = [
        [choice("rank", { rank: "chad" }), "23514"],
        [choice("category", {}, strength), "23514"],
        [choice("version", { version: "strength-1" }), "23514"],
        [choice("target", {}, { discipline: "swimming" }), "23514"],
        [choice("target", {}, { ...strength, ...own }), "23514"],
        [choice("confirmation", {}), "23514"],
        [choice("withdrawal", {}), "23514"],
        [choice("distances", {}, own), "23514"],
        [choice("category", []), "23514"],
        [choice("category", sizedJson(501)), "23514"],
        [choice("category", null), "23502"],
        [choice(null, {}), "23502"],
        [choice("category", {}, { id: null }), "23502"],
        [choice("category", {}, { noted_at: null }), "23502"],
        [choice("withdrawal", {}, { performance_id: newId() }), "23503"],
      ];
      for (const [row, expected] of invalid)
        await refuses("ranking_choices", row, expected, JSON.stringify(row));
    },
  );

  // ---------- Accès et immuabilité ----------

  const ofB = performance("strength", {}, B);
  const choiceOfB = choice("category", { category: "femme" }, {}, B);
  await send(db, B, "ranking_performances", [ofB]);
  await send(db, B, "ranking_choices", [choiceOfB]);
  await save(db, B, [step({ covers: [ofB.id, choiceOfB.id] })]);

  await check(
    "accès : un membre ne lit et n'ajoute rien chez un autre",
    async () => {
      for (const table of TABLES) {
        const own = await as(db, B, `select user_id from public.${table}`);
        assert.deepEqual(own, [{ user_id: B }], table);
        const seen = await as(
          db,
          A,
          `select 1 from public.${table} where user_id = $1`,
          [B],
        );
        assert.deepEqual(seen, [], table);
        const all = await as(db, A, `select user_id from public.${table}`);
        assert.ok(
          all.every((row) => row.user_id === A),
          table,
        );
      }
      await assert.rejects(
        send(db, A, "ranking_performances", [performance("running", {}, B)]),
        DENIED,
      );
      await assert.rejects(
        send(db, A, "ranking_choices", [choice("category", {}, {}, B)]),
        DENIED,
      );
      // Reprendre l'identifiant de l'autre crée une ligne à soi, sans rien révéler.
      await accepts(
        "ranking_performances",
        performance("strength", { id: ofB.id, load_kg: 60 }),
      );
      const [kept] = await listJson(db, "ranking_performances", B);
      assert.equal(kept.load_kg, 120);
    },
  );

  await check(
    "choix : confirmer ou retirer la performance d'un autre est impossible",
    async () => {
      const other = performance("strength", {}, B);
      await send(db, B, "ranking_performances", [other]);
      for (const kind of ["confirmation", "withdrawal"])
        await assert.rejects(
          send(db, A, "ranking_choices", [
            choice(kind, {}, { performance_id: other.id }),
          ]),
          code("23503"),
        );
    },
  );

  await check(
    "visiteur : aucun accès aux tables ni aux fonctions",
    async () => {
      for (const table of TABLES) {
        for (const sql of [
          `select * from public.${table}`,
          `insert into public.${table} default values`,
          `update public.${table} set user_id = user_id`,
          `delete from public.${table}`,
          `truncate public.${table}`,
        ])
          await assert.rejects(asVisitor(db, sql), DENIED, sql);
      }
      await assert.rejects(
        asVisitor(db, "select public.erase_my_rankings()"),
        DENIED,
      );
      await assert.rejects(
        asVisitor(db, "select public.save_ranking_results($1, '[]')", [A]),
        DENIED,
      );
    },
  );

  await check(
    "immuabilité : ni modification ni effacement, même par le propriétaire",
    async () => {
      const contents = async () =>
        JSON.stringify(
          await Promise.all(TABLES.map((table) => listJson(db, table, B))),
        );
      const kept = await contents();
      for (const table of TABLES)
        for (const sql of [
          `update public.${table} set user_id = user_id`,
          `delete from public.${table}`,
          `truncate public.${table} cascade`,
        ]) {
          await assert.rejects(as(db, B, sql), DENIED, sql);
          await assert.rejects(asServer(db, sql), DENIED, `serveur : ${sql}`);
        }
      // Écraser une ligne par un envoi répété demanderait le droit UPDATE.
      await assert.rejects(
        as(
          db,
          B,
          `insert into public.ranking_performances (user_id, id, discipline, event, category, performed_on, age, seconds, conditions, noted_at)
           values ($1, $2, 'running', 'fiveKm', 'homme', '2026-12-01', 28, 900, '{}', now())
           on conflict (user_id, id) do update set seconds = excluded.seconds`,
          [B, ofB.id],
        ),
        DENIED,
      );
      assert.equal(await contents(), kept);
    },
  );

  await check("heure du serveur : le membre ne peut pas la fixer", async () => {
    const recorded_at = "2020-01-01T00:00:00Z";
    await assert.rejects(
      send(db, A, "ranking_performances", [
        { ...performance("running"), recorded_at },
      ]),
      DENIED,
    );
    await assert.rejects(
      send(db, A, "ranking_choices", [
        { ...choice("category", {}), recorded_at },
      ]),
      DENIED,
    );
    const [saved] = await send(db, A, "ranking_performances", [
      performance("running"),
    ]);
    assert.ok(Math.abs(Date.now() - new Date(saved.recorded_at)) < 60_000);
  });

  await check(
    "résultats : le membre lit les siens et n'écrit jamais",
    async () => {
      await assert.rejects(
        as(
          db,
          B,
          `insert into public.ranking_results (user_id, discipline, position, cause, covers, engine_version, assessments, standing)
           values ($1, 'strength', 2, 'performance', array[$2::uuid], 1, '[]', '{"global":{"rank":"chad"}}')`,
          [B, ofB.id],
        ),
        DENIED,
      );
      await assert.rejects(
        as(db, B, "select public.save_ranking_results($1, $2)", [
          B,
          JSON.stringify([step({ position: 2, covers: [ofB.id] })]),
        ]),
        DENIED,
      );
      assert.equal(await count(db, "ranking_results", B), 1);
      // Le serveur ne crée ni performance ni choix à la place du membre.
      for (const [table, row] of [
        ["ranking_performances", performance("running", {}, B)],
        ["ranking_choices", choice("category", {}, {}, B)],
      ])
        await assert.rejects(
          asServer(db, insertSql(table, [row]), [JSON.stringify([row])]),
          DENIED,
        );
    },
  );

  await check(
    "envoi répété : aucun doublon, ligne d'origine gardée",
    async () => {
      const first = performance("running", { seconds: 3000 });
      assert.equal(
        (await send(db, A, "ranking_performances", [first])).length,
        1,
      );
      const again = { ...first, seconds: 1500 };
      const next = performance("running");
      // Le serveur ne renvoie que la nouvelle ligne.
      const saved = await send(db, A, "ranking_performances", [again, next]);
      assert.deepEqual(
        saved.map((row) => row.id),
        [next.id],
      );
      const rows = (await listJson(db, "ranking_performances", A)).filter(
        (row) => row.id === first.id,
      );
      assert.deepEqual(
        rows.map((row) => row.seconds),
        [3000],
      );
      const pick = choice("category", { category: "homme" });
      await accepts("ranking_choices", pick);
      assert.deepEqual(
        await send(db, A, "ranking_choices", [
          { ...pick, value: { category: "femme" } },
        ]),
        [],
      );
    },
  );

  // ---------- Enregistrement des résultats ----------

  await check("effacement : seulement ses propres lignes", async () => {
    const others = await Promise.all(TABLES.map((t) => listJson(db, t, B)));
    assert.ok((await count(db, "ranking_performances", A)) > 30);
    await as(db, A, "select public.erase_my_rankings()");
    for (const [i, table] of TABLES.entries()) {
      assert.equal(await count(db, table, A), 0, table);
      assert.deepEqual(await listJson(db, table, B), others[i], table);
    }
    assert.deepEqual(await profiles(), keptProfiles);
    // Relancer ne fait rien ; sans membre connecté, refus.
    await as(db, A, "select public.erase_my_rankings()");
    await assert.rejects(
      as(db, null, "select public.erase_my_rankings()"),
      code("42501", /Connexion requise/),
    );
    await assert.rejects(
      asServer(db, "select public.erase_my_rankings()"),
      DENIED,
    );
  });

  await check("limite : 2 000 performances et choix par membre", async () => {
    const FULL = code("PT413", /^luxa-ranking-limit$/);
    const total = async (user) =>
      (await count(db, "ranking_performances", user)) +
      (await count(db, "ranking_choices", user));
    const runs = (n, user = A) =>
      Array.from({ length: n }, () => performance("running", {}, user));
    const targets = (n) =>
      Array.from({ length: n }, () =>
        choice("target", { level: 5 }, { discipline: "running" }),
      );

    await as(db, A, "select public.erase_my_rankings()");
    const others = await total(B);
    // Les deux tables comptent ensemble, et un envoi refusé n'ajoute rien.
    const lastRuns = runs(1000);
    await send(db, A, "ranking_performances", lastRuns);
    const lastTargets = targets(999);
    await send(db, A, "ranking_choices", lastTargets);
    await assert.rejects(send(db, A, "ranking_choices", targets(2)), FULL);
    await assert.rejects(send(db, A, "ranking_performances", runs(2)), FULL);
    assert.equal(await total(A), 1999);
    await send(db, A, "ranking_performances", runs(1));
    assert.equal(await total(A), 2000);
    await assert.rejects(send(db, A, "ranking_performances", runs(1)), FULL);
    await assert.rejects(send(db, A, "ranking_choices", targets(1)), FULL);
    await assert.rejects(send(db, A, "ranking_performances", runs(2001)), FULL);

    // À la limite : un renvoi passe sans rien ajouter, sauf s'il contient du neuf.
    assert.deepEqual(await send(db, A, "ranking_performances", lastRuns), []);
    assert.deepEqual(await send(db, A, "ranking_choices", lastTargets), []);
    await assert.rejects(
      send(db, A, "ranking_performances", [...lastRuns, ...runs(1)]),
      FULL,
    );
    assert.equal(await total(A), 2000);

    // Un autre membre n'est pas gêné. Effacer rend la place.
    await send(db, B, "ranking_performances", runs(1, B));
    assert.equal(await total(B), others + 1);
    await as(db, A, "select public.erase_my_rankings()");
    await send(db, A, "ranking_performances", runs(1));
    assert.equal(await total(A), 1);
  });

  await check("enregistrement : toutes les étapes ou aucune", async () => {
    const lift = performance("strength");
    const run = performance("running");
    await send(db, A, "ranking_performances", [lift, run]);
    const first = step({
      covers: [lift.id],
      assessments: [{ performance_id: lift.id, rank: "or" }],
    });
    const running = {
      discipline: "running",
      reference_version: "running-1",
      covers: [run.id],
    };
    const refused = [
      // Une étape correcte suivie d'une étape fausse.
      [[first, step({ ...running, cause: "autre" })], code("23514")],
      [[first, step({ ...running, engine_version: 0 })], code("23514")],
      [[first, step({ ...running, reference_state: null })], code("23514")],
      [[first, step({ ...running, standing: null })], code("23514")],
      [[first, step({ ...running, position: 0 })], code("23514")],
      [[first, step({ ...running, position: null })], code("23502")],
      [[first, first], code("23505")],
      [[first, step({ position: 2, cause: "batch" })], code("23514")],
      [[step({ cause: "recalculation", covers: [lift.id] })], code("23514")],
      // Un trou dans la suite des étapes.
      [[first, step({ position: 3, covers: [lift.id] })], STALE],
      [[step({ ...running, position: 2 })], STALE],
      // Un fait inconnu, vide, ou celui d'un autre membre.
      [[first, step({ ...running, covers: [newId()] })], STALE],
      [[first, step({ ...running, covers: [null] })], STALE],
      [[step({ covers: [choiceOfB.id] })], STALE],
      [[step({ covers: [lift.id], assessments: [{}] })], STALE],
      // Un envoi qui n'est pas une liste d'étapes.
      [null, code("22023")],
      [{ steps: [first] }, code("22023")],
    ];
    for (const [steps, expected] of refused) {
      await assert.rejects(save(db, A, steps), expected, JSON.stringify(steps));
      assert.equal(await count(db, "ranking_results", A), 0);
    }
    await save(db, A, []);
    assert.equal(await count(db, "ranking_results", A), 0);
    await save(db, A, [first, step(running)]);
    assert.equal(await count(db, "ranking_results", A), 2);
    // La même position une seconde fois : le serveur doit relire.
    await assert.rejects(save(db, A, [first]), code("23505"));
    // Un autre membre a ses propres positions.
    assert.equal(await count(db, "ranking_results", B), 1);
    const [seen] = await as(
      db,
      A,
      "select covers, assessments from public.ranking_results where discipline = 'strength'",
    );
    assert.deepEqual(seen, {
      covers: [lift.id],
      assessments: first.assessments,
    });
  });

  await check(
    "effacement pendant un calcul : aucun résultat ne réapparaît",
    async () => {
      const [lift] = (await listJson(db, "ranking_performances", A)).filter(
        (row) => row.discipline === "strength",
      );
      const assessments = [{ performance_id: lift.id }];
      const late = [
        step({ position: 2, cause: "batch", covers: [lift.id], assessments }),
        // Ne couvre aucun fait : la conception d'origine l'aurait enregistrée.
        step({ position: 2, cause: "recalculation", assessments }),
        step({ position: 2, cause: "recalculation" }),
        step({ position: 1, cause: "recalculation", assessments }),
      ];
      await as(db, A, "select public.erase_my_rankings()");
      for (const one of late)
        await assert.rejects(save(db, A, [one]), STALE, JSON.stringify(one));
      // Même si le membre a recommencé entre-temps.
      const fresh = performance("strength");
      await send(db, A, "ranking_performances", [fresh]);
      await save(db, A, [step({ covers: [fresh.id] })]);
      await assert.rejects(save(db, A, [late[1]]), STALE);
      assert.equal(await count(db, "ranking_results", A), 1);
    },
  );

  await check(
    "service_role soumis au RLS : l'enregistrement serait refusé",
    async () => {
      // La fonction garde en mémoire ses requêtes préparées avec l'ancien réglage.
      await db.exec("alter role service_role nobypassrls; discard plans;");
      try {
        // Aucune ligne visible : la fonction croit les faits effacés.
        await assert.rejects(
          save(db, B, [step({ position: 2, covers: [ofB.id] })]),
          STALE,
        );
      } finally {
        await db.exec("alter role service_role bypassrls; discard plans;");
      }
    },
  );

  // ---------- Avec le vrai moteur ----------

  await check(
    "moteur : faits de la base, étapes enregistrées, puis plus rien à ajouter",
    async () => {
      await as(db, A, "select public.erase_my_rankings()");
      const official = engineWith({ STATES: OFFICIAL });
      const day = (n) => `2026-11-${String(n).padStart(2, "0")}`;
      const at = (n) => `2026-12-22T09:00:${String(n).padStart(2, "0")}.000Z`;
      const lifts = [
        ["squat", 170],
        ["bench", 110.5],
        ["deadlift", 200],
      ].map(([event, load_kg], i) =>
        performance("strength", {
          event,
          load_kg,
          performed_on: day(i + 1),
          noted_at: at(i + 1),
        }),
      );
      const runs = [performance("running", { noted_at: at(5) })];
      const station = performance("hyrox", { noted_at: at(6) });
      await send(db, A, "ranking_choices", [
        choice("category", { category: "homme" }, { noted_at: at(0) }),
        choice(
          "version",
          { version: "strength-1", state: "official" },
          { discipline: "strength", noted_at: at(0) },
        ),
        choice(
          "version",
          { version: "running-1", state: "candidate" },
          { discipline: "running", noted_at: at(0) },
        ),
        choice("distances", { events: ["tenKm"] }, { noted_at: at(0) }),
      ]);
      await send(db, A, "ranking_performances", [...lifts, ...runs, station]);
      const facts = async () => ({
        performances: await listJson(db, "ranking_performances", A),
        choices: await listJson(db, "ranking_choices", A),
      });
      const done = () => listJson(db, "ranking_results", A);
      const advance = async () => {
        const { steps, pending } = official.steps(await facts(), await done());
        assert.deepEqual(pending, []);
        await save(db, A, steps);
        const again = official.steps(await facts(), await done());
        assert.deepEqual(again.steps, [], "rien de nouveau à enregistrer");
        return steps;
      };
      const first = await advance();
      assert.deepEqual(
        first.map((one) => [one.discipline, one.position, one.cause]).sort(),
        [
          ["hyrox", 1, "performance"],
          ["running", 1, "performance"],
          ["strength", 1, "performance"],
          ["strength", 2, "performance"],
          ["strength", 3, "performance"],
        ],
      );
      // Correction : nouvelle performance et retrait de l'ancienne, même geste.
      const fixed = performance("strength", {
        event: "bench",
        load_kg: 100,
        performed_on: day(2),
        noted_at: at(10),
      });
      await send(db, A, "ranking_performances", [fixed]);
      await send(db, A, "ranking_choices", [
        choice(
          "withdrawal",
          { reason: "correction", replacedBy: fixed.id },
          { performance_id: lifts[1].id, noted_at: at(10) },
        ),
      ]);
      const [correction] = await advance();
      assert.equal(correction.cause, "correction");
      assert.equal(correction.position, 4);
      // Le classement lu en base est celui du moteur.
      const last = (await done())
        .filter((row) => row.discipline === "strength")
        .sort((a, b) => b.position - a.position)[0];
      assert.deepEqual(last.standing, correction.standing);
      assert.ok(last.standing.global);
      assert.deepEqual(
        official.standing(await facts(), {
          discipline: "strength",
          steps: await done(),
        }).global,
        last.standing.global,
      );
    },
  );

  // ---------- Suppression du compte et retour arrière ----------

  await check(
    "retour arrière : refusé tant qu'il reste une donnée",
    async () => {
      const kept = await Promise.all(TABLES.map((t) => listJson(db, t, A)));
      await failsAsOne(db, ROLLBACK, code("P0001", /contiennent des données/));
      assert.deepEqual(
        await Promise.all(TABLES.map((t) => listJson(db, t, A))),
        kept,
      );
      assert.deepEqual(results(await verify(db)), OK);
    },
  );

  await check(
    "suppression du compte : ses lignes partent avec lui",
    async () => {
      // Comme Supabase Auth, qui n'a aucun droit sur ces tables.
      await withRole(db, "supabase_auth_admin", null, () =>
        db.query("delete from auth.users where id = $1", [A]),
      );
      for (const table of TABLES) {
        assert.equal(await count(db, table, A), 0, table);
        assert.ok((await count(db, table, B)) > 0, table);
      }
    },
  );

  await check(
    "retour arrière : tables vides retirées, puis réinstallation",
    async () => {
      await as(db, B, "select public.erase_my_rankings()");
      await db.exec(ROLLBACK);
      assert.deepEqual(await describeSchema(db), before);
      const { rows } = await db.query(`
        select relname from pg_class where relname like 'ranking\\_%'
        union all
        select proname from pg_proc where proname in ('save_ranking_results', 'erase_my_rankings', 'check_ranking_limit')`);
      assert.deepEqual(rows, []);
      await db.exec(INSTALL);
      assert.deepEqual(results(await verify(db)), OK);
      assert.deepEqual(await describeSchema(db), before);
    },
  );
  await db.close();
}

await suite("Migrations du dépôt", false);
if (readdirSync(migrations).some((name) => name.includes("protection")))
  console.log("\nProtections déjà dans les migrations : une seule série.");
else await suite("Avec les protections de la production", true);

console.log(`\n${passed} vérifications réussies.`);
