// Compte utilisateur (Supabase Auth) et synchronisation des données.
//
// Chaque module lit et écrit dans le localStorage ; l'espace d'entraînement
// (Dashboard, programmes) est réservé aux membres connectés (account-gate.js).
// Quand l'utilisateur est connecté, ce fichier :
//   - récupère ses données en ligne et les écrit dans le localStorage
//     (puis prévient les pages via un événement « storage ») ;
//   - envoie chaque modification locale vers Supabase.
// À la déconnexion, toutes les données d'entraînement sont effacées de
// l'appareil : elles restent dans le compte. Ce qui n'a pas encore été envoyé
// est d'abord synchronisé (bouton) ou gardé pour ce compte (session expirée).
(() => {
  // Tolère une URL collée sans « https:// » ou avec une barre finale.
  const RAW_CONFIG = window.LUXA_SUPABASE_CONFIG || {};
  const rawUrl = String(RAW_CONFIG.url || "").trim().replace(/\/+$/, "");
  const CONFIG = {
    url: rawUrl && !/^https?:\/\//i.test(rawUrl) ? `https://${rawUrl}` : rawUrl,
    anonKey: String(RAW_CONFIG.anonKey || "").trim(),
  };
  // Version figée et vérifiée par le navigateur. Pour la changer : mettre à jour
  // l'URL et l'empreinte (openssl dgst -sha384 -binary supabase.js | openssl base64 -A).
  const SDK_URL = "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.120.0/dist/umd/supabase.js";
  const SDK_INTEGRITY = "sha384-52qrr4g2otI6DO3GY9aVkrMvpcIQmZsUFXzMF3SqV/x7cWDxfdXmNBaNj1lio1MV";
  const KEYS = {
    profile: "luxa-fit-profile-v1",
    performance: "luxa-fit-performance-v1",
    hyrox: "luxa-fit-hyrox-race-v1",
    hyroxTarget: "luxa-fit-hyrox-target-v1",
    goals: "luxa-fit-goals-v1",
    log: "luxa-fit-training-log-v1",
    nutrition: "luxa-fit-nutrition-v1",
    meta: "luxa-fit-sync-meta-v1",
    // Copie du journal, pour réparer l'écriture d'un onglet resté sur une
    // ancienne version du site.
    safe: "luxa-fit-training-safe-v1",
    rankings: "luxa-fit-rankings-v1",
  };
  // Séance en cours du mode séance (js/session-mode.js), dans sessionStorage.
  const SESSION_DRAFT = "luxa-session-draft";
  // Même valeur que FORMAT dans js/training-log.js.
  const LOG_FORMAT = 6;
  // Version du site, la même que dans /version.json : l'augmenter dans les deux
  // fichiers à chaque mise en ligne. Envoyée avec chaque requête (en-tête
  // x-luxa-client) : la base refuse les écritures d'une version trop ancienne.
  const APP_VERSION = 131;
  // Message du refus de la base (déclencheur require_current_client).
  const OUTDATED = "luxa-client-outdated";
  // Tables ajoutées par supabase/migrations/20261207000000_goals_training_log.sql
  // (objectifs, journal) et 20261209000000_nutrition.sql (nutrition).
  const EXTRA_TABLES = { goals: "training_goals", log: "training_log", nutrition: "nutrition" };
  const EXTRA_MIGRATIONS = {
    goals: ["Objectifs et séances non synchronisés", "20261207000000_goals_training_log.sql"],
    log: ["Objectifs et séances non synchronisés", "20261207000000_goals_training_log.sql"],
    nutrition: ["Nutrition non synchronisée", "20261209000000_nutrition.sql"],
  };
  const warnedMigrations = new Set();
  // Types synchronisés et leur nom dans les messages.
  const KIND_LABELS = {
    profile: "profil",
    performance: "performances",
    hyrox: "temps HYROX",
    goals: "objectifs",
    log: "séances et programmes",
    nutrition: "nutrition",
    rankings: "classements",
  };
  const KINDS = Object.keys(KIND_LABELS);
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
    // Arrivée par le lien de confirmation de l'inscription (lu avant que le SDK
    // ne retire ces paramètres de l'adresse).
    justConfirmed: /[#&]type=signup(&|$)/.test(window.location.hash),
    completeness: null,
    // Noms des données de l'appareil pas encore enregistrées dans le compte.
    unsynced: [],
    // Une version plus récente du site existe (ou la base refuse celle-ci).
    outdated: false,
    // Classements : la dernière demande de calcul au serveur n'a pas abouti.
    validationFailed: false,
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
    // La base ne garde pas l'ordre des clés : même contenu = rien à prévenir.
    if (same(readJson(key), value)) return;
    localStorage.setItem(key, serialized);
    if (key === KEYS.log) saveSafeLog();
    window.dispatchEvent(
      new StorageEvent("storage", { key, oldValue: previous, newValue: serialized, storageArea: localStorage }),
    );
  }

  // Texte identique pour deux valeurs égales, quel que soit l'ordre des clés.
  const stable = (value) =>
    JSON.stringify(value, (_, entry) =>
      isPlain(entry) ? Object.fromEntries(Object.keys(entry).sort().map((key) => [key, entry[key]])) : entry,
    );
  const isPlain = (value) => Boolean(value) && typeof value === "object" && !Array.isArray(value);
  const same = (a, b) => stable(a) === stable(b);

  // Suivi de la synchronisation, par type :
  //   meta[kind]        date de la dernière modification locale
  //   meta.dirty[kind]  modification locale pas encore enregistrée dans le compte
  //   meta.synced[kind] updated_at du serveur à la dernière synchronisation
  //   meta.base[kind]   contenu à ce moment-là, pour fusionner deux appareils
  //                     et reconnaître une ligne réécrite sans changement utile
  function updateMeta(change) {
    const meta = readJson(KEYS.meta) || {};
    ["dirty", "synced", "base"].forEach((part) => {
      if (!isPlain(meta[part])) meta[part] = {};
    });
    change(meta);
    localStorage.setItem(KEYS.meta, JSON.stringify(meta));
  }
  function touchMeta(kind) {
    updateMeta((meta) => {
      meta[kind] = new Date().toISOString();
      meta.dirty[kind] = true;
    });
  }
  const isDirty = (kind) => readJson(KEYS.meta)?.dirty?.[kind] === true;
  // Le compte contient maintenant `data`. Une modification faite pendant
  // l'envoi reste à envoyer.
  function markSynced(kind, updatedAt, data) {
    updateMeta((meta) => {
      if (same(readJson(KEYS[kind]), data)) delete meta.dirty[kind];
      meta.synced[kind] = updatedAt;
      meta.base[kind] = kind === "log" ? logBase(data) : data;
    });
  }
  const unsyncedKinds = () => KINDS.filter((kind) => isDirty(kind) && localStorage.getItem(KEYS[kind]) !== null);

  // Efface toutes les données d'entraînement de l'appareil, puis prévient les
  // pages (clé null : « tout a changé », comme localStorage.clear()).
  // keepUnsynced : session perdue sans l'avoir demandé ; ce qui n'est pas dans le
  // compte reste sur l'appareil, pour ce compte seulement (claimDevice).
  function wipeLocal({ keepUnsynced = false } = {}) {
    pending.forEach((timer) => clearTimeout(timer));
    pending.clear();
    const kept = keepUnsynced ? unsyncedKinds().map((kind) => KEYS[kind]) : [];
    if (kept.length) kept.push(KEYS.meta);
    if (kept.includes(KEYS.log)) kept.push(KEYS.safe);
    Object.values(KEYS).filter((key) => !kept.includes(key)).forEach((key) => {
      try {
        localStorage.removeItem(key);
      } catch {
        /* stockage inaccessible : rien à effacer */
      }
    });
    // Effacée ici, car session-mode.js n'est chargé que par les programmes.
    try {
      sessionStorage.removeItem(SESSION_DRAFT);
    } catch {
      /* stockage inaccessible : rien à effacer */
    }
    window.dispatchEvent(new StorageEvent("storage", { key: null, storageArea: localStorage }));
  }

  // Efface de l'appareil certains types seulement, avec leurs repères.
  function wipeKinds(kinds) {
    if (!kinds.length) return;
    kinds.forEach((kind) => localStorage.removeItem(KEYS[kind]));
    if (kinds.includes("log")) {
      localStorage.removeItem(KEYS.safe);
      sessionStorage.removeItem(SESSION_DRAFT);
    }
    updateMeta((meta) =>
      kinds.forEach((kind) => [meta, meta.dirty, meta.synced, meta.base].forEach((part) => delete part[kind])),
    );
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
    // Un ancien onglet vide l'appareil sans connaître la copie des classements :
    // elle porte donc son propre `owner`.
    if (readJson(KEYS.rankings)?.owner !== userId) localStorage.removeItem(KEYS.rankings);
  }

  // Le pseudo est gardé sur l'appareil, à côté de `owner` : sans lui, chaque page
  // montrerait le début de l'e-mail en attendant la réponse du compte.
  function rememberName(displayName) {
    state.displayName = displayName;
    updateMeta((meta) => {
      meta.displayName = displayName;
    });
  }
  const knownName = () => {
    const name = readJson(KEYS.meta)?.displayName;
    return typeof name === "string" ? name : "";
  };

  function localIsNewer(kind, remoteUpdatedAt) {
    const meta = readJson(KEYS.meta) || {};
    return Boolean(meta[kind] && remoteUpdatedAt && new Date(meta[kind]) > new Date(remoteUpdatedAt));
  }

  // ---- Fusion de deux appareils ----------------------------------------------
  // Chaque valeur est comparée à la dernière version synchronisée (base) : seul
  // le côté qui a changé compte. Les deux ont changé : l'appareil utilisé gagne.
  const pick = (base, local, remote) => (same(local, base) ? remote : local);
  function mergeKeys(base, local, remote) {
    const [b, l, r] = [base, local, remote].map((value) => (isPlain(value) ? value : {}));
    const merged = [...new Set([...Object.keys(l), ...Object.keys(r)])].map((key) => [key, pick(b[key], l[key], r[key])]);
    // undefined : supprimé par le côté qui a changé.
    return Object.fromEntries(merged.filter(([, value]) => value !== undefined));
  }
  const byKey = (list, key) =>
    Object.fromEntries((Array.isArray(list) ? list : []).filter((entry) => typeof entry?.[key] === "string").map((entry) => [entry[key], entry]));
  const byDate = (entries) => entries.sort((a, b) => String(a.date).localeCompare(String(b.date)));
  // Le calendrier (agenda) est recalculé par chaque page : il ne compte pas
  // comme une modification du programme.
  const withoutAgenda = (programs) =>
    Object.fromEntries(Object.entries(isPlain(programs) ? programs : {}).map(([name, program]) => [name, { ...program, agenda: undefined }]));
  // Version d'une séance : sa date, et son nombre de corrections (`rev`).
  const sessionVersion = ({ date, rev }) => (rev ? `${date}#${rev}` : date);
  const isNewer = (a, b) => (a.date === b.date ? (a.rev ?? 0) > (b.rev ?? 0) : a.date > b.date);
  // Listes du journal dont chaque entrée ne change jamais : records datés,
  // programmes terminés et indicateurs physiologiques.
  // Format 3 (refonte, R-0 § 5.1) : évaluations et douleurs ; douleurs
  // résolues et réponses du membre. Format 4 : kilomètres par semaine.
  // Format 6 : historique des courses HYROX.
  const LOG_LISTS = ["records", "past", "vitals", "assessments", "pains", "weeklyKm", "hyroxRaces"];
  const LOG_MAPS = ["declined", "open", "painsResolved", "acks"];
  // Réunit deux listes : une entrée absente d'un côté mais déjà synchronisée y
  // a été retirée.
  function mergeList(base, local, remote) {
    const [mine, theirs] = [byKey(local, "id"), byKey(remote, "id")];
    const known = new Set(Array.isArray(base) ? base : []);
    return Object.keys({ ...theirs, ...mine }).flatMap((id) => {
      if (mine[id] && theirs[id]) return [mine[id]];
      return known.has(id) ? [] : [mine[id] || theirs[id]];
    });
  }
  // Du journal, la base ne garde que la version de chaque séance (place limitée).
  const logBase = (data) => ({
    ...Object.fromEntries(LOG_LISTS.map((name) => [name, Object.keys(byKey(data?.[name], "id"))])),
    ...Object.fromEntries(LOG_MAPS.map((name) => [name, data?.[name] || {}])),
    sessions: Object.fromEntries(Object.entries(byKey(data?.sessions, "id")).map(([id, session]) => [id, sessionVersion(session)])),
    starts: data?.starts || {},
    programs: withoutAgenda(data?.programs),
  });
  // ---- Onglets restés sur une ancienne version du site ------------------------
  // Leur code réécrit tout le journal sans la marque de format et sans les
  // champs qu'il ne connaît pas. `target`, écrit ainsi, les reprend de
  // `source`, qui a la marque. Ce que l'ancien onglet a ajouté ou corrigé est
  // gardé ; un champ absent n'y vaut jamais une suppression.
  function restoreLog(target, source) {
    if (!isPlain(target) || !isPlain(source) || target.format || !source.format) return target;
    const known = byKey(source.sessions, "id");
    const sessions = (Array.isArray(target.sessions) ? target.sessions : []).map((session) => {
      const full = known[session?.id];
      if (!full) return session;
      if (sessionVersion(full) === sessionVersion(session)) return full;
      const { rpe, measures, startedAt } = full;
      return { ...JSON.parse(JSON.stringify({ rpe, measures, startedAt })), ...session };
    });
    const programs = Object.fromEntries(
      Object.entries(isPlain(target.programs) ? target.programs : {}).map(([name, program]) => {
        const full = source.programs?.[name];
        if (!full || full.since !== program?.since) return [name, program];
        const { progress, config } = full;
        return [name, { ...JSON.parse(JSON.stringify({ progress, config })), ...program }];
      }),
    );
    const extras = [
      ...LOG_LISTS.map((name) => [name, mergeList([], target[name], source[name])]),
      ...LOG_MAPS.map((name) => [name, { ...source[name], ...target[name] }]),
    ].filter(([, value]) => Object.keys(value).length);
    const restored = Object.fromEntries(extras);
    // Programmes passés gardés par l'ancien onglet : motif et auteur de leur
    // clôture repris (format 3).
    if (restored.past) {
      const closures = byKey(source.past, "id");
      restored.past = restored.past.map((entry) => {
        const { reason, closedBy } = closures[entry.id] ?? {};
        return { ...JSON.parse(JSON.stringify({ reason, closedBy })), ...entry };
      });
    }
    return { ...target, format: source.format, sessions, programs, ...restored };
  }
  // Copie de sécurité, mise à jour à chaque écriture du journal par le site à
  // jour. Sans place dans le navigateur, on s'en passe : le journal suffit.
  function saveSafeLog() {
    const data = readJson(KEYS.log);
    const owner = readJson(KEYS.meta)?.owner;
    if (!owner || !data?.format) return;
    try {
      localStorage.setItem(KEYS.safe, JSON.stringify({ owner, data }));
    } catch {
      localStorage.removeItem(KEYS.safe);
    }
  }
  // Répare le journal de cet appareil s'il a été réécrit par un ancien onglet.
  function repairLog() {
    const safe = readJson(KEYS.safe);
    const local = readJson(KEYS.log);
    if (!safe || !local || local.format || safe.owner !== readJson(KEYS.meta)?.owner) return;
    const repaired = restoreLog(local, safe.data);
    if (repaired === local) return;
    writeLocal(KEYS.log, repaired);
    schedule("log");
  }

  function mergeLog(base, local, remote) {
    const before = base?.sessions || {};
    const mine = byKey(local.sessions, "id");
    const theirs = byKey(remote.sessions, "id");
    const sessions = Object.keys({ ...theirs, ...mine }).flatMap((id) => {
      const [a, b] = [mine[id], theirs[id]];
      // Des deux côtés : la dernière validée. D'un seul côté : nouvelle (ou
      // revalidée) ; sinon elle a été annulée sur l'autre appareil.
      if (a && b) return [isNewer(b, a) ? b : a];
      return sessionVersion(a || b) === before[id] ? [] : [a || b];
    });
    const programs = mergePrograms(base?.programs, withoutAgenda(local.programs), withoutAgenda(remote.programs));
    const extras = [
      ...LOG_LISTS.map((name) => [name, mergeList(base?.[name], local[name], remote[name])]),
      ...LOG_MAPS.map((name) => [name, mergeKeys(base?.[name], local[name], remote[name])]),
    ].filter(([, value]) => Object.keys(value).length);
    return {
      ...Object.fromEntries(extras),
      ...(local.format || remote.format ? { format: Math.max(local.format || 0, remote.format || 0) } : {}),
      sessions: byDate(sessions),
      starts: mergeKeys(base?.starts, local.starts, remote.starts),
      programs: Object.fromEntries(
        Object.entries(programs).map(([name, program]) => [name, { ...program, agenda: (local.programs?.[name] ?? remote.programs?.[name])?.agenda }]),
      ),
    };
  }
  // Programmes validés, champ par champ (R-0 § 5.2) : un appareil resté sur
  // une version antérieure ne fait plus perdre ce qu'il ne connaît pas (config).
  // Même validation (`since`) des deux côtés : réglages et config clé par clé,
  // semaines allégées réunies, le reste au côté qui a changé (l'appareil
  // utilisé si les deux). Validations différentes : deux programmes distincts,
  // le côté qui a changé gagne ; les séances de l'autre restent dans le journal.
  function mergePrograms(base, local, remote) {
    const [b, l, r] = [base, local, remote].map((value) => (isPlain(value) ? value : {}));
    const merged = [...new Set([...Object.keys(l), ...Object.keys(r)])].map((name) => {
      const [before, mine, theirs] = [b[name], l[name], r[name]];
      if (!isPlain(mine) || !isPlain(theirs) || mine.since !== theirs.since) return [name, pick(before, mine, theirs)];
      const old = isPlain(before) && before.since === mine.since ? before : {};
      const field = (key) => pick(old[key], mine[key], theirs[key]);
      const config = mergeKeys(old.config, mine.config, theirs.config);
      const light = [...new Set([...(mine.light ?? []), ...(theirs.light ?? [])])];
      const program = {
        since: mine.since,
        settings: mergeKeys(old.settings, mine.settings, theirs.settings),
        ...(Object.keys(config).length ? { config } : {}),
        ...(light.length ? { light } : {}),
        reviewed: field("reviewed"),
        progress: field("progress"),
      };
      return [name, JSON.parse(JSON.stringify(program))];
    });
    return Object.fromEntries(merged.filter(([, value]) => value !== undefined));
  }
  // Programmes d'entraînement actifs d'un journal (un seul permis depuis la refonte).
  const TRAINING = ["physique", "sbd", "running", "hyrox", "hybrid"];
  const trainingCount = (data) => Object.keys(isPlain(data?.programs) ? data.programs : {}).filter((name) => TRAINING.includes(name)).length;

  function mergeNutrition(base, local, remote) {
    const weighIns = (data) => byKey(data?.weighIns, "date");
    const merged = {
      ...mergeKeys(base, local, remote),
      swaps: mergeKeys(base?.swaps, local.swaps, remote.swaps),
      weighIns: byDate(Object.values(mergeKeys(weighIns(base), weighIns(local), weighIns(remote)))),
    };
    // Allergies changées des deux côtés : par prudence, on garde les deux listes.
    const [before, mine, theirs] = [base, local, remote].map((data) => data?.allergens || []);
    if (!same(mine, before) && !same(theirs, before)) merged.allergens = [...new Set([...mine, ...theirs])];
    return merged;
  }
  const MERGES = { goals: mergeKeys, log: mergeLog, nutrition: mergeNutrition };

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
  // La date de naissance n'est envoyée que si elle existe : un profil d'avant
  // cette question n'efface jamais celle du compte. L'âge reste envoyé, pour un
  // appareil resté sur une version antérieure du site.
  const profileToRow = (profile) => ({
    sex: profile.sex,
    ...(profile.birthDate ? { birth_date: profile.birthDate } : {}),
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
  // Date absente du compte (migration pas encore exécutée) : celle de
  // l'appareil est gardée.
  const rowToProfile = (row, local) => {
    if (!row || !row.goal) return null;
    const birthDate = row.birth_date || local?.birthDate;
    return {
      sex: row.sex,
      ...(birthDate ? { birthDate } : {}),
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
    };
  };

  const performanceToRow = (data) => {
    const row = {
      bench_kg: Number(data.bench),
      squat_kg: Number(data.squat),
      deadlift_kg: Number(data.deadlift),
      five_km_seconds: toSeconds(data.fiveKm),
      ten_km_seconds: toSeconds(data.tenKm),
      hyrox_seconds: toSeconds(data.hyrox),
    };
    // Pas encore renseignée : null.
    return Object.fromEntries(Object.entries(row).map(([column, value]) => [column, value > 0 ? value : null]));
  };
  // Colonnes ajoutées par une migration. Absentes du serveur, les valeurs de
  // l'appareil sont conservées.
  const ADDED_COLUMNS = [
    {
      label: "Semi et marathon non synchronisés",
      file: "20261207010000_half_marathon_marathon.sql",
      columns: [
        ["halfMarathon", "half_marathon_seconds"],
        ["marathon", "marathon_seconds"],
      ],
      toRow: toSeconds,
      toLocal: toHyroxTime,
      available: true,
    },
    {
      label: "Test de 12 minutes non synchronisé",
      file: "20261213010000_run_test.sql",
      columns: [["runTest", "run_test_meters"]],
      toRow: Number,
      toLocal: Number,
      available: true,
    },
  ];
  const rowToPerformance = (row, local) => {
    if (!row) return null;
    const read = (value, convert) => (value ? convert(value) : "");
    const data = {
      bench: read(row.bench_kg, Number),
      squat: read(row.squat_kg, Number),
      deadlift: read(row.deadlift_kg, Number),
      fiveKm: read(row.five_km_seconds, toRunTime),
      tenKm: read(row.ten_km_seconds, toRunTime),
      hyrox: read(row.hyrox_seconds, toHyroxTime),
    };
    ADDED_COLUMNS.forEach(({ columns, toLocal }) =>
      columns.forEach(([key, column]) => {
        if (column in row) data[key] = read(row[column], toLocal);
        else data[key] = (local && local[key]) || "";
      }),
    );
    return Object.values(data).some(Boolean) ? data : null;
  };

  // ---- Client Supabase -----------------------------------------------------
  function loadSdk() {
    if (window.supabase && window.supabase.createClient) return Promise.resolve();
    return new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = SDK_URL;
      script.integrity = SDK_INTEGRITY;
      script.crossOrigin = "anonymous";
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
          global: { headers: { "x-luxa-client": String(APP_VERSION) } },
        });
        return client;
      });
      // SDK non chargé (hors ligne) : un nouvel essai reste possible.
      clientPromise.catch(() => (clientPromise = null));
    }
    return clientPromise;
  }

  async function check(promise) {
    const { data, error } = await promise;
    if (error) throw error;
    return data;
  }

  // ---- Synchronisation -----------------------------------------------------
  const TABLES = { profile: "profiles", performance: "performances", hyrox: "hyrox_race_data", ...EXTRA_TABLES };
  // Écriture conditionnelle. La ligne lue n'est remplacée que si elle n'a pas
  // changé depuis : même updated_at, comparé tel que le serveur l'a envoyé
  // (jamais converti en Date, qui perdrait les microsecondes). Le déclencheur
  // set_updated_at lui donne now() à chaque modification. Aucune ligne lue :
  // création, refusée (23505) si un autre appareil l'a créée entre-temps.
  // Dans les deux cas, rien n'est écrit et l'erreur CONFLICT relance la lecture.
  const CONFLICT = "luxa-sync-conflict";
  const conflict = (expected) =>
    Object.assign(new Error("le compte a été modifié sur un autre appareil pendant l'envoi"), { code: CONFLICT, expected });
  async function save(kind, row, expected) {
    const key = kind === "profile" ? "id" : "user_id";
    if (!expected) {
      const { data, error } = await client.from(TABLES[kind]).insert(row).select("updated_at").maybeSingle();
      if (error?.code === "23505") throw conflict(null);
      if (error) throw error;
      return data;
    }
    const saved = await check(
      client.from(TABLES[kind]).update(row).eq(key, row[key]).eq("updated_at", expected).select("updated_at").maybeSingle(),
    );
    if (!saved) throw conflict(expected);
    return saved;
  }
  // Envoi d'un type : renvoie updated_at, ou null si le compte n'a pas tout reçu.
  // `expected` : updated_at de la ligne lue (null si elle n'existe pas).
  const PUSHES = {
    profile: pushProfile,
    performance: pushPerformance,
    hyrox: async (data, expected) => (await save("hyrox", { user_id: state.user.id, data }, expected))?.updated_at,
  };
  Object.keys(EXTRA_TABLES).forEach((kind) => {
    PUSHES[kind] = async (data, expected) => (await save(kind, { user_id: state.user.id, data }, expected))?.updated_at;
  });

  // Un envoi refusé parce que le compte a changé entre-temps est repris depuis
  // la lecture : nouvelle fusion (ou nouveau départage), puis nouvel envoi.
  // Après 3 tentatives, les données restent sur l'appareil, à envoyer.
  const ATTEMPTS = 3;
  async function syncKind(kind) {
    let refused = null;
    for (let attempt = 1; ; attempt += 1) {
      try {
        return await syncOnce(kind, refused);
      } catch (error) {
        if (error?.code !== CONFLICT) throw error;
        if (attempt >= ATTEMPTS)
          throw Object.assign(
            new Error(`${KIND_LABELS[kind]} : le compte a changé pendant chaque envoi, nouvel essai à la prochaine synchronisation`),
            { code: CONFLICT },
          );
        refused = error.expected;
      }
    }
  }

  // Synchronise un type de données : lit le compte, garde le plus récent (ou
  // fusionne objectifs, journal et nutrition modifiés sur deux appareils), puis
  // envoie ce qui manque au compte.
  // `refused` : updated_at d'une écriture conditionnelle qui n'a rien modifié.
  async function syncOnce(kind, refused) {
    const id = state.user.id;
    const row = await check(
      client.from(TABLES[kind]).select("*").eq(kind === "profile" ? "id" : "user_id", id).maybeSingle(),
    );
    // Déconnexion ou changement de compte pendant la requête.
    if (state.user?.id !== id) return;
    // La ligne n'a pas changé, et pourtant l'écriture n'a rien modifié : le
    // serveur la refuse (droits). Pas de nouvel essai.
    if (refused && row?.updated_at === refused) throw new Error("le serveur a refusé l'enregistrement");
    if (kind === "profile") rememberName(row?.display_name || "");
    if (kind === "log") repairLog();
    let local = readJson(KEYS[kind]);
    // Homme ou femme ne se change plus : celui du compte l'emporte toujours.
    if (kind === "profile" && isPlain(local) && ["homme", "femme"].includes(row?.sex) && local.sex !== row.sex) {
      local = { ...local, sex: row.sex };
      writeLocal(KEYS.profile, local);
    }
    let remote =
      kind === "profile" ? rowToProfile(row, local) : kind === "performance" ? rowToPerformance(row, local) : (row?.data ?? null);
    if (kind === "log" && remote) {
      // Compte écrit par une version plus récente du site : ne rien écraser.
      if (remote.format > LOG_FORMAT) throw new Error("une nouvelle version du site est en ligne, recharge la page");
      // Compte ou appareil réécrit par un ancien onglet : l'autre le complète.
      const restored = restoreLog(remote, local);
      const completed = restoreLog(local, remote);
      if (completed !== local) {
        writeLocal(KEYS.log, completed);
        local = completed;
      }
      if (restored !== remote) {
        remote = restored;
        // Le compte doit retrouver ces champs, même sans modification ici.
        if (!isDirty(kind)) updateMeta((entry) => (entry.dirty[kind] = true));
      }
    }
    const meta = readJson(KEYS.meta) || {};
    const known = meta.synced?.[kind];
    // Déjà synchronisées, ces données ont disparu du compte (ligne supprimée,
    // profil vidé) : « Effacer mes données en ligne » sur un autre appareil.
    // Elles ne sont jamais renvoyées d'ici ; l'appareil les garde, signalées.
    if (!remote && known && (!row || row.updated_at !== known)) {
      if (!isPlain(local)) {
        updateMeta((entry) => {
          delete entry.synced[kind];
          delete entry.base[kind];
          delete entry.dirty[kind];
        });
        return;
      }
      if (!isDirty(kind)) updateMeta((entry) => (entry.dirty[kind] = true));
      throw new Error(
        `${KIND_LABELS[kind]} : effacé du compte depuis un autre appareil, la copie de cet appareil n'a pas été renvoyée`,
      );
    }
    let data = local;
    if (remote) {
      // Profil, performances et temps HYROX ne se fusionnent pas : une ligne
      // réécrite avec le même contenu (pseudo changé, même saisie) n'est pas une
      // modification concurrente et ne remplace pas celle de cet appareil.
      const sameContent = !MERGES[kind] && meta.base?.[kind] && same(meta.base[kind], remote);
      const unchanged = known === row.updated_at || sameContent;
      const localWins = local && (isDirty(kind) && unchanged ? true : known && !isDirty(kind) ? false : localIsNewer(kind, row.updated_at));
      if (local && isDirty(kind) && !unchanged && MERGES[kind]) {
        // Modifié ici et ailleurs. Sans base (ancien appareil), tout est gardé.
        data = MERGES[kind](meta.base?.[kind], local, remote);
        writeLocal(KEYS[kind], data);
        // Le compte contient déjà le résultat : rien à envoyer.
        if (same(data, row.data)) {
          markSynced(kind, row.updated_at, data);
          return;
        }
      } else if (!localWins) {
        if (!local || !unchanged) writeLocal(KEYS[kind], remote);
        // Date de naissance connue d'ici seulement : elle reste à envoyer.
        if (kind !== "profile" || !remote.birthDate || row.birth_date) {
          markSynced(kind, row.updated_at, remote);
          return;
        }
        data = remote;
      }
    }
    if (!isPlain(data)) return;
    // Données jamais envoyées : elles restent signalées tant que l'envoi échoue.
    if (!isDirty(kind)) updateMeta((entry) => (entry.dirty[kind] = true));
    // Un programme d'entraînement de plus que le compte, et plus d'un en tout
    // (deux appareils hors ligne, ou ancien onglet) : rien n'est envoyé ni
    // clôturé d'office. Le membre en garde un sur sa page (R-0 § 5.4). Sans
    // journal dans le compte, rien à comparer : un couple d'avant la règle part.
    if (kind === "log" && remote && trainingCount(data) > 1 && trainingCount(data) > trainingCount(remote)) {
      throw new Error("deux programmes d'entraînement sont en cours, termine ou abandonne l'un des deux sur sa page");
    }
    const updatedAt = await PUSHES[kind](data, row?.updated_at ?? null);
    if (updatedAt && state.user?.id === id) markSynced(kind, updatedAt, data);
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
      // Absentes du compte : signalées, et jamais effacées sans prévenir.
      updateMeta((meta) => (meta.dirty[kind] = true));
      const [label, file] = EXTRA_MIGRATIONS[kind];
      if (warnedMigrations.has(file)) return;
      warnedMigrations.add(file);
      console.warn(`${label} : exécute supabase/migrations/${file} dans Supabase.`);
    }
  }

  // Écrit le profil ; sans la colonne birth_date (migration pas encore
  // exécutée), le reste est écrit quand même.
  let birthDateColumn = true;
  async function writeProfile({ birth_date, ...row }, write) {
    if (!birthDateColumn || birth_date === undefined) return write(row);
    try {
      return await write({ ...row, birth_date });
    } catch (error) {
      const text = `${error?.code} ${error?.message}`;
      if (!/PGRST204|42703/.test(text) || !text.includes("birth_date")) throw error;
      birthDateColumn = false;
      console.warn("Date de naissance non synchronisée : exécute supabase/migrations/20261222000000_birth_date.sql dans Supabase.");
      return write(row);
    }
  }
  async function pushProfile(profile, expected) {
    // Création si le déclencheur d'inscription ne l'a pas faite (expected null).
    try {
      const saved = await writeProfile(profileToRow(profile), (row) => save("profile", { id: state.user.id, ...row }, expected));
      return birthDateColumn || !profile.birthDate ? saved?.updated_at : null;
    } catch (error) {
      // Objectif « Augmenter mes performances » ou douleur « Tendon d'Achille »
      // pas encore acceptés par la base : le profil reste sur l'appareil, sans
      // bloquer le reste.
      const isRefused = (constraint) => String(error?.message).includes(constraint);
      const migration =
        profile.limitations.includes("achille") && isRefused("profiles_limitations_")
          ? "20261223200000_achilles_limitation.sql"
          : profile.goal === "performance" && /23514|profiles_goal_check/.test(`${error?.code} ${error?.message}`)
            ? "20261212000000_goal_performance.sql"
            : null;
      if (!migration) throw error;
      console.warn(`Profil non synchronisé : exécute supabase/migrations/${migration} dans Supabase.`);
      return null;
    }
  }
  async function pushPerformance(data, expected) {
    try {
      return await sendPerformance(data, expected);
    } catch (error) {
      // Performances incomplètes pas encore acceptées par la base : elles
      // restent sur l'appareil, sans bloquer le reste.
      if (error?.code !== "23502") throw error;
      console.warn("Performances non synchronisées : exécute supabase/migrations/20261213000000_optional_performances.sql dans Supabase.");
      return null;
    }
  }
  async function sendPerformance(data, expected) {
    const row = { user_id: state.user.id, ...performanceToRow(data) };
    let complete = true;
    ADDED_COLUMNS.forEach(({ columns, toRow, available }) =>
      columns.forEach(([key, column]) => {
        const value = toRow(data[key]) || null;
        if (available) row[column] = value;
        else if (value) complete = false;
      }),
    );
    try {
      const saved = await save("performance", row, expected);
      return complete ? saved?.updated_at : null;
    } catch (error) {
      const text = `${(error && error.code) || ""} ${(error && error.message) || ""}`;
      const group = /PGRST204|42703/.test(text) && ADDED_COLUMNS.find(({ available, columns }) => available && columns.some(([, column]) => text.includes(column)));
      if (!group) throw error;
      // Colonnes pas encore créées : on envoie le reste, ces valeurs restent
      // sur l'appareil.
      group.available = false;
      console.warn(`${group.label} : exécute supabase/migrations/${group.file} dans Supabase.`);
      return sendPerformance(data, expected);
    }
  }

  // ---- Classements -----------------------------------------------------------
  // Trois tables en ajout seul : une ligne reçue par le compte ne change plus,
  // donc aucune fusion ni conflit. Le membre envoie des performances et des
  // choix ; seul le serveur calcule et écrit les résultats. Repères des lignes :
  // js/ranking-store.js. Règles : docs/superpowers/specs/2026-12-21-classements/
  // k2/database.md, section 9, et k5b/README.md.
  const RANKING_FORMAT = 1; // même valeur que FORMAT dans js/ranking-store.js
  const RANKING_COLUMNS = {
    performances: [
      "id", "discipline", "event", "category", "performed_on", "age", "body_weight_kg", "load_kg",
      "seconds", "context", "division", "conditions", "proof", "noted_at",
    ],
    choices: ["id", "kind", "discipline", "performance_id", "value", "noted_at"],
  };
  const RANKING_PAGE = 1000; // plafond habituel de l'API Supabase
  // Âge et poids sont des données de santé : le calcul reste dans l'Union
  // européenne. Les fonctions Supabase n'existent pas dans la région de la base
  // (eu-north-1) ; sans région, elles s'exécutent au plus près du membre.
  const RANKING_REGION = "eu-central-1";
  const RANKING_CALLS = 50;
  const RANKING_FULL = "PT413"; // limite de lignes par membre atteinte (base)

  // Copie du membre connecté, ou copie vide.
  function rankingCopy() {
    const copy = readJson(KEYS.rankings);
    const own = isPlain(copy) && copy.owner === state.user.id ? copy : { format: RANKING_FORMAT, owner: state.user.id };
    if (own.format > RANKING_FORMAT) throw new Error("classements : une nouvelle version du site est en ligne, recharge la page");
    const rows = (part) => (Array.isArray(own[part]) ? own[part] : []);
    return { ...own, performances: rows("performances"), choices: rows("choices"), results: rows("results") };
  }
  const rankingRows = ({ performances, choices }) => [...performances, ...choices].filter(isPlain);
  const isWaiting = (row) => isPlain(row) && !row.recorded_at;

  // Le type reste « à envoyer » tant qu'une ligne n'a pas atteint le compte.
  function markRankings() {
    const waiting = rankingRows(rankingCopy()).some(isWaiting);
    updateMeta((meta) => {
      if (waiting) meta.dirty.rankings = true;
      else delete meta.dirty.rankings;
    });
  }
  // La copie est relue juste avant d'être écrite : le membre a pu y ajouter une
  // ligne pendant une requête.
  function updateRankings(change) {
    const copy = rankingCopy();
    change(copy);
    if (rankingRows(copy).length || copy.results.length || localStorage.getItem(KEYS.rankings) !== null) writeLocal(KEYS.rankings, copy);
    markRankings();
  }
  // Remplace chaque ligne par celle du compte. `received` : identifiants que le
  // compte avait déjà confirmés avant cette lecture complète ; ceux qui n'y sont
  // plus ont été effacés depuis un autre appareil.
  function mergeRankingRows(local, remote, received = new Set()) {
    const byId = new Map(remote.map((row) => [row.id, row]));
    const known = new Set(local.map((row) => row?.id));
    return [
      ...local.map((row) => byId.get(row?.id) ?? (received.has(row?.id) ? { ...row, erased: true } : row)),
      ...[...byId.values()].filter((row) => !known.has(row.id)),
    ];
  }

  // Attend une requête ; abandonne si le membre a changé entre-temps.
  const MEMBER_LEFT = "luxa-member-left";
  async function whileMember(id, request) {
    const result = await request;
    if (state.user?.id !== id) throw Object.assign(new Error("le membre a changé"), { code: MEMBER_LEFT });
    if (result.error) throw result.error;
    return result;
  }
  async function readRankingTable(id, part) {
    const rows = [];
    for (;;) {
      let query = client.from(`ranking_${part}`).select("*", { count: "exact" }).eq("user_id", id);
      (part === "results" ? ["discipline", "position"] : ["id"]).forEach((column) => (query = query.order(column)));
      const { data, count } = await whileMember(id, query.range(rows.length, rows.length + RANKING_PAGE - 1));
      rows.push(...data);
      if (rows.length >= count) return rows;
      // Une lecture incomplète ferait passer des lignes pour effacées.
      if (!data.length) throw new Error("classements : lecture incomplète du compte");
    }
  }
  async function readRankings(id) {
    const received = new Set(rankingRows(rankingCopy()).filter((row) => !isWaiting(row)).map((row) => row.id));
    const [performances, choices, results] = await Promise.all(
      ["performances", "choices", "results"].map((part) => readRankingTable(id, part)),
    );
    updateRankings((copy) => {
      copy.performances = mergeRankingRows(copy.performances, performances, received);
      copy.choices = mergeRankingRows(copy.choices, choices, received);
      copy.results = results;
    });
  }

  // Envoie des lignes, toutes ou aucune. Renvoie faux si le compte en avait déjà
  // (réponse perdue, autre onglet) : il ne les renvoie pas, il faut les relire.
  async function sendRankingRows(id, part, rows) {
    const columns = RANKING_COLUMNS[part];
    const values = rows.map((row) => ({
      user_id: id,
      ...Object.fromEntries(columns.map((column) => [column, row[column] ?? null])),
    }));
    const { data } = await whileMember(
      id,
      client.from(`ranking_${part}`).upsert(values, { onConflict: "user_id,id", ignoreDuplicates: true }).select(),
    );
    updateRankings((copy) => (copy[part] = mergeRankingRows(copy[part], data)));
    return data.length === rows.length;
  }
  // Valeur ou lien refusé par la base (classes 22 et 23 de PostgreSQL).
  const isRowRefusal = (error) => /^2[23]/.test(error?.code || "");
  async function sendRankings(id, part, isDue = () => true) {
    const waiting = rankingCopy()[part].filter((row) => isWaiting(row) && isDue(row));
    const oneByOne = waiting.filter((row) => row.refused);
    const together = waiting.filter((row) => !row.refused);
    let complete = true;
    for (let start = 0; start < together.length; start += RANKING_PAGE) {
      const rows = together.slice(start, start + RANKING_PAGE);
      try {
        complete = (await sendRankingRows(id, part, rows)) && complete;
      } catch (error) {
        if (!isRowRefusal(error)) throw error;
        oneByOne.push(...rows);
      }
    }
    // Une ligne refusée n'empêche pas les autres de passer. Elle est retentée à
    // chaque synchronisation : la performance qu'elle désigne a pu arriver.
    for (const row of oneByOne) {
      try {
        complete = (await sendRankingRows(id, part, [row])) && complete;
      } catch (error) {
        if (!isRowRefusal(error)) throw error;
        updateRankings((copy) => {
          copy[part] = copy[part].map((entry) => (isWaiting(entry) && entry.id === row.id ? { ...entry, refused: error.code } : entry));
        });
      }
    }
    return complete;
  }

  // Les trois tables ne sont lues que par une page qui charge ranking-store.js ;
  // les autres envoient seulement ce qui attend encore.
  async function syncRankings() {
    if (unavailableExtras.has("rankings") || (!window.LuxaRankingStore && !isDirty("rankings"))) return;
    const { id } = state.user;
    let isFull = false;
    try {
      await readRankings(id);
      // Catégorie et version d'abord, sinon le moteur ne peut rien calculer ; une
      // confirmation ou un retrait, après la performance que ce choix désigne.
      const settings = await sendRankings(id, "choices", (row) => !row.performance_id);
      const performances = await sendRankings(id, "performances");
      const decisions = await sendRankings(id, "choices", (row) => row.performance_id);
      if (!settings || !performances || !decisions) await readRankings(id);
    } catch (error) {
      if (error?.code === MEMBER_LEFT) return;
      if (isMissingTable(error)) {
        unavailableExtras.add("rankings");
        console.warn("Classements non synchronisés : leurs tables ne sont pas installées dans Supabase.");
        return;
      }
      if (error?.code !== RANKING_FULL) throw error;
      isFull = true;
    }
    // Même à la limite : ce que le compte a reçu doit être calculé.
    validateRankings();
    if (isFull) throw new Error("classements : ton compte a atteint sa limite de 2 000 performances et choix");
    const rows = rankingRows(rankingCopy());
    const refused = rows.filter((row) => row.refused).length;
    if (refused) throw new Error(`classements : ${refused} ligne${refused > 1 ? "s" : ""} refusée${refused > 1 ? "s" : ""} par le serveur`);
    if (rows.some((row) => row.erased))
      throw new Error("classements : effacés du compte depuis un autre appareil, la copie de cet appareil n'a pas été renvoyée");
  }

  // Demande au serveur de calculer ce qui ne l'est pas encore. En dehors de la
  // file des synchronisations : une fonction lente ou en panne ne retarde aucun
  // envoi. Sans réponse, les lignes restent « En attente » et la demande est
  // refaite à la synchronisation suivante. `meta.validated` retient ce qui a été
  // calculé, avec la version du site : un nouveau moteur demande un recalcul.
  function rankingSignature() {
    const received = rankingRows(rankingCopy()).filter((row) => row.recorded_at);
    const last = received.reduce((latest, row) => (row.recorded_at > latest ? row.recorded_at : latest), "");
    return received.length ? `${APP_VERSION} ${received.length} ${last}` : null;
  }
  let validating = false;
  let validationDue = false;
  async function validateRankings() {
    validationDue = true;
    if (validating) return;
    validating = true;
    while (validationDue) {
      validationDue = false;
      let failed = false;
      try {
        if (state.user) await requestValidation(state.user.id);
      } catch (error) {
        failed = error?.code !== MEMBER_LEFT;
        if (failed) console.warn("Classements en attente de validation.", error);
      }
      if (failed !== state.validationFailed) {
        state.validationFailed = failed;
        emit();
      }
    }
    validating = false;
  }
  async function requestValidation(id) {
    const signature = rankingSignature();
    if (!signature || readJson(KEYS.meta)?.validated === signature) return;
    let failure = null;
    let done = false;
    try {
      for (let call = 0; call < RANKING_CALLS && !done; call += 1) {
        const { data } = await whileMember(id, client.functions.invoke("ranking-validate", { region: RANKING_REGION }));
        done = !data.more;
      }
    } catch (error) {
      if (error?.code === MEMBER_LEFT) throw error;
      failure = error;
    }
    // La table fait foi, même après une erreur : une étape a pu être enregistrée.
    queue = queue.then(async () => {
      try {
        const results = state.user?.id === id ? await readRankingTable(id, "results") : null;
        if (results) updateRankings((copy) => (copy.results = results));
        if (results && done) updateMeta((meta) => (meta.validated = signature));
      } catch (error) {
        if (error?.code !== MEMBER_LEFT) console.warn("Résultats des classements non relus.", error);
      }
    });
    await queue;
    if (!failure || state.user?.id !== id) return;
    // 413 et 422 ne passeront pas tout seuls : le membre doit le savoir.
    const status = failure.context?.status;
    if (status !== 413 && status !== 422) throw failure;
    state.error = `Tes classements ne peuvent pas être calculés (code ${status}). Tes performances restent enregistrées.`;
    emit();
  }

  // « Effacer mes données en ligne ». Fonction absente : les classements ne sont
  // pas installés, à condition que leurs tables manquent aussi.
  async function eraseRankings() {
    await erasePagePhotos();
    const { error } = await client.rpc("erase_my_rankings");
    if (!error) return eraseProofFiles();
    if (error.code === "PGRST202") {
      const table = await client.from("ranking_performances").select("id").limit(1);
      if (table.error && isMissingTable(table.error)) return;
    }
    throw error;
  }

  // Photos de sa page, avant leurs lignes : elles seules disent à qui est un fichier.
  // Table absente (migration pas installée) : rien à effacer.
  async function erasePagePhotos() {
    const { data, error } = await client.from("page_photos").select("path").eq("user_id", state.user.id);
    if (error && isMissingTable(error)) return;
    if (error) throw error;
    if (data.length) await check(client.storage.from("pages").remove(data.map(({ path }) => path)));
  }

  // Photos et vidéos de preuve du membre : la base ne peut pas effacer un fichier,
  // seulement ses lignes. Espace absent (migration pas installée) : liste vide.
  async function eraseProofFiles() {
    const files = client.storage.from("preuves");
    const found = await check(files.list(state.user.id));
    if (found.length) await check(files.remove(found.map(({ name }) => `${state.user.id}/${name}`)));
  }

  // Synchronise des types de données, chacun à part : l'échec de l'un ne bloque
  // pas les autres. Les synchronisations s'enchaînent, jamais deux à la fois.
  let queue = Promise.resolve();
  function runSync(kinds = KINDS) {
    queue = queue.then(() => syncAll(kinds));
    return queue;
  }
  async function syncAll(kinds) {
    if (!state.user) return;
    state.syncing = true;
    emit();
    const failures = [];
    await Promise.all(
      kinds.map(async (kind) => {
        try {
          if (kind === "rankings") await syncRankings();
          else if (EXTRA_TABLES[kind]) await guardExtra(kind, () => syncKind(kind));
          else await syncKind(kind);
        } catch (error) {
          failures.push(error);
        }
      }),
    );
    state.syncing = false;
    if (state.user) {
      state.unsynced = unsyncedKinds().map((kind) => KIND_LABELS[kind]);
      if (failures.length) {
        console.error("Synchronisation LUXA FIT impossible.", failures[0]);
        const message = failures[0]?.message || "";
        const outdated = failures.some((failure) => String(failure?.message).includes(OUTDATED));
        if (outdated) markOutdated();
        state.error = outdated
          ? "Cette version du site est trop ancienne pour enregistrer dans ton compte : actualise la page. Tes données restent sur cet appareil."
          : /permission denied|42501/i.test(message + failures[0]?.code)
            ? "Le serveur refuse l'enregistrement : exécute le fichier supabase/migrations/20261206000000_grant_authenticated.sql dans le SQL Editor de Supabase."
            : `La synchronisation a échoué (${message || "erreur inconnue"}). Tes données restent enregistrées sur cet appareil.`;
      } else if (kinds === KINDS || !state.unsynced.length) {
        // Un envoi réussi n'efface pas l'échec d'un autre type.
        state.error = "";
      }
      if (!failures.length && !state.unsynced.length) state.lastSync = new Date();
      state.completeness = {
        profile: Boolean(readJson(KEYS.profile)),
        performance: Boolean(readJson(KEYS.performance)),
        // La catégorie de course seule ne compte pas comme des temps.
        hyrox: Boolean(readJson(KEYS.hyrox)?.segments?.some((segment) => segment?.seconds)),
      };
    }
    emit();
  }

  // Les envois rapprochés (saisie des temps HYROX) sont regroupés.
  const pending = new Map();
  function schedule(kind) {
    touchMeta(kind);
    if (!state.user) return;
    checkVersion();
    clearTimeout(pending.get(kind));
    pending.set(
      kind,
      setTimeout(() => {
        pending.delete(kind);
        runSync([kind]);
      }, 800),
    );
  }

  window.addEventListener("luxafit:profilechange", () => schedule("profile"));
  window.addEventListener("luxafit:performancechange", () => schedule("performance"));
  window.addEventListener("luxafit:hyroxchange", () => schedule("hyrox"));
  window.addEventListener("luxafit:goalchange", () => schedule("goals"));
  window.addEventListener("luxafit:trainingchange", () => {
    saveSafeLog();
    schedule("log");
  });
  // Un ancien onglet de cet appareil vient d'écrire le journal.
  window.addEventListener("storage", (event) => {
    if (event.key === KEYS.log && event.isTrusted) repairLog();
  });
  window.addEventListener("luxafit:nutritionchange", () => schedule("nutrition"));
  window.addEventListener("luxafit:rankingchange", () => {
    schedule("rankings");
    if (state.user) markRankings();
  });
  // Réseau revenu : on envoie ce qui attendait.
  window.addEventListener("online", () => {
    if (configured && !client) init();
    else if (state.user && (state.error || unsyncedKinds().length)) runSync();
    checkVersion(true);
  });

  // ---- Nouvelle version du site ----------------------------------------------
  // Un onglet resté ouvert garde le code qu'il a chargé. Il compare sa version
  // à /version.json : au retour sur l'onglet (au plus toutes les 5 minutes),
  // après une page restaurée par Précédent / Suivant, au retour du réseau,
  // avant un envoi et toutes les 30 minutes si la page est visible. Une version
  // plus récente affiche un bandeau ; rien n'est rechargé sans le membre.
  // Fichier absent ou hors ligne : rien ne change, aucune donnée n'est touchée.
  // Le même fichier porte les nouveautés (news : une phrase par version) : le
  // bandeau montre celles des versions que cet onglet n'a pas encore.
  const VERSION_CHECK_DELAY = 5 * 60 * 1000;
  let versionCheckedAt = 0;
  async function checkVersion(force = false) {
    if (!state.user || state.outdated) return;
    if (!force && Date.now() - versionCheckedAt < VERSION_CHECK_DELAY) return;
    versionCheckedAt = Date.now();
    try {
      const response = await fetch("/version.json", { cache: "no-store" });
      if (!response.ok) return;
      const { version, news } = await response.json();
      if (Number.isInteger(version) && version > APP_VERSION) markOutdated(newsSince(news));
    } catch {
      // Réseau coupé ou réponse illisible : nouvel essai plus tard.
    }
  }
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") checkVersion();
  });
  window.addEventListener("pageshow", (event) => {
    if (event.persisted) checkVersion(true);
  });
  setInterval(() => {
    if (document.visibilityState === "visible") checkVersion();
  }, 30 * 60 * 1000);

  // Une liste absente ou mal écrite n'empêche jamais le bandeau.
  function newsSince(news) {
    if (!Array.isArray(news)) return [];
    return news.filter((item) => item?.version > APP_VERSION && typeof item.text === "string").map((item) => item.text);
  }

  function markOutdated(news = []) {
    if (state.outdated) return;
    state.outdated = true;
    emit();
    showUpdateBanner(news);
  }

  // Nouveautés du bandeau : les 3 plus récentes, les autres repliées.
  const NEWS_SHOWN = 3;
  function newsBlock(news) {
    const list = (items) => {
      const ul = document.createElement("ul");
      ul.append(
        ...items.map((text) => {
          const li = document.createElement("li");
          li.textContent = text;
          return li;
        }),
      );
      return ul;
    };
    const block = document.createElement("div");
    block.className = "update-banner-news";
    const title = document.createElement("p");
    title.textContent = "Ce qui est nouveau :";
    block.append(title, list(news.slice(0, NEWS_SHOWN)));
    const rest = news.slice(NEWS_SHOWN);
    if (rest.length) {
      const details = document.createElement("details");
      const summary = document.createElement("summary");
      summary.textContent = rest.length > 1 ? `Voir les ${rest.length} autres nouveautés` : "Voir l'autre nouveauté";
      details.append(summary, list(rest));
      block.append(details);
    }
    return block;
  }

  // Bandeau « Une nouvelle version… ». Avant d'actualiser, il envoie ce qui
  // attend ; s'il reste des données absentes du compte ou une séance en cours,
  // il le dit et demande un second clic. Les données de l'appareil (localStorage)
  // et la séance en cours (sessionStorage) survivent à l'actualisation.
  function showUpdateBanner(news) {
    if (document.querySelector("[data-update-banner]")) return;
    const banner = document.createElement("div");
    banner.className = "update-banner";
    banner.dataset.updateBanner = "";
    banner.setAttribute("role", "status");
    const text = document.createElement("p");
    text.textContent =
      "Une nouvelle version de LUXA FIT est disponible. Pour garantir la sécurité de tes données et bénéficier des dernières améliorations, actualise la page.";
    const note = document.createElement("p");
    note.className = "update-banner-note";
    note.hidden = true;
    const button = document.createElement("button");
    button.type = "button";
    button.className = "btn btn-primary";
    button.textContent = "Actualiser";
    let warned = false;
    button.addEventListener("click", async () => {
      if (!warned) {
        button.disabled = true;
        if (state.user && unsyncedKinds().length) {
          await Promise.race([runSync(), new Promise((resolve) => setTimeout(resolve, 8000))]);
        }
        const left = state.user ? unsyncedKinds().map((kind) => KIND_LABELS[kind]) : [];
        const inSession = sessionStorage.getItem(SESSION_DRAFT) !== null || document.querySelector("dialog[open]");
        const notes = [];
        if (left.length)
          notes.push(
            `Pas encore enregistré dans ton compte : ${left.join(", ")}. Ces données restent sur cet appareil et seront renvoyées après l'actualisation.`,
          );
        if (inSession)
          notes.push(
            "Une séance est en cours : elle reste sur cet appareil, mais une saisie pas encore validée peut être perdue. Actualise quand tu es prêt.",
          );
        button.disabled = false;
        if (notes.length) {
          warned = true;
          note.textContent = notes.join(" ");
          note.hidden = false;
          button.textContent = "Actualiser quand même";
          return;
        }
      }
      location.reload();
    });
    banner.append(text, ...(news.length ? [newsBlock(news)] : []), note, button);
    document.body.append(banner);
  }

  // ---- Session -------------------------------------------------------------
  // Vrai pendant une déconnexion demandée par le membre.
  let leaving = false;
  async function setUser(user) {
    const changed = (user && user.id) !== (state.user && state.user.id);
    const left = !user && state.user;
    state.user = user || null;
    // Déconnexion (bouton, session expirée, autre onglet) : l'appareil est vidé.
    if (left) wipeLocal({ keepUnsynced: !leaving });
    if (!user && knownName()) updateMeta((meta) => delete meta.displayName);
    if (user && changed) claimDevice(user.id);
    // Rien du membre précédent ne reste dans l'état affiché.
    if (!user || changed) Object.assign(state, { displayName: user ? knownName() : "", error: "", unsynced: [], lastSync: null, completeness: null });
    // Déconnexion faite depuis un ancien onglet, qui ne connaît pas la copie.
    // Même chose pour les classements.
    if (!user && !readJson(KEYS.meta)?.owner) [KEYS.safe, KEYS.rankings].forEach((key) => localStorage.removeItem(key));
    state.ready = true;
    emit();
    if (user && changed) await runSync();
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
    async signUp({ email, password, displayName, invitationCode }) {
      const supabase = await getClient();
      const data = await check(
        supabase.auth.signUp({
          email,
          password,
          options: {
            data: {
              display_name: displayName,
              // Date de l'accord donné dans le formulaire (données de santé).
              health_consent_at: new Date().toISOString(),
              // Vérifié puis retiré par la base (déclencheur check_invitation_code).
              invitation_code: invitationCode,
            },
            emailRedirectTo: redirectTo(),
          },
        }),
      );
      return { needsConfirmation: !data.session };
    },
    async signIn({ email, password }) {
      const supabase = await getClient();
      await check(supabase.auth.signInWithPassword({ email, password }));
    },
    // Envoie d'abord ce qui attend. S'il reste des données absentes du compte,
    // la déconnexion est refusée (erreur `unsynced`) sauf avec `force` : elles
    // seraient perdues, l'appareil étant vidé.
    async signOut({ force = false } = {}) {
      const supabase = await getClient();
      if (!force) {
        pending.forEach((timer) => clearTimeout(timer));
        pending.clear();
        if (unsyncedKinds().length) await runSync();
        else await queue;
        const unsynced = unsyncedKinds().map((kind) => KIND_LABELS[kind]);
        if (unsynced.length) {
          throw Object.assign(new Error(`Pas encore enregistré dans ton compte : ${unsynced.join(", ")}.`), { unsynced });
        }
      }
      leaving = true;
      try {
        await check(supabase.auth.signOut());
        await setUser(null);
      } finally {
        leaving = false;
      }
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
      rememberName(displayName);
      emit();
    },
    syncNow: () => runSync(),
    // Fonction Supabase « garmin » (js/garmin-runs.js) : { data, error }.
    async garmin(body) {
      const supabase = await getClient();
      return supabase.functions.invoke("garmin", { body });
    },
    // Podium des membres (js/ranking-podium.js) : réponses de Supabase, { data, error }.
    podium: Object.freeze({
      // La seule lecture ouverte sans compte.
      async read(board) {
        const supabase = await getClient();
        return supabase.rpc("member_board", board);
      },
      // Une ligne : le membre accepte que tout le monde le voie. Aucune : il refuse.
      entry: () => client.from("podium_members").select("joined_at").eq("user_id", state.user.id).maybeSingle(),
      join: () => client.from("podium_members").insert({ user_id: state.user.id }),
      leave: () => client.from("podium_members").delete().eq("user_id", state.user.id),
    }),
    // Performances envoyées avec une preuve (js/ranking-proofs.js) : réponses de
    // Supabase, { data, error }. La base décide qui est administrateur.
    proofs: Object.freeze({
      mine: () => client.rpc("my_proofs"),
      upload: (path, file) => client.storage.from("preuves").upload(path, file, { contentType: file.type }),
      submit: (path, skills, more, details) => client.rpc("submit_proof", { of_path: path, of_skills: skills, of_more: more, of_details: details }),
      cancel: (skill, status) => client.from("ranking_proofs").delete().eq("user_id", state.user.id).eq("skill", skill).eq("status", status),
      cancelPending: () => client.from("ranking_proofs").delete().eq("user_id", state.user.id).eq("status", "pending"),
      queue: () => client.rpc("proof_queue"),
      // Adresses privées, valables une heure.
      links: (paths) => client.storage.from("preuves").createSignedUrls(paths, 3600),
      decide: (path, skills, isApproved, reason) => client.rpc("decide_proof", { of_path: path, of_skills: skills, is_approved: isApproved, of_reason: reason || null }),
      // Efface les fichiers qui n'attendent plus de décision.
      async clean() {
        const { data, error } = await client.rpc("unused_proofs");
        return error || !data.length ? { data, error } : client.storage.from("preuves").remove(data);
      },
    }),
    // Page d'un membre (js/member-page.js) : réponses de Supabase, { data, error }.
    memberPage: Object.freeze({
      // Ouverte sans compte, comme le classement.
      async read(id) {
        const supabase = await getClient();
        return supabase.rpc("member_page", { of_page: id });
      },
      own: () => client.from("member_pages").select("photo, bio, show_age, show_height, show_weight, show_muscle_rank").eq("user_id", state.user.id).maybeSingle(),
      // Adresse de sa page : aucune s'il n'apparaît pas dans le classement.
      address: () => client.from("podium_members").select("page_id").eq("user_id", state.user.id).maybeSingle(),
      save: (page) => client.from("member_pages").upsert({ user_id: state.user.id, ...page }),
    }),
    // Photos de cette page : mêmes réponses.
    pagePhotos: Object.freeze({
      mine: () => client.from("page_photos").select("path, pose").eq("user_id", state.user.id).order("added_at", { ascending: false }),
      // Réserve une place et renvoie le nom du fichier à envoyer.
      add: (pose) => client.rpc("add_page_photo", { of_pose: pose }),
      upload: (path, file) => client.storage.from("pages").upload(path, file, { contentType: "image/jpeg" }),
      // Le fichier d'abord : sans sa ligne, plus personne ne pourrait l'effacer.
      async remove(path) {
        const { error } = await client.storage.from("pages").remove([path]);
        return error ? { data: null, error } : client.from("page_photos").delete().eq("user_id", state.user.id).eq("path", path);
      },
      // Lue sans compte, comme la page.
      async read(path) {
        const supabase = await getClient();
        return supabase.storage.from("pages").download(path);
      },
    }),
    async fetchHistory(limit = 10) {
      if (!state.user) return [];
      return check(
        client
          .from("performance_history")
          .select("*")
          .eq("user_id", state.user.id)
          .order("recorded_at", { ascending: false })
          .limit(limit),
      );
    },
    // Retire une seule ligne de l'historique. Les performances actuelles, et
    // donc les rangs, ne changent pas.
    async deleteHistory(id) {
      await check(client.from("performance_history").delete().eq("user_id", state.user.id).eq("id", id));
    },
    // Efface les données d'entraînement en ligne ; le compte reste actif. Si une
    // partie échoue (réseau coupé…), l'erreur porte `kept` : ce qui n'est pas
    // confirmé effacé. Le reste quitte aussi l'appareil, comme demandé : gardé
    // ici, il serait signalé à tort comme effacé depuis un autre appareil.
    async deleteRemoteData() {
      const id = state.user.id;
      pending.forEach((timer) => clearTimeout(timer));
      pending.clear();
      await queue;
      const tasks = {
        profile: writeProfile(
          {
            // Sans `sex` : il reste dans le compte, sinon il suffirait d'effacer pour en changer.
            birth_date: null, age: null, weight_kg: null, height_cm: null, goal: null,
            experience: null, days_per_week: null, session_minutes: null,
            equipment: null, priority_muscle: "aucun", limitations: [],
          },
          (row) => check(client.from("profiles").update(row).eq("id", id)),
        ),
        performance: check(client.from("performances").delete().eq("user_id", id)),
        history: check(client.from("performance_history").delete().eq("user_id", id)),
        hyrox: check(client.from("hyrox_race_data").delete().eq("user_id", id)),
        rankings: eraseRankings(),
      };
      Object.entries(EXTRA_TABLES).forEach(([kind, table]) => {
        tasks[kind] = guardExtra(kind, () => check(client.from(table).delete().eq("user_id", id)));
      });
      const names = Object.keys(tasks);
      const results = await Promise.allSettled(Object.values(tasks));
      const failed = names.filter((name, index) => results[index].status === "rejected");
      if (failed.length) {
        const { reason } = results.find((result) => result.status === "rejected");
        const erased = KINDS.filter((kind) => !failed.includes(kind) && !unavailableExtras.has(kind));
        wipeKinds(erased);
        state.unsynced = unsyncedKinds().map((kind) => KIND_LABELS[kind]);
        emit();
        throw Object.assign(new Error(reason?.message || ""), {
          kept: failed.map((name) => KIND_LABELS[name] || "historique des performances"),
          partial: failed.length < names.length,
        });
      }
      // Rien ne doit repartir de cet appareil vers le compte vidé.
      wipeLocal();
      claimDevice(id);
    },
    // Supprime le compte et, par cascade, toutes ses données. Sans la migration
    // 20261221000000_delete_my_account.sql, rien n'est effacé (`unavailable`).
    async deleteAccount() {
      pending.forEach((timer) => clearTimeout(timer));
      pending.clear();
      await queue;
      const id = state.user.id;
      await erasePagePhotos();
      const files = await client.storage.from("preuves").list(id).catch(() => ({}));
      const { error } = await client.rpc("delete_my_account");
      if (error) throw Object.assign(error, { unavailable: error.code === "PGRST202" });
      // La session reste valable le temps d'effacer ses preuves. En cas d'échec, plus
      // aucune ligne ne les désigne : l'administrateur les efface (unused_proofs).
      if (files.data?.length) await client.storage.from("preuves").remove(files.data.map(({ name }) => `${id}/${name}`)).catch(() => {});
      wipeLocal();
      leaving = true;
      try {
        // Le compte n'existe plus : seule la session de cet appareil est à fermer.
        await client.auth.signOut({ scope: "local" });
        await setUser(null);
      } finally {
        leaving = false;
      }
    },
    formatRunTime: toRunTime,
    formatHyroxTime: toHyroxTime,
  };

  // ---- Bouton de compte dans l'en-tête -------------------------------------
  const shortName = (name) => (name.length > 16 ? `${name.slice(0, 15)}…` : name);
  function renderHeader() {
    document.querySelectorAll("[data-account-link]").forEach((link) => {
      const label = link.querySelector("[data-account-label]");
      if (!label) return;
      if (state.user) {
        const name = state.displayName || state.user.email.split("@")[0];
        label.textContent = shortName(name);
        link.dataset.state = state.syncing ? "syncing" : state.error ? "error" : "signed-in";
        link.setAttribute("aria-label", `Mon compte : connecté en tant que ${name}`);
      } else {
        // Session pas encore lue : le pseudo connu de l'appareil, sans attendre.
        const name = state.ready ? "" : knownName();
        label.textContent = name ? shortName(name) : configured ? "Connexion" : "Mon compte";
        link.dataset.state = "signed-out";
        link.removeAttribute("aria-label");
      }
    });
  }
  window.addEventListener("luxafit:accountchange", renderHeader);

  window.LuxaAccount = Object.freeze(api);
  // Avant que les pages ne lisent le journal.
  repairLog();
  renderHeader();
  init();
})();
