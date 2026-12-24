// Fonction Supabase « proof-alert » : prévient l'administrateur par e-mail qu'une
// preuve attend sa décision. Appelée par le site après un envoi (js/ranking-proofs.js).
//
// L'e-mail ne dit rien du membre : ni nom, ni performance, ni fichier, seulement
// d'ouvrir la page Classements. Le service d'envoi (Resend) ne reçoit donc aucune
// donnée personnelle d'un membre. Au plus un e-mail par membre et par heure.
//
// Secrets à créer par le propriétaire (Edge Functions > Secrets) :
//   RESEND_API_KEY : clé créée dans Resend, limitée à l'envoi
//   ALERT_EMAIL    : adresse de son compte Resend, la seule que Resend accepte
//                    sans nom de domaine
// « Verify JWT » doit rester activé. Procédure et limites :
// docs/superpowers/specs/2026-12-23-preuves-classement/README.md
const SITE = "https://luxa.lucaslolo1312.workers.dev";
const HOUR = 3600000;

const failure = (code, status) => Object.assign(new Error(code), { code, status });

function publishableKey(env) {
  const keys = env("SUPABASE_PUBLISHABLE_KEYS");
  return (keys && JSON.parse(keys).default) || env("SUPABASE_ANON_KEY");
}

async function digest(text) {
  const bytes = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)));
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function answer(request, { env, fetch, now }) {
  if (request.method !== "POST") throw failure("method", 405);
  const authorization = request.headers.get("authorization");
  if (!authorization) throw failure("not-member", 401);
  const key = env("RESEND_API_KEY")?.trim();
  const to = env("ALERT_EMAIL")?.trim();
  if (!key || !to) throw failure("no-key", 503);

  // Tout est lu avec les droits du membre : il ne voit que ses propres lignes.
  const read = (path) => fetch(env("SUPABASE_URL") + path, { headers: { authorization, apikey: publishableKey(env) } });
  const user = await read("/auth/v1/user");
  const id = user.ok ? (await user.json()).id : null;
  if (!id) throw failure("not-member", 401);
  const pending = await read("/rest/v1/ranking_proofs?select=skill&status=eq.pending&limit=1");
  if (!pending.ok) throw failure("database", 502);
  if (!(await pending.json()).length) throw failure("nothing-pending", 409);

  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/json",
      // Resend n'envoie qu'une fois pour une même clé. Mélangée à la clé secrète,
      // elle ne permet pas de retrouver le membre.
      "Idempotency-Key": `proof-${await digest(`${key}:${id}:${Math.floor(now() / HOUR)}`)}`,
    },
    body: JSON.stringify({
      from: "LUXA FIT <onboarding@resend.dev>",
      to: [to],
      subject: "LUXA FIT : une performance à valider",
      text: `Un membre vient d'envoyer une preuve pour le classement.\n\nConnecte-toi, puis ouvre « Performances à valider » : ${SITE}/classements\n`,
    }),
  });
  if (!response.ok) throw failure([401, 403].includes(response.status) ? "key-refused" : "mail-down", 502);
  return Response.json({ sent: true });
}

export async function handle(request, tools) {
  let response;
  if (request.method === "OPTIONS") response = new Response(null, { status: 204 });
  else {
    try {
      response = await answer(request, tools);
    } catch (error) {
      response = Response.json({ code: error.code ?? "mail-down" }, { status: error.status ?? 502 });
    }
  }
  response.headers.set("Access-Control-Allow-Origin", SITE);
  response.headers.set("Access-Control-Allow-Methods", "POST");
  response.headers.set("Access-Control-Allow-Headers", request.headers.get("access-control-request-headers") ?? "authorization, apikey, content-type, x-client-info, x-luxa-client");
  response.headers.set("Vary", "Origin, Access-Control-Request-Headers");
  response.headers.set("Cache-Control", "no-store");
  return response;
}

// Sous Node (tests unitaires), seule « handle » sert.
if (globalThis.Deno) globalThis.Deno.serve((request) => handle(request, { env: (name) => globalThis.Deno.env.get(name), fetch, now: Date.now }));
