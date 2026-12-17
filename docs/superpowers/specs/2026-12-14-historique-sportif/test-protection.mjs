// Teste protection-ancien-onglet.sql sur un PostgreSQL 17 en mémoire, après
// les 8 migrations du projet. Jamais de réseau, jamais la base réelle.
//   npm i --prefix <dossier temporaire> @electric-sql/pglite@0.3
//   node test-protection.mjs <dossier temporaire>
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
const one = async (sql, params) => (await db.query(sql, params)).rows[0];

// Supabase minimal : rôles, auth.users, auth.uid() lu dans le jeton, droits
// accordés d'office aux nouvelles tables et fonctions.
await db.exec(`
  create role anon nologin; create role authenticated nologin;
  create schema auth; grant usage on schema auth to anon, authenticated;
  create table auth.users (id uuid primary key, raw_user_meta_data jsonb default '{}');
  create function auth.uid() returns uuid language sql stable as
    $$ select nullif(current_setting('request.jwt.claims', true)::jsonb ->> 'sub', '')::uuid $$;
  alter default privileges in schema public grant all on tables to anon, authenticated;
  alter default privileges in schema public grant all on functions to anon, authenticated;
  grant usage on schema public to anon, authenticated;
`);
for (const file of readdirSync(migrations).sort())
  await db.exec(readFileSync(join(migrations, file), "utf8"));

const A = "00000000-0000-0000-0000-00000000000a";
const B = "00000000-0000-0000-0000-00000000000b";
await db.query("insert into auth.users (id) values ($1), ($2)", [A, B]);

// Requête faite par l'API au nom d'un membre (null : visiteur).
async function as(user, sql, params) {
  const claims = user
    ? JSON.stringify({ sub: user, role: "authenticated" })
    : "";
  await db.exec(
    `set role ${user ? "authenticated" : "anon"}; select set_config('request.jwt.claims', '${claims}', false);`,
  );
  try {
    return await db.query(sql, params);
  } finally {
    await db.exec(
      "reset role; select set_config('request.jwt.claims', '', false);",
    );
  }
}
// Envoi du site : upsert, comme supabase-js (insert … on conflict do update).
const push = (user, data, owner = user) =>
  as(
    user,
    `insert into public.training_log (user_id, data) values ($1, $2)
     on conflict (user_id) do update set data = excluded.data
     returning updated_at`,
    [owner, JSON.stringify(data)],
  );
const row = (user) =>
  one("select data, updated_at from public.training_log where user_id = $1", [
    user,
  ]);
const OLD_TAB = /Version du site trop ancienne : recharge la page/;
const refused = async (user, data) => {
  const before = await row(user);
  await assert.rejects(push(user, data), (error) => {
    assert.match(error.message, OLD_TAB);
    assert.equal(error.code, "P0001");
    return true;
  });
  // Rien n'a changé, pas même la date de modification.
  assert.deepEqual(await row(user), before);
};

const session = (day, extra = {}) => ({
  id: `sbd|p|0|${day}`,
  program: "sbd",
  plan: "p",
  week: 0,
  day,
  title: `Séance ${day}`,
  date: "2026-12-14T10:00:00.000Z",
  items: [
    {
      key: "squat",
      label: "Squat",
      kind: "strength",
      done: true,
      target: {},
      actual: {},
    },
  ],
  ...extra,
});
// Journal du site à jour (lot 5) et ce qu'en fait une ancienne version.
const current = {
  format: 2,
  sessions: [session(0, { rpe: 8 }), session(1, { rpe: 6 })],
  starts: {},
  programs: {},
  records: [{ id: "r1", key: "squat", value: 150 }],
};
// Ce que l'ancien code envoie : ni marque, ni records, ni effort.
const asOldTab = (log) => ({
  sessions: log.sessions.map((entry) => {
    const rest = { ...entry };
    delete rest.rpe;
    return rest;
  }),
  starts: log.starts,
  programs: log.programs,
});

// Messages que l'ancien code (js/account.js du lot 4) traite à part : une table
// absente (il garderait les séances sans prévenir) ou un droit manquant.
const OLD_CODE = readFileSync(join(here, "../../../../js/account.js"), "utf8");
const step = async (name, run) => {
  await run();
  console.log("ok", name);
};

// Données d'avant le déclencheur, de la production : journal non marqué.
const legacy = {
  sessions: [session(0, { feel: "dur", date: "2026-12-11T10:00:00.000Z" })],
  starts: {},
  programs: {},
};
await push(B, legacy);
await db.exec(read("protection-ancien-onglet.sql"));

await step(
  "7. données existantes : un journal non marqué reste modifiable",
  async () => {
    // Par l'ancien site comme par le nouveau : rien ne change avant le lot 5.
    await push(B, { ...legacy, sessions: [...legacy.sessions, session(1)] });
    assert.equal((await row(B)).data.sessions.length, 2);
    // Le premier envoi du lot 5 le marque ; il est protégé ensuite.
    await push(B, { ...(await row(B)).data, format: 2 });
    await refused(B, legacy);
    assert.equal((await row(B)).data.sessions.length, 2);
  },
);

await step(
  "4. nouveau site : premier envoi, puis enregistrements normaux",
  async () => {
    await push(A, current);
    const before = (await row(A)).updated_at;
    await push(A, {
      ...current,
      sessions: [...current.sessions, session(2, { rpe: 7 })],
    });
    const after = await row(A);
    assert.equal(after.data.sessions.length, 3);
    assert.ok(after.updated_at > before, "updated_at avance");
  },
);

const saved = (await row(A)).data;
await step("1. ancien onglet qui modifie une séance : refusé", () =>
  refused(A, {
    ...asOldTab(saved),
    sessions: asOldTab(saved).sessions.map((s, i) =>
      i ? s : { ...s, rev: 1, pain: true },
    ),
  }),
);
await step("2. ancien onglet qui ajoute une séance : refusé", () =>
  refused(A, {
    ...asOldTab(saved),
    sessions: [...asOldTab(saved).sessions, session(5)],
  }),
);
await step("3. ancien onglet qui supprime une séance : refusé", () =>
  refused(A, {
    ...asOldTab(saved),
    sessions: asOldTab(saved).sessions.slice(1),
  }),
);
await step(
  "marque absente, vide, textuelle ou plus basse : refusée",
  async () => {
    for (const format of [null, "2", "", 1, 1.5, 0, -1])
      await refused(A, { ...saved, format });
  },
);

await step("5. deux appareils à jour : leurs envois passent tous", async () => {
  // Le déclencheur ne fusionne pas : chaque appareil envoie le résultat de sa
  // fusion (js/account.js, mergeLog), et la dernière écriture est gardée.
  await push(A, { ...saved, sessions: [...saved.sessions, session(3)] });
  await push(A, {
    ...saved,
    sessions: [...saved.sessions, session(3), session(4)],
  });
  assert.equal((await row(A)).data.sessions.length, 5);
  // Une version future du site reste possible, sans retour en arrière.
  await push(A, { ...(await row(A)).data, format: 3 });
  await refused(A, { ...(await row(A)).data, format: 2 });
});

await step(
  "6. A ne peut ni lire, ni modifier, ni écraser le journal de B",
  async () => {
    const before = await row(B);
    const update = await as(
      A,
      "update public.training_log set data = '{}' where user_id = $1",
      [B],
    );
    assert.equal(update.affectedRows, 0);
    await assert.rejects(push(A, current, B), /row-level security/);
    await assert.rejects(push(A, asOldTab(current), B), /row-level security/);
    assert.equal(
      (await as(A, "select 1 from public.training_log where user_id = $1", [B]))
        .rows.length,
      0,
    );
    await assert.rejects(
      as(A, "update public.training_log set user_id = $1 where user_id = $2", [
        B,
        A,
      ]),
      /row-level security|P0001/,
    );
    assert.deepEqual(await row(B), before);
    await assert.rejects(
      as(null, "select 1 from public.training_log"),
      /permission denied/,
    );
  },
);

await step(
  "le déclencheur ne contourne pas le RLS et ne peut pas être retiré par un membre",
  async () => {
    const fn = await one(
      "select prosecdef, proconfig, has_function_privilege('authenticated', oid, 'execute') x from pg_proc where proname = 'keep_training_log_format'",
    );
    assert.deepEqual(fn, {
      prosecdef: false,
      proconfig: ['search_path=""'],
      x: false,
    });
    await assert.rejects(
      as(
        A,
        "alter table public.training_log disable trigger training_log_keep_format",
      ),
      /must be owner|permission denied/,
    );
    await assert.rejects(
      as(A, "drop function public.keep_training_log_format() cascade"),
      /must be owner|permission denied/,
    );
    await assert.rejects(
      as(A, "select public.keep_training_log_format()"),
      /permission denied|trigger functions/,
    );
  },
);

await step(
  "transactions et autres déclencheurs : un refus n'écrit rien nulle part",
  async () => {
    // Ordre des déclencheurs (alphabétique) : la protection passe avant updated_at.
    const order = (
      await db.query(
        "select tgname from pg_trigger where tgrelid = 'public.training_log'::regclass and not tgisinternal order by tgname",
      )
    ).rows.map((r) => r.tgname);
    assert.deepEqual(order, [
      "training_log_keep_format",
      "training_log_set_updated_at",
    ]);
    const goals = () =>
      one("select count(*)::int n from public.training_goals");
    const before = [await row(A), await goals()];
    await db.exec("begin");
    await db.query(
      "insert into public.training_goals (user_id, data) values ($1, '{}')",
      [A],
    );
    await assert.rejects(
      db.query("update public.training_log set data = $2 where user_id = $1", [
        A,
        JSON.stringify(legacy),
      ]),
      OLD_TAB,
    );
    await db.exec("rollback");
    assert.deepEqual([await row(A), await goals()], before);
    // Les autres tables ne sont pas concernées.
    await as(
      A,
      "insert into public.training_goals (user_id, data) values ($1, '{}') on conflict (user_id) do update set data = excluded.data",
      [A],
    );
  },
);

await step(
  "« Effacer mes données » : suppression permise, puis nouveau départ",
  async () => {
    await as(A, "delete from public.training_log where user_id = $1", [A]);
    assert.equal(await row(A), undefined);
    // Un journal non marqué peut alors être réécrit, comme avant le lot 5.
    await push(A, legacy);
    await push(A, { ...legacy, sessions: [] });
  },
);

await step(
  "message lisible par l'ancien site, sans fausse alerte",
  async () => {
    const error = await push(B, legacy).catch((caught) => caught);
    const text = `${error.code} ${error.message}`;
    // Recopiés de js/account.js : absente, la table ferait garder les séances en
    // silence ; refusée, le site parlerait d'un fichier SQL à exécuter.
    for (const pattern of [
      /PGRST205|42P01|could not find the table|does not exist/i,
      /permission denied|42501/i,
    ])
      assert.doesNotMatch(text, pattern);
    assert.ok(
      OLD_CODE.includes("could not find the table|does not exist"),
      "motif toujours présent",
    );
  },
);

await step("volume : un journal de 5 000 séances reste rapide", async () => {
  const big = {
    ...current,
    sessions: Array.from({ length: 5000 }, (_, day) =>
      session(day % 15, { plan: `p${day}` }),
    ),
  };
  let start = performance.now();
  await push(B, big);
  const accepted = performance.now() - start;
  start = performance.now();
  await refused(B, asOldTab(big));
  console.log(
    `   ${Math.round(accepted)} ms accepté, ${Math.round(performance.now() - start)} ms refusé (${Math.round(JSON.stringify(big).length / 1024)} Ko)`,
  );
});

await step(
  "8. retour arrière : données intactes, anciennes écritures de nouveau permises",
  async () => {
    const kept = await row(B);
    await db.exec(read("protection-ancien-onglet-retour.sql"));
    assert.deepEqual(await row(B), kept);
    assert.equal(
      await one(
        "select to_regprocedure('public.keep_training_log_format()') f",
      ).then((r) => r.f),
      null,
    );
    await push(B, legacy);
    // Et la protection se réinstalle.
    await db.exec(read("protection-ancien-onglet.sql"));
  },
);

console.log((await one("show server_version")).server_version);
await db.close();
