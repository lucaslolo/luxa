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
import { readFileSync } from "node:fs";
import { test as base, expect } from "@playwright/test";

const SUPABASE_HOSTS =
  /^https?:\/\/([^/]+\.)?(supabase\.(co|in|com)|luxa-test\.invalid)(\/|$)/;
// Programmes sans leurs jours de congé : voir l'option `daysOff`.
const RHYTHM_WITHOUT_DAYS_OFF = readFileSync(
  "js/program-rhythm.js",
  "utf8",
).replace(/const DAYS_OFF = \{.*\};/, "const DAYS_OFF = {};");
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
 *
 * Classements (tables `ranking_…`) : plusieurs lignes par membre, ajout seul,
 * droits, bornes et heure du serveur de la migration
 * supabase/migrations/20261222150000_rankings.sql.
 * `window.__fakeSupabaseAfterWrite = (table) => "message"` : l'ajout a réussi,
 * mais sa réponse est perdue. `window.__fakeSupabaseBeforeAnswer = (table) =>
 * promesse` retarde une réponse ; `window.__fakeSupabaseMaxRows` change le
 * nombre de lignes par lecture (1 000), `window.__fakeSupabaseRankingLimit`
 * celui de performances et choix par membre (2 000).
 * Fonctions serveur : `window.__fakeFunctions = { nom: (body, options) => … }`
 * renvoie `{ data }` ou `{ status, code }` ; sans elle, 404 comme une fonction
 * non installée. Voir aussi `useRankings`.
 *
 * Podium des membres : `window.__fakePodium = (choix) => lignes` répond à la place
 * de la fonction SQL member_board, absente sinon ; `window.__fakeMemberPage` à celle
 * de member_page. Preuves : `window.__fakeProofs = { my_proofs: (args) => données }`
 * répond de même à ces fonctions SQL ; les fichiers envoyés sont dans la table
 * `storage.objects`. `window.__fakeSupabaseBeforeUpload = (file) => promesse` lit ce qui
 * est envoyé, `window.__fakeFile = (nom) => Blob` répond à une lecture.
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
      // Base sans la migration 20261223200000_achilles_limitation.sql.
      if (
        window.__fakeSupabaseOldLimitations &&
        payload.limitations?.includes("achille")
      )
        return {
          data: null,
          error: {
            code: "23514",
            message: 'violates check constraint "profiles_limitations_check"',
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

  // Tables des classements, comme PostgREST avec le script SQL du lot K-4.
  function rankingQuery(table) {
    const COLUMNS = {
      ranking_performances: [
        "user_id",
        "id",
        "discipline",
        "event",
        "category",
        "performed_on",
        "age",
        "body_weight_kg",
        "load_kg",
        "seconds",
        "context",
        "division",
        "conditions",
        "proof",
        "noted_at",
      ],
      ranking_choices: [
        "user_id",
        "id",
        "kind",
        "discipline",
        "performance_id",
        "value",
        "noted_at",
      ],
    };
    const MAX_ROWS = window.__fakeSupabaseMaxRows ?? 1000;
    const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
    const refuse = (code, message) => ({
      data: null,
      error: { code, message },
    });
    const denied = refuse("42501", `permission denied for table ${table}`);
    const filters = [];
    const orders = [];
    let action = "select";
    let payload = [];
    let conflict = null;
    let range = [0, MAX_ROWS - 1];
    let counted = false;
    let returning = false;

    const valid = (row) => {
      if (table === "ranking_choices")
        return (
          (row.discipline !== null) ===
            ["version", "target"].includes(row.kind) &&
          (row.performance_id !== null) ===
            ["confirmation", "withdrawal"].includes(row.kind)
        );
      return (
        row.age >= 14 &&
        row.age <= 99 &&
        (row.discipline === "strength"
          ? row.load_kg > 0 &&
            row.load_kg <= 1000 &&
            Number.isInteger(row.load_kg * 2) &&
            row.body_weight_kg >= 30 &&
            row.body_weight_kg <= 300 &&
            row.seconds === null
          : row.seconds >= 1 && row.load_kg === null)
      );
    };
    const insert = () => {
      const rows = (tables[table] ||= []);
      const allowed = COLUMNS[table];
      if (!allowed) return denied;
      const added = [];
      for (const value of payload) {
        if (value.user_id !== user.id)
          return refuse("42501", "new row violates row-level security policy");
        if (Object.keys(value).some((column) => !allowed.includes(column)))
          return denied;
        if (!UUID.test(value.id))
          return refuse("22P02", "invalid input syntax for type uuid");
        const required = table === "ranking_choices" ? "value" : "conditions";
        if (value[required] === null || value.noted_at === null)
          return refuse("23502", "null value violates not-null constraint");
        if (!valid(value))
          return refuse("23514", `new row violates check constraint ${table}`);
        const twin = (row) => row.user_id === user.id && row.id === value.id;
        if (rows.some(twin) || added.some(twin)) {
          if (conflict === "user_id,id") continue;
          return refuse("23505", "duplicate key value");
        }
        if (
          value.performance_id &&
          !(tables.ranking_performances || []).some(
            (row) => row.user_id === user.id && row.id === value.performance_id,
          )
        )
          return refuse("23503", "violates foreign key constraint");
        added.push({
          ...value,
          noted_at: value.noted_at.replace("Z", "+00:00"),
          recorded_at: stamp(),
        });
      }
      const facts = ["ranking_performances", "ranking_choices"]
        .flatMap((name) => tables[name] || [])
        .filter((row) => row.user_id === user.id);
      const limit = window.__fakeSupabaseRankingLimit || 2000;
      if (added.length && facts.length + added.length > limit)
        return refuse("PT413", "luxa-ranking-limit");
      rows.push(...added);
      const lost = window.__fakeSupabaseAfterWrite?.(table);
      if (lost) return { data: null, error: { message: lost } };
      return { data: returning ? structuredClone(added) : null, error: null };
    };
    const read = () => {
      const found = (tables[table] || []).filter(
        (row) =>
          row.user_id === user.id &&
          filters.every(([column, value]) => row[column] === value),
      );
      found.sort((a, b) => {
        const column = orders.find((name) => a[name] !== b[name]);
        return column ? (a[column] < b[column] ? -1 : 1) : 0;
      });
      const [from, to] = range;
      if (from > found.length)
        return refuse("PGRST103", "Requested range not satisfiable");
      const last = Math.min(to + 1, from + MAX_ROWS);
      return {
        data: structuredClone(found.slice(from, last)),
        error: null,
        count: counted ? found.length : null,
      };
    };
    const run = () => {
      window.__fakeSupabaseCalls.push([action, table, payload.length]);
      const failure = window.__fakeSupabaseFail?.[table];
      if (failure) return { data: null, error: { message: failure } };
      if ((window.__fakeSupabaseMissing || []).includes(table))
        return refuse(
          "PGRST205",
          `Could not find the table 'public.${table}' in the schema cache`,
        );
      if (action === "select") return read();
      if (action !== "upsert" && action !== "insert") return denied;
      window.__fakeSupabaseBeforeWrite?.(table, action);
      const result = insert();
      persist();
      return result;
    };
    const builder = {
      select(columns, { count } = {}) {
        returning = true;
        counted = count === "exact";
        return builder;
      },
      eq(column, value) {
        filters.push([column, value]);
        return builder;
      },
      order(column) {
        orders.push(column);
        return builder;
      },
      range(from, to) {
        range = [from, to];
        return builder;
      },
      limit(count) {
        range = [0, count - 1];
        return builder;
      },
      insert(rows) {
        action = "insert";
        payload = [rows].flat();
        return builder;
      },
      upsert(rows, { onConflict, ignoreDuplicates } = {}) {
        // Sans ignoreDuplicates, ce serait une modification : droit refusé.
        action = ignoreDuplicates ? "upsert" : "update";
        conflict = onConflict;
        payload = [rows].flat();
        return builder;
      },
      update() {
        action = "update";
        return builder;
      },
      delete() {
        action = "delete";
        return builder;
      },
      async then(resolve, reject) {
        const result = run();
        await window.__fakeSupabaseBeforeAnswer?.(table);
        return Promise.resolve(result).then(resolve, reject);
      },
    };
    return builder;
  }
  const RANKING_TABLES = [
    "ranking_results",
    "ranking_choices",
    "ranking_performances",
  ];
  const stored = () => (tables["storage.objects"] ||= []);
  const fakeFiles = {
    async upload(path, file, { contentType }) {
      window.__fakeSupabaseCalls.push(["upload", path]);
      await window.__fakeSupabaseBeforeUpload?.(file);
      const failure = window.__fakeSupabaseFail?.upload;
      if (failure) return error(failure);
      stored().push({ name: path, type: contentType, size: file.size });
      persist();
      return { data: { path }, error: null };
    },
    async list(folder) {
      const data = stored()
        .filter(({ name }) => name.startsWith(`${folder}/`))
        .map(({ name }) => ({ name: name.slice(folder.length + 1) }));
      return { data, error: null };
    },
    async remove(paths) {
      window.__fakeSupabaseCalls.push(["remove", paths]);
      const failure = window.__fakeSupabaseFail?.remove;
      if (failure) return error(failure);
      tables["storage.objects"] = stored().filter(
        ({ name }) => !paths.includes(name),
      );
      persist();
      return { data: [], error: null };
    },
    async download(path) {
      const failure = window.__fakeSupabaseFail?.download;
      const data = await window.__fakeFile?.(path);
      return failure || !data
        ? error(failure || "Object not found")
        : { data, error: null };
    },
    async createSignedUrls(paths) {
      const data = paths.map((path) => ({
        path,
        signedUrl: `https://luxa-test.invalid/preuves/${path}?token=1`,
        error: null,
      }));
      return { data, error: null };
    },
  };

  // Les fonctions SQL ouvertes aux membres. Celle qui supprime le compte est
  // absente tant qu'un test ne pose pas `window.__fakeSupabaseDeleteAccount`.
  async function rpc(name, args) {
    window.__fakeSupabaseCalls.push(args ? ["rpc", name, args] : ["rpc", name]);
    const failure = window.__fakeSupabaseFail?.[name];
    if (failure) return error(failure);
    if (name === "member_board" && window.__fakePodium)
      return { data: await window.__fakePodium(args), error: null };
    if (name === "member_page" && window.__fakeMemberPage)
      return { data: await window.__fakeMemberPage(args), error: null };
    if (window.__fakeProofs?.[name])
      return { data: await window.__fakeProofs[name](args), error: null };
    const missing = window.__fakeSupabaseMissing || [];
    const erased = {
      erase_my_rankings: missing.includes("erase_my_rankings")
        ? null
        : [
            ...RANKING_TABLES,
            "podium_members",
            "member_pages",
            "page_media",
            "ranking_proofs",
          ],
      delete_my_account: window.__fakeSupabaseDeleteAccount
        ? Object.keys(tables)
        : null,
    }[name];
    if (!erased)
      return {
        data: null,
        error: {
          code: "PGRST202",
          message: `Could not find the function public.${name} in the schema cache`,
        },
      };
    erased.forEach((table) => {
      tables[table] = (tables[table] || []).filter(
        (row) => (row.user_id ?? row.id) !== user.id,
      );
    });
    persist();
    return { data: null, error: null };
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
          async signUp({ email, options }) {
            window.__fakeSupabaseCalls.push(["signUp", email, options.data]);
            // Comme le déclencheur check_invitation_code : message reçu tel quel.
            const expected = window.__fakeSupabaseInvitation;
            if (expected && options.data.invitation_code !== expected)
              return error(
                "luxa-invitation-refused : code d'invitation absent ou faux",
              );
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
        functions: {
          async invoke(name, invocation = {}) {
            window.__fakeSupabaseCalls.push(["invoke", name, invocation]);
            const answer = await window.__fakeFunctions?.[name]?.(
              invocation.body,
              invocation,
            );
            if (answer?.data) return { data: answer.data, error: null };
            const refusal = { code: answer?.code, error: answer?.code };
            return {
              data: null,
              error: {
                context: {
                  status: answer?.status ?? 404,
                  json: async () => refusal,
                },
              },
            };
          },
        },
        rpc,
        // Fichiers privés : seulement leur nom, leur type et leur taille.
        storage: { from: () => fakeFiles },
        from(table) {
          if (!signedIn())
            throw new Error(
              "Le faux SDK n'autorise aucun accès aux tables sans session.",
            );
          return RANKING_TABLES.includes(table)
            ? rankingQuery(table)
            : query(table, headers);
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
  /**
   * true pour garder les jours de congé (days-off.spec.js). Les autres tests
   * partent souvent de la date du jour : sans cela, ils échoueraient autour du
   * 25 décembre et du 1er janvier.
   */
  daysOff: [false, { option: true }],
  /**
   * Séances repliées sous leur jour, comme en vrai (js/program-week-picker.js).
   * Toutes ouvertes par défaut : la plupart des tests portent sur le contenu
   * des séances ou leur validation, pas sur le choix du jour.
   */
  foldedDays: [false, { option: true }],

  page: async (
    { page, supabaseMode, skipIntro, realFonts, daysOff, foldedDays },
    use,
    testInfo,
  ) => {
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
    if (!daysOff) {
      await page.route("**/js/program-rhythm.js", (route) =>
        route.fulfill({
          contentType: "text/javascript",
          body: RHYTHM_WITHOUT_DAYS_OFF,
        }),
      );
    }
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
    if (!foldedDays) {
      await page.addInitScript(() => {
        const open = new CSSStyleSheet();
        open.replaceSync(
          ".is-foldable > .custom-session, .is-foldable > .custom-session[hidden] { display: block !important; grid-row: auto !important; }",
        );
        document.adoptedStyleSheets = [open];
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
  { path: "/dashboard.html", title: /Mes données/ },
  { path: "/dashboard.html?questionnaire", title: /Mes données/ },
  { path: "/compte.html", title: /Mon compte/ },
  { path: "/nutrition.html", title: /Nutrition/ },
  { path: "/mentalite.html", title: /Mentalité/ },
  { path: "/programmes.html", title: /Mes programmes/ },
  { path: "/classements.html", title: /Classements/ },
  { path: "/membre.html", title: /Page d'un membre/ },
  { path: "/historique.html", title: /Progression/ },
  {
    path: "/confidentialite.html",
    title: /Confidentialité et mentions légales/,
  },
  { path: "/installer.html", title: /Installer LUXA sur ton téléphone/ },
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

/** Résultats HYROX à coller : bloc replié sur téléphone (dashboard.html). */
export async function openHyroxSite(times) {
  const summary = times.locator("[data-hyrox-paste-site] > summary");
  if (await summary.isVisible()) await summary.click();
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

/**
 * Charge les classements dans la page, avant ses propres scripts : copie de
 * l'appareil et moteur (seule classements.html les charge). `reference` change
 * le texte de js/ranking-reference.js, pour essayer des seuils officiels ou une
 * nouvelle version : ceux du site sont encore candidats. La fausse fonction
 * `ranking-validate` calcule avec le vrai moteur, comme le serveur, et
 * enregistre les étapes. Un test la remplace pour simuler une panne.
 */
export async function useRankings(page, { reference = (text) => text } = {}) {
  const path = "js/ranking-reference.js";
  const content = reference(readFileSync(path, "utf8"));
  await page.route(`**/${path}`, (route) =>
    route.fulfill({ contentType: "text/javascript", body: content }),
  );
  await page.addInitScript({ content });
  for (const name of ["engine", "store"])
    await page.addInitScript({ path: `js/ranking-${name}.js` });
  await page.addInitScript(() => {
    window.__fakeFunctions = {
      ...window.__fakeFunctions,
      "ranking-validate": () => {
        const tables = window.__fakeSupabaseTables;
        const member = window.LuxaAccount.getState().user.id;
        const rows = (table) =>
          (tables[table] || []).filter((row) => row.user_id === member);
        const { steps, pending } = window.LuxaRankingEngine.steps(
          {
            performances: rows("ranking_performances"),
            choices: rows("ranking_choices"),
          },
          rows("ranking_results"),
        );
        const results = steps.map((step) => ({
          user_id: member,
          ...step,
          computed_at: window.__fakeSupabaseStamp(),
        }));
        (tables.ranking_results ||= []).push(...results);
        return { data: { results, pending, more: false } };
      },
    };
  });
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
