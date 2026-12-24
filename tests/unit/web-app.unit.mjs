// Installation sur l'écran d'accueil : Chrome (Android) exige une icône de 192
// et une de 512 pixels, et chaque icône doit avoir la taille annoncée.
// Une icône redessinée doit changer d'adresse (« ?v= », aussi dans les pages) :
// sinon Chrome ne la remplace pas dans l'application déjà installée.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const file = (path) => new URL(`../../${path}`, import.meta.url);
const manifest = JSON.parse(readFileSync(file("site.webmanifest"), "utf8"));

test("le site s'ouvre en plein écran, sur l'accueil", () => {
  assert.equal(manifest.display, "standalone");
  assert.equal(manifest.start_url, "/");
});

test("les icônes demandées sont là, à la taille annoncée", () => {
  for (const { src, sizes } of manifest.icons) {
    const png = readFileSync(file(src.slice(1).split("?")[0]));
    assert.equal(`${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`, sizes, src);
  }
  const usual = manifest.icons.filter((icon) => !icon.purpose);
  assert.ok(usual.some((icon) => icon.sizes === "192x192"));
  assert.ok(usual.some((icon) => icon.sizes === "512x512"));
  assert.ok(manifest.icons.some((icon) => icon.purpose === "maskable"));
});
