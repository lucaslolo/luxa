// Fixture commune aux tests LUXA FIT.
//
// Garanties pour chaque test :
//   1. Aucune requête n'atteint Supabase ni le CDN du SDK : la configuration
//      est remplacée, ces domaines sont bloqués et toute tentative fait
//      échouer le test. La base de production n'est donc jamais touchée.
//   2. Les polices Google sont remplacées par une feuille vide (tests
//      rapides, sans dépendance réseau).
//   3. Toute erreur JavaScript (exception ou console.error) fait échouer le test.
//   4. L'écran d'intro est sauté (sauf `skipIntro: false`).
import { test as base, expect } from "@playwright/test";

const SUPABASE_HOSTS =
  /^https?:\/\/([^/]+\.)?(supabase\.(co|in|com)|luxa-test\.invalid)(\/|$)/;
const SDK_CDN = "https://cdn.jsdelivr.net/**";

/**
 * Faux SDK Supabase en mémoire : aucune requête réseau.
 * `member` : une session est ouverte (compte « membre@luxa.test ») et les
 * tables sont simulées en mémoire, vides au début du test et gardées d'une
 * page à l'autre (sessionStorage), comme le ferait le vrai serveur.
 * La déconnexion est mémorisée dans sessionStorage pour la suite du test.
 * Écritures comme PostgREST : `update` filtré ne modifie que les lignes qui
 * correspondent (écriture conditionnelle sur updated_at) et, avec `select`,
 * renvoie celles-là seules ; `insert` d'une ligne existante renvoie 23505 ;
 * updated_at est un timestamptz à la microseconde, nouveau à chaque écriture.
 * `window.__fakeSupabaseBeforeWrite = (table, action) => …` est appelé juste
 * avant chaque écriture : un test y simule un autre appareil qui écrit entre
 * la lecture et l'écriture, avec `window.__fakeSupabaseStamp()` pour dater
 * cette écriture comme le ferait le serveur.
 * `window.__fakeSupabaseKeepFormat = true` simule le déclencheur
 * training_log_keep_format : une écriture du journal sans sa marque `format`,
 * ou avec une marque plus petite, est refusée (P0001).
 * `window.__fakeSupabaseMissing = ["nutrition"]` (à poser dans un init script)
 * simule des tables absentes : toute requête dessus renvoie l'erreur PGRST205.
 * `window.__fakeSupabaseFail = { training_log: "message" }` fait échouer toute
 * requête sur une table (réseau coupé, par exemple) ; la clé `signOut` fait
 * échouer la déconnexion.
 * `window.__fakeSupabaseOldPerformances = true` simule une base sans la
 * migration 20261213000000 : une performance incomplète est refusée (23502).
 * `window.__fakeSupabaseMissingColumns = ["run_test_meters"]` refuse ces
 * colonnes (PGRST204), comme une base sans leur migration.
 * `window.__fakeSupabaseMinClient = 1` simule le déclencheur
 * require_current_client : une création ou modification dont l'en-tête
 * x-luxa-client (passé à createClient) manque ou est plus petit est refusée
 * (P0001 « luxa-client-outdated »), sauf le nom affiché seul ; les
 * effacements restent permis.
 */
function installFakeSupabase({ member = false } = {}) {
  const listeners = [];
  const error = (message) => ({ data: null, error: { message } });
  const SIGNED_OUT = "__fakeSupabaseSignedOut";
  let user = { id: "member-1", email: "membre@luxa.test" };
  const signedIn = () => member && sessionStorage.getItem(SIGNED_OUT) !== "1";
  const STORE = "__fakeSupabaseStore";
  const tables = JSON.parse(sessionStorage.getItem(STORE) || "{}");
  window.__fakeSupabaseCalls = [];
  window.__fakeSupabaseTables = tables;
  const persist = () => sessionStorage.setItem(STORE, JSON.stringify(tables));
  window.addEventListener("pagehide", persist);
  // updated_at comme PostgreSQL : texte à la microseconde, strictement
  // croissant (deux écritures n'ont jamais la même valeur).
  let lastStamp = 0;
  const stamp = () => {
    lastStamp = Math.max(lastStamp + 1, Date.now() * 1000);
    const micro = String(lastStamp % 1000).padStart(3, "0");
    return new Date(Math.floor(lastStamp / 1000))
      .toISOString()
      .replace("Z", `${micro}+00:00`);
  };
  window.__fakeSupabaseStamp = stamp;

  // Constructeur de requêtes minimal : select / eq / maybeSingle / order /
  // limit / insert / upsert / update / delete, suffisant pour js/account.js.
  // `headers` : ceux passés à createClient (global.headers), comme le vrai SDK.
  function query(table, headers) {
    const filters = [];
    let action = "select";
    let payload = null;
    let returning = false;
    const matches = (row) =>
      filters.every(([column, value]) => row[column] === value);
    const run = () => {
      const failure = window.__fakeSupabaseFail?.[table];
      if (failure) return { data: null, error: { message: failure } };
      if ((window.__fakeSupabaseMissing || []).includes(table))
        return {
          data: null,
          error: {
            code: "PGRST205",
            message: `Could not find the table 'public.${table}' in the schema cache`,
          },
        };
      if (action !== "select" && action !== "delete")
        window.__fakeSupabaseBeforeWrite?.(table, action);
      const result = write();
      if (action !== "select") persist();
      return result;
    };
    // Déclencheur training_log_keep_format (si demandé).
    const keepsFormat = (row, values) => {
      if (!window.__fakeSupabaseKeepFormat || table !== "training_log")
        return true;
      const before = row?.data?.format;
      const after = values?.data?.format;
      return (
        typeof before !== "number" ||
        (typeof after === "number" && after >= before)
      );
    };
    const formatError = {
      data: null,
      error: {
        code: "P0001",
        message: "Version du site trop ancienne : recharge la page",
      },
    };
    // Refus de la base, quelle que soit l'écriture (insert, upsert, update).
    const refused = () => {
      const min = window.__fakeSupabaseMinClient;
      const displayNameOnly =
        table === "profiles" &&
        action === "update" &&
        Object.keys(payload).every((column) => column === "display_name");
      if (min && !displayNameOnly && !(Number(headers["x-luxa-client"]) >= min))
        return {
          data: null,
          error: {
            code: "P0001",
            message:
              "luxa-client-outdated : version du site trop ancienne, recharge la page",
          },
        };
      // Base sans la migration 20261212000000_goal_performance.sql.
      if (window.__fakeSupabaseOldGoals && payload.goal === "performance")
        return {
          data: null,
          error: {
            code: "23514",
            message: 'violates check constraint "profiles_goal_check"',
          },
        };
      const unknown = (window.__fakeSupabaseMissingColumns || []).find(
        (column) => column in payload,
      );
      if (unknown)
        return {
          data: null,
          error: {
            code: "PGRST204",
            message: `Could not find the '${unknown}' column of '${table}' in the schema cache`,
          },
        };
      if (
        window.__fakeSupabaseOldPerformances &&
        table === "performances" &&
        ["bench_kg", "five_km_seconds", "hyrox_seconds"].some(
          (column) => payload[column] === null,
        )
      )
        return {
          data: null,
          error: {
            code: "23502",
            message: "null value violates not-null constraint",
          },
        };
      return null;
    };
    const write = () => {
      const rows = (tables[table] ||= []);
      const writes =
        action === "insert" ||
        action === "upsert" ||
        (action === "update" && rows.some(matches));
      const refusal = writes ? refused() : null;
      if (refusal) return refusal;
      if (action === "insert") {
        const key = "id" in payload ? "id" : "user_id";
        if (rows.some((row) => row[key] === payload[key]))
          return {
            data: null,
            error: {
              code: "23505",
              message: `duplicate key value violates unique constraint "${table}_pkey"`,
            },
          };
        const updated_at = stamp();
        rows.push({ ...payload, updated_at });
        return { data: [{ updated_at }], error: null };
      }
      if (action === "upsert") {
        const key = "id" in payload ? "id" : "user_id";
        const existing = rows.find((row) => row[key] === payload[key]);
        if (!keepsFormat(existing, payload)) return formatError;
        const updated_at = stamp();
        if (existing) Object.assign(existing, payload, { updated_at });
        else rows.push({ ...payload, updated_at });
        return { data: [{ updated_at }], error: null };
      }
      if (action === "update") {
        const found = rows.filter(matches);
        if (found.some((row) => !keepsFormat(row, payload))) return formatError;
        const updated_at = stamp();
        found.forEach((row) => Object.assign(row, payload, { updated_at }));
        return {
          data: returning ? found.map(() => ({ updated_at })) : null,
          error: null,
        };
      }
      if (action === "delete") {
        tables[table] = rows.filter((row) => !matches(row));
        return { data: null, error: null };
      }
      return {
        data: rows.filter(matches).map((row) => ({ ...row })),
        error: null,
      };
    };
    const builder = {
      select() {
        if (action !== "select") returning = true;
        return builder;
      },
      eq(column, value) {
        filters.push([column, value]);
        return builder;
      },
      order() {
        return builder;
      },
      limit() {
        return builder;
      },
      insert(row) {
        window.__fakeSupabaseCalls.push(["insert", table]);
        action = "insert";
        payload = row;
        return builder;
      },
      upsert(row) {
        window.__fakeSupabaseCalls.push(["upsert", table]);
        action = "upsert";
        payload = row;
        return builder;
      },
      update(values) {
        window.__fakeSupabaseCalls.push(["update", table]);
        action = "update";
        payload = values;
        return builder;
      },
      delete() {
        window.__fakeSupabaseCalls.push(["delete", table]);
        action = "delete";
        return builder;
      },
      maybeSingle() {
        const result = run();
        return Promise.resolve({
          data: result.data ? result.data[0] || null : null,
          error: result.error,
        });
      },
      then(resolve, reject) {
        return Promise.resolve(run()).then(resolve, reject);
      },
    };
    return builder;
  }

  window.supabase = {
    createClient(url, key, options) {
      window.__fakeSupabaseCalls.push(["createClient", url, key]);
      const headers = options?.global?.headers || {};
      return {
        auth: {
          onAuthStateChange(callback) {
            listeners.push(callback);
            return { data: { subscription: { unsubscribe() {} } } };
          },
          async getSession() {
            return {
              data: { session: signedIn() ? { user } : null },
              error: null,
            };
          },
          async signInWithPassword({ email }) {
            window.__fakeSupabaseCalls.push(["signInWithPassword", email]);
            // Autre membre sur le même appareil, jusqu'au prochain chargement.
            const other = window.__fakeSupabaseAccounts?.[email];
            if (!other) return error("Invalid login credentials");
            user = other;
            sessionStorage.removeItem(SIGNED_OUT);
            listeners.forEach((callback) => callback("SIGNED_IN", { user }));
            return { data: { user }, error: null };
          },
          async signUp({ email }) {
            window.__fakeSupabaseCalls.push(["signUp", email]);
            return {
              data: { session: null, user: { id: "fake" } },
              error: null,
            };
          },
          async resetPasswordForEmail(email) {
            window.__fakeSupabaseCalls.push(["resetPasswordForEmail", email]);
            return { data: {}, error: null };
          },
          async signOut() {
            const failure = window.__fakeSupabaseFail?.signOut;
            if (failure) return { error: { message: failure } };
            sessionStorage.setItem(SIGNED_OUT, "1");
            listeners.forEach((callback) => callback("SIGNED_OUT", null));
            return { error: null };
          },
          async updateUser() {
            return { data: {}, error: null };
          },
        },
        async rpc(name) {
          window.__fakeSupabaseCalls.push(["rpc", name]);
          // Fonction absente tant que sa migration n'est pas exécutée.
          if (
            name !== "delete_my_account" ||
            !window.__fakeSupabaseDeleteAccount
          )
            return {
              data: null,
              error: {
                code: "PGRST202",
                message: `Could not find the function public.${name} in the schema cache`,
              },
            };
          Object.keys(tables).forEach((table) => (tables[table] = []));
          persist();
          return { data: null, error: null };
        },
        // Fonctions Supabase : aucune installée, sauf si un test en fournit une.
        functions: {
          async invoke(name, { body }) {
            const answer = await window.__fakeFunctions?.[name]?.(body);
            if (answer?.data) return { data: answer.data, error: null };
            return {
              data: null,
              error: {
                context: {
                  status: answer?.status ?? 404,
                  json: async () => ({ code: answer?.code }),
                },
              },
            };
          },
        },
        from(table) {
          if (!signedIn())
            throw new Error(
              "Le faux SDK n'autorise aucun accès aux tables sans session.",
            );
          return query(table, headers);
        },
      };
    },
  };
}

export const test = base.extend({
  /**
   * "local" : comptes non configurés (visiteur). "fake" : faux SDK, visiteur
   * non connecté. "member" : faux SDK avec une session ouverte, pour accéder
   * au Dashboard et aux programmes.
   */
  supabaseMode: ["local", { option: true }],
  /** false pour tester l'écran d'intro. */
  skipIntro: [true, { option: true }],
  /**
   * true pour charger les vraies polices Google (tests de mise en page) :
   * une police de secours est plus large que Barlow Condensed et fausserait
   * les mesures. Demande un accès à internet.
   */
  realFonts: [false, { option: true }],

  page: async ({ page, supabaseMode, skipIntro, realFonts }, use, testInfo) => {
    const blockedRequests = [];
    const errors = [];

    await page.route(SUPABASE_HOSTS, (route) => {
      blockedRequests.push(route.request().url());
      return route.abort("blockedbyclient");
    });
    await page.route(SDK_CDN, (route) => {
      blockedRequests.push(route.request().url());
      return route.abort("blockedbyclient");
    });
    if (!realFonts) {
      await page.route("https://fonts.googleapis.com/**", (route) =>
        route.fulfill({ status: 200, contentType: "text/css", body: "" }),
      );
      await page.route("https://fonts.gstatic.com/**", (route) =>
        route.fulfill({ status: 204, body: "" }),
      );
    }

    const config =
      supabaseMode === "fake" || supabaseMode === "member"
        ? { url: "https://luxa-test.invalid", anonKey: "sb_publishable_test" }
        : { url: "", anonKey: "" };
    await page.route("**/js/supabase-config.js", (route) =>
      route.fulfill({
        status: 200,
        contentType: "text/javascript",
        body: `window.LUXA_SUPABASE_CONFIG = Object.freeze(${JSON.stringify(config)});`,
      }),
    );

    if (supabaseMode === "fake" || supabaseMode === "member") {
      await page.addInitScript(installFakeSupabase, {
        member: supabaseMode === "member",
      });
    }
    if (skipIntro) {
      await page.addInitScript(() => {
        sessionStorage.setItem("luxa-intro-seen", "1");
      });
    }

    page.on("pageerror", (error) => errors.push(`pageerror: ${error.message}`));
    page.on("console", (message) => {
      if (message.type() === "error")
        errors.push(`console.error: ${message.text()}`);
    });

    await use(page);

    expect(blockedRequests, "aucune requête vers Supabase ou le CDN").toEqual(
      [],
    );
    const expected404 = testInfo.annotations.some(
      (a) => a.type === "expected-404",
    );
    const unexpected = errors.filter(
      (error) =>
        // Le 404 du document, quand le test l'attend.
        !(
          expected404 &&
          error.startsWith("console.error") &&
          /status of 404/.test(error)
        ),
    );
    expect(unexpected, "aucune erreur JavaScript").toEqual([]);
  },
});

export { expect };

/** Toutes les pages du site, avec un extrait de leur titre. */
export const PAGES = [
  { path: "/index.html", title: /Musculation, force, course et HYROX/ },
  { path: "/training.html", title: /Programmes d'entraînement/ },
  { path: "/physique.html", title: /Programme musculation personnalisé/ },
  { path: "/force.html", title: /Programme force SBD/ },
  { path: "/course.html", title: /Plan de course/ },
  { path: "/hyrox.html", title: /Préparation HYROX/ },
  { path: "/hyrox.html?formule=2", title: /Préparation HYROX/ },
  { path: "/dashboard.html", title: /Dashboard performances/ },
  { path: "/dashboard.html?questionnaire", title: /Dashboard performances/ },
  { path: "/compte.html", title: /Mon compte/ },
  { path: "/nutrition.html", title: /Nutrition/ },
  { path: "/mentalite.html", title: /Mentalité/ },
  { path: "/programmes.html", title: /Mes programmes/ },
  { path: "/historique.html", title: /Historique/ },
  {
    path: "/confidentialite.html",
    title: /Confidentialité et mentions légales/,
  },
];

/** Profil valide, au format de luxa-fit-profile-v1. */
export const SAMPLE_PROFILE = {
  sex: "homme",
  age: 30,
  weight: 75,
  height: 180,
  goal: "muscle",
  experience: "intermediaire",
  days: 4,
  duration: 60,
  equipment: "salle",
  priority: "aucun",
  limitations: [],
};

/** Date locale au format AAAA-MM-JJ, dans `days` jours. */
export function inDays(days) {
  const date = new Date();
  date.setDate(date.getDate() + days);
  const pad = (value) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** Écrit des données dans le localStorage avant le chargement de la page. */
export async function seedStorage(page, entries) {
  await page.addInitScript((data) => {
    for (const [key, value] of Object.entries(data)) {
      if (localStorage.getItem(key) === null) {
        localStorage.setItem(key, JSON.stringify(value));
      }
    }
  }, entries);
}

/**
 * Choisit une durée dans les listes heures / minutes / secondes
 * (js/duration-picker.js), comme sur téléphone. « name » est le libellé du
 * champ ; « value » s'écrit « mm:ss » ou « h:mm:ss ».
 */
export async function selectDuration(scope, name, value) {
  const numbers = value.split(":").map(Number);
  const total = numbers.reduce((sum, number) => sum * 60 + number, 0);
  const hours = scope.getByRole("combobox", {
    name: `${name}, heures`,
    exact: true,
  });
  const withHours = (await hours.count()) > 0;
  if (withHours) await hours.selectOption(String(Math.floor(total / 3600)));
  const minutes = withHours
    ? Math.floor((total % 3600) / 60)
    : Math.floor(total / 60);
  await scope
    .getByRole("combobox", { name: `${name}, minutes`, exact: true })
    .selectOption(String(minutes));
  await scope
    .getByRole("combobox", { name: `${name}, secondes`, exact: true })
    .selectOption(String(total % 60));
}

/** Durée affichée par les listes, au format « h:mm:ss » (heures facultatives). */
export async function durationOf(scope, name) {
  const read = async (unit) => {
    const select = scope.getByRole("combobox", {
      name: `${name}, ${unit}`,
      exact: true,
    });
    return (await select.count()) ? Number(await select.inputValue()) : 0;
  };
  const [hours, minutes, seconds] = [
    await read("heures"),
    await read("minutes"),
    await read("secondes"),
  ];
  const pad = (number) => String(number).padStart(2, "0");
  return hours
    ? `${hours}:${pad(minutes)}:${pad(seconds)}`
    : `${minutes}:${pad(seconds)}`;
}

/** Se déconnecte par le menu du compte, dans l'en-tête de toutes les pages. */
export async function signOut(page) {
  const button = page.getByRole("button", { name: "Se déconnecter" });
  if (!(await button.isVisible()))
    await page.locator("[data-account-link]").click();
  await button.click();
}

/**
 * Remplit le questionnaire du programme Hybride (hybride.html) et le valide :
 * course HYROX dans `days` jours, temps et chrono visés choisis dans les
 * listes de durée.
 */
export async function validateHybrid(
  page,
  {
    days = 70,
    hyroxTime = "1:20:00",
    distance = "10",
    runTime = "45:00",
    rank,
  } = {},
) {
  const form = page.locator("[data-program-questionnaire]");
  await selectDuration(form, "Temps HYROX visé", hyroxTime);
  await form.getByLabel("Distance course").selectOption(distance);
  await selectDuration(form, "Chrono course visé", runTime);
  await form.getByLabel("Date de la course").fill(inDays(days));
  await form
    .getByRole("button", { name: /Valider mon programme HYROX/ })
    .click();
  // Rang imposé (sinon celui des records) : "chad" donne la semaine complète.
  if (rank)
    await page.evaluate(
      (key) => window.LuxaTrainingLog.updateSettings("hybrid", { rank: key }),
      rank,
    );
}

// Page Course, programme validé il y a 3 jours : ouvre « Valider ma séance » de
// la première séance et renvoie son bloc.
export async function openRunningSession(page) {
  const since = inDays(-3);
  await seedStorage(page, {
    "luxa-fit-profile-v1": SAMPLE_PROFILE,
    "luxa-fit-performance-v1": {
      bench: 100,
      squat: 140,
      deadlift: 170,
      fiveKm: "22:30",
      tenKm: "46:00",
      hyrox: "1:15:00",
    },
    "luxa-fit-goals-v1": {
      running: {
        distance: 10,
        time: 2700,
        weeklyKm: 30,
        longestKm: 10,
        frequency: 3,
        start: since,
        date: inDays(81),
      },
    },
    "luxa-fit-training-log-v1": {
      sessions: [],
      starts: { running: since },
      programs: { running: { since, settings: { rank: "or" } } },
    },
  });
  await page.goto("/course.html");
  await expect(page.locator(".sbd-week-card").first()).toBeAttached();
  const tracker = page
    .locator(".sbd-week-card:not([hidden]) .session-tracker")
    .first();
  await tracker.locator("summary").first().click();
  await expect(tracker.locator("form")).toBeVisible();
  return tracker;
}
