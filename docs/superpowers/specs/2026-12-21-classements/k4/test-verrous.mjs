// Teste les accès simultanés de classements.sql avec plusieurs connexions, ce que
// PGlite ne permet pas. Crée une base PostgreSQL jetable dans un dossier
// temporaire, sans port réseau, puis la supprime. Jamais la base réelle.
//   node test-verrous.mjs <dossier bin de PostgreSQL, par exemple /usr/lib/postgresql/16/bin>
// PostgreSQL refuse de démarrer en root : utiliser un compte ordinaire.
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as wait } from "node:timers/promises";

const bin = process.argv[2];
const here = import.meta.dirname;
const migrations = join(here, "../../../../../supabase/migrations");
const read = (path) => readFileSync(join(here, path), "utf8");
const folder = mkdtempSync(join(tmpdir(), "luxa-verrous-"));
const data = join(folder, "data");

let passed = 0;
const check = async (name, fn) => {
  await fn();
  passed += 1;
  console.log(`ok - ${name}`);
};

// Une connexion psql gardée ouverte. run() renvoie les lignes et le code
// d'erreur ; sans await, la requête attend pendant qu'une autre avance.
class Session {
  constructor() {
    this.process = spawn(
      join(bin, "psql"),
      ["-X", "-q", "-A", "-t", "-h", folder, "-U", "postgres", "postgres"],
      { stdio: ["pipe", "pipe", "ignore"] },
    );
    this.output = "";
    this.count = 0;
    this.process.stdout.setEncoding("utf8");
    this.process.stdout.on("data", (text) => {
      this.output += text;
      this.onOutput?.();
    });
  }
  run(sql) {
    const mark = `fin-${++this.count}`;
    this.output = "";
    this.process.stdin.write(`${sql}\n\\echo ${mark} :SQLSTATE\n`);
    return new Promise((done) => {
      this.onOutput = () => {
        const match = new RegExp(`^${mark} (\\w+)$`, "m").exec(this.output);
        if (!match) return;
        this.onOutput = null;
        done({
          code: match[1],
          rows: this.output.slice(0, match.index).split("\n").filter(Boolean),
        });
      };
    });
  }
  async ok(sql) {
    const { code, rows } = await this.run(sql);
    assert.equal(code, "00000", sql);
    return rows;
  }
}

const A = "00000000-0000-4000-8000-00000000000a";
const B = "00000000-0000-4000-8000-00000000000b";
const FACT = "00000000-0000-4000-9000-000000000001";
const asMember = (user) =>
  `reset role; select set_config('request.jwt.claims', '{"sub":"${user}"}', false) \\g /dev/null
   set role authenticated;`;
const addFact = (user, id = FACT) =>
  `insert into public.ranking_performances (user_id, id, discipline, event, category, performed_on, age, seconds, conditions, noted_at)
   values ('${user}', '${id}', 'running', 'tenKm', 'homme', '2026-12-01', 28, 2700, '{}', now());`;
const step = (changes) => ({
  discipline: "running",
  position: 1,
  cause: "performance",
  covers: [FACT],
  reference_version: "running-1",
  reference_state: "candidate",
  engine_version: 1,
  assessments: [{ performance_id: FACT }],
  standing: {},
  ...changes,
});
const save = (user, one) =>
  `select public.save_ranking_results('${user}', '${JSON.stringify([one])}') \\g /dev/null`;
const ERASE = "select public.erase_my_rankings() \\g /dev/null";

try {
  execFileSync(
    join(bin, "initdb"),
    ["-D", data, "-U", "postgres", "-A", "trust", "-E", "UTF8", "--locale=C"],
    { stdio: "ignore" },
  );
  execFileSync(
    join(bin, "pg_ctl"),
    [
      "-D",
      data,
      "-w",
      "-l",
      join(folder, "journal"),
      "-o",
      `-k ${folder} -c listen_addresses=''`,
      "start",
    ],
    { stdio: "ignore" },
  );
  const sessions = [];
  const open = () => {
    sessions.push(new Session());
    return sessions.at(-1);
  };
  const admin = open();
  const [version] = await admin.ok("show server_version;");
  console.log(`PostgreSQL ${version}`);
  await admin.ok(`
    create role anon nologin; create role authenticated nologin;
    create role service_role nologin bypassrls;
    create schema auth; grant usage on schema auth to anon, authenticated, service_role;
    create table auth.users (id uuid primary key, raw_user_meta_data jsonb default '{}');
    create function auth.uid() returns uuid language sql stable as
      $$ select (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')::uuid $$;
    alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
    alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
    grant usage on schema public to anon, authenticated, service_role;`);
  for (const file of readdirSync(migrations).sort())
    await admin.ok(readFileSync(join(migrations, file), "utf8"));
  await admin.ok(read("classements.sql"));
  await admin.ok(`insert into auth.users (id) values ('${A}'), ('${B}');`);

  const server = open();
  const other = open();
  const member = open();
  await server.ok("set role service_role;");
  await other.ok("set role service_role;");
  await member.ok(asMember(A));
  const reset = async () => {
    await admin.ok(
      "delete from public.ranking_results; delete from public.ranking_choices; delete from public.ranking_performances;",
    );
    await member.ok(addFact(A));
  };
  const total = async () =>
    (await admin.ok("select count(*) from public.ranking_results;"))[0];
  // Attend que « count » connexions soient bloquées par le verrou du membre.
  const waiting = async (count) => {
    for (let i = 0; i < 100; i++) {
      const [found] = await admin.ok(
        "select count(*) from pg_locks where locktype = 'advisory' and not granted;",
      );
      if (Number(found) === count) return;
      await wait(20);
    }
    assert.fail(`${count} connexion(s) en attente du verrou`);
  };

  await check(
    `vérification : 8 contrôles ok sur PostgreSQL ${version}`,
    async () => {
      const rows = await admin.ok(read("verification.sql"));
      assert.deepEqual(
        rows.map((row) => row.split("|")[2]),
        Array(8).fill("ok"),
      );
    },
  );

  await check(
    "effacement demandé pendant un enregistrement : tout est effacé",
    async () => {
      await reset();
      await server.ok("begin;");
      await server.ok(save(A, step()));
      const erase = member.run(ERASE);
      await waiting(1);
      await server.ok("commit;");
      assert.equal((await erase).code, "00000");
      assert.equal(await total(), "0");
    },
  );

  for (const [name, late] of [
    ["une performance", step()],
    ["un recalcul", step({ position: 2, cause: "recalculation", covers: [] })],
  ])
    await check(
      `enregistrer ${name} pendant un effacement : refusé`,
      async () => {
        await reset();
        await server.ok(save(A, step()));
        await member.ok("begin;");
        await member.ok(ERASE);
        const saved = server.run(save(A, late));
        await waiting(1);
        await member.ok("commit;");
        assert.equal((await saved).code, "P0001");
        assert.equal(await total(), "0");
      },
    );

  await check(
    "effacement annulé : l'enregistrement en attente aboutit",
    async () => {
      await reset();
      await member.ok("begin;");
      await member.ok(ERASE);
      const saved = server.run(save(A, step()));
      await waiting(1);
      await member.ok("rollback;");
      assert.equal((await saved).code, "00000");
      assert.equal(await total(), "1");
    },
  );

  await check(
    "deux calculs simultanés : une seule suite d'étapes",
    async () => {
      await reset();
      await server.ok("begin;");
      await server.ok(save(A, step()));
      const second = other.run(save(A, step()));
      await waiting(1);
      await server.ok("commit;");
      assert.equal((await second).code, "23505");
      assert.equal(await total(), "1");
    },
  );

  await check(
    "un membre n'attend ni les autres membres, ni ses propres ajouts",
    async () => {
      await reset();
      await admin.ok(addFact(B));
      await server.ok("begin;");
      await server.ok(save(A, step()));
      await other.ok(save(B, step()));
      await member.ok(addFact(A, "00000000-0000-4000-9000-000000000002"));
      await server.ok("commit;");
      assert.equal(await total(), "2");
    },
  );

  await check(
    "limite de lignes : dépassée par des envois simultanés, puis fermée",
    async () => {
      await reset();
      const second = open();
      await second.ok(asMember(A));
      const addMany = (count) =>
        `insert into public.ranking_choices (user_id, id, kind, value, noted_at)
         select '${A}', gen_random_uuid(), 'category', '{"category":"homme"}', now()
         from generate_series(1, ${count});`;
      const facts = async () =>
        (await admin.ok("select count(*) from public.ranking_choices;"))[0];
      // Chaque requête ne voit pas l'autre : aucune attente ni blocage mutuel.
      await member.ok("begin;");
      await member.ok(addMany(1500));
      await second.ok(addMany(1500));
      await member.ok("commit;");
      assert.equal(await facts(), "3000");
      for (const session of [member, second])
        assert.equal((await session.run(addMany(1))).code, "PT413");
      assert.equal(await facts(), "3000");
      await member.ok(ERASE);
      await second.ok(addMany(1));
      assert.equal(await facts(), "1");
    },
  );

  for (const session of sessions) session.process.stdin.end();
} finally {
  try {
    execFileSync(join(bin, "pg_ctl"), ["-D", data, "-m", "immediate", "stop"], {
      stdio: "ignore",
    });
  } catch {
    // Le serveur n'a pas démarré : rien à arrêter.
  }
  rmSync(folder, { recursive: true, force: true });
}

console.log(`\n${passed} vérifications réussies.`);
