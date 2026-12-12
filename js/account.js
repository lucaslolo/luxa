// Compte utilisateur (Supabase Auth) et synchronisation des données.
//
// Chaque module lit et écrit dans le localStorage ; l'espace d'entraînement
// (Dashboard, programmes) est réservé aux membres connectés (account-gate.js).
// Quand l'utilisateur est connecté, ce fichier :
//   - récupère ses données en ligne et les écrit dans le localStorage
//     (puis prévient les pages via un événement « storage ») ;
//   - envoie chaque modification locale vers Supabase.
// À la déconnexion, toutes les données d'entraînement sont effacées de
// l'appareil : elles restent dans le compte.
(() => {
  // Tolère une URL collée sans « https:// » ou avec une barre finale.
  const RAW_CONFIG = window.LUXA_SUPABASE_CONFIG || {};
  const rawUrl = String(RAW_CONFIG.url || "").trim().replace(/\/+$/, "");
  const CONFIG = {
    url: rawUrl && !/^https?:\/\//i.test(rawUrl) ? `https://${rawUrl}` : rawUrl,
    anonKey: String(RAW_CONFIG.anonKey || "").trim(),
  };
  const SDK_URL = "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2";
  const KEYS = {
    profile: "luxa-fit-profile-v1",
    performance: "luxa-fit-performance-v1",
    hyrox: "luxa-fit-hyrox-race-v1",
    hyroxTarget: "luxa-fit-hyrox-target-v1",
    goals: "luxa-fit-goals-v1",
    log: "luxa-fit-training-log-v1",
    nutrition: "luxa-fit-nutrition-v1",
    meta: "luxa-fit-sync-meta-v1",
  };
  // Tables ajoutées par supabase/migrations/20261207000000_goals_training_log.sql
  // (objectifs, journal) et 20261209000000_nutrition.sql (nutrition).
  const EXTRA_TABLES = { goals: "training_goals", log: "training_log", nutrition: "nutrition" };
  const EXTRA_MIGRATIONS = {
    goals: ["Objectifs et séances non synchronisés", "20261207000000_goals_training_log.sql"],
    log: ["Objectifs et séances non synchronisés", "20261207000000_goals_training_log.sql"],
    nutrition: ["Nutrition non synchronisée", "20261209000000_nutrition.sql"],
  };
  const warnedMigrations = new Set();
  const configured = Boolean(CONFIG.url && CONFIG.anonKey);

  const state = {
    configured,
    ready: !configured,
    user: null,
    displayName: "",
    syncing: false,
    lastSync: null,
    error: "",
    recovery: false,
    completeness: null,
  };
  let client = null;
  let clientPromise = null;

  // ---- Utilitaires ---------------------------------------------------------
  function emit() {
    window.dispatchEvent(new CustomEvent("luxafit:accountchange", { detail: { ...state } }));
  }

  function readJson(key) {
    try {
      const raw = localStorage.getItem(key);
      return raw === null ? null : JSON.parse(raw);
    } catch {
      return null;
    }
  }

  // Écrit une valeur et prévient les modules de la page, comme le ferait un autre onglet.
  function writeLocal(key, value) {
    const serialized = JSON.stringify(value);
    const previous = localStorage.getItem(key);
    if (previous === serialized) return;
    localStorage.setItem(key, serialized);
    window.dispatchEvent(
      new StorageEvent("storage", { key, oldValue: previous, newValue: serialized, storageArea: localStorage }),
    );
  }

  // Horodatage des modifications locales, pour savoir qui est le plus récent.
  function touchMeta(kind) {
    const meta = readJson(KEYS.meta) || {};
    meta[kind] = new Date().toISOString();
    localStorage.setItem(KEYS.meta, JSON.stringify(meta));
  }
  // Efface toutes les données d'entraînement de l'appareil, puis prévient les
  // pages (clé null : « tout a changé », comme localStorage.clear()).
  function wipeLocal() {
    pending.forEach((timer) => clearTimeout(timer));
    pending.clear();
    Object.values(KEYS).forEach((key) => {
      try {
        localStorage.removeItem(key);
      } catch {
        /* stockage inaccessible : rien à effacer */
      }
    });
    window.dispatchEvent(new StorageEvent("storage", { key: null, storageArea: localStorage }));
  }

  // L'appareil garde l'identifiant du dernier compte synchronisé : les données
  // d'un autre compte ne sont jamais envoyées dans celui-ci.
  function claimDevice(userId) {
    const meta = readJson(KEYS.meta) || {};
    if (meta.owner && meta.owner !== userId) wipeLocal();
    const fresh = readJson(KEYS.meta) || {};
    fresh.owner = userId;
    localStorage.setItem(KEYS.meta, JSON.stringify(fresh));
  }

  function localIsNewer(kind, remoteUpdatedAt) {
    const meta = readJson(KEYS.meta) || {};
    return Boolean(meta[kind] && remoteUpdatedAt && new Date(meta[kind]) > new Date(remoteUpdatedAt));
  }

  function toSeconds(value) {
    if (typeof value !== "string") return null;
    const parts = value.trim().split(":").map(Number);
    if (parts.some((part) => !Number.isInteger(part) || part < 0)) return null;
    return parts.reduce((total, part) => total * 60 + part, 0);
  }
  function toRunTime(seconds) {
    return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
  }
  function toHyroxTime(seconds) {
    const hours = Math.floor(seconds / 3600);
    const minutes = String(Math.floor((seconds % 3600) / 60)).padStart(2, "0");
    return `${hours}:${minutes}:${String(seconds % 60).padStart(2, "0")}`;
  }

  // ---- Correspondance local <-> base ---------------------------------------
  const profileToRow = (profile) => ({
    sex: profile.sex,
    age: profile.age,
    weight_kg: profile.weight,
    height_cm: profile.height,
    goal: profile.goal,
    experience: profile.experience,
    days_per_week: profile.days,
    session_minutes: profile.duration,
    equipment: profile.equipment,
    priority_muscle: profile.priority,
    limitations: profile.limitations,
  });
  const rowToProfile = (row) =>
    row && row.goal
      ? {
          sex: row.sex,
          age: row.age,
          weight: Number(row.weight_kg),
          height: row.height_cm,
          goal: row.goal,
          experience: row.experience,
          days: row.days_per_week,
          duration: row.session_minutes,
          equipment: row.equipment,
          priority: row.priority_muscle,
          limitations: row.limitations || [],
        }
      : null;

  const performanceToRow = (data) => {
    const row = {
      bench_kg: Number(data.bench),
      squat_kg: Number(data.squat),
      deadlift_kg: Number(data.deadlift),
      five_km_seconds: toSeconds(data.fiveKm),
      ten_km_seconds: toSeconds(data.tenKm),
      hyrox_seconds: toSeconds(data.hyrox),
    };
    return Object.values(row).every((value) => Number.isFinite(value) && value > 0) ? row : null;
  };
  // Semi et marathon : colonnes facultatives (migration
  // 20261207010000_half_marathon_marathon.sql). Absentes du serveur, les
  // valeurs de l'appareil sont conservées.
  const LONG_RUNS = [
    ["halfMarathon", "half_marathon_seconds"],
    ["marathon", "marathon_seconds"],
  ];
  let longRunColumns = true;
  const rowToPerformance = (row, local) => {
    if (!row) return null;
    const data = {
      bench: Number(row.bench_kg),
      squat: Number(row.squat_kg),
      deadlift: Number(row.deadlift_kg),
      fiveKm: toRunTime(row.five_km_seconds),
      tenKm: toRunTime(row.ten_km_seconds),
      hyrox: toHyroxTime(row.hyrox_seconds),
    };
    LONG_RUNS.forEach(([key, column]) => {
      if (column in row) data[key] = row[column] ? toHyroxTime(row[column]) : "";
      else data[key] = (local && local[key]) || "";
    });
    return data;
  };

  // ---- Client Supabase -----------------------------------------------------
  function loadSdk() {
    if (window.supabase && window.supabase.createClient) return Promise.resolve();
    return new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = SDK_URL;
      script.async = true;
      script.onload = () => resolve();
      script.onerror = () => reject(new Error("Impossible de charger Supabase. Vérifie ta connexion."));
      document.head.append(script);
    });
  }

  function getClient() {
    if (!configured) return Promise.reject(new Error("Supabase n'est pas configuré (js/supabase-config.js)."));
    if (!clientPromise) {
      clientPromise = loadSdk().then(() => {
        client = window.supabase.createClient(CONFIG.url, CONFIG.anonKey, {
          auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
        });
        return client;
      });
    }
    return clientPromise;
  }

  async function check(promise) {
    const { data, error } = await promise;
    if (error) throw error;
    return data;
  }

  // ---- Synchronisation -----------------------------------------------------
  async function pull() {
    if (!state.user) return;
    const id = state.user.id;
    const [profileRow, performanceRow, hyroxRow] = await Promise.all([
      check(client.from("profiles").select("*").eq("id", id).maybeSingle()),
      check(client.from("performances").select("*").eq("user_id", id).maybeSingle()),
      check(client.from("hyrox_race_data").select("*").eq("user_id", id).maybeSingle()),
    ]);

    state.displayName = (profileRow && profileRow.display_name) || "";

    // Profil
    const remoteProfile = rowToProfile(profileRow);
    const localProfile = readJson(KEYS.profile);
    if (remoteProfile && !(localProfile && localIsNewer("profile", profileRow.updated_at))) {
      writeLocal(KEYS.profile, remoteProfile);
    } else if (localProfile) {
      await pushProfile(localProfile);
    }

    // Performances
    const localPerformance = readJson(KEYS.performance);
    const remotePerformance = rowToPerformance(performanceRow, localPerformance);
    if (remotePerformance && !(localPerformance && localIsNewer("performance", performanceRow.updated_at))) {
      writeLocal(KEYS.performance, remotePerformance);
    } else if (localPerformance) {
      await pushPerformance(localPerformance);
    }

    // Temps HYROX
    const localHyrox = readJson(KEYS.hyrox);
    if (hyroxRow && !(localHyrox && localIsNewer("hyrox", hyroxRow.updated_at))) {
      writeLocal(KEYS.hyrox, hyroxRow.data);
    } else if (localHyrox) {
      await pushHyrox();
    }

    // Objectifs et journal des séances
    for (const kind of Object.keys(EXTRA_TABLES)) await pullExtra(kind);
  }

  // Tant que la migration des objectifs n'est pas exécutée, ces tables
  // n'existent pas : objectifs et séances restent alors sur l'appareil.
  // Chaque table est gardée à part : l'absence de l'une ne coupe pas les autres.
  const unavailableExtras = new Set();
  function isMissingTable(error) {
    const text = `${(error && error.code) || ""} ${(error && error.message) || ""}`;
    return /PGRST205|42P01|could not find the table|does not exist/i.test(text);
  }
  async function guardExtra(kind, task) {
    if (unavailableExtras.has(kind)) return;
    try {
      await task();
    } catch (error) {
      if (!isMissingTable(error)) throw error;
      unavailableExtras.add(kind);
      const [label, file] = EXTRA_MIGRATIONS[kind];
      if (warnedMigrations.has(file)) return;
      warnedMigrations.add(file);
      console.warn(`${label} : exécute supabase/migrations/${file} dans Supabase.`);
    }
  }
  function pullExtra(kind) {
    return guardExtra(kind, async () => {
      const row = await check(
        client.from(EXTRA_TABLES[kind]).select("data, updated_at").eq("user_id", state.user.id).maybeSingle(),
      );
      const local = readJson(KEYS[kind]);
      if (row && !(local && localIsNewer(kind, row.updated_at))) {
        writeLocal(KEYS[kind], row.data);
      } else if (local) {
        await pushExtra(kind);
      }
    });
  }
  function pushExtra(kind) {
    return guardExtra(kind, async () => {
      const data = readJson(KEYS[kind]);
      if (!data || typeof data !== "object") return;
      await check(client.from(EXTRA_TABLES[kind]).upsert({ user_id: state.user.id, data }));
    });
  }

  async function pushProfile(profile) {
    // upsert : crée la ligne si le déclencheur d'inscription ne l'a pas fait.
    try {
      await check(client.from("profiles").upsert({ id: state.user.id, ...profileToRow(profile) }));
    } catch (error) {
      // Objectif « Augmenter mes performances » pas encore accepté par la base :
      // le profil reste sur l'appareil, sans bloquer le reste.
      if (profile.goal !== "performance" || !/23514|profiles_goal_check/.test(`${error?.code} ${error?.message}`)) throw error;
      console.warn("Profil non synchronisé : exécute supabase/migrations/20261212000000_goal_performance.sql dans Supabase.");
    }
  }
  async function pushPerformance(data) {
    const row = performanceToRow(data);
    if (!row) return;
    const extra = {};
    if (longRunColumns) {
      LONG_RUNS.forEach(([key, column]) => {
        const seconds = toSeconds(data[key]);
        extra[column] = seconds && seconds > 0 ? seconds : null;
      });
    }
    try {
      await check(client.from("performances").upsert({ user_id: state.user.id, ...row, ...extra }));
    } catch (error) {
      const text = `${(error && error.code) || ""} ${(error && error.message) || ""}`;
      if (!longRunColumns || !/PGRST204|42703|half_marathon_seconds|marathon_seconds/i.test(text)) throw error;
      // Colonnes pas encore créées : on envoie le reste, semi et marathon
      // restent sur l'appareil.
      longRunColumns = false;
      console.warn(
        "Semi et marathon non synchronisés : exécute supabase/migrations/20261207010000_half_marathon_marathon.sql dans Supabase.",
      );
      await check(client.from("performances").upsert({ user_id: state.user.id, ...row }));
    }
  }
  async function pushHyrox() {
    const data = readJson(KEYS.hyrox);
    if (!data) return;
    await check(client.from("hyrox_race_data").upsert({ user_id: state.user.id, data }));
  }

  async function runSync(task) {
    if (!state.user) return;
    state.syncing = true;
    state.error = "";
    emit();
    try {
      await task();
      state.lastSync = new Date();
    } catch (error) {
      console.error("Synchronisation LUXA FIT impossible.", error);
      const message = (error && error.message) || "";
      state.error = /permission denied|42501/i.test(message + (error && error.code))
        ? "Le serveur refuse l'enregistrement : exécute le fichier supabase/migrations/20261206000000_grant_authenticated.sql dans le SQL Editor de Supabase."
        : `La synchronisation a échoué (${message || "erreur inconnue"}). Tes données restent enregistrées sur cet appareil.`;
    } finally {
      state.completeness = {
        profile: Boolean(readJson(KEYS.profile)),
        performance: Boolean(readJson(KEYS.performance)),
        hyrox: Boolean(readJson(KEYS.hyrox)),
      };
      state.syncing = false;
      emit();
    }
  }

  // Les envois rapprochés (saisie des temps HYROX) sont regroupés.
  const pending = new Map();
  function schedule(kind, task) {
    touchMeta(kind);
    if (!state.user) return;
    clearTimeout(pending.get(kind));
    pending.set(kind, setTimeout(() => runSync(task), 800));
  }

  window.addEventListener("luxafit:profilechange", (event) =>
    schedule("profile", () => pushProfile(event.detail)),
  );
  window.addEventListener("luxafit:performancechange", (event) =>
    schedule("performance", () => pushPerformance(event.detail)),
  );
  window.addEventListener("luxafit:hyroxchange", () => schedule("hyrox", pushHyrox));
  window.addEventListener("luxafit:goalchange", () => schedule("goals", () => pushExtra("goals")));
  window.addEventListener("luxafit:trainingchange", () => schedule("log", () => pushExtra("log")));
  window.addEventListener("luxafit:nutritionchange", () => schedule("nutrition", () => pushExtra("nutrition")));

  // ---- Session -------------------------------------------------------------
  async function setUser(user) {
    const changed = (user && user.id) !== (state.user && state.user.id);
    // Déconnexion (bouton, session expirée, autre onglet) : l'appareil est vidé.
    if (!user && state.user) wipeLocal();
    if (user && changed) claimDevice(user.id);
    state.user = user || null;
    if (!user) state.displayName = "";
    state.ready = true;
    emit();
    if (user && changed) await runSync(pull);
  }

  async function init() {
    if (!configured) {
      emit();
      return;
    }
    try {
      await getClient();
      client.auth.onAuthStateChange((event, session) => {
        if (event === "PASSWORD_RECOVERY") state.recovery = true;
        // Laisse le SDK terminer son traitement avant les requêtes.
        setTimeout(() => setUser(session ? session.user : null), 0);
      });
      const { data } = await client.auth.getSession();
      await setUser(data.session ? data.session.user : null);
    } catch (error) {
      console.error(error);
      state.ready = true;
      state.error = error.message;
      emit();
    }
  }

  // ---- Actions exposées à la page Compte -----------------------------------
  const redirectTo = () => new URL("compte.html", window.location.href).href;

  const api = {
    getState: () => ({ ...state }),
    async signUp({ email, password, displayName }) {
      const supabase = await getClient();
      const data = await check(
        supabase.auth.signUp({
          email,
          password,
          options: { data: { display_name: displayName }, emailRedirectTo: redirectTo() },
        }),
      );
      return { needsConfirmation: !data.session };
    },
    async signIn({ email, password }) {
      const supabase = await getClient();
      await check(supabase.auth.signInWithPassword({ email, password }));
    },
    async signOut() {
      const supabase = await getClient();
      await check(supabase.auth.signOut());
      await setUser(null);
    },
    async resetPassword(email) {
      const supabase = await getClient();
      await check(supabase.auth.resetPasswordForEmail(email, { redirectTo: redirectTo() }));
    },
    async updatePassword(password) {
      const supabase = await getClient();
      await check(supabase.auth.updateUser({ password }));
      state.recovery = false;
      emit();
    },
    async updateDisplayName(displayName) {
      await check(client.from("profiles").update({ display_name: displayName }).eq("id", state.user.id));
      state.displayName = displayName;
      emit();
    },
    syncNow: () => runSync(pull),
    async fetchHistory(limit = 10) {
      if (!state.user) return [];
      return check(
        client
          .from("performance_history")
          .select("recorded_at, bench_kg, squat_kg, deadlift_kg, five_km_seconds, ten_km_seconds, hyrox_seconds")
          .eq("user_id", state.user.id)
          .order("recorded_at", { ascending: false })
          .limit(limit),
      );
    },
    // Efface les données d'entraînement en ligne ; le compte reste actif.
    async deleteRemoteData() {
      const id = state.user.id;
      await Promise.all([
        check(client.from("performances").delete().eq("user_id", id)),
        check(client.from("performance_history").delete().eq("user_id", id)),
        check(client.from("hyrox_race_data").delete().eq("user_id", id)),
        ...Object.entries(EXTRA_TABLES).map(([kind, table]) =>
          guardExtra(kind, () => check(client.from(table).delete().eq("user_id", id))),
        ),
        check(
          client
            .from("profiles")
            .update({
              sex: null, age: null, weight_kg: null, height_cm: null, goal: null,
              experience: null, days_per_week: null, session_minutes: null,
              equipment: null, priority_muscle: "aucun", limitations: [],
            })
            .eq("id", id),
        ),
      ]);
    },
    formatRunTime: toRunTime,
    formatHyroxTime: toHyroxTime,
  };

  // ---- Bouton de compte dans l'en-tête -------------------------------------
  function renderHeader() {
    document.querySelectorAll("[data-account-link]").forEach((link) => {
      const label = link.querySelector("[data-account-label]");
      if (!label) return;
      if (state.user) {
        const name = state.displayName || state.user.email.split("@")[0];
        label.textContent = name.length > 16 ? `${name.slice(0, 15)}…` : name;
        link.dataset.state = state.syncing ? "syncing" : state.error ? "error" : "signed-in";
        link.setAttribute("aria-label", `Mon compte : connecté en tant que ${name}`);
      } else {
        label.textContent = configured ? "Connexion" : "Mon compte";
        link.dataset.state = "signed-out";
        link.removeAttribute("aria-label");
      }
    });
  }
  window.addEventListener("luxafit:accountchange", renderHeader);

  window.LuxaAccount = Object.freeze(api);
  renderHeader();
  init();
})();
