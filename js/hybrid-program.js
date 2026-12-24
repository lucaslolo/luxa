// Programme HYROX, formule 2 séances par jour (clé « hybrid », ancien programme
// Hybride) : course le matin, salle le soir, jusqu'à une course
// HYROX datée. Le plus exigeant des programmes LUXA FIT.
// 1. Point de départ : chronos 5 km / 10 km (VDOT, allures Daniels), 1RM
//    squat / développé couché / soulevé de terre et chrono HYROX du Dashboard.
// 2. Objectif (partagé avec le Dashboard) : date de course, temps HYROX visé,
//    distance et chrono de course visés.
// 3. « Jours durs durs, jours faciles faciles » : les séances dures du matin
//    et du soir sont groupées le même jour (jours 1, 3 et 5).
// 5. Semaine 1 = à partir du jour du départ ; la dernière semaine est calée
//    pour que la course tombe le jour 6 (RACE_DAY).
// 4. Chaque séance validée adapte la suite : allures, charges, temps de
//    station et tours hybrides (journal js/training-log.js, programme "hybrid").
(() => {
  const results = document.getElementById("hybrid-program-results");
  // Autre formule affichée (js/hyrox-formula.js) : rien à faire.
  if (!results) return;
  const status = document.querySelector("[data-hybrid-status]");
  const divisionInput = document.querySelector("[data-hybrid-division]");
  const genderInput = document.querySelector("[data-hybrid-gender]");
  const hyroxTimeInput = document.querySelector("[data-hybrid-hyrox-time]");
  const distanceInput = document.querySelector("[data-hybrid-distance]");
  const runTimeInput = document.querySelector("[data-hybrid-run-time]");
  const dateInput = document.querySelector("[data-hybrid-date]");
  const validateButton = document.querySelector("[data-hybrid-validate]");
  const Log = window.LuxaTrainingLog;
  const Tracker = window.LuxaSessionTracker;
  const Goals = window.LuxaGoals;
  const Science = window.LuxaTrainingScience;
  const raceData = window.luxaHyroxRaceData;
  const Rhythm = window.LuxaProgramRhythm;
  const Stations = window.LuxaHyroxStations;
  const WeeklyKm = window.LuxaWeeklyKm;
  const weeklyKmInput = document.querySelector("[data-hybrid-weekly-km]");
  const kmGoalInput = document.querySelector("[data-hybrid-km-goal]");
  const perDayInput = document.querySelector("[data-hybrid-per-day]");
  const PERFORMANCE_KEY = "luxa-fit-performance-v1";
  let viewedWeek = null;
  // Vrai pendant l'enregistrement du questionnaire (voir validateButton).
  let validating = false;
  // Plan affiché (identifiant des séances validées).
  let currentPlan = null;

  if (
    !status ||
    !(divisionInput instanceof HTMLSelectElement) ||
    !(genderInput instanceof HTMLSelectElement) ||
    !(hyroxTimeInput instanceof HTMLInputElement) ||
    !(distanceInput instanceof HTMLSelectElement) ||
    !(runTimeInput instanceof HTMLInputElement) ||
    !(dateInput instanceof HTMLInputElement) ||
    !(perDayInput instanceof HTMLSelectElement) ||
    !(validateButton instanceof HTMLButtonElement)
  ) {
    throw new Error("Le programme Hybride nécessite son questionnaire, son statut et sa zone de résultats.");
  }
  if (!Log || !Tracker || !Goals || !Science || !raceData || !Rhythm || !Stations || !WeeklyKm || !window.LuxaProgramLock) {
    throw new Error(
      "Le programme Hybride nécessite le journal, la validation des séances, les objectifs, les allures, le rythme, les stations, les kilomètres et les splits HYROX.",
    );
  }

  // ---------- Stations (même source que hyrox-program.js) ----------
  // Copie commentée : répartition indicative du temps de station, profil
  // « moyen » (moyenne Solo Homme Open 16–24) et profil « rapide » (~1 h).
  const STATIONS = {
    skiErg: { name: "SkiErg", average: 275, fast: 220, quarter: "250 m", half: "500 m" },
    sledPush: { name: "Sled Push", average: 187, fast: 150, quarter: "12,5 m", half: "25 m" },
    sledPull: { name: "Sled Pull", average: 299, fast: 200, quarter: "12,5 m", half: "25 m" },
    burpees: { name: "Burpee Broad Jump", average: 336, fast: 170, quarter: "20 m", half: "40 m" },
    row: { name: "Rameur", average: 293, fast: 230, quarter: "250 m", half: "500 m" },
    farmersCarry: { name: "Farmers Carry", average: 131, fast: 80, quarter: "50 m", half: "100 m" },
    sandbagLunges: { name: "Sandbag Lunges", average: 320, fast: 220, quarter: "25 m", half: "50 m" },
    wallBalls: { name: "Wall Balls", average: 431, fast: 210, quarter: "25 répétitions", half: "50 répétitions" },
  };
  const STATION_KEYS = Object.keys(STATIONS);
  // Ordre par défaut quand aucun split de station n'est saisi : wall balls,
  // sled push, burpees, puis les autres stations dans l'ordre de course.
  // Les deux premières sont les lacunes travaillées le jeudi.
  const DEFAULT_ORDER = ["wallBalls", "sledPush", "burpees"];

  // Poids de course HYROX par division et catégorie (même source que
  // hyrox-program.js ; à vérifier dans le règlement de ton épreuve).
  const RACE_WEIGHTS = {
    "open-men": { sledPush: "152 kg", sledPull: "103 kg", farmersCarry: "2 × 24 kg", sandbagLunges: "20 kg", wallBalls: "6 kg" },
    "pro-men": { sledPush: "202 kg", sledPull: "153 kg", farmersCarry: "2 × 32 kg", sandbagLunges: "30 kg", wallBalls: "9 kg" },
    "open-women": { sledPush: "102 kg", sledPull: "78 kg", farmersCarry: "2 × 16 kg", sandbagLunges: "10 kg", wallBalls: "4 kg" },
    "pro-women": { sledPush: "152 kg", sledPull: "103 kg", farmersCarry: "2 × 24 kg", sandbagLunges: "20 kg", wallBalls: "6 kg" },
  };

  // Modèle de semaine pour un plan de N semaines (même source que
  // hyrox-program.js) : les deux dernières sont la simulation (6) et
  // l'affûtage (7) ; avant, des vagues de 4 semaines (3 de charge + 1
  // allégée, 3). Les autres index (0, 1, 2, 4, 5) sont des semaines de charge.
  // Calcul 2, à partir de 8 semaines : la simulation recule d'une semaine et
  // l'affûtage dure deux semaines (8 puis 7).
  function planTemplates(count, modern) {
    const total = Math.max(3, count);
    if (modern && total >= 8) {
      const plan = [...planTemplates(total - 1).slice(0, -1), 8, 7];
      // Pas de semaine allégée juste avant : elle ferait quatre semaines légères.
      if (plan[total - 4] === 3) plan[total - 4] = 5;
      return plan;
    }
    return Array.from({ length: total }, (_, index) => {
      if (index === total - 1) return 7;
      if (index === total - 2) return 6;
      const within = index % 4;
      if (within === 3) return 3;
      return index < 4 ? within : [4, 5, 5][within];
    });
  }

  // ---------- Volume selon le rang ----------
  // Rang du membre figé à la validation : le plus bas de Course et HYROX.
  // Chaque fourchette va de la première à la dernière semaine de charge.
  //   alternate : VMA et seuil une semaine sur deux, au lieu des deux
  //   tuesdayRun / fridayRun / gapSession / mobility : séances ajoutées
  //   lift : [séries, répétitions, % max] du squat et du soulevé de terre
  //   circuit : tours sous fatigue du jour 5 (`config.mixFrom`)
  // Un programme validé sans rang (avant cette règle) garde le volume Chad.
  const RANK_KEYS = ["bronze", "argent", "or", "elite", "champion", "chad"];
  const RANK_VOLUME = {
    bronze: { alternate: true, tuesdayRun: false, fridayRun: false, gapSession: false, mobility: false, vma: [3, 5], threshold: [2, 3], tuesday: [30, 40], thursday: [25, 35], rounds: [2, 4], long: [40, 60], stations: [2, 3], simulation: 4, lift: [3, 5, 75], heavySled: false, fastFinish: false },
    argent: { alternate: true, tuesdayRun: true, fridayRun: false, gapSession: false, mobility: false, vma: [4, 5], threshold: [2, 3], tuesday: [30, 40], thursday: [30, 40], rounds: [3, 5], long: [50, 70], stations: [2, 3], simulation: 6, lift: [3, 5, 77.5], heavySled: false, fastFinish: false },
    or: { circuit: [2, 3], alternate: true, tuesdayRun: true, fridayRun: false, gapSession: false, mobility: true, vma: [4, 6], threshold: [2, 4], tuesday: [35, 50], thursday: [35, 45], rounds: [4, 6], long: [60, 85], stations: [2, 4], simulation: 6, lift: [4, 4, 80], heavySled: true, fastFinish: false },
    elite: { circuit: [2, 3], alternate: false, tuesdayRun: true, fridayRun: false, gapSession: true, mobility: true, vma: [4, 6], threshold: [2, 4], tuesday: [40, 55], thursday: [35, 45], rounds: [4, 6], long: [65, 90], stations: [3, 4], simulation: 8, lift: [4, 4, 82.5], heavySled: true, fastFinish: true },
    champion: { circuit: [4, 5], alternate: false, tuesdayRun: true, fridayRun: true, gapSession: true, mobility: true, vma: [5, 7], threshold: [3, 4], tuesday: [45, 60], thursday: [40, 50], rounds: [5, 7], long: [70, 95], stations: [3, 5], simulation: 8, lift: [4, 4, 85], heavySled: true, fastFinish: true },
    chad: { circuit: [4, 5], alternate: false, tuesdayRun: true, fridayRun: true, gapSession: true, mobility: true, vma: [5, 8], threshold: [3, 5], tuesday: [45, 65], thursday: [40, 55], rounds: [5, 8], long: [70, 100], stations: [3, 5], simulation: 8, lift: [4, 4, 85], heavySled: true, fastFinish: true },
  };
  // Calcul 2 (programmes validés depuis la révision fondée sur les études,
  // README « Sources ») : course chaque matin et salle chaque soir à tous les
  // rangs, charges plus lourdes, sauts courts. Ne change que ce qui est écrit.
  //   wednesday / friday : footing du matin des jours 3 et 5
  //   lift : [séries, répétitions, % max, % de départ]
  // Calcul 3 (README « Version 3 des plans ») : exercices et allures adaptés aux
  // douleurs et au problème cardiaque déclarés dans le profil.
  // Calcul 4 (README « Semaine de récupération ») : la semaine allégée et celle
  // de la course baissent vraiment de 40 %, footings et séries de force compris.
  // Calcul 5 (README « Choix d'entraînement ») : 2 min entre les 1000 m.
  const ENGINE = "hybrid-5";
  const RECOVERY_ENGINES = ["hybrid-4", ENGINE];
  const REVISED_ENGINES = ["hybrid-3", ...RECOVERY_ENGINES];
  const MODERN_ENGINES = ["hybrid-2", ...REVISED_ENGINES];
  const FULL_DAYS = { tuesdayRun: true, fridayRun: true, gapSession: true };
  const RANK_VOLUME_2 = {
    bronze: { ...RANK_VOLUME.bronze, ...FULL_DAYS, tuesday: [20, 30], wednesday: [20, 25], friday: 20, lift: [3, 5, 77.5, 70], jumps: false },
    argent: { ...RANK_VOLUME.argent, ...FULL_DAYS, wednesday: [20, 30], friday: 20, lift: [3, 5, 80, 72.5], jumps: true },
    or: { ...RANK_VOLUME.or, ...FULL_DAYS, wednesday: [25, 35], friday: 25, lift: [4, 4, 82.5, 77.5], jumps: true },
    elite: { ...RANK_VOLUME.elite, ...FULL_DAYS, friday: 30, lift: [4, 4, 85, 80], jumps: true },
    champion: { ...RANK_VOLUME.champion, friday: 30, lift: [4, 4, 85, 80], jumps: true },
    chad: { ...RANK_VOLUME.chad, friday: 30, lift: [4, 4, 85, 80], jumps: true },
  };
  function memberRank() {
    const ranks = window.luxaFitPerformance?.getMemberRanks?.();
    if (!ranks?.running || !ranks.hyrox) return "bronze";
    return RANK_KEYS[Math.min(RANK_KEYS.indexOf(ranks.running), RANK_KEYS.indexOf(ranks.hyrox))];
  }

  const weekKind = (template) => (template === 3 ? "deload" : template === 6 ? "simulation" : template === 7 ? "taper" : template === 8 ? "pretaper" : "build");

  // ---------- Progression vers les temps visés ----------
  // Dernière semaine de charge : dernière semaine « build » (ni allégée, ni
  // simulation, ni affûtage), pour que les temps visés soient vraiment courus
  // sur une semaine de charge.
  function lastLoadIndex(templates) {
    let index = -1;
    templates.forEach((template, weekIndex) => {
      if (weekKind(template) === "build") index = weekIndex;
    });
    return index;
  }
  // progress(w) : 0 en semaine 1, 1 à la dernière semaine de charge, linéaire
  // entre les deux (une semaine allégée placée avant garde la valeur de son
  // rang, une semaine allégée placée après vaut 1) ; 1 en simulation et en
  // affûtage, et partout si la dernière semaine de charge est la première
  // (plan de 3 semaines).
  function planProgress(templates) {
    const lastLoad = lastLoadIndex(templates);
    const progress = (weekIndex) => {
      const kind = weekKind(templates[weekIndex]);
      if (kind === "simulation" || kind === "pretaper" || kind === "taper" || lastLoad <= 0) return 1;
      return Math.min(1, weekIndex / lastLoad);
    };
    progress.lastLoad = Math.max(0, lastLoad);
    // Simulation et affûtage : toujours à la valeur finale.
    progress.final = (weekIndex) => {
      const kind = weekKind(templates[weekIndex]);
      return kind === "simulation" || kind === "pretaper" || kind === "taper";
    };
    return progress;
  }
  // Valeurs visées d'une semaine : { hyroxTime (s), vdot }. Jamais en dessous
  // du niveau actuel (une cible déjà atteinte garde le niveau actuel).
  // plan = { startHyrox, startVdot, finalHyrox, finalVdot, adapted } ;
  // adapted (mode adapté, facultatif) = { fromWeek, finalHyrox, finalVdot } :
  // les semaines avant fromWeek ne changent pas ; à partir de fromWeek, la
  // montée part de la valeur de la semaine fromWeek (sans dépasser la cible
  // adaptée) et atteint la cible adaptée à la dernière semaine de charge.
  function weekTargets(weekIndex, progress, plan) {
    const base = (index) => {
      const p = progress(index);
      return {
        hyroxTime: plan.startHyrox - Math.max(0, plan.startHyrox - plan.finalHyrox) * p,
        vdot: plan.startVdot + Math.max(0, plan.finalVdot - plan.startVdot) * p,
      };
    };
    const adapted = plan.adapted;
    if (!adapted || weekIndex < adapted.fromWeek) return base(weekIndex);
    const from = base(adapted.fromWeek);
    const startHyrox = Math.max(from.hyroxTime, adapted.finalHyrox);
    const startVdot = Math.min(from.vdot, adapted.finalVdot);
    const span = progress.lastLoad - adapted.fromWeek;
    const q = progress.final(weekIndex) || span <= 0 ? 1 : Math.min(1, (weekIndex - adapted.fromWeek) / span);
    return {
      hyroxTime: Math.min(plan.startHyrox, startHyrox - (startHyrox - adapted.finalHyrox) * q),
      vdot: Math.max(plan.startVdot, startVdot + (adapted.finalVdot - startVdot) * q),
    };
  }

  // ---------- Outils ----------
  function setStatus(message, state) {
    status.textContent = message;
    status.dataset.state = state;
  }
  function textElement(tagName, className, text) {
    const element = document.createElement(tagName);
    if (className) element.className = className;
    element.textContent = text;
    return element;
  }
  const formatWeight = (weight) => new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 1 }).format(weight);
  const decimal = (value) => value.toFixed(1).replace(".", ",");
  function clock(totalSeconds) {
    const s = Math.max(0, Math.round(totalSeconds));
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const sec = String(s % 60).padStart(2, "0");
    return h ? `${h}:${String(m).padStart(2, "0")}:${sec}` : `${m}:${sec}`;
  }
  const pace = (secondsPerKm) => `${clock(secondsPerKm)}/km`;
  const roundTo = (value, step) => Math.round(value / step) * step;

  // ---------- Répartition du temps HYROX (copie minimale de targetSplits) ----------
  // Même répartition que hyrox-program.js (profil rapide → moyen selon le
  // chrono), sans les temps actuels par segment : le temps du plan est
  // partagé entre course, roxzone et stations.
  function targetSplits(targetSeconds) {
    const mix = Math.min(1, Math.max(0, (targetSeconds - 3600) / (6300 - 3600)));
    const shape = {};
    STATION_KEYS.forEach((key) => {
      shape[key] = STATIONS[key].fast + (STATIONS[key].average - STATIONS[key].fast) * mix;
    });
    const sum = Object.values(shape).reduce((a, b) => a + b, 0);
    const runShare = 0.5 - 0.03 * mix;
    const roxShare = 0.055 + 0.03 * mix;
    const out = { runs: Math.round(targetSeconds * runShare), rox: Math.round(targetSeconds * roxShare) };
    STATION_KEYS.forEach((key) => {
      out[key] = Math.round((targetSeconds * (1 - runShare - roxShare) * shape[key]) / sum);
    });
    return out;
  }

  // Lacunes : les deux stations les plus en retard d'après tes splits
  // (luxaHyroxRaceData.analyze), sinon wall balls et sled push.
  function stationGaps() {
    let prioritized = [];
    try {
      prioritized = raceData.analyze().prioritizedStations.map((station) => station.key);
    } catch (error) {
      console.warn("Splits HYROX illisibles : lacunes par défaut.", error);
    }
    const fromSplits = prioritized.some((key) => STATIONS[key]);
    const order = [...new Set([...(fromSplits ? prioritized.filter((key) => STATIONS[key]) : DEFAULT_ORDER), ...STATION_KEYS])];
    return { keys: order.slice(0, 2), order, fromSplits };
  }

  // ---------- Données ----------
  const savedRecords = () => window.luxaFitPerformance?.getPerformance?.() ?? {};
  const hasRunTimes = (records) => Boolean(Goals.parseClock(records.fiveKm) && Goals.parseClock(records.tenKm));
  const hasLifts = (records) => ["squat", "bench", "deadlift"].every((key) => Number(records[key]) > 0);
  const hasHyrox = (records) => Boolean(Goals.parseClock(records.hyrox));
  function missingPrerequisites(records) {
    const missing = [];
    if (!hasRunTimes(records)) missing.push("tes chronos 5 km et 10 km");
    if (!hasLifts(records)) missing.push("tes 1RM (squat, développé couché, soulevé de terre)");
    if (!hasHyrox(records)) missing.push("ton chrono HYROX");
    return missing;
  }
  function missingMessage(missing) {
    const list = missing.length > 1 ? `${missing.slice(0, -1).join(", ")} et ${missing[missing.length - 1]}` : missing[0];
    return `Enregistre ${list} dans Mes données pour générer ton programme HYROX : il part de tes données, jamais de valeurs par défaut.`;
  }

  function readProfile() {
    const Profile = window.LuxaAthleteProfile;
    const Exercises = window.LuxaExercises;
    if (!Profile) return { saved: false, sex: null, conservative: false, lowImpact: false, cardio: false, painful: false, swap: () => null };
    const { profile, saved } = Profile.load();
    const flags = saved ? Profile.flags(profile) : {};
    // Mouvement à la barre écarté par le profil : sa variante, sinon null.
    const swap = (id, pattern) => {
      const reasons = saved ? Exercises.blockedBy(Exercises.find(id), flags) : [];
      const name = reasons.length ? Exercises.pick(pattern, profile, flags).exercise?.name : null;
      return name ? { name, reason: reasons.map((flag) => Exercises.REASONS[flag]).join(", ") } : null;
    };
    return {
      saved,
      sex: saved ? profile.sex : null,
      conservative: Boolean(flags.conservative),
      lowImpact: Boolean(flags.lowImpact),
      cardio: Boolean(flags.cardio),
      painful: ["knees", "lowerBack", "hips", "shoulders", "elbows", "achilles"].some((flag) => flags[flag]),
      swap,
    };
  }

  // Réglages du programme validé : division et catégorie (poids de course),
  // puis le choix fait quand ça devient trop dur : mode « cible » (temps
  // visés) ou « adapte » (projection de l'analyse depuis la semaine
  // adaptedFrom, enregistrée le adaptedOn), et keptAt (nombre de séances du
  // plan validées au dernier choix : l'encadré ne revient qu'après 2 séances
  // nouvelles prises en compte, dont au moins une ratée ou trop lente ; voir
  // LuxaTrainingLog.struggle). Le rang est lu par
  // LuxaTrainingLog.rankAt.
  function normalizeSettings(settings) {
    const division = settings?.division === "pro" ? "pro" : "open";
    const gender = settings?.gender === "women" || settings?.gender === "femme" ? "women" : "men";
    const count = (value) => (Number.isInteger(value) && value >= 0 && value <= 400 ? value : null);
    const from = count(settings?.adaptedFrom);
    const hyrox = Number(settings?.adaptedHyrox);
    const vdot = Number(settings?.adaptedVdot);
    const on = settings?.adaptedOn;
    const adapted =
      settings?.mode === "adapte" &&
      from !== null &&
      from <= 60 &&
      Number.isFinite(hyrox) &&
      hyrox >= 1800 &&
      hyrox <= 14400 &&
      Number.isFinite(vdot) &&
      vdot >= 20 &&
      vdot <= 90 &&
      typeof on === "string" &&
      /^\d{4}-\d{2}-\d{2}$/.test(on)
        ? { fromWeek: from, finalHyrox: hyrox, finalVdot: vdot, on }
        : null;
    return { division, gender, adapted, keptAt: count(settings?.keptAt) ?? 0 };
  }

  // ---------- Rendu ----------
  // Jour de la course dans la dernière semaine (0 = premier jour) : le samedi
  // d'une semaine qui commencerait un lundi.
  const RACE_DAY = 5;
  // Jours gardés (index des six jours types) selon le nombre de jours choisi :
  // les jours durs d'abord, puis la sortie longue, le moteur et le footing.
  // La dernière semaine garde toujours la veille et le jour de la course.
  const KEPT_DAYS = { 3: [0, 2, 4], 4: [0, 2, 4, 5], 5: [0, 1, 2, 4, 5], 6: [0, 1, 2, 3, 4, 5] };
  const KEPT_TAPER_DAYS = { ...KEPT_DAYS, 3: [0, 4, 5] };
  const scheduleFor = (goal, active) => Rhythm.schedule(goal, 3, 24, Rhythm.read(active), RACE_DAY);
  const LOAD_LABELS = { intense: "Intense", modere: "Modéré", facile: "Facile", recup: "Récupération", course: "Course" };
  // Nature du jour : jours 1, 3 et 5 durs (allégés en semaine
  // allégée ou d'affûtage), les autres faciles.
  function dayTag(sessions, dayIndex, kind) {
    if (sessions.some((session) => session.load === "course")) return "Jour de course";
    if (sessions.some((session) => session.load === "intense")) return "Jour dur";
    if ((kind === "deload" || kind === "taper") && dayIndex % 2 === 0) return "Jour allégé";
    return "Jour facile";
  }
  // Écart conseillé entre le matin et le soir : une séance du soir intense
  // demande de vraies heures de récupération et un repas entre les deux.
  function gapAdvice(sessions) {
    if (sessions[1]?.load === "intense") return "Au moins 6 h de récupération et un vrai repas avant le soir : arrive frais à la seconde séance.";
    if (sessions[1]?.load === "recup") return "Mobilité l'après-midi ou le soir, une fois la sortie longue digérée.";
    return "Au moins 4 h entre les deux séances.";
  }
  const headings = ["Exercice", "Volume", "Intensité", "Récupération"];
  function sessionTable(label, rows) {
    const wrap = document.createElement("div");
    wrap.className = "sbd-table-wrap";
    const table = document.createElement("table");
    table.className = "sbd-program-table custom-program-table";
    table.setAttribute("aria-label", label);
    const head = document.createElement("thead");
    const headRow = document.createElement("tr");
    headings.forEach((text) => {
      const th = textElement("th", "", text);
      th.scope = "col";
      headRow.append(th);
    });
    head.append(headRow);
    const body = document.createElement("tbody");
    const guide = window.LuxaSessionMode.restGuide(rows.map((row) => ({ dose: row.dose, rest: row.rest, item: row.track })));
    if (guide.intro) wrap.append(guide.intro);
    rows.forEach((rowData, rowIndex) => {
      const row = document.createElement("tr");
      const name = textElement("td", "", rowData.name);
      name.dataset.label = headings[0];
      if (rowData.note) name.append(textElement("small", "program-adapt-note", rowData.note));
      row.append(name);
      [rowData.dose, rowData.intensity, rowData.rest].forEach((text, index) => {
        const cell = textElement("td", "", text);
        cell.dataset.label = headings[index + 1];
        row.append(cell);
      });
      if (guide.rests[rowIndex]) row.lastElementChild.append(guide.rests[rowIndex]);
      body.append(row);
    });
    table.append(head, body);
    wrap.append(table);
    return wrap;
  }

  // Bandeau de faisabilité (même analyse que le Dashboard). L'analyse HYROX
  // annonce « Le programme vise <projection> pour cette course » : vrai pour
  // le programme HYROX, pas pour Hybride, qui vise le temps cible (ou la
  // cible adaptée) ; la phrase est réécrite ici, le texte du Dashboard ne
  // change pas.
  const PROJECTION_SENTENCE = / Le programme vise \d+(?::\d{2}){1,2} pour cette course\.$/;
  function renderAssessment(goal, assessment, schedule, { raceTarget, adapted }) {
    const box = document.createElement("div");
    box.className = `goal-feasibility is-${assessment.verdict}`;
    box.append(
      textElement("p", "eyebrow", "Mon objectif"),
      textElement("p", "goal-verdict", `${assessment.label} · ${Goals.formatDate(goal.date)} · ${schedule.weeks} semaines`),
    );
    const aim = adapted
      ? ` Le programme adapté vise ${clock(raceTarget)}.`
      : ` Ton programme vise quand même ${clock(raceTarget)}.`;
    const list = document.createElement("ul");
    assessment.messages
      .map((message) => message.replace(PROJECTION_SENTENCE, aim))
      .forEach((message) => list.append(textElement("li", "", message)));
    box.append(list);
    return box;
  }

  // ---------- Objectif très ambitieux : encadré et pop-up rouge ----------
  // Si l'analyse juge un des temps visés « Peu réaliste », le plan les vise
  // quand même : un encadré en tête du plan le rappelle et une pop-up
  // (<dialog> modal) l'annonce à la validation, puis une fois par session de
  // navigation (clé sessionStorage par plan, posée quand on la ferme).
  const AMBITION_TITLE = "Objectif très ambitieux";
  const AMBITION_STATUS = "Objectif très ambitieux : la difficulté augmente nettement au fil des semaines.";
  const WARNING_PREFIX = "luxa-hybride-warning-";
  function formatSecondsGain(seconds) {
    const total = Math.round(seconds);
    if (total < 60) return `−${total}\u00a0s`;
    return `−${Math.floor(total / 60)}\u00a0min\u00a0${String(total % 60).padStart(2, "0")}`;
  }
  // Paragraphes de l'avertissement. gains : { run (s/km), hyrox (s) } par
  // semaine ; lastLoad : index de la dernière semaine de charge ;
  // runUnrealistic : la course est « Peu réaliste » (sinon seul HYROX l'est).
  function ambitionParagraphs({ runGain, hyroxGain, lastLoad, suggestedDate, runUnrealistic }) {
    const steps = [];
    if (Math.round(runGain) > 0) steps.push(`−${Math.round(runGain)}\u00a0s/km par semaine en course`);
    if (Math.round(hyroxGain) > 0) steps.push(`${formatSecondsGain(hyroxGain)} par semaine sur HYROX`);
    const paragraphs = [
      lastLoad > 0
        ? "Ton programme vise tes temps cibles, au-delà de ce que prévoit l'analyse. Les premières semaines partent de ton niveau actuel et te paraîtront accessibles."
        : "Ton programme vise tes temps cibles, au-delà de ce que prévoit l'analyse. Le plan est trop court pour monter progressivement : tes allures visées s'appliquent dès la première semaine.",
    ];
    if (lastLoad > 0) {
      paragraphs.push(
        `Ensuite, la marche est forte chaque semaine${steps.length ? `\u00a0: ${steps.join(" et ")}` : ""}. Les dernières semaines de charge demandent ${runUnrealistic ? "des allures que tu n'as jamais tenues" : "des temps que tu n'as jamais réalisés"}.`,
      );
    }
    paragraphs.push("Si plusieurs séances sont ratées, les allures suivantes ralentissent automatiquement.");
    if (suggestedDate) paragraphs.push(`Date réaliste proposée par l'analyse\u00a0: vers le ${Goals.formatDate(suggestedDate)}.`);
    return paragraphs;
  }
  function ambitionBox(paragraphs) {
    const box = document.createElement("div");
    box.className = "ambition-warning";
    const icon = textElement("span", "ambition-warning-icon", "!");
    icon.setAttribute("aria-hidden", "true");
    const body = document.createElement("div");
    body.append(textElement("p", "ambition-warning-title", AMBITION_TITLE), ...paragraphs.map((text) => textElement("p", "", text)));
    box.append(icon, body);
    return box;
  }

  // Avertissement du plan affiché ({ plan, paragraphs }), null sinon.
  let currentWarning = null;
  let ambitionDialog = null;
  const warningKey = (plan) => `${WARNING_PREFIX}${plan}`;
  function warningSeen(plan) {
    try {
      return sessionStorage.getItem(warningKey(plan)) !== null;
    } catch {
      return false;
    }
  }
  function markWarningSeen() {
    if (!ambitionDialog?.dataset.plan) return;
    try {
      sessionStorage.setItem(warningKey(ambitionDialog.dataset.plan), "1");
    } catch {
      // Stockage de session indisponible : la pop-up reviendra au prochain affichage.
    }
  }
  function buildAmbitionDialog() {
    const dialog = document.createElement("dialog");
    dialog.className = "ambition-dialog";
    dialog.setAttribute("aria-labelledby", "hybrid-ambition-title");
    dialog.setAttribute("aria-describedby", "hybrid-ambition-text");
    const icon = textElement("span", "ambition-dialog-icon", "!");
    icon.setAttribute("aria-hidden", "true");
    const title = textElement("h2", "ambition-dialog-title", AMBITION_TITLE);
    title.id = "hybrid-ambition-title";
    const text = document.createElement("div");
    text.className = "ambition-dialog-text";
    text.id = "hybrid-ambition-text";
    const button = textElement("button", "ambition-dialog-button", "J'ai compris");
    button.type = "button";
    button.autofocus = true;
    button.addEventListener("click", () => {
      markWarningSeen();
      dialog.close();
    });
    // Échap : fermeture native, retenue comme « J'ai compris ».
    dialog.addEventListener("cancel", markWarningSeen);
    dialog.append(icon, title, text, button);
    document.body.append(dialog);
    return dialog;
  }
  function closeAmbition() {
    if (ambitionDialog?.open) ambitionDialog.close();
  }
  // Ouvre la pop-up de l'avertissement courant : à la validation (force),
  // sinon seulement si elle n'a pas encore été fermée pendant la session.
  function syncAmbition(force = false) {
    if (!currentWarning) {
      closeAmbition();
      return;
    }
    if (!force && warningSeen(currentWarning.plan)) return;
    ambitionDialog ??= buildAmbitionDialog();
    ambitionDialog.dataset.plan = currentWarning.plan;
    ambitionDialog
      .querySelector(".ambition-dialog-text")
      .replaceChildren(...currentWarning.paragraphs.map((text) => textElement("p", "", text)));
    if (!ambitionDialog.open) ambitionDialog.showModal();
    updateAmbitionScroll();
  }
  // Texte qui défile (petit écran) : atteignable au clavier, seulement s'il
  // déborde (sinon un arrêt de tabulation inutile).
  function updateAmbitionScroll() {
    if (!ambitionDialog?.open) return;
    const text = ambitionDialog.querySelector(".ambition-dialog-text");
    if (text.scrollHeight > text.clientHeight) text.tabIndex = 0;
    else text.removeAttribute("tabindex");
  }
  window.addEventListener("resize", updateAmbitionScroll);

  // ---------- Ça devient trop dur : adapter ou garder ----------
  // Écart trop grand (LuxaTrainingLog.struggle) : un encadré propose de viser
  // la projection de l'analyse à partir de la semaine en cours, ou de garder
  // les temps cibles. Le choix est enregistré dans les réglages du programme
  // validé (journal, synchronisé avec le compte) ; l'objectif du Dashboard ne
  // change jamais.
  const STRUGGLE_TITLE = "Ça devient trop dur";
  // Encadré affiché ({ plan, total, from, projection, percent, failed, considered }), null sinon.
  let currentStruggle = null;
  // Vrai tant que l'encadré affiché a déjà été annoncé par le statut.
  let struggleAnnounced = false;
  const struggleGap = (struggle) =>
    struggle.percent !== null
      ? `tes dernières séances sont à ${struggle.percent}\u00a0% de ce qui était prévu`
      : `tu as raté ${struggle.failed} de tes ${struggle.considered} dernières séances`;
  const struggleStatus = (struggle) =>
    `${STRUGGLE_TITLE}\u00a0: ${struggleGap(struggle)}. Choisis, en tête du plan, d'adapter le programme ou de garder tes temps cibles.`;
  const sessionCount = (plan) => Log.list("hybrid", plan).length;

  // Enregistre un choix (le plan est recalculé par luxafit:trainingchange),
  // l'annonce et place le focus sur l'élément qui le remplace.
  function chooseStruggle(settings, message, focusSelector) {
    if (!Log.updateSettings("hybrid", settings)) return;
    setStatus(message, "success");
    const target = results.querySelector(focusSelector) || results.querySelector(".sbd-result-heading h3");
    target?.focus();
  }

  function struggleBox(struggle, goal, info) {
    const box = document.createElement("section");
    box.className = "struggle-box";
    box.setAttribute("aria-labelledby", "hybrid-struggle-title");
    const title = textElement("h3", "struggle-box-title", STRUGGLE_TITLE);
    title.id = "hybrid-struggle-title";
    const { finalHyrox, finalVdot } = struggle.projection;
    const changes = [];
    if (finalHyrox > goal.hyroxTime) changes.push(`${clock(finalHyrox)} sur HYROX`);
    const run = Science.predict(finalVdot, info.meters);
    if (Math.round(run) > goal.runTime) changes.push(`${clock(run)} sur ${info.name}`);
    const aim = changes.length ? changes.join(" et ") : "la projection de l'analyse";
    const actions = document.createElement("div");
    actions.className = "struggle-box-actions";
    const adapt = textElement("button", "btn btn-primary", "Adapter le programme");
    adapt.type = "button";
    adapt.addEventListener("click", () => {
      chooseStruggle(
        {
          mode: "adapte",
          adaptedFrom: struggle.from,
          adaptedHyrox: finalHyrox,
          adaptedVdot: finalVdot,
          adaptedOn: Goals.today(),
          keptAt: sessionCount(struggle.plan),
        },
        `Programme adapté : à partir de la semaine ${struggle.from + 1}, il vise ${aim}. Ton objectif ne change pas.`,
        ".adapted-banner summary",
      );
    });
    const keep = textElement("button", "btn btn-outline", "Garder mes temps cibles");
    keep.type = "button";
    keep.addEventListener("click", () => {
      chooseStruggle(
        { mode: "cible", keptAt: sessionCount(struggle.plan) },
        "Tu gardes tes temps cibles : les allures continuent de s'ajuster à chaque séance validée.",
        ".sbd-result-heading h3",
      );
    });
    actions.append(adapt, keep);
    box.append(
      title,
      textElement("p", "", `${struggleGap(struggle)[0].toUpperCase()}${struggleGap(struggle).slice(1)}. Veux-tu adapter le programme\u00a0?`),
      textElement(
        "p",
        "",
        `Adapter\u00a0: à partir de la semaine ${struggle.from + 1}, le programme vise la projection de l'analyse (${aim}) au lieu de tes temps cibles. Les semaines passées et ton objectif ne changent pas.`,
      ),
      actions,
    );
    return box;
  }

  // Bandeau du mode adapté, avec le retour aux temps cibles.
  function adaptedBanner({ on, fromWeek, hyrox, goalHyrox, run, goalRun, distance, total }) {
    const banner = document.createElement("section");
    banner.className = "adapted-banner";
    banner.setAttribute("aria-labelledby", "hybrid-adapted-title");
    const title = textElement("h3", "adapted-banner-title", `Programme adapté le ${Goals.formatDate(on)}`);
    title.id = "hybrid-adapted-title";
    const changes = [];
    if (Math.round(hyrox) !== goalHyrox) changes.push(`${clock(hyrox)} au lieu de ${clock(goalHyrox)} sur HYROX`);
    if (Math.round(run) > goalRun) changes.push(`${clock(run)} au lieu de ${clock(goalRun)} sur ${distance}`);
    const back = textElement("button", "btn btn-outline", "Revenir à mes temps cibles");
    back.type = "button";
    back.addEventListener("click", () => {
      chooseStruggle(
        { mode: "cible", keptAt: Math.max(total, sessionCount(currentPlan)) },
        "Programme revenu à tes temps cibles.",
        ".sbd-result-heading h3",
      );
    });
    banner.append(
      title,
      textElement(
        "p",
        "",
        `Il vise ${changes.length ? changes.join(" et ") : "la projection de l'analyse"} à partir de la semaine ${fromWeek + 1}. Ton objectif ne change pas.`,
      ),
      back,
    );
    return banner;
  }

  function hidePlan() {
    results.hidden = true;
    results.replaceChildren();
    currentPlan = null;
    currentWarning = null;
    currentStruggle = null;
  }

  // Affiche le plan validé (et sa pop-up d'avertissement si besoin). Renvoie
  // false s'il ne peut pas être calculé. Un encadré « trop dur » qui apparaît
  // est annoncé une fois par le statut.
  function renderProgram() {
    const shown = drawProgram();
    syncAmbition();
    if (currentStruggle && !struggleAnnounced) announceStruggle();
    struggleAnnounced = Boolean(currentStruggle);
    return shown;
  }

  // Annonce l'encadré « trop dur ». Si la pop-up modale est ouverte, la page
  // derrière est inerte : l'annonce attend sa fermeture.
  let struggleAnnouncePending = false;
  function announceStruggle() {
    if (!currentStruggle) return;
    if (!ambitionDialog?.open) {
      setStatus(struggleStatus(currentStruggle), "info");
      return;
    }
    if (struggleAnnouncePending) return;
    struggleAnnouncePending = true;
    ambitionDialog.addEventListener(
      "close",
      () => {
        struggleAnnouncePending = false;
        if (currentStruggle) setStatus(struggleStatus(currentStruggle), "info");
      },
      { once: true },
    );
  }

  function drawProgram() {
    hidePlan();
    const active = Log.activeProgram("hybrid");
    if (!active) return false;
    const goal = Goals.load("hybrid");
    const records = savedRecords();
    const missing = missingPrerequisites(records);
    if (missing.length) {
      setStatus(missingMessage(missing), "error");
      return false;
    }
    if (!goal) {
      setStatus("Objectif introuvable : abandonne le programme puis refais le questionnaire.", "error");
      return false;
    }
    const assessment = Goals.assess("hybrid", goal, records);
    const info = Goals.RUN_DISTANCES[goal.distance];
    const known = Goals.currentRunTime(goal.distance, records);
    if (!assessment || !info || !known) {
      setStatus(missingMessage(["tes chronos 5 km et 10 km", "ton chrono HYROX"]), "error");
      return false;
    }
    const settings = normalizeSettings(active.settings);
    const Coach = window.LuxaProgramCoach;
    const athlete = readProfile();
    const choice = Rhythm.read(active);
    const dayCount = choice.sessions ?? 6;
    const onePerDay = choice.chosen && active.settings.perDay === 1;
    const schedule = scheduleFor(goal, active);
    currentPlan = schedule.plan;
    // Rang d'une semaine : il peut changer en cours de plan.
    const rankFor = (weekIndex) => {
      const rank = Log.rankAt(active, Log.addDaysISO(schedule.start, 7 * weekIndex));
      return RANK_KEYS.includes(rank) ? rank : null;
    };
    const adapted = (weekIndex) => weekIndex >= schedule.current;
    const raceDate = Goals.formatDate(goal.date);

    // ----- Cibles : montée linéaire du niveau actuel jusqu'aux temps visés -----
    // Projection de l'analyse : jamais plus ambitieuse que les temps visés. Elle
    // sert au mode adapté, et de cible au rythme « En douceur ».
    const projection = {
      finalHyrox: Math.round(Math.max(goal.hyroxTime, assessment.hyrox.projected)),
      finalVdot: Math.round(Math.min(Science.vdot(info.meters, goal.runTime), Science.vdot(info.meters, assessment.running.projected)) * 100) / 100,
    };
    const easy = choice.easy;
    // Version du calcul, enregistrée à la validation : un programme d'avant la
    // révision garde exactement son plan.
    const { engine: planEngine } = Log.configOf("hybrid", active);
    const modern = MODERN_ENGINES.includes(planEngine);
    const revised = REVISED_ENGINES.includes(planEngine);
    // Problème cardiaque (calcul 3) : tout se court en aisance respiratoire, et
    // les stations se font 25 % moins vite que le temps visé.
    const calm = revised && athlete.cardio;
    const calmFactor = calm ? 1.25 : 1;
    const swaps = revised
      ? Object.fromEntries(Object.entries({ squat: ["back-squat", "squat"], bench: ["bench", "hpush"], deadlift: ["deadlift", "hinge"] }).map(([key, args]) => [key, athlete.swap(...args)]))
      : {};
    const levels = modern ? RANK_VOLUME_2 : RANK_VOLUME;
    const templates = planTemplates(schedule.weeks, modern);
    const progress = planProgress(templates);
    const targetPlan = {
      startHyrox: Goals.parseClock(records.hyrox),
      startVdot: Science.vdot(info.meters, known.seconds),
      finalHyrox: easy ? projection.finalHyrox : goal.hyroxTime,
      finalVdot: easy ? projection.finalVdot : Science.vdot(info.meters, goal.runTime),
      // Mode adapté (choix « Adapter le programme ») : { fromWeek, finalHyrox, finalVdot }.
      adapted: settings.adapted
        ? { ...settings.adapted, fromWeek: Math.min(settings.adapted.fromWeek, templates.length - 1) }
        : null,
    };
    const vdotNow = targetPlan.startVdot;
    const vdotGoal = targetPlan.finalVdot;
    const targetsFor = (weekIndex) => weekTargets(weekIndex, progress, targetPlan);
    // Temps visé le jour de course : l'objectif, ou la projection en mode adapté.
    const raceTarget = targetPlan.adapted ? targetPlan.adapted.finalHyrox : targetPlan.finalHyrox;

    // Ça devient trop dur : en mode « cible », l'encadré propose de viser la
    // projection de l'analyse (jamais plus ambitieuse que les temps visés)
    // si les dernières séances s'écartent trop du prévu, et si l'adaptation
    // change vraiment quelque chose.
    const struggle = Log.struggle("hybrid", schedule.plan, settings.keptAt);
    const canAdapt = !easy && (projection.finalHyrox > goal.hyroxTime || projection.finalVdot < vdotGoal - 0.01);
    currentStruggle =
      !targetPlan.adapted && struggle.tooHard && canAdapt
        ? { plan: schedule.plan, total: struggle.total, from: schedule.current, projection, percent: struggle.ratio !== null && struggle.ratio < 0.95 ? Math.round(struggle.ratio * 100) : null, failed: struggle.failed, considered: struggle.considered }
        : null;

    // Avertissement si un des temps visés est « Peu réaliste » : marche par
    // semaine (allure 10 km, chrono HYROX) et date réaliste la plus tardive.
    // Pas en mode adapté : le plan vise alors la projection de l'analyse.
    if (!targetPlan.adapted && !easy && (assessment.hyrox.verdict === "irrealiste" || assessment.running.verdict === "irrealiste")) {
      const steps = Math.max(1, progress.lastLoad);
      const tenKmPace = (vdot) => Science.predict(vdot, 10000) / 10;
      const dates = [assessment.hyrox.suggestedDate, assessment.running.suggestedDate].filter(Boolean).sort();
      currentWarning = {
        plan: schedule.plan,
        paragraphs: ambitionParagraphs({
          runGain: Math.max(0, tenKmPace(vdotNow) - tenKmPace(vdotGoal)) / steps,
          hyroxGain: Math.max(0, targetPlan.startHyrox - targetPlan.finalHyrox) / steps,
          lastLoad: progress.lastLoad,
          suggestedDate: dates[dates.length - 1] ?? null,
          runUnrealistic: assessment.running.verdict === "irrealiste",
        }),
      };
    }
    const speed = Log.speedAdjustment("hybrid", undefined, [...Goals.runBaseKeys([goal.distance], savedRecords()), "hyrox"]);
    function pacesFor(weekIndex) {
      const targets = targetsFor(weekIndex);
      const value = targets.vdot;
      const daniels = Science.paces(value);
      const factor = adapted(weekIndex) ? speed.factor : 1;
      // Allure HYROX : la moitié du temps de la semaine sur 8 km, jamais plus rapide que le seuil.
      const hyrox = Math.max(daniels.threshold, (targets.hyroxTime * 0.5) / 8);
      return {
        interval: daniels.interval / factor,
        threshold: daniels.threshold / factor,
        hyrox: hyrox / factor,
        tenKm: Science.predict(value, 10000) / 10 / factor,
        easyFast: daniels.easyFast / factor,
        easySlow: daniels.easySlow / factor,
      };
    }
    const easyLabel = (p) => `facile ${clock(p.easyFast)}–${pace(p.easySlow)}`;
    const runTrack = (key, label, secondsPerKm, speedLabel, weekIndex) => ({
      key,
      label,
      kind: "run",
      target: { speed: 3600 / secondsPerKm, ...(adapted(weekIndex) ? Log.appliedTarget(speed.factor) : {}) },
      speedLabel,
    });

    // ----- Charges -----
    const liftAdjust = Object.fromEntries(["squat", "bench", "deadlift"].map((key) => [key, Log.strengthAdjustment("hybrid", key)]));
    const LIFT_LABELS = { squat: "Squat", bench: "Développé couché", deadlift: "Soulevé de terre" };
    function liftRow(key, sets, reps, percentage, weekIndex) {
      const label = LIFT_LABELS[key];
      if (swaps[key]) {
        const { name } = swaps[key];
        return { name, dose: `${sets} × 8–10`, intensity: "RPE 7", rest: "2 min", track: { key: `${key}-variante`, label: `${name} · ${sets} × 8`, kind: "strength", target: { sets, reps: 8 } } };
      }
      const adjustment = liftAdjust[key];
      const factor = adapted(weekIndex) ? adjustment.factor : 1;
      const pct = athlete.conservative || easy ? Math.min(percentage, 70) : percentage;
      const oneRepMax = Number(savedRecords()[key]);
      const kg = roundTo((oneRepMax * factor * pct) / 100, 2.5);
      return {
        name: label,
        dose: `${sets} × ${reps}`,
        intensity: `${formatWeight(pct)} % · ≈ ${formatWeight(kg)} kg`,
        rest: "2 à 3 min",
        note: adapted(weekIndex) && adjustment.lastFailed ? Tracker.strengthNote(adjustment) : "",
        track: { key, label: `${label} · ${sets} × ${reps} à ${formatWeight(kg)} kg`, kind: "strength", target: { sets, reps, load: kg, rir: 2, tm: oneRepMax * factor, ...Log.appliedTarget(factor) } },
      };
    }

    // ----- Stations -----
    const weights = RACE_WEIGHTS[`${settings.division}-${settings.gender}`];
    // Répartition du temps HYROX de chaque semaine (calculée une fois par semaine).
    const splitsCache = new Map();
    function splitsFor(weekIndex) {
      if (!splitsCache.has(weekIndex)) splitsCache.set(weekIndex, targetSplits(targetsFor(weekIndex).hyroxTime));
      return splitsCache.get(weekIndex);
    }
    const gaps = stationGaps();
    const priority = gaps.order;
    const weightFor = (key) => (weights[key] ? `${weights[key]} · ` : "");
    // Traîneaux lourds : poids de course + 15 % les semaines de charge ; au
    // poids de course (sans surcharge) en semaine de simulation ou si le
    // profil demande de la prudence.
    function heavySled(key, overload) {
      if (!overload) return `${weights[key]} (poids de course)`;
      const kg = Number.parseFloat(weights[key]);
      return `${formatWeight(roundTo(kg * 1.15, 2.5))} kg (course + 15 %)`;
    }
    const stationFactor = (key, weekIndex) => (Log && adapted(weekIndex) ? Log.timeAdjustment("hybrid", `station-${key}`).factor : 1);
    // Station trop facile : plus exigeante les semaines de charge à venir, jamais
    // en semaine allégée, en douceur ou avec un profil prudent.
    const newContent = (weekIndex) => Log.hasNewContent(active, Log.addDaysISO(schedule.start, 7 * weekIndex));
    const easeOf = (key, weekIndex) =>
      adapted(weekIndex) && newContent(weekIndex) && weekKind(templates[weekIndex]) === "build" && !isLightWeek(weekIndex) && !easy && !athlete.conservative ? Log.stationEase("hybrid", `station-${key}`) : 0;
    const stationNote = (factor, note) => [Tracker.timeNote(factor), note].filter(Boolean).join(" ");
    // Station d'un tour hybride (`full` faux) ou d'une simulation : même
    // ajustement, et un temps facultatif à noter dans la validation.
    function roundStation(key, full, weekIndex) {
      const factor = stationFactor(key, weekIndex);
      const { name, half } = STATIONS[key];
      const { distance, share, label, note } = full ? { distance: "Station complète", share: 1, label: "station complète", note: "" } : Stations.lap(easeOf(key, weekIndex), key, half);
      const seconds = splitsFor(weekIndex)[key] * share * factor * calmFactor;
      return {
        name,
        dose: distance,
        intensity: `${weightFor(key)}en ${clock(seconds)}`,
        rest: "—",
        note: stationNote(factor, note),
        track: {
          key: `station-${key}`,
          label: `${name} · ${label} · prévu ${clock(seconds)}`,
          kind: "time",
          optional: true,
          target: { seconds: Math.round(seconds), ...Log.appliedTarget(factor) },
        },
      };
    }

    // Travail ciblé d'une station : fractions de la distance de course, au
    // temps visé, ajusté à tes temps réels des dernières séances.
    function stationRow(key, sets, weekIndex, rest = "60 s") {
      const station = STATIONS[key];
      const factor = stationFactor(key, weekIndex);
      const drill = Stations.drill(easeOf(key, weekIndex), { sets, rest, quarter: station.quarter, half: station.half });
      const seconds = drill.time(splitsFor(weekIndex)[key]) * factor * calmFactor;
      return {
        name: station.name,
        dose: `${drill.sets} × ${drill.distance}`,
        intensity: `${weightFor(key)}en ${clock(seconds)}`,
        rest: drill.rest,
        baseRest: rest,
        note: stationNote(factor, drill.note),
        track: {
          key: `station-${key}`,
          label: `${station.name} · ${drill.sets} × ${drill.distance}${drill.mark} en ${clock(seconds)}`,
          kind: "time",
          target: { seconds: Math.round(seconds), ...Log.appliedTarget(factor) },
        },
      };
    }

    // ----- Séances d'une semaine -----
    const buildWeeks = templates.filter((template) => weekKind(template) === "build").length;
    const roundsCap = Log.roundsCap("hybrid", "hybrid-rounds");

    // Semaine allégée à la demande du membre (semaines de charge seulement).
    const isLightWeek = (weekIndex) => weekKind(templates[weekIndex]) === "build" && Log.isLight(active, schedule.plan, weekIndex);

    // Tendons du coureur (charges lourdes et lentes ou maintiens), puis mobilité.
    // Une série de moins hors des semaines de charge. Sources : README, « Tendons
    // et mobilité ».
    const TENDON_TEMPO = "3 s pour monter, 3 s pour descendre, sans élan";
    function runnerRows(light) {
      const sets = light ? 2 : 3;
      const heavy = athlete.conservative || easy || (revised && athlete.painful) ? "Charge légère, RPE 5" : "Lourd, 2 répétitions en réserve";
      const row = (key, name, dose, intensity, rest) => ({ name, dose, intensity, rest, track: { key: `hybrid-${key}`, label: `${name} · ${dose}`, kind: "check", target: {} } });
      return {
        calf: row("tendon-calf", "Mollets debout, jambe tendue", `${sets} × 8 / jambe`, `${heavy} · tendon d'Achille`, "90 s"),
        soleus: row("tendon-soleus", "Mollets assis, genou plié", `${sets} × 10 / jambe`, `${heavy} · soléaire et tendon d'Achille`, "90 s"),
        knee: row("tendon-knee", "Chaise contre un mur", `${sets} × 45 s`, "Cuisses presque à l'horizontale · tendon rotulien", "60 s"),
        hamstring: row("tendon-hamstring", "Pont sur une jambe, maintenu", `${sets} × 30 s / jambe`, "Bassin haut et immobile · ischio-jambiers", "45 s"),
        ankle: row("mobility-ankle", "Cheville, genou vers le mur", "2 × 10 / côté", "Talon au sol", "—"),
        hip: row("mobility-hip", "Fente basse, fléchisseurs de hanche", "2 × 45 s / côté", "Fessier serré, buste droit", "—"),
        swing: row("mobility-hamstring", "Balancements de jambe", "2 × 12 / jambe", "D'avant en arrière, amplitude contrôlée", "—"),
        back: row("mobility-back", "Fente avec rotation du buste", "2 × 6 / côté", "Main vers le plafond, expire en tournant", "—"),
      };
    }
    // Jour 6, après la sortie longue : la séance complète.
    const tendonSession = (light) => ({
      title: "Tendons et mobilité",
      load: "recup",
      intro: `Environ 40 min. Tendons d'abord : ${TENDON_TEMPO}. Puis mobilité, sans forcer. Une gêne légère est acceptable ; si un tendon fait mal, allège ou arrête l'exercice.`,
      rows: Object.values(runnerRows(light)),
    });
    // Jour 3, trois jours avant : rappel court pour les mollets, que le squat et
    // le soulevé de terre ne travaillent pas, et la souplesse. Mêmes rangs que le
    // jour 6 ; jamais la semaine de la course ni avec une séance par jour. Une
    // seule réponse à la validation : sauter ce rappel ne fait pas une séance ratée.
    const recallRows = (light) => {
      const { calf, soleus, ankle, hip } = runnerRows(light);
      const track = { key: "hybrid-tendons", label: "Tendons et souplesse · 15 min", kind: "check", target: {} };
      return singleAnswer([calf, soleus, ankle, hip], track);
    };
    // Une seule réponse, à la dernière ligne, pour plusieurs exercices.
    const singleAnswer = (rows, track) => rows.map((item, index) => ({ ...item, track: index === rows.length - 1 ? track : undefined }));
    const volumeRankFor = (weekIndex) => (choice.chosen ? Rhythm.rankFor(choice, rankFor(weekIndex)) : (rankFor(weekIndex) ?? "chad"));
    const volumeLevelFor = (weekIndex) => levels[volumeRankFor(weekIndex)];
    const canRecall = (weekIndex) => volumeLevelFor(weekIndex).mobility && !onePerDay && weekKind(templates[weekIndex]) !== "taper";
    const hasRecall = (weekIndex) => canRecall(weekIndex) && Log.hasNewContent(active, Log.addDaysISO(schedule.start, 7 * weekIndex), "tendonsFrom");

    // Calcul 1 : jours complétés (course le matin, salle le soir, comme le calcul
    // 2) à partir de `config.fullDaysFrom`, à la demande du membre. Les charges,
    // les allures et les jours d'avant ne changent pas.
    const canFill = !modern && !onePerDay;
    const fullFrom = canFill ? (active.config?.fullDaysFrom ?? null) : null;
    const typesFor = (weekIndex) => (weekKind(templates[weekIndex]) === "taper" ? KEPT_TAPER_DAYS : KEPT_DAYS)[dayCount] ?? KEPT_DAYS[6];
    const datesFor = (weekIndex) => Rhythm.dates({ choice, start: schedule.start, weekIndex, count: typesFor(weekIndex).length, final: schedule.final });
    const isFull = (date) => Boolean(fullFrom && date && date >= fullFrom);
    // Au moins un jour à venir n'a qu'une séance.
    const canFillDays = () => canFill && !fullFrom && templates.some((_, index) => {
      const level = volumeLevelFor(index);
      const missing = [null, !level.tuesdayRun, level.alternate, !level.gapSession, !level.fridayRun];
      return index >= schedule.current && weekKind(templates[index]) !== "taper" && datesFor(index).some((date, day) => date > Goals.today() && missing[typesFor(index)[day]]);
    });
    // Demain, ou le lendemain du dernier jour déjà validé d'avance.
    function nextFullDay() {
      const validated = Log.list("hybrid").filter(({ plan }) => plan === schedule.plan).map(({ week, day }) => (week < templates.length && datesFor(week)[Math.floor(day / 2)]) || "");
      return Log.addDaysISO([Goals.today(), ...validated].sort().at(-1), 1);
    }

    // Course rapide variée et tours sous fatigue, à partir de `config.mixFrom`
    // (README, « Course rapide et tours sous fatigue »). Jamais en douceur ni avec
    // un problème cardiaque ; la semaine de la course garde son contenu.
    const canMix = !easy && !calm;
    const mixFrom = canMix ? (active.config?.mixFrom ?? null) : null;
    const isMixed = (date) => Boolean(mixFrom && date && date >= mixFrom);
    // Tours de la dernière semaine de charge annulés par un jour de congé : la
    // semaine allégée qui suit en reçoit deux, à la place de ses tours hybrides.
    const lostCircuit = (weekIndex) => weekIndex >= 0 && weekKind(templates[weekIndex]) === "build" && Rhythm.isOff(datesFor(weekIndex)[typesFor(weekIndex).indexOf(4)]);
    const hasCircuit = (weekIndex) => {
      const kind = weekKind(templates[weekIndex]);
      return Boolean(volumeLevelFor(weekIndex).circuit) && (kind === "build" || (kind === "deload" && lostCircuit(weekIndex - 1)));
    };
    // Semaines à venir que la mise à jour changerait.
    const mixWeeks = () => (canMix && !mixFrom ? templates.flatMap((_, index) => {
      const kind = weekKind(templates[index]);
      const changes = (type) => (type === 0 && !["deload", "taper"].includes(kind)) || (type === 4 && hasCircuit(index));
      return index >= schedule.current && datesFor(index).some((date, day) => date > Goals.today() && changes(typesFor(index)[day])) ? [index] : [];
    }) : []);

    // Kilomètres par semaine (js/weekly-km.js) : null si le membre ne les a pas
    // indiqués, le plan garde alors son contenu.
    const prudentKm = athlete.conservative || athlete.lowImpact || athlete.cardio;
    const kmPlan = WeeklyKm.plan({
      active,
      start: schedule.start,
      weeks: templates.map((template, index) => ({ kind: weekKind(template), light: isLightWeek(index) })),
      growth: WeeklyKm.growthFor(choice, prudentKm),
      goalGrowth: WeeklyKm.GOAL_GROWTH[prudentKm ? "prudent" : "usual"],
      build: (weekIndex) => weekSessions(weekIndex),
    });

    function weekSessions(weekIndex) {
      const kind = weekKind(templates[weekIndex]);
      const volumeLevel = volumeLevelFor(weekIndex);
      // `types` : jour type de chaque jour gardé (durs : 0, 2 et 4).
      const types = typesFor(weekIndex);
      // Volume de chaque jour type, complété si la mise à jour le concerne.
      const dates = datesFor(weekIndex);
      const { tuesday: shortRun, wednesday: wednesdayRun, friday: fridayMinutes } = RANK_VOLUME_2[volumeRankFor(weekIndex)];
      const filledLevel = { ...volumeLevel, ...FULL_DAYS, tuesday: volumeLevel.tuesdayRun ? volumeLevel.tuesday : shortRun, wednesday: wednesdayRun, friday: fridayMinutes };
      const levelOf = (type) => (isFull(dates[types.indexOf(type)]) ? filledLevel : volumeLevel);
      const eased = isLightWeek(weekIndex);
      const buildIndex = templates.slice(0, weekIndex).filter((template) => weekKind(template) === "build").length;
      // Les plans courts (moins de 5 semaines de charge) s'arrêtent sous le pic.
      const step = Math.min(1, buildIndex / Math.max(buildWeeks - 1, 4));
      // Calcul 4 : 60 % des volumes de la dernière semaine de charge, en semaine
      // allégée comme en semaine de course.
      const recovery = RECOVERY_ENGINES.includes(planEngine) && (kind === "deload" || kind === "taper");
      const loadIndex = recovery ? buildIndex - 1 : buildIndex;
      const volumeStep = Math.min(1, loadIndex / Math.max(buildWeeks - 1, 4));
      const range = (min, max) => Math.round(min + (max - min) * volumeStep);
      // Calcul 2 : l'affûtage baisse le volume, jamais l'intensité.
      const percent = (min, max) => roundTo(min + (max - min) * step, 2.5) - (kind === "build" || kind === "simulation" || kind === "pretaper" ? 0 : 10);
      const p = pacesFor(weekIndex);
      const weekHyrox = targetsFor(weekIndex).hyroxTime;
      const light = kind === "deload" || kind === "taper";
      // Surcharge des traîneaux : semaines de charge seulement, jamais avec un profil prudent.
      const sledOverload = kind === "build" && !athlete.conservative && !(revised && athlete.painful) && volumeLevel.heavySled;
      // Volume du jour : −40 % en semaine allégée, −50 % des jours 1 à 4 en
      // affûtage (calcul 2 : −40 % puis −60 %, et −25 % autour de la simulation).
      const pretaper = kind === "pretaper";
      const volume = (value) => Math.max(1, Math.round(value * (kind === "deload" || recovery || pretaper ? 0.6 : kind === "taper" ? (modern ? 0.4 : 0.5) : modern && kind === "simulation" ? 0.75 : eased ? Coach.LIGHT_VOLUME : 1)));
      // Calcul 2 : un footing dure au moins 20 min, même en semaine allégée.
      // Comme les footings ajoutés au calcul 1.
      const easyMinutes = (value, added = false) => ((modern && !recovery) || added ? Math.max(20, volume(value)) : volume(value));
      const stationSets = volume(range(...volumeLevel.stations));
      const [rankSets, liftReps, liftMax, liftStart = Math.min(72.5, liftMax)] = volumeLevel.lift;
      const liftSets = pretaper ? 2 : eased ? Coach.lighten(rankSets) : rankSets;
      const heavySets = pretaper ? 2 : eased ? 3 : 4;
      // Affûtage du calcul 2 : une seule séance de jambes, courte, à charge
      // presque inchangée ; la chaîne postérieure, plus proche de la course, s'allège.
      const lightSets = recovery ? volume(liftSets) : modern && kind === "taper" ? 2 : 3;
      const squatPercent = modern && kind === "taper" ? liftMax - 5 : percent(liftStart, liftMax);
      // Rangs Bronze à Or : VMA et seuil alternent d'une semaine de charge à l'autre.
      // En douceur : jamais de VMA, le seuil suffit.
      // Avec une séance par jour, le calcul 2 les alterne à tous les rangs.
      const alternate = volumeLevel.alternate || (modern && onePerDay);
      const thresholdWeek = easy || (alternate && kind === "build" && buildIndex % 2 === 1);
      // Intensité d'une séance dure : « modéré » en semaine allégée ou d'affûtage.
      const hard = light ? "modere" : "intense";
      const easyPace = (p.easyFast + p.easySlow) / 2;
      const easyKm = (minutes) => (minutes * 60) / easyPace;
      const kmNote = (minutes) => (kmWeek ? `≈ ${WeeklyKm.formatKm(easyKm(minutes))}` : "");
      const footing = (key, minutes, accelerations) => ({
        title: "Footing facile",
        load: "facile",
        km: easyKm(minutes),
        intro: "Aisance respiratoire : tu dois pouvoir parler.",
        rows: [
          {
            name: "Footing facile",
            dose: `${minutes} min`,
            intensity: easyLabel(p),
            rest: accelerations && !calm ? `puis ${accelerations} × 20 s d'accélération` : "—",
            note: kmNote(minutes),
            track: runTrack(key, `Footing · ${minutes} min`, (p.easyFast + p.easySlow) / 2, "Vitesse moyenne", weekIndex),
          },
        ],
      });

      // Contenu d'origine des courses, avant la répartition des kilomètres.
      const mondayEasy = kind === "deload" || calm;
      const activation = kind === "taper" ? 20 : recovery ? volume(volumeLevel.friday ?? 30) : (levelOf(4).friday ?? 30);
      const longBase = longMinutes();
      const base = {
        vma: volume(range(...volumeLevel.vma)),
        threshold: volume(range(...volumeLevel.threshold)),
        rounds: volume(range(...volumeLevel.rounds)),
        monday: recovery && calm ? volume(30) : 30,
        tuesday: easyMinutes(range(...levelOf(1).tuesday), !volumeLevel.tuesdayRun),
        wednesday: volumeLevel.alternate ? easyMinutes(range(...(levelOf(2).wednesday ?? [30, 30])), !volumeLevel.wednesday) : recovery ? volume(30) : 30,
        thursday: easyMinutes(range(...volumeLevel.thursday)),
        long: longBase,
      };
      // Séance déjà validée : son nombre de tours reste celui qui a été noté.
      const notedRounds = Log.itemHistory("hybrid", "hybrid-rounds", schedule.plan).find((item) => item.week === weekIndex)?.target.rounds;
      if (notedRounds) base.rounds = Math.min(base.rounds, notedRounds);
      else if (adapted(weekIndex) && roundsCap !== null && kind === "build") base.rounds = Math.max(1, Math.min(base.rounds, roundsCap + 1));
      // Course rapide du jour 1 : contenu varié, ou null pour garder l'origine.
      const mixes = (type) => isMixed(dates[types.indexOf(type)]);
      const racePace = kind === "simulation" || pretaper;
      const fast = !mixes(0) || mondayEasy || kind === "taper"
        ? null
        : racePace
          ? { title: "Fractionné 1 km", name: "Fractions 1 km", unit: "1 km", reps: base.vma, min: Math.min(2, base.vma), km: 1, minutes: p.hyrox / 60 + 1.5, rest: "90 s", advice: "L'allure de ta course : régulière, sans accélérer sur la fin." }
          : Stations.fastRun({ buildIndex, step, km: base.vma, pace: p.interval, prudent: athlete.conservative || eased });
      // Tours sous fatigue du jour 5.
      const circuit = mixes(4) && hasCircuit(weekIndex)
        ? Stations.circuitRounds({ program: "hybrid", plan: schedule.plan, week: weekIndex, rounds: kind === "deload" ? 2 : volume(range(...volumeLevel.circuit)), adapted: adapted(weekIndex) })
        : 0;
      const kmWeek = kmPlan?.week(weekIndex, runParts()) ?? null;
      const minutesOf = (id) => kmWeek?.minutes[id] ?? base[id];
      const repsOf = (id) => kmWeek?.reps[id] ?? base[id];
      const cooldown = 10 + (kmWeek?.tail ?? 0);

      // Courses des jours gardés, pour js/weekly-km.js.
      function runParts() {
        const kept = (type) => types.includes(type);
        // Semaine complétée en cours de route : les séances ajoutées restent hors
        // du calcul, pour ne pas changer les jours déjà passés.
        const level = dates.every(isFull) ? filledLevel : volumeLevel;
        // De même pour la course rapide et les tours sous fatigue.
        const mixed = dates.every(isMixed);
        const twice = !onePerDay;
        const least = light || pretaper ? 10 : 20;
        const longestEasy = onePerDay ? 75 : 60;
        const thresholds = (kept(0) && !mondayEasy && thresholdWeek && !fast ? 1 : 0) + (kept(2) && twice && !volumeLevel.alternate && !calm ? 1 : 0);
        const vma = kept(0) && !mondayEasy && (fast || !thresholdWeek);
        const footings = [
          kept(0) && mondayEasy && "monday",
          kept(1) && twice && level.tuesdayRun && "tuesday",
          kept(2) && twice && (level.alternate ? level.wednesday : calm) && "wednesday",
          kept(3) && "thursday",
        ].filter(Boolean);
        const fastSessions = thresholds + (vma ? 1 : 0);
        const fastMinutes = fast ? fast.reps * fast.minutes : vma ? base.vma * (p.interval / 60 + 2) : base.threshold * (p.threshold / 30 + 2);
        return {
          easy: easyPace,
          fixed: 25 * fastSessions + (kept(4) && (kind === "taper" || (twice && level.fridayRun)) ? activation : 0),
          laps: kept(4) && kind === "simulation" ? volumeLevel.simulation : mixed ? circuit : 0,
          quality: [
            ...(vma ? [fast ? { id: "vma", reps: fast.reps, min: fast.min, km: fast.km } : { id: "vma", reps: base.vma, min: Math.min(2, base.vma), km: 1 }] : []),
            ...(thresholds ? [{ id: "threshold", reps: base.threshold, min: 1, km: 2 * thresholds }] : []),
            ...(kept(4) && !["simulation", "taper"].includes(kind) && !(mixed && circuit) ? [{ id: "rounds", reps: base.rounds, min: 1, km: 1 }] : []),
          ],
          footings: [
            ...footings.map((id) => ({ id, minutes: base[id], min: least, max: longestEasy })),
            ...(kept(5) && kind !== "taper" ? [{ id: "long", minutes: base.long, min: least + 10, max: 120, long: true }] : []),
          ],
          // Une séance rapide dure 90 min au plus.
          tail: kept(0) && !mondayEasy ? 65 - fastMinutes : 0,
        };
      }

      // Jour 1 : VMA le matin, force jambes le soir (dur).
      const vmaReps = repsOf("vma");
      const thresholdReps = repsOf("threshold");
      const thresholdSession = {
        title: "Seuil",
        load: hard,
        km: thresholdReps * 2 + easyKm(15 + (thresholdWeek ? cooldown : 10)),
        intro: `Échauffement 15 min facile, retour au calme ${thresholdWeek ? cooldown : 10} min.`,
        rows: [
          { name: "Répétitions 2 km", dose: `${thresholdReps} × 2 km`, intensity: `allure seuil ${pace(p.threshold)}`, rest: "2 min", track: runTrack("hybrid-threshold", `Seuil · ${thresholdReps} × 2 km`, p.threshold, "Vitesse moyenne sur les 2 km", weekIndex) },
        ],
      };
      // Sauts courts avant le squat : jamais avec un profil prudent ou à faible
      // impact, ni en douceur.
      const jumps = kind === "build" && volumeLevel.jumps && !athlete.conservative && !athlete.lowImpact && !(revised && athlete.painful) && !easy;
      function fastSession() {
        const reps = kmWeek?.reps.vma ?? fast.reps;
        const speedPace = racePace ? p.hyrox : p.interval;
        const jog = fast.unit === "4 min" ? 3 * reps : 0;
        return {
          title: fast.title,
          load: hard,
          km: reps * fast.km + easyKm(15 + cooldown + jog),
          intro: `Échauffement 15 min facile, retour au calme ${cooldown} min. ${fast.advice}`.trim(),
          rows: [
            { name: fast.name, dose: `${reps} × ${fast.unit}`, intensity: `allure ${racePace ? "HYROX" : "VMA"} ${pace(speedPace)}`, rest: fast.rest, track: runTrack(racePace ? "hybrid-race-pace" : "hybrid-vma", `${fast.name} · ${reps} × ${fast.unit}`, speedPace, "Vitesse moyenne sur les parties rapides", weekIndex) },
          ],
        };
      }
      const monday = [
        mondayEasy
          ? footing("hybrid-recovery-easy", minutesOf("monday"), kind === "deload" && recovery ? 0 : 6)
          : fast
            ? fastSession()
            : thresholdWeek
            ? thresholdSession
            : {
              title: kind === "taper" ? "VMA · rappel d'allure" : "VMA",
              load: hard,
              km: vmaReps + easyKm(15 + cooldown),
              intro: `Échauffement 15 min facile, retour au calme ${cooldown} min.`,
              rows: [
                { name: "Fractions 1000 m", dose: `${vmaReps} × 1000 m`, intensity: `allure VMA ${pace(p.interval)}`, rest: planEngine === ENGINE ? "2 min" : "90 s", track: runTrack("hybrid-vma", `VMA · ${vmaReps} × 1000 m`, p.interval, "Vitesse moyenne sur les fractions", weekIndex) },
              ],
            },
        {
          title: "Force jambes",
          load: hard,
          intro: "Échauffement 10 min, puis garde 2 répétitions en réserve sur le squat.",
          rows: [
            ...(jumps ? [{ name: "Sauts pogo", dose: "3 × 10", intensity: "Petits rebonds, chevilles fermes", rest: "60 s" }] : []),
            liftRow("squat", light ? lightSets : liftSets, light ? 3 : liftReps, squatPercent, weekIndex),
            light
              ? { name: "Sled Push", dose: `2 × ${STATIONS.sledPush.quarter}`, intensity: weights.sledPush, rest: "90 s" }
              : { name: sledOverload ? "Sled Push lourd" : "Sled Push", dose: `${heavySets} × ${STATIONS.sledPush.quarter}`, intensity: heavySled("sledPush", sledOverload), rest: "2 min" },
            light
              ? { name: "Sled Pull", dose: `2 × ${STATIONS.sledPull.quarter}`, intensity: weights.sledPull, rest: "90 s" }
              : { name: sledOverload ? "Sled Pull lourd" : "Sled Pull", dose: `${heavySets} × ${STATIONS.sledPull.quarter}`, intensity: heavySled("sledPull", sledOverload), rest: "2 min" },
          ],
        },
      ];

      // Jour 2 : footing + accélérations le matin, moteur le soir (modéré).
      // Sans séance « Lacunes », les deux stations les plus faibles passent ici.
      const engineKeys = ["skiErg", "row", "wallBalls"];
      const gapsApart = levelOf(1).gapSession && !(modern && onePerDay);
      const engineStations = gapsApart ? engineKeys : [...new Set([...gaps.keys, ...engineKeys])].slice(0, 3);
      const tuesday = [
        ...(levelOf(1).tuesdayRun ? [footing("hybrid-tuesday-easy", minutesOf("tuesday"), 6)] : []),
        {
          title: "Moteur",
          load: "modere",
          intro: gapsApart ? "Fractionné sur ergomètres, puis haut du corps." : `Tes lacunes d'abord (${gaps.keys.map((key) => STATIONS[key].name).join(" et ")}), puis haut du corps.`,
          rows: [
            ...engineStations.map((key) => stationRow(key, stationSets, weekIndex, key === "wallBalls" ? "45 s" : undefined)),
            liftRow("bench", recovery ? volume(heavySets) : light ? lightSets : heavySets, 5, percent(70, 80), weekIndex),
            { name: "Tractions", dose: `${light ? 2 : 3} séries`, intensity: "Max − 2 répétitions", rest: "90 s" },
          ],
        },
      ];

      // Jour 3 : seuil le matin, chaîne postérieure le soir (dur).
      const wednesday = [
        ...(!volumeLevel.alternate ? [calm ? footing("hybrid-wednesday-easy", minutesOf("wednesday"), 0) : thresholdSession] : levelOf(2).wednesday ? [footing("hybrid-wednesday-easy", minutesOf("wednesday"), 0)] : []),
        {
          title: "Chaîne postérieure",
          load: hard,
          intro: `Échauffement 10 min, puis garde 2 répétitions en réserve sur le soulevé de terre.${hasRecall(weekIndex) ? ` Termine par les tendons et la souplesse, environ 15 min : mollets lents, ${TENDON_TEMPO}. Si un tendon fait mal, allège ou arrête l'exercice.` : ""}`,
          rows: [
            liftRow("deadlift", light ? lightSets : liftSets, light ? 3 : liftReps, percent(modern ? liftStart - 2.5 : 70, liftMax - 2.5), weekIndex),
            stationRow("farmersCarry", stationSets, weekIndex),
            stationRow("sandbagLunges", stationSets, weekIndex),
            ...(hasRecall(weekIndex) ? recallRows(kind !== "build" || eased) : []),
          ],
        },
      ];

      // Jour 4 : footing le matin, lacunes le soir (facile).
      // Séance ajoutée au calcul 1 : souplesse au lieu du gainage.
      const addedGaps = levelOf(3).gapSession && !volumeLevel.gapSession;
      const { swing, back } = runnerRows(light);
      const thursday = [
        footing("hybrid-recovery-easy", minutesOf("thursday"), 0),
        // Affûtage du calcul 2 : plus de stations deux jours avant la course.
        ...(levelOf(3).gapSession && !((modern || addedGaps) && kind === "taper") ? [{
          title: "Lacunes",
          load: "modere",
          intro: `Technique d'abord, puis le temps visé : ${gaps.keys.map((key) => STATIONS[key].name).join(" et ")}.${addedGaps ? " Termine par 5 min de souplesse, sans forcer." : ""}`,
          rows: [
            ...gaps.keys.map((key) => stationRow(key, stationSets, weekIndex)),
            ...(addedGaps ? singleAnswer([swing, back], { key: "hybrid-supple", label: "Souplesse · 5 min", kind: "check", target: {} }) : [{ name: "Gainage", dose: `${recovery ? 2 : 3} séries`, intensity: "45 s", rest: "45 s", track: { key: "hybrid-core", label: `Gainage · ${recovery ? 2 : 3} séries`, kind: "check", target: {} } }]),
          ],
        }] : []),
      ];

      // Jour 5 : footing d'activation le matin, tours hybrides le soir (dur).
      // L'allure HYROX se travaille une seule fois dans la journée, le soir,
      // dans les tours hybrides : le matin ne fait que réveiller les jambes.
      let friday;
      if (kind === "taper") {
        friday = [footing("hybrid-recovery-easy", activation, 4)];
        friday[0].title = "Activation";
        friday[0].intro = "Veille de course : quelques accélérations pour garder du tonus, sans fatigue.";
      } else {
        const morning = footing("hybrid-friday-easy", activation, kind === "simulation" ? 0 : 4);
        morning.title = "Footing d'activation";
        morning.intro = "Court et facile : garde les jambes fraîches pour la séance du soir.";
        let evening;
        if (kind === "simulation") {
          const laps = volumeLevel.simulation;
          evening = {
            title: "Simulation",
            load: "intense",
            km: laps,
            intro: `Simulation ${laps < 8 ? `partielle (${laps} tours sur 8)` : "complète"} dans l'ordre de course : roxzone rapide, note tes temps.`,
            rows: [
              { name: "Simulation", dose: `${laps} × (1 km + station)`, intensity: `${laps < 8 ? "" : `objectif ${clock(weekHyrox)} · `}course ${calm ? easyLabel(p) : `à ${pace(p.hyrox)}`}`, rest: calm ? "Marche si besoin" : "Sans pause", track: { key: "hybrid-simulation", label: `Simulation · ${laps} tours`, kind: "rounds", target: { rounds: laps } } },
              ...STATION_KEYS.slice(0, laps).map((key) => roundStation(key, true, weekIndex)),
            ],
          };
        } else if (circuit) {
          evening = {
            title: "Tours sous fatigue",
            load: hard,
            km: circuit,
            intro: "Échauffement 10 min. Sors de la course et enchaîne les cinq exercices sans pause. Repose-toi 2 à 3 min seulement à la fin du tour.",
            rows: Stations.circuitRows({
              program: "hybrid",
              rounds: circuit,
              run: `1 km à ${pace(p.hyrox)}`,
              prudent: athlete.conservative || athlete.lowImpact || athlete.painful,
              station: (key) => {
                const factor = stationFactor(key, weekIndex);
                return { distance: STATIONS[key].quarter, weight: weights[key], seconds: (splitsFor(weekIndex)[key] / 4) * factor, factor, note: stationNote(factor, "") };
              },
            }),
          };
        } else {
          const rounds = repsOf("rounds");
          // Calcul 2, seconde moitié de la préparation : stations dans l'ordre de
          // la course, tantôt depuis le SkiErg, tantôt jusqu'aux wall balls.
          const raceOrder = modern && (pretaper || (kind === "build" && step >= 0.5));
          const raceStations = buildIndex % 2 ? STATION_KEYS.slice(-Math.min(rounds, 8)) : STATION_KEYS.slice(0, rounds);
          const picks = raceOrder ? raceStations : [...new Set(Array.from({ length: rounds }, (_, index) => priority[index % priority.length]))];
          evening = {
            title: "Tours hybrides",
            load: hard,
            km: rounds,
            intro: raceOrder ? "Enchaîne sans pause, stations dans l'ordre de la course : garde ton allure en sortant de chaque station." : "Enchaîne sans pause, stations dans l'ordre de tes lacunes.",
            rows: [
              { name: "Tours hybrides", dose: `${rounds} × (1 km + station)`, intensity: `1 km ${calm ? easyLabel(p) : `à ${pace(p.hyrox)}`} + station`, rest: calm ? "Marche si besoin" : "Sans pause", track: { key: "hybrid-rounds", label: `Tours hybrides · ${rounds} tour${revised && rounds < 2 ? "" : "s"}`, kind: "rounds", target: { rounds } } },
              ...picks.map((key) => roundStation(key, false, weekIndex)),
            ],
          };
        }
        friday = levelOf(4).fridayRun ? [morning, evening] : [evening];
      }

      // Jour 6 : sortie longue et mobilité (facile) ; jour de course en affûtage.
      let saturday;
      if (kind === "taper") {
        saturday = [
          {
            title: "Jour de course",
            load: "course",
            intro: `Course HYROX le ${raceDate}. Pars à ton allure, roxzone rapide, et finis fort.`,
            rows: [
              {
                name: "Course HYROX",
                dose: "8 × (1 km + station)",
                intensity: `objectif ${clock(raceTarget)} · course à ${pace(p.hyrox)}`,
                rest: "—",
                track: { key: "hybrid-race", label: `Course HYROX · objectif ${clock(raceTarget)}`, kind: "check", target: {} },
              },
            ],
          },
        ];
      } else {
        const minutes = minutesOf("long");
        const fastFinish = kind === "build" && !eased && !calm && volumeLevel.fastFinish;
        saturday = [
          {
            title: "Sortie longue",
            load: "facile",
            km: easyKm(minutes),
            intro: "Endurance fondamentale : tu dois pouvoir parler.",
            rows: [
              {
                name: "Sortie longue",
                dose: `${minutes} min`,
                intensity: fastFinish ? `${easyLabel(p)}, dernières 15 min à allure 10 km ${pace(p.tenKm)}` : easyLabel(p),
                rest: "—",
                note: kmNote(minutes),
                track: runTrack("hybrid-long-easy", `Sortie longue · ${minutes} min`, (p.easyFast + p.easySlow) / 2, "Vitesse moyenne", weekIndex),
              },
            ],
          },
          ...(volumeLevel.mobility && newContent(weekIndex) ? [tendonSession(kind !== "build" || eased)] : volumeLevel.mobility ? [{
            title: "Mobilité",
            load: "recup",
            intro: "Récupération active : hanches, chevilles, haut du dos.",
            rows: [
              { name: "Mobilité", dose: "30 min", intensity: "Amplitude confortable", rest: "—", track: { key: "hybrid-mobility", label: "Mobilité · 30 min + gainage", kind: "check", target: {} } },
              { name: "Gainage", dose: "3 séries", intensity: "30 à 45 s", rest: "45 s" },
            ],
          }] : []),
        ];
      }
      let days = [monday, tuesday, wednesday, thursday, friday, saturday];
      if (onePerDay) {
        // Une séance par jour : course, moteur, force (jambes et chaîne
        // postérieure en alternance), footing, tours hybrides, sortie longue.
        const strength = weekIndex % 2 ? wednesday.at(-1) : monday.at(-1);
        days = [[monday[0]], [tuesday.at(-1)], [strength], [thursday[0]], [friday.at(-1)], [saturday[0]]];
      }
      const kept = types.map((type) => days[type]);
      return { kind, days: kept, types, km: kept.flat().reduce((sum, session) => sum + (session.km ?? 0), 0) };

      function longMinutes() {
        // Calcul 2 : la sortie longue ne gagne jamais plus de 10 % d'une semaine
        // de charge à la suivante.
        const longLimit = Array(loadIndex).fill(0).reduce((minutes) => Math.floor(minutes * 1.1), volumeLevel.long[0]);
        const longest = modern ? Math.min(range(...volumeLevel.long), longLimit) : range(...volumeLevel.long);
        return Math.max(1, Math.round(longest * (kind === "deload" || pretaper ? 0.6 : kind === "simulation" ? 0.7 : eased ? Coach.LIGHT_VOLUME : 1)));
      }
    }

    // ----- En-tête -----
    const startPaces = pacesFor(0);
    // Nombre de séances annoncé : celui du rang de la semaine en cours, lu sur
    // une semaine complète (première semaine de charge à ce rang).
    // Jours complétés en cours de plan : la première semaine complétée en entier.
    const sameRank = (template, index) => weekKind(template) === "build" && rankFor(index) === rankFor(schedule.current);
    const filledWeek = templates.findIndex((template, index) => sameRank(template, index) && datesFor(index).every(isFull));
    const rankWeek = filledWeek >= 0 ? filledWeek : Math.max(0, templates.findIndex(sameRank));
    const heading = document.createElement("div");
    heading.className = "sbd-result-heading";
    const headingTitle = textElement(
      "h3",
      "",
      `Objectif HYROX ${clock(goal.hyroxTime)} et ${info.name} en ${clock(goal.runTime)} · course le ${Goals.formatDate(goal.date)} · ${schedule.weeks} semaines`,
    );
    // Reçoit le focus après un choix « trop dur » (l'encadré disparaît).
    headingTitle.tabIndex = -1;
    heading.append(
      headingTitle,
      textElement(
        "p",
        "",
        `${weekSessions(rankWeek).days.flat().length} séances par semaine, ${["", "", "", "trois", "quatre", "cinq", "six"][dayCount]} jours sur sept${easy ? ", rythme « En douceur » : volume réduit, pas de VMA, charges plafonnées à 70 % et temps atteignables d'après l'analyse" : rankFor(rankWeek) ? `, dosées ${choice.rhythm === "equilibre" && rankFor(rankWeek) !== "bronze" ? "un cran sous" : "pour"} ton rang ${window.luxaFitPerformance.getRankName(rankFor(rankWeek))} (le plus bas de tes rangs Course et HYROX)` : ""}.${onePerDay ? "" : " Les jours à deux séances : course le matin, salle le soir."} VDOT ${known.estimated ? "estimé" : "actuel"} ${decimal(vdotNow)}, VDOT de l'objectif ${decimal(vdotGoal)} : montée régulière de ton niveau actuel jusqu'à ${targetPlan.adapted ? `la projection de l'analyse (programme adapté à partir de la semaine ${targetPlan.adapted.fromWeek + 1}), atteinte` : "tes temps visés, atteints"} à la dernière semaine de charge. Allures de départ : VMA ${pace(startPaces.interval)}, seuil ${pace(startPaces.threshold)}, allure HYROX ${pace(startPaces.hyrox)}, ${easyLabel(startPaces)}.`,
      ),
    );
    const notes = [
      gaps.fromSplits
        ? `Lacunes tirées de tes splits : ${gaps.keys.map((key) => STATIONS[key].name).join(" et ")}.`
        : "Aucun split de station saisi : le travail ciblé porte sur les wall balls et le sled push.",
      `Poids de course ${settings.division === "pro" ? "Pro" : "Open"} ${settings.gender === "women" ? "Femme" : "Homme"} : traîneau poussé ${weights.sledPush}, tiré ${weights.sledPull}, farmers ${weights.farmersCarry}, sac ${weights.sandbagLunges}, wall ball ${weights.wallBalls} (vérifie le règlement de ton épreuve).`,
    ];
    const swapped = Object.entries(swaps).filter(([, item]) => item);
    if (swapped.length) notes.push(`Force adaptée à ton profil : ${swapped.map(([key, item]) => `${LIFT_LABELS[key]} → ${item.name} (${item.reason})`).join(" ; ")}.`);
    if (calm) notes.push("Problème cardiaque ou tension dans ton profil : ni VMA ni seuil, toute la course en aisance respiratoire et des stations moins rapides. Demande l'avis de ton médecin avant de commencer et avant la course.");
    if (athlete.conservative) notes.push("Ton profil demande de la prudence : charges plafonnées à 70 % du 1RM, traîneaux au poids de course.");
    heading.append(textElement("p", "hyrox-race-insight", notes.join(" ")));
    const adaptNotes = [];
    const speedPercent = Math.round((speed.factor - 1) * 100);
    if (speed.samples && speedPercent) adaptNotes.push(`allures ${speedPercent > 0 ? "+" : "−"}${Math.abs(speedPercent)} %`);
    Object.entries(liftAdjust).forEach(([key, adjustment]) => {
      const percent = Math.round((adjustment.factor - 1) * 100);
      if (adjustment.samples && percent) adaptNotes.push(`${LIFT_LABELS[key].toLowerCase()} ${percent > 0 ? "+" : "−"}${Math.abs(percent)} %`);
    });
    const circuitCap = mixFrom ? Log.roundsCap("hybrid", "hybrid-circuit") : null;
    if (circuitCap !== null) adaptNotes.push(`tours sous fatigue plafonnés à ${circuitCap + 1}`);
    if (roundsCap !== null) adaptNotes.push(`tours hybrides plafonnés à ${roundsCap + 1}`);
    const harder = !newContent(schedule.current) || easy || athlete.conservative ? [] : Stations.easyStations("hybrid");
    if (harder.length) adaptNotes.push(`stations trop faciles rendues plus exigeantes : ${harder.join(", ")}`);
    if (adaptNotes.length) {
      heading.append(textElement("p", "program-adapt-summary", `Adapté à tes dernières séances validées : ${adaptNotes.join(", ")}, à partir de la semaine ${schedule.current + 1}.`));
    }
    if (currentStruggle) results.append(struggleBox(currentStruggle, goal, info));
    if (targetPlan.adapted) {
      results.append(
        adaptedBanner({
          on: targetPlan.adapted.on,
          fromWeek: targetPlan.adapted.fromWeek,
          hyrox: targetPlan.adapted.finalHyrox,
          goalHyrox: goal.hyroxTime,
          run: Science.predict(targetPlan.adapted.finalVdot, info.meters),
          goalRun: goal.runTime,
          distance: info.name,
          total: struggle.total,
        }),
      );
    }
    const toMix = mixWeeks();
    const update = Stations.updateBox("hybrid", active, {
      mix: toMix.length ? { from: nextFullDay, when: "demain", circuit: toMix.some(hasCircuit) } : null,
      saturday: templates.some((_, index) => index >= schedule.current && weekSessions(index).days.flat().some((session) => session.title === "Mobilité")),
      wednesday: !active.config?.tendonsFrom && templates.some((_, index) => index >= schedule.current && canRecall(index)),
      fullDays: canFillDays() ? nextFullDay : null,
      onUpdate: (message) => setStatus(message, "success"),
    });
    if (update) results.append(update);
    const kmBox = WeeklyKm.goalBox("hybrid", active, { from: active?.config?.weeklyKm ?? Log.weeklyKm()?.km, onUpdate: (message) => setStatus(message, "success") });
    if (kmBox && !WeeklyKm.goalKm(active)) results.append(kmBox);
    const weekKms = kmPlan ? templates.map((_, index) => Math.round(weekSessions(index).km * 10) / 10) : null;
    if (kmPlan) heading.append(textElement("p", "hyrox-race-insight", kmPlan.summary(weekKms)));
    if (kmBox && WeeklyKm.goalKm(active)) heading.append(kmBox);
    if (currentWarning) results.append(ambitionBox(currentWarning.paragraphs));
    results.append(heading, renderAssessment(goal, assessment, schedule, { raceTarget, adapted: Boolean(targetPlan.adapted) || easy }));

    // ----- Semaines -----
    // « Jours 1, 3 et 5 durs ; jours 2, 4 et 6 faciles », selon les jours gardés.
    const dayLine = (types) => {
      const named = (wanted, word) => {
        const numbers = types.flatMap((type, index) => ((type % 2 === 0) === wanted ? [index + 1] : []));
        if (!numbers.length) return "";
        const many = numbers.length > 1;
        return `jour${many ? "s" : ""} ${many ? `${numbers.slice(0, -1).join(", ")} et ${numbers.at(-1)}` : numbers[0]} ${word}${many ? "s" : ""}`;
      };
      const line = [named(true, "dur"), named(false, "facile")].filter(Boolean).join(" ; ");
      return line[0].toUpperCase() + line.slice(1);
    };
    // Un footing dure au moins 20 min : la baisse réelle dépend du rang.
    const reduced = revised ? "Volume réduit de 40 % au plus (footings de 20 min au moins)" : "Volume réduit de 40 %";
    const PHASES = { deload: "Semaine allégée", simulation: "Simulation", pretaper: "Affûtage", taper: "Affûtage · course" };
    const weekGrid = document.createElement("div");
    weekGrid.className = "sbd-week-grid";
    const planned = [];
    // Séance de la course, pour le résultat final (js/program-result.js).
    let raceTest = null;
    templates.forEach((template, weekIndex) => {
      const week = weekSessions(weekIndex);
      const card = document.createElement("article");
      const light = week.kind === "deload" || week.kind === "pretaper" || week.kind === "taper";
      card.className = `sbd-week-card${light ? " is-deload" : ""}${weekIndex === schedule.current ? " is-current" : ""}`;
      card.append(
        textElement("p", "eyebrow", `Semaine ${weekIndex + 1}${weekIndex === schedule.current ? " · en cours" : ""}`),
        textElement("h4", "", PHASES[week.kind] || (weekIndex === 0 ? "Base" : "Développement")),
        textElement(
          "p",
          "sbd-week-meta",
          `${week.kind === "taper"
            ? `Volume réduit ${RECOVERY_ENGINES.includes(planEngine) ? "d'environ 40 %" : revised ? "de 60 % au plus" : modern ? "de 60 %" : "de moitié"}, rappels d'allure courts, puis la course.`
            : `${week.kind === "pretaper" ? `${reduced}, mêmes allures et mêmes charges : tu gardes la forme et tu perds la fatigue. ` : ""}${isLightWeek(weekIndex) ? "Semaine allégée à ta demande : environ 25 % de volume en moins, mêmes allures. " : ""}${week.kind === "deload" ? `${RECOVERY_ENGINES.includes(planEngine) ? "Volume réduit d'environ 40 %" : reduced}, charges allégées` : dayLine(week.types)}${dayCount === 6 ? ` · jour ${Log.dayNumber(weekIndex, 6)} repos complet` : ` · ${7 - dayCount} jours de repos`}.`}${kmPlan ? ` Environ ${Math.round(week.km)} km de course à pied${week.kind === "taper" ? ", sans compter la course HYROX" : ""}.` : ""}`,
        ),
      );
      const sessionGrid = document.createElement("div");
      sessionGrid.className = "custom-session-list";
      const dates = datesFor(weekIndex);
      week.days.forEach((sessions, dayIndex) => {
        const block = document.createElement("section");
        const type = week.types[dayIndex];
        const easyDay = type === 3 || type === 5;
        block.className = `custom-session hybrid-day${easyDay && week.kind !== "taper" ? " is-recovery" : ""}`;
        const raceDay = week.kind === "taper" && type === 5;
        // Activation avancée d'un jour ou plus si la veille est un jour de repos.
        if (week.kind === "taper" && type === 4 && dates[dayIndex + 1] !== Log.addDaysISO(dates[dayIndex], 1)) {
          sessions[0].intro = sessions[0].intro.replace("Veille de course", "Dernière séance avant la course");
        }
        const dayHead = document.createElement("div");
        dayHead.className = "hybrid-day-head";
        dayHead.append(
          textElement("h5", "", `Jour ${Log.dayNumber(weekIndex, dayIndex)}${raceDay ? " · Course" : ""}`),
          textElement("p", "hybrid-day-tag", dayTag(sessions, type, week.kind)),
        );
        block.append(dayHead);
        if (dates[dayIndex]) block.append(Tracker.dateLine(dates[dayIndex], block));
        sessions.forEach((session, part) => {
          // Une seule séance (affûtage : activation de la veille, jour de
          // course) : ni « Matin » ni « Soir ».
          const moment = sessions.length === 1 ? "" : part === 0 ? "matin" : "soir";
          const label = moment ? `${moment === "matin" ? "Matin" : "Soir"} · ${session.title}` : session.title;
          if (moment === "soir") block.append(textElement("p", "hybrid-gap", gapAdvice(sessions)));
          if (raceDay) {
            raceTest = { day: 2 * dayIndex + part, date: dates[dayIndex] ?? null, title: `HYROX · semaine ${weekIndex + 1} · jour ${Log.dayNumber(weekIndex, dayIndex)}`, items: session.rows.filter((row) => row.track).map((row) => row.track) };
          }
          planned.push({
            week: weekIndex,
            day: 2 * dayIndex + part,
            date: dates[dayIndex] ?? null,
            title: session.title,
            hard: session.load === "intense" || session.load === "course",
            // Moteur et lacunes fatiguent sans être « intenses » ; la sortie
            // longue, facile, charge quand même les jambes.
            ...(session.load === "modere" ? { load: "d" } : session.title === "Sortie longue" ? { load: "j" } : {}),
          });
          const rows = Stations.recorded({ program: "hybrid", plan: schedule.plan, week: weekIndex, day: 2 * dayIndex + part }, session.rows);
          const slot = document.createElement("div");
          slot.className = "hybrid-moment";
          if (moment) slot.dataset.moment = moment;
          const head = document.createElement("div");
          head.className = "hybrid-moment-head";
          head.append(textElement("h6", "", label));
          if (session.load) {
            const tag = textElement("span", "hybrid-load", LOAD_LABELS[session.load]);
            tag.dataset.load = session.load;
            head.append(tag);
          }
          slot.append(
            head,
            textElement("p", "custom-session-warmup", session.intro),
            sessionTable(`HYROX semaine ${weekIndex + 1}, jour ${Log.dayNumber(weekIndex, dayIndex)}${moment ? `, ${moment}` : ""}`, rows),
            Tracker.create({
              program: "hybrid",
              verdict: true,
              plan: schedule.plan,
              week: weekIndex,
              day: 2 * dayIndex + part,
              title: `HYROX · semaine ${weekIndex + 1} · jour ${Log.dayNumber(weekIndex, dayIndex)}${moment ? ` · ${moment}` : ""}`,
              items: session.rows.filter((row) => row.track).map((row) => row.track),
              steps: session.rows.map((row) => ({ name: row.name, dose: row.dose, detail: row.intensity, rest: row.rest, note: row.note, item: row.track })),
              intro: session.intro,
            }),
          );
          block.append(slot);
        });
        sessionGrid.append(block);
      });
      card.append(Tracker.carousel(sessionGrid));
      weekGrid.append(card);
    });
    results.append(weekGrid);
    heading.before(
      Coach.render({
        program: "hybrid",
        agenda: {
          plan: schedule.plan,
          start: schedule.start,
          end: goal.date,
          counts: templates.map((_, index) => planned.filter((session) => session.week === index).length),
          fixed: templates.flatMap((template, index) => (weekKind(template) === "build" ? [] : [index])),
          ...(weekKms ? { km: weekKms } : {}),
        },
        sessions: planned,
        rank: {
          member: !easy && window.luxaFitPerformance.getMemberRanks?.() ? memberRank() : null,
          from: Coach.nextWeekStart({ start: schedule.start, current: schedule.current, weeks: templates.length, end: goal.date }),
        },
      }),
    );
    window.LuxaProgramWeekPicker.enhance(weekGrid, {
      initial: viewedWeek ?? schedule.current,
      onChange: (weekIndex) => {
        viewedWeek = weekIndex;
      },
    });
    window.LuxaProgramFocus.arrange(results, weekGrid);
    // Dernière semaine : résultat de la course, puis bilan du programme.
    if (schedule.current === templates.length - 1 && raceTest) {
      const splits = splitsFor(templates.length - 1);
      window.LuxaProgramResult.render({
        container: results,
        program: "hybrid",
        plan: schedule.plan,
        week: templates.length - 1,
        date: goal.date,
        goal: raceTarget,
        splits: { run: splits.runs / 8, ...Object.fromEntries(STATION_KEYS.map((key) => [key, splits[key]])) },
        tests: [raceTest],
      });
    }
    results.append(window.LuxaHyroxStations.panel({ always: true }));
    results.hidden = false;
    return true;
  }

  // ---------- Questionnaire ----------
  // L'objectif du Dashboard et celui de la page sont le même : il préremplit
  // le questionnaire. Division et catégorie : réglages du programme validé,
  // sinon la catégorie choisie dans Mes données, sinon celle du profil.
  function fillForm() {
    dateInput.min = Goals.addDays(Goals.today(), 7);
    dateInput.max = Goals.addDays(Goals.today(), Goals.MAX_DAYS);
    const goal = Goals.load("hybrid");
    hyroxTimeInput.value = goal ? clock(goal.hyroxTime) : "";
    distanceInput.value = goal ? String(goal.distance) : "10";
    runTimeInput.value = goal ? clock(goal.runTime) : "";
    dateInput.value = goal ? goal.date : "";
    weeklyKmInput.value = String(Log.weeklyKm()?.km ?? "");
    kmGoalInput.value = "";
    const active = Log.activeProgram("hybrid");
    if (active) {
      const settings = normalizeSettings(active.settings);
      divisionInput.value = settings.division;
      genderInput.value = settings.gender;
    } else {
      const { sex } = readProfile();
      if (sex) genderInput.value = sex === "femme" ? "women" : "men";
      // Doubles mixte : poids Homme. Une catégorie contraire au sexe du profil
      // est celle par défaut d'une ancienne saisie, pas un choix.
      const race = raceData.isSaved() ? raceData.getSnapshot().profile : null;
      if (race && !(race.gender === "men" && sex === "femme") && !(race.gender === "women" && sex === "homme")) {
        divisionInput.value = race.division;
        genderInput.value = race.gender === "women" ? "women" : "men";
      }
    }
  }

  // L'Hybride remplace Course et HYROX : jamais deux à la fois. Renvoie le
  // programme en cours (Course d'abord s'ils le sont tous les deux).
  const conflictingProgram = () => {
    if (Log.activeProgram("running")) return { name: "Course", href: "course.html#programme" };
    if (Log.activeProgram("hyrox")) return { name: "HYROX", href: "hyrox.html#programme" };
    return null;
  };

  // Étapes « avant de créer ton programme » (js/program-lock.js).
  const lock = window.LuxaProgramLock.bind({
    program: "hybrid",
    checklist: [
      {
        label: "Aucun programme Course ou HYROX en cours",
        programs: ["running", "hyrox"],
        done: () => !conflictingProgram(),
        get href() {
          return conflictingProgram()?.href;
        },
        action: "Abandonner ce programme",
      },
      { label: "Tes chronos 5 km et 10 km", done: () => hasRunTimes(savedRecords()), href: "dashboard.html#saisie", action: "Enregistrer mes chronos" },
      { label: "Tes 1RM squat, développé couché et soulevé de terre", done: () => hasLifts(savedRecords()), href: "dashboard.html#sbd", action: "Enregistrer mes 1RM" },
      { label: "Ton chrono HYROX", done: () => hasHyrox(savedRecords()), href: "dashboard.html#saisie", action: "Enregistrer mon chrono HYROX" },
      { label: "Ton profil (date de naissance, poids, douleurs)", done: () => readProfile().saved, href: "dashboard.html#profil", action: "Compléter mon profil", optional: true },
      WeeklyKm.step,
    ],
    lastStep: "Choisis une ou deux séances par jour, ton rythme, tes jours d'entraînement et de repos, ta division et ta catégorie, la date de ta course, ton temps HYROX et ton chrono de course visés, puis valide ton programme.",
    bar: document.querySelector("[data-program-lock]"),
    questionnaire: [document.querySelector("[data-program-questionnaire]")],
    plan: () => currentPlan,
    onAbandon: (reason) => {
      // L'objectif faisait partie du programme abandonné.
      if (Goals.load("hybrid")) Goals.clear("hybrid");
      hidePlan();
      questions.reset();
      fillForm();
      setStatus(`${reason === "completed" ? "Programme terminé" : "Programme abandonné"}.${WeeklyKm.keptText("hybrid")} Remplis le questionnaire pour créer un nouveau programme.`, "info");
    },
  });

  // Proposition selon le rythme ; « Une seule » séance par jour en douceur.
  let lastRhythm = null;
  const questions = Rhythm.form({
    counts: [3, 4, 5, 6],
    suggest: (rhythm) => ({ douceur: 4, equilibre: 5, performance: 6 })[rhythm],
    countLabel: "Jours d'entraînement par semaine",
    countWord: "jour",
    onChange: (rhythm) => {
      if (rhythm === lastRhythm) return;
      lastRhythm = rhythm;
      perDayInput.value = rhythm === "douceur" ? "1" : "2";
    },
  });

  validateButton.addEventListener("click", () => {
    const conflict = conflictingProgram();
    if (conflict) {
      setStatus(`La formule à 2 séances par jour contient déjà la course et le HYROX : abandonne d'abord ${conflict.name}.`, "error");
      return;
    }
    const refused = lock.refusal();
    if (refused) {
      setStatus(refused, "error");
      return;
    }
    const missing = missingPrerequisites(savedRecords());
    if (missing.length) {
      setStatus(missingMessage(missing), "error");
      return;
    }
    const hyroxTime = Goals.parseClock(hyroxTimeInput.value);
    const runTime = Goals.parseClock(runTimeInput.value);
    if (!hyroxTime) {
      setStatus("Indique ton temps HYROX visé.", "error");
      hyroxTimeInput.focus();
      return;
    }
    if (!runTime) {
      setStatus("Indique ton chrono de course visé.", "error");
      runTimeInput.focus();
      return;
    }
    if (!dateInput.value) {
      setStatus("Indique la date de ta course.", "error");
      dateInput.focus();
      return;
    }
    // Kilomètres : facultatifs, mais un départ demande un objectif, et inversement.
    const { min, max } = Log.WEEKLY_KM;
    const weeklyKm = Math.round(weeklyKmInput.valueAsNumber * 10) / 10;
    const wantsKm = [weeklyKmInput, kmGoalInput].some((input) => input.value || input.validity.badInput);
    if (wantsKm && !(weeklyKm >= min && weeklyKm <= max)) {
      setStatus(`Indique tes kilomètres actuels, entre ${min} et ${max} km par semaine, ou laisse les deux cases vides.`, "error");
      weeklyKmInput.focus();
      return;
    }
    const kmGoal = wantsKm ? WeeklyKm.readGoal(kmGoalInput, weeklyKm) : {};
    if (kmGoal.error) {
      setStatus(kmGoal.error, "error");
      kmGoalInput.focus();
      return;
    }
    // Réglages lus avant d'enregistrer : Goals.save et Log.activate émettent
    // luxafit:goalchange et luxafit:trainingchange, ignorés pendant la
    // validation (le questionnaire n'est pas rempli à nouveau depuis le profil
    // et le plan n'est calculé qu'une fois, ci-dessous).
    const answers = questions.values();
    if (!answers) return;
    const settings = { division: divisionInput.value, gender: genderInput.value, rank: memberRank(), perDay: Number(perDayInput.value), ...answers };
    window.LuxaProgramLoad.check({ program: "hybrid", settings, trigger: validateButton }, (chosen) => {
      let goal;
      validating = true;
      try {
        try {
          goal = Goals.save("hybrid", { date: dateInput.value, hyroxTime, distance: Number(distanceInput.value), runTime });
        } catch (error) {
          setStatus(error.message, "error");
          dateInput.focus();
          return;
        }
        if (wantsKm && weeklyKm !== Log.weeklyKm()?.km) Log.addWeeklyKm(weeklyKm);
        Log.activate("hybrid", { ...settings, ...chosen }, { engine: ENGINE, contentFrom: Goals.today(), tendonsFrom: Goals.today(), mixFrom: Goals.today(), ...(wantsKm ? { weeklyKm, kmGoals: [`${Goals.today()}:${kmGoal.km}`] } : {}) });
      } finally {
        validating = false;
      }
      lock.render();
      if (!renderProgram()) return;
      setStatus(
        `Programme HYROX validé et enregistré : ${scheduleFor(goal, Log.activeProgram("hybrid")).weeks} semaines jusqu'à ta course du ${Goals.formatDate(goal.date)}.${currentWarning ? ` ${AMBITION_STATUS}` : ""}`,
        "success",
      );
      lock.reveal();
      // Une nouvelle validation annonce toujours l'avertissement, même si la
      // pop-up a déjà été fermée pendant la session.
      if (currentWarning) syncAmbition(true);
    });
  });

  // Le questionnaire n'est rempli depuis l'objectif enregistré qu'au
  // chargement et quand l'objectif change : une saisie en cours n'est pas
  // effacée par une modification des performances ou du profil.
  window.addEventListener("luxafit:trainingchange", () => {
    if (!validating) renderProgram();
  });
  ["luxafit:performancechange", "luxafit:profilechange"].forEach((name) => window.addEventListener(name, () => renderProgram()));
  window.addEventListener("luxafit:goalchange", (event) => {
    if (event.detail?.kind !== "hybrid" || validating) return;
    fillForm();
    renderProgram();
  });
  window.addEventListener("storage", (event) => {
    // key null : données remplacées en bloc (connexion, déconnexion).
    if (event.key === null || event.key === Goals.STORAGE_KEY) {
      fillForm();
      renderProgram();
      if (event.key === null && !Log.activeProgram("hybrid")) setStatus("", "info");
      return;
    }
    const keys = [Log.STORAGE_KEY, PERFORMANCE_KEY, window.LuxaAthleteProfile?.STORAGE_KEY];
    if (keys.includes(event.key)) renderProgram();
  });

  fillForm();
  if (renderProgram()) {
    // L'encadré « trop dur » a déjà été annoncé par renderProgram, sauf si
    // la pop-up ouverte retarde son annonce.
    if (!currentStruggle || struggleAnnouncePending) {
      setStatus("Programme chargé depuis ton objectif : il s'ouvre sur ta semaine en cours.", "loaded");
    }
  } else if (!lock.isActive()) {
    const missing = missingPrerequisites(savedRecords());
    setStatus(
      missing.length ? missingMessage(missing) : "Remplis le questionnaire puis valide ton programme HYROX.",
      "info",
    );
  }
})();
