// Journal des séances validées (suivi intelligent).
// Source unique des résultats réels : les pages de programme y écrivent après
// chaque séance, le Dashboard le lit pour les statistiques et les générateurs
// s'en servent pour adapter les séances suivantes. Tout reste dans le
// navigateur (localStorage), sans compte nécessaire.
(() => {
  const STORAGE_KEY = "luxa-fit-training-log-v1";
  const PROGRAMS = ["physique", "sbd", "running", "hyrox", "hybrid", "nutrition", "mentalite"];
  const KINDS = ["strength", "run", "rounds", "time", "check"];
  const MAX_SESSIONS = 400;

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
  function normalizeValues(value) {
    if (!value || typeof value !== "object") return {};
    const out = {};
    const bounds = { sets: 50, reps: 200, load: 1000, tm: 1000, rir: 10, speed: 40, seconds: 86400, rounds: 50 };
    Object.entries(bounds).forEach(([key, max]) => {
      const number = key === "rir" ? nonNegative(value[key], max) : positive(value[key], max);
      if (number !== null) out[key] = number;
    });
    return out;
  }

  function normalizeItem(value) {
    if (!value || typeof value !== "object") return null;
    if (!isText(value.key, 80) || !isText(value.label) || !KINDS.includes(value.kind)) return null;
    return {
      key: value.key,
      label: value.label,
      kind: value.kind,
      done: value.done === true,
      target: normalizeValues(value.target),
      actual: normalizeValues(value.actual),
    };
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
    return {
      id: sessionId(value.program, value.plan, week, day),
      program: value.program,
      plan: value.plan,
      week,
      day,
      title: value.title,
      date: date.toISOString(),
      items,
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
  // (texte court ou nombre), au plus 12. Chaque programme vérifie ensuite les
  // siennes.
  function normalizeSettings(value) {
    const out = {};
    if (!value || typeof value !== "object") return out;
    Object.entries(value)
      .slice(0, 12)
      .forEach(([key, entry]) => {
        if (!/^[a-zA-Z]{1,24}$/.test(key)) return;
        if (typeof entry === "string" && entry.length <= 40) out[key] = entry;
        else if (typeof entry === "number" && Number.isFinite(entry)) out[key] = entry;
      });
    return out;
  }

  // Programme validé : date de validation et réglages du questionnaire.
  function normalizeActive(value) {
    if (!value || typeof value !== "object" || !isISODate(value.since)) return null;
    return { since: value.since, settings: normalizeSettings(value.settings) };
  }

  // État complet : séances validées, date de départ des blocs sans objectif
  // daté et programmes validés (« programs », absent des anciens journaux :
  // aucun programme n'est alors validé).
  function readState() {
    const empty = () => ({ sessions: [], starts: {}, programs: {} });
    try {
      const serialized = localStorage.getItem(STORAGE_KEY);
      if (serialized === null) return empty();
      const parsed = JSON.parse(serialized);
      const sessions = Array.isArray(parsed?.sessions) ? parsed.sessions.map(normalizeSession).filter(Boolean) : [];
      const starts = {};
      const programs = {};
      PROGRAMS.forEach((program) => {
        if (isISODate(parsed?.starts?.[program])) starts[program] = parsed.starts[program];
        const active = normalizeActive(parsed?.programs?.[program]);
        if (active) programs[program] = active;
      });
      return { sessions, starts, programs };
    } catch (error) {
      // Journal illisible : on repart d'un journal vide sans casser la page.
      console.warn("Journal d'entraînement illisible, il est ignoré.", error);
      return empty();
    }
  }

  const readAll = () => readState().sessions;

  function writeState({ sessions, starts, programs }) {
    const sorted = [...sessions].sort((a, b) => a.date.localeCompare(b.date)).slice(-MAX_SESSIONS);
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ sessions: sorted, starts, programs }));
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
    return active ? { since: active.since, settings: { ...active.settings } } : null;
  }

  // Valide un programme : ses réglages sont figés et son bloc démarre aujourd'hui.
  function activate(program, settings = {}) {
    if (!PROGRAMS.includes(program)) throw new Error("Programme inconnu.");
    const state = readState();
    const since = localISO(new Date());
    const active = { since, settings: normalizeSettings(settings) };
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
    const updated = { since: active.since, settings: normalizeSettings({ ...active.settings, ...settings }) };
    writeState({ ...state, programs: { ...state.programs, [program]: updated } });
    emit({ program });
    return { since: updated.since, settings: { ...updated.settings } };
  }

  // Abandonne le programme en cours. Les séances validées restent dans
  // l'historique, sauf celles d'un programme validé le jour même (« plan ») :
  // un nouveau programme créé aujourd'hui aurait le même identifiant.
  function abandon(program, plan) {
    const state = readState();
    const active = state.programs[program];
    if (!active) return false;
    const programs = { ...state.programs };
    delete programs[program];
    const starts = { ...state.starts };
    delete starts[program];
    const sameDay = active.since === localISO(new Date());
    const sessions = sameDay && plan
      ? state.sessions.filter((entry) => entry.program !== program || entry.plan !== plan)
      : state.sessions;
    writeState({ sessions, starts, programs });
    emit({ program, active: false });
    return true;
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
    writeState({ ...state, sessions });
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
        .forEach((item) => out.push({ ...item, week: session.week, day: session.day, date: session.date }));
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

  // Rapport réalisé / prévu d'un exercice de force : 1 si la séance est
  // réussie comme prévu, moins de 1 si des répétitions ou de la charge ont
  // manqué. Une réussite pousse légèrement vers le haut (+1 %).
  function strengthRatio(item) {
    if (item.kind !== "strength") return null;
    const { target, actual } = item;
    if (!target.reps) return null;
    if (item.done) return 1.01;
    const load = actual.load || target.load;
    const reps = actual.reps;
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

  const average = (values) => (values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null);
  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

  // Ajustement des charges d'un exercice à partir des 3 dernières séances.
  // Renvoie { factor, samples, lastFailed, failStreak, last }.
  function strengthAdjustment(program, key, plan) {
    const history = itemHistory(program, key, plan).filter((item) => item.kind === "strength");
    const ratios = history.map(strengthRatio).filter((value) => value !== null);
    const recent = ratios.slice(-3);
    let failStreak = 0;
    for (let index = history.length - 1; index >= 0 && !history[index].done; index -= 1) failStreak += 1;
    const last = history[history.length - 1] || null;
    return {
      factor: recent.length ? clamp(average(recent), 0.9, 1.05) : 1,
      samples: recent.length,
      lastFailed: Boolean(last && !last.done),
      failStreak,
      last,
    };
  }

  // Ajustement des allures (facteur appliqué à la vitesse prévue). Les
  // footings faciles (clé terminée par « -easy ») ne servent pas de repère :
  // les courir lentement est voulu.
  function speedAdjustment(program, plan) {
    const ratios = [];
    list(program, plan).forEach((session) => {
      session.items.forEach((item) => {
        if (item.key.endsWith("-easy")) return;
        const ratio = speedRatio(item);
        if (ratio !== null) ratios.push({ ratio, date: session.date });
      });
    });
    ratios.sort((a, b) => a.date.localeCompare(b.date));
    const recent = ratios.slice(-3).map((entry) => entry.ratio);
    return { factor: recent.length ? clamp(average(recent), 0.92, 1.05) : 1, samples: recent.length };
  }

  // Ajustement d'un temps cible (station HYROX) : > 1 si tu as été plus lent.
  function timeAdjustment(program, key) {
    const ratios = itemHistory(program, key)
      .filter((item) => item.kind === "time" && item.target.seconds)
      .map((item) => (item.actual.seconds ? item.actual.seconds / item.target.seconds : item.done ? 0.99 : null))
      .filter((value) => value !== null)
      .slice(-3);
    return { factor: ratios.length ? clamp(average(ratios), 0.95, 1.1) : 1, samples: ratios.length };
  }

  // Nombre de tours réalisé la dernière fois, si l'objectif a été manqué.
  function roundsCap(program, key) {
    const history = itemHistory(program, key).filter((item) => item.kind === "rounds");
    const last = history[history.length - 1];
    return last && !last.done && last.actual.rounds ? last.actual.rounds : null;
  }

  // Verdict d'une séance d'après ses objectifs atteints : tous -> réussie,
  // au moins la moitié -> partielle, sinon ratée.
  function sessionVerdict(session) {
    const items = Array.isArray(session?.items) ? session.items : [];
    const done = items.filter((item) => item.done).length;
    if (items.length && done === items.length) return "reussie";
    return items.length && done >= Math.ceil(items.length / 2) ? "partielle" : "ratee";
  }

  // Écart trop grand : sur les 3 dernières séances du plan (hors footings
  // faciles et mobilité), au moins 2 ratées ou vitesse moyenne sous 95 % du
  // prévu. « sinceCount » = nombre de séances du plan (toutes, triées par
  // date) déjà validées au dernier choix : seules les séances prises en compte
  // qui viennent après sont nouvelles. Il en faut au moins 2, dont au moins
  // une ratée (ou une vitesse moyenne sous 95 % sur ces seules séances), pour
  // que l'alerte revienne : une fenêtre qui ne contient que d'anciens échecs,
  // des footings faciles ou de la mobilité ne la rouvre pas.
  function struggle(program, plan, sinceCount = 0) {
    const sessions = list(program, plan).sort((a, b) => a.date.localeCompare(b.date));
    const counts = (item) => !item.key.endsWith("-easy") && item.kind !== "check";
    const isConsidered = (session) => session.items.some(counts);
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

  // Statistiques globales pour le Dashboard.
  function stats(now = new Date()) {
    const sessions = readAll();
    const items = sessions.flatMap((session) => session.items);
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
      lastFourWeeks: sessions.filter((session) => new Date(session.date).getTime() >= monthAgo).length,
      successRate: items.length ? succeeded / items.length : null,
      byProgram,
      streak,
      last,
    };
  }

  // Meilleur 1RM estimé récent (8 dernières semaines) sur un mouvement SBD,
  // à partir des séances SBD, HYROX et Hybride validées.
  function recentOneRepMax(liftKey, now = new Date()) {
    const since = now.getTime() - 56 * 86400000;
    let best = null;
    ["sbd", "hyrox", "hybrid"].forEach((program) => {
      itemHistory(program, liftKey)
        .filter((item) => new Date(item.date).getTime() >= since)
        .forEach((item) => {
          const load = item.done ? item.target.load : item.actual.load || item.target.load;
          const reps = item.done ? item.target.reps : item.actual.reps;
          const reserve = item.done ? item.target.rir || 0 : 0;
          const estimate = estimateOneRepMax(load, reps, reserve);
          if (estimate && (!best || estimate > best)) best = estimate;
        });
    });
    return best;
  }

  window.LuxaTrainingLog = Object.freeze({
    STORAGE_KEY,
    PROGRAMS,
    record,
    remove,
    get,
    list,
    itemHistory,
    estimateOneRepMax,
    strengthAdjustment,
    speedAdjustment,
    timeAdjustment,
    roundsCap,
    recentOneRepMax,
    cycle,
    hasCycle,
    dayOffsets,
    weekDates,
    formatSessionDate,
    activeProgram,
    activate,
    updateSettings,
    abandon,
    sessionVerdict,
    struggle,
    stats,
  });
})();
