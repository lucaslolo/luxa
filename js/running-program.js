(() => {
  const STORAGE_KEY = "luxa-fit-performance-v1";
  const results = document.getElementById("running-program-results");
  const status = document.querySelector("[data-running-status]");
  const form = document.querySelector("[data-running-form]");
  const distanceInput = document.querySelector("[data-running-distance]");
  const goalTimeInput = document.querySelector("[data-running-goal-time]");
  const weeklyKmInput = document.querySelector("[data-running-weekly-km]");
  const kmGoalInput = document.querySelector("[data-running-km-goal]");
  const longestRunInput = document.querySelector("[data-running-longest-km]");
  const startInput = document.querySelector("[data-running-start]");
  const goalFields = [...document.querySelectorAll("[data-running-goal-fields]")];
  const easyFields = document.querySelector("[data-running-easy-fields]");
  const dateInput = document.querySelector("[data-running-date]");
  const Log = window.LuxaTrainingLog;
  const Tracker = window.LuxaSessionTracker;
  const Goals = window.LuxaGoals;
  const Rhythm = window.LuxaProgramRhythm;
  const WeeklyKm = window.LuxaWeeklyKm;
  let viewedWeek = null;
  let lastRender = null;

  if (
    !results ||
    !status ||
    !(form instanceof HTMLFormElement) ||
    !(distanceInput instanceof HTMLSelectElement) ||
    !(goalTimeInput instanceof HTMLInputElement) ||
    !(weeklyKmInput instanceof HTMLInputElement) ||
    !(kmGoalInput instanceof HTMLInputElement) ||
    !WeeklyKm ||
    !(longestRunInput instanceof HTMLInputElement) ||
    !(startInput instanceof HTMLSelectElement) ||
    !(easyFields instanceof HTMLFieldSetElement) ||
    !goalFields.length ||
    !Rhythm ||
    !(dateInput instanceof HTMLInputElement)
  ) {
    throw new Error(
      "Le générateur de course nécessite ses réglages, son statut et sa zone de résultats.",
    );
  }

  function setStatus(message, state) {
    status.textContent = message;
    status.dataset.state = state;
  }

  // mm:ss (24:30) ou h:mm:ss (1:52:00, semi et marathon).
  function parseTime(value) {
    if (typeof value !== "string") return null;
    const text = value.trim();
    let total;
    if (/^\d{1,3}:[0-5]\d$/.test(text)) {
      const [minutes, seconds] = text.split(":").map(Number);
      total = minutes * 60 + seconds;
    } else if (/^\d{1,2}:[0-5]\d:[0-5]\d$/.test(text)) {
      const [hours, minutes, seconds] = text.split(":").map(Number);
      total = hours * 3600 + minutes * 60 + seconds;
    } else {
      return null;
    }
    return total > 0 ? total : null;
  }

  // Distances : 5 / 10 / 21 / 42 (valeur de l'objectif) -> clé du record,
  // distance réelle en km et nom.
  const distanceInfo = (distance) => {
    const info = Goals?.RUN_DISTANCES?.[distance];
    return info ? { ...info, km: info.meters / 1000 } : null;
  };
  const isLong = (distance) => distance === 21 || distance === 42;
  const RECORD_KEYS = ["fiveKm", "tenKm", "halfMarathon", "marathon"];
  const RECORD_NAMES = { fiveKm: "5 km", tenKm: "10 km", halfMarathon: "semi", marathon: "marathon" };

  function formatPace(secondsPerKilometer) {
    const rounded = Math.round(secondsPerKilometer);
    const minutes = Math.floor(rounded / 60);
    const seconds = String(rounded % 60).padStart(2, "0");
    return `${minutes}:${seconds}`;
  }

  function formatDuration(seconds) {
    const rounded = Math.round(seconds);
    const hours = Math.floor(rounded / 3600);
    const minutes = Math.floor((rounded % 3600) / 60);
    const remainder = String(rounded % 60).padStart(2, "0");
    return hours
      ? `${hours}:${String(minutes).padStart(2, "0")}:${remainder}`
      : `${minutes}:${remainder}`;
  }

  function formatKm(distance) {
    return `${new Intl.NumberFormat("fr-FR", {
      maximumFractionDigits: 2,
    }).format(Number(distance.toFixed(2)))} km`;
  }

  function formatMeters(distanceKm) {
    return `${Math.round(distanceKm * 1000)} m`;
  }

  function formatSpeed(secondsPerKilometer) {
    return `${(3600 / secondsPerKilometer).toFixed(1).replace(".", ",")} km/h`;
  }

  const floorDistance = (distance) => Math.floor(distance * 10 + 1e-6) / 10;
  function roundDistance(distance) {
    return Math.max(0, Math.round(distance * 10) / 10);
  }

  function createTextElement(tagName, className, text) {
    const element = document.createElement(tagName);
    if (className) element.className = className;
    element.textContent = text;
    return element;
  }

  // Chronos enregistrés et test de 12 minutes : un seul suffit, les autres
  // niveaux sont estimés (LuxaGoals.currentRunTime).
  function readTimes() {
    const times = {};
    for (const key of RECORD_KEYS) {
      const element = document.querySelector(`[data-running-time="${key}"]`);
      if (!(element instanceof HTMLElement)) {
        throw new Error(`Le chrono "${key}" est manquant.`);
      }

      const value = element.dataset.runningValue || element.textContent.trim();
      const seconds = parseTime(value);
      if (seconds) times[key] = seconds;
    }
    const { runTest } = savedRecords();
    if (runTest) times.runTest = runTest;
    if (!Object.keys(times).length) {
      // Rien d'enregistré : on n'invente pas de valeur de départ.
      setStatus("Enregistre un chrono de course dans Mes données pour générer ton plan.", "info");
      return null;
    }
    return times;
  }

  function updateTimes(data) {
    const values = Object.fromEntries(RECORD_KEYS.map((key) => [key, parseTime(data?.[key]) ? data[key].trim() : ""]));

    Object.entries(values).forEach(([key, value]) => {
      const element = document.querySelector(`[data-running-time="${key}"]`);
      if (!(element instanceof HTMLElement)) {
        throw new Error(`Le chrono "${key}" est manquant.`);
      }
      if (value) {
        element.dataset.runningValue = value;
        element.textContent = value;
      } else {
        delete element.dataset.runningValue;
        element.textContent = "—";
      }
    });

    // Le plan validé suit tes nouveaux chronos. « En douceur » n'en utilise aucun.
    const active = Log.activeProgram("running");
    if (active && !Rhythm.read(active).easy) showSavedPlan("Plan actualisé avec tes nouveaux chronos.");
  }

  function splitDistance(totalKm, weights) {
    let allocated = 0;
    return weights.map((weight, index) => {
      if (index === weights.length - 1) {
        return roundDistance(totalKm - allocated);
      }
      const distance = roundDistance(totalKm * weight);
      allocated += distance;
      return distance;
    });
  }

  // Profil du Dashboard : récupération plus fréquente et volume plus prudent si besoin.
  function getProfileFlags() {
    const Profile = window.LuxaAthleteProfile;
    if (!Profile) return {};
    const { profile, saved } = Profile.load();
    return saved ? Profile.flags(profile) : {};
  }

  // Volume selon le rang Course du membre, figé à la validation.
  //   growth : plafond du volume, en multiple du volume de départ
  //   reps : répétitions en plus ou en moins au départ et au maximum
  //   tempo : deuxième séance rapide de la semaine (5 sorties)
  //   threshold : minutes au seuil par séance, au plus
  const RANK_VOLUME = {
    bronze: { growth: 1.3, reps: [-1, -3], tempo: false, threshold: 20 },
    argent: { growth: 1.4, reps: [0, -2], tempo: false, threshold: 20 },
    or: { growth: 1.5, reps: [0, 0], tempo: true, threshold: 25 },
    elite: { growth: 1.6, reps: [1, 1], tempo: true, threshold: 30 },
    champion: { growth: 1.7, reps: [1, 2], tempo: true, threshold: 30 },
    chad: { growth: 1.8, reps: [2, 4], tempo: true, threshold: 30 },
  };
  // Programme validé sans rang (avant cette règle) : volume non plafonné.
  const DEFAULT_VOLUME = { growth: Infinity, reps: [0, 0], tempo: true, threshold: 30 };
  // Durée d'une séance, en minutes au plus (échauffement et retour au calme
  // compris). Le test final et la course n'ont pas de plafond.
  const MAX_MINUTES = { easy: 75, tuneup: 75, quality: 90, tempo: 90 };
  const MAX_LONG_MINUTES = { 5: 120, 10: 120, 21: 150, 42: 180 };
  // Volume toujours atteignable (km par semaine), pour préparer la distance.
  const VOLUME_FLOOR = { 5: 20, 10: 28, 21: 40, 42: 55 };
  // Programme validé et départ du plan, lus une fois par rendu. Le rang d'une
  // semaine peut changer en cours de plan (LuxaTrainingLog.rankAt).
  let activePlan = { active: null, plan: "", start: null };
  const savedRank = (weekIndex) => {
    const rank = activePlan.start ? Log.rankAt(activePlan.active, Log.addDaysISO(activePlan.start, 7 * weekIndex)) : activePlan.active?.settings.rank;
    return Object.prototype.hasOwnProperty.call(RANK_VOLUME, rank) ? rank : null;
  };
  const volumeLevel = (weekIndex) => {
    const choice = Rhythm.read(activePlan.active);
    const rank = savedRank(weekIndex);
    return RANK_VOLUME[choice.chosen ? Rhythm.rankFor(choice, rank) : rank] ?? DEFAULT_VOLUME;
  };
  // Version du calcul, enregistrée à la validation : un programme d'avant la
  // révision fondée sur les études (README « Sources ») garde son plan.
  // Calcul 3 (README « Version 3 des plans ») : pas de séance rapide avec un
  // problème cardiaque déclaré dans le profil.
  // Calcul 4 (README « Semaine de récupération ») : semaine allégée et dernière
  // semaine (course comprise) à 60 % des kilomètres de la semaine de charge.
  // Calcul 5 (README « Choix d'entraînement ») : la sortie longue reste la plus
  // longue séance, séance au seuil une semaine sur deux à 4 séances (5 et 10 km),
  // moins de fractions à l'affûtage.
  const ENGINE = "running-5";
  const RECOVERY_ENGINES = ["running-4", ENGINE];
  const REVISED_ENGINES = ["running-3", ...RECOVERY_ENGINES];
  const planEngine = () => Log.configOf("running", activePlan.active).engine;
  const modern = () => ["running-2", ...REVISED_ENGINES].includes(planEngine());
  const calm = () => REVISED_ENGINES.includes(planEngine()) && Boolean(getProfileFlags().cardio);
  const recoveryVolume = () => (RECOVERY_ENGINES.includes(planEngine()) ? window.LuxaProgramCoach.RECOVERY_VOLUME : null);
  const refined = () => planEngine() === ENGINE;
  const isLightWeek = (weekIndex) => Log.isLight(activePlan.active, activePlan.plan, weekIndex);

  // Hausse au plus avec un objectif de kilomètres : 13 %, ou les 3 % habituels
  // avec un problème cardiaque ou un profil sans impact.
  const goalGrowth = () => {
    const flags = getProfileFlags();
    return flags.lowImpact || flags.cardio ? 1.03 : WeeklyKm.GOAL_GROWTH.usual;
  };

  // `distancesFor(semaine)` : distances de ses séances une fois plafonnées. Le
  // volume réellement tenu sert de base aux semaines allégées et à l'affûtage.
  function getWeeklyVolumes(startKm, distanceKm, frequency, numberOfWeeks, distance, distancesFor) {
    const flags = getProfileFlags();
    const deloadEvery = flags.senior ? 3 : 4;
    const growth = flags.lowImpact || flags.cardio ? 1.03 : 1.05;
    const volumes = [];
    let peakVolume = startKm;
    let heldVolume = startKm;
    let heldLongKm = 0;
    const isFinalWeek = (index) => index === numberOfWeeks - 1;
    // Marathon : deux semaines d'affûtage (l'avant-dernière à 75 %). Calcul
    // 2 : aussi sur 10 km et semi, à partir de 8 semaines.
    const isTaperWeek = (index) => index === numberOfWeeks - 2 && ((distance === 42 && numberOfWeeks >= 6) || (modern() && distance >= 10 && numberOfWeeks >= 8));
    const isDeloadWeek = (index) => !isFinalWeek(index) && !isTaperWeek(index) && (index + 1) % deloadEvery === 0;
    // Semaines de charge restantes, celle-ci comprise.
    const chargesLeft = (from) => Array.from({ length: numberOfWeeks - from }, (_, offset) => from + offset).filter((index) => !isFinalWeek(index) && !isTaperWeek(index) && !isDeloadWeek(index)).length;

    for (let index = 0; index < numberOfWeeks; index += 1) {
      const weekNumber = index + 1;
      const isFinal = isFinalWeek(index);
      const isTaper = isTaperWeek(index);
      const isDeload = isDeloadWeek(index);
      const kmGoal = activePlan.start ? WeeklyKm.goalAt(activePlan.active, Log.addDaysISO(activePlan.start, 7 * index)) : null;
      let totalKm;

      if (index === 0) {
        totalKm = startKm;
      } else if (isTaper) {
        totalKm = heldVolume * 0.75;
      } else if (isFinal) {
        const testSessionKm = raceSessionKm(distanceKm, distance);
        // Semaine de course : footings courts mais utiles (4 km sur semi et
        // marathon).
        const minimumOtherRunsKm = Math.max(0, frequency - 1) * (isLong(distance) ? 4 : 1.5);
        totalKm = Math.max(
          heldVolume * (recoveryVolume() ?? (modern() ? 0.5 : 0.7)),
          testSessionKm + minimumOtherRunsKm,
        );
      } else if (isDeload) {
        totalKm = heldVolume * (recoveryVolume() ?? 0.8);
      } else if (kmGoal !== null) {
        // Objectif de kilomètres du membre (README, « Objectif de kilomètres ») :
        // la hausse nécessaire, sans le plafond du rang.
        peakVolume = Math.min(peakVolume * WeeklyKm.rateTo(kmGoal, peakVolume, chargesLeft(index), goalGrowth()), kmGoal);
        totalKm = peakVolume;
      } else {
        const maxKm = Math.max(startKm * volumeLevel(index).growth, VOLUME_FLOOR[distance]);
        peakVolume = Math.min(peakVolume * growth, maxKm);
        totalKm = peakVolume;
      }
      const isLight = !isFinal && !isDeload && !isTaper && isLightWeek(index);
      const isCharge = !isFinal && !isDeload && !isTaper;
      const week = { index, weekNumber, totalKm: roundDistance(totalKm), isFinal, isDeload: isDeload || isTaper, isTaper, isLight: false, heldLongKm };
      const sum = (distances) => roundDistance(distances.reduce((total, km) => total + km, 0));
      if (isCharge) {
        const held = distancesFor(week);
        heldVolume = sum(held.distances);
        heldLongKm = held.distances[held.roles.findIndex((role) => role.type === "long")] ?? 0;
      }
      // Semaine allégée à la demande du membre : la suivante repart du volume prévu.
      if (isLight) {
        week.isLight = true;
        week.totalKm = roundDistance(Math.max(frequency * 2, heldVolume * window.LuxaProgramCoach.LIGHT_VOLUME));
      }
      const { roles, distances } = distancesFor(week);
      const longKm = distances[roles.findIndex((role) => role.type === "long")] ?? 0;
      volumes.push({ ...week, plannedKm: week.totalKm, totalKm: sum(distances), roles, distances, longKm, isCharge: isCharge && !isLight });
    }
    return volumes;
  }

  // Séance de la course finale : échauffement court sur semi et marathon.
  function raceSessionKm(distanceKm, distance) {
    return roundDistance(distanceKm + (isLong(distance) ? 1 : 2.5));
  }

  // Problème cardiaque : les séances rapides deviennent des footings.
  function getSessionRoles(...week) {
    const roles = sessionRoles(...week);
    return calm() ? roles.map((role) => (["quality", "tempo", "tuneup"].includes(role.type) ? { ...role, type: "easy" } : role)) : roles;
  }

  function sessionRoles(frequency, isFinal, isDeload, distance, weekNumber, isTaper) {
    const rolesByFrequency = {
      2: [
        { type: "quality", weight: 0.42 },
        { type: "long", weight: 0.58 },
      ],
      3: [
        { type: "easy", weight: 0.25 },
        { type: "quality", weight: 0.3 },
        { type: "long", weight: 0.45 },
      ],
      4: [
        { type: "easy", weight: 0.2 },
        { type: "quality", weight: 0.25 },
        { type: "easy", weight: 0.2 },
        { type: "long", weight: 0.35 },
      ],
      5: [
        { type: "easy", weight: 0.16 },
        { type: "quality", weight: 0.2 },
        { type: "easy", weight: 0.16 },
        { type: "tempo", weight: 0.2 },
        { type: "long", weight: 0.28 },
      ],
      6: [
        { type: "easy", weight: 0.13 },
        { type: "quality", weight: 0.18 },
        { type: "easy", weight: 0.13 },
        { type: "tempo", weight: 0.18 },
        { type: "easy", weight: 0.13 },
        { type: "long", weight: 0.25 },
      ],
    };
    const roles = rolesByFrequency[frequency].map((role) => ({ ...role }));

    if (isFinal) {
      roles.forEach((role) => {
        role.type = "easy";
      });
      if (frequency >= 3) roles[frequency - 2].type = "tuneup";
      roles[frequency - 1].type = "test";
      return roles;
    }

    if (!volumeLevel(weekNumber - 1).tempo) {
      roles.forEach((role) => {
        if (role.type === "tempo") role.type = "easy";
      });
    }

    if (isTaper && modern()) {
      // Affûtage du calcul 2 : la séance rapide reste, plus courte ; seul le
      // tempo devient un footing.
      roles.forEach((role) => {
        if (role.type === "tempo") role.type = "easy";
      });
    } else if (isDeload) {
      roles.forEach((role) => {
        if (role.type === "quality" || role.type === "tempo") {
          role.type = "easy";
        }
      });
    } else if ((isLong(distance) || (refined() && frequency === 4)) && weekNumber % 2 === 0) {
      // Semi et marathon, et calcul 5 avec 4 séances : une semaine sur deux, la séance de qualité
      // devient un tempo au seuil.
      roles.forEach((role) => {
        if (role.type === "quality") role.type = "tempo";
      });
    }
    return roles;
  }

  function makeWorkout(type, distanceKm, context) {
    const easyPace = context.easyPace;
    const distance = roundDistance(distanceKm);
    let duration;
    let description;
    let workoutType;

    if (type === "test" && isLong(context.distance)) {
      const warmupKm = 1;
      const totalKm = roundDistance(context.distanceKm + warmupKm);
      duration = warmupKm * easyPace + context.goalTimeSeconds;
      workoutType = `Course · ${context.distanceName}`;
      description = `Échauffement ${formatKm(warmupKm)} très facile et quelques accélérations. ${context.distanceName[0].toUpperCase()}${context.distanceName.slice(1)} en ${formatDuration(
        context.goalTimeSeconds,
      )} : allure visée ${formatPace(context.goalPace)}/km (${formatSpeed(
        context.goalPace,
      )}). Pars 5 à 10 s/km plus lent sur les premiers kilomètres, bois à chaque ravitaillement${
        context.distance === 42 ? " et prends un apport glucidique toutes les 30 à 40 minutes" : ""
      }, puis accélère seulement dans le dernier quart si tu es encore solide.`;
      return { distanceKm: totalKm, duration, type: workoutType, description, role: "test", keyPace: context.goalPace };
    }

    if (type === "test") {
      const warmupKm = 1.5;
      const cooldownKm = 1;
      const totalKm = context.distanceKm + warmupKm + cooldownKm;
      duration =
        warmupKm * easyPace +
        context.goalTimeSeconds +
        cooldownKm * easyPace;
      workoutType = `Test final · ${context.distanceName}`;
      description = `Échauffement ${formatKm(warmupKm)} à ${formatPace(
        easyPace,
      )}/km (${formatSpeed(easyPace)}), mobilité dynamique et 4 accélérations progressives. Test ${context.distanceName} en ${formatDuration(
        context.goalTimeSeconds,
      )} : allure moyenne visée ${formatPace(
        context.goalPace,
      )}/km (${formatSpeed(context.goalPace)}). Pars contrôlé, stabilise l'allure puis accélère seulement si tu es encore solide. Retour au calme ${formatKm(
        cooldownKm,
      )} à allure facile.`;
      return { distanceKm: totalKm, duration, type: workoutType, description, role: "test", keyPace: context.goalPace };
    }

    if (type === "quality") {
      const warmupKm = Math.min(1.2, roundDistance(distance * 0.24));
      const cooldownKm = Math.min(0.8, roundDistance(distance * 0.16));
      const intervalDistance = isLong(context.distance)
        ? 1
        : context.distance === 5 || context.weekNumber < 5
          ? 0.4
          : 0.6;
      const recoveryDistance = roundDistance(intervalDistance * (isLong(context.distance) ? 0.4 : 0.5));
      const availableKm = roundDistance(distance - warmupKm - cooldownKm);
      const [startReps, maxReps] = volumeLevel(context.weekIndex).reps;
      const plannedReps = isLong(context.distance)
        ? Math.min(6 + maxReps, 3 + startReps + Math.floor(context.weekIndex / 3))
        : Math.min(8 + maxReps, 4 + startReps + Math.floor(context.weekIndex / 3));
      const reps = Math.min(
        // Affûtage du calcul 5 : même allure, 40 % de fractions en moins.
        context.isTaper && refined() ? window.LuxaProgramCoach.recover(plannedReps) : plannedReps,
        Math.floor(
          (availableKm + 0.001) / (intervalDistance + recoveryDistance),
        ),
      );

      if (reps < 2) {
        return makeWorkout("easy", distance, context);
      }

      const workKm = reps * intervalDistance;
      const recoveryKm = reps * recoveryDistance;
      const remainingEasyKm = roundDistance(
        availableKm - workKm - recoveryKm,
      );
      duration =
        (warmupKm + cooldownKm + remainingEasyKm) * easyPace +
        workKm * context.intervalPace +
        recoveryKm * context.recoveryPace;
      workoutType = "Intervalles contrôlés";
      description = `Échauffement ${formatKm(
        warmupKm,
      )} facile à ${formatPace(easyPace)}/km (${formatSpeed(
        easyPace,
      )}). Puis ${reps} × ${formatMeters(
        intervalDistance,
      )} à ${formatPace(context.intervalPace)}/km (${formatSpeed(
        context.intervalPace,
      )}), récupération ${formatMeters(
        recoveryDistance,
      )} en trot à ${formatPace(context.recoveryPace)}/km (${formatSpeed(
        context.recoveryPace,
      )}). Complète les kilomètres faciles restants à cette allure, puis retour au calme ${formatKm(
        cooldownKm,
      )}.`;
      return {
        distanceKm: distance,
        duration,
        type: workoutType,
        description,
        role: "quality",
        keyPace: context.intervalPace,
      };
    }

    if (type === "tempo") {
      const warmupKm = Math.min(1, roundDistance(distance * 0.22));
      const cooldownKm = Math.min(0.7, roundDistance(distance * 0.15));
      const availableKm = roundDistance(distance - warmupKm - cooldownKm);
      // Au seuil : au plus la durée du rang et 10 % des kilomètres de la
      // semaine, mais toujours 10 minutes. Le reste se court en endurance.
      const thresholdSeconds = Math.min(volumeLevel(context.weekIndex).threshold * 60, Math.max(600, context.weekKm * 0.1 * context.tempoPace));
      const tempoKm = Math.min(roundDistance(availableKm * 0.6), floorDistance(thresholdSeconds / context.tempoPace));
      const easyKm = roundDistance(availableKm - tempoKm);
      duration =
        (warmupKm + cooldownKm + easyKm) * easyPace +
        tempoKm * context.tempoPace;
      workoutType = "Tempo · seuil contrôlé";
      description = `Échauffement ${formatKm(
        warmupKm,
      )} facile à ${formatPace(easyPace)}/km (${formatSpeed(
        easyPace,
      )}), puis ${formatKm(tempoKm)} à ${formatPace(
        context.tempoPace,
      )}/km (${formatSpeed(
        context.tempoPace,
      )}) : effort soutenu mais régulier, sans sprint. Termine les kilomètres restants et le retour au calme à ${formatPace(
        easyPace,
      )}/km (${formatSpeed(easyPace)}).`;
      return {
        distanceKm: distance,
        duration,
        type: workoutType,
        description,
        role: "tempo",
        keyPace: context.tempoPace,
      };
    }

    if (type === "tuneup" && distance >= 2.5) {
      const warmupKm = 0.5;
      const cooldownKm = 0.5;
      const reps = Math.min(
        4,
        Math.floor((distance - 1 + 0.001) / 0.4),
      );
      const workKm = reps * 0.2;
      const recoveryKm = reps * 0.2;
      const easyKm = roundDistance(
        distance - warmupKm - cooldownKm - workKm - recoveryKm,
      );
      duration =
        (warmupKm + cooldownKm + easyKm + recoveryKm) * easyPace +
        workKm * context.intervalPace;
      workoutType = "Rappel d'allure";
      description = `Échauffement ${formatKm(
        warmupKm,
      )} facile, puis ${reps} × 200 m tonique à ${formatPace(
        context.intervalPace,
      )}/km (${formatSpeed(
        context.intervalPace,
      )}) avec 200 m de trot entre les répétitions. Termine par ${formatKm(
        easyKm + cooldownKm,
      )} facile. Garde de la fraîcheur pour le test.`;
      return {
        distanceKm: distance,
        duration,
        type: workoutType,
        description,
        role: "tuneup",
        keyPace: context.intervalPace,
      };
    }

    if (type === "long" && context.specific && distance >= 8) {
      const share = context.distance === 42 ? 0.35 : 0.3;
      const raceKm = roundDistance(Math.min(context.distance === 42 ? 16 : 8, distance * share));
      const easyKm = roundDistance(distance - raceKm);
      duration = easyKm * context.longPace + raceKm * context.racePace;
      workoutType = "Sortie longue · allure course";
      description = `Cours ${formatKm(easyKm)} en endurance à ${formatPace(
        context.longPace,
      )}/km (${formatSpeed(context.longPace)}), puis enchaîne ${formatKm(
        raceKm,
      )} à ton allure de course actuelle, ${formatPace(context.racePace)}/km (${formatSpeed(
        context.racePace,
      )}). Teste ici ta boisson et tes apports pendant l'effort.`;
      return { distanceKm: distance, duration, type: workoutType, description, role: "long-race", keyPace: context.racePace };
    }

    const pace = type === "long" ? context.longPace : easyPace;
    duration = distance * pace;
    workoutType =
      type === "long"
        ? "Sortie longue · endurance"
        : "Footing facile · récupération";
    description = `Cours ${formatKm(distance)} à ${formatPace(
      pace,
    )}/km (${formatSpeed(
      pace,
    )}), en aisance respiratoire (RPE 3–4/10, conversation possible). Ralentis si tu ne peux plus parler confortablement.${
      type !== "long" && !context.isDeload && !calm()
        ? " Termine par 4 à 6 accélérations progressives de 20 s, récupération complète en marchant."
        : ""
    }`;
    return { distanceKm: distance, duration, type: workoutType, description, role: type === "long" ? "long-easy" : "easy", keyPace: pace };
  }

  // Ajoute `amount` kilomètres aux séances `indexes`, à proportion de la place
  // qui leur reste sous `limits`. Renvoie ce qui n'a pas trouvé de place.
  function spread(distances, limits, indexes, amount) {
    const room = (index) => Math.max(0, Math.round((limits[index] - distances[index]) * 10));
    let left = Math.round(amount * 10);
    const total = indexes.reduce((sum, index) => sum + room(index), 0);
    if (left <= 0 || !total) return Math.max(0, left) / 10;
    const share = Math.min(1, left / total);
    const added = indexes.map((index) => Math.floor(room(index) * share));
    indexes.forEach((index, position) => {
      distances[index] = roundDistance(distances[index] + added[position] / 10);
      left -= added[position];
    });
    // Arrondis : les derniers 100 m, un par un.
    indexes.forEach((index) => {
      if (left > 0 && room(index) > 0) {
        distances[index] = roundDistance(distances[index] + 0.1);
        left -= 1;
      }
    });
    return Math.max(0, left) / 10;
  }

  // Distance de chaque séance d'une semaine : les kilomètres au-dessus des
  // durées maximales passent sur les footings, puis sur les séances rapides (en
  // endurance). S'il n'y a plus de place, c'est le volume de la semaine qui
  // baisse : aucune séance ne dépasse sa durée maximale.
  function getWeekDistances(week, context) {
    const roles = getSessionRoles(
      context.frequency,
      week.isFinal,
      week.isDeload,
      context.distance,
      week.weekNumber,
      week.isTaper,
    );
    // Durée réelle de la séance, dans le cas le plus lent : avec ou sans fin à
    // allure course, et avec la partie au seuil la plus courte (10 minutes).
    const duration = (type, km) =>
      Math.max(
        ...(type === "long" ? [false, true] : [false]).map(
          (specific) => makeWorkout(type, km, { ...context, weekKm: 0, weekIndex: week.index, weekNumber: week.weekNumber, isTaper: week.isTaper, specific }).duration,
        ),
      );
    const longestKm = (type) => {
      if (type === "test") return Infinity;
      const maximum = (type === "long" ? MAX_LONG_MINUTES[context.distance] : MAX_MINUTES[type]) * 60;
      let km = floorDistance(maximum / (type === "long" ? context.longPace : context.easyPace));
      while (duration(type, roundDistance(km + 0.1)) <= maximum) km = roundDistance(km + 0.1);
      while (km > 1 && duration(type, km) > maximum) km = roundDistance(km - 0.1);
      return km;
    };
    const byType = Object.fromEntries([...new Set(roles.map(({ type }) => type))].map((type) => [type, longestKm(type)]));
    const limits = roles.map(({ type }) => byType[type]);
    let distances;

    if (week.isFinal) {
      const testSessionKm = raceSessionKm(context.distanceKm, context.distance);
      const remainingKm = roundDistance(week.totalKm - testSessionKm);
      const otherWeights = roles
        .slice(0, -1)
        .map((role) => (role.type === "tuneup" ? 1.2 : 1));
      distances = [
        ...splitDistance(
          remainingKm,
          otherWeights.map((weight) => weight / otherWeights.reduce((a, b) => a + b, 0)),
        ),
        testSessionKm,
      ].map((distance, index) => Math.min(distance, limits[index]));
    } else {
      distances = splitDistance(week.totalKm, roles.map((role) => role.weight));
      const longRunIndex = roles.findIndex((role) => role.type === "long");
      if (longRunIndex !== -1) {
        const buildWeeks =
          week.weekNumber -
          1 -
          Math.floor((week.weekNumber - 1) / 4);
        // Semi : jusqu'à 20 km ; marathon : jusqu'à 32 km, sans dépasser
        // 55 % du volume de la semaine.
        const step = context.distance === 42 ? 1.5 : context.distance === 21 ? 1 : 0.5;
        const longCap = context.distance === 42 ? 32 : context.distance === 21 ? 20 : Infinity;
        const progressiveLongRun = Math.min(
          longCap,
          Math.max(context.longestRunKm, Math.min(longCap, context.longestRunKm + buildWeeks * step)),
        );
        const targetLongRun = week.isDeload
          ? (refined() && week.heldLongKm ? week.heldLongKm : progressiveLongRun) * (week.isTaper ? 0.6 : (recoveryVolume() ?? 0.85))
          : week.isLight
            ? progressiveLongRun * window.LuxaProgramCoach.LIGHT_VOLUME
            : progressiveLongRun;
        const maximumLongRun = Math.min(
          week.totalKm - (recoveryVolume() && week.isDeload && !week.isTaper ? 1.5 : 2) * (roles.length - 1),
          isLong(context.distance) ? week.totalKm * 0.55 : Infinity,
        );
        const longRunKm = roundDistance(
          Math.max(2, Math.min(targetLongRun, maximumLongRun, limits[longRunIndex])),
        );
        const otherRoles = roles.filter((_, index) => index !== longRunIndex);
        const otherWeights = otherRoles.map((role) => role.weight);
        const weightTotal = otherWeights.reduce((sum, weight) => sum + weight, 0);
        const otherDistances = splitDistance(
          week.totalKm - longRunKm,
          otherWeights.map((weight) => weight / weightTotal),
        );
        let otherIndex = 0;
        distances = distances.map((distance, index) => {
          if (index === longRunIndex) return longRunKm;
          const assignedDistance = otherDistances[otherIndex];
          otherIndex += 1;
          return assignedDistance;
        });

        const others = roles.map((_, index) => index).filter((index) => index !== longRunIndex);
        const easy = others.filter((index) => roles[index].type === "easy");
        const fast = others.filter((index) => roles[index].type !== "easy");
        const held = () => distances.reduce((sum, distance) => sum + distance, 0);
        distances = distances.map((distance, index) => (index === longRunIndex ? distance : Math.min(distance, limits[index])));
        const left = spread(distances, limits, fast, spread(distances, limits, easy, week.totalKm - held()));
        // Volume réduit : la sortie longue garde sa part maximale de la semaine.
        if (left > 0 && isLong(context.distance)) {
          distances[longRunIndex] = Math.min(longRunKm, floorDistance(((held() - longRunKm) * 0.55) / 0.45));
        }
        // Calcul 5 : aucune séance plus longue que la sortie longue, hors affûtage.
        // Les kilomètres en trop y passent, sans dépasser sa durée maximale.
        if (refined() && !week.isTaper) {
          const longest = () => others.reduce((best, index) => (distances[index] > distances[best] ? index : best), others[0]);
          for (let index = longest(); distances[index] > distances[longRunIndex] && distances[longRunIndex] < limits[longRunIndex]; index = longest()) {
            distances[index] = roundDistance(distances[index] - 0.1);
            distances[longRunIndex] = roundDistance(distances[longRunIndex] + 0.1);
          }
        }
      }
    }
    return { roles, distances };
  }

  function getWeekWorkouts(week, context) {
    return week.roles.map((role, index) =>
      makeWorkout(role.type, week.distances[index], {
        ...context,
        weekKm: week.totalKm,
        weekIndex: week.index,
        weekNumber: week.weekNumber,
        isTaper: week.isTaper,
        specific: isLong(context.distance) && week.isSpecific && !week.isDeload && !week.isFinal && !calm(),
      }),
    );
  }

  // Séance validée : elle garde la distance et l'allure notées, comme « Modifier
  // ma séance ». Les autres allures de la séance suivent dans la même proportion.
  // Les résultats enregistrés ne changent que les séances suivantes.
  function recordedWorkout(workout, week, context, saved) {
    const item = saved?.items.find((entry) => entry.key.startsWith("run-"));
    const { speed, distance } = item?.target ?? {};
    if (!speed || !distance) return workout;
    const role = item.key.slice("run-".length);
    if (role === workout.role && distance === roundDistance(workout.distanceKm) && Math.abs(3600 / speed - workout.keyPace) < 0.01) return workout;
    const type = role.startsWith("long") ? "long" : role;
    const build = (km, paces) =>
      makeWorkout(type, km, { ...paces, weekKm: week.totalKm, weekIndex: week.index, weekNumber: week.weekNumber, isTaper: week.isTaper, specific: role === "long-race" });
    const ratio = 3600 / speed / build(distance, context).keyPace;
    const paces = ["easyPace", "longPace", "intervalPace", "recoveryPace", "tempoPace", "racePace", "goalPace", "goalTimeSeconds"];
    const kept = build(distance, { ...context, ...Object.fromEntries(paces.map((key) => [key, context[key] * ratio])) });
    return kept.role === role ? kept : workout;
  }

  // Tableau d'une séance : distance, durée, allure clé et moyenne.
  function createRunTable(week, index, workout) {
    const headings = ["Séance", "Distance · durée", "Allure clé", "Moyenne"];
    const tableWrap = document.createElement("div");
    tableWrap.className = "sbd-table-wrap";
    const table = document.createElement("table");
    table.className = "sbd-program-table custom-program-table";
    table.setAttribute("aria-label", `Course semaine ${week.weekNumber}, jour ${Log.dayNumber(week.index, index)}`);
    const head = document.createElement("thead");
    const headerRow = document.createElement("tr");
    headings.forEach((label) => {
      const cell = createTextElement("th", "", label);
      cell.scope = "col";
      headerRow.append(cell);
    });
    head.append(headerRow);
    const body = document.createElement("tbody");
    const row = document.createElement("tr");
    const averagePace =
      workout.duration / Math.max(workout.distanceKm, Number.EPSILON);
    [
      workout.type,
      `${formatKm(workout.distanceKm)} · ${formatDuration(workout.duration)}`,
      `${formatPace(workout.keyPace)}/km · ${formatSpeed(workout.keyPace)}`,
      `${formatPace(averagePace)}/km · ${formatSpeed(averagePace)}`,
    ].forEach((text, cellIndex) => {
      const cell = createTextElement("td", cellIndex === 2 ? "running-session-stats" : "", text);
      cell.dataset.label = headings[cellIndex];
      row.append(cell);
    });
    body.append(row);
    table.append(head, body);
    window.LuxaSessionVisuals.decorate(table, [{ key: `run-${workout.role}`, kind: "run", target: { speed: 3600 / workout.keyPace } }]);
    tableWrap.append(table);
    return tableWrap;
  }

  // Allures de Jack Daniels calculées sur le VDOT du chrono de la distance
  // visée. Le VDOT d'entraînement monte d'un point toutes les 4 semaines,
  // sans dépasser celui de l'objectif.
  // Chrono actuel sur la distance visée : record, ou estimation (LuxaGoals).
  function currentTimeFor(times, distance) {
    const records = Object.fromEntries(
      RECORD_KEYS.filter((key) => times[key]).map((key) => [key, formatDuration(times[key])]),
    );
    return Goals.currentRunTime(distance, { ...records, runTest: times.runTest });
  }

  function getVdots(times, distance, goalTimeSeconds) {
    const science = window.LuxaTrainingScience;
    const info = distanceInfo(distance);
    const current = science.vdot(info.meters, currentTimeFor(times, distance).seconds);
    const goal = science.vdot(info.meters, goalTimeSeconds);
    return { current, goal };
  }

  // speedFactor : vitesse réelle / vitesse prévue sur les dernières séances
  // validées (1,03 = 3 % plus rapide). Il ajuste toutes les allures.
  // byHeart : footings réglés sur le cardio du membre, s'il est connu.
  function getWorkoutPaces(times, distance, goalPace, weekIndex, speedFactor = 1, byHeart = false) {
    const science = window.LuxaTrainingScience;
    const info = distanceInfo(distance);
    const currentPace = currentTimeFor(times, distance).seconds / info.km;
    const { current, goal } = getVdots(times, distance, goalPace * info.km);
    const gain = Math.min(Math.max(0, goal - current), Math.floor(weekIndex / 4));
    const paces = science.paces(current + gain);
    const adjust = (pace) => pace / speedFactor;
    // Allure de course du moment : jamais plus rapide que l'objectif.
    const racePace = Math.max(goalPace, science.predict(current + gain, info.meters) / info.km);
    const heartPace = byHeart ? window.LuxaHeartRate.easyPace((paces.easyFast + paces.easySlow) / 2) : null;
    return {
      currentPace,
      racePace: adjust(racePace),
      easyPace: heartPace ?? adjust(paces.easyFast),
      longPace: heartPace ?? adjust((paces.easyFast + paces.easySlow) / 2),
      intervalPace: adjust(paces.interval),
      recoveryPace: Math.max(heartPace ?? 0, adjust(paces.easySlow)),
      heartPace,
      tempoPace: adjust(paces.threshold),
    };
  }

  // Explique un volume limité par la durée des séances. null s'il n'y a rien à
  // signaler ; `reduced` si le plan passe sous le volume déclaré par le membre.
  function volumeNote(weeks, { frequency, weeklyKm, distance }) {
    const charge = weeks.filter((week) => week.isCharge);
    if (!charge.length) return null;
    const runs = `${frequency} sorties`;
    const peak = Math.max(...charge.map((week) => week.totalKm));
    const lowest = Math.min(...charge.map((week) => week.totalKm));
    const limits = `${MAX_MINUTES.easy} min pour un footing, ${MAX_MINUTES.quality} min pour une séance rapide et ${MAX_LONG_MINUTES[distance]} min pour la sortie longue`;
    const advice = frequency < 6 ? " Ajoute une sortie par semaine pour mieux répartir tes kilomètres (il faut alors refaire le programme)." : "";
    if (lowest < weeklyKm) {
      const range = lowest === peak ? `prévoit ${formatKm(peak)}` : `va de ${formatKm(lowest)} à ${formatKm(peak)}`;
      return {
        reduced: true,
        text: `Tu as déclaré ${formatKm(weeklyKm)} par semaine. En ${runs}, ce volume ne tient pas sans séances trop longues (au plus ${limits}) : le plan ${range} par semaine, hors semaines allégées et affûtage. Ton objectif et tes chronos ne changent pas.${advice}`,
      };
    }
    if (charge.some((week) => week.plannedKm - week.totalKm > 1)) {
      return { reduced: false, text: `Le volume s'arrête à ${formatKm(peak)} par semaine : avec ${runs}, tes séances atteignent leur durée maximale (${limits}).${advice}` };
    }
    return null;
  }

  // Volume sous celui déclaré : affiché en clair, pas dans le bloc replié.
  function reducedBox(text) {
    const box = createTextElement("section", "coach-box", "");
    const title = createTextElement("h3", "coach-box-title", "Volume hebdomadaire réduit");
    title.id = "running-volume-title";
    box.setAttribute("aria-labelledby", title.id);
    box.dataset.runningVolume = "";
    box.append(title, createTextElement("p", "", text));
    return box;
  }

  // Tes chronos ont changé depuis l'analyse enregistrée : elle n'est refaite
  // qu'à la demande.
  function changedBox() {
    const box = createTextElement("section", "coach-box", "");
    const title = createTextElement("h3", "coach-box-title", "Tes chronos ont changé");
    title.id = "running-analysis-title";
    box.setAttribute("aria-labelledby", title.id);
    const redo = createTextElement("button", "btn btn-outline", "Refaire l'analyse");
    redo.type = "button";
    redo.addEventListener("click", () => {
      Goals.reassessRunning();
      showSavedPlan();
      setStatus("Analyse refaite avec tes chronos actuels. Ton objectif et tes séances validées n'ont pas changé.", "success");
      results.tabIndex = -1;
      results.focus();
    });
    box.append(
      title,
      createTextElement("p", "", "Le verdict et le temps visé au test datent de ta dernière analyse. Tu peux la refaire : ton objectif, sa date et tes séances validées ne changent pas."),
      redo,
    );
    return box;
  }

  // Bandeau de faisabilité (même analyse que le Dashboard).
  function renderAssessment(goal, assessment, schedule) {
    const box = document.createElement("div");
    box.className = `goal-feasibility is-${assessment.verdict}`;
    box.append(
      createTextElement("p", "eyebrow", "Mon objectif"),
      createTextElement("p", "goal-verdict", `${assessment.label} · ${Goals.formatDate(goal.date)} · ${schedule.weeks} semaines`),
    );
    const list = document.createElement("ul");
    assessment.messages.forEach((message) => list.append(createTextElement("li", "", message)));
    box.append(list);
    return box;
  }

  const SPEED_LABELS = {
    quality: "Vitesse moyenne sur les fractions",
    tempo: "Vitesse moyenne sur le tempo",
    tuneup: "Vitesse moyenne sur les 200 m",
    test: "Vitesse moyenne du test",
    "long-race": "Vitesse moyenne sur la partie à allure course",
  };

  function renderPlan(times, settings, goal, schedule) {
    results.replaceChildren();
    const cycle = schedule
      ? { plan: schedule.plan, current: schedule.current, start: schedule.start, final: schedule.final }
      : { plan: "libre", current: 0 };
    lastRender = { settings, plan: cycle.plan };
    activePlan = { active: Log.activeProgram("running"), plan: cycle.plan, start: cycle.start ?? null };
    const speed = Log ? Log.speedAdjustment("running", undefined, Goals.runBaseKeys([settings.distance], savedRecords())) : { factor: 1, samples: 0 };

    const known = currentTimeFor(times, settings.distance);
    const currentTime = known.seconds;
    const currentPace = currentTime / settings.distanceKm;
    const goalPace = settings.goalTimeSeconds / settings.distanceKm;
    const assessment = goal ? Goals.assess("running", goal, window.luxaFitPerformance?.getPerformance?.()) : null;
    // Temps visé le jour du test : l'objectif, ou la projection s'il est trop
    // ambitieux. Les allures d'entraînement, elles, suivent toujours l'objectif.
    const testSeconds = assessment?.planTarget ?? settings.goalTimeSeconds;
    const pacesFor = (index) => getWorkoutPaces(times, settings.distance, goalPace, index, index >= cycle.current ? speed.factor : 1, index >= cycle.current);
    const weeks = getWeeklyVolumes(
      settings.weeklyKm,
      settings.distanceKm,
      settings.frequency,
      settings.weeks,
      settings.distance,
      (week) => getWeekDistances(week, { ...settings, ...pacesFor(week.index) }),
    ).map((week) => ({ ...week, isSpecific: week.weekNumber > settings.weeks * 0.65 }));
    const recordText = RECORD_KEYS.filter((key) => times[key])
      .map((key) => `${RECORD_NAMES[key]} ${formatDuration(times[key])}`)
      .join(", ") || `aucun, niveau tiré de ton test de 12 minutes (${times.runTest} m)`;
    const choice = Rhythm.read(activePlan.active);
    const volume = Rhythm.volumeText(choice, savedRank(cycle.current), "Course");
    const totalPlanKm = weeks.reduce((sum, week) => sum + week.totalKm, 0);
    const heading = document.createElement("div");
    heading.className = "sbd-result-heading";
    heading.append(
      createTextElement(
        "h3",
        "",
        `Plan ${settings.distanceName} · objectif ${formatDuration(
          settings.goalTimeSeconds,
        )}`,
      ),
      createTextElement(
        "p",
        "",
        `${settings.weeks} semaines · ${settings.frequency} sorties par semaine · ${formatKm(
          totalPlanKm,
        )} environ sur le bloc. Sortie longue récente : ${formatKm(
          settings.longestRunKm,
        )}.${volume ? ` ${volume}.` : ""} ${known.estimated ? "Niveau actuel estimé" : "Chrono actuel"} : ${formatDuration(
          currentTime,
        )} (${formatPace(currentPace)}/km, ${formatSpeed(
          currentPace,
        )}); records enregistrés : ${recordText}; allure moyenne visée : ${formatPace(goalPace)}/km (${formatSpeed(
          goalPace,
        )}).`,
      ),
    );

    const fasterByPercent = (currentPace / goalPace - 1) * 100;
    const science = window.LuxaTrainingScience;
    const vdots = getVdots(times, settings.distance, settings.goalTimeSeconds);
    const startPaces = science.paces(vdots.current);
    const equivalents = [5, 10, 21, 42]
      .filter((distance) => distance !== settings.distance)
      .map((distance) => `${formatDuration(science.predict(vdots.current, distanceInfo(distance).meters))} sur ${distanceInfo(distance).name}`)
      .join(", ");
    const decimal = (value) => value.toFixed(1).replace(".", ",");
    let insight = `VDOT actuel : ${decimal(vdots.current)}, VDOT de l'objectif : ${decimal(vdots.goal)} (méthode Jack Daniels). Allures de départ : facile ${formatPace(startPaces.easyFast)} à ${formatPace(startPaces.easySlow)}/km, seuil ${formatPace(startPaces.threshold)}/km, intervalles ${formatPace(startPaces.interval)}/km. Ce niveau correspond à ${equivalents}. Environ 80 % du volume reste en endurance facile.`;
    if (calm()) {
      insight = `VDOT actuel : ${decimal(vdots.current)}, VDOT de l'objectif : ${decimal(vdots.goal)} (méthode Jack Daniels). Problème cardiaque ou tension dans ton profil : aucune séance rapide, tout le plan se court en aisance respiratoire, de ${formatPace(startPaces.easyFast)} à ${formatPace(startPaces.easySlow)}/km. Demande l'avis de ton médecin avant de commencer et avant ${isLong(settings.distance) ? "la course" : "le test final"}.`;
    } else if (isLong(settings.distance)) {
      insight += ` En fin de préparation, la sortie longue se termine à allure course (jusqu'à ${formatKm(Math.max(...weeks.map((week) => week.longKm)))} au total)${settings.distance === 42 ? " et les deux dernières semaines servent d'affûtage" : ""}.`;
    }
    const { heartPace } = pacesFor(cycle.current);
    if (heartPace) insight += ` Tes footings et tes sorties longues suivent ton cardio, pas tes chronos : environ ${formatPace(heartPace)}/km.`;
    if (fasterByPercent > 8) {
      insight += ` Ton objectif demande une amélioration de vitesse d'environ ${Math.round(
        fasterByPercent,
      )} % par rapport au chrono actuel : il est ambitieux. Les séances restent donc calées sur ta forme actuelle, sans forcer l'allure cible dès le début.`;
    } else if (fasterByPercent <= 0) {
      insight += " Ton chrono actuel est déjà au niveau de l'objectif ou plus rapide; le test servira à le confirmer.";
    }
    if (times.fiveKm / 5 > times.tenKm / 10 + 10) {
      insight += " Les chronos 5 km et 10 km semblent incohérents : vérifie-les dans Mes données; les séances utilisent le chrono de la distance choisie.";
    }
    if (!isLong(settings.distance) && settings.weeklyKm < settings.distanceKm * 1.5) {
      insight += " Le test représente une grosse part de ton volume récent; privilégie la récupération et envisage plus de semaines de préparation.";
    }
    heading.append(createTextElement("p", "running-plan-insight", insight));
    const note = volumeNote(weeks, settings);
    if (note && !note.reduced) {
      const line = createTextElement("p", "program-adapt-summary", note.text);
      line.dataset.runningVolume = "";
      heading.append(line);
    }
    const kmGoal = schedule ? WeeklyKm.goalKm(activePlan.active) : null;
    const kmBox = schedule ? WeeklyKm.goalBox("running", activePlan.active, { from: settings.weeklyKm, onUpdate: (message) => setStatus(message, "success") }) : null;
    if (kmGoal) {
      const charge = weeks.filter((week) => week.isCharge);
      const top = charge.reduce((best, week) => (week.totalKm > best.totalKm ? week : best), charge[0]);
      const reason = `la hausse reste à ${Math.round((goalGrowth() - 1) * 100)} % au plus et tes séances gardent une durée raisonnable`;
      const line = createTextElement("p", "program-adapt-summary", `Tes kilomètres : ${formatKm(charge[0].totalKm)} en semaine ${charge[0].weekNumber}, jusqu'à ${formatKm(top.totalKm)} en semaine ${top.weekNumber}. Les semaines allégées et l'affûtage restent plus légers.${WeeklyKm.goalText(kmGoal, top.totalKm, reason)}`);
      line.dataset.runningKmSummary = "";
      heading.append(line, kmBox);
    }
    const speedPercent = Math.round((speed.factor - 1) * 100);
    if (speed.samples && speedPercent) {
      heading.append(
        createTextElement(
          "p",
          "program-adapt-summary",
          `Allures adaptées à tes ${speed.samples} dernières séances validées : ${speedPercent > 0 ? "+" : "−"}${Math.abs(speedPercent)} % de vitesse, à partir de la semaine ${cycle.current + 1}.`,
        ),
      );
    }
    results.append(heading);
    if (kmBox && !kmGoal) results.append(kmBox);
    if (assessment) results.append(renderAssessment(goal, assessment, schedule));
    if (note?.reduced) results.append(reducedBox(note.text));
    if (assessment?.changed) results.append(changedBox());

    const weekGrid = document.createElement("div");
    weekGrid.className = "sbd-week-grid";

    const planned = [];
    // Séance du test, pour le résultat final (js/program-result.js).
    let finalTest = null;
    weeks.forEach((week) => {
      const card = document.createElement("article");
      card.className = `sbd-week-card${week.isDeload || week.isFinal ? " is-deload" : ""}${week.index === cycle.current ? " is-current" : ""}`;
      const phase = week.isFinal
        ? isLong(settings.distance)
          ? "Affûtage · jour de course"
          : "Affûtage · test final"
        : week.isTaper
          ? "Affûtage"
          : week.isDeload
          ? "Semaine allégée"
          : week.weekNumber === 1
            ? "Base"
            : week.isSpecific
              ? "Développement spécifique"
              : "Développement";
      const context = {
        ...settings,
        ...pacesFor(week.index),
        goalTimeSeconds: testSeconds,
        goalPace: testSeconds / settings.distanceKm,
        isDeload: week.isDeload || week.isFinal,
      };
      const workouts = getWeekWorkouts(week, context).map((workout, day) => recordedWorkout(workout, week, context, Log.get("running", cycle.plan, week.index, day)));
      const actualWeekKm = workouts.reduce(
        (sum, workout) => sum + workout.distanceKm,
        0,
      );

      card.append(
        createTextElement("p", "eyebrow", `Semaine ${week.weekNumber}${week.index === cycle.current ? " · en cours" : ""}`),
        createTextElement("h4", "", phase),
        createTextElement(
          "p",
          "sbd-week-meta",
          `${settings.frequency} séances · ${formatKm(
            actualWeekKm,
          )} au total${week.isLight ? " · semaine allégée à ta demande" : week.isDeload ? (recoveryVolume() && !week.isTaper && !week.isFinal ? " · environ 40 % de moins que la semaine précédente" : " · volume réduit") : ""}${week.isFinal ? (isLong(settings.distance) ? " · course incluse" : " · test inclus") : ""}`,
        ),
      );

      // Même structure que le programme Physique : une séance par jour,
      // son tableau, puis la validation (vitesse réelle).
      const sessionGrid = document.createElement("div");
      sessionGrid.className = "custom-session-list";
      const dates =
        Log && cycle.start ? Rhythm.dates({ choice, start: cycle.start, weekIndex: week.index, count: workouts.length, final: cycle.final }) : [];
      workouts.forEach((workout, index) => {
        const block = document.createElement("section");
        block.className = `custom-session${workout.role.endsWith("easy") ? " is-recovery" : ""}`;
        planned.push({ week: week.index, day: index, date: dates[index] ?? null, title: workout.type, hard: workout.role !== "easy" });
        block.append(createTextElement("h5", "", `Jour ${Log.dayNumber(week.index, index)} · ${workout.type}`));
        if (Tracker && dates[index]) block.append(Tracker.dateLine(dates[index], block));
        block.append(
          createTextElement("p", "custom-session-warmup", workout.description),
          createRunTable(week, index, workout),
        );
        if (Tracker) {
          const title = `Course · semaine ${week.weekNumber} · jour ${Log.dayNumber(week.index, index)}`;
          const items = [
            {
              key: `run-${workout.role}`,
              label: `${workout.type} · ${formatKm(workout.distanceKm)} · objectif ${formatPace(workout.keyPace)}/km (${formatSpeed(workout.keyPace)})`,
              kind: "run",
              // La course et le test visent l'objectif, jamais ajusté.
              // race : distance officielle du test ou de la course.
              target: {
                speed: 3600 / workout.keyPace,
                distance: Math.round(workout.distanceKm * 100) / 100,
                ...(workout.role === "test" ? { race: settings.distanceKm } : {}),
                ...(week.index >= cycle.current && workout.role !== "test" && !(context.heartPace && workout.role.endsWith("easy")) ? Log.appliedTarget(speed.factor) : {}),
              },
              speedLabel: SPEED_LABELS[workout.role] || "Vitesse moyenne réalisée",
            },
          ];
          if (workout.role === "test") finalTest = { day: index, date: dates[index] ?? null, title, items };
          block.append(Tracker.create({ program: "running", plan: cycle.plan, week: week.index, day: index, title, items }));
        }
        sessionGrid.append(block);
      });
      card.append(sessionGrid);
      weekGrid.append(card);
    });

    results.append(weekGrid);
    if (schedule) {
      heading.before(
        window.LuxaProgramCoach.render({
          program: "running",
          agenda: {
            plan: cycle.plan,
            start: cycle.start,
            end: schedule.final.date,
            counts: weeks.map(() => settings.frequency),
            fixed: weeks.filter((week) => week.isDeload || week.isFinal).map((week) => week.index),
            // Kilomètres retenus à la fin : sans ceux du test ou de la course.
            km: weeks.map((week) => roundDistance(week.totalKm - (week.isFinal ? week.distances.at(-1) : 0))),
          },
          sessions: planned,
          rank: {
            member: window.luxaFitPerformance?.getMemberRanks()?.running ?? null,
            from: window.LuxaProgramCoach.nextWeekStart({ start: cycle.start, current: cycle.current, weeks: weeks.length, end: schedule.final.date }),
          },
        }),
      );
    }
    window.LuxaProgramWeekPicker.enhance(weekGrid, {
      initial: viewedWeek ?? cycle.current,
      onChange: (index) => {
        viewedWeek = index;
      },
    });
    window.LuxaProgramFocus.arrange(results, weekGrid);
    // Dernière semaine : résultat du test final, puis bilan du programme.
    if (schedule && finalTest && cycle.current === weeks.length - 1) {
      window.LuxaProgramResult.render({ container: results, program: "running", plan: cycle.plan, week: weeks.length - 1, date: schedule.final.date, tests: [finalTest] });
    }
    results.hidden = false;
    return note;
  }

  // ---------- « En douceur » : marche et course, sans chrono ni temps visé ----------
  // Une ligne par semaine : [minutes de course, minutes de marche, répétitions].
  // Le point de départ choisi (0, 4 ou 8) donne la première ligne ; la
  // quatrième de chaque groupe est plus légère.
  const EASY_WEEKS = [
    [1, 2, 8], [2, 2, 6], [3, 2, 5], [2, 2, 5],
    [4, 2, 4], [5, 2, 4], [8, 2, 3], [5, 2, 3],
    [10, 2, 2], [15, 2, 2], [25, 0, 1], [30, 0, 1],
  ];
  // Ensuite, les 30 minutes sont entretenues (minutes de course continue).
  const EASY_STEADY = [30, 35, 40, 25];
  // Séances d'une semaine : trois courses au plus, le reste en marche active.
  const EASY_SESSIONS = {
    2: ["run", "run"],
    3: ["run", "run", "run"],
    4: ["run", "walk", "run", "run"],
    5: ["run", "walk", "run", "walk", "run"],
    6: ["run", "walk", "run", "walk", "run", "walk"],
  };

  function easyTable(label, cells) {
    const wrap = createTextElement("div", "sbd-table-wrap", "");
    const table = createTextElement("table", "sbd-program-table custom-program-table", "");
    table.setAttribute("aria-label", label);
    const headRow = document.createElement("tr");
    const row = document.createElement("tr");
    Object.entries(cells).forEach(([heading, text]) => {
      const th = createTextElement("th", "", heading);
      th.scope = "col";
      headRow.append(th);
      const td = createTextElement("td", "", text);
      td.dataset.label = heading;
      row.append(td);
    });
    const head = document.createElement("thead");
    head.append(headRow);
    const body = document.createElement("tbody");
    body.append(row);
    table.append(head, body);
    wrap.append(table);
    return wrap;
  }

  function easyWorkout(kind, [run, walk, reps], light) {
    const { lighten, LIGHT_VOLUME } = window.LuxaProgramCoach;
    if (kind === "walk") {
      const minutes = light ? 25 : 35;
      return {
        type: "Marche active",
        content: `${minutes} min de marche`,
        minutes,
        description: `Marche ${minutes} min d'un bon pas, dehors ou sur tapis. Le vélo ou la natation conviennent aussi.`,
      };
    }
    const times = light && reps > 1 ? lighten(reps) : reps;
    const effort = light && reps === 1 ? Math.round(run * LIGHT_VOLUME) : run;
    const content = walk ? `${times} × (${effort} min de course + ${walk} min de marche)` : `${effort} min de course lente`;
    return {
      type: walk ? "Marche et course" : "Course continue",
      content,
      minutes: 10 + times * (effort + walk),
      description: `Commence par 5 min de marche. Puis ${content}${walk ? "" : ", sans t'arrêter ; si tu en as besoin, marche 1 min et repars"}. Termine par 5 min de marche. Tu dois pouvoir parler en courant : sinon, ralentis.`,
    };
  }

  function renderEasyPlan(active) {
    results.replaceChildren();
    const choice = Rhythm.read(active);
    const firstStep = [0, 4, 8].includes(active.settings.startStep) ? active.settings.startStep : 0;
    const steps = EASY_WEEKS.slice(firstStep);
    const cycle = Log.cycle("running", steps.length);
    lastRender = { plan: cycle.plan };
    // Premier bloc : jusqu'aux 30 minutes ; blocs suivants : entretien.
    const steady = cycle.index > 0;
    const weeks = steps.map((step, index) => (steady ? [EASY_STEADY[index % 4], 0, 1] : step));
    const isDeload = (index) => index % 4 === 3 && (steady || index < weeks.length - 1);
    const kinds = EASY_SESSIONS[choice.sessions] ?? EASY_SESSIONS[3];

    const heading = createTextElement("div", "sbd-result-heading", "");
    heading.append(
      createTextElement("h3", "", steady ? "Course en douceur · garder les 30 minutes" : `Course en douceur · ${weeks.length} semaines pour courir 30 minutes`),
      createTextElement(
        "p",
        "",
        `${kinds.length} séances par semaine, sans chrono ni temps visé.${kinds.includes("walk") ? " Trois courses au plus par semaine, les autres séances sont de la marche." : ""} ${
          steady ? "Tu sais courir 30 minutes : garde ce rythme, ou abandonne ce programme pour en créer un avec un objectif." : "Chaque semaine, tu cours un peu plus et tu marches un peu moins."
        }`,
      ),
      createTextElement("p", "", "Une semaine te paraît dure ? Dis-le en validant tes séances : le bilan te propose d'alléger la suivante. Si courir te fait mal, garde la marche et demande l'avis d'un médecin."),
    );
    results.append(heading);

    const weekGrid = createTextElement("div", "sbd-week-grid", "");
    const planned = [];
    weeks.forEach((step, weekIndex) => {
      const light = Log.isLight(active, cycle.plan, weekIndex);
      const card = createTextElement("article", `sbd-week-card${isDeload(weekIndex) ? " is-deload" : ""}${weekIndex === cycle.current ? " is-current" : ""}`, "");
      const phase = isDeload(weekIndex) ? "Semaine allégée" : step[1] ? "Marche et course" : !steady && weekIndex === weeks.length - 1 ? "30 minutes sans t'arrêter" : "Course continue";
      card.append(
        createTextElement("p", "eyebrow", `Semaine ${weekIndex + 1}${weekIndex === cycle.current ? " · en cours" : ""}`),
        createTextElement("h4", "", phase),
        createTextElement("p", "sbd-week-meta", `${kinds.length} séances${light ? " · semaine allégée à ta demande" : isDeload(weekIndex) ? " · un peu plus courtes, pour récupérer" : " · effort facile"}`),
      );
      const sessionGrid = createTextElement("div", "custom-session-list", "");
      const dates = Rhythm.dates({ choice, start: cycle.start, weekIndex, count: kinds.length });
      kinds.forEach((kind, day) => {
        // Séance validée : elle garde la version notée, allégée ou non.
        const noted = Log.get("running", cycle.plan, weekIndex, day)?.items[0]?.label;
        const other = easyWorkout(kind, step, !light);
        const workout = noted === `${other.type} · ${other.content}` ? other : easyWorkout(kind, step, light);
        const block = createTextElement("section", `custom-session${kind === "walk" ? " is-recovery" : ""}`, "");
        planned.push({ week: weekIndex, day, date: dates[day], title: workout.type, hard: false });
        block.append(
          createTextElement("h5", "", `Jour ${Log.dayNumber(weekIndex, day)} · ${workout.type}`),
          Tracker.dateLine(dates[day], block),
          createTextElement("p", "custom-session-warmup", workout.description),
          easyTable(`Course semaine ${weekIndex + 1}, jour ${Log.dayNumber(weekIndex, day)}`, { Séance: workout.type, Contenu: workout.content, "Durée totale": `${workout.minutes} min`, Effort: "Facile" }),
          Tracker.create({
            program: "running",
            plan: cycle.plan,
            week: weekIndex,
            day,
            title: `Course · semaine ${weekIndex + 1} · jour ${Log.dayNumber(weekIndex, day)}`,
            items: [{ key: kind === "walk" ? "easy-walk" : "easy-run", label: `${workout.type} · ${workout.content}`, kind: "check", target: {} }],
          }),
        );
        sessionGrid.append(block);
      });
      card.append(sessionGrid);
      weekGrid.append(card);
    });
    results.append(weekGrid);
    heading.before(
      window.LuxaProgramCoach.render({
        program: "running",
        agenda: { plan: cycle.plan, start: cycle.start, end: null, counts: weeks.map(() => kinds.length), fixed: weeks.flatMap((_, index) => (isDeload(index) ? [index] : [])) },
        sessions: planned,
        rank: { member: null, from: null },
      }),
    );
    window.LuxaProgramWeekPicker.enhance(weekGrid, {
      initial: viewedWeek ?? cycle.current,
      onChange: (index) => {
        viewedWeek = index;
      },
    });
    window.LuxaProgramFocus.arrange(results, weekGrid);
    results.hidden = false;
  }

  function refreshFromStorage(value) {
    try {
      updateTimes(JSON.parse(value));
    } catch (error) {
      console.error("Impossible de lire les chronos de Mes données.", error);
      setStatus(
        "Impossible de lire les chronos de Mes données. Vérifie-les dans Mes données.",
        "error",
      );
    }
  }

  // Conflits avec les autres programmes : le membre choisit avant tout
  // enregistrement (js/program-load.js).
  const check = (settings, proceed) =>
    window.LuxaProgramLoad.check({ program: "running", settings, trigger: form.querySelector('[type="submit"]') }, proceed);

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    if (Log.activeProgram("hybrid")) {
      setStatus("Ton programme HYROX contient déjà la course : abandonne-le d'abord.", "error");
      return;
    }
    const refused = lock.refusal();
    if (refused) {
      setStatus(refused, "error");
      return;
    }
    const answers = questions.values();
    if (!answers) return;
    if (answers.rhythm === "douceur") {
      const startStep = Number(startInput.value);
      check(answers, (chosen) => {
        // Aucun objectif daté : un ancien objectif de course est retiré.
        if (Goals.load("running")) Goals.clear("running");
        Log.activate("running", { rank: window.luxaFitPerformance.getMemberRanks()?.running ?? "bronze", startStep, ...answers, ...chosen });
        lock.render();
        showSavedPlan();
        setStatus(`Plan « En douceur » validé et enregistré : ${answers.sessions} séances par semaine, sans chrono.`, "success");
        lock.reveal();
      });
      return;
    }
    goalTimeInput.value = goalTimeInput.value.trim();
    if (!form.reportValidity()) {
      setStatus("Vérifie les champs signalés avant de valider le plan.", "error");
      return;
    }

    const distanceKm = Number(distanceInput.value);
    const frequency = answers.sessions;
    const weeklyKm = Number(weeklyKmInput.value);
    const longestRunKm = Number(longestRunInput.value);
    const goalTimeSeconds = parseTime(goalTimeInput.value);
    const info = distanceInfo(distanceKm);
    if (
      !info ||
      !Number.isFinite(weeklyKm) ||
      weeklyKm < 6 ||
      weeklyKm > 180 ||
      !Number.isFinite(longestRunKm) ||
      longestRunKm < 2 ||
      longestRunKm > 60 ||
      longestRunKm > weeklyKm ||
      !goalTimeSeconds
    ) {
      setStatus("Un réglage n'est pas valide. Vérifie la distance, le chrono, le volume, la sortie longue, la fréquence et la date.", "error");
      return;
    }
    if (weeklyKm < frequency * 3) {
      setStatus(
        `Avec ${frequency} sorties, indique au moins ${frequency * 3} km par semaine (environ 3 km par sortie) ou réduis la fréquence.`,
        "error",
      );
      return;
    }
    const goalPace = goalTimeSeconds / info.km;
    if (goalPace < 150 || goalPace > 900) {
      setStatus(
        "Le temps visé doit correspondre à une allure comprise entre 2:30 et 15:00 min/km.",
        "error",
      );
      return;
    }
    if (weeklyKm < longestRunKm + (frequency - 1) * 2) {
      setStatus(
        `Le volume hebdomadaire doit couvrir ta sortie longue (${formatKm(
          longestRunKm,
        )}) et au moins 2 km pour chacune des autres sorties. Vérifie les données ou réduis la fréquence.`,
        "error",
      );
      return;
    }

    const kmGoal = WeeklyKm.readGoal(kmGoalInput, weeklyKm);
    if (kmGoal.error) {
      setStatus(kmGoal.error, "error");
      kmGoalInput.focus();
      return;
    }

    if (!dateInput.value) {
      setStatus("Indique la date de ton test ou de ta course.", "error");
      dateInput.focus();
      return;
    }

    const times = readTimes();
    if (!times) return;
    check(answers, (chosen) => {
      // L'objectif est enregistré une seule fois, au même endroit que celui du
      // Dashboard : les deux pages affichent le même plan. Le questionnaire
      // validé verrouille ensuite le programme jusqu'à son abandon.
      let goal;
      try {
        goal = Goals.save("running", {
          distance: distanceKm,
          time: goalTimeSeconds,
          date: dateInput.value,
          weeklyKm,
          longestKm: longestRunKm,
          frequency,
        });
      } catch (error) {
        setStatus(error.message, "error");
        dateInput.focus();
        return;
      }
      Log.activate("running", { rank: window.luxaFitPerformance.getMemberRanks()?.running ?? "bronze", ...answers, ...chosen }, { engine: ENGINE, weeklyKm, kmGoals: [`${Goals.today()}:${kmGoal.km}`] });
      lock.render();
      const schedule = runSchedule(goal);
      const note = renderPlan(times, settingsFromGoal(goal, schedule), goal, schedule);
      setStatus(
        `Plan ${info.name} validé et enregistré : ${schedule.weeks} semaines jusqu'au ${Goals.formatDate(goal.date)}, ${frequency} séances par semaine, ${isLong(distanceKm) ? "course" : "test final"} inclus${isLong(distanceKm) ? "e" : ""}.${note ? ` ${note.text}` : ""}`,
        "success",
      );
      lock.reveal();
    });
  });

  function settingsFromGoal(goal, schedule) {
    const info = distanceInfo(goal.distance);
    return {
      distance: goal.distance,
      distanceKm: info.km,
      distanceName: info.name,
      frequency: goal.frequency,
      weeks: schedule.weeks,
      weeklyKm: goal.weeklyKm,
      longestRunKm: goal.longestKm,
      goalTimeSeconds: goal.time,
    };
  }

  // Remplit le formulaire avec l'objectif enregistré (page ou Dashboard).
  function fillFromGoal() {
    dateInput.min = Goals.addDays(Goals.today(), 7);
    dateInput.max = Goals.addDays(Goals.today(), Goals.MAX_DAYS);
    const goal = Goals.load("running");
    // Kilomètres indiqués au Dashboard, proposés tant qu'aucun objectif n'est là.
    const known = Log.weeklyKm();
    if (!goal && known) weeklyKmInput.value = String(Math.round(known.km));
    if (!goal) return null;
    distanceInput.value = String(goal.distance);
    goalTimeInput.value = formatDuration(goal.time);
    dateInput.value = goal.date;
    if (goal.weeklyKm) weeklyKmInput.value = String(goal.weeklyKm);
    if (goal.longestKm) longestRunInput.value = String(goal.longestKm);
    return goal;
  }

  function hidePlan() {
    results.hidden = true;
    results.replaceChildren();
    lastRender = null;
  }

  // Plan daté : la course (ou le test) est la dernière séance de la dernière
  // semaine, calée sur la date de l'objectif.
  function runSchedule(goal) {
    return Rhythm.schedule(goal, 3, 24, Rhythm.read(Log.activeProgram("running")), Log.dayOffsets(goal.frequency).at(-1));
  }

  // Affiche le plan validé, ouvert sur la semaine en cours.
  function showSavedPlan(message, state = "info") {
    const active = Log.activeProgram("running");
    if (Rhythm.read(active).easy) {
      renderEasyPlan(active);
      if (message) setStatus("Plan chargé : il s'ouvre sur ta semaine en cours.", "loaded");
      return true;
    }
    const goal = fillFromGoal();
    if (!lock.isActive() || !goal || !goal.weeklyKm || !goal.longestKm || !goal.frequency) {
      hidePlan();
      return false;
    }
    const times = readTimes();
    if (!times) {
      hidePlan();
      return false;
    }
    const schedule = runSchedule(goal);
    renderPlan(times, settingsFromGoal(goal, schedule), goal, schedule);
    if (message) setStatus(message, state);
    return true;
  }

  if (!Goals || !Log) throw new Error("Le plan de course nécessite js/training-goals.js et js/training-log.js.");
  // Étapes « avant de créer ton programme » (js/program-lock.js).
  const savedRecords = () => window.luxaFitPerformance?.getPerformance?.() ?? {};
  const hasRunTimes = () => Boolean(Goals.currentRunTime(5, savedRecords()));
  const hasProfile = () => Boolean(window.LuxaAthleteProfile?.load().saved);
  let questions = null;
  let rhythmChoice = null;
  const lock = window.LuxaProgramLock.bind({
    program: "running",
    checklist: [
      { label: "Aucun programme HYROX à 2 séances par jour en cours", programs: ["hybrid"], done: () => !Log.activeProgram("hybrid"), href: "hyrox.html?formule=2#programme", action: "Abandonner ce programme" },
      {
        label: "Un chrono de course",
        done: hasRunTimes,
        href: "dashboard.html#saisie",
        action: "Enregistrer un chrono",
        // « En douceur » se court sans chrono.
        get optional() {
          return rhythmChoice === "douceur";
        },
      },
      { label: "Ton profil (date de naissance, objectif, matériel, douleurs)", done: hasProfile, href: "dashboard.html#profil", action: "Compléter mon profil", optional: true },
    ],
    lastStep: "Choisis ton rythme et tes jours de repos, réponds aux questions, puis valide ton plan.",
    bar: document.querySelector("[data-program-lock]"),
    questionnaire: [form],
    plan: () => lastRender?.plan ?? null,
    onAbandon: (reason) => {
      // L'objectif faisait partie du programme abandonné.
      if (Goals.load("running")) Goals.clear("running");
      hidePlan();
      questions.reset();
      fillFromGoal();
      setStatus(`${reason === "completed" ? "Programme terminé" : "Programme abandonné"}.${WeeklyKm.keptText("running")} Remplis le questionnaire pour créer un nouveau plan.`, "info");
    },
  });

  questions = Rhythm.form({
    counts: [2, 3, 4, 5, 6],
    suggest: () => Goals.load("running")?.frequency ?? 3,
    onChange: (rhythm) => {
      rhythmChoice = rhythm;
      // Champs masqués : désactivés aussi, pour ne pas bloquer la validation.
      const easy = rhythm === "douceur";
      goalFields.forEach((fieldset) => {
        fieldset.hidden = easy;
        fieldset.disabled = easy;
      });
      easyFields.hidden = !easy;
      easyFields.disabled = !easy;
      lock.render();
    },
  });

  window.addEventListener("luxafit:trainingchange", () => showSavedPlan());
  // Objectif, journal ou données remplacées en bloc (connexion, déconnexion) :
  // on repart des chronos, de l'objectif et du programme validé actuels.
  window.addEventListener("storage", (event) => {
    if (event.key === Goals.STORAGE_KEY || event.key === Log.STORAGE_KEY || event.key === null) showSavedPlan();
  });

  window.addEventListener("luxafit:performancechange", (event) => {
    updateTimes(event.detail);
  });
  window.addEventListener("storage", (event) => {
    if (event.key === STORAGE_KEY && event.newValue) {
      refreshFromStorage(event.newValue);
    }
  });

  showSavedPlan("Plan chargé depuis ton objectif : il s'ouvre sur ta semaine en cours.", "loaded");
})();
