// Teste 20261224140000_proofs_by_sport.sql sur un PostgreSQL 17 en mémoire (PGlite).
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
const SPORTS = "20261224140000_proofs_by_sport.sql";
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
  if (file < SPORTS && !SKIPPED.test(file))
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
const photo = (user, name) => upload(user, name, "image/jpeg");
const video = (user, name) => upload(user, name, "video/mp4");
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

// Un envoi d'avant la mise à jour, encore en attente.
const old = await video(max, "old.mp4");
await as(max, "select public.submit_proof($1, $2)", [old, ["squat"]]);
const before = await board("squat");
await db.exec(readFileSync(join(migrations, SPORTS), "utf8"));

await check(
  "installation : classement et envois en attente gardés",
  async () => {
    assert.deepEqual(await board("squat"), before);
    const [row] = await queue();
    assert.deepEqual([row.path, row.more, row.details], [old, [], null]);
  },
);
await check(
  "musculation : photos, puis rang classé, sans les notes",
  async () => {
    assert.equal((await own(ana)).marks.musculation, 3);
    const [face, back] = [await photo(ana, "1.jpg"), await photo(ana, "2.jpg")];
    const clip = await video(ana, "1.mp4");
    await assert.rejects(submit(ana, clip, ["musculation"]), FILE);
    await assert.rejects(submit(ana, face, ["musculation"], [clip]), FILE);
    await submit(ana, face, ["musculation"], [back]);
    assert.deepEqual(await board("musculation"), []);
    const row = (await queue()).find(({ skill }) => skill === "musculation");
    assert.deepEqual(
      [row.path, row.more, Number(row.amount)],
      [face, [back], 3],
    );
    // Les deux photos attendent encore ; la vidéo refusée n'a servi à rien.
    const unused = async () =>
      (await as(ana, "select * from public.unused_proofs() as name"))
        .map(({ name }) => name)
        .sort();
    assert.deepEqual(await unused(), [clip]);
    assert.equal(await decide(face, ["musculation"], true), 1);
    assert.deepEqual(
      await board("musculation"),
      [["Ana", "1", 3]].map(([n, , l]) => [n, 1, l]),
    );
    // Une division choisie avant ne vide pas ce classement.
    assert.equal((await board("musculation", "pro")).length, 1);
    assert.deepEqual(await unused(), [clip, face, back].sort());
    await assert.rejects(
      submit(ana, await photo(ana, "3.jpg"), ["musculation"]),
      RECORD,
    );
  },
);
await check(
  "administrateur : rang classé seulement s'il le montre",
  async () => {
    await db.query(
      "insert into public.member_pages (user_id, show_muscle_rank) values ($1, true)",
      [owner],
    );
    assert.deepEqual(await board("musculation"), [
      ["tshoney", 1, 5],
      ["Ana", 2, 3],
    ]);
  },
);
await check("SBD : une vidéo, jamais une photo", async () => {
  const image = await photo(ana, "4.jpg");
  await assert.rejects(submit(ana, image, ["squat"]), FILE);
  const clip = await video(ana, "2.mp4");
  await assert.rejects(submit(ana, clip, ["squat"], [image]), FILE);
  await assert.rejects(submit(ana, clip, ["squat", "fiveKm"]), RECORD);
  await submit(ana, clip, ["squat", "bench"]);
});
await check("course : photos ou lien Strava", async () => {
  await assert.rejects(
    submit(ana, await video(ana, "3.mp4"), ["fiveKm"]),
    FILE,
  );
  for (const link of [
    "https://strava.com.pirate.fr/activities/1",
    "javascript:alert(1)//https://www.strava.com/activities/1",
    "http://www.strava.com/activities/1",
    "https://www.strava.com/activities/1\nx",
    "https://www.strava.com/athletes/1",
    null,
    "",
  ])
    await assert.rejects(
      submit(ana, `${ana}/lien`, ["fiveKm"], [], { link }),
      DETAILS,
      String(link),
    );
  const link = "https://www.strava.com/activities/123456";
  await assert.rejects(
    submit(ana, `${max}/lien`, ["fiveKm"], [], { link }),
    FILE,
  );
  await submit(ana, `${ana}/lien`, ["fiveKm"], [], { link, extra: "x" });
  const row = (await queue()).find(({ skill }) => skill === "fiveKm");
  assert.deepEqual(row.details, { link });
  await submit(ana, await photo(ana, "5.jpg"), ["fiveKm"]);
  assert.equal(
    (await queue()).filter(({ skill }) => skill === "fiveKm").length,
    1,
  );
});
await check(
  "HYROX : de quoi retrouver le temps officiel, puis effacé",
  async () => {
    const path = `${ana}/course`;
    for (const change of [
      { first_name: "" },
      { last_name: null },
      { place: "  " },
      { date: "2026-02-31" },
      { date: "hier" },
      { date: "2099-01-01" },
      { place: "x".repeat(101) },
    ])
      await assert.rejects(
        submit(ana, path, ["hyrox"], [], { ...RACE, ...change }),
        DETAILS,
        JSON.stringify(change),
      );
    await assert.rejects(submit(ana, path, ["hyrox"]), DETAILS);
    await submit(ana, path, ["hyrox", "skiErg"], [], RACE);
    const rows = (await queue()).filter((row) => row.path === path);
    assert.deepEqual(rows[0].details, { ...RACE, first_name: "Ana" });
    assert.deepEqual(
      rows.map((row) => row.division),
      ["open", "open"],
    );
    assert.equal(await decide(path, ["hyrox"], true), 1);
    const names = async () =>
      (
        await db.query(
          "select count(*)::int as n from public.ranking_proofs where path = $1 and details is not null",
          [path],
        )
      ).rows[0].n;
    assert.equal(await names(), 1);
    assert.equal(await decide(path, ["skiErg"], false), 1);
    assert.equal(await names(), 0);
    assert.equal((await board("hyrox", "open")).length, 2);
  },
);
await check("moins de 18 ans : aucun envoi, donc aucune photo", async () => {
  await assert.rejects(photo(young, "1.jpg"), refused("42501"));
  assert.equal((await own(young)).marks, null);
  await assert.rejects(
    submit(young, `${young}/x`, ["hyrox"], [], RACE),
    RECORD,
  );
});
await check(
  "droits : rien de plus pour les membres et les visiteurs",
  async () => {
    for (const sql of [
      `select public.muscle_level('${ana}')`,
      `select * from public.provable_records('${ana}')`,
      "select * from public.podium_records()",
    ])
      await assert.rejects(as(max, sql), refused("42501"));
    for (const sql of [
      "select public.submit_proof('x', '{squat}')",
      "select * from public.proof_queue()",
      "select public.my_proofs()",
    ])
      await assert.rejects(withRole("anon", null, sql), refused("42501"));
    assert.deepEqual(await as(max, "select * from public.proof_queue()"), []);
    assert.deepEqual(
      await as(max, "select 1 from public.ranking_proofs where user_id = $1", [
        ana,
      ]),
      [],
    );
    assert.deepEqual(
      await as(max, "select 1 from storage.objects where name like $1", [
        `${ana}/%`,
      ]),
      [],
    );
  },
);
await check("retour en arrière : les règles d'avant", async () => {
  await db.exec(
    readFileSync(
      join(import.meta.dirname, "retour-preuves-par-sport.sql"),
      "utf8",
    ),
  );
  assert.deepEqual(await board("musculation"), []);
  const image = await photo(max, "z.jpg");
  await as(max, "select public.submit_proof($1, $2)", [image, ["bench"]]);
  assert.equal((await own(max)).marks.musculation, undefined);
  assert.ok((await queue()).length > 0);
});
