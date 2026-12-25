// Teste 20261225000000_sex_lock.sql sur un PostgreSQL 17 en mémoire (PGlite).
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
const LOCK = "20261225000000_sex_lock.sql";
const SKIPPED = /invitation_code|member_backups|daily_backup_schedule/;
const db = new PGlite();
const base = readFileSync(
  join(import.meta.dirname, "../2026-12-23-preuves-classement/test-base.mjs"),
  "utf8",
);
await db.exec(base.split("await db.exec(`")[1].split("`);")[0]);
for (const file of readdirSync(migrations).sort())
  if (file <= LOCK && !SKIPPED.test(file))
    await db.exec(readFileSync(join(migrations, file), "utf8"));

const ana = "00000000-0000-4000-9000-000000000001";
await db.query("insert into auth.users (id) values ($1)", [ana]);
// Écriture d'un membre, par l'API.
async function member(sql) {
  await db.query("select set_config('request.jwt.claims', $1, false)", [
    JSON.stringify({ sub: ana }),
  ]);
  await db.exec("set role authenticated");
  try {
    return await db.query(sql);
  } finally {
    await db.exec("reset role");
  }
}
const set = (values) => member(`update public.profiles set ${values}`);
const sex = async () =>
  (await db.query("select sex from public.profiles")).rows[0].sex;
const check = async (name, fn) => {
  await fn();
  console.log(`ok - ${name}`);
};
const locked = (error) => {
  assert.equal(error.code, "P0001");
  assert.match(error.message, /luxa-sex-locked/);
  return true;
};

await check("le premier choix est libre, « autre » compris", async () => {
  await set("sex = 'autre'");
  await set("sex = 'homme', weight_kg = 80");
  assert.equal(await sex(), "homme");
});
await check("ensuite, il ne change plus", async () => {
  await assert.rejects(set("sex = 'femme'"), locked);
  await assert.rejects(set("sex = 'autre'"), locked);
  await set("sex = 'homme', weight_kg = 82");
  assert.equal(await sex(), "homme");
});
await check("un profil vidé garde le choix", async () => {
  await set("sex = null, weight_kg = null, goal = null");
  const { rows } = await db.query("select sex, weight_kg from public.profiles");
  assert.deepEqual(rows, [{ sex: "homme", weight_kg: null }]);
  await assert.rejects(set("sex = 'femme'"), locked);
});
await check(
  "le propriétaire peut corriger, puis c'est verrouillé",
  async () => {
    await db.exec("update public.profiles set sex = 'femme'");
    assert.equal(await sex(), "femme");
    await assert.rejects(set("sex = 'homme'"), locked);
  },
);
await check("la fonction ne s'appelle pas directement", () =>
  assert.rejects(member("select public.keep_sex()"), { code: "42501" }),
);
await check("retour en arrière", async () => {
  await db.exec(
    "drop trigger profiles_keep_sex on public.profiles; drop function public.keep_sex()",
  );
  await set("sex = 'homme'");
  assert.equal(await sex(), "homme");
});
