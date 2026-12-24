// En-têtes de sécurité (_headers) : la Content-Security-Policy doit autoriser
// exactement ce que le site utilise. Un script de page modifié, une nouvelle
// version du SDK ou une autre adresse Supabase sans mise à jour de `_headers`
// serait bloqué en production : ces tests échouent avant, avec la valeur
// attendue.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { siteHeaders } from "../../scripts/site-headers.mjs";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const read = (name) => readFileSync(ROOT + name, "utf8");
const PAGES = readdirSync(ROOT).filter((name) => name.endsWith(".html"));

const headers = siteHeaders();
const policy = Object.fromEntries(
  headers["Content-Security-Policy"].split(";").map((directive) => {
    const [name, ...sources] = directive.trim().split(/\s+/);
    return [name, sources];
  }),
);

// Scripts exécutables écrits dans la page (ni fichier, ni données JSON-LD).
function inlineScripts(html) {
  return [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)]
    .filter(
      ([, attributes]) => !/\bsrc=|application\/ld\+json/.test(attributes),
    )
    .map(([, , code]) => code);
}

test("les en-têtes de sécurité existants sont conservés", () => {
  assert.equal(headers["X-Content-Type-Options"], "nosniff");
  assert.equal(headers["X-Frame-Options"], "SAMEORIGIN");
  assert.equal(headers["Referrer-Policy"], "strict-origin-when-cross-origin");
  assert.match(headers["Strict-Transport-Security"], /max-age=\d{8}/);
  assert.ok(headers["Permissions-Policy"]);
});

test("chaque script écrit dans une page a son empreinte, et aucune n'est en trop", () => {
  const used = new Map();
  for (const page of PAGES) {
    for (const code of inlineScripts(read(page))) {
      const hash = createHash("sha256").update(code).digest("base64");
      const source = `'sha256-${hash}'`;
      used.set(source, [...(used.get(source) || []), page]);
    }
  }
  const allowed = policy["script-src"].filter((s) => s.startsWith("'sha256-"));
  for (const [source, pages] of used)
    assert.ok(
      allowed.includes(source),
      `ajouter ${source} à script-src dans _headers (${pages.join(", ")})`,
    );
  for (const source of allowed)
    assert.ok(used.has(source), `retirer ${source} de _headers : inutilisée`);
});

test("les scripts restent limités au site et à la version exacte du SDK", () => {
  const [, sdk] = read("js/account.js").match(/SDK_URL = "([^"]+)"/);
  const sources = policy["script-src"].filter(
    (source) => !source.startsWith("'sha256-"),
  );
  assert.deepEqual(sources, ["'self'", sdk]);
});

test("seul le projet Supabase configuré peut être contacté", () => {
  const [, url] = read("js/supabase-config.js").match(/^\s*url: "([^"]+)"/m);
  assert.deepEqual(policy["connect-src"], ["'self'", url]);
});

test("aucun gestionnaire d'événement dans le HTML : la politique le bloquerait", () => {
  for (const page of PAGES)
    assert.doesNotMatch(read(page), /<[^>]+\son[a-z]+\s*=\s*["']/i, page);
});

test("les replis sont fermés : cadres, base, formulaires et objets", () => {
  assert.deepEqual(policy["default-src"], ["'self'"]);
  // Vidéos du site, lues depuis la mémoire (js/exercise-demos.js).
  assert.deepEqual(policy["media-src"], ["'self'", "blob:"]);
  assert.deepEqual(policy["object-src"], ["'none'"]);
  assert.deepEqual(policy["base-uri"], ["'none'"]);
  assert.deepEqual(policy["form-action"], ["'self'"]);
  assert.deepEqual(policy["frame-ancestors"], ["'self'"]);
});
