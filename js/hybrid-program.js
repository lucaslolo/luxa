// Programme Hybride : course le matin, salle le soir, jusqu'à une course
// HYROX datée. Le plus exigeant des programmes LUXA FIT.
// 1. Point de départ : chronos 5 km / 10 km (VDOT, allures Daniels), 1RM
//    squat / développé couché / soulevé de terre et chrono HYROX du Dashboard.
// 2. Objectif (partagé avec le Dashboard) : date de course, temps HYROX visé,
//    distance et chrono de course visés.
// 3. « Jours durs durs, jours faciles faciles » : les séances dures du matin
//    et du soir sont groupées le même jour (lundi, mercredi, vendredi).
// 4. Chaque séance validée adapte la suite : allures, charges, temps de
//    station et tours hybrides (journal js/training-log.js, programme "hybrid").
(() => {
  const results = document.getElementById("hybrid-program-results");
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
  const PERFORMANCE_KEY = "luxa-fit-performance-v1";
  let viewedWeek = null;
  // Vrai pendant l'enregistrement du questionnaire (voir validateButton).
  let validating = false;
  // Plan affiché (identifiant des séances validées).
  let currentPlan = null;

  if (
    !results ||
    !status ||
    !(divisionInput instanceof HTMLSelectElement) ||
    !(genderInput instanceof HTMLSelectElement) ||
    !(hyroxTimeInput instanceof HTMLInputElement) ||
    !(distanceInput instanceof HTMLSelectElement) ||
    !(runTimeInput instanceof HTMLInputElement) ||
    !(dateInput instanceof HTMLInputElement) ||
    !(validateButton instanceof HTMLButtonElement)
  ) {
    throw new Error("Le programme Hybride nécessite son questionnaire, son statut et sa zone de résultats.");
  }
  if (!Log || !Tracker || !Goals || !Science || !raceData || !window.LuxaProgramLock) {
    throw new Error(
      "Le programme Hybride nécessite le journal, la validation des séances, les objectifs, les allures et les splits HYROX.",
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
  function planTemplates(count) {
    const total = Math.max(3, count);
    return Array.from({ length: total }, (_, index) => {
      if (index === total - 1) return 7;
      if (index === total - 2) return 6;
      const within = index % 4;
      if (within === 3) return 3;
      return index < 4 ? within : [4, 5, 5][within];
    });
  }
  const weekKind = (template) => (template === 3 ? "deload" : template === 6 ? "simulation" : template === 7 ? "taper" : "build");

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
    return `Enregistre ${list} dans le Dashboard pour générer ton programme Hybride : il part de tes données, jamais de valeurs par défaut.`;
  }

  function readProfile() {
    const Profile = window.LuxaAthleteProfile;
    if (!Profile) return { saved: false, sex: null, conservative: false };
    const { profile, saved } = Profile.load();
    return { saved, sex: saved ? profile.sex : null, conservative: saved ? Boolean(Profile.flags(profile).conservative) : false };
  }

  // Réglages du programme validé : division et catégorie (poids de course).
  function normalizeSettings(settings) {
    const division = settings?.division === "pro" ? "pro" : "open";
    const gender = settings?.gender === "women" || settings?.gender === "femme" ? "women" : "men";
    return { division, gender };
  }

  // ---------- Rendu ----------
  const DAY_NAMES = ["Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi"];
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
    rows.forEach((rowData) => {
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
      body.append(row);
    });
    table.append(head, body);
    wrap.append(table);
    return wrap;
  }

  // Bandeau de faisabilité (même analyse que le Dashboard).
  function renderAssessment(goal, assessment, schedule) {
    const box = document.createElement("div");
    box.className = `goal-feasibility is-${assessment.verdict}`;
    box.append(
      textElement("p", "eyebrow", "Mon objectif"),
      textElement("p", "goal-verdict", `${assessment.label} · ${Goals.formatDate(goal.date)} · ${schedule.weeks} semaines`),
    );
    const list = document.createElement("ul");
    assessment.messages.forEach((message) => list.append(textElement("li", "", message)));
    box.append(list);
    return box;
  }

  function hidePlan() {
    results.hidden = true;
    results.replaceChildren();
    currentPlan = null;
  }

  // Affiche le plan validé. Renvoie false s'il ne peut pas être calculé.
  function renderProgram() {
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
      setStatus("Objectif Hybride introuvable : abandonne le programme puis refais le questionnaire.", "error");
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
    const athlete = readProfile();
    const schedule = Goals.schedule(goal, 3, 24);
    currentPlan = schedule.plan;
    const adapted = (weekIndex) => weekIndex >= schedule.current;
    const raceDate = Goals.formatDate(goal.date);
    const raceOnSaturday = new Date(`${goal.date}T12:00:00`).getDay() === 6;

    // ----- Allures : VDOT actuel, +1 point toutes les 3 semaines, plafonné -----
    const planTarget = assessment.hyrox.planTarget;
    const vdotNow = Science.vdot(info.meters, known.seconds);
    const vdotGoal = Science.vdot(info.meters, goal.runTime);
    const vdotFor = (weekIndex) => vdotNow + Math.min(Math.max(0, vdotGoal - vdotNow), Math.floor(weekIndex / 3));
    const speed = Log.speedAdjustment("hybrid");
    function pacesFor(weekIndex) {
      const value = vdotFor(weekIndex);
      const daniels = Science.paces(value);
      const factor = adapted(weekIndex) ? speed.factor : 1;
      // Allure HYROX : la moitié du temps visé sur 8 km, jamais plus rapide que le seuil.
      const hyrox = Math.max(daniels.threshold, (planTarget * 0.5) / 8);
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
    const runTrack = (key, label, secondsPerKm, speedLabel) => ({
      key,
      label,
      kind: "run",
      target: { speed: 3600 / secondsPerKm },
      speedLabel,
    });

    // ----- Charges -----
    const liftAdjust = Object.fromEntries(["squat", "bench", "deadlift"].map((key) => [key, Log.strengthAdjustment("hybrid", key)]));
    const LIFT_LABELS = { squat: "Squat", bench: "Développé couché", deadlift: "Soulevé de terre" };
    function liftRow(key, sets, reps, percentage, weekIndex) {
      const label = LIFT_LABELS[key];
      const adjustment = liftAdjust[key];
      const factor = adapted(weekIndex) ? adjustment.factor : 1;
      const pct = athlete.conservative ? Math.min(percentage, 70) : percentage;
      const oneRepMax = Number(savedRecords()[key]);
      const kg = roundTo((oneRepMax * factor * pct) / 100, 2.5);
      return {
        name: label,
        dose: `${sets} × ${reps}`,
        intensity: `${formatWeight(pct)} % · ≈ ${formatWeight(kg)} kg`,
        rest: "2 à 3 min",
        note: adapted(weekIndex) && adjustment.lastFailed ? Tracker.strengthNote(adjustment) : "",
        track: { key, label: `${label} · ${sets} × ${reps} à ${formatWeight(kg)} kg`, kind: "strength", target: { sets, reps, load: kg, rir: 2, tm: oneRepMax * factor } },
      };
    }

    // ----- Stations -----
    const weights = RACE_WEIGHTS[`${settings.division}-${settings.gender}`];
    const splits = targetSplits(planTarget);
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
    // Travail ciblé d'une station : fractions de la distance de course, au
    // temps visé, ajusté à tes temps réels des dernières séances.
    function stationRow(key, sets, weekIndex, rest = "60 s") {
      const station = STATIONS[key];
      const factor = adapted(weekIndex) ? Log.timeAdjustment("hybrid", `station-${key}`).factor : 1;
      const seconds = (splits[key] / 4) * 0.95 * factor;
      return {
        name: station.name,
        dose: `${sets} × ${station.quarter}`,
        intensity: `${weightFor(key)}en ${clock(seconds)}`,
        rest,
        track: {
          key: `station-${key}`,
          label: `${station.name} · ${sets} × ${station.quarter} en ${clock(seconds)}`,
          kind: "time",
          target: { seconds: Math.round(seconds) },
          timeLabel: "Temps moyen par répétition",
        },
      };
    }

    // ----- Séances d'une semaine -----
    const templates = planTemplates(schedule.weeks);
    const buildWeeks = templates.filter((template) => weekKind(template) === "build").length;
    const roundsCap = Log.roundsCap("hybrid", "hybrid-rounds");

    function weekSessions(weekIndex) {
      const kind = weekKind(templates[weekIndex]);
      const buildIndex = templates.slice(0, weekIndex).filter((template) => weekKind(template) === "build").length;
      // Les plans courts (moins de 5 semaines de charge) s'arrêtent sous le pic.
      const step = Math.min(1, buildIndex / Math.max(buildWeeks - 1, 4));
      const range = (min, max) => Math.round(min + (max - min) * step);
      const percent = (min, max) => roundTo(min + (max - min) * step, 2.5) - (kind === "build" || kind === "simulation" ? 0 : 10);
      const p = pacesFor(weekIndex);
      const light = kind === "deload" || kind === "taper";
      // Surcharge des traîneaux : semaines de charge seulement, jamais avec un profil prudent.
      const sledOverload = kind === "build" && !athlete.conservative;
      // Volume du jour : −40 % en semaine allégée, −50 % du lundi au jeudi en affûtage.
      const volume = (value) => Math.max(1, Math.round(value * (kind === "deload" ? 0.6 : kind === "taper" ? 0.5 : 1)));
      const stationSets = volume(range(3, 5));
      const footing = (key, minutes, accelerations) => ({
        title: "Footing facile",
        intro: "Aisance respiratoire : tu dois pouvoir parler.",
        rows: [
          {
            name: "Footing facile",
            dose: `${minutes} min`,
            intensity: easyLabel(p),
            rest: accelerations ? `puis ${accelerations} × 20 s d'accélération` : "—",
            track: runTrack(key, `Footing · ${minutes} min`, (p.easyFast + p.easySlow) / 2, "Vitesse moyenne"),
          },
        ],
      });

      // Lundi : VMA le matin, force jambes le soir (dur).
      const vmaReps = volume(range(5, 8));
      const monday = [
        kind === "deload"
          ? footing("hybrid-recovery-easy", 30, 6)
          : {
              title: kind === "taper" ? "VMA · rappel d'allure" : "VMA",
              intro: "Échauffement 15 min facile, retour au calme 10 min.",
              rows: [
                { name: "Fractions 1000 m", dose: `${vmaReps} × 1000 m`, intensity: `allure VMA ${pace(p.interval)}`, rest: "90 s", track: runTrack("hybrid-vma", `VMA · ${vmaReps} × 1000 m`, p.interval, "Vitesse moyenne sur les fractions") },
              ],
            },
        {
          title: "Force jambes",
          intro: "Échauffement 10 min, puis garde 2 répétitions en réserve sur le squat.",
          rows: [
            liftRow("squat", light ? 3 : 4, light ? 3 : 4, percent(72.5, 85), weekIndex),
            light
              ? { name: "Sled Push", dose: `2 × ${STATIONS.sledPush.quarter}`, intensity: weights.sledPush, rest: "90 s" }
              : { name: sledOverload ? "Sled Push lourd" : "Sled Push", dose: `4 × ${STATIONS.sledPush.quarter}`, intensity: heavySled("sledPush", sledOverload), rest: "2 min" },
            light
              ? { name: "Sled Pull", dose: `2 × ${STATIONS.sledPull.quarter}`, intensity: weights.sledPull, rest: "90 s" }
              : { name: sledOverload ? "Sled Pull lourd" : "Sled Pull", dose: `4 × ${STATIONS.sledPull.quarter}`, intensity: heavySled("sledPull", sledOverload), rest: "2 min" },
          ],
        },
      ];

      // Mardi : footing + accélérations le matin, moteur le soir (modéré).
      const tuesday = [
        footing("hybrid-tuesday-easy", volume(range(45, 65)), 6),
        {
          title: "Moteur",
          intro: "Fractionné sur ergomètres, puis haut du corps.",
          rows: [
            stationRow("skiErg", stationSets, weekIndex),
            stationRow("row", stationSets, weekIndex),
            stationRow("wallBalls", stationSets, weekIndex, "45 s"),
            liftRow("bench", light ? 3 : 4, 5, percent(70, 80), weekIndex),
            { name: "Tractions", dose: `${light ? 2 : 3} séries`, intensity: "Max − 2 répétitions", rest: "90 s" },
          ],
        },
      ];

      // Mercredi : seuil le matin, chaîne postérieure le soir (dur).
      const thresholdReps = volume(range(3, 5));
      const wednesday = [
        {
          title: "Seuil",
          intro: "Échauffement 15 min facile, retour au calme 10 min.",
          rows: [
            { name: "Répétitions 2 km", dose: `${thresholdReps} × 2 km`, intensity: `allure seuil ${pace(p.threshold)}`, rest: "2 min", track: runTrack("hybrid-threshold", `Seuil · ${thresholdReps} × 2 km`, p.threshold, "Vitesse moyenne sur les 2 km") },
          ],
        },
        {
          title: "Chaîne postérieure",
          intro: "Échauffement 10 min, puis garde 2 répétitions en réserve sur le soulevé de terre.",
          rows: [
            liftRow("deadlift", light ? 3 : 4, light ? 3 : 4, percent(70, 82.5), weekIndex),
            stationRow("farmersCarry", stationSets, weekIndex),
            stationRow("sandbagLunges", stationSets, weekIndex),
          ],
        },
      ];

      // Jeudi : footing le matin, lacunes le soir (facile).
      const thursday = [
        footing("hybrid-recovery-easy", volume(range(40, 55)), 0),
        {
          title: "Lacunes",
          intro: `Technique d'abord, puis le temps visé : ${gaps.keys.map((key) => STATIONS[key].name).join(" et ")}.`,
          rows: [
            ...gaps.keys.map((key) => stationRow(key, stationSets, weekIndex)),
            { name: "Gainage", dose: "3 séries", intensity: "45 s", rest: "45 s", track: { key: "hybrid-core", label: "Gainage · 3 séries", kind: "check", target: {} } },
          ],
        },
      ];

      // Vendredi : allure HYROX le matin, tours hybrides le soir (dur).
      let friday;
      if (kind === "taper") {
        friday = [footing("hybrid-recovery-easy", 20, 4)];
        friday[0].title = "Activation";
        friday[0].intro = "Veille de course : quelques accélérations pour garder du tonus, sans fatigue.";
      } else {
        const paceReps = volume(range(5, 8));
        const morning =
          kind === "simulation"
            ? footing("hybrid-recovery-easy", 30, 0)
            : {
                title: "Allure HYROX",
                intro: "Répétitions à l'allure de course, avec des wall balls entre les répétitions.",
                rows: [
                  { name: "Répétitions 1 km", dose: `${paceReps} × 1 km`, intensity: `allure HYROX ${pace(p.hyrox)}`, rest: "15 wall balls", track: runTrack("hybrid-race-pace", `Allure HYROX · ${paceReps} × 1 km`, p.hyrox, "Vitesse moyenne sur les 1 km") },
                ],
              };
        let evening;
        if (kind === "simulation") {
          evening = {
            title: "Simulation",
            intro: "Simulation complète dans l'ordre de course : roxzone rapide, note tes temps.",
            rows: [
              { name: "Simulation", dose: "8 × (1 km + station)", intensity: `course à ${pace(p.hyrox)}`, rest: "Sans pause", track: { key: "hybrid-simulation", label: "Simulation · 8 tours", kind: "rounds", target: { rounds: 8 } } },
              ...STATION_KEYS.map((key) => ({ name: STATIONS[key].name, dose: "Station complète", intensity: `${weightFor(key)}en ${clock(splits[key])}`, rest: "—" })),
            ],
          };
        } else {
          let rounds = volume(range(5, 8));
          if (adapted(weekIndex) && roundsCap !== null && kind === "build") rounds = Math.max(1, Math.min(rounds, roundsCap + 1));
          const picks = [...new Set(Array.from({ length: rounds }, (_, index) => priority[index % priority.length]))];
          evening = {
            title: "Tours hybrides",
            intro: "Enchaîne sans pause, stations dans l'ordre de tes lacunes.",
            rows: [
              { name: "Tours hybrides", dose: `${rounds} × (1 km + station)`, intensity: `1 km à ${pace(p.hyrox)} + station`, rest: "Sans pause", track: { key: "hybrid-rounds", label: `Tours hybrides · ${rounds} tours`, kind: "rounds", target: { rounds } } },
              ...picks.map((key) => ({ name: STATIONS[key].name, dose: STATIONS[key].half, intensity: `${weightFor(key)}en ${clock(splits[key] / 2)}`, rest: "—" })),
            ],
          };
        }
        friday = [morning, evening];
      }

      // Samedi : sortie longue et mobilité (facile) ; jour de course en affûtage.
      let saturday;
      if (kind === "taper") {
        saturday = [
          {
            title: raceOnSaturday ? "Jour de course" : `Jour de course · ${raceDate}`,
            intro: `Course HYROX le ${raceDate}. Pars à ton allure, roxzone rapide, et finis fort.`,
            rows: [
              {
                name: "Course HYROX",
                dose: "8 × (1 km + station)",
                intensity: `objectif ${clock(goal.hyroxTime)}${planTarget !== goal.hyroxTime ? ` · plan ${clock(planTarget)}` : ""} · course à ${pace(p.hyrox)}`,
                rest: "—",
                track: { key: "hybrid-race", label: `Course HYROX · objectif ${clock(goal.hyroxTime)}`, kind: "check", target: {} },
              },
            ],
          },
        ];
      } else {
        const minutes = Math.max(1, Math.round(range(70, 100) * (kind === "deload" ? 0.6 : kind === "simulation" ? 0.7 : 1)));
        const fastFinish = kind === "build";
        saturday = [
          {
            title: "Sortie longue",
            intro: "Endurance fondamentale : tu dois pouvoir parler.",
            rows: [
              {
                name: "Sortie longue",
                dose: `${minutes} min`,
                intensity: fastFinish ? `${easyLabel(p)}, dernières 15 min à allure 10 km ${pace(p.tenKm)}` : easyLabel(p),
                rest: "—",
                track: runTrack("hybrid-long-easy", `Sortie longue · ${minutes} min`, (p.easyFast + p.easySlow) / 2, "Vitesse moyenne"),
              },
            ],
          },
          {
            title: "Mobilité",
            intro: "Récupération active : hanches, chevilles, haut du dos.",
            rows: [
              { name: "Mobilité", dose: "30 min", intensity: "Amplitude confortable", rest: "—", track: { key: "hybrid-mobility", label: "Mobilité · 30 min + gainage", kind: "check", target: {} } },
              { name: "Gainage", dose: "3 séries", intensity: "30 à 45 s", rest: "45 s" },
            ],
          },
        ];
      }
      return { kind, days: [monday, tuesday, wednesday, thursday, friday, saturday] };
    }

    // ----- En-tête -----
    const startPaces = pacesFor(0);
    const heading = document.createElement("div");
    heading.className = "sbd-result-heading";
    heading.append(
      textElement(
        "h3",
        "",
        `Objectif HYROX ${clock(goal.hyroxTime)} et ${info.name} en ${clock(goal.runTime)} · course le ${Goals.formatDate(goal.date)} · ${schedule.weeks} semaines`,
      ),
      textElement(
        "p",
        "",
        `Deux séances par jour, six jours sur sept : course le matin, salle le soir. VDOT ${known.estimated ? "estimé" : "actuel"} ${decimal(vdotNow)}, VDOT de l'objectif ${decimal(vdotGoal)} (+1 point toutes les 3 semaines au plus). Allures de départ : VMA ${pace(startPaces.interval)}, seuil ${pace(startPaces.threshold)}, allure HYROX ${pace(startPaces.hyrox)}, ${easyLabel(startPaces)}.`,
      ),
    );
    const notes = [
      gaps.fromSplits
        ? `Lacunes tirées de tes splits : ${gaps.keys.map((key) => STATIONS[key].name).join(" et ")}.`
        : "Aucun split de station saisi : le travail ciblé porte sur les wall balls et le sled push.",
      `Poids de course ${settings.division === "pro" ? "Pro" : "Open"} ${settings.gender === "women" ? "Femme" : "Homme"} : traîneau poussé ${weights.sledPush}, tiré ${weights.sledPull}, farmers ${weights.farmersCarry}, sac ${weights.sandbagLunges}, wall ball ${weights.wallBalls} (vérifie le règlement de ton épreuve).`,
    ];
    if (athlete.conservative) notes.push("Ton profil demande de la prudence : charges plafonnées à 70 % du 1RM, traîneaux au poids de course.");
    heading.append(textElement("p", "hyrox-race-insight", notes.join(" ")));
    const adaptNotes = [];
    const speedPercent = Math.round((speed.factor - 1) * 100);
    if (speed.samples && speedPercent) adaptNotes.push(`allures ${speedPercent > 0 ? "+" : "−"}${Math.abs(speedPercent)} %`);
    Object.entries(liftAdjust).forEach(([key, adjustment]) => {
      const percent = Math.round((adjustment.factor - 1) * 100);
      if (adjustment.samples && percent) adaptNotes.push(`${LIFT_LABELS[key].toLowerCase()} ${percent > 0 ? "+" : "−"}${Math.abs(percent)} %`);
    });
    if (roundsCap !== null) adaptNotes.push(`tours hybrides plafonnés à ${roundsCap + 1}`);
    if (adaptNotes.length) {
      heading.append(textElement("p", "program-adapt-summary", `Adapté à tes dernières séances validées : ${adaptNotes.join(", ")}, à partir de la semaine ${schedule.current + 1}.`));
    }
    results.append(heading, renderAssessment(goal, assessment, schedule));

    // ----- Semaines -----
    const PHASES = { deload: "Semaine allégée", simulation: "Simulation", taper: "Affûtage · course" };
    const weekGrid = document.createElement("div");
    weekGrid.className = "sbd-week-grid";
    templates.forEach((template, weekIndex) => {
      const week = weekSessions(weekIndex);
      const card = document.createElement("article");
      const light = week.kind === "deload" || week.kind === "taper";
      card.className = `sbd-week-card${light ? " is-deload" : ""}${weekIndex === schedule.current ? " is-current" : ""}`;
      card.append(
        textElement("p", "eyebrow", `Semaine ${weekIndex + 1}${weekIndex === schedule.current ? " · en cours" : ""}`),
        textElement("h4", "", PHASES[week.kind] || (weekIndex === 0 ? "Base" : "Développement")),
        textElement(
          "p",
          "sbd-week-meta",
          week.kind === "taper"
            ? "Volume réduit de moitié, rappels d'allure courts, puis la course."
            : `${week.kind === "deload" ? "Volume réduit de 40 %, charges allégées" : "Lundi, mercredi et vendredi durs ; mardi, jeudi et samedi faciles"} · dimanche repos complet.`,
        ),
      );
      const sessionGrid = document.createElement("div");
      sessionGrid.className = "custom-session-list";
      week.days.forEach((sessions, dayIndex) => {
        const block = document.createElement("section");
        const easyDay = dayIndex === 3 || dayIndex === 5;
        block.className = `custom-session${easyDay && week.kind !== "taper" ? " is-recovery" : ""}`;
        const raceDay = week.kind === "taper" && dayIndex === 5;
        block.append(textElement("h5", "", `Jour ${dayIndex + 1} · ${raceDay && !raceOnSaturday ? "Course" : DAY_NAMES[dayIndex]}`));
        sessions.forEach((session, part) => {
          // Une seule séance (affûtage : activation du vendredi, jour de
          // course) : ni « Matin » ni « Soir ».
          const moment = sessions.length === 1 ? "" : part === 0 ? "matin" : "soir";
          const label = moment ? `${moment === "matin" ? "Matin" : "Soir"} · ${session.title}` : session.title;
          block.append(
            textElement("h6", "", label),
            textElement("p", "custom-session-warmup", session.intro),
            sessionTable(`Hybride semaine ${weekIndex + 1}, jour ${dayIndex + 1}${moment ? `, ${moment}` : ""}`, session.rows),
            Tracker.create({
              program: "hybrid",
              plan: schedule.plan,
              week: weekIndex,
              day: 2 * dayIndex + part,
              title: `Hybride · semaine ${weekIndex + 1} · jour ${dayIndex + 1}${moment ? ` · ${moment}` : ""}`,
              items: session.rows.filter((row) => row.track).map((row) => row.track),
            }),
          );
        });
        sessionGrid.append(block);
      });
      card.append(Tracker.carousel(sessionGrid));
      weekGrid.append(card);
    });
    results.append(weekGrid);
    window.LuxaProgramWeekPicker.enhance(weekGrid, {
      initial: viewedWeek ?? schedule.current,
      onChange: (weekIndex) => {
        viewedWeek = weekIndex;
      },
    });
    results.hidden = false;
    return true;
  }

  // ---------- Questionnaire ----------
  // L'objectif du Dashboard et celui de la page sont le même : il préremplit
  // le questionnaire. Division et catégorie : réglages du programme validé,
  // sinon catégorie déduite du profil.
  function fillForm() {
    dateInput.min = Goals.addDays(Goals.today(), 7);
    dateInput.max = Goals.addDays(Goals.today(), Goals.MAX_DAYS);
    const goal = Goals.load("hybrid");
    hyroxTimeInput.value = goal ? clock(goal.hyroxTime) : "";
    distanceInput.value = goal ? String(goal.distance) : "10";
    runTimeInput.value = goal ? clock(goal.runTime) : "";
    dateInput.value = goal ? goal.date : "";
    const active = Log.activeProgram("hybrid");
    if (active) {
      const settings = normalizeSettings(active.settings);
      divisionInput.value = settings.division;
      genderInput.value = settings.gender;
    } else {
      const { sex } = readProfile();
      if (sex) genderInput.value = sex === "femme" ? "women" : "men";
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
        done: () => !conflictingProgram(),
        get href() {
          return conflictingProgram()?.href;
        },
        action: "Abandonner ce programme",
      },
      { label: "Tes chronos 5 km et 10 km", done: () => hasRunTimes(savedRecords()), href: "dashboard.html#saisie", action: "Enregistrer mes chronos" },
      { label: "Tes 1RM squat, développé couché et soulevé de terre", done: () => hasLifts(savedRecords()), href: "dashboard.html#sbd", action: "Enregistrer mes 1RM" },
      { label: "Ton chrono HYROX", done: () => hasHyrox(savedRecords()), href: "dashboard.html#saisie", action: "Enregistrer mon chrono HYROX" },
      { label: "Ton profil (âge, poids, douleurs)", done: () => readProfile().saved, href: "dashboard.html#profil", action: "Compléter mon profil", optional: true },
    ],
    lastStep: "Choisis ta division et ta catégorie, la date de ta course, ton temps HYROX et ton chrono de course visés, puis valide ton programme.",
    bar: document.querySelector("[data-program-lock]"),
    questionnaire: [document.querySelector("[data-program-questionnaire]")],
    plan: () => currentPlan,
    onAbandon: () => {
      // L'objectif faisait partie du programme abandonné.
      if (Goals.load("hybrid")) Goals.clear("hybrid");
      hidePlan();
      fillForm();
      setStatus("Programme abandonné. Remplis le questionnaire pour créer un nouveau programme.", "info");
    },
  });

  validateButton.addEventListener("click", () => {
    const conflict = conflictingProgram();
    if (conflict) {
      setStatus(`Le programme Hybride remplace les programmes Course et HYROX : abandonne d'abord ${conflict.name}.`, "error");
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
    // Réglages lus avant d'enregistrer : Goals.save et Log.activate émettent
    // luxafit:goalchange et luxafit:trainingchange, ignorés pendant la
    // validation (le questionnaire n'est pas rempli à nouveau depuis le profil
    // et le plan n'est calculé qu'une fois, ci-dessous).
    const settings = { division: divisionInput.value, gender: genderInput.value };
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
      Log.activate("hybrid", settings);
    } finally {
      validating = false;
    }
    lock.render();
    if (!renderProgram()) return;
    setStatus(
      `Programme Hybride validé et enregistré : ${Goals.schedule(goal, 3, 24).weeks} semaines jusqu'à ta course du ${Goals.formatDate(goal.date)}.`,
      "success",
    );
    lock.reveal();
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
    setStatus("Programme chargé depuis ton objectif : il s'ouvre sur ta semaine en cours.", "info");
  } else if (!lock.isActive()) {
    const missing = missingPrerequisites(savedRecords());
    setStatus(
      missing.length ? missingMessage(missing) : "Remplis le questionnaire puis valide ton programme Hybride.",
      "info",
    );
  }
})();
