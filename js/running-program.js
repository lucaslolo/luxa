(() => {
  const STORAGE_KEY = "luxa-fit-performance-v1";
  const results = document.getElementById("running-program-results");
  const status = document.querySelector("[data-running-status]");
  const form = document.querySelector("[data-running-form]");
  const distanceInput = document.querySelector("[data-running-distance]");
  const goalTimeInput = document.querySelector("[data-running-goal-time]");
  const weeklyKmInput = document.querySelector("[data-running-weekly-km]");
  const longestRunInput = document.querySelector("[data-running-longest-km]");
  const frequencyInput = document.querySelector("[data-running-frequency]");
  const dateInput = document.querySelector("[data-running-date]");
  const Log = window.LuxaTrainingLog;
  const Tracker = window.LuxaSessionTracker;
  const Goals = window.LuxaGoals;
  let viewedWeek = null;
  let lastRender = null;

  if (
    !results ||
    !status ||
    !(form instanceof HTMLFormElement) ||
    !(distanceInput instanceof HTMLSelectElement) ||
    !(goalTimeInput instanceof HTMLInputElement) ||
    !(weeklyKmInput instanceof HTMLInputElement) ||
    !(longestRunInput instanceof HTMLInputElement) ||
    !(frequencyInput instanceof HTMLSelectElement) ||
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

  function parseTime(value) {
    if (typeof value !== "string" || !/^\d{1,3}:[0-5]\d$/.test(value.trim())) {
      return null;
    }

    const [minutes, seconds] = value.trim().split(":").map(Number);
    const total = minutes * 60 + seconds;
    return total > 0 ? total : null;
  }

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

  function roundDistance(distance) {
    return Math.max(0, Math.round(distance * 10) / 10);
  }

  function createTextElement(tagName, className, text) {
    const element = document.createElement(tagName);
    if (className) element.className = className;
    element.textContent = text;
    return element;
  }

  function readTimes() {
    const times = {};
    for (const key of ["fiveKm", "tenKm"]) {
      const element = document.querySelector(`[data-running-time="${key}"]`);
      if (!(element instanceof HTMLElement)) {
        throw new Error(`Le chrono "${key}" est manquant.`);
      }

      const value = element.dataset.runningValue || element.textContent.trim();
      const seconds = parseTime(value);
      if (!seconds) {
        setStatus(
          `Le chrono ${key === "fiveKm" ? "5 km" : "10 km"} chargé depuis le Dashboard est invalide.`,
          "error",
        );
        return null;
      }
      times[key] = seconds;
    }
    return times;
  }

  function updateTimes(data) {
    const values = {};
    for (const key of ["fiveKm", "tenKm"]) {
      const seconds = parseTime(data?.[key]);
      if (!seconds) {
        setStatus(
          `Le chrono ${key === "fiveKm" ? "5 km" : "10 km"} reçu depuis le Dashboard est invalide.`,
          "error",
        );
        return false;
      }
      values[key] = data[key].trim();
    }

    Object.entries(values).forEach(([key, value]) => {
      const element = document.querySelector(`[data-running-time="${key}"]`);
      if (!(element instanceof HTMLElement)) {
        throw new Error(`Le chrono "${key}" est manquant.`);
      }
      element.dataset.runningValue = value;
      element.textContent = value;
    });

    if (!results.hidden) {
      results.hidden = true;
      setStatus(
        "Tes chronos ont changé. Génère à nouveau le plan pour actualiser les allures.",
        "info",
      );
    }
    return true;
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

  function getWeeklyVolumes(startKm, distanceKm, frequency, numberOfWeeks) {
    const flags = getProfileFlags();
    const deloadEvery = flags.senior ? 3 : 4;
    const growth = flags.lowImpact || flags.cardio ? 1.03 : 1.05;
    const volumes = [];
    let peakVolume = startKm;

    for (let index = 0; index < numberOfWeeks; index += 1) {
      const weekNumber = index + 1;
      const isFinal = weekNumber === numberOfWeeks;
      const isDeload = !isFinal && weekNumber % deloadEvery === 0;
      let totalKm;

      if (index === 0) {
        totalKm = startKm;
      } else if (isFinal) {
        const testSessionKm = distanceKm + 2.5;
        const minimumOtherRunsKm = Math.max(0, frequency - 1) * 1.5;
        totalKm = Math.max(
          peakVolume * 0.7,
          testSessionKm + minimumOtherRunsKm,
        );
      } else if (isDeload) {
        totalKm = peakVolume * 0.8;
      } else {
        peakVolume *= growth;
        totalKm = peakVolume;
      }

      volumes.push({
        index,
        weekNumber,
        totalKm: roundDistance(totalKm),
        isFinal,
        isDeload,
      });
    }
    return volumes;
  }

  function getSessionRoles(frequency, isFinal, isDeload) {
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

    if (isDeload) {
      roles.forEach((role) => {
        if (role.type === "quality" || role.type === "tempo") {
          role.type = "easy";
        }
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

    if (type === "test") {
      const warmupKm = 1.5;
      const cooldownKm = 1;
      const totalKm = context.distanceKm + warmupKm + cooldownKm;
      duration =
        warmupKm * easyPace +
        context.goalTimeSeconds +
        cooldownKm * easyPace;
      workoutType = `Test final · ${context.distanceKm} km`;
      description = `Échauffement ${formatKm(warmupKm)} à ${formatPace(
        easyPace,
      )}/km (${formatSpeed(easyPace)}), mobilité dynamique et 4 accélérations progressives. Test ${context.distanceKm} km en ${formatDuration(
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
      const intervalDistance =
        context.distanceKm === 5 || context.weekNumber < 5 ? 0.4 : 0.6;
      const recoveryDistance = roundDistance(intervalDistance * 0.5);
      const availableKm = roundDistance(distance - warmupKm - cooldownKm);
      const plannedReps = Math.min(8, 4 + Math.floor(context.weekIndex / 3));
      const reps = Math.min(
        plannedReps,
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
      const tempoKm = roundDistance(availableKm * 0.6);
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
      type !== "long" && !context.isDeload
        ? " Termine par 4 à 6 accélérations progressives de 20 s, récupération complète en marchant."
        : ""
    }`;
    return { distanceKm: distance, duration, type: workoutType, description, role: type === "long" ? "long-easy" : "easy", keyPace: pace };
  }

  function getWeekWorkouts(week, context) {
    const roles = getSessionRoles(
      context.frequency,
      week.isFinal,
      week.isDeload,
    );
    let distances;

    if (week.isFinal) {
      const testSessionKm = context.distanceKm + 2.5;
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
      ];
    } else {
      distances = splitDistance(week.totalKm, roles.map((role) => role.weight));
      const longRunIndex = roles.findIndex((role) => role.type === "long");
      if (longRunIndex !== -1) {
        const buildWeeks =
          week.weekNumber -
          1 -
          Math.floor((week.weekNumber - 1) / 4);
        const progressiveLongRun =
          context.longestRunKm + buildWeeks * 0.5;
        const targetLongRun = week.isDeload
          ? progressiveLongRun * 0.85
          : progressiveLongRun;
        const maximumLongRun =
          week.totalKm - 2 * (roles.length - 1);
        const longRunKm = roundDistance(
          Math.max(2, Math.min(targetLongRun, maximumLongRun)),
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
      }
    }

    return roles.map((role, index) =>
      makeWorkout(role.type, distances[index], {
        ...context,
        weekIndex: week.index,
        weekNumber: week.weekNumber,
      }),
    );
  }

  // Tableau d'une séance : distance, durée, allure clé et moyenne.
  function createRunTable(week, index, workout) {
    const headings = ["Séance", "Distance · durée", "Allure clé", "Moyenne"];
    const tableWrap = document.createElement("div");
    tableWrap.className = "sbd-table-wrap";
    const table = document.createElement("table");
    table.className = "sbd-program-table custom-program-table";
    table.setAttribute("aria-label", `Course semaine ${week.weekNumber}, jour ${index + 1}`);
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
    tableWrap.append(table);
    return tableWrap;
  }

  // Allures de Jack Daniels calculées sur le VDOT du chrono de la distance
  // visée. Le VDOT d'entraînement monte d'un point toutes les 4 semaines,
  // sans dépasser celui de l'objectif.
  function getVdots(times, distanceKm, goalTimeSeconds) {
    const science = window.LuxaTrainingScience;
    const current = science.vdot(distanceKm * 1000, times[distanceKm === 5 ? "fiveKm" : "tenKm"]);
    const goal = science.vdot(distanceKm * 1000, goalTimeSeconds);
    return { current, goal };
  }

  // speedFactor : vitesse réelle / vitesse prévue sur les dernières séances
  // validées (1,03 = 3 % plus rapide). Il ajuste toutes les allures.
  function getWorkoutPaces(times, distanceKm, goalPace, weekIndex, speedFactor = 1) {
    const science = window.LuxaTrainingScience;
    const currentPace = times[distanceKm === 5 ? "fiveKm" : "tenKm"] / distanceKm;
    const { current, goal } = getVdots(times, distanceKm, goalPace * distanceKm);
    const gain = Math.min(Math.max(0, goal - current), Math.floor(weekIndex / 4));
    const paces = science.paces(current + gain);
    const adjust = (pace) => pace / speedFactor;
    return {
      currentPace,
      easyPace: adjust(paces.easyFast),
      longPace: adjust((paces.easyFast + paces.easySlow) / 2),
      intervalPace: adjust(paces.interval),
      recoveryPace: adjust(paces.easySlow),
      tempoPace: adjust(paces.threshold),
    };
  }

  // Bandeau de faisabilité (même analyse que le Dashboard).
  function renderAssessment(goal, assessment, schedule) {
    const box = document.createElement("div");
    box.className = `goal-feasibility is-${assessment.verdict}`;
    box.append(
      createTextElement("p", "eyebrow", "MON OBJECTIF"),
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
  };

  function renderPlan(times, settings, goal, schedule) {
    results.replaceChildren();
    lastRender = { settings };
    const cycle = schedule ? { plan: schedule.plan, current: schedule.current } : { plan: "libre", current: 0 };
    const speed = Log ? Log.speedAdjustment("running") : { factor: 1, samples: 0 };

    const currentTime = times[settings.distanceKm === 5 ? "fiveKm" : "tenKm"];
    const currentPace = currentTime / settings.distanceKm;
    const goalPace = settings.goalTimeSeconds / settings.distanceKm;
    const weeks = getWeeklyVolumes(
      settings.weeklyKm,
      settings.distanceKm,
      settings.frequency,
      settings.weeks,
    );
    const totalPlanKm = weeks.reduce((sum, week) => sum + week.totalKm, 0);
    const heading = document.createElement("div");
    heading.className = "sbd-result-heading";
    heading.append(
      createTextElement(
        "h3",
        "",
        `Plan ${settings.distanceKm} km · objectif ${formatDuration(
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
        )}. Chrono actuel : ${formatDuration(
          currentTime,
        )} (${formatPace(currentPace)}/km, ${formatSpeed(
          currentPace,
        )}); records Dashboard 5 km ${formatDuration(
          times.fiveKm,
        )} et 10 km ${formatDuration(
          times.tenKm,
        )}; allure moyenne visée : ${formatPace(goalPace)}/km (${formatSpeed(
          goalPace,
        )}).`,
      ),
    );

    const fasterByPercent = (currentPace / goalPace - 1) * 100;
    const science = window.LuxaTrainingScience;
    const vdots = getVdots(times, settings.distanceKm, settings.goalTimeSeconds);
    const startPaces = science.paces(vdots.current);
    const otherDistance = settings.distanceKm === 5 ? 10 : 5;
    const decimal = (value) => value.toFixed(1).replace(".", ",");
    let insight = `VDOT actuel : ${decimal(vdots.current)}, VDOT de l'objectif : ${decimal(vdots.goal)} (méthode Jack Daniels). Allures de départ : facile ${formatPace(startPaces.easyFast)} à ${formatPace(startPaces.easySlow)}/km, seuil ${formatPace(startPaces.threshold)}/km, intervalles ${formatPace(startPaces.interval)}/km. Ce niveau correspond à ${formatDuration(science.predict(vdots.current, otherDistance * 1000))} sur ${otherDistance} km. Environ 80 % du volume reste en endurance facile.`;
    if (fasterByPercent > 8) {
      insight += ` Ton objectif demande une amélioration de vitesse d'environ ${Math.round(
        fasterByPercent,
      )} % par rapport au chrono actuel : il est ambitieux. Les séances restent donc calées sur ta forme actuelle, sans forcer l'allure cible dès le début.`;
    } else if (fasterByPercent <= 0) {
      insight += " Ton chrono actuel est déjà au niveau de l'objectif ou plus rapide; le test servira à le confirmer.";
    }
    if (times.fiveKm / 5 > times.tenKm / 10 + 10) {
      insight += " Les chronos 5 km et 10 km semblent incohérents : vérifie-les dans le Dashboard; les séances utilisent le chrono de la distance choisie.";
    }
    if (settings.weeklyKm < settings.distanceKm * 1.5) {
      insight += " Le test représente une grosse part de ton volume récent; privilégie la récupération et envisage plus de semaines de préparation.";
    }
    heading.append(createTextElement("p", "running-plan-insight", insight));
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
    if (goal && Goals) {
      const assessment = Goals.assess("running", goal, window.luxaFitPerformance?.getPerformance?.());
      if (assessment) results.append(renderAssessment(goal, assessment, schedule));
    }

    const weekGrid = document.createElement("div");
    weekGrid.className = "sbd-week-grid";

    weeks.forEach((week) => {
      const card = document.createElement("article");
      card.className = `sbd-week-card${week.isDeload || week.isFinal ? " is-deload" : ""}${week.index === cycle.current ? " is-current" : ""}`;
      const phase = week.isFinal
        ? "Affûtage · test final"
        : week.isDeload
          ? "Semaine allégée"
          : week.weekNumber === 1
            ? "Base"
            : week.weekNumber > settings.weeks * 0.65
              ? "Développement spécifique"
              : "Développement";
      const paces = getWorkoutPaces(
        times,
        settings.distanceKm,
        goalPace,
        week.index,
        week.index >= cycle.current ? speed.factor : 1,
      );
      const workouts = getWeekWorkouts(week, {
        ...settings,
        ...paces,
        goalTimeSeconds: settings.goalTimeSeconds,
        goalPace,
        isDeload: week.isDeload || week.isFinal,
      });
      const actualWeekKm = workouts.reduce(
        (sum, workout) => sum + workout.distanceKm,
        0,
      );

      card.append(
        createTextElement("p", "eyebrow", `SEMAINE ${week.weekNumber}${week.index === cycle.current ? " · EN COURS" : ""}`),
        createTextElement("h4", "", phase),
        createTextElement(
          "p",
          "sbd-week-meta",
          `${settings.frequency} séances · ${formatKm(
            actualWeekKm,
          )} au total${week.isDeload ? " · volume réduit" : ""}${week.isFinal ? " · test inclus" : ""}`,
        ),
      );

      // Même structure que le programme Physique : une séance par jour,
      // son tableau, puis la validation (vitesse réelle).
      const sessionGrid = document.createElement("div");
      sessionGrid.className = "custom-session-list";
      workouts.forEach((workout, index) => {
        const block = document.createElement("section");
        block.className = `custom-session${workout.role.endsWith("easy") ? " is-recovery" : ""}`;
        block.append(
          createTextElement("h5", "", `Jour ${index + 1} · ${workout.type}`),
          createTextElement("p", "custom-session-warmup", workout.description),
          createRunTable(week, index, workout),
        );
        if (Tracker) {
          block.append(
            Tracker.create({
              program: "running",
              plan: cycle.plan,
              week: week.index,
              day: index,
              title: `Course · semaine ${week.weekNumber} · jour ${index + 1}`,
              items: [
                {
                  key: `run-${workout.role}`,
                  label: `${workout.type} · ${formatKm(workout.distanceKm)} · objectif ${formatSpeed(workout.keyPace)}`,
                  kind: "run",
                  target: { speed: 3600 / workout.keyPace },
                  speedLabel: SPEED_LABELS[workout.role] || "Vitesse moyenne réalisée",
                },
              ],
            }),
          );
        }
        sessionGrid.append(block);
      });
      card.append(Tracker ? Tracker.carousel(sessionGrid) : sessionGrid);
      weekGrid.append(card);
    });

    results.append(weekGrid);
    window.LuxaProgramWeekPicker.enhance(weekGrid, {
      initial: viewedWeek ?? cycle.current,
      onChange: (index) => {
        viewedWeek = index;
      },
    });
    results.hidden = false;
  }

  function invalidatePlan(message) {
    if (!results.hidden) {
      results.hidden = true;
      setStatus(message, "info");
    }
  }

  function refreshFromStorage(value) {
    try {
      updateTimes(JSON.parse(value));
    } catch (error) {
      console.error("Impossible de lire les chronos du Dashboard.", error);
      setStatus(
        "Impossible de lire les chronos du Dashboard. Vérifie-les dans le Dashboard.",
        "error",
      );
    }
  }

  distanceInput.addEventListener("change", () => {
    goalTimeInput.placeholder =
      distanceInput.value === "5" ? "Ex. 24:00" : "Ex. 50:00";
    invalidatePlan(
      "Distance modifiée. Génère à nouveau le plan pour afficher le nouvel objectif.",
    );
  });

  form.querySelectorAll("input, select").forEach((input) => {
    input.addEventListener("input", () =>
      invalidatePlan("Tes réglages ont changé. Génère à nouveau le plan."),
    );
    input.addEventListener("change", () =>
      invalidatePlan("Tes réglages ont changé. Génère à nouveau le plan."),
    );
  });

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    if (!form.reportValidity()) {
      setStatus("Vérifie les champs signalés avant de générer le plan.", "error");
      return;
    }

    const distanceKm = Number(distanceInput.value);
    const frequency = Number(frequencyInput.value);
    const weeklyKm = Number(weeklyKmInput.value);
    const longestRunKm = Number(longestRunInput.value);
    const goalTimeSeconds = parseTime(goalTimeInput.value);
    if (
      ![5, 10].includes(distanceKm) ||
      ![2, 3, 4, 5].includes(frequency) ||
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
    const goalPace = goalTimeSeconds / distanceKm;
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

    if (!dateInput.value) {
      setStatus("Indique la date de ton test ou de ta course.", "error");
      dateInput.focus();
      return;
    }

    const times = readTimes();
    if (!times) return;
    // L'objectif est enregistré une seule fois, au même endroit que celui du
    // Dashboard : les deux pages affichent le même plan.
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
    const schedule = Goals.schedule(goal, 3, 24);
    renderPlan(times, settingsFromGoal(goal, schedule), goal, schedule);
    setStatus(
      `Plan ${distanceKm} km généré : ${schedule.weeks} semaines jusqu'au ${Goals.formatDate(goal.date)}, ${frequency} séances par semaine, test final inclus.`,
      "success",
    );
  });

  function settingsFromGoal(goal, schedule) {
    return {
      distanceKm: goal.distance,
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
    if (!goal) return null;
    distanceInput.value = String(goal.distance);
    goalTimeInput.value = formatDuration(goal.time);
    dateInput.value = goal.date;
    if (goal.weeklyKm) weeklyKmInput.value = String(goal.weeklyKm);
    if (goal.longestKm) longestRunInput.value = String(goal.longestKm);
    if (goal.frequency) frequencyInput.value = String(goal.frequency);
    return goal;
  }

  // Affiche le plan enregistré, ouvert sur la semaine en cours.
  function showSavedPlan(message) {
    const goal = fillFromGoal();
    if (!goal || !goal.weeklyKm || !goal.longestKm || !goal.frequency) return false;
    const times = readTimes();
    if (!times) return false;
    const schedule = Goals.schedule(goal, 3, 24);
    renderPlan(times, settingsFromGoal(goal, schedule), goal, schedule);
    if (message) setStatus(message, "info");
    return true;
  }

  window.addEventListener("luxafit:trainingchange", () => {
    if (!results.hidden && lastRender) showSavedPlan();
  });
  window.addEventListener("storage", (event) => {
    if (event.key === Goals.STORAGE_KEY || event.key === Log?.STORAGE_KEY) {
      if (!showSavedPlan()) fillFromGoal();
    }
  });

  window.addEventListener("luxafit:performancechange", (event) => {
    updateTimes(event.detail);
  });
  window.addEventListener("storage", (event) => {
    if (event.key === STORAGE_KEY && event.newValue) {
      refreshFromStorage(event.newValue);
    }
  });

  goalTimeInput.placeholder = "Ex. 24:00";
  if (!Goals) throw new Error("Le plan de course nécessite js/training-goals.js.");
  showSavedPlan("Plan chargé depuis ton objectif : il s'ouvre sur ta semaine en cours.");
})();
