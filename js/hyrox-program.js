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

  if (
    !(squatMaxElement instanceof HTMLElement) ||
    !(fiveKmElement instanceof HTMLElement) ||
    !(tenKmElement instanceof HTMLElement) ||
    !(benchElement instanceof HTMLElement) ||
    !(deadliftElement instanceof HTMLElement) ||
    !sbdStatus ||
    !results ||
    !status ||
    !profileStatus ||
    !(targetSelect instanceof HTMLSelectElement) ||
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
  // Chad = top 1 % en HYROX, en force (multiples du poids de corps) et en course.
  const RANK_KEYS = ["or", "elite", "champion", "chad"];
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

  // ---------- Intensification selon le rang visé ----------
  // Une valeur par semaine (S1 à S8). S4 et S8 sont allégées.
  const LEVELS = {
    or: {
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
  function syncProfileControls() {
    const profile = raceData.getSnapshot().profile;
    for (const [key, input] of Object.entries(profileInputs)) input.value = profile[key];
    const mixedOption = profileInputs.gender.querySelector('option[value="mixed"]');
    if (!mixedOption) throw new Error("L’option Doubles Mixte est manquante.");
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
    if (resetMixedCategory) nextProfile.gender = "men";
    try {
      raceData.updateProfile(nextProfile);
      syncProfileControls();
      profileStatus.textContent = resetMixedCategory
        ? "La catégorie Mixte est réservée aux Doubles; Homme a été sélectionné pour le format Solo."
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
      return { lifts, conservative: false, swaps: [], weight: null, sex: null };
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
      swaps,
      weight: saved ? profile.weight : null,
      sex: saved ? profile.sex : null,
    };
  }

  // ---------- Rang visé ----------
  function readTargetChoice() {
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

  function resolveTarget(totalSeconds) {
    const reached = currentRank(totalSeconds);
    const choice = readTargetChoice();
    [...targetSelect.options].forEach((option) => {
      const rank = RANKS.find((r) => r.key === option.value);
      option.disabled = Boolean(rank && totalSeconds <= rank.seconds);
      if (rank) option.textContent = `${rank.name} · ${rankTimeLabel(rank.seconds)}${option.disabled ? " (atteint)" : ""}`;
    });
    let rank = RANKS.find((r) => r.key === choice && totalSeconds > r.seconds);
    if (!rank) rank = RANKS.find((r) => totalSeconds > r.seconds);
    targetSelect.value = rank && choice !== "auto" && rank.key === choice ? choice : "auto";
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
    const runs = analysis.runs.reduce((sum, run) => sum + run.seconds, 0);
    const rox = analysis.roxzoneSeconds;
    const penalty = analysis.penaltySeconds;
    const entered = Object.fromEntries(analysis.stations.map((s) => [s.key, s.seconds]));
    const enteredSum = Object.values(entered).reduce((a, b) => a + b, 0);
    const complete = analysis.stationTimesComplete;
    const total = complete ? runs + rox + penalty + enteredSum : performance.hyroxSeconds || runs + rox + penalty + enteredSum;
    const stations = {};
    const estimated = [];
    const missing = STATION_KEYS.filter((key) => !Number.isInteger(entered[key]));
    const share = stationShare(total).stations;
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
    return { runs, rox, penalty, stations, estimated, total, fromSplits: complete };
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
    addRow("runs", "Course · 8 × 1 km", current.runs, runNote);
    STATION_KEYS.forEach((key) => addRow(key, STATIONS[key].name, current.stations[key], "", current.estimated.includes(key)));
    addRow("rox", "Roxzone (transitions)", current.rox, "");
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
    const athlete = getAthlete();
    const analysis = raceData.analyze();
    const raceProfile = raceData.getSnapshot().profile;
    const sex = raceProfile.gender === "women" ? "femme" : raceProfile.gender === "men" ? "homme" : athlete.sex === "femme" ? "femme" : "homme";
    loadRanks(sex);
    const current = currentSplits(analysis, performance);
    const target = resolveTarget(current.total);
    const strengthRank = rankTables.strength.find((rank) => rank.key === target.rank.key);
    const runningRank = rankTables.running.find((rank) => rank.key === target.rank.key);
    const level = LEVELS[target.rank.key];
    const targets = targetSplits(current, target.seconds);
    // Plus de 8 % à gagner : le bloc vise (−6 %) une étape intermédiaire réaliste,
    // les séances utilisent ces temps ; le tableau garde la cible du rang.
    const farAway = (current.total - target.seconds) / current.total > 0.08;
    const blockSeconds = farAway ? Math.round(current.total * 0.94) : target.seconds;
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
    const runGap = gaps.find((gap) => gap.key === "runs");
    const roxGap = gaps.find((gap) => gap.key === "rox");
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
    const reachedLabel = target.reached ? `rang actuel ${target.reached.name}` : "rang actuel Argent (finisher)";
    heading.append(
      textElement("h3", "", `Objectif ${target.rank.name}${target.beyond ? " +" : ""} · ${clock(target.seconds)} · 8 semaines`),
      textElement(
        "p",
        "",
        `Chrono de départ ${clock(current.total)} (${current.fromSplits ? "somme de tes splits" : "chrono du Dashboard"}), ${reachedLabel}. Il faut gagner ${clock(Math.max(0, current.total - target.seconds))}. Niveau d'exigence ${target.rank.name} : ${level.sessions} séances par semaine, intensité RPE ${level.rpe}.`,
      ),
    );
    const diagnosis = [];
    diagnosis.push(
      current.estimated.length === STATION_KEYS.length
        ? "Aucun temps de station saisi : saisis-les dans « Analyse de mes temps » pour que le programme cible tes lacunes. En attendant, le travail de station est équilibré."
        : stationGaps.length
        ? `Lacunes en station : ${stationGaps.map((g) => `${STATIONS[g.key].name} (+${Math.round(g.percent)} %)`).join(", ")}. Elles reçoivent le travail ciblé de la semaine.`
        : "Aucune station ne s'écarte nettement de sa cible : le travail de station reste équilibré.",
    );
    if (runGap && runGap.percent >= 5) diagnosis.push(`Course : ${pace(current.runs / analysis.runs.length)} en moyenne pour ${pace(targetRunPace)} visé, c'est un axe prioritaire.`);
    if (roxGap && roxGap.percent >= 10) diagnosis.push(`Roxzone : ${clock(current.rox)} pour ${clock(targets.rox)} visé ; travaille les transitions.`);
    if (current.penalty > 0) diagnosis.push(`Pénalités : ${current.penalty} s à faire disparaître (amplitude des burpees, wall balls validés).`);
    if (block) {
      diagnosis.unshift(`Écart de ${Math.round(((current.total - target.seconds) / current.total) * 100)} % : le rang ${target.rank.name} demande plusieurs blocs. Celui-ci vise ${clock(blockSeconds)} (−6 %) : les séances utilisent ces temps intermédiaires (colonne « Ce bloc »), refais le calcul après ta prochaine course.`);
    }
    heading.append(textElement("p", "hyrox-race-insight", diagnosis.join(" ")));

    const runRef = `Repère course ${target.rank.name} : 5 km ≤ ${runningRank.fiveKm}, 10 km ≤ ${runningRank.tenKm}.`;
    const engine = runningLimiter
      ? `Ton 10 km (${clock(performance.tenKmSeconds)}, soit ${pace(tenKmPace)}) ne suffit pas pour l'allure HYROX visée (${pace(targetRunPace)}) : vise environ ${clock(neededTenKm)} sur 10 km. ${runRef} Le volume de course est augmenté.`
      : `Ton 10 km (${clock(performance.tenKmSeconds)}) laisse une marge suffisante sur l'allure HYROX visée (${pace(targetRunPace)}). ${runRef} La course sert surtout à tenir l'allure sous fatigue.`;
    const strength = !hasSbd
      ? "Enregistre squat, développé couché et soulevé de terre dans le Dashboard pour adapter les charges."
      : !bodyweight
        ? "Renseigne ton poids dans le Dashboard pour comparer ton squat et ton développé couché aux exigences du rang."
        : `Squat ${formatWeight(performance.squatMax)} kg (${squatRatio.toFixed(2).replace(".", ",")} × poids de corps, repère ${target.rank.name} : ×${String(needSquat).replace(".", ",")}) — ${squatLimiter ? "à renforcer : traîneaux et fentes en version lourde" : "suffisant : traîneaux et fentes au rythme de course"}. Développé couché ${formatWeight(performance.benchMax)} kg (${benchRatio.toFixed(2).replace(".", ",")} ×, repère ×${String(needBench).replace(".", ",")}) — ${benchLimiter ? "à renforcer pour les burpees et wall balls" : "suffisant, entretenu"}.`;
    heading.append(textElement("p", "hyrox-race-insight", `${engine} ${strength}`));
    if (athlete.swaps.length) heading.append(textElement("p", "hyrox-race-insight", `Force adaptée à ton profil : ${athlete.swaps.join(" ; ")}.`));
    results.append(heading);

    // ----- Temps cibles -----
    const targetsBlock = document.createElement("div");
    targetsBlock.className = "hyrox-targets";
    targetsBlock.append(textElement("h4", "", `Temps cibles pour le rang ${target.rank.name}`));
    targetsBlock.append(targetTable(current, targets, block, analysis));
    const notes = [
      "Les segments déjà plus rapides que la référence gardent ton temps ; le gain est demandé là où l'écart est le plus grand.",
    ];
    if (current.estimated.length) notes.push(`* Temps estimé : saisis ${current.estimated.map((k) => STATIONS[k].name).join(", ")} dans « Analyse de mes temps » pour des cibles exactes.`);
    if (raceWeights) notes.push(`Poids de course ${raceProfile.division === "pro" ? "Pro" : "Open"} ${weightsKey.endsWith("women") ? "Femme" : "Homme"} : traîneau poussé ${raceWeights.sledPush}, tiré ${raceWeights.sledPull}, farmers ${raceWeights.farmersCarry}, sac ${raceWeights.sandbagLunges}, wall ball ${raceWeights.wallBalls} (vérifie le règlement de ton épreuve).`);
    targetsBlock.append(textElement("p", "field-hint", notes.join(" ")));
    results.append(targetsBlock);

    // ----- Prescriptions -----
    const cap = (percentage) => (athlete.conservative ? Math.min(percentage, 70) : percentage);
    const load = (oneRepMax, percentage) => Math.round((oneRepMax * (cap(percentage) / 100)) / 2.5) * 2.5;
    const liftText = (key, label, sets, reps, oneRepMax, percentage) => {
      const lift = athlete.lifts[key];
      if (lift.substitute) return `${lift.name} ${sets} × 8–10 à RPE 7`;
      return hasSbd
        ? `${label} ${sets} × ${reps} à ${formatWeight(cap(percentage))} % (≈ ${formatWeight(load(oneRepMax, percentage))} kg)`
        : `${label} ${sets} × ${Math.max(reps, 8)} à RPE 6`;
    };
    const paceFor = (kind) =>
      kind === "easy" ? `${pace(easyPace[0])}–${pace(easyPace[1])}`
        : kind === "fiveKm" ? pace(fiveKmPace)
          : kind === "tenKm" ? pace(tenKmPace)
            : pace(planRunPace);
    const weightFor = (key) => (raceWeights && raceWeights[key] ? raceWeights[key] : "poids de course");
    const heavy = (key) => {
      const base = weightFor(key);
      const extra = level.overload + (squatLimiter ? 10 : 0);
      return extra ? `${base} + ${extra} %` : base;
    };

    // Bloc ciblé pour une station (fractions de la distance de course).
    function stationDrill(key, sets, deload) {
      const st = STATIONS[key];
      const split = clock((plan[key] / 4) * 0.95);
      const n = deload ? Math.max(1, Math.ceil(sets / 2)) : sets;
      switch (key) {
        case "sledPush":
        case "sledPull":
          return squatLimiter && !deload
            ? `${st.name} : ${n} × ${st.quarter} lourd (${heavy(key)}), récupération 90 s, puis 2 × ${st.quarter} au poids de course en ${split}`
            : `${st.name} : ${n} × ${st.quarter} au poids de course (${weightFor(key)}) en ${split} chacun, récupération 60 s`;
        case "sandbagLunges":
          return `${st.name} : ${n} × ${st.quarter} avec ${squatLimiter && !deload ? heavy(key) : weightFor(key)} en ${split}, récupération 60 s`;
        case "farmersCarry":
          return `${st.name} : ${n} × ${st.quarter} avec ${weightFor(key)} en ${split}, sans poser`;
        case "wallBalls":
          return `${st.name} : ${n} × ${st.quarter} (${weightFor(key)}) en ${split}, récupération 45 s${benchLimiter ? ", puis 3 × 10 pompes" : ""}`;
        case "burpees":
          return `${st.name} : ${n} × ${st.quarter} en ${split}, amplitude validée${benchLimiter ? ", puis 3 × 8 pompes lestées ou strictes" : ""}`;
        default:
          return `${st.name} : ${n} × ${st.quarter} en ${split} (allure de course ${clock(plan[key] / 2)}/500 m), récupération 1 min`;
      }
    }

    const priorityOrder = [...stationGaps.map((g) => g.key), ...STATION_KEYS.filter((k) => !stationGaps.some((g) => g.key === k))];

    function hybridSession(weekIndex, week) {
      if (weekIndex === 6) {
        const n = level.simulation.runs;
        const order = STATION_KEYS.slice(0, n);
        return `${level.simulation.label[0].toUpperCase()}${level.simulation.label.slice(1)} : ${n} × (1 km à ${pace(planRunPace)} + station complète) dans l'ordre de course. Splits visés : ${order.map((k) => `${STATIONS[k].name} ${clock(plan[k])}`).join(", ")}. Roxzone rapide, note tes temps.`;
      }
      const rounds = level.hybridRounds[weekIndex];
      const picks = Array.from({ length: rounds }, (_, i) => priorityOrder[i % Math.max(3, Math.min(priorityOrder.length, rounds))]);
      const runPace = week.deload ? `allure facile ${paceFor("easy")}` : `${pace(planRunPace)}`;
      return `${rounds} tours : 1 km à ${runPace} puis ${picks.map((k) => `${STATIONS[k].half} de ${STATIONS[k].name} (${clock(plan[k] / 2)})`).join(" ; ")}. Enchaîne sans pause, transitions rapides.`;
    }

    function strengthSession(weekIndex, week) {
      const [sets, reps, pct] = week.squat;
      const squatSets = squatLimiter && !week.deload ? sets + 1 : sets;
      const squatPct = squatLimiter && !week.deload ? pct + 2.5 : pct;
      const benchSets = benchLimiter && !week.deload ? 4 : 3;
      const benchReps = benchLimiter ? 6 : 5;
      const lifts = [
        liftText("squat", "Squat", squatSets, reps, performance.squatMax, squatPct),
        liftText("bench", "développé couché", benchSets, benchReps, performance.benchMax, week.bench + (benchLimiter ? 0 : 2.5)),
        liftText("deadlift", "soulevé de terre", 3, 5, performance.deadliftMax, week.bench),
      ];
      const extras = [];
      if (squatLimiter) extras.push("fentes bulgares 3 × 8 par jambe");
      else extras.push("step-ups lestés 3 × 10 par jambe, rythme rapide");
      if (benchLimiter) extras.push("pompes 3 × max − 2");
      extras.push("gainage 3 séries");
      return `${lifts.join(", ")}. Puis ${extras.join(", ")}. Garde 2 répétitions en réserve.${hasSbd ? "" : " Enregistre tes 1RM pour des charges précises."}`;
    }

    function runSession(weekIndex, week) {
      let reps = level.intervalReps[weekIndex] + (runningLimiter && !week.deload ? 1 : 0);
      if (week.pace === "fiveKm") reps = Math.min(reps, level.sessions + 2);
      const rest = week.interval >= 1000 ? "2 min" : week.interval >= 800 ? "90 s" : "200 m trottinés";
      return `${reps} × ${week.interval} m à ${week.pace === "target" ? `allure HYROX visée ${paceFor("target")}` : week.pace === "easy" ? `allure facile ${paceFor("easy")}` : week.pace === "fiveKm" ? `allure 5 km ${paceFor("fiveKm")}` : `allure 10 km ${paceFor("tenKm")}`}, récupération ${rest}. Échauffement 15 min, retour au calme 10 min.`;
    }

    function longRun(weekIndex, week) {
      const minutes = level.longRun[weekIndex] + (runningLimiter && !week.deload ? 10 : 0);
      return `${minutes} min faciles à ${paceFor("easy")}${!week.deload ? ", puis 6 × 20 s d'accélération" : ""}.`;
    }

    function gapSession(weekIndex, week) {
      const sets = level.gapSets[weekIndex];
      const drills = stationGaps.length ? stationGaps.map((g) => stationDrill(g.key, sets, week.deload)) : priorityOrder.slice(0, 2).map((k) => stationDrill(k, sets, week.deload));
      const extras = [];
      if (roxGap && roxGap.percent >= 10) extras.push("transitions : 6 × (sortie de station → 100 m → entrée de station) au rythme de course");
      if (current.penalty > 0) extras.push("normes : 2 × 10 burpees broad jumps et 2 × 15 wall balls filmés pour vérifier l'amplitude");
      return `${drills.join(" ; ")}${extras.length ? ` ; ${extras.join(" ; ")}` : ""}.`;
    }

    // ----- Semaines -----
    const weekGrid = document.createElement("div");
    weekGrid.className = "sbd-week-grid";
    WEEKS.forEach((week, index) => {
      const card = document.createElement("article");
      card.className = `sbd-week-card${week.deload ? " is-deload" : ""}`;
      const sessions = [
        ["Force", "Squat · développé couché", strengthSession(index, week)],
        ["Course", "Qualité", runSession(index, week)],
        ["HYROX", index === 6 ? "Simulation" : "Course + lacunes", hybridSession(index, week)],
        ["Endurance", "Facile", longRun(index, week)],
      ];
      if (level.sessions >= 5) sessions.push(["Lacunes", "Stations ciblées", gapSession(index, week)]);
      else sessions[0][2] += ` En fin de séance : ${gapSession(index, week)}`;
      if (level.sessions >= 6)
        sessions.push(["Course", "Allure HYROX", week.deload ? `30 min faciles à ${paceFor("easy")}.` : `${3 + Math.floor(index / 3)} × 2 km à ${paceFor("target")}, récupération 2 min, avec 15 wall balls entre les répétitions.`]);
      card.append(
        textElement("p", "eyebrow", `SEMAINE ${index + 1}`),
        textElement("h4", "", week.phase),
        textElement("p", "sbd-week-meta", `${sessions.length} séances · ${week.deload ? "volume réduit, garde de la fraîcheur" : `intensité RPE ${level.rpe}, au moins un jour facile entre deux séances dures`}.`),
      );
      const tableWrap = document.createElement("div");
      tableWrap.className = "sbd-table-wrap";
      const table = document.createElement("table");
      table.className = "sbd-program-table hyrox-program-table";
      table.setAttribute("aria-label", `Programme HYROX semaine ${index + 1}`);
      const head = document.createElement("thead");
      const headerRow = document.createElement("tr");
      ["Séance", "Focus", "Programme"].forEach((label) => {
        const cell = textElement("th", "", label);
        cell.scope = "col";
        headerRow.append(cell);
      });
      head.append(headerRow);
      const body = document.createElement("tbody");
      sessions.forEach(([name, focus, text], n) => {
        const row = document.createElement("tr");
        [`Séance ${n + 1} · ${name}`, focus, text].forEach((value, cellIndex) => {
          const cell = textElement("td", "", value);
          cell.dataset.label = ["Séance", "Focus", "Programme"][cellIndex];
          row.append(cell);
        });
        body.append(row);
      });
      table.append(head, body);
      tableWrap.append(table);
      card.append(tableWrap);
      weekGrid.append(card);
    });
    results.append(weekGrid);
    window.LuxaProgramWeekPicker.enhance(weekGrid);
  }

  // ---------- Données de performance ----------
  function getDisplayedRunPerformance() {
    return { fiveKm: fiveKmElement.textContent.trim(), tenKm: tenKmElement.textContent.trim(), hasSavedSbd: false };
  }
  function readPerformanceData(serialized) {
    const stored = serialized === undefined ? window.localStorage.getItem(STORAGE_KEY) : serialized;
    if (stored === null) {
      return { ...(window.luxaFitPerformance?.getDefaults() ?? getDisplayedRunPerformance()), hasSavedSbd: false };
    }
    return { ...JSON.parse(stored), hasSavedSbd: true };
  }

  function updatePerformance(data, saved = data.hasSavedSbd === true) {
    const fiveKmSeconds = parseClock(data.fiveKm);
    const tenKmSeconds = parseClock(data.tenKm);
    if (!fiveKmSeconds || !tenKmSeconds) {
      setStatus("Les chronos 5 km et 10 km du Dashboard doivent être valides pour calculer les allures.", "error");
      return false;
    }
    const sbd = { benchMax: Number(data.bench), squatMax: Number(data.squat), deadliftMax: Number(data.deadlift) };
    const hasSavedSbd = saved && Object.values(sbd).every((value) => Number.isFinite(value) && value >= 0.5 && value <= 1000);
    fiveKmElement.textContent = data.fiveKm;
    tenKmElement.textContent = data.tenKm;
    benchElement.textContent = hasSavedSbd ? formatWeight(sbd.benchMax) : "—";
    squatMaxElement.textContent = hasSavedSbd ? formatWeight(sbd.squatMax) : "—";
    deadliftElement.textContent = hasSavedSbd ? formatWeight(sbd.deadliftMax) : "—";
    sbdStatus.textContent = hasSavedSbd
      ? "Repères SBD enregistrés : les charges et les priorités de force s’adaptent à ton squat et à ton développé couché."
      : "Enregistre tes repères SBD dans le Dashboard pour calculer les charges; le programme utilise des variantes à RPE en attendant.";
    currentPerformance = { fiveKmSeconds, tenKmSeconds, hyroxSeconds: parseClock(data.hyrox), hasSavedSbd, ...sbd };
    renderProgram(currentPerformance);
    return true;
  }

  let initialData;
  let performanceLoadWarning = "";
  try {
    initialData = readPerformanceData();
  } catch (error) {
    console.error("Impossible de lire les repères du Dashboard.", error);
    initialData = { ...(window.luxaFitPerformance?.getDefaults() ?? getDisplayedRunPerformance()), hasSavedSbd: false };
    performanceLoadWarning = "Les données enregistrées sont illisibles; les chronos par défaut sont utilisés, sans charges SBD.";
  }
  targetSelect.value = readTargetChoice();
  if (!updatePerformance(initialData)) {
    throw new Error("Les chronos de course du Dashboard ne sont pas valides.");
  }
  syncProfileControls();
  Object.values(profileInputs).forEach((input) => input.addEventListener("change", handleProfileChange));
  targetSelect.addEventListener("change", () => {
    try {
      window.localStorage.setItem(TARGET_KEY, targetSelect.value);
    } catch {
      /* choix gardé pour cette visite seulement */
    }
    renderProgram(currentPerformance);
    setStatus("Programme recalculé pour le rang visé.", "success");
  });

  setStatus(
    performanceLoadWarning || "Programme personnalisé selon tes splits, ton rang visé, ta force et tes chronos de course.",
    performanceLoadWarning ? "error" : "success",
  );

  window.addEventListener("luxafit:performancechange", (event) => {
    if (updatePerformance(event.detail, true)) setStatus("Programme actualisé avec tes nouvelles performances.", "success");
  });
  // Splits modifiés sur cette page (section « Analyse de mes temps »).
  window.addEventListener("luxafit:hyroxchange", () => {
    renderProgram(currentPerformance);
    setStatus("Programme recalculé avec tes nouveaux splits.", "success");
  });
  window.addEventListener("storage", (event) => {
    if (event.key === raceData.storageKey) {
      try {
        raceData.reload();
        syncProfileControls();
        renderProgram(currentPerformance);
        setStatus("Programme actualisé depuis les temps et le profil HYROX du Dashboard.", "success");
      } catch (error) {
        console.error("Impossible de lire les temps HYROX du Dashboard.", error);
        setStatus("Impossible de lire les temps HYROX du Dashboard.", "error");
      }
      return;
    }
    if (event.key === TARGET_KEY) {
      targetSelect.value = readTargetChoice();
      renderProgram(currentPerformance);
      return;
    }
    if (event.key !== STORAGE_KEY) return;
    try {
      const data = readPerformanceData(event.newValue);
      if (updatePerformance(data)) setStatus("Programme actualisé avec tes performances enregistrées.", "success");
    } catch (error) {
      console.error("Impossible de lire les repères du Dashboard.", error);
      setStatus("Impossible de lire les repères du Dashboard.", "error");
    }
  });
})();
