(() => {
  const STORAGE_KEY = "luxa-fit-performance-v1";
  const squatMaxElement = document.querySelector("[data-hyrox-squat-max]");
  const fiveKmElement = document.querySelector("[data-hyrox-five-km]");
  const tenKmElement = document.querySelector("[data-hyrox-ten-km]");
  const benchElement = document.querySelector("[data-hyrox-bench]");
  const deadliftElement = document.querySelector("[data-hyrox-deadlift]");
  const sbdStatus = document.querySelector("[data-hyrox-sbd-status]");
  const results = document.getElementById("hyrox-program-results");
  const status = document.querySelector("[data-hyrox-status]");
  const profileStatus = document.querySelector(
    "[data-hyrox-program-profile-status]",
  );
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
    !Object.values(profileInputs).every(
      (input) => input instanceof HTMLSelectElement,
    )
  ) {
    throw new Error(
      "Le programme HYROX nécessite les repères de course et de force, son profil, son statut et sa zone de résultats.",
    );
  }
  if (!raceData || typeof raceData.analyze !== "function") {
    throw new Error("Les splits HYROX sont nécessaires pour adapter le programme.");
  }
  const weeks = [
    {
      phase: "Base",
      squat: { sets: 4, reps: 5, percentage: 70 },
      run: "6 × 800 m à effort contrôlé (RPE 7), récupération 2 min en trot.",
      runPace: "fiveKm",
      hybrid:
        "3 tours : 800 m de course + 500 m SkiErg ; 800 m + 20 m de poussée de traîneau ; 800 m + 12 wall balls. Enchaîne sans sprinter.",
      longRun: "40 min faciles en aisance respiratoire, puis 10 min de technique SkiErg ou rameur.",
      deload: false,
    },
    {
      phase: "Construire le volume",
      squat: { sets: 4, reps: 5, percentage: 72.5 },
      run: "7 × 800 m à effort régulier, récupération 90 s à 2 min en trot.",
      runPace: "fiveKm",
      hybrid:
        "4 tours : 800 m de course + 12 burpee broad jumps ; 800 m + 20 m de tirage de traîneau. Reste régulier sur les transitions.",
      longRun: "45 min faciles en aisance respiratoire, puis 3 × 10 wall balls propres.",
      deload: false,
    },
    {
      phase: "Développement",
      squat: { sets: 5, reps: 4, percentage: 77.5 },
      run: "5 × 1 000 m à effort régulier, récupération 2 min en trot.",
      runPace: "tenKm",
      hybrid:
        "4 tours : 1 km de course + 500 m rameur ; 1 km + 100 m farmer carry ; 1 km + 20 fentes avec sac ; 1 km + 15 wall balls.",
      longRun: "50 min faciles. Termine par 10 min de pratique légère des transitions.",
      deload: false,
    },
    {
      phase: "Semaine allégée",
      squat: { sets: 3, reps: 4, percentage: 60 },
      run: "5 × 400 m faciles, récupération 200 m en trot.",
      runPace: "easy",
      hybrid:
        "2 tours faciles : 600 m de course + 10 wall balls ; 600 m + 10 m de poussée de traîneau. Priorité à la technique.",
      longRun: "35 min faciles, sans accélération finale.",
      deload: true,
    },
    {
      phase: "Intensification",
      squat: { sets: 5, reps: 3, percentage: 82.5 },
      run: "4 × 1 200 m au seuil contrôlé (RPE 7–8), récupération 2 min en trot.",
      runPace: "tenKm",
      hybrid:
        "4 blocs : 1 km de course + 20 m de poussée de traîneau ; 1 km + 20 m de tirage ; 1 km + 500 m SkiErg ; 1 km + 20 fentes avec sac.",
      longRun: "55 min faciles en aisance respiratoire.",
      deload: false,
    },
    {
      phase: "Force et endurance",
      squat: { sets: 5, reps: 3, percentage: 85 },
      run: "3 × 1 600 m à effort contrôlé, récupération 3 min en trot.",
      runPace: "tenKm",
      hybrid:
        "4 tours : 800 m de course + 100 m farmer carry ; 800 m + 500 m rameur ; 800 m + 20 fentes avec sac ; 800 m + 15 wall balls. Garde une technique nette.",
      longRun: "60 min faciles, sans chercher à battre un chrono.",
      deload: false,
    },
    {
      phase: "Enchaînement spécifique",
      squat: { sets: 4, reps: 3, percentage: 80 },
      run: "4 × 1 000 m à effort de course contrôlé, récupération 2 min en trot.",
      runPace: "hyrox",
      hybrid:
        "Simulation partielle : 4 × (1 km de course + une station différente : SkiErg, traîneau, farmer carry, wall balls). Intensité RPE 7–8, transitions efficaces.",
      longRun: "50 min faciles. La séance hybride est la seule séance dure de la semaine.",
      deload: false,
    },
    {
      phase: "Affûtage",
      squat: { sets: 3, reps: 3, percentage: 65 },
      run: "4 × 400 m toniques mais faciles, récupération complète en marchant ou en trottant.",
      runPace: "tenKm",
      hybrid:
        "3 tours légers : 800 m de course + une station au choix. Effort RPE 6–7, arrête avant la dégradation de la technique.",
      longRun: "35 min faciles. Termine le bloc frais, pas épuisé.",
      deload: true,
    },
  ];

  function setStatus(message, state) {
    status.textContent = message;
    status.dataset.state = state;
  }

  function formatWeight(weight) {
    return new Intl.NumberFormat("fr-FR", {
      maximumFractionDigits: 1,
    }).format(weight);
  }

  function syncProfileControls() {
    const profile = raceData.getSnapshot().profile;
    for (const [key, input] of Object.entries(profileInputs)) {
      input.value = profile[key];
    }

    const mixedOption = profileInputs.gender.querySelector(
      'option[value="mixed"]',
    );
    if (!mixedOption) {
      throw new Error("L’option Doubles Mixte est manquante.");
    }
    mixedOption.disabled = profile.format !== "doubles";
    profileInputs.gender.options[0].textContent =
      profile.format === "doubles" ? "Homme-Homme" : "Homme";
    profileInputs.gender.options[1].textContent =
      profile.format === "doubles" ? "Femme-Femme" : "Femme";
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
    const resetMixedCategory =
      nextProfile.format === "solo" && nextProfile.gender === "mixed";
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

  function parseRunTime(value) {
    if (typeof value !== "string" || !/^\d{1,4}:[0-5]\d$/.test(value)) {
      return null;
    }

    const [minutes, seconds] = value.split(":").map(Number);
    const total = minutes * 60 + seconds;
    return total > 0 ? total : null;
  }

  function formatPace(secondsPerKilometer) {
    const rounded = Math.round(secondsPerKilometer);
    const minutes = Math.floor(rounded / 60);
    const seconds = String(rounded % 60).padStart(2, "0");
    return `${minutes}:${seconds}`;
  }

  function getDisplayedRunPerformance() {
    return {
      fiveKm: fiveKmElement.textContent.trim(),
      tenKm: tenKmElement.textContent.trim(),
      hasSavedSbd: false,
    };
  }

  function readPerformanceData(serialized) {
    const stored =
      serialized === undefined
        ? window.localStorage.getItem(STORAGE_KEY)
        : serialized;
    if (stored === null) {
      return {
        ...(window.luxaFitPerformance?.getDefaults() ??
          getDisplayedRunPerformance()),
        hasSavedSbd: false,
      };
    }
    return { ...JSON.parse(stored), hasSavedSbd: true };
  }

  function textElement(tagName, className, text) {
    const element = document.createElement(tagName);
    if (className) element.className = className;
    element.textContent = text;
    return element;
  }

  function getStationFocus(profile, weekIndex, week) {
    const priorities = profile.hasStationBenchmarks
      ? profile.prioritizedStations
          .filter((station) => station.benchmarkDifferencePercent > 5)
          .slice(0, 3)
      : profile.prioritizedStations.slice(0, 3);
    if (!priorities.length) {
      if (!profile.stationTimesEntered) {
        return "Aucun temps de station saisi; garde le circuit prévu sans ajouter de bloc ciblé.";
      }
      return `Aucune station ne dépasse la moyenne ${profile.benchmarkGroup}; garde le circuit prévu sans ajouter de bloc.`;
    }

    const baseSets = [2, 3, 3, 1, 3, 3, 2, 1][weekIndex];
    const prescriptions = {
      skiErg: (sets) => `${sets} × 250 m SkiErg à RPE 6–7`,
      sledPush: (sets) => `${sets} × 12,5 m de sled push technique`,
      sledPull: (sets) => `${sets} × 12,5 m de sled pull technique`,
      burpees: (sets) => `${sets} × 10 m de burpee broad jump propre`,
      row: (sets) => `${sets} × 250 m de rameur à cadence régulière`,
      farmersCarry: (sets) => `${sets} × 50 m de farmer carry contrôlé`,
      sandbagLunges: (sets) => `${sets} × 25 m de fentes avec sac`,
      wallBalls: (sets) => `${sets} × 15 wall balls à cadence stable`,
    };
    const focus = priorities.map((station, index) => {
      const sets = week.deload
        ? 1
        : Math.max(1, baseSets - (index > 0 ? 1 : 0));
      const prescription = prescriptions[station.key];
      if (!prescription) {
        throw new Error(`Prescription HYROX manquante : ${station.key}.`);
      }
      return `${station.exercise}: ${prescription(sets)}`;
    });

    const basis = profile.hasStationBenchmarks
      ? `priorités ${profile.benchmarkGroup}`
      : `priorités provisoires par temps brut pour ${profile.benchmarkGroup}`;
    return `Remplace les blocs de station accessoires (ne les ajoute pas au volume du circuit) par ces ${basis} : ${focus.join(
      "; ",
    )}.`;
  }

  // Mouvements de force adaptés au profil du Dashboard (âge, douleurs, matériel).
  const LIFTS = {
    squat: { label: "Squat", id: "back-squat", pattern: "squat" },
    bench: { label: "Développé couché", id: "bench", pattern: "hpush" },
    deadlift: { label: "Soulevé de terre", id: "deadlift", pattern: "hinge" },
  };
  function getStrengthProfile() {
    const Profile = window.LuxaAthleteProfile;
    const Exercises = window.LuxaExercises;
    const lifts = {};
    let conservative = false;
    if (!Profile || !Exercises) {
      Object.keys(LIFTS).forEach((key) => { lifts[key] = { substitute: false }; });
      return { lifts, conservative, swaps: [] };
    }
    const { profile, saved } = Profile.load();
    const flags = saved ? Profile.flags(profile) : {};
    conservative = Boolean(flags.conservative);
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
    return { lifts, conservative, swaps };
  }

  function renderProgram(performance) {
    results.replaceChildren();
    const strengthProfile = getStrengthProfile();

    const raceProfile = raceData.analyze();
    const fiveKmPace = performance.fiveKmSeconds / 5;
    const tenKmPace = performance.tenKmSeconds / 10;
    const combinedRunPace = (fiveKmPace + tenKmPace) / 2;
    const fiveKmPaceLabel = `${formatPace(fiveKmPace)} min/km`;
    const tenKmPaceLabel = `${formatPace(tenKmPace)} min/km`;
    const hyroxPaceRange = `${formatPace(combinedRunPace + 15)}–${formatPace(
      combinedRunPace + 30,
    )} min/km`;
    const easyPaceRange = `${formatPace(tenKmPace + 60)}–${formatPace(
      tenKmPace + 90,
    )} min/km`;
    const benchPercentages = [60, 62.5, 65, 55, 67.5, 70, 65, 55];
    const deadliftPercentages = [65, 67.5, 70, 55, 72.5, 75, 70, 60];
    const hasSavedSbd = [
      performance.benchMax,
      performance.squatMax,
      performance.deadliftMax,
    ].every((value) => Number.isFinite(value) && value > 0);
    const [slowestRun, nextSlowestRun] = raceProfile.slowestRuns;
    const priorityStations = raceProfile.hasStationBenchmarks
      ? raceProfile.prioritizedStations
          .filter((station) => station.benchmarkDifferencePercent > 5)
          .slice(0, 3)
      : raceProfile.prioritizedStations.slice(0, 3);
    const stationPriorityInsight = !raceProfile.stationTimesEntered
      ? "Aucun temps de station saisi; les priorités pourront être adaptées quand tu en renseigneras."
      : raceProfile.hasStationBenchmarks
      ? priorityStations.length
        ? `Priorités vs moyenne ${raceProfile.benchmarkGroup} : ${priorityStations
          .map(
            (station) =>
              `${station.exercise} (${formatPace(
                station.seconds,
              )} vs ${formatPace(
                station.benchmarkSeconds,
              )}, +${Math.round(
                station.benchmarkDifferencePercent,
              )}%)`,
          )
          .join(", ")}.`
        : `Aucune station ne dépasse de plus de 5 % la moyenne ${raceProfile.benchmarkGroup}.`
      : `Pas de moyennes enregistrées pour ${raceProfile.benchmarkGroup}; priorités provisoires par temps brut (formats différents) : ${priorityStations
          .map(
            (station) =>
              `${station.exercise} (${formatPace(station.seconds)})`,
          )
          .join(", ")}.`;
    const burpeePenaltyNote = ` Pénalité : ${raceProfile.penaltySeconds}s.`;
    const runLapWarning = raceProfile.suspiciousRuns
      .map((run) => `${run.label} (${formatPace(run.seconds)})`)
      .join(", ");
    const runLapNote = runLapWarning
      ? `Le split ${runLapWarning} est incohérent avec le Best Run Lap`
      : "Aucun split de course n'est plus rapide que le Best Run Lap indiqué";
    const runReferenceLabel = raceProfile.runBaselineFallback
      ? "tours les plus lents"
      : "tours valides les plus lents";
    const raceInsight = `Analyse des splits : ${slowestRun.label} (${formatPace(
      slowestRun.seconds,
    )}/km) puis ${nextSlowestRun.label} (${formatPace(
      nextSlowestRun.seconds,
    )}/km) sont les ${runReferenceLabel}. ${stationPriorityInsight} Roxzone : ${formatPace(
      raceProfile.roxzoneSeconds,
    )}; répète les transitions pour gagner du temps.${burpeePenaltyNote} ${runLapNote}. Repères course : 5 km à ${fiveKmPaceLabel}, 10 km à ${tenKmPaceLabel}; cible HYROX ${hyroxPaceRange}, estimée à partir de la moyenne des deux allures.`;

    const heading = document.createElement("div");
    heading.className = "sbd-result-heading";
    heading.append(
      textElement("h3", "", "Bloc HYROX · 8 semaines"),
      textElement(
        "p",
        "",
        `4 séances par semaine : force, course, travail hybride sous fatigue et endurance facile. Profil : ${raceData.getSnapshot().benchmarkGroup}.`,
      ),
      textElement("p", "hyrox-race-insight", raceInsight),
    );
    if (strengthProfile.swaps.length) {
      heading.append(
        textElement("p", "hyrox-race-insight", `Force adaptée à ton profil : ${strengthProfile.swaps.join(" ; ")}.`),
      );
    }
    results.append(heading);

    const weekGrid = document.createElement("div");
    weekGrid.className = "sbd-week-grid";

    weeks.forEach((week, index) => {
      const card = document.createElement("article");
      card.className = `sbd-week-card${week.deload ? " is-deload" : ""}`;
      card.append(
        textElement("p", "eyebrow", `SEMAINE ${index + 1}`),
        textElement("h4", "", week.phase),
        textElement(
          "p",
          "sbd-week-meta",
          "4 séances · espace les séances difficiles avec au moins un jour facile ou de repos.",
        ),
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

      const getLoad = (oneRepMax, percentage) =>
        Math.round((oneRepMax * (percentage / 100)) / 2.5) * 2.5;
      // Plafond d'intensité pour les profils prudents (âge, cœur, IMC élevé).
      const cap = (percentage) => (strengthProfile.conservative ? Math.min(percentage, 70) : percentage);
      const liftText = (key, label, sets, reps, oneRepMax, percentage) => {
        const lift = strengthProfile.lifts[key];
        if (lift.substitute) return `${lift.name} ${sets} × 8–10 à RPE 7`;
        return hasSavedSbd
          ? `${label} ${sets} × ${reps} à ${cap(percentage)} % du 1RM (≈ ${formatWeight(getLoad(oneRepMax, cap(percentage)))} kg)`
          : `${label} ${sets} × ${Math.max(reps, 8)} à RPE 6`;
      };
      const strengthDetails = `${[
        liftText("squat", "Squat", week.squat.sets, week.squat.reps, performance.squatMax, week.squat.percentage),
        liftText("bench", "développé couché", 3, 8, performance.benchMax, benchPercentages[index]),
        liftText("deadlift", "soulevé de terre", 3, 5, performance.deadliftMax, deadliftPercentages[index]),
      ].join(", ")}. Garde 2–3 répétitions en réserve et repose-toi 2–3 min.${hasSavedSbd ? "" : " Enregistre tes 1RM dans le Dashboard pour obtenir des charges précises."}`;
      const body = document.createElement("tbody");
      const sessions = [
        [
          "Séance 1",
          "Force · SBD",
          `Échauffement général 8–10 min, puis séries de montée en charge. ${strengthDetails} Puis gainage 3 séries.`,
        ],
        [
          "Séance 2",
          "Course · qualité",
          `${week.run} Repère : ${week.runPace === "easy" ? `allure facile ${easyPaceRange}` : week.runPace === "hyrox" ? `allure HYROX ${hyroxPaceRange}` : week.runPace === "fiveKm" ? `allure 5 km ${fiveKmPaceLabel}` : `allure 10 km ${tenKmPaceLabel}`}. Cherche une allure homogène, surtout sur les tours 2 et 8. Échauffement 10–15 min et retour au calme 10 min.`,
        ],
        [
          "Séance 3",
          "HYROX sous fatigue",
          `${week.hybrid} ${getStationFocus(
            raceProfile,
            index,
            week,
          )} Répète les transitions sans pause inutile. Allure sur les portions courues : ${week.deload ? `facile ${easyPaceRange}` : hyroxPaceRange}.`,
        ],
        [
          "Séance 4",
          "Endurance · récupération",
          `${week.longRun} Allure facile indicative : ${easyPaceRange}.`,
        ],
      ];

      sessions.forEach((session) => {
        const row = document.createElement("tr");
        session.forEach((value, cellIndex) => {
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

  function updatePerformance(data, saved = data.hasSavedSbd === true) {
    const fiveKmSeconds = parseRunTime(data.fiveKm);
    const tenKmSeconds = parseRunTime(data.tenKm);
    if (!fiveKmSeconds || !tenKmSeconds) {
      setStatus(
        "Les chronos 5 km et 10 km du Dashboard doivent être valides pour calculer les allures.",
        "error",
      );
      return false;
    }

    const sbd = {
      benchMax: Number(data.bench),
      squatMax: Number(data.squat),
      deadliftMax: Number(data.deadlift),
    };
    const hasSavedSbd =
      saved &&
      Object.values(sbd).every(
        (value) => Number.isFinite(value) && value >= 0.5 && value <= 1000,
      );

    fiveKmElement.textContent = data.fiveKm;
    tenKmElement.textContent = data.tenKm;
    benchElement.textContent = hasSavedSbd
      ? formatWeight(sbd.benchMax)
      : "—";
    squatMaxElement.textContent = hasSavedSbd
      ? formatWeight(sbd.squatMax)
      : "—";
    deadliftElement.textContent = hasSavedSbd
      ? formatWeight(sbd.deadliftMax)
      : "—";
    sbdStatus.textContent = hasSavedSbd
      ? "Repères SBD enregistrés : les charges du programme s’adaptent à tes 1RM."
      : "Enregistre tes repères SBD dans le Dashboard pour calculer les charges; le programme utilise des variantes à RPE en attendant.";
    currentPerformance = {
      fiveKmSeconds,
      tenKmSeconds,
      ...sbd,
    };
    renderProgram(currentPerformance);
    return true;
  }

  let initialData;
  let performanceLoadWarning = "";
  try {
    initialData = readPerformanceData();
  } catch (error) {
    console.error("Impossible de lire les repères du Dashboard.", error);
    initialData = {
      ...(window.luxaFitPerformance?.getDefaults() ??
        getDisplayedRunPerformance()),
      hasSavedSbd: false,
    };
    performanceLoadWarning =
      "Les données enregistrées sont illisibles; les chronos par défaut sont utilisés, sans charges SBD.";
  }
  if (!updatePerformance(initialData)) {
    throw new Error("Les chronos de course du Dashboard ne sont pas valides.");
  }
  syncProfileControls();
  Object.values(profileInputs).forEach((input) =>
    input.addEventListener("change", handleProfileChange),
  );

  setStatus(
    performanceLoadWarning ||
      "Programme personnalisé selon tes chronos, ton profil et tes splits HYROX.",
    performanceLoadWarning ? "error" : "success",
  );

  window.addEventListener("luxafit:performancechange", (event) => {
    if (updatePerformance(event.detail, true)) {
      setStatus(
        "Programme actualisé avec tes nouvelles performances.",
        "success",
      );
    }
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
    if (event.key !== STORAGE_KEY) return;

    try {
      const data = readPerformanceData(event.newValue);
      if (updatePerformance(data)) {
        setStatus("Programme actualisé avec tes performances enregistrées.", "success");
      }
    } catch (error) {
      console.error("Impossible de lire les repères du Dashboard.", error);
      setStatus("Impossible de lire les repères du Dashboard.", "error");
    }
  });
})();
