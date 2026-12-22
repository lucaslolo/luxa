// Validation officielle des classements : lit les faits du membre connecté,
// recalcule avec le moteur du site et enregistre les nouvelles étapes.
//
// - Le corps de la requête n'est jamais lu : ni rang, ni identifiant de membre.
// - L'identité vient du jeton, vérifié par Supabase Auth.
// - Les faits sont lus avec les droits du membre (RLS). La clé privilégiée ne
//   sert qu'à save_ranking_results.
// - Les journaux ne contiennent que des codes : ni jeton, ni identifiant, ni
//   âge, poids ou résultat.
//
// N'utilise que Request, Response et fetch : le même fichier tourne dans Deno et
// dans Node (tests/unit/ranking-validate.unit.mjs).

const ATTEMPTS = 3;
const PAGE = 1000; // plafond habituel de l'API Supabase
const TIMEOUT = 10000;

// Le moteur relit tout l'historique à chaque appel. Mesuré : environ 0,3 s de
// calcul à 2 000 lignes et 0,9 s à 4 000, pour 2 s accordées par Supabase. Une
// performance par jour pendant cinq ans reste en dessous.
const MAX_FACTS = 2000;

// Le premier calcul coûte environ (gestes nouveaux × performances) : un import
// de 1 000 performances dépasserait ce même temps. Il est fait en plusieurs
// appels, « more » demandant le suivant.
const WORK = 100000;
const MIN_GESTURES = 20;

// La première étape d'une discipline couvre d'un coup tout ce qui attendait la
// catégorie ou la version : 0,2 s de calcul pour 600 performances, 2 s pour
// 2 000. Au-delà, le refus est clair au lieu d'un arrêt par Supabase. Le site
// évite ce cas en enregistrant ces choix avant les performances.
const MAX_WAITING = 600;

// En-têtes envoyés par le SDK Supabase (liste de @supabase/supabase-js/cors),
// plus ceux du site. L'origine est libre, comme pour l'API Supabase : l'accès
// dépend du jeton, jamais d'un cookie.
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": [
    "authorization",
    "apikey",
    "content-type",
    "x-client-info",
    "x-retry-count",
    "x-region",
    "x-luxa-client",
    "traceparent",
    "tracestate",
    "baggage",
  ].join(", "),
  "Access-Control-Max-Age": "86400",
};

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

// Réponse voulue, avec un code lisible par le site.
class Refusal extends Error {
  constructor(status, code) {
    super(code);
    this.status = status;
  }
}
// Données changées pendant le calcul : relire et recommencer.
class Stale extends Error {}

// Clé « default » du nouveau format (objet JSON), sinon ancienne clé.
export function keyFrom(named, legacy) {
  return (named ? JSON.parse(named).default : null) ?? legacy;
}

const respond = (status, body, headers) =>
  new Response(body && JSON.stringify(body), {
    status,
    headers: {
      ...CORS,
      "Cache-Control": "no-store",
      ...(body && { "Content-Type": "application/json" }),
      ...headers,
    },
  });

// Ordre d'arrivée au serveur, celui du moteur. La base donne toutes les heures
// dans le même format et le même fuseau : leur texte se compare directement.
const arrival = (row) => `${row.recorded_at} ${row.noted_at} ${row.id}`;
const byArrival = (a, b) => (arrival(a) < arrival(b) ? -1 : 1);

// Disciplines sans aucune étape. Un essai du moteur avec une seule performance
// dit si les choix du membre permettent la première étape, et quand. Sinon, une
// performance suffit pour obtenir la raison : les autres sont mises de côté.
function withoutIdle(engine, performances, choices, official) {
  const started = new Set(official.map((step) => step.discipline));
  const idle = new Set();
  const disciplines = new Set(performances.map((row) => row.discipline));
  for (const discipline of disciplines) {
    if (started.has(discipline)) continue;
    const rows = performances.filter((row) => row.discipline === discipline);
    const [sample] = rows;
    const first = engine
      .steps({ performances: [sample], choices }, [])
      .steps.find((step) => step.discipline === discipline);
    if (!first) {
      rows.slice(1).forEach((row) => idle.add(row));
      continue;
    }
    const covers = new Set(first.covers);
    const ready = [sample, ...choices]
      .filter((row) => covers.has(row.id))
      .sort(byArrival)
      .pop();
    const waiting = rows.filter((row) => arrival(row) < arrival(ready));
    if (waiting.length > MAX_WAITING) throw new Refusal(413, "too-many-facts");
  }
  return performances.filter((row) => !idle.has(row));
}

// Faits non couverts, par geste entier (même heure d'appareil). Une coupure
// entre deux gestes donne les mêmes étapes que si les suivants étaient arrivés
// plus tard.
function gesturesOf(rows) {
  const gestures = new Map();
  rows.forEach((row) => {
    if (!gestures.has(row.noted_at)) gestures.set(row.noted_at, []);
    gestures.get(row.noted_at).push(row);
  });
  return [...gestures.values()];
}

// Prochaines étapes, sans dépasser le temps de calcul. more : il reste des faits.
export function nextSteps(engine, { performances, choices, official }) {
  const covered = new Set(official.flatMap((step) => step.covers));
  const useful = withoutIdle(
    engine,
    [...performances].sort(byArrival),
    choices,
    official,
  );
  const waiting = gesturesOf(
    [...useful, ...choices]
      .filter((row) => !covered.has(row.id))
      .sort(byArrival),
  );
  let size = Math.max(
    MIN_GESTURES,
    Math.floor(WORK / Math.max(1, useful.length)),
  );
  for (;;) {
    const later = new Set(
      waiting.slice(size).flatMap((rows) => rows.map((row) => row.id)),
    );
    const now = (rows) => rows.filter((row) => !later.has(row.id));
    const { steps, pending } = engine.steps(
      { performances: now(useful), choices: now(choices) },
      official,
    );
    const more = later.size > 0;
    // Des faits sans effet (un objectif, par exemple) restent non couverts : ils
    // ne doivent pas cacher les suivants.
    if (steps.length || !more)
      return { steps, pending: more ? [] : pending, more };
    size *= 2;
  }
}

export function createHandler({
  engine,
  states,
  url,
  publicKey,
  secretKey,
  fetch = globalThis.fetch,
  log = (entry) => console.error(JSON.stringify(entry)),
  pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
}) {
  if (!url || !publicKey || !secretKey)
    throw new Error("ranking-validate : adresse ou clé Supabase absente");
  const versions = Object.fromEntries(
    Object.entries(states).map(([id, { state }]) => [id, state]),
  );

  // Un message d'erreur de la base peut citer une ligne : seul son code sort.
  function report(step, status, code) {
    log({
      function: "ranking-validate",
      step,
      status,
      code: /^[A-Z0-9_]{3,40}$/i.test(code) ? code : null,
    });
  }

  async function call(step, path, options) {
    try {
      const response = await fetch(`${url}${path}`, {
        ...options,
        signal: AbortSignal.timeout(TIMEOUT),
      });
      const body = await response.json().catch(() => null);
      return { response, body };
    } catch (error) {
      report(step, 0, error?.name);
      throw new Refusal(503, "unavailable");
    }
  }

  // Supabase Auth contrôle la signature, l'expiration et la session : un jeton
  // d'un compte supprimé ou déconnecté est refusé.
  async function identify(request) {
    const [, token] =
      /^Bearer (\S+)$/i.exec(request.headers.get("authorization") ?? "") ?? [];
    if (!token) throw new Refusal(401, "unauthorized");
    const headers = { apikey: publicKey, Authorization: `Bearer ${token}` };
    const { response, body } = await call("identity", "/auth/v1/user", {
      headers,
    });
    if (response.ok && UUID.test(body?.id)) return { id: body.id, headers };
    if (response.ok || response.status === 429 || response.status >= 500) {
      report("identity", response.status, body?.error_code);
      throw new Refusal(503, "unavailable");
    }
    // 403 est la réponse normale à un jeton expiré ou falsifié. Une autre peut
    // venir de notre propre clé publique, par exemple après son remplacement.
    if (response.status !== 403)
      report("identity", response.status, body?.error_code);
    throw new Refusal(401, "unauthorized");
  }

  // Toutes les lignes du membre, avec SES droits. after(lignes) donne le filtre
  // de la page suivante.
  async function readAll(member, table, query, after) {
    const rows = [];
    for (;;) {
      const { response, body } = await call(
        table,
        `/rest/v1/${table}?user_id=eq.${member.id}&${query}&limit=${PAGE}` +
          (rows.length ? `&${after(rows)}` : ""),
        { headers: { ...member.headers, Prefer: "count=exact" } },
      );
      // « 0-999/3500 » : lignes reçues, puis total restant avant cette page.
      const total = Number(
        response.headers.get("content-range")?.split("/")[1],
      );
      // Une page demandée après la fin, si des lignes viennent d'être effacées.
      if (response.status === 416) throw new Stale();
      if (!response.ok || !Array.isArray(body) || !Number.isInteger(total)) {
        report(table, response.status, body?.code);
        throw new Refusal(503, "unavailable");
      }
      if (total > MAX_FACTS) throw new Refusal(413, "too-many-facts");
      rows.push(...body);
      const isLast = query.includes("order=id")
        ? body.length >= total
        : rows.length >= total;
      if (isLast) return rows;
      if (!body.length) throw new Stale();
    }
  }
  const readFacts = (member, table) =>
    readAll(
      member,
      table,
      "order=id",
      (rows) => `id=gt.${rows[rows.length - 1].id}`,
    );
  const readResults = (member, filter = "") =>
    readAll(
      member,
      "ranking_results",
      `order=discipline,position${filter}`,
      (rows) => `offset=${rows.length}`,
    );

  // Les faits sont lus en dernier : ceux que couvre une étape déjà lue y sont
  // forcément, sauf effacement.
  async function read(member) {
    const official = await readResults(member);
    const choices = await readFacts(member, "ranking_choices");
    const performances = await readFacts(member, "ranking_performances");
    const ids = new Set(performances.map((row) => row.id));
    if (performances.length + choices.length > MAX_FACTS)
      throw new Refusal(413, "too-many-facts");
    // Seule une requête fabriquée peut donner le même identifiant aux deux.
    if (choices.some((row) => ids.has(row.id)))
      throw new Refusal(422, "duplicate-id");
    choices.forEach((row) => ids.add(row.id));
    // Tout a été effacé, et peut-être recommencé, entre deux lectures.
    if (official.some((step) => step.covers.some((id) => !ids.has(id))))
      throw new Stale();
    return { performances, choices, official };
  }

  async function save(member, steps) {
    const { response, body } = await call(
      "save",
      "/rest/v1/rpc/save_ranking_results",
      {
        method: "POST",
        headers: {
          apikey: secretKey,
          // Les nouvelles clés (« sb_secret_… ») ne sont pas des jetons.
          ...(!secretKey.startsWith("sb_") && {
            Authorization: `Bearer ${secretKey}`,
          }),
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ member: member.id, steps }),
      },
    );
    if (response.ok) return;
    // Position déjà prise par un autre appel, ou faits effacés entre-temps.
    if (body?.code === "23505" || body?.message === "luxa-ranking-stale")
      throw new Stale();
    report("save", response.status, body?.code);
    throw new Refusal(503, "unavailable");
  }

  function compute(facts) {
    try {
      return nextSteps(engine, facts);
    } catch (error) {
      if (error instanceof Refusal) throw error;
      // Le message peut citer une valeur du membre : seul l'endroit est gardé.
      const [place] =
        /ranking-(?:engine|reference)\.js:\d+/.exec(error?.stack) ?? [];
      log({
        function: "ranking-validate",
        step: "engine",
        code: error?.name ?? null,
        place: place ?? null,
      });
      throw new Refusal(500, "engine-error");
    }
  }

  async function validate(member) {
    const facts = await read(member);
    const { steps, pending, more } = compute(facts);
    let results = [];
    if (steps.length) {
      await save(member, steps);
      const first = new Map();
      steps.forEach(({ discipline, position }) => {
        if (!first.has(discipline)) first.set(discipline, position);
      });
      const filters = [...first].map(
        ([discipline, position]) =>
          `and(discipline.eq.${discipline},position.gte.${position})`,
      );
      // Relues avec les droits du membre, donc avec l'heure du serveur.
      results = await readResults(member, `&or=(${filters.join(",")})`);
    }
    return { engine: engine.ENGINE, versions, results, pending, more };
  }

  return async function handler(request) {
    try {
      if (request.method === "OPTIONS") return respond(204);
      if (request.method !== "POST")
        return respond(
          405,
          { error: "method-not-allowed" },
          { Allow: "POST, OPTIONS" },
        );
      await request.body?.cancel();
      const member = await identify(request);
      for (let attempt = 1; ; attempt++) {
        try {
          return respond(200, await validate(member));
        } catch (error) {
          if (!(error instanceof Stale)) throw error;
          if (attempt === ATTEMPTS) throw new Refusal(409, "busy");
          await pause(attempt * 50 + Math.random() * 100);
        }
      }
    } catch (error) {
      if (error instanceof Refusal)
        return respond(error.status, { error: error.message });
      log({
        function: "ranking-validate",
        step: "unexpected",
        code: error?.name ?? null,
      });
      return respond(500, { error: "unexpected" });
    }
  };
}
