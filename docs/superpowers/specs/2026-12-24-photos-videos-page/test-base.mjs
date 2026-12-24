// Teste 20261224213000_page_media.sql sur un PostgreSQL 17 en mémoire (PGlite).
// Jamais de réseau, jamais la base réelle. Même usage que
// ../2026-12-23-preuves-classement/test-base.mjs.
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
const MEDIA = "20261224213000_page_media.sql";
const SKIPPED = /invitation_code|member_backups|daily_backup_schedule/;
const check = async (name, fn) => {
  await fn();
  console.log(`ok - ${name}`);
};
const db = new PGlite();
const base = readFileSync(
  join(import.meta.dirname, "../2026-12-23-preuves-classement/test-base.mjs"),
  "utf8",
);
await db.exec(base.split("await db.exec(`")[1].split("`);")[0]);
const run = (file) => db.exec(readFileSync(join(migrations, file), "utf8"));
for (const file of readdirSync(migrations).sort())
  if (file < MEDIA && !SKIPPED.test(file)) await run(file);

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

const id = (n) => `00000000-0000-4000-9000-00000000000${n}`;
const [ana, max, tom] = [1, 2, 3].map(id);
for (const [user, name] of [
  [ana, "Ana"],
  [max, "Max"],
  [tom, "Tom"],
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
     values ($1, 150, 100, 200, 1200, 4500)`,
    [user],
  );
  await db.query("insert into public.hyrox_race_data values ($1, $2)", [
    user,
    JSON.stringify({
      profile: { format: "solo", division: "open" },
      segments: [],
    }),
  ]);
  if (user !== tom)
    await db.query("insert into public.podium_members (user_id) values ($1)", [
      user,
    ]);
}
await run(MEDIA);

const add = async (user, extension, skill = null) =>
  (
    await as(user, "select public.add_page_media($1, $2) as path", [
      extension,
      skill,
    ])
  )[0].path;
const upload = (user, path, size = 1000) =>
  as(
    user,
    "insert into storage.objects (bucket_id, name, metadata) values ('pages', $1, $2)",
    [path, JSON.stringify({ size })],
  );
const send = async (...args) => {
  const path = await add(...args);
  await upload(args[0], path);
  return path;
};
const pageOf = async (user) =>
  (
    await db.query(
      "select page_id from public.podium_members where user_id = $1",
      [user],
    )
  ).rows[0].page_id;
const page = async (of) =>
  (await visitor("select public.member_page($1) as page", [of]))[0]?.page;
const seen = async (of) =>
  (await page(of))?.media.map(({ path }) => path) ?? null;
const files = (rows) => rows.map(({ name }) => name).sort();
const FILES = "select name from storage.objects where bucket_id = 'pages'";
const approve = (user, skill, amount, division = null) =>
  db.query(
    `insert into public.ranking_proofs (user_id, skill, status, amount, division, path)
     values ($1, $2, 'approved', $3, $4, gen_random_uuid()::text)`,
    [user, skill, amount, division],
  );
const anaPage = await pageOf(ana);
let selfie;
let lift;

await check("une photo de soi est visible sans compte", async () => {
  assert.deepEqual(await seen(anaPage), []);
  selfie = await send(ana, "jpg");
  assert.match(selfie, /^[0-9a-f-]{36}\.jpg$/);
  assert.deepEqual(await seen(anaPage), [selfie]);
  assert.deepEqual(files(await visitor(FILES)), [selfie]);
  assert.ok(!JSON.stringify(await page(anaPage)).includes(ana));
});
await check("une performance attend sa validation", async () => {
  lift = await send(ana, "mp4", "squat");
  assert.deepEqual(await seen(anaPage), [selfie]);
  assert.deepEqual(files(await visitor(FILES)), [selfie]);
  assert.deepEqual(files(await as(max, FILES)), [selfie]);
  assert.deepEqual(files(await as(ana, FILES)), [lift, selfie].sort());
  // Une charge plus légère, validée, ne vaut pas pour cette vidéo.
  await approve(ana, "squat", 140);
  assert.deepEqual(await seen(anaPage), [selfie]);
  await db.exec("delete from public.ranking_proofs");
  await approve(ana, "squat", 150);
  const { media } = await page(anaPage);
  assert.deepEqual(media[0], {
    path: lift,
    kind: "video",
    skill: "squat",
    amount: 150,
    size: 1000,
  });
  assert.equal(media.length, 2);
  const mine = (await as(ana, "select public.my_page_media() as mine"))[0].mine;
  assert.ok(mine.media.every(({ is_shown }) => is_shown));
  assert.equal(mine.marks.squat, 150);
});
await check("un temps validé en Open ne vaut pas en Pro", async () => {
  const race = await send(max, "jpg", "hyrox");
  const maxPage = await pageOf(max);
  await approve(max, "hyrox", 4500, "open");
  assert.deepEqual(await seen(maxPage), [race]);
  await db.query(
    `update public.hyrox_race_data set data = '{"profile":{"format":"solo","division":"pro"},"segments":[]}' where user_id = $1`,
    [max],
  );
  await approve(max, "tenKm", 2700);
  assert.deepEqual(await seen(maxPage), []);
});
await check("chacun ne touche qu'à ses fichiers", async () => {
  await assert.rejects(upload(max, `${ana}.jpg`), refused("42501"));
  const reserved = await add(ana, "jpg");
  await assert.rejects(upload(max, reserved), refused("42501"));
  assert.deepEqual(
    await as(
      max,
      "delete from storage.objects where name = $1 returning name",
      [selfie],
    ),
    [],
  );
  assert.deepEqual(
    await as(
      max,
      "delete from public.page_media where path = $1 returning path",
      [selfie],
    ),
    [],
  );
  for (const sql of [
    "select * from public.page_media",
    "select public.add_page_media('jpg')",
    "select public.my_page_media()",
    "select * from public.shown_page_media()",
  ])
    await assert.rejects(visitor(sql), refused("42501"));
  await assert.rejects(
    as(ana, "select * from public.shown_page_media()"),
    refused("42501"),
  );
  await assert.rejects(
    as(
      ana,
      `insert into public.page_media (path, user_id, kind) values ('x.jpg', '${ana}', 'photo')`,
    ),
    refused("42501"),
  );
  // Une place réservée sans fichier n'apparaît pas.
  assert.equal((await seen(anaPage)).length, 2);
  await as(ana, "delete from public.page_media where path = $1", [reserved]);
});
await check("hors du classement, rien ne s'ajoute", async () => {
  await assert.rejects(add(tom, "jpg"), refused("P0001", /luxa-media-record/));
  await assert.rejects(add(ana, "webm"), refused("P0001", /luxa-media-record/));
  await assert.rejects(
    add(ana, "jpg", "marathon"),
    refused("P0001", /luxa-media-record/),
  );
});
await check("limites : 3 vidéos, 12 photos, 600 Mo", async () => {
  await send(ana, "mov");
  await send(ana, "mp4");
  await assert.rejects(add(ana, "mp4"), refused("P0001", /luxa-media-count/));
  for (let n = 1; n < 12; n += 1) await add(ana, "jpg");
  await assert.rejects(add(ana, "jpg"), refused("P0001", /luxa-media-count/));
  // Les envois qui n'ont pas abouti libèrent leur place après une heure.
  await db.exec(
    "update public.page_media set added_at = now() - interval '2 hours'",
  );
  await send(ana, "jpg");
  await upload(max, await add(max, "mp4"), 600000000);
  await assert.rejects(add(max, "jpg"), refused("P0001", /luxa-media-full/));
  assert.equal(
    (await as(max, "select public.can_send_proof() as ok"))[0].ok,
    true,
  );
  await db.exec(
    `insert into storage.objects (bucket_id, name, metadata) values ('preuves', 'x', '{"size": 300000000}')`,
  );
  assert.equal(
    (await as(max, "select public.can_send_proof() as ok"))[0].ok,
    false,
  );
});
await check(
  "moins de 18 ans ou hors du classement : plus rien n'est lisible",
  async () => {
    await db.query(
      "update public.profiles set birth_date = current_date - interval '17 years', age = 17 where id = $1",
      [ana],
    );
    assert.equal(await seen(anaPage), null);
    assert.ok(!files(await visitor(FILES)).includes(selfie));
    await db.query(
      "update public.profiles set birth_date = '1990-05-02', age = 36 where id = $1",
      [ana],
    );
    assert.ok(files(await visitor(FILES)).includes(selfie));
    await as(ana, "delete from public.podium_members where user_id = $1", [
      ana,
    ]);
    assert.ok(!files(await visitor(FILES)).includes(selfie));
  },
);
await check("effacement : les fichiers, puis les lignes", async () => {
  await as(ana, "delete from storage.objects where name = $1", [selfie]);
  assert.ok(!files(await as(ana, FILES)).includes(selfie));
  await as(ana, "select public.erase_my_rankings()");
  assert.deepEqual(await as(ana, "select * from public.page_media"), []);
});
await check("retour en arrière", async () => {
  await db.exec("delete from storage.objects where bucket_id = 'pages'");
  await db.exec(
    readFileSync(join(import.meta.dirname, "retour-arriere.sql"), "utf8"),
  );
  assert.equal((await page(await pageOf(max))).media, undefined);
});
