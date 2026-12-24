// Teste 20261224213000_page_photos.sql et 20261224223000_page_photo_poses.sql sur un PostgreSQL 17 en mémoire (PGlite).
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
const PHOTOS = "20261224213000_page_photos.sql";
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
  if (file < PHOTOS && !SKIPPED.test(file)) await run(file);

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
await run(PHOTOS);
await run("20261224223000_page_photo_poses.sql");

const add = async (user, pose = "face") =>
  (await as(user, "select public.add_page_photo($1) as path", [pose]))[0].path;
const upload = (user, path, size = 1000) =>
  as(
    user,
    "insert into storage.objects (bucket_id, name, metadata) values ('pages', $1, $2)",
    [path, JSON.stringify({ size })],
  );
const send = async (user, pose) => {
  const path = await add(user, pose);
  await upload(user, path);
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
const seen = async (of) => {
  const shown = await page(of);
  return shown ? Object.values(shown.photos) : null;
};
const files = (rows) => rows.map(({ name }) => name).sort();
const FILES = "select name from storage.objects where bucket_id = 'pages'";
const anaPage = await pageOf(ana);
let selfie;

await check("une photo est visible sans compte", async () => {
  assert.deepEqual(await seen(anaPage), []);
  selfie = await send(ana);
  assert.match(selfie, /^[0-9a-f-]{36}\.jpg$/);
  assert.deepEqual(await seen(anaPage), [selfie]);
  assert.deepEqual(files(await visitor(FILES)), [selfie]);
  assert.ok(!JSON.stringify(await page(anaPage)).includes(ana));
});
await check("photos seulement : l'espace n'accepte pas de vidéo", async () => {
  const { rows } = await db.query(
    "select public, allowed_mime_types from storage.buckets where id = 'pages'",
  );
  assert.deepEqual(rows, [
    { public: false, allowed_mime_types: ["image/jpeg"] },
  ]);
});
await check("chacun ne touche qu'à ses photos", async () => {
  await assert.rejects(upload(max, "libre.jpg"), refused("42501"));
  const reserved = await add(ana);
  await assert.rejects(upload(max, reserved), refused("42501"));
  for (const sql of [
    "delete from storage.objects where name = $1 returning name",
    "delete from public.page_photos where path = $1 returning path",
    "select path from public.page_photos where path = $1",
  ]) {
    // Une photo montrée se lit, mais ne s'efface pas.
    assert.deepEqual(await as(max, sql, [selfie]), []);
  }
  for (const sql of [
    "select * from public.page_photos",
    "select public.add_page_photo('face')",
  ])
    await assert.rejects(visitor(sql), refused("42501"));
  await assert.rejects(
    as(
      ana,
      `insert into public.page_photos (path, user_id, pose) values ('x.jpg', '${ana}', 'dos')`,
    ),
    refused("42501"),
  );
  // Une place réservée sans fichier n'apparaît pas.
  assert.deepEqual(await seen(anaPage), [selfie]);
  await as(ana, "delete from public.page_photos where path = $1", [reserved]);
});
await check("hors du classement, rien ne s'ajoute", () =>
  assert.rejects(add(tom), refused("P0001", /luxa-photo-member/)),
);
await check("limites : une photo par pose, puis la place commune", async () => {
  await assert.rejects(add(ana, "assis"), refused("23514"));
  const back = await send(ana, "dos");
  const side = await send(ana, "cote");
  assert.deepEqual((await page(anaPage)).photos, {
    face: selfie,
    dos: back,
    cote: side,
  });
  // Un remplacement : l'ancienne reste montrée jusqu'à l'arrivée de la nouvelle.
  const next = await add(ana, "dos");
  assert.equal((await page(anaPage)).photos.dos, back);
  await assert.rejects(add(ana, "dos"), refused("P0001", /luxa-photo-count/));
  await upload(ana, next);
  assert.equal((await page(anaPage)).photos.dos, next);
  await as(ana, "delete from storage.objects where name = $1", [back]);
  await as(ana, "delete from public.page_photos where path = $1", [back]);
  // Un envoi qui n'a pas abouti libère sa place après une heure.
  await add(ana, "dos");
  await db.exec(
    "update public.page_photos set added_at = now() - interval '2 hours'",
  );
  await add(ana, "dos");
  await upload(max, await add(max), 300000000);
  await assert.rejects(add(max), refused("P0001", /luxa-photo-full/));
  const canSend = async () =>
    (await as(max, "select public.can_send_proof() as ok"))[0].ok;
  assert.equal(await canSend(), true);
  await db.exec(
    `insert into storage.objects (bucket_id, name, metadata) values ('preuves', 'x', '{"size": 600000000}')`,
  );
  assert.equal(await canSend(), false);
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
  assert.deepEqual(await as(ana, "select * from public.page_photos"), []);
});
await check("retour en arrière", async () => {
  await db.exec("delete from storage.objects where bucket_id = 'pages'");
  await db.exec(
    readFileSync(join(import.meta.dirname, "retour-arriere.sql"), "utf8"),
  );
  assert.equal((await page(await pageOf(max))).photos, undefined);
});
