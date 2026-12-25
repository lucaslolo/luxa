// Programme HYROX personnalisé.
// 1. Point de départ : tes splits (course, 8 stations, roxzone) et ton chrono.
// 2. Rang visé : le rang suivant (ou celui que tu choisis) fixe un temps total.
// 3. Ce temps est réparti en temps cibles par segment ; les plus gros écarts
//    deviennent tes lacunes et reçoivent le travail ciblé.
// 4. Plus le rang visé est élevé, plus le volume et l'intensité montent.
// 5. Charges et dosages tiennent compte de ton squat, de ton développé couché
//    et de tes chronos 5 km / 10 km.
(() => {
  const STORAGE_KEY = "luxa-fit-performance-v1";
  const TARGET_KEY = "luxa-fit-hyrox-target-v1";
  const squatMaxElement = document.querySelector("[data-hyrox-squat-max]");
  const fiveKmElement = document.querySelector("[data-hyrox-five-km]");
  const tenKmElement = document.querySelector("[data-hyrox-ten-km]");
  const benchElement = document.querySelector("[data-hyrox-bench]");
  const deadliftElement = document.querySelector("[data-hyrox-deadlift]");
  const sbdStatus = document.querySelector("[data-hyrox-sbd-status]");
  const results = document.getElementById("hyrox-program-results");
  // Autre formule affichée (js/hyrox-formula.js) : rien à faire.
  if (!results) return;
  const status = document.querySelector("[data-hyrox-status]");
  const profileStatus = document.querySelector("[data-hyrox-program-profile-status]");
  const targetSelect = document.querySelector("[data-hyrox-program-target]");
  const profileInputs = {
    format: document.querySelector("[data-hyrox-program-format]"),
    division: document.querySelector("[data-hyrox-program-division]"),
    gender: document.querySelector("[data-hyrox-program-gender]"),
  };
  const raceData = window.luxaHyroxRaceData;
  let currentPerformance;
  // Suivi intelligent et objectif chronométré (partagé avec le Dashboard).
  const Log = window.LuxaTrainingLog;
  const Tracker = window.LuxaSessionTracker;
  const Goals = window.LuxaGoals;
  const Rhythm = window.LuxaProgramRhythm;
  const Stations = window.LuxaHyroxStations;
  const WeeklyKm = window.LuxaWeeklyKm;
  const goalTimeInput = document.querySelector("[data-hyrox-goal-time]");
  const goalDateInput = document.querySelector("[data-hyrox-goal-date]");
  const goalStatus = document.querySelector("[data-hyrox-goal-status]");
  const validateButton = document.querySelector("[data-hyrox-validate]");
  let viewedWeek = null;
  // Plan affiché (identifiant des séances validées).
  let currentPlan = null;

  if (
    !(squatMaxElement instanceof HTMLElement) ||
    !(fiveKmElement instanceof HTMLElement) ||
    !(tenKmElement instanceof HTMLElement) ||
    !(benchElement instanceof HTMLElement) ||
    !(deadliftElement instanceof HTMLElement) ||
    !sbdStatus ||
    !status ||
    !profileStatus ||
    !(targetSelect instanceof HTMLSelectElement) ||
    !(validateButton instanceof HTMLButtonElement) ||
    !Log ||
    !Stations ||
    !WeeklyKm ||
    !Object.values(profileInputs).every((input) => input instanceof HTMLSelectElement)
  ) {
    throw new Error(
      "Le programme HYROX nécessite les repères de course et de force, son profil, son rang visé, son statut et sa zone de résultats.",
    );
  }
  if (!raceData || typeof raceData.analyze !== "function") {
    throw new Error("Les splits HYROX sont nécessaires pour adapter le programme.");
  }

  // ---------- Rangs (source unique : js/performance.js) ----------
  // Bronze = course terminée, Chad = top 1 %. Le programme vise un chrono :
  // à partir d'Argent (le premier rang défini par un temps).
  const RANK_KEYS = ["argent", "or", "elite", "champion", "chad"];
  let RANKS = [];
  let rankTables = null;
  function loadRanks(sex) {
    rankTables = window.luxaFitPerformance?.getRankTables?.(sex) ?? null;
    if (!rankTables) throw new Error("Les rangs de js/performance.js sont nécessaires au programme HYROX.");
    RANKS = rankTables.hyrox.filter((rank) => RANK_KEYS.includes(rank.key));
  }
  const rankTimeLabel = (seconds) => {
    const h = Math.floor(seconds / 3600);
    const m = Math.round((seconds % 3600) / 60);
    return h ? `${h}h${String(m).padStart(2, "0")}` : `${m} min`;
  };

  // ---------- Volume selon le rang du membre ----------
  // Le rang HYROX actuel, figé à la validation, dose le volume ; le rang visé
  // ne fixe que les temps cibles. Un programme validé sans rang (avant cette
  // règle) garde le volume du rang visé.
  // Une valeur par semaine (S1 à S8). S4 et S8 sont allégées. `circuit` : tours
  // sous fatigue, du début à la fin du plan (`config.mixFrom`).
  const LEVELS = {
    bronze: {
      sessions: 4,
      intervalReps: [3, 4, 4, 3, 4, 5, 3, 2],
      hybridRounds: [1, 2, 2, 1, 2, 3, 0, 1],
      longRun: [25, 30, 35, 25, 35, 40, 30, 25],
      gapSets: [1, 2, 2, 1, 2, 2, 2, 1],
      overload: 0,
      simulation: { runs: 3, label: "simulation courte, sans chercher le chrono" },
      rpe: "5–6",
    },
    argent: {
      sessions: 4,
      intervalReps: [4, 5, 5, 3, 5, 6, 4, 3],
      hybridRounds: [2, 3, 3, 2, 3, 4, 0, 2],
      longRun: [35, 40, 45, 30, 45, 50, 40, 30],
      gapSets: [2, 2, 3, 1, 3, 3, 2, 1],
      overload: 0,
      simulation: { runs: 4, label: "demi-simulation à allure contrôlée" },
      rpe: "6–7",
    },
    or: {
      circuit: [2, 3],
      sessions: 4,
      intervalReps: [5, 6, 6, 4, 6, 7, 5, 4],
      hybridRounds: [3, 3, 4, 2, 4, 4, 0, 2],
      longRun: [40, 45, 50, 35, 50, 55, 45, 35],
      gapSets: [2, 3, 3, 1, 3, 4, 2, 1],
      overload: 0,
      simulation: { runs: 4, label: "demi-simulation" },
      rpe: "7",
    },
    elite: {
      circuit: [2, 3],
      sessions: 5,
      intervalReps: [6, 7, 8, 4, 8, 8, 6, 4],
      hybridRounds: [4, 4, 5, 2, 5, 5, 0, 3],
      longRun: [45, 50, 60, 35, 60, 65, 55, 40],
      gapSets: [3, 4, 4, 2, 4, 5, 3, 2],
      overload: 5,
      simulation: { runs: 6, label: "simulation aux trois quarts" },
      rpe: "7–8",
    },
    champion: {
      circuit: [4, 5],
      sessions: 5,
      intervalReps: [7, 8, 9, 5, 9, 10, 7, 5],
      hybridRounds: [4, 5, 6, 3, 6, 6, 0, 3],
      longRun: [50, 60, 70, 40, 70, 75, 60, 40],
      gapSets: [4, 5, 5, 2, 5, 6, 3, 2],
      overload: 10,
      simulation: { runs: 8, label: "simulation complète à 95 %" },
      rpe: "8",
    },
    chad: {
      circuit: [4, 5],
      sessions: 6,
      intervalReps: [8, 9, 10, 5, 10, 11, 8, 5],
      hybridRounds: [5, 6, 7, 3, 7, 8, 0, 3],
      longRun: [60, 70, 80, 45, 80, 85, 70, 45],
      gapSets: [5, 6, 6, 3, 6, 7, 4, 2],
      overload: 15,
      simulation: { runs: 8, label: "simulation complète au rythme de course" },
      rpe: "8–9",
    },
  };

  const WEEKS = [
    { phase: "Base", deload: false, interval: 800, pace: "tenKm", squat: [4, 5, 70], bench: 65 },
    { phase: "Construire le volume", deload: false, interval: 800, pace: "tenKm", squat: [4, 5, 72.5], bench: 67.5 },
    { phase: "Développement", deload: false, interval: 1000, pace: "tenKm", squat: [5, 4, 77.5], bench: 70 },
    { phase: "Semaine allégée", deload: true, interval: 400, pace: "easy", squat: [3, 4, 60], bench: 60 },
    { phase: "Intensification", deload: false, interval: 1000, pace: "fiveKm", squat: [5, 3, 82.5], bench: 72.5 },
    { phase: "Force et endurance", deload: false, interval: 1000, pace: "fiveKm", squat: [5, 3, 85], bench: 75 },
    { phase: "Simulation", deload: false, interval: 1000, pace: "target", squat: [3, 3, 80], bench: 70 },
    { phase: "Affûtage", deload: true, interval: 400, pace: "target", squat: [3, 3, 65], bench: 60 },
  ];

  // Calcul 2 (programmes validés depuis la révision fondée sur les études,
  // README « Sources ») : l'affûtage baisse le volume, pas l'intensité.
  // Calcul 3 (README « Version 3 des plans ») : les huit stations tournent, plus
  // de stations les deux derniers jours, profils prudents mieux protégés.
  // Calcul 4 (README « Semaine de récupération ») : la semaine allégée et la
  // dernière semaine avant la course font 40 % de volume en moins que la dernière
  // semaine de charge.
  const ENGINE = "hyrox-4";
  const REVISED_ENGINES = ["hyrox-3", ENGINE];
  const DATED_ENGINES = ["hyrox-2", ...REVISED_ENGINES];
  const WEEKS_2 = [
    ...WEEKS.slice(0, 7),
    { ...WEEKS[7], race: true, squat: [2, 3, 80], bench: 70 },
    { phase: "Affûtage", deload: false, taper: true, interval: 1000, pace: "target", squat: [2, 3, 82.5], bench: 72.5 },
  ];
  // Premier palier d'affûtage : 60 % des plus grosses semaines du rang.
  const taperValue = (values) => Math.max(1, Math.round(Math.max(...values) * 0.6));

  // Modèle de semaine (index dans WEEKS) pour un plan de N semaines : les
  // deux dernières sont la simulation et l'affûtage ; avant, des vagues de
  // 4 semaines (3 de charge + 1 allégée). Pour 8 semaines : 0 à 7 dans l'ordre.
  // Calcul 2, course datée à partir de 8 semaines : la simulation recule d'une
  // semaine et l'affûtage dure deux semaines (8 puis 7).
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

  // ---------- Stations ----------
  // Répartition indicative du temps de station : profil « moyen » (moyenne
  // Solo Homme Open 16–24) et profil « rapide » (estimation pour ~1 h).
  // Le mélange des deux dépend du chrono visé.
  const STATIONS = {
    skiErg: { name: "SkiErg", average: 275, fast: 220, type: "engine", quarter: "250 m", half: "500 m" },
    sledPush: { name: "Sled Push", average: 187, fast: 150, type: "strength", quarter: "12,5 m", half: "25 m" },
    sledPull: { name: "Sled Pull", average: 299, fast: 200, type: "strength", quarter: "12,5 m", half: "25 m" },
    burpees: { name: "Burpee Broad Jump", average: 336, fast: 170, type: "engine", quarter: "20 m", half: "40 m" },
    row: { name: "Rameur", average: 293, fast: 230, type: "engine", quarter: "250 m", half: "500 m" },
    farmersCarry: { name: "Farmers Carry", average: 131, fast: 80, type: "strength", quarter: "50 m", half: "100 m" },
    sandbagLunges: { name: "Sandbag Lunges", average: 320, fast: 220, type: "strength", quarter: "25 m", half: "50 m" },
    wallBalls: { name: "Wall Balls", average: 431, fast: 210, type: "engine", quarter: "25 répétitions", half: "50 répétitions" },
  };
  const STATION_KEYS = Object.keys(STATIONS);

  // Poids de course HYROX par division et catégorie (à vérifier dans le
  // règlement de ton épreuve : ils peuvent évoluer selon la saison).
  const RACE_WEIGHTS = {
    "open-men": { sledPush: "152 kg", sledPull: "103 kg", farmersCarry: "2 × 24 kg", sandbagLunges: "20 kg", wallBalls: "6 kg" },
    "pro-men": { sledPush: "202 kg", sledPull: "153 kg", farmersCarry: "2 × 32 kg", sandbagLunges: "30 kg", wallBalls: "9 kg" },
    "open-women": { sledPush: "102 kg", sledPull: "78 kg", farmersCarry: "2 × 16 kg", sandbagLunges: "10 kg", wallBalls: "4 kg" },
    "pro-women": { sledPush: "152 kg", sledPull: "103 kg", farmersCarry: "2 × 24 kg", sandbagLunges: "20 kg", wallBalls: "6 kg" },
  };

  // ---------- Outils ----------
  function setStatus(message, state) {
    status.textContent = message;
    status.dataset.state = state;
  }
  const formatWeight = (weight) => new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 1 }).format(weight);
  function clock(totalSeconds) {
    const s = Math.max(0, Math.round(totalSeconds));
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const sec = String(s % 60).padStart(2, "0");
    return h ? `${h}:${String(m).padStart(2, "0")}:${sec}` : `${m}:${sec}`;
  }
  const pace = (secondsPerKm) => `${clock(secondsPerKm)}/km`;
  function parseClock(value) {
    if (typeof value !== "string") return null;
    const parts = value.trim().split(":");
    if (parts.length < 2 || parts.length > 3 || parts.some((p) => !/^\d+$/.test(p))) return null;
    const numbers = parts.map(Number);
    if (numbers.slice(1).some((n) => n > 59)) return null;
    const total = numbers.reduce((sum, n) => sum * 60 + n, 0);
    return total > 0 ? total : null;
  }
  function textElement(tagName, className, text) {
    const element = document.createElement(tagName);
    if (className) element.className = className;
    element.textContent = text;
    return element;
  }
  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

  // ---------- Profil de course ----------
  // Le duo mixte n'existe pas en Solo : la catégorie du profil prend sa place.
  const soloCategory = () => window.LuxaAthleteProfile.limitCategories(profileInputs.gender) ?? "men";

  function syncProfileControls() {
    const profile = raceData.getSnapshot().profile;
    for (const [key, input] of Object.entries(profileInputs)) input.value = profile[key];
    const mixedOption = profileInputs.gender.querySelector('option[value="mixed"]');
    if (!mixedOption) throw new Error("L’option Doubles Mixte est manquante.");
    window.LuxaAthleteProfile.limitCategories(profileInputs.gender);
    mixedOption.disabled = profile.format !== "doubles";
    profileInputs.gender.options[0].textContent = profile.format === "doubles" ? "Homme-Homme" : "Homme";
    profileInputs.gender.options[1].textContent = profile.format === "doubles" ? "Femme-Femme" : "Femme";
    mixedOption.textContent = "Mixte · Homme-Femme";
  }

  function handleProfileChange() {
    const currentProfile = raceData.getSnapshot().profile;
    const nextProfile = {
      ...currentProfile,
      format: profileInputs.format.value,
      division: profileInputs.division.value,
      gender: profileInputs.gender.value,
    };
    const resetMixedCategory = nextProfile.format === "solo" && nextProfile.gender === "mixed";
    if (resetMixedCategory) nextProfile.gender = soloCategory();
    try {
      raceData.updateProfile(nextProfile);
      syncProfileControls();
      profileStatus.textContent = resetMixedCategory
        ? `La catégorie Mixte est réservée aux Doubles; ${nextProfile.gender === "women" ? "Femme" : "Homme"} a été sélectionné pour le format Solo.`
        : "Profil enregistré et synchronisé avec tes splits HYROX.";
      renderProgram(currentPerformance);
    } catch (error) {
      console.error("Impossible de modifier le profil HYROX.", error);
      syncProfileControls();
      profileStatus.textContent = error.message;
    }
  }

  // ---------- Profil de force (substitutions selon le Dashboard) ----------
  const LIFTS = {
    squat: { label: "Squat", id: "back-squat", pattern: "squat" },
    bench: { label: "Développé couché", id: "bench", pattern: "hpush" },
    deadlift: { label: "Soulevé de terre", id: "deadlift", pattern: "hinge" },
  };
  function getAthlete() {
    const Profile = window.LuxaAthleteProfile;
    const Exercises = window.LuxaExercises;
    const lifts = {};
    if (!Profile || !Exercises) {
      Object.keys(LIFTS).forEach((key) => { lifts[key] = { substitute: false }; });
      return { lifts, conservative: false, cardio: false, swaps: [], weight: null, sex: null };
    }
    const { profile, saved } = Profile.load();
    const flags = saved ? Profile.flags(profile) : {};
    const swaps = [];
    Object.entries(LIFTS).forEach(([key, lift]) => {
      const exercise = Exercises.find(lift.id);
      const blocked = saved ? Exercises.blockedBy(exercise, flags) : [];
      const noEquipment = saved && !exercise.equip.includes(profile.equipment);
      if (!blocked.length && !noEquipment) {
        lifts[key] = { substitute: false };
        return;
      }
      const replacement = Exercises.pick(lift.pattern, profile, flags).exercise;
      lifts[key] = { substitute: true, name: replacement ? replacement.name : lift.label };
      swaps.push(`${lift.label} → ${lifts[key].name} (${noEquipment ? "matériel" : blocked.map((flag) => Exercises.REASONS[flag]).join(", ")})`);
    });
    return {
      lifts,
      conservative: Boolean(flags.conservative),
      lowImpact: Boolean(flags.lowImpact),
      cardio: Boolean(flags.cardio),
      swaps,
      weight: saved ? profile.weight : null,
      sex: saved ? profile.sex : null,
    };
  }

  // ---------- Rang visé ----------
  function readTargetChoice() {
    // Programme validé : le rang visé est celui du questionnaire validé.
    const active = Log.activeProgram("hyrox");
    if (active) return ["auto", ...RANK_KEYS].includes(active.settings.target) ? active.settings.target : "auto";
    try {
      const value = window.localStorage.getItem(TARGET_KEY);
      return ["auto", ...RANK_KEYS].includes(value) ? value : "auto";
    } catch {
      return "auto";
    }
  }

  function currentRank(totalSeconds) {
    let rank = null;
    RANKS.forEach((r) => { if (totalSeconds <= r.seconds) rank = r; });
    return rank;
  }

  function resolveTarget(totalSeconds, records) {
    const reached = currentRank(totalSeconds);
    const goal = Goals ? Goals.load("hyrox") : null;
    const choice = readTargetChoice();
    [...targetSelect.options].forEach((option) => {
      const rank = RANKS.find((r) => r.key === option.value);
      option.disabled = Boolean(rank && totalSeconds <= rank.seconds);
      if (rank) option.textContent = `${rank.name} · ${rankTimeLabel(rank.seconds)}${option.disabled ? " (atteint)" : ""}`;
    });
    let rank = RANKS.find((r) => r.key === choice && totalSeconds > r.seconds);
    if (!rank) rank = RANKS.find((r) => totalSeconds > r.seconds);
    targetSelect.value = rank && choice !== "auto" && rank.key === choice ? choice : "auto";
    // Un objectif chronométré prime sur le rang visé : son niveau d'exigence
    // est celui du rang le plus exigeant qu'il atteint.
    targetSelect.disabled = Boolean(goal);
    if (goal) {
      let goalRank = RANKS[0];
      RANKS.forEach((r) => { if (goal.time <= r.seconds) goalRank = r; });
      const assessment = Goals.assess("hyrox", goal, records);
      return { reached, rank: goalRank, seconds: goal.time, beyond: false, goal, assessment, planTarget: assessment ? assessment.planTarget : goal.time };
    }
    if (!rank) {
      // Déjà Chad : on vise 3 % plus rapide, au même niveau d'exigence.
      return { reached, rank: RANKS[RANKS.length - 1], seconds: Math.round(totalSeconds * 0.97), beyond: true };
    }
    return { reached, rank, seconds: rank.seconds, beyond: false };
  }

  // ---------- Temps actuels par segment ----------
  function stationShare(totalSeconds) {
    // 0 = profil rapide (1 h), 1 = profil moyen (1 h 45 et plus).
    const mix = clamp((totalSeconds - 3600) / (6300 - 3600), 0, 1);
    const shape = {};
    STATION_KEYS.forEach((key) => {
      shape[key] = STATIONS[key].fast + (STATIONS[key].average - STATIONS[key].fast) * mix;
    });
    const sum = Object.values(shape).reduce((a, b) => a + b, 0);
    STATION_KEYS.forEach((key) => { shape[key] /= sum; });
    return {
      stations: shape,
      runShare: 0.5 - 0.03 * mix,
      roxShare: 0.055 + 0.03 * mix,
    };
  }

  function currentSplits(analysis, performance) {
    const penalty = analysis.penaltySeconds;
    const entered = Object.fromEntries(analysis.stations.map((s) => [s.key, s.seconds]));
    const enteredSum = Object.values(entered).reduce((a, b) => a + b, 0);
    const enteredRuns = analysis.runTimesComplete ? analysis.runSplitTotal : analysis.runTotalSeconds;
    const enteredRox = analysis.roxzoneSeconds;
    const complete = analysis.stationTimesComplete && enteredRuns !== null && enteredRox !== null;
    const total = complete ? enteredRuns + enteredRox + penalty + enteredSum : performance.hyroxSeconds;
    // Course ou roxzone non saisies : part habituelle de ton chrono total.
    const typical = stationShare(total);
    const runs = enteredRuns ?? Math.round(total * typical.runShare);
    const rox = enteredRox ?? Math.round(total * typical.roxShare);
    const stations = {};
    const estimated = [];
    const missing = STATION_KEYS.filter((key) => !Number.isInteger(entered[key]));
    const share = typical.stations;
    let missingTotal = total - runs - rox - penalty - enteredSum;
    const missingShare = missing.reduce((sum, key) => sum + share[key], 0);
    if (missing.length && missingTotal < missing.length * 45) missingTotal = total * 0.42 * missingShare;
    STATION_KEYS.forEach((key) => {
      if (Number.isInteger(entered[key])) stations[key] = entered[key];
      else {
        stations[key] = Math.round((missingTotal * share[key]) / missingShare);
        estimated.push(key);
      }
    });
    return { runs, rox, penalty, stations, estimated, runsEstimated: enteredRuns === null, roxEstimated: enteredRox === null, total, fromSplits: complete };
  }

  // ---------- Répartition du temps cible ----------
  // Point de départ : la répartition typique pour ce chrono. Un segment déjà
  // plus rapide que la référence garde son temps (pas de régression), et le
  // temps libéré est redistribué : les gros écarts portent l'essentiel du gain.
  function targetSplits(current, targetSeconds) {
    const share = stationShare(targetSeconds);
    const budget = targetSeconds; // pénalités visées : 0
    const segments = [
      { key: "runs", current: current.runs, reference: budget * share.runShare },
      { key: "rox", current: current.rox, reference: budget * share.roxShare },
      ...STATION_KEYS.map((key) => ({
        key,
        current: current.stations[key],
        reference: budget * (1 - share.runShare - share.roxShare) * share.stations[key],
      })),
    ];
    segments.forEach((s) => { s.target = s.reference; });
    for (let i = 0; i < 20; i += 1) {
      const over = segments.filter((s) => !s.locked && s.target > s.current);
      if (!over.length) break;
      over.forEach((s) => { s.target = s.current; s.locked = true; });
      const free = budget - segments.reduce((sum, s) => sum + s.target, 0);
      const open = segments.filter((s) => !s.locked);
      const openSum = open.reduce((sum, s) => sum + s.target, 0);
      if (!open.length || openSum <= 0) break;
      open.forEach((s) => { s.target += (free * s.target) / openSum; });
    }
    const out = {};
    segments.forEach((s) => {
      out[s.key] = Math.round(s.target);
    });
    // L'arrondi à la seconde est reporté sur la course pour tomber juste.
    const rounded = Object.values(out).reduce((a, b) => a + b, 0);
    out.runs += Math.round(budget) - rounded;
    return out;
  }

  // ---------- Rendu ----------
  function targetTable(current, targets, block, analysis) {
    const showBlock = Boolean(block);
    const table = document.createElement("table");
    table.className = "hyrox-target-table";
    table.setAttribute("aria-label", "Temps actuels et temps cibles par segment");
    const head = document.createElement("thead");
    const headRow = document.createElement("tr");
    ["Segment", "Actuel", ...(showBlock ? ["Ce bloc"] : []), "Cible rang", "À gagner"].forEach((label) => {
      const th = textElement("th", "", label);
      th.scope = "col";
      headRow.append(th);
    });
    head.append(headRow);
    const body = document.createElement("tbody");
    const addRow = (key, label, now, note, estimated) => {
      const goal = key === "penalty" ? 0 : targets[key];
      const row = document.createElement("tr");
      if (current.gapKeys.includes(key) || key === "penalty") row.className = "is-gap";
      const name = textElement("th", "", label);
      name.scope = "row";
      if (note) name.append(textElement("small", "", note));
      const gain = now - goal;
      row.append(name, textElement("td", estimated ? "is-estimated" : "", `${clock(now)}${estimated ? " *" : ""}`));
      if (showBlock) row.append(textElement("td", "hyrox-block-value", clock(key === "penalty" ? 0 : block[key])));
      row.append(
        textElement("td", "hyrox-target-value", clock(goal)),
        textElement("td", "", gain > 0 ? `−${clock(gain)}` : "tenu"),
      );
      body.append(row);
    };
    const laps = analysis.runs.length;
    const runNote = `${pace(current.runs / laps)} → ${showBlock ? `${pace(block.runs / laps)} puis ` : ""}${pace(targets.runs / laps)}`;
    addRow("runs", "Course · 8 × 1 km", current.runs, runNote, current.runsEstimated);
    STATION_KEYS.forEach((key) => addRow(key, STATIONS[key].name, current.stations[key], "", current.estimated.includes(key)));
    addRow("rox", "Roxzone (transitions)", current.rox, "", current.roxEstimated);
    if (current.penalty > 0) addRow("penalty", "Pénalités", current.penalty, "");
    const sum = (o) => Object.values(o).reduce((x, y) => x + y, 0);
    const foot = document.createElement("tfoot");
    const totalRow = document.createElement("tr");
    const totalName = textElement("th", "", "Total");
    totalName.scope = "row";
    totalRow.append(totalName, textElement("td", "", clock(current.total)));
    if (showBlock) totalRow.append(textElement("td", "hyrox-block-value", clock(sum(block))));
    totalRow.append(
      textElement("td", "hyrox-target-value", clock(sum(targets))),
      textElement("td", "", `−${clock(Math.max(0, current.total - sum(targets)))}`),
    );
    foot.append(totalRow);
    table.append(head, body, foot);
    const wrap = document.createElement("div");
    wrap.className = "hyrox-target-wrap";
    wrap.append(table);
    return wrap;
  }

  function renderProgram(performance) {
    results.replaceChildren();
    currentPlan = null;
    // Seul un programme validé s'affiche.
    results.hidden = !lock.isActive();
    if (results.hidden) {
      // Questionnaire ouvert : le rang visé reste modifiable.
      targetSelect.disabled = false;
      return;
    }
    // Sans chronos enregistrés, aucune allure ni cible ne peut être calculée.
    if (!performance) {
      results.append(
        textElement(
          "p",
          "field-hint",
          "Enregistre un chrono de course dans Mes données : le programme HYROX calcule tes allures et tes cibles à partir de tes données, jamais à partir de valeurs par défaut.",
        ),
      );
      return;
    }
    const athlete = getAthlete();
    const analysis = raceData.analyze();
    const raceProfile = raceData.getSnapshot().profile;
    const sex = raceProfile.gender === "women" ? "femme" : raceProfile.gender === "men" ? "homme" : athlete.sex === "femme" ? "femme" : "homme";
    loadRanks(sex);
    const current = currentSplits(analysis, performance);
    // Sans chrono HYROX ni splits complets, l'analyse part des mêmes
    // estimations (LuxaGoals.currentHyroxTime).
    const guessed = performance.hyroxEstimated && !current.fromSplits;
    const target = resolveTarget(current.total, guessed ? performance.records : { hyrox: clock(current.total), tenKm: clock(performance.tenKmSeconds) });
    const strengthRank = rankTables.strength.find((rank) => rank.key === target.rank.key);
    const runningRank = rankTables.running.find((rank) => rank.key === target.rank.key);
    const active = Log.activeProgram("hyrox");
    const knownRank = (rank) => (Object.prototype.hasOwnProperty.call(LEVELS, rank) ? rank : null);
    const savedRank = knownRank(active?.settings.rank);
    const choice = Rhythm.read(active);
    const easy = choice.easy;
    const firstLevel = LEVELS[savedRank ?? target.rank.key];
    // Séances par semaine : 4, plus lacunes (niveau 5) et allure de course (6).
    const sessionCount = Math.min(6, Math.max(4, firstLevel.sessions));
    // Plan daté : la course a lieu le lendemain de la dernière séance d'affûtage.
    const schedule = target.goal ? Rhythm.schedule(target.goal, 3, 24, choice, Log.dayOffsets(sessionCount).at(-1) + 1) : null;
    // Version du calcul, enregistrée à la validation : un programme d'avant la
    // révision, ou sans date de course, garde son plan.
    const { engine: planEngine } = Log.configOf("hyrox", active);
    const modern = Boolean(schedule) && DATED_ENGINES.includes(planEngine);
    const revised = REVISED_ENGINES.includes(planEngine);
    const { recover } = window.LuxaProgramCoach;
    // Problème cardiaque (calcul 3) : tout se court en aisance respiratoire, et
    // les stations se font 25 % moins vite que le temps visé.
    const calm = revised && athlete.cardio;
    const calmFactor = calm ? 1.25 : 1;
    const cycle = schedule
      ? { plan: schedule.plan, current: schedule.current, start: schedule.start, final: schedule.final }
      : Log.cycle("hyrox", WEEKS.length);
    currentPlan = cycle.plan;
    // Rang d'une semaine : il peut changer en cours de plan, sauf sur la
    // dernière semaine d'un plan daté, calée sur la course.
    const rankFor = (weekIndex) =>
      schedule && weekIndex === schedule.weeks - 1 ? savedRank : knownRank(Log.rankAt(active, Log.addDaysISO(cycle.start, 7 * weekIndex)));
    // Le rythme choisi abaisse le niveau d'exigence ; le nombre de séances est
    // celui du questionnaire.
    const levelFor = (weekIndex) => {
      const rank = rankFor(weekIndex) ?? target.rank.key;
      const base = LEVELS[choice.chosen ? Rhythm.rankFor(choice, rank) : rank];
      const taper = Object.fromEntries(["intervalReps", "hybridRounds", "longRun", "gapSets"].map((key) => [key, [...base[key], taperValue(base[key])]]));
      return { ...base, ...taper, count: choice.sessions ?? base.sessions, ...(easy ? { rpe: "5–6" } : {}) };
    };
    const memberRank = rankFor(cycle.current);
    const level = levelFor(cycle.current);
    const demand = memberRank || easy ? Rhythm.volumeText(choice, memberRank, "HYROX") : `Niveau d'exigence ${target.rank.name}`;
    const targets = targetSplits(current, target.seconds);
    // Plus de 8 % à gagner : le bloc vise (−6 %) une étape intermédiaire réaliste,
    // les séances utilisent ces temps ; le tableau garde la cible du rang.
    // Avec un objectif chronométré peu réaliste, les séances visent le chrono
    // atteignable à la date de course (analyse de faisabilité).
    const farAway = target.goal ? target.planTarget > target.seconds : (current.total - target.seconds) / current.total > 0.08;
    const blockSeconds = target.goal ? target.planTarget : farAway ? Math.round(current.total * 0.94) : target.seconds;
    const block = farAway ? targetSplits(current, blockSeconds) : null;
    const plan = block || targets;

    // Lacunes : les segments où l'écart relatif à la cible est le plus grand.
    const gaps = ["runs", "rox", ...STATION_KEYS]
      .map((key) => {
        const now = key === "runs" ? current.runs : key === "rox" ? current.rox : current.stations[key];
        return { key, seconds: now - targets[key], percent: ((now - targets[key]) / targets[key]) * 100 };
      })
      .filter((gap) => gap.seconds > 5)
      .sort((a, b) => b.percent - a.percent);
    // Un temps estimé ne suffit pas à désigner une lacune.
    const stationGaps = gaps.filter((gap) => STATIONS[gap.key] && !current.estimated.includes(gap.key)).slice(0, 3);
    const runGap = gaps.find((gap) => gap.key === "runs" && !current.runsEstimated);
    const roxGap = gaps.find((gap) => gap.key === "rox" && !current.roxEstimated);
    current.gapKeys = [...stationGaps.map((g) => g.key), ...(runGap && runGap.percent >= 5 ? ["runs"] : []), ...(roxGap && roxGap.percent >= 10 ? ["rox"] : [])];

    // Course : allure HYROX visée et lien avec les chronos 5 km / 10 km.
    const targetRunPace = targets.runs / analysis.runs.length;
    const planRunPace = plan.runs / analysis.runs.length;
    const fiveKmPace = performance.fiveKmSeconds / 5;
    const tenKmPace = performance.tenKmSeconds / 10;
    const easyPace = [tenKmPace + 60, tenKmPace + 90];
    const rankTenKm = parseClock(runningRank.tenKm);
    const neededTenKm = Math.min((targetRunPace - 25) * 10, rankTenKm);
    const runningLimiter = tenKmPace > targetRunPace - 15 || performance.tenKmSeconds > rankTenKm;

    // Force : squat et développé couché rapportés au poids de corps.
    const needSquat = strengthRank.ratios.squat;
    const needBench = strengthRank.ratios.bench;
    const hasSbd = performance.hasSavedSbd;
    const bodyweight = athlete.weight;
    const squatRatio = hasSbd && bodyweight ? performance.squatMax / bodyweight : null;
    const benchRatio = hasSbd && bodyweight ? performance.benchMax / bodyweight : null;
    const squatLimiter = squatRatio !== null && squatRatio < needSquat;
    const benchLimiter = benchRatio !== null && benchRatio < needBench;

    const weightsKey = `${raceProfile.division}-${raceProfile.gender === "women" ? "women" : "men"}`;
    const raceWeights = RACE_WEIGHTS[weightsKey];

    // ----- En-tête : diagnostic -----
    const heading = document.createElement("div");
    heading.className = "sbd-result-heading";
    const reachedLabel = guessed ? "pas encore de rang" : target.reached ? `rang actuel ${target.reached.name}` : "rang actuel Bronze (finisher)";
    heading.append(
      textElement(
        "h3",
        "",
        target.goal
          ? `Objectif ${clock(target.seconds)} · course le ${Goals.formatDate(target.goal.date)} · ${schedule.weeks} semaines`
          : `Objectif ${target.rank.name}${target.beyond ? " +" : ""} · ${clock(target.seconds)} · 8 semaines`,
      ),
      textElement(
        "p",
        "",
        `Chrono de départ ${clock(current.total)} (${current.fromSplits ? "somme de tes splits" : guessed ? `estimé à partir de ton ${performance.hyroxFrom}, à confirmer en course` : "chrono de Mes données"}), ${reachedLabel}. Il faut gagner ${clock(Math.max(0, current.total - target.seconds))}. ${demand} : ${level.count} séances par semaine, ${revised ? "effort moyen" : "intensité"} RPE ${level.rpe}.`,
      ),
    );
    const diagnosis = [];
    diagnosis.push(
      current.estimated.length === STATION_KEYS.length
        ? "Aucun temps de station saisi : saisis-les dans « Analyse de mes temps » pour que le programme cible tes lacunes. En attendant, " + (revised ? "les stations tournent d'une semaine à l'autre." : "le travail de station est équilibré.")
        : stationGaps.length
        ? `Lacunes en station : ${stationGaps.map((g) => `${STATIONS[g.key].name} (+${Math.round(g.percent)} %)`).join(", ")}. Elles reçoivent le travail ciblé de la semaine.`
        : `Aucune station ne s'écarte nettement de sa cible : ${revised ? "les stations tournent d'une semaine à l'autre" : "le travail de station reste équilibré"}.`,
    );
    if (runGap && runGap.percent >= 5) diagnosis.push(`Course : ${pace(current.runs / analysis.runs.length)} en moyenne pour ${pace(targetRunPace)} visé, c'est un axe prioritaire.`);
    if (roxGap && roxGap.percent >= 10) diagnosis.push(`Roxzone : ${clock(current.rox)} pour ${clock(targets.rox)} visé ; travaille les transitions.`);
    if (current.penalty > 0) diagnosis.push(`Pénalités : ${current.penalty} s à faire disparaître (amplitude des burpees, wall balls validés).`);
    if (block && target.goal) {
      diagnosis.unshift(`Objectif jugé peu réaliste pour cette date : les séances visent ${clock(blockSeconds)} (colonne « Ce bloc »), le tableau garde ta cible.${memberRank ? "" : ` ${demand}.`}`);
    } else if (block) {
      diagnosis.unshift(`Écart de ${Math.round(((current.total - target.seconds) / current.total) * 100)} % : le rang ${target.rank.name} demande plusieurs blocs. Celui-ci vise ${clock(blockSeconds)} (−6 %) : les séances utilisent ces temps intermédiaires (colonne « Ce bloc »), refais le calcul après ta prochaine course.`);
    }
    heading.append(textElement("p", "hyrox-race-insight", diagnosis.join(" ")));

    const runRef = `Repère course ${target.rank.name} : 5 km ≤ ${runningRank.fiveKm}, 10 km ≤ ${runningRank.tenKm}.`;
    const engine = runningLimiter
      ? `Ton 10 km ${performance.tenKmEstimated ? "estimé " : ""}(${clock(performance.tenKmSeconds)}, soit ${pace(tenKmPace)}) ne suffit pas pour l'allure HYROX visée (${pace(targetRunPace)}) : vise environ ${clock(neededTenKm)} sur 10 km. ${runRef} Le volume de course est augmenté.`
      : `Ton 10 km ${performance.tenKmEstimated ? "estimé " : ""}(${clock(performance.tenKmSeconds)}) laisse une marge suffisante sur l'allure HYROX visée (${pace(targetRunPace)}). ${runRef} La course sert surtout à tenir l'allure sous fatigue.`;
    const strength = !hasSbd
      ? "Enregistre squat, développé couché et soulevé de terre dans Mes données pour adapter les charges."
      : !bodyweight
        ? "Renseigne ton poids dans Mes données pour comparer ton squat et ton développé couché aux exigences du rang."
        : `Squat ${formatWeight(performance.squatMax)} kg (${squatRatio.toFixed(2).replace(".", ",")} × poids de corps, repère ${target.rank.name} : ×${String(needSquat).replace(".", ",")}) — ${squatLimiter ? (revised ? "à renforcer : une série de squat en plus, traîneaux et fentes au poids de course au plus" : "à renforcer : traîneaux et fentes en version lourde") : "suffisant : traîneaux et fentes au rythme de course"}. Développé couché ${formatWeight(performance.benchMax)} kg (${benchRatio.toFixed(2).replace(".", ",")} ×, repère ×${String(needBench).replace(".", ",")}) — ${benchLimiter ? "à renforcer pour les burpees et wall balls" : "suffisant, entretenu"}.`;
    heading.append(textElement("p", "hyrox-race-insight", `${engine} ${strength}`));
    if (calm) heading.append(textElement("p", "hyrox-race-insight", "Problème cardiaque ou tension dans ton profil : pas d'intervalles, toute la course en aisance respiratoire et des stations moins rapides. Demande l'avis de ton médecin avant de commencer et avant la course."));
    if (athlete.swaps.length) heading.append(textElement("p", "hyrox-race-insight", `Force adaptée à ton profil : ${athlete.swaps.join(" ; ")}.`));
    const kmBox = WeeklyKm.box("hyrox", active, { onUpdate: (message) => setStatus(message, "success") });
    if (kmBox) results.append(kmBox);
    results.append(heading);

    // ----- Temps cibles -----
    const targetsBlock = document.createElement("div");
    targetsBlock.className = "hyrox-targets";
    targetsBlock.append(textElement("h4", "", target.goal ? `Temps cibles pour ${clock(target.seconds)}` : `Temps cibles pour le rang ${target.rank.name}`));
    targetsBlock.append(targetTable(current, targets, block, analysis));
    const notes = [
      "Les segments déjà plus rapides que la référence gardent ton temps ; le gain est demandé là où l'écart est le plus grand.",
    ];
    const estimatedNames = [...(current.runsEstimated ? ["course à pied"] : []), ...current.estimated.map((k) => STATIONS[k].name), ...(current.roxEstimated ? ["roxzone"] : [])];
    if (estimatedNames.length) notes.push(`* Temps estimé d'après ton chrono${guessed ? " de départ, lui-même estimé" : ""} : saisis ${estimatedNames.join(", ")} dans « Analyse de mes temps » pour des cibles exactes.`);
    if (raceWeights) notes.push(`Poids de course ${raceProfile.division === "pro" ? "Pro" : "Open"} ${weightsKey.endsWith("women") ? "Femme" : "Homme"} : traîneau poussé ${raceWeights.sledPush}, tiré ${raceWeights.sledPull}, farmers ${raceWeights.farmersCarry}, sac ${raceWeights.sandbagLunges}, wall ball ${raceWeights.wallBalls} (vérifie le règlement de ton épreuve).`);
    targetsBlock.append(textElement("p", "field-hint", notes.join(" ")));
    results.append(targetsBlock);
    if (target.goal && target.assessment) {
      const box = document.createElement("div");
      box.className = `goal-feasibility is-${target.assessment.verdict}`;
      box.append(
        textElement("p", "eyebrow", "Mon objectif"),
        textElement("p", "goal-verdict", `${target.assessment.label} · ${Goals.formatDate(target.goal.date)} · ${schedule.weeks} semaines`),
      );
      const list = document.createElement("ul");
      target.assessment.messages.forEach((message) => list.append(textElement("li", "", message)));
      box.append(list);
      targetsBlock.before(box);
    }

    // ----- Calendrier : 8 semaines, ou jusqu'à la date de course -----
    const weeks = planTemplates(schedule ? schedule.weeks : WEEKS.length, modern).map((template, index) => {
      const week = { ...(modern ? WEEKS_2 : WEEKS)[template], template };
      // Calcul 3 : la semaine allégée garde des intervalles, moins nombreux, à
      // l'allure 10 km (jamais des fractions courtes à l'allure du footing).
      if (revised && template === 3) Object.assign(week, { interval: 800, pace: "tenKm" });
      // Allégées à la demande du membre (jamais la simulation ni l'affûtage).
      return { ...week, light: !week.deload && !week.taper && template !== 6 && Log.isLight(active, cycle.plan, index) };
    });
    // Calcul 4 : dernière semaine de charge avant une semaine allégée (3) ou la
    // semaine de la course (7), qui en garde 60 % du volume ; null pour les autres
    // semaines et les anciens plans.
    const loadBefore = (weekIndex) => {
      if (planEngine !== ENGINE || ![3, 7].includes(weeks[weekIndex].template)) return null;
      return { ...weeks.slice(0, weekIndex).findLast(({ template }) => ![3, 6, 7, 8].includes(template)), light: false };
    };
    // Course rapide variée et tours sous fatigue (js/hyrox-stations.js), pour les
    // semaines entières à partir de `config.mixFrom` : semaines de charge
    // seulement, jamais en douceur ni avec un problème cardiaque.
    const canMix = Boolean(active) && !easy && !calm;
    const isLoad = ({ deload, taper, template }) => !deload && !taper && template !== 6;
    const weekStart = (weekIndex) => Log.addDaysISO(cycle.start, 7 * weekIndex);
    const isMixed = (weekIndex) => canMix && Boolean(active.config?.mixFrom) && isLoad(weeks[weekIndex]) && weekStart(weekIndex) >= active.config.mixFrom;
    const buildStep = (weekIndex) => {
      const buildIndex = weeks.slice(0, weekIndex).filter(isLoad).length;
      return { buildIndex, step: Math.min(1, buildIndex / Math.max(weeks.filter(isLoad).length - 1, 4)) };
    };
    // Programme en cours : la semaine prochaine, ou après la dernière semaine déjà
    // validée d'avance.
    const nextMixWeek = () => weekStart(Math.max(cycle.current, ...Log.list("hyrox", cycle.plan).map(({ week }) => week)) + 1);
    const canUpdateMix = canMix && !active.config?.mixFrom && (!schedule || weeks.some((week, index) => index > cycle.current && isLoad(week)));
    const update = Stations.updateBox("hyrox", active, {
      mix: canUpdateMix ? { from: nextMixWeek, when: "la semaine prochaine", circuit: Boolean(levelFor(cycle.current).circuit) } : null,
      onUpdate: (message) => setStatus(message, "success"),
    });
    if (update) (kmBox ?? heading).before(update);
    const setsText = (weekIndex, sets) => (loadBefore(weekIndex) ? recover(sets) : sets);
    const lighten = (week, value, min) => (week.light ? window.LuxaProgramCoach.lighten(value, min) : value);
    const speed = Log ? Log.speedAdjustment("hyrox", undefined, [...Goals.runBaseKeys([5, 10], savedRecords()), "hyrox"]) : { factor: 1, samples: 0 };
    const liftAdjust = Object.fromEntries(Object.keys(LIFTS).map((key) => [key, Log ? Log.strengthAdjustment("hyrox", key) : { factor: 1, samples: 0 }]));
    const roundsCap = Log ? Log.roundsCap("hyrox", "hyrox-hybrid") : null;
    const adapted = (weekIndex) => weekIndex >= cycle.current;
    const adaptNotes = [];
    const speedPercent = Math.round((speed.factor - 1) * 100);
    if (speed.samples && speedPercent) adaptNotes.push(`allures ${speedPercent > 0 ? "+" : "−"}${Math.abs(speedPercent)} %`);
    Object.entries(liftAdjust).forEach(([key, adjustment]) => {
      const percent = Math.round((adjustment.factor - 1) * 100);
      if (adjustment.samples && percent) adaptNotes.push(`${LIFTS[key].label.toLowerCase()} ${percent > 0 ? "+" : "−"}${Math.abs(percent)} %`);
    });
    if (roundsCap !== null) adaptNotes.push(`tours hybrides plafonnés à ${roundsCap + 1}`);
    const harder = easy || athlete.conservative || !Log.hasNewContent(active, Log.addDaysISO(cycle.start, 7 * cycle.current)) ? [] : Stations.easyStations("hyrox");
    if (harder.length) adaptNotes.push(`stations trop faciles rendues plus exigeantes : ${harder.join(", ")}`);
    if (adaptNotes.length) {
      heading.append(textElement("p", "program-adapt-summary", `Adapté à tes dernières séances validées : ${adaptNotes.join(", ")}, à partir de la semaine ${cycle.current + 1}.`));
    }

    // ----- Prescriptions -----
    const cap = (percentage) => (athlete.conservative || easy ? Math.min(percentage, 70) : percentage);
    const load = (oneRepMax, percentage) => Math.round((oneRepMax * (cap(percentage) / 100)) / 2.5) * 2.5;
    // Allures en secondes par km, ajustées à la vitesse réelle des dernières séances.
    // Footings : allure tirée du cardio du membre, à partir de la semaine en cours.
    const heartPace = window.LuxaHeartRate.easyPace((easyPace[0] + easyPace[1]) / 2);
    const byHeart = (weekIndex) => Boolean(heartPace) && adapted(weekIndex);
    const paceSeconds = (kind, weekIndex) => {
      if (kind === "easy" && byHeart(weekIndex)) return heartPace;
      const base = kind === "easy" ? (easyPace[0] + easyPace[1]) / 2 : kind === "fiveKm" ? fiveKmPace : kind === "tenKm" ? tenKmPace : planRunPace;
      return adapted(weekIndex) ? base / speed.factor : base;
    };
    const paceFor = (kind, weekIndex) => {
      if (kind !== "easy") return pace(paceSeconds(kind, weekIndex));
      if (byHeart(weekIndex)) return `${pace(heartPace - 10)}–${pace(heartPace + 10)}`;
      const factor = adapted(weekIndex) ? speed.factor : 1;
      return `${pace(easyPace[0] / factor)}–${pace(easyPace[1] / factor)}`;
    };
    const paceLabel = (kind, weekIndex) =>
      kind === "target" ? `allure HYROX ${paceFor("target", weekIndex)}` : kind === "easy" ? `facile ${paceFor("easy", weekIndex)}` : kind === "fiveKm" ? `allure 5 km ${paceFor("fiveKm", weekIndex)}` : `allure 10 km ${paceFor("tenKm", weekIndex)}`;
    const weightFor = (key) => (raceWeights && raceWeights[key] ? raceWeights[key] : "poids de course");
    const heavy = (key, weekIndex) => {
      const base = weightFor(key);
      const extra = levelFor(weekIndex).overload + (squatLimiter ? 10 : 0);
      return extra ? `${base} + ${extra} %` : base;
    };
    const runItem = (key, label, kind, weekIndex, speedLabel) => ({
      key,
      label,
      kind: "run",
      target: { speed: 3600 / paceSeconds(kind, weekIndex), ...(adapted(weekIndex) && !(kind === "easy" && byHeart(weekIndex)) ? Log.appliedTarget(speed.factor) : {}) },
      speedLabel,
    });

    function liftRow(key, label, sets, reps, oneRepMax, percentage, weekIndex) {
      const lift = athlete.lifts[key];
      if (lift.substitute) {
        return { name: lift.name, dose: `${sets} × 8–10`, intensity: "RPE 7", rest: "2 min", track: { key: `${key}-variante`, label: `${lift.name} · ${sets} × 8`, kind: "strength", target: { sets, reps: 8 } } };
      }
      if (!hasSbd) {
        const easyReps = Math.max(reps, 8);
        return { name: label, dose: `${sets} × ${easyReps}`, intensity: "RPE 6", rest: "2 min", track: { key, label: `${label} · ${sets} × ${easyReps}`, kind: "strength", target: { sets, reps: easyReps } } };
      }
      const max = adapted(weekIndex) ? oneRepMax * liftAdjust[key].factor : oneRepMax;
      const kg = load(max, percentage);
      const adjustment = liftAdjust[key];
      return {
        name: label,
        dose: `${sets} × ${reps}`,
        intensity: `${formatWeight(cap(percentage))} % · ≈ ${formatWeight(kg)} kg`,
        rest: "2 à 3 min",
        note: adapted(weekIndex) && adjustment.lastFailed && Tracker ? Tracker.strengthNote(adjustment) : "",
        track: { key, label: `${label} · ${sets} × ${reps} à ${formatWeight(kg)} kg`, kind: "strength", target: { sets, reps, load: kg, rir: 2, tm: max, ...(adapted(weekIndex) ? Log.appliedTarget(adjustment.factor) : {}) } },
      };
    }

    const stationFactor = (key, weekIndex) => (Log && adapted(weekIndex) ? Log.timeAdjustment("hyrox", `station-${key}`).factor : 1);
    // Station trop facile : plus exigeante les semaines de charge à venir, jamais
    // en semaine allégée, en douceur ou avec un profil prudent.
    const newContent = (weekIndex) => Log.hasNewContent(active, Log.addDaysISO(cycle.start, 7 * weekIndex));
    const easeOf = (key, weekIndex) => {
      const week = weeks[weekIndex];
      const build = !week.deload && !week.taper && !week.light && week.template !== 6;
      return adapted(weekIndex) && newContent(weekIndex) && build && !easy && !athlete.conservative ? Log.stationEase("hyrox", `station-${key}`) : 0;
    };
    const stationNote = (factor, note) => [Tracker ? Tracker.timeNote(factor) : "", note].filter(Boolean).join(" ");
    // Station d'un tour hybride (`full` faux) ou d'une simulation : même
    // ajustement, et un temps facultatif à noter dans la validation.
    function roundStation(key, full, weekIndex) {
      const factor = stationFactor(key, weekIndex);
      const { name, half } = STATIONS[key];
      const { distance, share, label, note } = full ? { distance: "Station complète", share: 1, label: "station complète", note: "" } : Stations.lap(easeOf(key, weekIndex), key, half);
      const seconds = plan[key] * share * factor * calmFactor;
      return {
        name,
        dose: distance,
        intensity: `en ${clock(seconds)}`,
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

    // Travail ciblé d'une station (fractions de la distance de course). Le
    // temps visé suit tes temps réels des dernières séances.
    function stationRows(key, sets, deload, weekIndex) {
      const st = STATIONS[key];
      const timeFactor = stationFactor(key, weekIndex);
      const recovery = Boolean(loadBefore(weekIndex));
      const n = deload && !recovery ? Math.max(1, Math.ceil(sets / 2)) : sets;
      const drillOf = (count, rest) => Stations.drill(easeOf(key, weekIndex), { sets: count, rest, quarter: st.quarter, half: st.half });
      // Au poids de course après les séries lourdes : deux répétitions.
      const heavyFirst = ["sledPush", "sledPull"].includes(key) && squatLimiter && !deload && !revised;
      const { sets: count, distance, mark, time } = drillOf(heavyFirst ? 2 : n, "");
      const splitSeconds = time(plan[key]) * timeFactor * calmFactor;
      const split = clock(splitSeconds);
      const track = { key: `station-${key}`, label: `${st.name} · ${count} × ${distance}${mark} en ${split}`, kind: "time", target: { seconds: Math.round(splitSeconds), ...Log.appliedTarget(timeFactor) } };
      const rows = [];
      switch (key) {
        case "sledPush":
        case "sledPull":
          if (heavyFirst) {
            rows.push({ name: `${st.name} lourd`, dose: `${n} × ${st.quarter}`, intensity: heavy(key, weekIndex), rest: "90 s" });
            rows.push({ name: `${st.name} au poids de course`, dose: `2 × ${st.quarter}`, intensity: `${weightFor(key)} · en ${split}`, rest: "90 s", track });
          } else {
            rows.push({ name: st.name, dose: `${n} × ${st.quarter}`, intensity: `${weightFor(key)} · en ${split}`, rest: "60 s", track });
          }
          break;
        case "sandbagLunges":
          rows.push({ name: st.name, dose: `${n} × ${st.quarter}`, intensity: `${squatLimiter && !deload && !revised ? heavy(key, weekIndex) : weightFor(key)} · en ${split}`, rest: "60 s", track });
          break;
        case "farmersCarry":
          rows.push({ name: st.name, dose: `${n} × ${st.quarter}`, intensity: `${weightFor(key)} · en ${split}, sans poser`, rest: "60 s", track });
          break;
        case "wallBalls":
          rows.push({ name: st.name, dose: `${n} × ${st.quarter}`, intensity: `${weightFor(key)} · en ${split}`, rest: "45 s", track });
          if (benchLimiter) rows.push({ name: "Pompes", dose: `${setsText(weekIndex, 3)} × 10`, intensity: "Strictes", rest: "60 s" });
          break;
        case "burpees":
          rows.push({ name: st.name, dose: `${n} × ${st.quarter}`, intensity: `en ${split}, amplitude validée`, rest: "60 s", track });
          if (benchLimiter) rows.push({ name: "Pompes lestées ou strictes", dose: `${setsText(weekIndex, 3)} × 8`, intensity: "RPE 8", rest: "60 s" });
          break;
        default:
          rows.push({ name: st.name, dose: `${n} × ${st.quarter}`, intensity: `en ${split} (${clock((plan[key] * calmFactor) / 2)}/500 m)`, rest: "1 min", track });
      }
      return rows.map((row) => {
        if (row.track !== track) return row;
        const drill = drillOf(heavyFirst ? 2 : n, row.rest);
        return { ...row, dose: `${drill.sets} × ${drill.distance}`, rest: drill.rest, baseRest: row.rest, note: stationNote(timeFactor, drill.note) };
      });
    }

    const priorityOrder = [...stationGaps.map((g) => g.key), ...STATION_KEYS.filter((k) => !stationGaps.some((g) => g.key === k))];

    // Calcul 3 : les tours parcourent, dans l'ordre de la course, les stations qui
    // ne sont pas déjà travaillées en lacunes ; sans lacune connue, le travail
    // ciblé prend deux autres stations chaque semaine.
    const rotation = STATION_KEYS.filter((key) => !stationGaps.some((gap) => gap.key === key));
    const fromRotation = (start, count) => Array.from({ length: Math.min(count, rotation.length) }, (_, index) => rotation[(start + index) % rotation.length]);
    const plannedRounds = (weekIndex, week) => {
      const before = loadBefore(weekIndex);
      const rounds = levelFor(weekIndex).hybridRounds;
      return before ? recover(rounds[before.template]) : rounds[week.template];
    };
    const roundsBefore = (weekIndex) => weeks.slice(0, weekIndex).reduce((sum, week, index) => sum + plannedRounds(index, week), 0);

    function gapRows(weekIndex, week) {
      const before = loadBefore(weekIndex);
      const gapSets = levelFor(weekIndex).gapSets;
      const sets = before ? recover(gapSets[before.template]) : lighten(week, gapSets[week.template]);
      const keys = stationGaps.length ? stationGaps.map((g) => g.key) : revised ? fromRotation(4 + 2 * weekIndex, 2) : priorityOrder.slice(0, 2);
      const rows = keys.flatMap((key) => stationRows(key, sets, week.deload, weekIndex));
      if (roxGap && roxGap.percent >= 10) rows.push({ name: "Transitions", dose: `${setsText(weekIndex, 6)} × (sortie de station → 100 m → entrée)`, intensity: "Rythme de course", rest: "60 s", track: { key: "hyrox-transitions", label: `Transitions · ${setsText(weekIndex, 6)} répétitions`, kind: "check", target: {} } });
      if (current.penalty > 0) rows.push({ name: "Normes", dose: `${setsText(weekIndex, 2)} × 10 burpees broad jumps + ${setsText(weekIndex, 2)} × 15 wall balls`, intensity: "Filmés pour vérifier l'amplitude", rest: "90 s", track: { key: "hyrox-normes", label: "Normes · burpees et wall balls validés", kind: "check", target: {} } });
      return rows;
    }

    function strengthSession(weekIndex, week) {
      const [sets, reps, pct] = week.squat;
      const level = levelFor(weekIndex);
      const before = loadBefore(weekIndex);
      const squatSets = before ? recover(before.squat[0] + (squatLimiter ? 1 : 0)) : lighten(week, squatLimiter && !week.deload && !week.taper ? sets + 1 : sets);
      const sideSets = setsText(weekIndex, 3);
      const squatPct = squatLimiter && !week.deload ? pct + 2.5 : pct;
      const benchSets = before ? recover(benchLimiter ? 4 : 3) : week.taper || week.race ? 2 : lighten(week, benchLimiter && !week.deload ? 4 : 3);
      const benchReps = benchLimiter ? 6 : 5;
      const rows = [
        liftRow("squat", "Squat", squatSets, reps, performance.squatMax, squatPct, weekIndex),
        liftRow("bench", "Développé couché", benchSets, benchReps, performance.benchMax, week.bench + (benchLimiter ? 0 : 2.5), weekIndex),
        liftRow("deadlift", "Soulevé de terre", before ? sideSets : week.taper || week.race ? 2 : lighten(week, 3), 5, performance.deadliftMax, week.bench + (modern && !week.deload ? 5 : 0), weekIndex),
      ];
      // Affûtage : seulement les mouvements principaux.
      if (week.taper || week.race) return { name: "Force", focus: "Squat · développé couché", intro: "Échauffement 10 min. Peu de séries, charges presque inchangées : tu gardes la force sans la fatigue.", rows };
      if (squatLimiter) rows.push({ name: "Fentes bulgares", dose: `${sideSets} × 8 / jambe`, intensity: "RPE 7", rest: "90 s", track: { key: "bulgarian", label: `Fentes bulgares · ${sideSets} × 8`, kind: "strength", target: { sets: sideSets, reps: 8 } } });
      else rows.push({ name: "Step-ups lestés", dose: `${sideSets} × 10 / jambe`, intensity: "Rythme rapide", rest: "60 s", track: { key: "step-ups", label: `Step-ups lestés · ${sideSets} × 10`, kind: "strength", target: { sets: sideSets, reps: 10 } } });
      if (benchLimiter) rows.push({ name: "Pompes", dose: `${sideSets} × max − 2`, intensity: "Strictes", rest: "60 s" });
      rows.push({ name: "Gainage", dose: `${sideSets} séries`, intensity: "30 à 45 s", rest: "45 s" });
      if (level.count < 5) rows.push(...gapRows(weekIndex, week));
      return {
        name: "Force",
        focus: "Squat · développé couché",
        intro: `Échauffement 10 min, puis garde 2 répétitions en réserve.${hasSbd ? "" : " Enregistre tes 1RM dans Mes données pour des charges précises."}${level.count < 5 ? " Termine par le travail de tes lacunes." : ""}`,
        rows,
      };
    }

    // ----- Kilomètres par semaine (js/weekly-km.js) -----
    // Sans date de course, le bloc se répète : le suivant repart des semaines de
    // charge vraiment faites (trois quarts des séances) dans les précédents.
    const kindOf = ({ template }) => ({ 3: "deload", 6: "simulation", 7: "taper", 8: "pretaper" })[template] ?? "build";
    const earlierRises = () =>
      Array.from({ length: cycle.index ?? 0 }, (_, block) => {
        const start = Log.addDaysISO(cycle.start, 7 * weeks.length * (block - cycle.index));
        if (Log.addDaysISO(start, 7 * weeks.length - 1) < (active?.config?.kmFrom ?? "")) return 0;
        const sessions = Log.list("hyrox", cycle.plan.replace(/\d+$/, String(block))).filter(Log.isPerformed);
        const done = weeks.filter((week, index) => kindOf(week) === "build" && sessions.filter((session) => session.week === index).length >= level.count * 0.75).length;
        return Math.max(0, done - 1);
      }).reduce((sum, rises) => sum + rises, 0);
    const kmPlan = WeeklyKm.plan({
      active,
      start: cycle.start,
      weeks: weeks.map((week) => ({ kind: kindOf(week), light: week.light })),
      growth: WeeklyKm.growthFor(choice, athlete.conservative || athlete.lowImpact || athlete.cardio),
      earlier: earlierRises(),
      build: (weekIndex) => kmWeek(weekIndex),
    });
    // Répartition d'une semaine, ou null si elle garde son contenu.
    function kmWeek(weekIndex) {
      if (!kmPlan) return null;
      const week = weeks[weekIndex];
      const { count, simulation } = levelFor(weekIndex);
      const least = week.deload || week.taper ? 10 : 20;
      const [runs, races] = [count >= 3, count >= 6];
      const intervals = runs && !calm;
      const fast = intervals ? fastRun(weekIndex, week) : null;
      const reps = fast ? fast.reps : intervals ? runReps(weekIndex, week) : 0;
      const circuit = circuitRounds(weekIndex);
      const racing = races && !calm && !week.deload;
      return kmPlan.week(weekIndex, {
        easy: paceSeconds("easy", weekIndex),
        usual: byHeart(weekIndex) ? (easyPace[0] + easyPace[1]) / 2 / speed.factor : null,
        fixed: intervals ? 25 : 0,
        laps: week.template === 6 ? simulation.runs : circuit,
        quality: [
          ...(intervals ? [{ id: "run", reps, min: fast ? fast.min : Math.min(2, reps), km: fast ? fast.km : week.interval / 1000 }] : []),
          ...(week.template === 6 || circuit ? [] : [{ id: "rounds", reps: hybridRounds(weekIndex, week), min: 1, km: 1 }]),
          ...(racing ? [{ id: "race", reps: raceReps(week), min: 1, km: 2 }] : []),
        ],
        footings: [
          ...(runs && calm ? [{ id: "run", minutes: calmRunMinutes(weekIndex, week), min: least, max: 75 }] : []),
          ...(races && !racing ? [{ id: "race", minutes: raceMinutes(weekIndex, week), min: least, max: 75 }] : []),
          ...(count >= 4 ? [{ id: "long", minutes: longMinutes(weekIndex, week), min: least + 10, max: 120, long: true }] : []),
        ],
        // Une séance rapide dure 90 min au plus.
        tail: fast ? 65 - fast.reps * fast.minutes : intervals ? 65 - reps * ((paceSeconds(week.pace, weekIndex) * week.interval) / 60000 + 2) : 0,
      });
    }
    const easyKm = (minutes, weekIndex) => (minutes * 60) / paceSeconds("easy", weekIndex);
    const kmNote = (minutes, weekIndex) =>
      [kmWeek(weekIndex) && `≈ ${WeeklyKm.formatKm(easyKm(minutes, weekIndex))}`, byHeart(weekIndex) && "Allure réglée sur ton cardio."].filter(Boolean).join(" · ");

    const roundTo5 = (minutes) => Math.round(minutes / 5) * 5;
    // Footing court : veille et avant-veille de la course, ou à la place des
    // intervalles avec un problème cardiaque.
    const easyRun = (minutes, weekIndex, intro = "Aisance respiratoire : tu dois pouvoir parler.") => ({
      name: "Course",
      focus: "Facile",
      km: easyKm(minutes, weekIndex),
      intro,
      rows: [
        { name: "Footing facile", dose: `${minutes} min`, intensity: paceLabel("easy", weekIndex), rest: "—", note: kmNote(minutes, weekIndex), track: runItem("hyrox-recovery-easy", `Footing · ${minutes} min`, "easy", weekIndex, "Vitesse moyenne") },
      ],
    });

    const calmRunMinutes = (weekIndex, week) => (loadBefore(weekIndex) ? recover(30) : roundTo5(lighten(week, week.deload || week.taper ? 20 : 30)));
    function runReps(weekIndex, week) {
      const level = levelFor(weekIndex);
      const before = loadBefore(weekIndex);
      // En douceur : sans répétition ajoutée.
      const repsOf = (load) => {
        const reps = level.intervalReps[load.template] + (runningLimiter && !load.deload && !load.taper && !easy ? 1 : 0);
        return load.pace === "fiveKm" ? Math.min(reps, level.sessions + 2) : reps;
      };
      // Semaine allégée du calcul 4 : 60 % des mètres rapides, en fractions plus courtes.
      return before ? recover((repsOf(before) * before.interval) / week.interval) : lighten(week, repsOf(week), 2);
    }

    // Contenu varié d'une semaine de charge, ou null pour garder l'origine.
    function fastRun(weekIndex, week) {
      if (!isMixed(weekIndex)) return null;
      return Stations.fastRun({ ...buildStep(weekIndex), km: (runReps(weekIndex, week) * week.interval) / 1000, pace: paceSeconds("fiveKm", weekIndex), prudent: athlete.conservative || week.light });
    }
    function circuitRounds(weekIndex) {
      const { circuit } = levelFor(weekIndex);
      if (!circuit || !isMixed(weekIndex)) return 0;
      const rounds = Math.round(circuit[0] + (circuit[1] - circuit[0]) * buildStep(weekIndex).step);
      return Stations.circuitRounds({ program: "hyrox", plan: cycle.plan, week: weekIndex, rounds: lighten(weeks[weekIndex], rounds, 1), adapted: adapted(weekIndex) });
    }

    function runSession(weekIndex, week) {
      const km = kmWeek(weekIndex);
      if (calm) return easyRun(km?.minutes.run ?? calmRunMinutes(weekIndex, week), weekIndex);
      const fast = fastRun(weekIndex, week);
      if (fast) {
        const count = km?.reps.run ?? fast.reps;
        const rest = 10 + (km?.tail ?? 0);
        const jog = fast.unit === "4 min" ? 3 * count : 0;
        return {
          name: "Course",
          focus: "Qualité",
          km: count * fast.km + easyKm(15 + rest + jog, weekIndex),
          intro: `Échauffement 15 min facile, retour au calme ${rest} min. ${fast.advice}`.trim(),
          rows: [
            { name: fast.name, dose: `${count} × ${fast.unit}`, intensity: paceLabel("fiveKm", weekIndex), rest: fast.rest, track: runItem("hyrox-run-interval", `${fast.name} · ${count} × ${fast.unit}`, "fiveKm", weekIndex, "Vitesse moyenne sur les parties rapides") },
          ],
        };
      }
      // En douceur : jamais plus vite que l'allure 10 km.
      const runPace = easy && week.pace !== "easy" ? "tenKm" : week.pace;
      const reps = km?.reps.run ?? runReps(weekIndex, week);
      const cooldown = 10 + (km?.tail ?? 0);
      const rest = week.interval >= 1000 ? "2 min" : week.interval >= 800 ? "90 s" : "200 m trottinés";
      return {
        name: "Course",
        focus: "Qualité",
        km: (reps * week.interval) / 1000 + easyKm(15 + cooldown, weekIndex),
        intro: `Échauffement 15 min facile, retour au calme ${cooldown} min.`,
        rows: [
          { name: `Intervalles ${week.interval} m`, dose: `${reps} × ${week.interval} m`, intensity: paceLabel(runPace, weekIndex), rest, track: runItem("hyrox-run-interval", `Intervalles · ${reps} × ${week.interval} m`, runPace, weekIndex, "Vitesse moyenne sur les fractions") },
        ],
      };
    }

    function hybridRounds(weekIndex, week) {
      let rounds = lighten(week, plannedRounds(weekIndex, week));
      // Semaine de course du calcul 2 : deux tours au plus, à l'allure de course.
      if (week.race && !loadBefore(weekIndex)) rounds = Math.min(rounds, 2);
      // Séance déjà validée : son nombre de tours reste celui qui a été noté.
      const notedRounds = Log.itemHistory("hyrox", "hyrox-hybrid", cycle.plan).find((item) => item.week === weekIndex)?.target.rounds;
      if (notedRounds) rounds = Math.min(rounds, notedRounds);
      else if (adapted(weekIndex) && roundsCap !== null && !week.deload) rounds = Math.max(1, Math.min(rounds, roundsCap + 1));
      return rounds;
    }

    function hybridSession(weekIndex, week) {
      const level = levelFor(weekIndex);
      if (week.template === 6) {
        const n = level.simulation.runs;
        const order = STATION_KEYS.slice(0, n);
        return {
          name: "HYROX",
          focus: "Simulation",
          km: n,
          intro: `${level.simulation.label[0].toUpperCase()}${level.simulation.label.slice(1)} dans l'ordre de course. Roxzone rapide, note tes temps.`,
          rows: [
            { name: "Simulation", dose: `${n} × (1 km + station)`, intensity: calm ? `course ${paceLabel("easy", weekIndex)}` : `course à ${paceFor("target", weekIndex)}`, rest: calm ? "Marche dès que tu ne peux plus parler" : "Sans pause", track: { key: "hyrox-simulation", label: `Simulation · ${n} tours`, kind: "rounds", target: { rounds: n } } },
            ...order.map((k) => roundStation(k, true, weekIndex)),
          ],
        };
      }
      const circuit = circuitRounds(weekIndex);
      if (circuit) {
        return {
          name: "HYROX",
          focus: "Tours sous fatigue",
          km: circuit,
          intro: "Échauffement 10 min. Sors de la course et enchaîne les cinq exercices sans pause. Repose-toi 2 à 3 min seulement à la fin du tour.",
          rows: Stations.circuitRows({
            program: "hyrox",
            rounds: circuit,
            run: `1 km à ${paceFor("target", weekIndex)}`,
            prudent: athlete.conservative || athlete.lowImpact,
            station: (key) => {
              const factor = stationFactor(key, weekIndex);
              return { distance: STATIONS[key].quarter, weight: weightFor(key), seconds: (plan[key] / 4) * factor, factor, note: stationNote(factor, "") };
            },
          }),
        };
      }
      const rounds = kmWeek(weekIndex)?.reps.rounds ?? hybridRounds(weekIndex, week);
      const picks = revised ? fromRotation(roundsBefore(weekIndex), rounds) : Array.from({ length: rounds }, (_, i) => priorityOrder[i % Math.max(3, Math.min(priorityOrder.length, rounds))]);
      const easyRounds = calm || (week.deload && !week.race);
      const runPace = easyRounds ? `facile ${paceFor("easy", weekIndex)}` : paceFor("target", weekIndex);
      const oneKm = revised && easyRounds ? `1 km facile à ${paceFor("easy", weekIndex)}` : `1 km à ${runPace}`;
      const count = `${rounds} tour${revised && rounds < 2 ? "" : "s"}`;
      return {
        name: "HYROX",
        focus: revised ? "Course + stations" : "Course + lacunes",
        km: rounds,
        intro: calm ? "Enchaîne sans te presser : marche dès que tu ne peux plus parler." : "Enchaîne sans pause, transitions rapides.",
        rows: [
          { name: "Tours hybrides", dose: count, intensity: `${oneKm} + station`, rest: calm ? "Marche si besoin" : "Sans pause", track: { key: "hyrox-hybrid", label: `Tours hybrides · ${count}`, kind: "rounds", target: { rounds } } },
          ...[...new Set(picks)].map((k) => roundStation(k, false, weekIndex)),
        ],
      };
    }

    function longMinutes(weekIndex, week) {
      const minutesOf = (load) => levelFor(weekIndex).longRun[load.template] + (runningLimiter && !load.deload && !load.taper && !easy ? 10 : 0);
      const before = loadBefore(weekIndex);
      return before ? recover(minutesOf(before)) : lighten(week, minutesOf(week));
    }

    function longRun(weekIndex, week) {
      const minutes = kmWeek(weekIndex)?.minutes.long ?? longMinutes(weekIndex, week);
      return {
        name: "Endurance",
        focus: "Facile",
        km: easyKm(minutes, weekIndex),
        intro: "Aisance respiratoire : tu dois pouvoir parler.",
        rows: [
          { name: "Footing facile", dose: `${minutes} min`, intensity: paceLabel("easy", weekIndex), rest: week.deload || calm ? "—" : "puis 6 × 20 s d'accélération", note: kmNote(minutes, weekIndex), track: runItem("hyrox-long-easy", `Footing · ${minutes} min`, "easy", weekIndex, "Vitesse moyenne") },
        ],
      };
    }

    function gapSession(weekIndex, week) {
      return { name: "Lacunes", focus: "Stations ciblées", intro: "Qualité de mouvement d'abord, puis le temps visé.", rows: gapRows(weekIndex, week) };
    }

    const paceReps = (load) => 3 + Math.floor(load.template / 3);
    const raceReps = (week) => (week.taper ? 2 : lighten(week, paceReps(week), 2));
    function raceMinutes(weekIndex, week) {
      const before = loadBefore(weekIndex);
      // Calcul 4 : environ 11 min par répétition de 2 km, ou un footing de 35 min.
      if (week.deload) return before ? recover(calm ? 35 : paceReps(before) * 11) : 30;
      return week.taper ? 20 : roundTo5(lighten(week, 35));
    }

    function racePaceSession(weekIndex, week) {
      const km = kmWeek(weekIndex);
      const minutes = km?.minutes.race ?? raceMinutes(weekIndex, week);
      if (week.deload) {
        return { name: "Course", focus: "Allure HYROX", km: easyKm(minutes, weekIndex), intro: "Semaine allégée.", rows: [{ name: "Footing", dose: `${minutes} min`, intensity: paceLabel("easy", weekIndex), rest: "—", note: kmNote(minutes, weekIndex), track: runItem("hyrox-recovery-easy", `Footing · ${minutes} min`, "easy", weekIndex, "Vitesse moyenne") }] };
      }
      if (calm) return easyRun(minutes, weekIndex);
      const n = km?.reps.race ?? raceReps(week);
      return {
        name: "Course",
        focus: "Allure HYROX",
        km: 2 * n,
        intro: "Répétitions longues à l'allure de course, avec des wall balls entre les répétitions.",
        rows: [
          { name: "Répétitions 2 km", dose: `${n} × 2 km`, intensity: paceLabel("target", weekIndex), rest: "2 min + 15 wall balls", track: runItem("hyrox-run-race", `Allure HYROX · ${n} × 2 km`, "target", weekIndex, "Vitesse moyenne sur les 2 km") },
        ],
      };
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
      window.LuxaExerciseDemos.addColumn(table, rows.map((row) => ({ key: row.track?.key, name: row.name })), headings[3]);
      window.LuxaSessionVisuals.decorate(table, rows.map((row) => row.track));
      wrap.append(table);
      return wrap;
    }

    // ----- Semaines -----
    const weekGrid = document.createElement("div");
    weekGrid.className = "sbd-week-grid";
    const planned = [];
    const weekKms = [];
    weeks.forEach((week, index) => {
      const level = levelFor(index);
      const card = document.createElement("article");
      card.className = `sbd-week-card${week.deload || week.taper ? " is-deload" : ""}${index === cycle.current ? " is-current" : ""}`;
      // Par ordre d'importance : avec 2 séances, la force puis le HYROX ; la
      // course, la sortie longue, les lacunes et l'allure de course s'ajoutent.
      const builders = [strengthSession, ...(level.count >= 3 ? [runSession] : []), hybridSession, longRun, gapSession, racePaceSession];
      const sessions = builders.slice(0, level.count).map((build) => build(index, week));
      const dates = cycle.start ? Rhythm.dates({ choice, start: cycle.start, weekIndex: index, count: sessions.length, final: cycle.final || null, raceIsSession: false }) : [];
      // Semaine de course : moins de séances si les jours de repos l'imposent.
      if (dates.length) sessions.length = Math.min(sessions.length, dates.length);
      // Calcul 3 : ni stations, ni force, ni allure de course les deux derniers
      // jours ; la veille, 20 minutes très faciles.
      if (revised && week.race && target.goal) {
        const eve = Log.addDaysISO(target.goal.date, -1);
        dates.forEach((date, day) => {
          if (date === eve) sessions[day] = easyRun(20, index, "Veille de course : très facile, pour garder du tonus sans fatigue. Tu peux aussi te reposer.");
          else if (date === Log.addDaysISO(eve, -1) && sessions[day].focus !== "Facile") sessions[day] = easyRun(25, index, "Deux jours avant la course : facile, plus de stations.");
        });
      }
      const weekKm = sessions.reduce((sum, session) => sum + (session.km ?? 0), 0);
      weekKms.push(Math.round(weekKm * 10) / 10);
      card.append(
        textElement("p", "eyebrow", `Semaine ${index + 1}${index === cycle.current ? " · en cours" : ""}`),
        textElement("h4", "", index === weeks.length - 1 && target.goal ? "Affûtage · course" : week.phase),
        textElement("p", "sbd-week-meta", `${sessions.length} séances · ${week.light ? "semaine allégée à ta demande, environ 25 % de volume en moins" : week.taper ? "volume réduit de 40 %, mêmes allures et presque les mêmes charges" : loadBefore(index) ? `volume réduit d'environ 40 % par rapport à la ${week.template === 7 ? "dernière semaine de charge" : "semaine précédente"}, garde de la fraîcheur` : week.deload ? "volume réduit, garde de la fraîcheur" : revised ? `effort moyen RPE ${level.rpe}${calm ? "" : `, plus élevé sur les intervalles et les tours ; ${level.count >= 3 ? "Force, Course et HYROX" : "Force et HYROX"} sont les séances les plus dures`}` : `intensité RPE ${level.rpe}, au moins un jour facile entre deux séances dures`}.${kmPlan ? ` Environ ${Math.round(weekKm)} km de course à pied${week.race && target.goal ? ", sans compter la course HYROX" : ""}.` : ""}`),
      );
      const sessionGrid = document.createElement("div");
      sessionGrid.className = "custom-session-list";
      sessions.forEach((session, day) => {
        const block = document.createElement("section");
        block.className = `custom-session${session.focus === "Facile" ? " is-recovery" : ""}`;
        planned.push({ week: index, day, date: dates[day] ?? null, title: `${session.name} · ${session.focus}`, hard: session.focus !== "Facile" });
        block.append(textElement("h5", "", `Jour ${Log.dayNumber(index, day)} · ${session.name} · ${session.focus}`));
        if (Tracker && dates[day]) block.append(Tracker.dateLine(dates[day], block));
        block.append(
          textElement("p", "custom-session-warmup", session.intro),
          sessionTable(
            `HYROX semaine ${index + 1}, jour ${Log.dayNumber(index, day)}`,
            Stations.recorded({ program: "hyrox", plan: cycle.plan, week: index, day }, session.rows),
          ),
        );
        if (Tracker) {
          const items = session.rows.filter((row) => row.track).map((row) => row.track);
          block.append(
            Tracker.create({
              program: "hyrox",
              plan: cycle.plan,
              week: index,
              day,
              title: `HYROX · semaine ${index + 1} · jour ${Log.dayNumber(index, day)}`,
              items: items.length ? items : [{ key: `hyrox-${session.name.toLowerCase()}`, label: `${session.name} · séance complète`, kind: "check", target: {} }],
              steps: session.rows.map((row) => ({ name: row.name, dose: row.dose, detail: row.intensity, rest: row.rest, note: row.note, item: row.track })),
              intro: session.intro,
            }),
          );
        }
        sessionGrid.append(block);
      });
      card.append(sessionGrid);
      weekGrid.append(card);
    });
    results.append(weekGrid);
    if (kmPlan) heading.append(textElement("p", "hyrox-race-insight", kmPlan.summary(weekKms)));
    const end = target.goal ? target.goal.date : null;
    heading.before(
      window.LuxaProgramCoach.render({
        program: "hyrox",
        agenda: {
          plan: cycle.plan,
          start: cycle.start,
          end,
          counts: weeks.map((_, index) => planned.filter((session) => session.week === index).length),
          fixed: weeks.flatMap((week, index) => (week.deload || week.template === 6 ? [index] : [])),
          ...(kmPlan ? { km: weekKms } : {}),
        },
        sessions: planned,
        rank: {
          member: easy ? null : (window.luxaFitPerformance.getMemberRanks()?.hyrox ?? null),
          from: window.LuxaProgramCoach.nextWeekStart({ start: cycle.start, current: cycle.current, weeks: weeks.length, end }),
        },
      }),
    );
    window.LuxaProgramWeekPicker.enhance(weekGrid, {
      initial: viewedWeek ?? cycle.current,
      onChange: (weekIndex) => {
        viewedWeek = weekIndex;
      },
    });
    window.LuxaProgramFocus.arrange(results, weekGrid);
    // Dernière semaine : résultat de la course, puis bilan du programme.
    if (target.goal && cycle.current === weeks.length - 1) {
      window.LuxaProgramResult.render({
        container: results,
        program: "hyrox",
        plan: cycle.plan,
        week: weeks.length - 1,
        date: target.goal.date,
        goal: target.seconds,
        splits: { run: planRunPace, ...Object.fromEntries(STATION_KEYS.map((key) => [key, plan[key]])) },
        tests: [
          {
            day: Log.RACE_DAY,
            date: target.goal.date,
            title: "HYROX · résultat de la course",
            items: [{ key: "hyrox-race", label: `Course HYROX · objectif ${clock(target.seconds)}`, kind: "check", target: {} }],
          },
        ],
      });
    }
    results.append(window.LuxaHyroxStations.panel({ always: true }));
  }

  // ---------- Données de performance ----------
  // Visiteur sans données : aucun chiffre par défaut.
  const NO_PERFORMANCE = { fiveKm: "", tenKm: "", hyrox: "", bench: "", squat: "", deadlift: "", hasSavedSbd: false };
  const MISSING_TIMES = "Enregistre un chrono de course dans Mes données pour générer ton programme HYROX.";
  function readPerformanceData(serialized) {
    const stored = serialized === undefined ? window.localStorage.getItem(STORAGE_KEY) : serialized;
    if (stored === null) return { ...NO_PERFORMANCE };
    return { ...JSON.parse(stored), hasSavedSbd: true };
  }

  function updatePerformance(data, saved = data.hasSavedSbd === true) {
    // Chrono absent : estimé d'après les autres, à défaut d'après le test de
    // 12 minutes, et précédé de « ≈ ».
    const fiveKm = Goals.currentRunTime(5, data);
    const tenKm = Goals.currentRunTime(10, data);
    const hyrox = Goals.currentHyroxTime(data);
    const shown = (time) => (time ? `${time.estimated ? "≈ " : ""}${clock(time.seconds)}` : "—");
    const sbd = { benchMax: Number(data.bench), squatMax: Number(data.squat), deadliftMax: Number(data.deadlift) };
    const hasSavedSbd = saved && Object.values(sbd).every((value) => Number.isFinite(value) && value >= 0.5 && value <= 1000);
    // Chaque repère est facultatif : « — » tant qu'il n'est pas renseigné.
    fiveKmElement.textContent = shown(fiveKm);
    tenKmElement.textContent = shown(tenKm);
    benchElement.textContent = saved && sbd.benchMax > 0 ? formatWeight(sbd.benchMax) : "—";
    squatMaxElement.textContent = saved && sbd.squatMax > 0 ? formatWeight(sbd.squatMax) : "—";
    deadliftElement.textContent = saved && sbd.deadliftMax > 0 ? formatWeight(sbd.deadliftMax) : "—";
    sbdStatus.textContent = hasSavedSbd
      ? "Repères SBD enregistrés : les charges et les priorités de force s’adaptent à ton squat et à ton développé couché."
      : "Enregistre tes trois repères SBD dans Mes données pour calculer les charges; le programme utilise des variantes à RPE en attendant.";
    currentPerformance = tenKm && hyrox
      ? {
          fiveKmSeconds: fiveKm.seconds,
          tenKmSeconds: tenKm.seconds,
          tenKmEstimated: tenKm.estimated,
          hyroxSeconds: hyrox.seconds,
          hyroxEstimated: hyrox.estimated,
          hyroxFrom: hyrox.from,
          records: data,
          hasSavedSbd,
          ...sbd,
        }
      : null;
    renderProgram(currentPerformance);
    if (!currentPerformance) {
      setStatus(MISSING_TIMES, "info");
      return false;
    }
    return true;
  }

  let initialData;
  let performanceLoadWarning = "";
  try {
    initialData = readPerformanceData();
  } catch (error) {
    console.error("Impossible de lire les repères de Mes données.", error);
    initialData = { ...NO_PERFORMANCE };
    performanceLoadWarning = "Les données enregistrées sont illisibles; réenregistre tes performances dans Mes données.";
  }
  // Questionnaire validé : le programme est verrouillé jusqu'à son abandon.
  // Étapes « avant de créer ton programme » (js/program-lock.js).
  const savedRecords = () => window.luxaFitPerformance?.getPerformance?.() ?? {};
  const hasLifts = () => ["squat", "bench", "deadlift"].every((key) => Number(savedRecords()[key]) > 0);
  const hasRunTimes = () => Boolean(Goals.currentRunTime(5, savedRecords()));
  const lock = window.LuxaProgramLock.bind({
    program: "hyrox",
    checklist: [
      { label: "Aucun programme HYROX à 2 séances par jour en cours", programs: ["hybrid"], done: () => !Log.activeProgram("hybrid"), href: "hyrox.html?formule=2#programme", action: "Abandonner ce programme" },
      { label: "Un chrono de course", done: hasRunTimes, href: "dashboard.html#saisie", action: "Enregistrer un chrono" },
      { label: "Ton chrono HYROX (sinon il est estimé)", done: () => Boolean(savedRecords().hyrox), href: "dashboard.html#hyrox-performance", action: "Enregistrer mon chrono", optional: true },
      { label: "Tes repères SBD, pour calculer les charges", done: hasLifts, href: "dashboard.html#saisie", action: "Enregistrer mes 1RM", optional: true },
      WeeklyKm.step,
    ],
    lastStep: "Choisis une ou deux séances par jour, ton rythme, tes jours de repos, ton format et ton rang visé (l'objectif chronométré est facultatif), puis valide ton programme.",
    bar: document.querySelector("[data-program-lock]"),
    questionnaire: [document.querySelector("[data-program-questionnaire]")],
    plan: () => currentPlan,
    onAbandon: (reason) => {
      // L'objectif faisait partie du programme abandonné.
      if (Goals && Goals.load("hyrox")) Goals.clear("hyrox");
      fillGoalForm();
      questions.reset();
      targetSelect.value = readTargetChoice();
      renderProgram(currentPerformance);
      setStatus(`${reason === "completed" ? "Programme terminé" : "Programme abandonné"}.${WeeklyKm.keptText("hyrox")} Remplis le questionnaire pour créer un nouveau programme.`, "info");
    },
  });
  // Message affiché seulement quand un programme validé vient d'être recalculé.
  const announce = (message) => {
    if (lock.isActive()) setStatus(message, "success");
  };

  targetSelect.value = readTargetChoice();
  const performanceReady = updatePerformance(initialData);
  syncProfileControls();
  Object.values(profileInputs).forEach((input) => input.addEventListener("change", handleProfileChange));
  targetSelect.addEventListener("change", () => {
    try {
      window.localStorage.setItem(TARGET_KEY, targetSelect.value);
    } catch {
      /* choix gardé pour cette visite seulement */
    }
  });

  if (performanceLoadWarning) setStatus(performanceLoadWarning, "error");
  else if (performanceReady && lock.isActive()) setStatus("Programme personnalisé selon tes splits, ton rang visé, ta force et tes chronos de course.", "loaded");
  else if (performanceReady) setStatus("Choisis ton format, ton rang visé et, si tu veux, un objectif chronométré, puis valide ton programme.", "info");

  // ---------- Objectif chronométré (même stockage que le Dashboard) ----------
  const hasGoalForm =
    Goals &&
    goalTimeInput instanceof HTMLInputElement &&
    goalDateInput instanceof HTMLInputElement &&
    goalStatus;
  function setGoalStatus(message, state) {
    goalStatus.textContent = message;
    goalStatus.dataset.state = state;
  }
  function fillGoalForm() {
    if (!hasGoalForm) return;
    const goal = Goals.load("hyrox");
    goalTimeInput.value = goal ? clock(goal.time) : "";
    goalDateInput.value = goal ? goal.date : "";
    goalDateInput.min = Goals.addDays(Goals.today(), 7);
    goalDateInput.max = Goals.addDays(Goals.today(), Goals.MAX_DAYS);
  }
  // Objectif facultatif : enregistré s'il est rempli, retiré s'il est vide.
  // Renvoie false si la saisie est invalide.
  function saveGoalFromForm() {
    if (!hasGoalForm) return true;
    if (!goalTimeInput.value.trim() && !goalDateInput.value) {
      if (Goals.load("hyrox")) Goals.clear("hyrox");
      return true;
    }
    const time = Goals.parseClock(goalTimeInput.value);
    if (!time || time < 2700 || time > 4 * 3600) {
      setGoalStatus("Indique un temps visé entre 0 h 45 min et 4 h 00 min.", "error");
      goalTimeInput.focus();
      return false;
    }
    if (!goalDateInput.value) {
      setGoalStatus("Indique la date de ta course.", "error");
      goalDateInput.focus();
      return false;
    }
    try {
      Goals.save("hyrox", { time, date: goalDateInput.value });
    } catch (error) {
      setGoalStatus(error.message, "error");
      goalDateInput.focus();
      return false;
    }
    setGoalStatus("", "info");
    return true;
  }

  // Séances proposées : celles du niveau qui dosera le volume.
  const memberRank = () => window.luxaFitPerformance.getMemberRanks()?.hyrox ?? "bronze";
  const questions = Rhythm.form({
    counts: [2, 3, 4, 5, 6],
    suggest: (rhythm) => (rhythm === "douceur" ? 3 : LEVELS[Rhythm.rankFor({ rhythm }, memberRank())].sessions),
  });

  fillGoalForm();
  validateButton.addEventListener("click", () => {
    if (Log.activeProgram("hybrid")) {
      setStatus("Ton programme HYROX à 2 séances par jour est en cours : abandonne-le d'abord.", "error");
      return;
    }
    const refused = lock.refusal();
    if (refused) {
      setStatus(refused, "error");
      return;
    }
    if (!currentPerformance) {
      setStatus(MISSING_TIMES, "info");
      return;
    }
    const answers = questions.values();
    if (!answers) return;
    const settings = { target: targetSelect.value, rank: memberRank(), ...answers };
    window.LuxaProgramLoad.check({ program: "hyrox", settings, trigger: validateButton }, (chosen) => {
      if (!saveGoalFromForm()) return;
      Log.activate("hyrox", { ...settings, ...chosen }, { engine: ENGINE, contentFrom: Goals.today(), mixFrom: Goals.today(), ...WeeklyKm.config() });
      lock.render();
      renderProgram(currentPerformance);
      setStatus(
        Goals && Goals.load("hyrox")
          ? "Programme HYROX validé et enregistré : il mène jusqu'à ta course."
          : "Programme HYROX validé et enregistré pour le rang visé.",
        "success",
      );
      lock.reveal();
    });
  });

  // Séance validée : les séances suivantes sont recalculées.
  window.addEventListener("luxafit:trainingchange", () => renderProgram(currentPerformance));

  window.addEventListener("luxafit:performancechange", (event) => {
    if (updatePerformance(event.detail, true)) announce("Programme actualisé avec tes nouvelles performances.");
  });
  // Splits modifiés sur cette page (section « Analyse de mes temps »).
  window.addEventListener("luxafit:hyroxchange", () => {
    renderProgram(currentPerformance);
    announce("Programme recalculé avec tes nouveaux splits.");
  });
  window.addEventListener("storage", (event) => {
    // Données remplacées en bloc (connexion, déconnexion) : tout est relu.
    if (event.key === null) {
      try {
        raceData.reload();
      } catch (error) {
        console.warn("Impossible de relire les temps HYROX.", error);
      }
      syncProfileControls();
      fillGoalForm();
      targetSelect.value = readTargetChoice();
      try {
        updatePerformance(readPerformanceData());
      } catch {
        updatePerformance({ ...NO_PERFORMANCE });
      }
      return;
    }
    if (event.key === raceData.storageKey) {
      try {
        raceData.reload();
        syncProfileControls();
        renderProgram(currentPerformance);
        announce("Programme actualisé depuis les temps et le profil HYROX de Mes données.");
      } catch (error) {
        console.error("Impossible de lire les temps HYROX de Mes données.", error);
        setStatus("Impossible de lire les temps HYROX de Mes données.", "error");
      }
      return;
    }
    if (event.key === TARGET_KEY) {
      targetSelect.value = readTargetChoice();
      renderProgram(currentPerformance);
      return;
    }
    if ((Goals && event.key === Goals.STORAGE_KEY) || (Log && event.key === Log.STORAGE_KEY)) {
      fillGoalForm();
      renderProgram(currentPerformance);
      return;
    }
    if (event.key !== STORAGE_KEY) return;
    try {
      const data = readPerformanceData(event.newValue);
      if (updatePerformance(data)) announce("Programme actualisé avec tes performances enregistrées.");
    } catch (error) {
      console.error("Impossible de lire les repères de Mes données.", error);
      setStatus("Impossible de lire les repères de Mes données.", "error");
    }
  });
})();
