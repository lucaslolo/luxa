// Teste la migration du podium, verification.sql et retour-arriere.sql sur un
// PostgreSQL 17 en mémoire (PGlite), avec les vrais calculs du moteur des
// classements. Jamais de réseau, jamais la base réelle.
//   npm i --prefix <dossier temporaire> @electric-sql/pglite@0.3
//   node test-base.mjs <dossier temporaire>
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { Engine, Reference } from "../../../../tests/unit/ranking-helpers.mjs";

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
const PODIUM = "20261222200000_member_podium.sql";
const INSTALL = readFileSync(join(migrations, PODIUM), "utf8");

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
  if (file <= "20261222150000_rankings.sql")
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
const code = (expected) => (error) => {
  assert.equal(error.code, expected, error.message);
  return true;
};
const DENIED = code("42501");
const verify = async () => (await db.query(read("verification.sql"))).rows;

// ---------- Membres et performances ----------

let counter = 0;
const newId = () =>
  `00000000-0000-4000-9000-${String(++counter).padStart(12, "0")}`;
const names = ["Ana", "Bruno", "Chloé", "Dina", "Eliot"];
const [ANA, BRUNO, CHLOE, DINA, ELIOT] = names.map(newId);
await db.query(
  `insert into auth.users (id) values ${names.map((_, i) => `($${i + 1})`).join()}`,
  [ANA, BRUNO, CHLOE, DINA, ELIOT],
);

const CONDITIONS = {
  strength: {
    rules: 1,
    reps: 1,
    bar: "straight",
    gear: "raw",
    fullRange: true,
    assisted: false,
  },
  running: {
    rules: 1,
    surface: "road",
    fullDistance: true,
    elapsedTime: true,
    downhill: false,
  },
  hyrox: { rules: 1, season: "2026/27", fullStation: true },
};
const fact = (discipline, values) => ({
  id: newId(),
  discipline,
  category: "homme",
  performed_on: "2026-12-01",
  age: 28,
  body_weight_kg: discipline === "strength" ? 80 : null,
  load_kg: null,
  seconds: null,
  context: null,
  division: null,
  conditions: CONDITIONS[discipline],
  proof: null,
  ...values,
});
const lift = (event, load, values) =>
  fact("strength", { event, load_kg: load, ...values });
const run = (event, seconds, values) =>
  fact("running", { event, seconds, ...values });
const station = (event, seconds, values) =>
  fact("hyrox", {
    event,
    seconds,
    context: "competition",
    division: "open",
    ...values,
  });
const choice = (kind, value, values = {}) => ({
  id: newId(),
  kind,
  discipline: null,
  performance_id: null,
  value,
  ...values,
});
const versions = Object.entries(Reference.VERSIONS).map(
  ([version, { discipline }]) =>
    choice(
      "version",
      { version, state: Reference.STATES[version].state },
      { discipline },
    ),
);
const start = (category = "homme", distances = ["tenKm"]) => [
  choice("category", { category }),
  choice("distances", { events: distances }),
  ...versions.map((row) => ({ ...row, id: newId() })),
];

// Comme le site puis la fonction serveur : ajoute les faits avec les droits du
// membre, calcule les étapes avec le vrai moteur, les enregistre.
const clock = { now: Date.parse("2026-12-22T08:00:00.000Z") };
async function send(member, { choices = [], performances = [] }) {
  clock.now += 1000;
  const noted_at = new Date(clock.now).toISOString();
  for (const [table, rows] of [
    ["ranking_performances", performances],
    ["ranking_choices", choices],
  ]) {
    if (!rows.length) continue;
    const columns = [
      ...new Set(["user_id", "noted_at", ...Object.keys(rows[0])]),
    ];
    await as(
      member,
      `insert into public.${table} (${columns}) select ${columns}
       from jsonb_populate_recordset(null::public.${table}, $1)`,
      [
        JSON.stringify(
          rows.map((row) => ({ ...row, user_id: member, noted_at })),
        ),
      ],
    );
  }
  const all = async (table) =>
    (
      await as(
        member,
        `select coalesce(jsonb_agg(to_jsonb(t)), '[]') as rows from public.${table} t`,
      )
    )[0].rows;
  const { steps } = Engine.steps(
    {
      performances: await all("ranking_performances"),
      choices: await all("ranking_choices"),
    },
    (await all("ranking_results")).sort((a, b) => a.position - b.position),
  );
  if (steps.length)
    await withRole(
      "service_role",
      null,
      "select public.save_ranking_results($1, $2)",
      [member, JSON.stringify(steps)],
    );
}
const join_ = (member, pseudonym) =>
  as(
    member,
    "insert into public.podium_members (user_id, pseudonym) values ($1, $2)",
    [member, pseudonym],
  );
const leave = (member) =>
  as(member, "delete from public.podium_members where user_id = $1", [member]);
const board = (member, discipline, event, category, division) =>
  as(member, "select * from public.member_podium($1, $2, $3, $4)", [
    discipline,
    event ?? null,
    category ?? null,
    division ?? null,
  ]);
const lines = async (...args) =>
  (await board(...args)).map(
    ({ place, pseudonym, load_kg, seconds, rank }) =>
      `${place} ${pseudonym} ${load_kg === null ? (seconds ?? rank) : Number(load_kg)}`,
  );

// ---------- Installation ----------

await check("vérification : en échec avant l'installation", async () => {
  assert.ok((await verify()).every(({ resultat }) => resultat === "échec"));
});
// Tout ce qui existait, sauf erase_my_rankings, remplacée exprès.
const existing = async () =>
  (
    await db.query(`
      select c.relname::text as name, c.relacl::text as rights, c.relrowsecurity::text as rls
      from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'r'
        and c.relname <> 'podium_members'
      union all
      select tablename || '.' || policyname, cmd || roles::text, coalesce(qual, '') || coalesce(with_check, '')
      from pg_policies where tablename <> 'podium_members'
      union all
      select p.oid::regprocedure::text, p.proacl::text,
        case p.proname when 'erase_my_rankings' then '' else pg_get_functiondef(p.oid) end
      from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname <> 'member_podium'
      order by 1`)
  ).rows;
const before = await existing();
await db.exec(INSTALL);
await check("installation : chaque contrôle est ok", async () => {
  const rows = await verify();
  assert.ok(rows.length >= 6);
  assert.deepEqual(
    rows.filter(({ resultat }) => resultat !== "ok"),
    [],
  );
});
await check("tables, droits et règles existants inchangés", async () => {
  assert.ok(before.length > 30, `${before.length} éléments comparés`);
  assert.deepEqual(await existing(), before);
});

// ---------- Apparaître ou non ----------

await send(ANA, {
  choices: start(),
  performances: [
    lift("squat", 160),
    lift("bench", 110),
    lift("deadlift", 200),
    run("tenKm", 2700),
  ],
});
await send(BRUNO, {
  choices: start(),
  // Plus lourd, mais avec 30 kg de plus : son niveau est plus bas.
  performances: [
    lift("squat", 165, { body_weight_kg: 110 }),
    lift("bench", 112.5, { body_weight_kg: 110 }),
    lift("deadlift", 205, { body_weight_kg: 110 }),
  ],
});
await send(CHLOE, {
  choices: start("femme"),
  performances: [
    lift("squat", 125, { category: "femme", body_weight_kg: 60 }),
    lift("bench", 75, { category: "femme", body_weight_kg: 60 }),
    lift("deadlift", 150, { category: "femme", body_weight_kg: 60 }),
    run("tenKm", 2700, { category: "femme" }),
  ],
});

await check("personne n'apparaît sans l'avoir choisi", async () => {
  assert.deepEqual(await board(DINA, "strength"), []);
  assert.deepEqual(await board(ANA, "strength", "squat", "homme"), []);
});
await join_(ANA, "Ana");
await join_(BRUNO, "Bruno_110");
await check("ceux qui participent sont vus de tous les membres", async () => {
  assert.deepEqual(await lines(DINA, "strength", "squat", "homme"), [
    "1 Bruno_110 165",
    "2 Ana 160",
  ]);
  assert.deepEqual(await board(ANA, "strength", "squat", "homme"), [
    {
      place: 1,
      pseudonym: "Bruno_110",
      is_me: false,
      rank: null,
      load_kg: "165",
      seconds: null,
    },
    {
      place: 2,
      pseudonym: "Ana",
      is_me: true,
      rank: null,
      load_kg: "160",
      seconds: null,
    },
  ]);
});
await check("général : le niveau, donc le poids de corps, compte", async () => {
  const rows = await board(DINA, "strength");
  assert.deepEqual(
    rows.map(({ place, pseudonym }) => [place, pseudonym]),
    [
      [1, "Ana"],
      [2, "Bruno_110"],
    ],
  );
  assert.ok(Reference.RANKS.includes(rows[0].rank));
  assert.deepEqual([rows[0].load_kg, rows[0].seconds], [null, null]);
});
await check(
  "général : hommes et femmes ensemble ; épreuves séparées",
  async () => {
    await join_(CHLOE, "Chloé");
    assert.equal((await board(ANA, "strength")).length, 3);
    assert.deepEqual(await lines(ANA, "running", "tenKm", "femme"), [
      "1 Chloé 2700",
    ]);
    assert.deepEqual(await lines(ANA, "running", "tenKm", "homme"), [
      "1 Ana 2700",
    ]);
  },
);
await check("général : il faut toutes ses épreuves", async () => {
  await send(DINA, { choices: start(), performances: [lift("squat", 160)] });
  await join_(DINA, "Dina");
  const strength = await board(DINA, "strength");
  assert.ok(!strength.some(({ pseudonym }) => pseudonym === "Dina"));
  // Même charge qu'Ana : même place, puis la place suivante est la quatrième.
  assert.deepEqual(await lines(DINA, "strength", "squat", "homme"), [
    "1 Bruno_110 165",
    "2 Ana 160",
    "2 Dina 160",
  ]);
});
await check("course : le temps le plus court gagne", async () => {
  await send(DINA, { performances: [run("tenKm", 2580), run("tenKm", 2900)] });
  assert.deepEqual(await lines(ANA, "running", "tenKm", "homme"), [
    "1 Dina 2580",
    "2 Ana 2700",
  ]);
});

// ---------- Ce qui ne compte pas ----------

await check("impossible, au-delà du record, à confirmer : absent", async () => {
  await send(ELIOT, {
    choices: start(),
    performances: [
      run("tenKm", 900),
      run("fiveKm", 754),
      lift("bench", 60),
      lift("squat", 100, {
        conditions: { ...CONDITIONS.strength, bar: "trap" },
      }),
    ],
  });
  await join_(ELIOT, "Eliot");
  const mine = async (...args) =>
    (await board(ELIOT, ...args)).filter(({ is_me }) => is_me).length;
  assert.equal(await mine("running", "tenKm", "homme"), 0);
  assert.equal(await mine("running", "fiveKm", "homme"), 0);
  assert.equal(await mine("strength", "squat", "homme"), 0);
  assert.equal(await mine("strength", "bench", "homme"), 1);
  // Bond de 60 à 90 kg en un jour : le moteur demande une confirmation.
  await send(ELIOT, {
    performances: [lift("bench", 90, { performed_on: "2026-12-02" })],
  });
  assert.deepEqual(await lines(ELIOT, "strength", "bench", "homme"), [
    "1 Bruno_110 112.5",
    "2 Ana 110",
    "3 Eliot 60",
  ]);
});
await check("une performance retirée ne compte plus", async () => {
  const [{ id }] = await as(
    DINA,
    "select id from public.ranking_performances where seconds = 2580",
  );
  await send(DINA, {
    choices: [
      choice("withdrawal", { reason: "mistake" }, { performance_id: id }),
    ],
  });
  assert.deepEqual(await lines(ANA, "running", "tenKm", "homme"), [
    "1 Ana 2700",
    "2 Dina 2900",
  ]);
});

// ---------- HYROX ----------

await check("HYROX : compétition, par division, sans test isolé", async () => {
  const early = station("skiErg", 240);
  await send(ANA, {
    performances: [
      early,
      station("skiErg", 250),
      station("skiErg", 200, { context: "isolated" }),
      station("skiErg", 245, { division: "pro" }),
    ],
  });
  await send(DINA, {
    performances: [
      station("skiErg", 245),
      station("row", 250, { age: 17 }),
      station("skiErg", 210, {
        conditions: { ...CONDITIONS.hyrox, fullStation: false },
      }),
    ],
  });
  const open = () => lines(BRUNO, "hyrox", "skiErg", "homme", "open");
  assert.deepEqual(await open(), ["1 Ana 240", "2 Dina 245"]);
  assert.deepEqual(await lines(BRUNO, "hyrox", "skiErg", "homme", "pro"), [
    "1 Ana 245",
  ]);
  assert.deepEqual(await board(BRUNO, "hyrox", "skiErg", "femme", "open"), []);
  assert.deepEqual(await board(DINA, "hyrox", "row", "homme", "open"), []);
  assert.deepEqual(await board(DINA, "hyrox"), []);
  await send(ANA, {
    choices: [
      choice("withdrawal", { reason: "mistake" }, { performance_id: early.id }),
    ],
  });
  assert.deepEqual(await open(), ["1 Dina 245", "2 Ana 250"]);
});
await check("changer de catégorie retire de l'ancien classement", async () => {
  await send(DINA, { choices: [choice("category", { category: "femme" })] });
  assert.deepEqual(await lines(BRUNO, "hyrox", "skiErg", "homme", "open"), [
    "1 Ana 250",
  ]);
  assert.deepEqual(await board(DINA, "hyrox", "skiErg", "femme", "open"), []);
  assert.deepEqual(await lines(ANA, "running", "tenKm", "homme"), [
    "1 Ana 2700",
  ]);
});

// ---------- Pseudonymes ----------

await check("pseudonymes : format et unicité", async () => {
  await leave(ELIOT);
  for (const name of [
    "ab",
    "a".repeat(21),
    " Max",
    "Max ",
    "Max  Power",
    "max@mail",
    "a/b/c",
    "Mаx", // « а » cyrillique
    "Max\u200b1",
    "...",
    "",
  ])
    await assert.rejects(join_(ELIOT, name), code("23514"), name);
  for (const name of ["ana", "CHLOÉ", "Bruno_110"])
    await assert.rejects(join_(ELIOT, name), code("23505"), name);
  await join_(ELIOT, "Jean-Loup É.7");
  await as(ELIOT, "update public.podium_members set pseudonym = 'Éliot 7'");
  assert.ok(
    (await lines(ANA, "strength", "bench", "homme")).some((line) =>
      line.includes("Éliot 7"),
    ),
  );
});

// ---------- Droits ----------

await check("un membre ne lit et ne change que sa ligne", async () => {
  assert.deepEqual(
    (await as(ANA, "select pseudonym from public.podium_members")).map(
      (row) => row.pseudonym,
    ),
    ["Ana"],
  );
  await as(ANA, "update public.podium_members set pseudonym = 'Autre'");
  await as(ANA, "delete from public.podium_members where user_id = $1", [
    BRUNO,
  ]);
  assert.equal(
    (await db.query("select from public.podium_members")).rows.length,
    5,
  );
  await assert.rejects(join_(ANA, "Encore"), code("23505"));
  await assert.rejects(
    as(
      ANA,
      "insert into public.podium_members (user_id, pseudonym) values ($1, 'Faux')",
      [newId()],
    ),
    DENIED,
  );
  await assert.rejects(
    as(ANA, "update public.podium_members set user_id = $1", [BRUNO]),
    DENIED,
  );
  // Les lignes des autres restent fermées dans les tables des classements.
  assert.deepEqual(
    await as(
      ANA,
      "select from public.ranking_performances where user_id <> $1 union all select from public.ranking_results where user_id <> $1",
      [ANA],
    ),
    [],
  );
});
await check("visiteur et clé de service : aucun accès", async () => {
  for (const role of ["anon", "service_role"]) {
    await assert.rejects(
      withRole(role, null, "select * from public.member_podium('strength')"),
      DENIED,
    );
    await assert.rejects(
      withRole(role, null, "select * from public.podium_members"),
      DENIED,
    );
  }
  // Un jeton de membre sans identité n'obtient rien.
  assert.deepEqual(
    await as(null, "select * from public.member_podium('strength')"),
    [],
  );
});
await check("valeurs inconnues ou piégées : liste vide", async () => {
  for (const args of [
    ["inconnue"],
    ["strength", "global", "homme"],
    ["strength", "squat' or true --", "homme"],
    ["strength", "squat", "autre"],
    ["hyrox", "skiErg", "homme", null],
  ])
    assert.deepEqual(await board(ANA, ...args), [], args.join());
});

// ---------- Plus de 50 participants ----------

await check("au-delà de 50 : les cinquante premiers, puis soi", async () => {
  const [{ standing, assessments }] = (
    await db.query(
      "select standing, assessments from public.ranking_results where user_id = $1 and discipline = 'strength' order by position desc limit 1",
      [ANA],
    )
  ).rows;
  let last;
  for (let i = 0; i < 60; i += 1) {
    last = newId();
    const copy = structuredClone(standing);
    copy.events.squat.mark = 150 - i;
    await db.query("insert into auth.users (id) values ($1)", [last]);
    await db.query(
      `insert into public.ranking_results (user_id, discipline, position, cause, covers,
        reference_version, reference_state, engine_version, assessments, standing)
       values ($1, 'strength', 1, 'performance', array[$1::uuid], 'strength-1', 'candidate', 1, $2, $3)`,
      [last, JSON.stringify(assessments), JSON.stringify(copy)],
    );
    await join_(last, `Copie ${i}`);
  }
  const seen = await board(last, "strength", "squat", "homme");
  assert.equal(seen.length, 51);
  assert.deepEqual([seen[50].place, seen[50].is_me], [62, true]);
  assert.equal((await board(ANA, "strength", "squat", "homme")).length, 50);
  await db.query(
    "delete from auth.users where id in (select user_id from public.podium_members where pseudonym like 'Copie %')",
  );
});

// ---------- Quitter, effacer, supprimer ----------

await check(
  "quitter le podium : absent aussitôt, performances gardées",
  async () => {
    await leave(BRUNO);
    assert.ok(!(await lines(ANA, "strength")).join().includes("Bruno"));
    assert.equal(
      (await as(BRUNO, "select from public.ranking_performances")).length,
      3,
    );
  },
);
await check("effacer ses données retire aussi le pseudonyme", async () => {
  await as(CHLOE, "select public.erase_my_rankings()");
  for (const table of [
    "podium_members",
    "ranking_performances",
    "ranking_choices",
    "ranking_results",
  ])
    assert.equal(
      (
        await db.query(`select from public.${table} where user_id = $1`, [
          CHLOE,
        ])
      ).rows.length,
      0,
      table,
    );
  assert.equal((await as(ANA, "select from public.podium_members")).length, 1);
  await assert.rejects(
    withRole("anon", null, "select public.erase_my_rankings()"),
    DENIED,
  );
});
await check("supprimer son compte retire du podium", async () => {
  await db.query("delete from auth.users where id = $1", [ELIOT]);
  assert.equal(
    (
      await db.query("select from public.podium_members where user_id = $1", [
        ELIOT,
      ])
    ).rows.length,
    0,
  );
});

// ---------- Retour en arrière ----------

await check(
  "retour en arrière : tout revient, classements gardés",
  async () => {
    await db.exec(read("retour-arriere.sql"));
    assert.deepEqual(await existing(), before);
    assert.ok((await verify()).every(({ resultat }) => resultat === "échec"));
    assert.equal(
      (await as(ANA, "select from public.ranking_results")).length > 0,
      true,
    );
    await as(ANA, "select public.erase_my_rankings()");
    assert.equal(
      (await as(ANA, "select from public.ranking_results")).length,
      0,
    );
  },
);
await check("l'installation peut être refaite", async () => {
  await db.exec(INSTALL);
  assert.ok((await verify()).every(({ resultat }) => resultat === "ok"));
});

console.log(`\n${passed} contrôles réussis`);
