// Journal des séances validées (suivi intelligent).
// Source unique des résultats réels : les pages de programme y écrivent après
// chaque séance, le Dashboard le lit pour les statistiques et les générateurs
// s'en servent pour adapter les séances suivantes. Tout reste dans le
// navigateur (localStorage), sans compte nécessaire.
(() => {
  const STORAGE_KEY = "luxa-fit-training-log-v1";
  // Version du format, écrite dans le journal. Un onglet resté sur une version
  // du site d'avant cette marque la retire en même temps que les champs qu'il ne
  // connaît pas : account.js les restaure alors. À augmenter dès qu'un nouveau
  // champ est ajouté au journal : les onglets plus anciens refuseront d'écrire
  // au lieu de l'effacer.
  const FORMAT = 6;
  // Copie de sécurité du journal (js/account.js).
  const SAFE_KEY = "luxa-fit-training-safe-v1";
  const PROGRAMS = ["physique", "sbd", "running", "hyrox", "hybrid", "nutrition", "mentalite"];
  // Pilier de chaque programme (refonte, R-0 § 1) : déduit de la clé, jamais
  // stocké. Un seul programme actif par pilier (activate).
  const PILLARS = Object.freeze({
    physique: "entrainement",
    sbd: "entrainement",
    running: "entrainement",
    hyrox: "entrainement",
    hybrid: "entrainement",
    nutrition: "nutrition",
    mentalite: "mentalite",
  });
  const pillarOf = (program) => PILLARS[program] ?? null;
  const KINDS = ["strength", "run", "rounds", "time", "check"];
  // Ancien ressenti, remplacé par l'effort sur 10 (rpe) : les séances déjà
  // enregistrées le gardent, et il compte toujours dans les calculs.
  const FEELS = Object.freeze({ facile: 1, prevu: 2, dur: 3, "trop-dur": 4 });
  // Niveau d'effort d'une séance, de 1 (facile) à 4 (maximal) ; 0 si rien n'est
  // noté. Sur 10 : 1 à 3 facile, 4 à 7 normal, 8 et 9 très difficile, 10 maximal.
  function effortLevel({ rpe, feel } = {}) {
    if (rpe) return rpe <= 3 ? 1 : rpe <= 7 ? 2 : rpe <= 9 ? 3 : 4;
    return FEELS[feel] ?? 0;
  }
  // Records suivis (clés de luxa-fit-performance-v1) : charges en kg, chronos
  // en secondes, test de 12 minutes en mètres.
  const RECORD_KEYS = ["bench", "squat", "deadlift", "fiveKm", "tenKm", "halfMarathon", "marathon", "hyrox", "runTest"];
  // Provenance d'une mesure. Une estimation reste toujours signalée comme telle.
  const SOURCES = Object.freeze({ test: "Test personnel", laboratoire: "Laboratoire", montre: "Montre", estimation: "Estimation" });
  // Indicateurs physiologiques et unités réellement mesurées, avec leurs bornes.
  const THRESHOLD_UNITS = { bpm: [60, 240], "km/h": [3, 30], "min/km": [120, 1200], W: [30, 700] };
  const VITALS = Object.freeze({
    sv1: { label: "SV1 · premier seuil ventilatoire", units: THRESHOLD_UNITS },
    sv2: { label: "SV2 · deuxième seuil ventilatoire", units: THRESHOLD_UNITS },
    vma: { label: "VMA · vitesse maximale aérobie", units: { "km/h": [5, 30] } },
    lactate: { label: "Seuil lactique", units: THRESHOLD_UNITS },
    tempo: { label: "Allure tempo", units: { "min/km": [120, 1200] } },
    easy: { label: "Allure des footings", units: { "min/km": [120, 1200] } },
    fcmax: { label: "Fréquence cardiaque maximale", units: { bpm: [100, 240] } },
    fcrepos: { label: "Fréquence cardiaque au repos", units: { bpm: [25, 120] } },
  });

  const isText = (value, max = 160) => typeof value === "string" && value.length > 0 && value.length <= max;
  const positive = (value, max) => {
    const number = Number(value);
    return Number.isFinite(number) && number > 0 && number <= max ? number : null;
  };
  const nonNegative = (value, max) => {
    const number = Number(value);
    return Number.isFinite(number) && number >= 0 && number <= max ? number : null;
  };

  // Valeurs chiffrées d'un objectif ou d'un résultat : seules les clés connues
  // sont gardées, et chacune est bornée.
  // `isActual` : résultat réel, où zéro répétition ou zéro tour est un échec à
  // garder, et non une absence de réponse.
  function normalizeValues(value, isActual = false) {
    if (!value || typeof value !== "object") return {};
    const out = {};
    const bounds = { sets: 50, reps: 200, load: 1000, tm: 1000, rir: 10, speed: 40, seconds: 86400, rounds: 50, factor: 2, distance: 200, race: 50 };
    Object.entries(bounds).forEach(([key, max]) => {
      const canBeZero = key === "rir" || (isActual && (key === "reps" || key === "rounds") && typeof value[key] === "number");
      const number = canBeZero ? nonNegative(value[key], max) : positive(value[key], max);
      if (number !== null) out[key] = number;
    });
    return out;
  }

  function normalizeItem(value) {
    if (!value || typeof value !== "object") return null;
    if (!isText(value.key, 80) || !isText(value.label) || !KINDS.includes(value.kind)) return null;
    // Répétitions de chaque série, notées par le mode séance.
    const setReps = Array.isArray(value.setReps) ? value.setReps : [];
    const isReps = (reps) => Number.isInteger(reps) && reps >= 0 && reps <= 200;
    // Format 5 : temps de chaque série d'une station (0 : série non chronométrée).
    const setSeconds = Array.isArray(value.setSeconds) ? value.setSeconds : [];
    const isSeconds = (seconds) => Number.isInteger(seconds) && seconds >= 0 && seconds <= 86400;
    const actual = normalizeValues(value.actual, true);
    const series = normalizeSeries(value.actual?.series);
    if (series) actual.series = series;
    return {
      key: value.key,
      label: value.label,
      kind: value.kind,
      done: value.done === true,
      target: normalizeValues(value.target),
      actual,
      ...(setReps.length && setReps.length <= 20 && setReps.every(isReps) ? { setReps: [...setReps] } : {}),
      ...(actual.seconds && setSeconds.length <= 20 && setSeconds.some(Boolean) && setSeconds.every(isSeconds) ? { setSeconds: [...setSeconds] } : {}),
      // Format 3 (R-0 § 3.7 et 3.8) : mouvement classique, seul à permettre la
      // saisie série par série, et origine du temps prévu d'un circuit.
      ...(LIFTS.includes(value.lift) ? { lift: value.lift } : {}),
      ...(["membre", "estimation"].includes(value.timeSource) ? { timeSource: value.timeSource } : {}),
    };
  }

  // Séries réellement faites d'un mouvement classique : répétitions, charge et
  // réserve facultatives. Une liste invalide est écartée en entier (comme setReps).
  const LIFTS = ["squat", "bench", "deadlift"];
  function normalizeSeries(value) {
    if (!Array.isArray(value) || !value.length || value.length > 20) return null;
    const series = value.map((entry) => {
      if (!entry || typeof entry !== "object" || !Number.isInteger(entry.reps) || entry.reps < 0 || entry.reps > 200) return null;
      const out = { reps: entry.reps };
      if (entry.load !== undefined) {
        if (positive(entry.load, 1000) === null || typeof entry.load !== "number") return null;
        out.load = entry.load;
      }
      if (entry.rir !== undefined) {
        if (!Number.isInteger(entry.rir) || entry.rir < 0 || entry.rir > 10) return null;
        out.rir = entry.rir;
      }
      return out;
    });
    return series.includes(null) ? null : series;
  }

  const isDateTime = (value) => typeof value === "string" && value.length <= 40 && !Number.isNaN(new Date(value).getTime());
  const integer = (value, min, max) => (Number.isInteger(value) && value >= min && value <= max ? value : null);

  // Données facultatives d'une séance : durée réelle (secondes), distance (km),
  // fréquence cardiaque (bpm), secondes passées dans chaque zone. `source` :
  // « mesure » (montre, capteur) ou « estimation ».
  function normalizeMeasures(value) {
    if (!value || typeof value !== "object") return null;
    const zones = Array.isArray(value.zones) && value.zones.length === 5 ? value.zones.map((zone) => integer(zone, 0, 86400)) : [];
    const out = {
      seconds: integer(value.seconds, 1, 86400),
      distance: positive(value.distance, 200),
      hrAvg: integer(value.hrAvg, 30, 240),
      hrMax: integer(value.hrMax, 30, 240),
      zones: zones.length && !zones.includes(null) && zones.some(Boolean) ? zones : null,
      source: ["mesure", "estimation"].includes(value.source) ? value.source : null,
    };
    const known = Object.entries(out).filter(([, entry]) => entry !== null);
    return known.some(([key]) => key !== "source") ? Object.fromEntries(known) : null;
  }

  function normalizeSession(value) {
    if (!value || typeof value !== "object") return null;
    if (!PROGRAMS.includes(value.program) || !isText(value.plan, 80) || !isText(value.title)) return null;
    const week = Number(value.week);
    const day = Number(value.day);
    const date = new Date(value.date);
    if (!Number.isInteger(week) || week < 0 || week > 60 || !Number.isInteger(day) || day < 0 || day > 14) return null;
    if (Number.isNaN(date.getTime())) return null;
    const items = Array.isArray(value.items) ? value.items.map(normalizeItem).filter(Boolean) : [];
    if (!items.length) return null;
    const measures = normalizeMeasures(value.measures);
    return {
      id: sessionId(value.program, value.plan, week, day),
      program: value.program,
      plan: value.plan,
      week,
      day,
      title: value.title,
      date: date.toISOString(),
      items,
      ...(Object.hasOwn(FEELS, value.feel) ? { feel: value.feel } : {}),
      // Effort ressenti sur 10, indépendant de la réussite.
      ...(integer(value.rpe, 1, 10) ? { rpe: value.rpe } : {}),
      ...(value.pain === true ? { pain: true } : {}),
      ...(measures ? { measures } : {}),
      // Début réel, si la séance a été lancée en mode séance.
      ...(isDateTime(value.startedAt) ? { startedAt: value.startedAt } : {}),
      // Nombre de corrections : repère de version pour la synchronisation
      // (js/account.js), jamais affiché. La date reste celle de la séance.
      ...(Number.isInteger(value.rev) && value.rev > 0 && value.rev < 10000 ? { rev: value.rev } : {}),
    };
  }

  function sessionId(program, plan, week, day) {
    return `${program}|${plan}|${week}|${day}`;
  }

  const localISO = (date) =>
    `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
  const isISODate = (value) =>
    typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(new Date(`${value}T00:00:00`).getTime());

  // ---- Calendrier des séances -------------------------------------------------
  // Une semaine de programme commence le jour du départ (pas forcément un
  // lundi). Ses séances sont réparties sur 7 jours, avec des jours de repos
  // entre elles quand il y en a moins de 6.
  const DAY_OFFSETS = Object.freeze({
    1: [0],
    2: [0, 3],
    3: [0, 2, 4],
    4: [0, 1, 3, 4],
    5: [0, 1, 2, 4, 5],
    6: [0, 1, 2, 3, 4, 5],
    7: [0, 1, 2, 3, 4, 5, 6],
  });
  function dayOffsets(count) {
    const total = Math.min(7, Math.max(1, Math.round(Number(count)) || 1));
    return [...DAY_OFFSETS[total]];
  }
  function addDaysISO(value, days) {
    const date = new Date(`${value}T12:00:00`);
    date.setDate(date.getDate() + days);
    return localISO(date);
  }
  const daysFrom = (from, to) => Math.round((new Date(`${to}T12:00:00`) - new Date(`${from}T12:00:00`)) / 86400000);

  // Dates (ISO) des séances d'une semaine.
  //   start : premier jour de la semaine 1 ; weekIndex : semaine (0 = première)
  //   offsets : décalage de chaque séance dans sa semaine (dayOffsets)
  //   final (plan daté) : { date, endOffset, weeks } ; la dernière semaine est
  //   calée pour que le jour `endOffset` tombe le jour de la course (des jours
  //   de repos s'ajoutent avant elle). Si le plan est trop court pour cela,
  //   toutes les semaines reculent d'autant.
  function weekDates({ start, weekIndex, offsets, final = null }) {
    if (!isISODate(start)) return offsets.map(() => null);
    if (!final || !isISODate(final.date)) return offsets.map((offset) => addDaysISO(start, 7 * weekIndex + offset));
    const lastStart = 7 * (final.weeks - 1);
    const raceAnchor = daysFrom(start, final.date) - final.endOffset;
    if (weekIndex === final.weeks - 1) return offsets.map((offset) => addDaysISO(start, raceAnchor + offset));
    const shift = Math.max(0, lastStart - raceAnchor);
    return offsets.map((offset) => addDaysISO(start, 7 * weekIndex + offset - shift));
  }

  const today = () => localISO(new Date());
  function formatSessionDate(value) {
    if (!isISODate(value)) return "";
    const date = new Date(`${value}T12:00:00`);
    const label = new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "long" }).format(date);
    const delta = daysFrom(today(), value);
    const relative = delta === 0 ? "Aujourd'hui · " : delta === 1 ? "Demain · " : "";
    return `${relative}${relative ? label : label.charAt(0).toUpperCase() + label.slice(1)}`;
  }

  // Réglages d'un programme validé : uniquement des valeurs simples
  // (texte court ou nombre), au plus 16. Chaque programme vérifie ensuite les
  // siennes.
  function normalizeSettings(value) {
    const out = {};
    if (!value || typeof value !== "object") return out;
    Object.entries(value)
      .slice(0, 16)
      .forEach(([key, entry]) => {
        if (!/^[a-zA-Z]{1,24}$/.test(key)) return;
        if (typeof entry === "string" && entry.length <= 40) out[key] = entry;
        else if (typeof entry === "number" && Number.isFinite(entry)) out[key] = entry;
      });
    return out;
  }

  // Calendrier du plan, écrit par la page du programme et lu par l'accueil :
  //   counts : nombre de séances de chaque semaine ; end : date visée (null
  //   pour un bloc répété) ; fixed : semaines qu'on n'allège pas (déjà
  //   légères, simulation, affûtage, test) ; loads (facultatif) : difficulté
  //   des séances, une chaîne par semaine (voir js/program-load.js).
  function normalizeAgenda(value) {
    if (!value || typeof value !== "object" || !isText(value.plan, 80) || !isISODate(value.start)) return null;
    const isWeek = (week) => Number.isInteger(week) && week >= 0 && week <= 60;
    const counts = Array.isArray(value.counts) ? value.counts : [];
    if (!counts.length || counts.length > 60 || !counts.every((count) => Number.isInteger(count) && count >= 0 && count <= 14)) return null;
    const isLoad = (load, week) => typeof load === "string" && /^([jdf]{1,2}( [jdf]{1,2}){0,6})?$/.test(load) && load.replaceAll(" ", "").length === counts[week];
    const loads = Array.isArray(value.loads) && value.loads.length === counts.length && value.loads.every(isLoad) ? { loads: [...value.loads] } : {};
    // Format 4 : kilomètres prévus chaque semaine (HYROX, js/weekly-km.js).
    const isKm = (km) => typeof km === "number" && nonNegative(km, 400) !== null;
    const km = Array.isArray(value.km) && value.km.length === counts.length && value.km.every(isKm) ? { km: [...value.km] } : {};
    return {
      plan: value.plan,
      start: value.start,
      end: isISODate(value.end) ? value.end : null,
      counts: [...counts],
      fixed: Array.isArray(value.fixed) ? value.fixed.filter(isWeek) : [],
      ...loads,
      ...km,
    };
  }

  // Programme validé : date de validation, réglages du questionnaire et suivi
  // (calendrier, semaines allégées et dernier bilan traité : « plan|semaine »).
  function normalizeActive(value) {
    if (!value || typeof value !== "object" || !isISODate(value.since)) return null;
    const active = { since: value.since, settings: normalizeSettings(value.settings) };
    const agenda = normalizeAgenda(value.agenda);
    if (agenda) active.agenda = agenda;
    const light = Array.isArray(value.light) ? value.light.filter((entry) => isText(entry, 90)).slice(-30) : [];
    if (light.length) active.light = light;
    if (isText(value.reviewed, 90)) active.reviewed = value.reviewed;
    const progress = normalizeProgress(value.progress);
    if (progress) active.progress = progress;
    const config = normalizeConfig(value.config);
    if (Object.keys(config).length) active.config = config;
    return active;
  }

  // Données d'un programme qui ne tiennent pas dans settings (R-0 § 3.1) :
  // 32 entrées au plus ; texte ≤ 80, nombre, booléen ou liste de ≤ 20 textes ≤ 40.
  function normalizeConfig(value) {
    const out = {};
    if (!value || typeof value !== "object" || Array.isArray(value)) return out;
    Object.entries(value)
      .slice(0, 32)
      .forEach(([key, entry]) => {
        if (!/^[a-zA-Z]{1,24}$/.test(key)) return;
        if ((typeof entry === "string" && entry.length <= 80) || typeof entry === "boolean" || (typeof entry === "number" && Number.isFinite(entry))) out[key] = entry;
        else if (Array.isArray(entry) && entry.length <= 20 && entry.every((text) => typeof text === "string" && text.length <= 40)) out[key] = [...entry];
      });
    return out;
  }

  // Lecture de config quand un champ est absent (R-0 § 3.1) : un programme
  // validé avant la refonte garde le calcul d'origine (engine 1), et le rang
  // de Physique est le rang Force, provisoire tant qu'il n'existe pas de rang
  // Physique.
  function configOf(program, active) {
    const config = { ...(active?.config ?? {}) };
    if (!config.engine) config.engine = `${program}-1`;
    if (program === "physique" && !config.rankSource) config.rankSource = "force-provisoire";
    return config;
  }

  // Force sans objectif daté : kilos ajoutés au 1RM de travail après des blocs
  // réussis (avec l'accord du membre) et dernier bloc auquel il a répondu.
  function normalizeProgress(value) {
    if (!value || typeof value !== "object" || !isText(value.answered, 80)) return null;
    const lifts = {};
    ["squat", "bench", "deadlift"].forEach((lift) => {
      const { kg, at } = value.lifts?.[lift] ?? {};
      if (positive(kg, 200) && isDateTime(at)) lifts[lift] = { kg, at };
    });
    return { answered: value.answered, lifts };
  }

  // Programme terminé ou abandonné : gardé avec son calendrier, pour savoir
  // plus tard ce qui était prévu.
  function normalizePast(value) {
    const active = normalizeActive(value);
    if (!active || !PROGRAMS.includes(value.program) || !isISODate(value.until) || !isText(value.id, 120)) return null;
    return {
      id: value.id,
      program: value.program,
      until: value.until,
      ...active,
      // Format 3 (R-0 § 3.2) : motif et auteur de la clôture. Absents avant la
      // refonte : lus « abandonné » et « membre » (closure).
      ...(CLOSE_REASONS.includes(value.reason) ? { reason: value.reason } : {}),
      ...(CLOSED_BY.includes(value.closedBy) ? { closedBy: value.closedBy } : {}),
    };
  }
  const CLOSE_REASONS = ["completed", "abandoned"];
  const CLOSED_BY = ["member", "auto"];
  const closure = (entry) => ({ reason: entry?.reason ?? "abandoned", closedBy: entry?.closedBy ?? "member" });

  // Évaluation physique (R-0 § 3.5) : note générale sur 10 au pas de 0,5 et
  // niveau 1 (bronze) à 6 (chad) par groupe musculaire, groupe absent = non évalué.
  const ASSESSED_MUSCLES = ["chest", "back", "shoulders", "biceps", "triceps", "forearms", "abs", "quads", "hamstrings", "glutes", "calves"];
  function normalizeAssessment(value) {
    if (!value || typeof value !== "object" || !isText(value.id, 120) || !isISODate(value.on) || !isDateTime(value.at)) return null;
    const overall = Number(value.overall);
    if (typeof value.overall !== "number" || !Number.isFinite(overall) || overall < 0 || overall > 10 || (overall * 2) % 1 !== 0) return null;
    const muscles = {};
    ASSESSED_MUSCLES.forEach((muscle) => {
      const level = value.muscles?.[muscle];
      if (Number.isInteger(level) && level >= 1 && level <= 10) muscles[muscle] = level;
    });
    return { id: value.id, on: value.on, overall, muscles, at: value.at };
  }

  // Douleur déclarée (R-0 § 3.6) : zone articulaire (même effet que les
  // limitations du profil) ou « autre », commentaire facultatif (donnée de santé,
  // jamais lue par un calcul), reprise d'une ancienne limitation (origin).
  const PAIN_ZONES = ["genoux", "lombaires", "epaules", "coudes-poignets", "hanches", "autre"];
  function normalizePain(value) {
    if (!value || typeof value !== "object" || !isText(value.id, 120) || !isISODate(value.on) || !isDateTime(value.at) || !PAIN_ZONES.includes(value.zone)) return null;
    return {
      id: value.id,
      on: value.on,
      zone: value.zone,
      ...(isText(value.comment, 500) ? { comment: value.comment } : {}),
      ...(value.origin === "profil" ? { origin: "profil" } : {}),
      at: value.at,
    };
  }

  // Record daté. `on` : jour de la performance ; `at` : moment où il est
  // devenu la base des programmes ; `previous` : ancien record (null si aucun).
  function normalizeRecord(value) {
    if (!value || typeof value !== "object" || !isText(value.id) || !RECORD_KEYS.includes(value.key)) return null;
    const amount = value.value === null ? null : positive(value.value, 86400);
    if ((amount === null && value.value !== null) || !isISODate(value.on) || !isDateTime(value.at)) return null;
    return {
      id: value.id,
      key: value.key,
      value: amount,
      previous: positive(value.previous, 86400),
      on: value.on,
      at: value.at,
      source: value.source === "seance" ? "seance" : "saisie",
      ...(isText(value.session) ? { session: value.session } : {}),
    };
  }

  // Indicateur physiologique : une allure est en secondes par km.
  function normalizeVital(value) {
    if (!value || typeof value !== "object" || !isText(value.id) || !Object.hasOwn(VITALS, value.kind)) return null;
    const { units } = VITALS[value.kind];
    const amount = Number(value.value);
    if (!Object.hasOwn(units, value.unit) || !Number.isFinite(amount) || amount < units[value.unit][0] || amount > units[value.unit][1]) return null;
    if (!isISODate(value.on) || !isDateTime(value.at) || !Object.hasOwn(SOURCES, value.source)) return null;
    return { id: value.id, kind: value.kind, value: amount, unit: value.unit, on: value.on, source: value.source, at: value.at };
  }

  // Kilomètres courus par semaine (format 4) : déclarés par le membre au
  // Dashboard, ou retenus à la fin d'un programme HYROX (`program`).
  const WEEKLY_KM = Object.freeze({ min: 5, max: 200 });
  function normalizeWeeklyKm(value) {
    if (!value || typeof value !== "object" || !isText(value.id) || !isISODate(value.on) || !isDateTime(value.at)) return null;
    if (typeof value.km !== "number" || !(value.km >= WEEKLY_KM.min && value.km <= WEEKLY_KM.max)) return null;
    return { id: value.id, km: value.km, on: value.on, ...(PROGRAMS.includes(value.program) ? { program: value.program } : {}), at: value.at };
  }

  // Course HYROX gardée dans l'historique (js/hyrox-races.js) : ses temps, sa
  // catégorie et son lieu. Celle qui compte pour les badges n'y est pas : elle
  // est dans js/hyrox-race-data.js.
  const RACE_SEGMENTS = ["run1", "skiErg", "run2", "sledPush", "run3", "sledPull", "run4", "burpees", "run5", "row", "run6", "farmersCarry", "run7", "sandbagLunges", "run8", "wallBalls"];
  function normalizeHyroxRace(value) {
    if (!value || typeof value !== "object" || !isText(value.id) || !isDateTime(value.at)) return null;
    const { profile } = value;
    if (!profile || !["format", "division", "gender", "ageGroup"].every((key) => isText(profile[key], 20))) return null;
    const isTime = (seconds) => Number.isInteger(seconds) && seconds > 0 && seconds <= 86400;
    const known = (seconds) => (isTime(seconds) ? seconds : null);
    return {
      id: value.id,
      at: value.at,
      profile: { format: profile.format, division: profile.division, gender: profile.gender, ageGroup: profile.ageGroup },
      times: Object.fromEntries(RACE_SEGMENTS.filter((id) => isTime(value.times?.[id])).map((id) => [id, value.times[id]])),
      totalSeconds: known(value.totalSeconds),
      runTotalSeconds: known(value.runTotalSeconds),
      roxzoneSeconds: known(value.roxzoneSeconds),
      bestRunSeconds: known(value.bestRunSeconds),
      penaltySeconds: Number.isInteger(value.penaltySeconds) && value.penaltySeconds >= 0 && value.penaltySeconds <= 3600 ? value.penaltySeconds : 0,
      raceId: isText(value.raceId, 80) ? value.raceId : null,
    };
  }

  // Dictionnaire { identifiant: valeur }, sans les entrées invalides.
  const normalizeMap = (value, isValid) =>
    Object.fromEntries(Object.entries(value && typeof value === "object" && !Array.isArray(value) ? value : {}).filter(([key, entry]) => isText(key, 300) && isValid(entry)));

  // État complet : séances validées, date de départ des blocs sans objectif
  // daté et programmes validés (« programs », absent des anciens journaux :
  // aucun programme n'est alors validé). S'y ajoutent, absents tant qu'ils sont
  // vides : records datés (records), records refusés (declined : « séance|clé »
  // -> valeur), séances commencées (open : séance -> début), programmes
  // terminés (past) et indicateurs physiologiques (vitals).
  // Format 3 : évaluations (assessments), douleurs (pains), douleurs résolues
  // (painsResolved : douleur -> date) et réponses du membre (acks : sujet -> date-heure).
  // Format 4 : kilomètres courus par semaine (weeklyKm).
  // Format 6 : historique des courses HYROX (hyroxRaces).
  const LISTS = { records: normalizeRecord, past: normalizePast, vitals: normalizeVital, assessments: normalizeAssessment, pains: normalizePain, weeklyKm: normalizeWeeklyKm, hyroxRaces: normalizeHyroxRace };
  const MAPS = { declined: (value) => positive(value, 86400) !== null, open: isDateTime, painsResolved: isISODate, acks: isDateTime };
  // Journal déjà lu, gardé tant que son texte n'a pas changé (autre onglet et
  // synchronisation compris) : il est consulté des centaines de fois par page.
  let cache = { serialized: undefined, state: null };
  function readState() {
    const empty = () => ({
      sessions: [],
      starts: {},
      programs: {},
      ...Object.fromEntries(Object.keys(LISTS).map((name) => [name, []])),
      ...Object.fromEntries(Object.keys(MAPS).map((name) => [name, {}])),
    });
    let serialized;
    try {
      serialized = localStorage.getItem(STORAGE_KEY);
    } catch (error) {
      console.warn("Journal d'entraînement inaccessible.", error);
      return empty();
    }
    if (cache.serialized !== serialized) cache = { serialized, state: parseState(serialized, empty()) };
    return { ...cache.state };
  }
  function parseState(serialized, state) {
    if (serialized === null) return state;
    try {
      const parsed = JSON.parse(serialized);
      const sessions = Array.isArray(parsed?.sessions) ? parsed.sessions.map(normalizeSession).filter(Boolean) : [];
      const starts = {};
      const programs = {};
      PROGRAMS.forEach((program) => {
        if (isISODate(parsed?.starts?.[program])) starts[program] = parsed.starts[program];
        const active = normalizeActive(parsed?.programs?.[program]);
        if (active) programs[program] = active;
      });
      Object.entries(LISTS).forEach(([name, normalize]) => {
        state[name] = (Array.isArray(parsed?.[name]) ? parsed[name] : []).map(normalize).filter(Boolean);
      });
      Object.entries(MAPS).forEach(([name, isValid]) => {
        state[name] = normalizeMap(parsed?.[name], isValid);
      });
      return { ...state, format: Number(parsed?.format) || 0, sessions, starts, programs };
    } catch (error) {
      // Journal illisible : on repart d'un journal vide sans casser la page.
      console.warn("Journal d'entraînement illisible, il est ignoré.", error);
      return state;
    }
  }

  const readAll = () => readState().sessions;

  // Aucune séance n'est jamais retirée pour faire de la place : si le stockage
  // du navigateur est plein, l'écriture échoue et la page l'annonce.
  function writeState({ sessions, starts, programs, format, ...rest }) {
    if (format > FORMAT) throw Object.assign(new Error("Une nouvelle version du site est en ligne : recharge la page avant d'enregistrer."), { outdated: true });
    const sorted = [...sessions].sort((a, b) => a.date.localeCompare(b.date));
    const extras = Object.entries(rest).filter(([, value]) => Object.keys(value).length);
    const serialized = JSON.stringify({ format: FORMAT, sessions: sorted, starts, programs, ...Object.fromEntries(extras) });
    try {
      localStorage.setItem(STORAGE_KEY, serialized);
    } catch {
      // Stockage plein : le journal passe avant sa copie de sécurité.
      localStorage.removeItem(SAFE_KEY);
      localStorage.setItem(STORAGE_KEY, serialized);
    }
  }

  // Bloc répété sans date cible (Physique, ou SBD et HYROX sans objectif) :
  // la première visite fixe le départ, puis les blocs s'enchaînent.
  // Renvoie l'identifiant du bloc en cours et sa semaine.
  function cycle(program, length) {
    const todayISO = localISO(new Date());
    const state = readState();
    let start = state.starts[program];
    if (!start) {
      start = todayISO;
      try {
        writeState({ ...state, starts: { ...state.starts, [program]: start } });
      } catch (error) {
        console.warn("Impossible d'enregistrer le départ du bloc.", error);
      }
    }
    const elapsedDays = Math.round((new Date(`${todayISO}T00:00:00`) - new Date(`${start}T00:00:00`)) / 86400000);
    const elapsedWeeks = Math.max(0, Math.floor(elapsedDays / 7));
    const index = Math.floor(elapsedWeeks / length);
    // `start` : premier jour du bloc en cours (pour dater ses séances).
    return { plan: `bloc-${start}-${index}`, current: elapsedWeeks % length, index, start: addDaysISO(start, 7 * length * index) };
  }

  const hasCycle = (program) => Boolean(readState().starts[program]);

  // ---- Programme validé -----------------------------------------------------
  // Une fois le questionnaire validé, le programme est enregistré : il ne peut
  // plus être recréé tant qu'il n'est pas abandonné.
  function activeProgram(program) {
    const active = readState().programs[program];
    return active ? { ...active, settings: { ...active.settings } } : null;
  }

  // Valide un programme : ses réglages sont figés et son bloc démarre aujourd'hui.
  // Refusé si un autre programme du même pilier est actif : le membre le
  // clôture d'abord, il n'est jamais remplacé d'office (R-0 § 3.4).
  // `config` : données du moteur (dont `engine`, version du calcul), jamais
  // relues comme des réglages du questionnaire.
  function activate(program, settings = {}, config = {}) {
    if (!PROGRAMS.includes(program)) throw new Error("Programme inconnu.");
    const state = readState();
    const other = activeInPillar(program, state.programs);
    if (other) {
      throw Object.assign(new Error("Un autre programme de ce pilier est déjà en cours : termine-le ou abandonne-le d'abord."), { pillar: pillarOf(program), active: other });
    }
    const since = localISO(new Date());
    const active = { since, settings: normalizeSettings(settings) };
    const engine = normalizeConfig(config);
    if (Object.keys(engine).length) active.config = engine;
    writeState({
      ...state,
      starts: { ...state.starts, [program]: since },
      programs: { ...state.programs, [program]: active },
    });
    emit({ program, active: true });
    return { since, settings: { ...active.settings } };
  }

  // Fusionne des réglages dans ceux du programme validé, sans toucher à la date
  // de validation ni au départ du bloc. Renvoie null si le programme n'est pas validé.
  function updateSettings(program, settings = {}) {
    const state = readState();
    const active = state.programs[program];
    if (!active) return null;
    const updated = { ...active, settings: normalizeSettings({ ...active.settings, ...settings }) };
    writeState({ ...state, programs: { ...state.programs, [program]: updated } });
    emit({ program });
    return { since: updated.since, settings: { ...updated.settings } };
  }

  // Enregistre le calendrier du plan affiché. Sans événement, comme le départ
  // d'un bloc : ce n'est pas une modification du membre, et la date de
  // synchronisation ne doit pas changer à la simple ouverture d'une page.
  function saveAgenda(program, agenda) {
    const state = readState();
    const active = state.programs[program];
    const normalized = normalizeAgenda(agenda);
    if (!active || !normalized || JSON.stringify(active.agenda) === JSON.stringify(normalized)) return;
    try {
      writeState({ ...state, programs: { ...state.programs, [program]: { ...active, agenda: normalized } } });
    } catch (error) {
      console.warn("Calendrier du programme non enregistré.", error);
    }
  }

  // Nouveau contenu des séances HYROX (stations plus exigeantes, tendons et
  // mobilité) : `config.contentFrom` porte la date à partir de laquelle il
  // s'applique, posée à la validation ou quand le membre met son programme à
  // jour. Sans elle, le plan ne change pas. `config.tendonsFrom` fait de même
  // pour le second travail des tendons, au jour 3 (js/hybrid-program.js).
  // `extra` : dates propres au programme ; une date déjà posée ne bouge pas.
  function refreshContent(program, extra = {}) {
    const state = readState();
    const active = state.programs[program];
    if (!active) return false;
    const today = localISO(new Date());
    const config = normalizeConfig({ contentFrom: today, tendonsFrom: today, ...extra, ...active.config });
    writeState({ ...state, programs: { ...state.programs, [program]: { ...active, config } } });
    emit({ program });
    return true;
  }
  // Programme HYROX déjà en cours : ses kilomètres montent à partir de cette
  // semaine (js/weekly-km.js). Les semaines terminées ne changent pas.
  function startWeeklyKm(program, km) {
    const state = readState();
    const active = state.programs[program];
    if (!active) return false;
    const config = normalizeConfig({ ...active.config, weeklyKm: km, kmFrom: localISO(new Date()) });
    writeState({ ...state, programs: { ...state.programs, [program]: { ...active, config } } });
    emit({ program });
    return true;
  }
  // Objectif de kilomètres par semaine d'un programme en cours (js/weekly-km.js),
  // à partir de cette semaine. Les choix précédents restent, « date:km », car
  // les semaines terminées en dépendent. `km` : kilomètres de départ.
  function setKmGoal(program, km, goal) {
    const state = readState();
    const active = state.programs[program];
    if (!active) return false;
    const today = localISO(new Date());
    const start = active.config?.weeklyKm ? {} : { weeklyKm: km, kmFrom: today };
    const earlier = (active.config?.kmGoals ?? []).filter((entry) => !entry.startsWith(`${today}:`));
    const config = normalizeConfig({ ...active.config, ...start, kmGoals: [...earlier, `${today}:${goal}`].slice(-20) });
    writeState({ ...state, programs: { ...state.programs, [program]: { ...active, config } } });
    emit({ program });
    return true;
  }
  // Vrai pour une semaine qui se termine à cette date ou après.
  const hasNewContent = (active, weekStart, key = "contentFrom") => isISODate(active?.config?.[key]) && addDaysISO(weekStart, 6) >= active.config[key];

  // ---- Semaines allégées ------------------------------------------------------
  const weekId = (plan, week) => `${plan}|${week}`;
  // `active` : programme validé, lu une seule fois par rendu (activeProgram).
  const isLight = (active, plan, week) => Boolean(active?.light?.includes(weekId(plan, week)));
  const isReviewed = (active, plan, week) => active?.reviewed === weekId(plan, week);
  // Réponse au bilan de la semaine `reviewed` : la semaine `light` est allégée
  // (nombre) ou le programme est gardé tel quel (null).
  function answerReview(program, plan, reviewed, light = null) {
    const state = readState();
    const active = state.programs[program];
    if (!active) return false;
    const weeks = new Set(active.light ?? []);
    if (light !== null) weeks.add(weekId(plan, light));
    const updated = normalizeActive({ ...active, light: [...weeks], reviewed: weekId(plan, reviewed) });
    writeState({ ...state, programs: { ...state.programs, [program]: updated } });
    emit({ program });
    return true;
  }
  // Allège une semaine sans répondre au bilan (cumul de plusieurs programmes).
  function lightenWeek(program, plan, week) {
    const state = readState();
    const active = state.programs[program];
    if (!active) return false;
    const light = [...new Set([...(active.light ?? []), weekId(plan, week)])];
    writeState({ ...state, programs: { ...state.programs, [program]: normalizeActive({ ...active, light }) } });
    emit({ program });
    return true;
  }
  // Remet une semaine allégée à son volume normal.
  function restoreWeek(program, plan, week) {
    const state = readState();
    const active = state.programs[program];
    if (!active) return false;
    const light = (active.light ?? []).filter((entry) => entry !== weekId(plan, week));
    writeState({ ...state, programs: { ...state.programs, [program]: normalizeActive({ ...active, light }) } });
    emit({ program });
    return true;
  }

  // Rang qui dose le volume à une date : celui de la validation, ou le nouveau
  // rang accepté (nextRank) à partir de rankFrom.
  function rankAt(active, date) {
    const settings = active?.settings;
    if (!settings) return null;
    return (settings.nextRank && isISODate(settings.rankFrom) && date >= settings.rankFrom ? settings.nextRank : settings.rank) ?? null;
  }

  // Autre programme actif du même pilier (le premier trouvé), sinon null.
  const activeInPillar = (program, programs) =>
    Object.keys(programs).find((other) => other !== program && pillarOf(other) === pillarOf(program)) ?? null;
  // Programmes actifs d'un pilier (plus d'un : paire héritée d'avant la refonte).
  const activeOfPillar = (pillar) => Object.keys(readState().programs).filter((program) => pillarOf(program) === pillar);
  // Programmes passés (Historique), du plus récemment clôturé au plus ancien :
  // copies avec leur motif et leur auteur lus par closure. Ne modifie rien.
  const pastPrograms = () =>
    readState()
      .past.map((entry) => ({ id: entry.id, program: entry.program, since: entry.since, until: entry.until, settings: { ...entry.settings }, ...(entry.agenda ? { agenda: entry.agenda } : {}), ...closure(entry) }))
      .sort((a, b) => b.until.localeCompare(a.until) || b.since.localeCompare(a.since) || a.id.localeCompare(b.id));

  // Clôture le programme en cours (R-0 § 3.3) : il rejoint les programmes
  // passés avec son motif (`completed` ou `abandoned`) et son auteur (`member`
  // ou `auto`), et toutes ses séances restent dans l'historique. Un programme
  // validé le jour même partage son identifiant (« plan ») avec le suivant :
  // ses séances sont rangées sous un autre identifiant, sans rien changer à
  // leurs résultats.
  function close(program, { reason, by = "member", plan } = {}) {
    if (!CLOSE_REASONS.includes(reason) || !CLOSED_BY.includes(by)) throw new Error("Clôture invalide.");
    const state = readState();
    const active = state.programs[program];
    if (!active) return false;
    const programs = { ...state.programs };
    delete programs[program];
    const starts = { ...state.starts };
    delete starts[program];
    const until = localISO(new Date());
    const order = state.past.filter((entry) => entry.program === program && entry.since === active.since).length + 1;
    let { sessions, open, records, declined } = state;
    let agenda = active.agenda;
    if (active.since === until && plan) {
      const kept = `${plan.slice(0, 70)}~${order}`;
      const isOurs = (entry) => entry.program === program && entry.plan === plan;
      sessions = sessions.map((entry) => (isOurs(entry) ? { ...entry, plan: kept, id: sessionId(program, kept, entry.week, entry.day) } : entry));
      // Débuts, records et refus suivent leur séance.
      const moved = (id) => (id.startsWith(`${program}|${plan}|`) ? `${program}|${kept}|${id.slice(program.length + plan.length + 2)}` : id);
      const moveKeys = (map) => Object.fromEntries(Object.entries(map).map(([id, value]) => [moved(id), value]));
      open = moveKeys(open);
      declined = moveKeys(declined);
      records = records.map((entry) => (entry.session ? { ...entry, session: moved(entry.session) } : entry));
      if (agenda?.plan === plan) agenda = { ...agenda, plan: kept };
    }
    const weeklyKm = [...state.weeklyKm, ...keptKm(state, program, active, until, order)];
    const past = [...state.past, { ...active, ...(agenda ? { agenda } : {}), id: `${program}|${active.since}|${order}`, program, until, reason, closedBy: by }];
    writeState({ ...state, sessions, open, records, declined, past, weeklyKm, starts, programs });
    emit({ program, active: false, reason });
    return true;
  }

  // Kilomètres retenus à la fin d'un programme HYROX ou Course : ceux de sa plus grosse
  // semaine vraiment faite (au moins trois quarts des séances), s'ils dépassent
  // la valeur connue. Une valeur saisie par le membre pendant le programme n'est
  // jamais remplacée. Le même identifiant sur tous les appareils.
  function keptKm(state, program, active, until, order) {
    const { plan, km, counts } = active.agenda ?? {};
    if (!km || !active.config?.weeklyKm) return [];
    const done = counts.map((_, week) => state.sessions.filter((entry) => entry.program === program && entry.plan === plan && entry.week === week && !isRaceDay(entry) && isPerformed(entry)).length);
    // Bloc répété sans date : son départ vient déjà des semaines faites avant.
    const { start, end } = active.agenda;
    const carried = !end && start > (active.config.kmFrom ?? active.since) ? km[0] : 0;
    const reached = Math.round(Math.max(carried, ...km.filter((_, week) => counts[week] && done[week] >= counts[week] * 0.75)));
    const last = latestKm(state.weeklyKm);
    if (reached <= active.config.weeklyKm || (last && (reached <= last.km || last.on > (active.config.kmFrom ?? active.since)))) return [];
    const entry = normalizeWeeklyKm({ id: `${program}|${active.since}|${order}`, km: Math.min(reached, WEEKLY_KM.max), on: until, program, at: new Date().toISOString() });
    return entry ? [entry] : [];
  }

  // « Abandonner le programme » (nom d'origine, gardé pour les pages).
  const abandon = (program, plan) => close(program, { reason: "abandoned", by: "member", plan });

  // Fin automatique (R-0 § 3.3), seulement pour un programme daté
  // (agenda.end) : clôturé « terminé » quand toutes ses séances prévues sont
  // faites (verdict autre que « absente »), sinon 7 jours après sa date de fin.
  // Pendant ces 7 jours, il reste actif et toute séance s'enregistre. Sans
  // calendrier (page jamais ouverte), jamais clôturé d'office. Idempotente :
  // renvoie les programmes clôturés (liste vide le plus souvent).
  // La course du HYROX à une séance par jour n'est pas une séance prévue : ce
  // programme attend son résultat (RACE_DAY) avant de se clôturer.
  function settle(now = new Date()) {
    const todayISO = localISO(now);
    const closed = [];
    Object.entries(readState().programs).forEach(([program, active]) => {
      const agenda = active.agenda;
      if (!agenda?.end) return;
      const planned = agenda.counts.reduce((sum, count) => sum + count, 0);
      const performed = readState().sessions.filter((session) => session.program === program && session.plan === agenda.plan && isPerformed(session));
      const done = new Set(performed.filter((session) => !isRaceDay(session)).map((session) => session.id)).size;
      const allDone = planned > 0 && done >= planned && (program !== "hyrox" || performed.some(isRaceDay));
      if (!allDone && todayISO <= addDaysISO(agenda.end, 7)) return;
      try {
        if (close(program, { reason: "completed", by: "auto", plan: agenda.plan })) closed.push(program);
      } catch (error) {
        console.warn("Fin du programme non enregistrée.", error);
      }
    });
    return closed;
  }

  function emit(detail) {
    window.dispatchEvent(new CustomEvent("luxafit:trainingchange", { detail }));
  }

  // Enregistre (ou remplace) le résultat d'une séance.
  function record(session) {
    const normalized = normalizeSession({ ...session, date: session.date || new Date().toISOString() });
    if (!normalized) throw new Error("Séance invalide : elle n'a pas été enregistrée.");
    const state = readState();
    const sessions = state.sessions.filter((entry) => entry.id !== normalized.id);
    sessions.push(normalized);
    const open = { ...state.open };
    delete open[normalized.id];
    writeState({ ...state, sessions, open });
    emit({ program: normalized.program, id: normalized.id });
    return normalized;
  }

  function remove(program, plan, week, day) {
    const id = sessionId(program, plan, week, day);
    const state = readState();
    const kept = state.sessions.filter((entry) => entry.id !== id);
    if (kept.length === state.sessions.length) return false;
    writeState({ ...state, sessions: kept });
    emit({ program, id });
    return true;
  }

  // ---- Séance commencée ------------------------------------------------------
  // Le mode séance note le début : une séance jamais enregistrée reste ainsi
  // « commencée ». Sans événement : le programme ne change pas.
  function markStarted(program, plan, week, day) {
    const id = sessionId(program, plan, week, day);
    const state = readState();
    if (state.open[id] || state.sessions.some((entry) => entry.id === id)) return;
    try {
      writeState({ ...state, open: { ...state.open, [id]: new Date().toISOString() } });
    } catch (error) {
      console.warn("Début de séance non enregistré.", error);
    }
  }
  const startedAt = (program, plan, week, day) => readState().open[sessionId(program, plan, week, day)] ?? null;
  // Statut d'une séance du plan : prevue, commencee, puis le verdict de la
  // séance terminée (reussie, partielle, ratee) ou absente si rien n'a été fait.
  function sessionStatus(program, plan, week, day) {
    const session = get(program, plan, week, day);
    if (session) return sessionVerdict(session);
    return startedAt(program, plan, week, day) ? "commencee" : "prevue";
  }

  // ---- Records datés ---------------------------------------------------------
  // Ajoute des records au registre (jamais modifié ensuite). Un record tiré
  // d'une séance garde le même identifiant sur tous les appareils : accepté
  // deux fois, il n'est compté qu'une fois.
  function addRecords(entries) {
    const at = new Date().toISOString();
    const added = entries
      .map((entry) => normalizeRecord({ on: localISO(new Date()), ...entry, at, id: entry.session ? `${entry.session}|${entry.key}|${entry.value}` : `${entry.key}|${at}` }))
      .filter(Boolean);
    if (!added.length) return;
    const state = readState();
    const ids = new Set(added.map(({ id }) => id));
    writeState({ ...state, records: [...state.records.filter(({ id }) => !ids.has(id)), ...added] });
    emit({ records: true });
  }
  const records = (key) => readState().records.filter((entry) => !key || entry.key === key).sort((a, b) => a.at.localeCompare(b.at));
  const lastRecord = (keys) => readState().records.reduce((last, entry) => (keys.includes(entry.key) && (!last || entry.at > last.at) ? entry : last), null);
  // Le membre ne veut pas de ce record : la question ne revient pas, sauf si la
  // séance est corrigée avec une meilleure valeur.
  const declinedRecord = (session, key) => readState().declined[`${session}|${key}`] ?? null;
  function declineRecord(session, key, value) {
    const state = readState();
    writeState({ ...state, declined: { ...state.declined, [`${session}|${key}`]: value } });
    emit({ records: true });
  }

  // ---- Progression de la Force sans objectif daté ------------------------------
  // Kilos acceptés depuis le dernier record du mouvement : un nouveau record
  // les remplace.
  function progressOf(program, lift) {
    const entry = readState().programs[program]?.progress?.lifts[lift];
    return entry && entry.at > (lastRecord([lift])?.at ?? "") ? entry : null;
  }
  // Réponse à un bloc réussi : `steps` donne les kilos ajoutés par mouvement
  // ({} : les charges sont gardées).
  function answerProgress(program, plan, steps) {
    const state = readState();
    const active = state.programs[program];
    if (!active) return false;
    const at = new Date().toISOString();
    const known = { ...active.progress?.lifts };
    Object.entries(steps).forEach(([lift, kilos]) => {
      known[lift] = { kg: (progressOf(program, lift)?.kg ?? 0) + kilos, at };
    });
    writeState({ ...state, programs: { ...state.programs, [program]: { ...active, progress: { answered: plan, lifts: known } } } });
    emit({ program });
    return true;
  }

  // Réponses du membre à une question posée une fois (ex. « limitations »).
  const acks = () => ({ ...readState().acks });
  function acknowledge(subject) {
    if (!isText(subject, 40)) return false;
    const state = readState();
    writeState({ ...state, acks: { ...state.acks, [subject]: new Date().toISOString() } });
    emit({ acks: true });
    return true;
  }

  // ---- Indicateurs physiologiques ----------------------------------------------
  // Chaque mesure s'ajoute aux précédentes.
  const vitals = (kind) =>
    readState()
      .vitals.filter((entry) => !kind || entry.kind === kind)
      .sort((a, b) => a.on.localeCompare(b.on) || a.at.localeCompare(b.at));
  function addVital(entry) {
    const at = new Date().toISOString();
    const vital = normalizeVital({ ...entry, at, id: `${entry.kind}|${at}` });
    if (!vital) return null;
    const state = readState();
    writeState({ ...state, vitals: [...state.vitals, vital] });
    emit({ vitals: true });
    return vital;
  }
  // Retire une mesure saisie par erreur, à la demande du membre.
  function removeVital(id) {
    const state = readState();
    writeState({ ...state, vitals: state.vitals.filter((entry) => entry.id !== id) });
    emit({ vitals: true });
  }

  // ---- Courses HYROX ------------------------------------------------------------
  const hyroxRaces = () => JSON.parse(JSON.stringify(readState().hyroxRaces));
  // Ajoute une course, ou remplace celle dont l'identifiant est donné. Une course
  // corrigée change d'identifiant : la synchronisation garde ainsi la correction,
  // et non la version d'un autre appareil.
  function saveHyroxRace(race, replacedId = null) {
    const state = readState();
    const at = state.hyroxRaces.find(({ id }) => id === replacedId)?.at ?? new Date().toISOString();
    const entry = normalizeHyroxRace({ ...race, id: `course|${crypto.randomUUID()}`, at });
    if (!entry) throw new Error("Cette course HYROX est illisible.");
    writeState({ ...state, hyroxRaces: [...state.hyroxRaces.filter(({ id }) => id !== replacedId), entry] });
    emit({ hyroxRaces: true });
    return entry.id;
  }
  function removeHyroxRace(id) {
    const state = readState();
    writeState({ ...state, hyroxRaces: state.hyroxRaces.filter((entry) => entry.id !== id) });
    emit({ hyroxRaces: true });
  }

  // ---- Kilomètres par semaine ---------------------------------------------------
  // Chaque valeur s'ajoute aux précédentes ; la dernière compte.
  const latestKm = (entries) => entries.reduce((last, entry) => (!last || entry.on > last.on || (entry.on === last.on && entry.at > last.at) ? entry : last), null);
  const weeklyKm = () => latestKm(readState().weeklyKm);
  function addWeeklyKm(km) {
    const at = new Date().toISOString();
    const entry = normalizeWeeklyKm({ id: `membre|${at}`, km, on: localISO(new Date()), at });
    if (!entry) return null;
    const state = readState();
    writeState({ ...state, weeklyKm: [...state.weeklyKm, entry] });
    emit({ weeklyKm: true });
    return entry;
  }

  // ---- Notes musculaires (Musculation V2, conception § 3.2) --------------------
  // Les évaluations s'ajoutent les unes aux autres : aucune n'est remplacée.
  // Rangées de la plus ancienne à la plus récente (date, enregistrement, id).
  const assessments = () =>
    readState()
      .assessments.slice()
      .sort((a, b) => a.on.localeCompare(b.on) || a.at.localeCompare(b.at) || a.id.localeCompare(b.id))
      .map((entry) => JSON.parse(JSON.stringify(entry)));
  // La note (overall) est calculée par l'appelant (LuxaPhysiqueEngine.scoreAssessment).
  // Refusée : sans aucun groupe évalué ou datée après aujourd'hui.
  function addAssessment({ on, overall, muscles } = {}) {
    const at = new Date().toISOString();
    const entry = normalizeAssessment({ id: `assessment|${at}`, on, overall, muscles, at });
    if (!entry || !Object.keys(entry.muscles).length || entry.on > localISO(new Date())) return null;
    const state = readState();
    writeState({ ...state, assessments: [...state.assessments, entry] });
    emit({ assessments: true });
    return JSON.parse(JSON.stringify(entry));
  }

  function get(program, plan, week, day) {
    const id = sessionId(program, plan, week, day);
    return readAll().find((entry) => entry.id === id) || null;
  }

  function list(program, plan) {
    return readAll().filter(
      (entry) => (!program || entry.program === program) && (!plan || entry.plan === plan),
    );
  }

  // Historique d'un exercice (du plus ancien au plus récent).
  function itemHistory(program, key, plan) {
    const out = [];
    list(program, plan).forEach((session) => {
      session.items
        .filter((item) => item.key === key)
        .forEach((item) => out.push({ ...item, week: session.week, day: session.day, date: session.date, feel: session.feel, rpe: session.rpe, pain: session.pain, verdict: sessionVerdict(session) }));
    });
    return out;
  }

  // ---- Estimations ----------------------------------------------------------
  // 1RM estimé (formule d'Epley) à partir d'une charge et de répétitions
  // réalisées, en comptant les répétitions gardées en réserve.
  function estimateOneRepMax(load, reps, reserve = 0) {
    const total = reps + reserve;
    if (!(load > 0) || !(total > 0)) return null;
    return total <= 1 ? load : load * (1 + total / 30);
  }

  // L'objectif d'une séance tient déjà compte de l'ajustement du moment
  // (target.factor, absent s'il vaut 1). Le rapport réalisé / prévu est ramené
  // au programme d'origine : sans cela, tenir une allure ralentie de 5 % la
  // ferait aussitôt remonter, et la correction resterait deux fois trop faible.
  const appliedFactor = (item) => item.target.factor ?? 1;

  // Rapport réalisé / prévu d'un exercice de force : 1 si la séance est
  // réussie comme prévu, moins de 1 si des répétitions ou de la charge ont
  // manqué. Une réussite pousse légèrement vers le haut (+1 %), un peu plus si
  // elle était facile ; jamais après une séance dure ou douloureuse. Effort de
  // 8 : hausse prudente (+0,5 %). 9 ou 10 sur une séance réussie : la charge est
  // gardée, sans baisser, car l'effort n'est pas un échec.
  const rpeRatio = (rpe) => (rpe <= 3 ? 1.02 : rpe <= 7 ? 1.01 : rpe === 8 ? 1.005 : 1);
  const DONE_RATIOS = { facile: 1.02, prevu: 1.01, dur: 1, "trop-dur": 0.97 };
  function strengthRatio(item) {
    if (item.kind !== "strength") return null;
    const { target, actual } = item;
    if (!target.reps) return null;
    if (item.done) {
      // Réussi plus lourd que prévu (mode séance) : la charge suit.
      const heavier = actual.load && target.load ? Math.max(1, actual.load / target.load) : 1;
      return (item.rpe ? rpeRatio(item.rpe) : (DONE_RATIOS[item.feel] ?? 1.01)) * heavier;
    }
    const load = actual.load || target.load;
    const reps = actual.reps;
    // Aucune répétition : la plus forte baisse prévue pour une séance.
    if (reps === 0) return 0.9;
    if (!reps) return null;
    if (!target.load || !load) return Math.max(0.5, reps / target.reps);
    const planned = estimateOneRepMax(target.load, target.reps, target.rir || 0);
    const done = estimateOneRepMax(load, reps, 0);
    return planned && done ? done / planned : null;
  }

  // Rapport de vitesse réalisée / vitesse prévue (course à pied).
  function speedRatio(item) {
    if (item.kind !== "run" || !item.target.speed) return null;
    if (item.actual.speed) return item.actual.speed / item.target.speed;
    return item.done ? 1 : null;
  }

  // Même rapport, corrigé par le ressenti : courir plus vite que prévu ne
  // fait pas monter les allures si la séance était dure ou douloureuse.
  function feltSpeedRatio(item, session) {
    const ratio = speedRatio(item);
    if (ratio === null) return null;
    const level = effortLevel(session);
    if (level === 4 && !session.rpe) return Math.min(1, ratio) * 0.98;
    if (level >= 3 || session.pain) return Math.min(1, ratio);
    return level === 1 ? ratio * 1.01 : ratio;
  }

  const average = (values) => (values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null);
  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

  // Moment où la base d'un calcul a changé (nouveau record, hausse acceptée) :
  // elle contient déjà les progrès des séances d'avant, qui ne comptent plus.
  const BASED_ON_RECORDS = ["sbd", "hyrox", "hybrid"];
  const baseSince = (keys) => lastRecord(keys)?.at ?? "";

  // Ajustement des charges d'un exercice à partir des 3 dernières séances.
  // Renvoie { factor, samples, lastFailed, failStreak, last }.
  // Échec, douleur, effort de 9 ou 10, ou séance partielle de Force : la charge
  // ne monte pas après cette séance, même si un ancien échec sort de la moyenne.
  function strengthAdjustment(program, key, plan) {
    // Un exercice passé (mode séance) n'est ni réussi ni manqué.
    const since = BASED_ON_RECORDS.includes(program) ? [baseSince([key]), progressOf(program, key)?.at ?? ""].sort()[1] : "";
    const history = itemHistory(program, key, plan).filter((item) => item.kind === "strength" && item.date > since && (item.done || item.actual.reps !== undefined));
    // Seule une baisse se reporte : les hausses repartent du programme, qui
    // prévoit déjà sa propre progression.
    const isBlocked = (item) => !item.done || item.pain || item.rpe >= 9 || (program === "sbd" && item.verdict !== "reussie");
    const ratios = [];
    let factor = 1;
    history.forEach((item) => {
      const ratio = strengthRatio(item);
      if (ratio === null) return;
      const blocked = isBlocked(item);
      ratios.push((blocked ? Math.min(1, ratio) : ratio) * Math.min(1, appliedFactor(item)));
      const next = clamp(average(ratios.slice(-3)), 0.9, 1.05);
      factor = blocked ? Math.min(factor, next) : next;
    });
    let failStreak = 0;
    for (let index = history.length - 1; index >= 0 && !history[index].done; index -= 1) failStreak += 1;
    const last = history[history.length - 1] || null;
    return {
      factor,
      samples: Math.min(3, ratios.length),
      lastFailed: Boolean(last && !last.done),
      failStreak,
      last,
    };
  }

  // Ajustement des allures (facteur appliqué à la vitesse prévue). Les
  // footings faciles (clé terminée par « -easy ») ne servent pas de repère :
  // les courir lentement est voulu. `keys` : records d'où partent les allures.
  function speedAdjustment(program, plan, keys = []) {
    const since = baseSince(keys);
    const ratios = [];
    list(program, plan).forEach((session) => {
      if (session.date <= since) return;
      session.items.forEach((item) => {
        if (item.key.endsWith("-easy")) return;
        const ratio = feltSpeedRatio(item, session);
        if (ratio !== null) ratios.push({ ratio: ratio * appliedFactor(item), date: session.date });
      });
    });
    ratios.sort((a, b) => a.date.localeCompare(b.date));
    const recent = ratios.slice(-3).map((entry) => entry.ratio);
    return { factor: recent.length ? clamp(average(recent), 0.92, 1.05) : 1, samples: recent.length };
  }

  // Ajustement d'un temps cible (station HYROX) : > 1 si tu as été plus lent,
  // < 1 si tu as été plus rapide. Les temps cibles partent du chrono HYROX.
  // Moyenne des 3 dernières séances ; mais un temps noté à 10 % ou plus de
  // l'annonce devient aussitôt le nouveau repère, et les séances d'avant ne
  // comptent plus. Avec une douleur, le temps visé ne raccourcit jamais.
  const BIG_TIME_GAP = 0.1;
  // `before` (facultatif) : seulement les séances notées avant cette date.
  function timeAdjustment(program, key, before) {
    const since = baseSince(["hyrox"]);
    let ratios = [];
    itemHistory(program, key).forEach((item) => {
      if (before && item.date >= before) return;
      if (item.kind !== "time" || !item.target.seconds || item.date <= since) return;
      const applied = appliedFactor(item);
      const { seconds } = item.actual;
      if (!seconds && !item.done) return;
      // Sans temps noté : le repère reste le même (1 % de mieux si c'était facile).
      const easy = !seconds && applied >= 1 && effortLevel(item) < 3;
      const ratio = seconds ? (seconds / item.target.seconds) * applied : applied * (easy ? 0.99 : 1);
      const value = item.pain ? Math.max(1, ratio) : ratio;
      const isBig = seconds && Math.abs(seconds / item.target.seconds - 1) >= BIG_TIME_GAP;
      ratios = isBig ? [value] : [...ratios, value].slice(-3);
    });
    return { factor: ratios.length ? clamp(average(ratios), 0.5, 1.5) : 1, samples: ratios.length };
  }

  // Station trop facile, d'après le dernier temps noté : 0 (non), 1 (temps visé
  // raccourci d'au moins 10 %) ou 2 (d'au moins 20 %). Jamais après une séance
  // dure (effort de 8 ou plus) ou douloureuse : aller vite n'y était pas facile.
  function stationEase(program, key, before) {
    const { factor } = timeAdjustment(program, key, before);
    if (factor > 0.9) return 0;
    const last = itemHistory(program, key).findLast((item) => item.kind === "time" && item.actual.seconds && !(before && item.date >= before));
    if (!last || last.pain || effortLevel(last) >= 3) return 0;
    return factor > 0.8 ? 1 : 2;
  }

  // Temps d'une station dans un tour hybride ou une simulation : un détail du
  // tour, facultatif, qui ne compte pas dans les objectifs de la séance.
  // De même, les temps d'une course (race-…) détaillent son résultat.
  const isTimeDetail = (item, items) => item.kind === "time" && (item.key.startsWith("race-") || items.some((other) => other.kind === "rounds"));
  const goalsOf = (session) => session.items.filter((item) => !isTimeDetail(item, session.items));

  // Résultat de la course du HYROX à une séance par jour (js/program-result.js) :
  // rangé sous un jour qu'aucune séance n'utilise, jamais compté comme une séance.
  const RACE_DAY = 14;
  const isRaceDay = (session) => session.program === "hyrox" && session.day === RACE_DAY;

  // Numéro d'un jour dans le programme : la semaine 2 commence au jour 8.
  const dayNumber = (weekIndex, dayIndex) => weekIndex * 7 + dayIndex + 1;

  // Nombre de tours réalisé la dernière fois, si l'objectif a été manqué. Une
  // séance « Non fait » ne lève pas ce plafond : seule une réussite le peut.
  function roundsCap(program, key) {
    const history = itemHistory(program, key).filter((item) => item.kind === "rounds" && (item.done || item.actual.rounds));
    const last = history[history.length - 1];
    return last && !last.done && last.actual.rounds ? last.actual.rounds : null;
  }

  // Séance effectuée : au moins un exercice réussi ou un résultat réel. Quand
  // tout est « Non fait », elle reste dans le journal mais ne compte ni comme
  // une séance faite, ni comme une séance ratée.
  const isPerformed = (session) => session.items.some((item) => item.done || Object.keys(item.actual).length > 0);

  // Verdict d'une séance d'après ses objectifs atteints : tous -> réussie,
  // au moins la moitié -> partielle, sinon ratée. Rien de fait -> absente.
  function sessionVerdict(session) {
    const items = Array.isArray(session?.items) ? goalsOf(session) : [];
    if (items.length && !isPerformed(session)) return "absente";
    const done = items.filter((item) => item.done).length;
    if (items.length && done === items.length) return "reussie";
    return items.length && done >= Math.ceil(items.length / 2) ? "partielle" : "ratee";
  }

  // Écart trop grand : sur les 3 dernières séances effectuées du plan (hors
  // footings faciles et mobilité), au moins 2 ratées ou vitesse moyenne sous 95 % du
  // prévu. « sinceCount » = nombre de séances du plan (toutes, triées par
  // date) déjà validées au dernier choix : seules les séances prises en compte
  // qui viennent après sont nouvelles. Il en faut au moins 2, dont au moins
  // une ratée (ou une vitesse moyenne sous 95 % sur ces seules séances), pour
  // que l'alerte revienne : une fenêtre qui ne contient que d'anciens échecs,
  // des footings faciles ou de la mobilité ne la rouvre pas.
  function struggle(program, plan, sinceCount = 0) {
    const sessions = list(program, plan).sort((a, b) => a.date.localeCompare(b.date));
    const counts = (item) => !item.key.endsWith("-easy") && item.kind !== "check";
    const isConsidered = (session) => isPerformed(session) && session.items.some(counts);
    const failedIn = (group) => group.filter((session) => sessionVerdict(session) === "ratee").length;
    const ratioIn = (group) =>
      average(
        group
          .flatMap((session) => session.items)
          .filter((item) => counts(item) && item.kind === "run")
          .map(speedRatio)
          .filter((value) => value !== null),
      );
    const considered = sessions.filter(isConsidered).slice(-3);
    const failed = failedIn(considered);
    const ratio = ratioIn(considered);
    const total = sessions.length;
    const since = Number.isInteger(sinceCount) && sinceCount > 0 ? sinceCount : 0;
    const fresh = sessions.slice(since).filter(isConsidered);
    const freshFailed = failedIn(fresh);
    const freshRatio = ratioIn(fresh);
    const gap = considered.length === 3 && (failed >= 2 || (ratio !== null && ratio < 0.95));
    const freshGap = fresh.length >= 2 && (freshFailed >= 1 || (freshRatio !== null && freshRatio < 0.95));
    const tooHard = gap && (since === 0 || freshGap);
    return { tooHard, ratio, failed, considered: considered.length, total, fresh: fresh.length, freshFailed, freshRatio };
  }

  // Statistiques globales pour le Dashboard. Séances effectuées seulement ;
  // `skipped` compte les autres.
  function stats(now = new Date()) {
    const all = readAll();
    const sessions = all.filter(isPerformed);
    const items = sessions.flatMap(goalsOf);
    const monthAgo = now.getTime() - 28 * 86400000;
    const byProgram = Object.fromEntries(PROGRAMS.map((program) => [program, 0]));
    sessions.forEach((session) => {
      byProgram[session.program] += 1;
    });
    const succeeded = items.filter((item) => item.done).length;
    const weeks = new Set(
      sessions.map((session) => {
        const date = new Date(session.date);
        const monday = new Date(date.getFullYear(), date.getMonth(), date.getDate() - ((date.getDay() + 6) % 7));
        return monday.toDateString();
      }),
    );
    // Série : semaines consécutives (jusqu'à la semaine en cours) avec au moins une séance.
    let streak = 0;
    const cursor = new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((now.getDay() + 6) % 7));
    if (!weeks.has(cursor.toDateString())) cursor.setDate(cursor.getDate() - 7);
    while (weeks.has(cursor.toDateString())) {
      streak += 1;
      cursor.setDate(cursor.getDate() - 7);
    }
    const last = sessions.reduce((latest, session) => (!latest || session.date > latest.date ? session : latest), null);
    return {
      total: sessions.length,
      skipped: all.length - sessions.length,
      lastFourWeeks: sessions.filter((session) => new Date(session.date).getTime() >= monthAgo).length,
      successRate: items.length ? succeeded / items.length : null,
      byProgram,
      streak,
      last,
    };
  }

  // 1RM estimés d'un mouvement SBD, séance après séance ([{ date, value }]),
  // à partir des séances SBD, HYROX et Hybride validées.
  function oneRepMaxHistory(liftKey) {
    return ["sbd", "hyrox", "hybrid"]
      .flatMap((program) => itemHistory(program, liftKey))
      .map((item) => {
        const load = item.actual.load || item.target.load;
        const reps = item.done ? item.target.reps : item.actual.reps;
        const reserve = item.done ? item.target.rir || 0 : 0;
        return { date: item.date, value: estimateOneRepMax(load, reps, reserve) };
      })
      .filter((entry) => entry.value)
      .sort((a, b) => a.date.localeCompare(b.date));
  }

  // Meilleur 1RM estimé récent (8 dernières semaines), depuis le dernier record.
  function recentOneRepMax(liftKey, now = new Date()) {
    const since = now.getTime() - 56 * 86400000;
    const base = baseSince([liftKey]);
    const recent = oneRepMaxHistory(liftKey).filter((entry) => entry.date > base && new Date(entry.date).getTime() >= since);
    return recent.length ? Math.max(...recent.map((entry) => entry.value)) : null;
  }

  // À joindre à l'objectif d'une séance dont la charge, l'allure ou le temps a
  // été ajusté : { ...appliedTarget(facteur) }.
  const appliedTarget = (factor) => (factor && factor !== 1 ? { factor } : {});

  window.LuxaTrainingLog = Object.freeze({
    STORAGE_KEY,
    SAFE_KEY,
    FORMAT,
    PROGRAMS,
    FEELS,
    VITALS,
    SOURCES,
    effortLevel,
    record,
    remove,
    get,
    list,
    markStarted,
    startedAt,
    sessionStatus,
    addRecords,
    records,
    lastRecord,
    declinedRecord,
    declineRecord,
    progressOf,
    answerProgress,
    acks,
    acknowledge,
    vitals,
    addVital,
    removeVital,
    WEEKLY_KM,
    weeklyKm,
    addWeeklyKm,
    hyroxRaces,
    saveHyroxRace,
    removeHyroxRace,
    assessments,
    addAssessment,
    itemHistory,
    estimateOneRepMax,
    strengthAdjustment,
    speedAdjustment,
    timeAdjustment,
    stationEase,
    refreshContent,
    startWeeklyKm,
    setKmGoal,
    hasNewContent,
    goalsOf,
    RACE_DAY,
    isRaceDay,
    dayNumber,
    appliedTarget,
    roundsCap,
    oneRepMaxHistory,
    recentOneRepMax,
    cycle,
    hasCycle,
    addDaysISO,
    daysFrom,
    dayOffsets,
    weekDates,
    formatSessionDate,
    activeProgram,
    activate,
    updateSettings,
    saveAgenda,
    isLight,
    isReviewed,
    answerReview,
    lightenWeek,
    restoreWeek,
    rankAt,
    abandon,
    close,
    settle,
    closure,
    configOf,
    activeOfPillar,
    pastPrograms,
    PILLARS,
    pillarOf,
    isPerformed,
    sessionVerdict,
    struggle,
    stats,
  });
})();
