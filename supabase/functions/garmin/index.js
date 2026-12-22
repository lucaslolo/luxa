// Fonction Supabase « garmin » : va chercher les courses du propriétaire du site
// chez Garmin (API personnelle, lecture seule) et les rend à son navigateur.
//
// La clé Garmin ne quitte jamais ce serveur. Elle ne vaut que pour un compte
// Garmin : seul le membre GARMIN_OWNER_ID obtient une réponse, tout autre reçoit
// un refus. Rien n'est enregistré ni écrit dans les journaux.
//
// Secrets à créer par le propriétaire (Edge Functions > Secrets) :
//   GARMIN_PERSONAL_API_KEY : clé créée dans Garmin Connect
//   GARMIN_OWNER_ID         : identifiant de son compte LUXA FIT (Authentication > Users)
// « Verify JWT » doit rester activé. Procédure complète :
// docs/superpowers/specs/2026-12-22-garmin-automatique/README.md
//
// Adresses et en-têtes : client officiel de Garmin,
// https://github.com/garmin/connect-personal-api-python
const SITE = "https://luxa.lucaslolo1312.workers.dev";
const GARMIN = "https://personal.connectapi.garmin.com";
const TOKEN_PATH = "/personalapitoken-service/personal-api/personal-api-key/token";
const LIST_PATH = "/activitylist-service/activities/search/activities?start=0&limit=20&activityType=running";

// Jeton d'accès (24 heures au plus), gardé en mémoire seulement.
let token = null;

const failure = (code, status) => Object.assign(new Error(code), { code, status });

function publishableKey(env) {
  const keys = env("SUPABASE_PUBLISHABLE_KEYS");
  return (keys && JSON.parse(keys).default) || env("SUPABASE_ANON_KEY");
}

// Membre connecté, vérifié par Supabase Auth.
async function memberId(request, { env, fetch }) {
  const authorization = request.headers.get("authorization");
  if (!authorization) return null;
  const response = await fetch(`${env("SUPABASE_URL")}/auth/v1/user`, { headers: { authorization, apikey: publishableKey(env) } });
  return response.ok ? ((await response.json()).id ?? null) : null;
}

async function accessToken({ env, fetch }) {
  const response = await fetch(GARMIN + TOKEN_PATH, { method: "POST", headers: { Accept: "*/*", Authorization: `ApiKey ${env("GARMIN_PERSONAL_API_KEY").trim()}` } });
  if ([400, 401, 403].includes(response.status)) throw failure("key-refused", 502);
  if (!response.ok) throw failure(response.status === 429 ? "busy" : "garmin-down", 502);
  return (await response.text()).trim();
}

async function garmin(path, accept, tools) {
  const ask = async () => {
    token ??= await accessToken(tools);
    return tools.fetch(GARMIN + path, { headers: { Accept: accept, Authorization: `Bearer ${token}` } });
  };
  let response = await ask();
  // Jeton expiré ou révoqué : un nouveau, une seule fois.
  if (response.status === 401) {
    token = null;
    response = await ask();
  }
  if (response.status === 401) token = null;
  if ([401, 403].includes(response.status)) throw failure("key-refused", 502);
  if (!response.ok) throw failure(response.status === 429 ? "busy" : "garmin-down", 502);
  return response;
}

// Seulement ce que le site affiche : ni lieu, ni autre donnée de santé.
function summary(activity) {
  const number = (value) => (Number.isFinite(value) && value > 0 ? value : null);
  const start = String(activity?.startTimeLocal ?? "").replace(" ", "T");
  const id = String(activity?.activityId ?? "");
  if (!/^\d{1,20}$/.test(id) || !/^\d{4}-\d\d-\d\dT\d\d:\d\d/.test(start) || !number(activity.distance)) return null;
  return { id, start: start.slice(0, 19), meters: number(activity.distance), seconds: number(activity.duration), hr: number(activity.averageHR) };
}

async function answer(request, tools) {
  if (request.method !== "POST") throw failure("method", 405);
  const owner = tools.env("GARMIN_OWNER_ID")?.trim();
  if (!owner || (await memberId(request, tools)) !== owner) throw failure("not-owner", 403);
  if (!tools.env("GARMIN_PERSONAL_API_KEY")?.trim()) throw failure("no-key", 503);
  const body = await request.json().catch(() => null);
  if (body?.action === "list") {
    const list = await (await garmin(LIST_PATH, "application/json", tools)).json();
    if (!Array.isArray(list)) throw failure("format", 502);
    const runs = list.map(summary).filter(Boolean);
    if (list.length && !runs.length) throw failure("format", 502);
    return Response.json({ runs });
  }
  if (body?.action === "file" && /^\d{1,20}$/.test(body.id)) {
    const file = await garmin(`/download-service/files/activity/${body.id}`, "application/zip, application/x-zip-compressed, application/octet-stream", tools);
    return new Response(await file.arrayBuffer(), { headers: { "Content-Type": "application/octet-stream" } });
  }
  throw failure("request", 400);
}

export async function handle(request, tools) {
  let response;
  if (request.method === "OPTIONS") response = new Response(null, { status: 204 });
  else {
    try {
      response = await answer(request, tools);
    } catch (error) {
      response = Response.json({ code: error.code ?? "garmin-down" }, { status: error.status ?? 502 });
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
if (globalThis.Deno) globalThis.Deno.serve((request) => handle(request, { env: (name) => globalThis.Deno.env.get(name), fetch }));
