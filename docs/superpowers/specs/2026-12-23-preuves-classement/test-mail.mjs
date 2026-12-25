// Teste 20261225010000_proofs_by_mail.sql sur un PostgreSQL 17 en mémoire (PGlite).
// Jamais de réseau, jamais la base réelle. Même usage que test-base.mjs.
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
const MAIL = "20261225010000_proofs_by_mail.sql";
const SKIPPED = /invitation_code|member_backups|daily_backup_schedule/;
const check = async (name, fn) => {
  await fn();
  console.log(`ok - ${name}`);
};
const db = new PGlite();
// Le même Supabase minimal que test-base.mjs.
const base = readFileSync(join(import.meta.dirname, "test-base.mjs"), "utf8");
await db.exec(base.split("await db.exec(`")[1].split("`);")[0]);
for (const file of readdirSync(migrations).sort())
  if (file < MAIL && !SKIPPED.test(file))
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
const refused = (code, message) => (error) => {
  assert.equal(error.code, code, error.message);
  if (message) assert.match(error.message, message);
  return true;
};
const log = (note) =>
  JSON.stringify({
    assessments: [
      {
        id: "a",
        on: "2026-12-01",
        at: "2026-12-01T10:00:00Z",
        muscles: Object.fromEntries(
          ["chest", "back", "shoulders", "quads", "hamstrings", "glutes"].map(
            (muscle) => [muscle, note],
          ),
        ),
      },
    ],
  });
const id = (n) => `00000000-0000-4000-9000-00000000000${n}`;
const [owner, ana, max, young] = [1, 2, 3, 4].map(id);
for (const [user, name, note, birth] of [
  [owner, "tshoney", 8, "1990-05-02"],
  [ana, "Ana", 5, "1990-05-02"],
  [max, "Max", 3, "1990-05-02"],
  [young, "Léo", 5, "2012-05-02"],
]) {
  await db.query(
    "insert into auth.users (id, raw_user_meta_data) values ($1, $2)",
    [user, JSON.stringify({ display_name: name })],
  );
  await db.query(
    "update public.profiles set sex = 'homme', birth_date = $2, age = 20 where id = $1",
    [user, birth],
  );
  await db.query(
    `insert into public.performances (user_id, squat_kg, bench_kg, deadlift_kg, five_km_seconds, hyrox_seconds)
     values ($1, 150, 100, 200, 1200, 4500)`,
    [user],
  );
  await db.query("insert into public.hyrox_race_data values ($1, $2)", [
    user,
    JSON.stringify({
      profile: { format: "solo", division: "open" },
      segments: [{ id: "skiErg", kind: "station", seconds: 240 }],
    }),
  ]);
  await db.query(
    "insert into public.training_log (user_id, data) values ($1, $2)",
    [user, log(note)],
  );
  await db.query("insert into public.podium_members (user_id) values ($1)", [
    user,
  ]);
}
await db.query("insert into public.admins values ($1)", [owner]);
const upload = async (user, name, type) => {
  await as(
    user,
    "insert into storage.objects (bucket_id, name, metadata) values ('preuves', $1, $2)",
    [`${user}/${name}`, JSON.stringify({ size: 1000, mimetype: type })],
  );
  return `${user}/${name}`;
};
const submit = (user, path, skills, more = [], details = null) =>
  as(user, "select public.submit_proof($1, $2, $3, $4)", [
    path,
    skills,
    more,
    details && JSON.stringify(details),
  ]);
const decide = async (path, skills, ok) =>
  (
    await as(owner, "select public.decide_proof($1, $2, $3) as n", [
      path,
      skills,
      ok,
    ])
  )[0].n;
const board = async (skill, division = null) =>
  (
    await withRole(
      "anon",
      null,
      "select * from public.member_board($1, null, $2)",
      [skill, division],
    )
  ).map((row) => [
    row.pseudonym,
    row.place,
    Number(row.level ?? row.load_kg ?? row.seconds),
  ]);
const own = async (user) =>
  (await as(user, "select public.my_proofs() as mine"))[0].mine;
const queue = () => as(owner, "select * from public.proof_queue()");
const FILE = refused("P0001", /luxa-proof-file/);
const DETAILS = refused("P0001", /luxa-proof-details/);
const RECORD = refused("P0001", /luxa-proof-record/);
const RACE = {
  first_name: " Ana ",
  last_name: "Martin",
  place: "Paris",
  date: "2026-10-24",
};

const send = (user, n) => `${user}/abcdef0${n}-0000-4000-8000-000000000000`;
const mail = { mail: true };

const old = await upload(max, "old.mp4", "video/mp4");
await submit(max, old, ["squat"]);
await decide(old, ["squat"], true);
const before = await board("squat");
await db.exec(readFileSync(join(migrations, MAIL), "utf8"));

await check("installation : le classement ne change pas", async () => {
  assert.deepEqual(await board("squat"), before);
});
await check("plus aucun fichier n'entre, même pour un adulte", async () => {
  await assert.rejects(
    () => upload(ana, "a.mp4", "video/mp4"),
    refused("42501", /row-level security/),
  );
});
await check(
  "par e-mail : numéro au membre, décision, puis classé",
  async () => {
    await submit(ana, send(ana, 1), ["squat", "bench"], [], mail);
    await submit(ana, send(ana, 2), ["musculation"], [], mail);
    const { proofs } = await own(ana);
    assert.deepEqual(
      Object.fromEntries(proofs.map((row) => [row.skill, row.reference])),
      { squat: "ABCDEF01", bench: "ABCDEF01", musculation: "ABCDEF02" },
    );
    const rows = (await queue()).filter(({ path }) => path === send(ana, 1));
    assert.deepEqual(
      rows.map(({ details }) => details),
      [mail, mail],
    );
    assert.equal(await decide(send(ana, 1), ["squat"], true), 1);
    assert.ok((await board("squat")).some(([name]) => name === "Ana"));
    const after = (await own(ana)).proofs.find(
      ({ skill }) => skill === "squat",
    );
    assert.deepEqual([after.status, after.reference], ["approved", null]);
  },
);
await check("un autre membre ne voit ni l'envoi ni son numéro", async () => {
  assert.deepEqual(
    (await own(max)).proofs.map(({ skill }) => skill),
    ["squat"],
  );
  assert.deepEqual(await as(max, "select * from public.proof_queue()"), []);
});
await check(
  "Strava et course officielle : inchangés, sans numéro",
  async () => {
    const link = "https://www.strava.com/activities/123456";
    await submit(ana, send(ana, 3), ["fiveKm"], [], { link });
    await submit(ana, send(ana, 4), ["hyrox", "skiErg"], [], RACE);
    const { proofs } = await own(ana);
    assert.ok(
      proofs
        .filter(({ skill }) => ["fiveKm", "hyrox", "skiErg"].includes(skill))
        .every(({ reference }) => reference === null),
    );
    await submit(max, send(max, 3), ["fiveKm"], [], mail);
  },
);
await check(
  "refusés : sans détail, HYROX par e-mail, mauvaise adresse",
  async () => {
    await assert.rejects(() => submit(max, send(max, 5), ["bench"]), DETAILS);
    await assert.rejects(
      () => submit(max, send(max, 5), ["hyrox"], [], mail),
      DETAILS,
    );
    await assert.rejects(
      () => submit(max, send(max, 5), ["bench"], [], { mail: "non" }),
      DETAILS,
    );
    for (const path of [send(ana, 6), `${max}/a.mp4`, send(max, 3), null])
      await assert.rejects(() => submit(max, path, ["bench"], [], mail), FILE);
    await assert.rejects(
      () => submit(max, send(max, 5), ["bench"], [`${max}/b.jpg`], mail),
      FILE,
    );
    await assert.rejects(
      () => submit(max, send(max, 5), ["squat"], [], mail),
      RECORD,
    );
    await assert.rejects(
      () => submit(young, send(young, 1), ["squat"], [], mail),
      RECORD,
    );
  },
);
await check("droits : rien pour un visiteur", async () => {
  await assert.rejects(
    () => withRole("anon", null, "select public.my_proofs()"),
    refused("42501"),
  );
});
await check("retour en arrière : les fichiers reviennent", async () => {
  await db.exec(
    readFileSync(
      join(import.meta.dirname, "retour-preuves-par-mail.sql"),
      "utf8",
    ),
  );
  const path = await upload(max, "b.mp4", "video/mp4");
  await submit(max, path, ["bench"]);
  assert.ok((await queue()).some((row) => row.path === path));
});
