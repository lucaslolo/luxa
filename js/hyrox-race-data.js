(() => {
  const storageKey = "luxa-fit-hyrox-race-v1";
  const defaultData = {
    version: 1,
    profile: {
      format: "solo",
      division: "open",
      gender: "men",
      ageGroup: "16-24",
    },
    segments: [
      { id: "run1", kind: "run", label: "Running 1", seconds: 204 },
      {
        id: "skiErg",
        kind: "station",
        key: "skiErg",
        label: "1000m SkiErg",
        exercise: "SkiErg",
        seconds: null,
      },
      { id: "run2", kind: "run", label: "Running 2", seconds: 364 },
      {
        id: "sledPush",
        kind: "station",
        key: "sledPush",
        label: "50m Sled Push",
        exercise: "Sled Push",
        seconds: null,
      },
      { id: "run3", kind: "run", label: "Running 3", seconds: 311 },
      {
        id: "sledPull",
        kind: "station",
        key: "sledPull",
        label: "50m Sled Pull",
        exercise: "Sled Pull",
        seconds: null,
      },
      { id: "run4", kind: "run", label: "Running 4", seconds: 323 },
      {
        id: "burpees",
        kind: "station",
        key: "burpees",
        label: "80m Burpee Broad Jump",
        exercise: "Burpee Broad Jump",
        seconds: null,
      },
      { id: "run5", kind: "run", label: "Running 5", seconds: 312 },
      {
        id: "row",
        kind: "station",
        key: "row",
        label: "1000m Row",
        exercise: "Row",
        seconds: null,
      },
      { id: "run6", kind: "run", label: "Running 6", seconds: 310 },
      {
        id: "farmersCarry",
        kind: "station",
        key: "farmersCarry",
        label: "200m Farmers Carry",
        exercise: "Farmers Carry",
        seconds: null,
      },
      { id: "run7", kind: "run", label: "Running 7", seconds: 309 },
      {
        id: "sandbagLunges",
        kind: "station",
        key: "sandbagLunges",
        label: "100m Sandbag Lunges",
        exercise: "Sandbag Lunges",
        seconds: null,
      },
      { id: "run8", kind: "run", label: "Running 8", seconds: 344 },
      {
        id: "wallBalls",
        kind: "station",
        key: "wallBalls",
        label: "Wall Balls",
        exercise: "Wall Balls",
        seconds: null,
      },
    ],
    runTotalSeconds: 2473,
    roxzoneSeconds: 505,
    bestRunSeconds: 309,
    penaltySeconds: 15,
  };
  const ageGroups = [
    "16-24",
    "25-29",
    "30-34",
    "35-39",
    "40-44",
    "45-49",
    "50-54",
    "55-59",
    "60-64",
    "65-69",
    "70+",
  ];
  const benchmarkSets = [
    {
      profile: {
        format: "solo",
        division: "open",
        gender: "men",
        ageGroup: "16-24",
      },
      label: "Solo Homme Open 16–24",
      stationBenchmarkTotalSeconds: 2304,
      stationTimes: {
        skiErg: 275,
        sledPush: 187,
        sledPull: 299,
        burpees: 336,
        row: 293,
        farmersCarry: 131,
        sandbagLunges: 320,
        wallBalls: 431,
      },
    },
  ];
  const summaryKeys = [
    "runTotalSeconds",
    "roxzoneSeconds",
    "bestRunSeconds",
  ];

  function cloneData(data) {
    return {
      ...data,
      profile: { ...data.profile },
      segments: data.segments.map((segment) => ({ ...segment })),
    };
  }

  function validateProfile(profile = defaultData.profile) {
    if (
      !profile ||
      !["solo", "doubles"].includes(profile.format) ||
      !["open", "pro"].includes(profile.division) ||
      !["men", "women", "mixed"].includes(profile.gender) ||
      !ageGroups.includes(profile.ageGroup) ||
      (profile.format === "solo" && profile.gender === "mixed")
    ) {
      throw new Error("Le profil HYROX sélectionné est invalide.");
    }

    return {
      format: profile.format,
      division: profile.division,
      gender: profile.gender,
      ageGroup: profile.ageGroup,
    };
  }

  function getBenchmarkSet(profile) {
    return benchmarkSets.find((benchmark) =>
      Object.keys(benchmark.profile).every(
        (key) => benchmark.profile[key] === profile[key],
      ),
    );
  }

  function getProfileLabel(profile) {
    const format = profile.format === "solo" ? "Solo" : "Doubles";
    const gender =
      profile.gender === "men"
        ? "Homme"
        : profile.gender === "women"
          ? "Femme"
          : "Mixte";
    const division = profile.division === "open" ? "Open" : "Pro";
    return `${format} ${gender} ${division} ${profile.ageGroup.replace(
      "-",
      "–",
    )}`;
  }

  function isValidSeconds(value, allowZero = false) {
    return (
      Number.isInteger(value) &&
      value >= (allowZero ? 0 : 1) &&
      value <= 86400
    );
  }

  function validateStoredData(data) {
    if (
      !data ||
      data.version !== defaultData.version ||
      !Array.isArray(data.segments) ||
      data.segments.length !== defaultData.segments.length
    ) {
      throw new Error("Le format des performances HYROX enregistrées est invalide.");
    }

    const segments = defaultData.segments.map((defaultSegment, index) => {
      const savedSegment = data.segments[index];
      const missingOptionalStationTime =
        defaultSegment.kind === "station" && savedSegment?.seconds === null;
      if (
        !savedSegment ||
        savedSegment.id !== defaultSegment.id ||
        (!missingOptionalStationTime && !isValidSeconds(savedSegment.seconds))
      ) {
        throw new Error("Un temps HYROX enregistré est invalide.");
      }
      return { ...defaultSegment, seconds: savedSegment.seconds };
    });

    if (
      !summaryKeys.every((key) => isValidSeconds(data[key])) ||
      !isValidSeconds(data.penaltySeconds, true) ||
      data.penaltySeconds > 3600
    ) {
      throw new Error("Un total ou une pénalité HYROX enregistré est invalide.");
    }

    return {
      version: defaultData.version,
      profile: validateProfile(data.profile ?? defaultData.profile),
      segments,
      runTotalSeconds: data.runTotalSeconds,
      roxzoneSeconds: data.roxzoneSeconds,
      bestRunSeconds: data.bestRunSeconds,
      penaltySeconds: data.penaltySeconds,
    };
  }

  function readStoredData() {
    const serialized = window.localStorage.getItem(storageKey);
    return serialized === null
      ? cloneData(defaultData)
      : validateStoredData(JSON.parse(serialized));
  }

  let currentData = cloneData(defaultData);
  let loadWarning = "";
  try {
    currentData = readStoredData();
  } catch (error) {
    console.error("Impossible de charger les temps HYROX enregistrés.", error);
    loadWarning =
      "Les données enregistrées n'ont pas pu être lues; les temps initiaux sont affichés. Corrige un temps pour rétablir la sauvegarde.";
  }

  function getSnapshot() {
    const snapshot = cloneData(currentData);
    const benchmarkSet = getBenchmarkSet(snapshot.profile);
    return {
      ...snapshot,
      benchmarkGroup: benchmarkSet?.label ?? getProfileLabel(snapshot.profile),
      hasStationBenchmarks: Boolean(benchmarkSet),
      stationBenchmarkTotalSeconds:
        benchmarkSet?.stationBenchmarkTotalSeconds ?? null,
      segments: snapshot.segments.map((segment) => ({
        ...segment,
        benchmarkSeconds:
          segment.kind === "station"
            ? benchmarkSet?.stationTimes[segment.key] ?? null
            : null,
      })),
    };
  }

  function getCurrentState() {
    return cloneData(currentData);
  }

  function commit(nextData) {
    try {
      window.localStorage.setItem(storageKey, JSON.stringify(nextData));
    } catch (error) {
      console.error("Impossible d'enregistrer les temps HYROX.", error);
      throw new Error(
        "La modification n'a pas été sauvegardée. Vérifie les réglages de stockage du navigateur.",
        { cause: error },
      );
    }
    currentData = nextData;
    loadWarning = "";
    // Prévient la synchronisation du compte (js/account.js).
    window.dispatchEvent(new CustomEvent("luxafit:hyroxchange"));
  }

  function updateSegment(id, seconds) {
    const nextData = getCurrentState();
    const segment = nextData.segments.find((item) => item.id === id);
    if (!segment) throw new Error(`Segment HYROX inconnu : ${id}.`);
    const clearOptionalStationTime =
      segment.kind === "station" && seconds === null;
    if (!clearOptionalStationTime && !isValidSeconds(seconds)) {
      throw new RangeError("Le temps doit être compris entre 1 seconde et 24 heures.");
    }
    segment.seconds = seconds;
    commit(nextData);
  }

  function updateSummary(key, seconds) {
    if (!summaryKeys.includes(key)) {
      throw new Error(`Total HYROX non modifiable : ${key}.`);
    }
    if (!isValidSeconds(seconds)) {
      throw new RangeError("Le temps doit être compris entre 1 seconde et 24 heures.");
    }
    const nextData = getCurrentState();
    nextData[key] = seconds;
    commit(nextData);
  }

  function updatePenalty(seconds) {
    if (!isValidSeconds(seconds, true) || seconds > 3600) {
      throw new RangeError("La pénalité doit être comprise entre 0 et 3 600 secondes.");
    }
    const nextData = getCurrentState();
    nextData.penaltySeconds = seconds;
    commit(nextData);
  }

  function updateProfile(profile) {
    const nextData = getCurrentState();
    nextData.profile = validateProfile(profile);
    commit(nextData);
  }

  function reload() {
    currentData = readStoredData();
    loadWarning = "";
    return getSnapshot();
  }

  function analyze(penaltySeconds = currentData.penaltySeconds) {
    if (
      !Number.isInteger(penaltySeconds) ||
      penaltySeconds < 0 ||
      penaltySeconds > 3600
    ) {
      throw new RangeError("La pénalité doit être comprise entre 0 et 3 600 secondes.");
    }

    const snapshot = getSnapshot();
    const runs = snapshot.segments.filter(
      (segment) => segment.kind === "run",
    );
    const allStations = snapshot.segments.filter(
      (segment) => segment.kind === "station",
    );
    const stations = allStations.filter((segment) =>
      Number.isInteger(segment.seconds),
    );
    const stationTimesComplete = stations.length === allStations.length;
    const hasStationBenchmarks = snapshot.hasStationBenchmarks;
    const validRuns = runs.filter(
      (segment) => segment.seconds >= currentData.bestRunSeconds,
    );
    const runBaselineFallback = validRuns.length === 0;
    const runsForMedian = validRuns.length ? validRuns : runs;
    const sortedRuns = runsForMedian
      .map((segment) => segment.seconds)
      .sort((first, second) => first - second);
    const middle = Math.floor(sortedRuns.length / 2);
    const medianRunSeconds =
      sortedRuns.length % 2 === 0
        ? (sortedRuns[middle - 1] + sortedRuns[middle]) / 2
        : sortedRuns[middle];
    const prioritizedStations = stations
      .map((station) => {
        const benchmarkDifferenceSeconds = hasStationBenchmarks
          ? station.seconds - station.benchmarkSeconds
          : null;
        return {
          ...station,
          benchmarkDifferenceSeconds,
          benchmarkDifferencePercent: hasStationBenchmarks
            ? (benchmarkDifferenceSeconds / station.benchmarkSeconds) * 100
            : null,
          adjustedSeconds:
            station.seconds +
            (station.key === "burpees" ? penaltySeconds : 0),
        };
      })
      .sort((first, second) =>
        hasStationBenchmarks
          ? second.benchmarkDifferenceSeconds -
            first.benchmarkDifferenceSeconds
          : second.seconds - first.seconds,
      );
    const runSplitTotal = runs.reduce(
      (total, segment) => total + segment.seconds,
      0,
    );

    return {
      runs,
      stations,
      validRuns,
      runBaselineFallback,
      suspiciousRuns: runs.filter(
        (segment) => segment.seconds < currentData.bestRunSeconds,
      ),
      slowestRuns: runsForMedian
        .slice()
        .sort((first, second) => second.seconds - first.seconds),
      medianRunSeconds,
      prioritizedStations,
      profile: snapshot.profile,
      benchmarkGroup: snapshot.benchmarkGroup,
      hasStationBenchmarks,
      stationTimesComplete,
      stationTimesEntered: stations.length,
      stationTimesTotal: allStations.length,
      stationBenchmarkTotalSeconds: snapshot.stationBenchmarkTotalSeconds,
      stationBenchmarkSumSeconds:
        hasStationBenchmarks && stationTimesComplete
          ? stations.reduce(
              (total, station) => total + station.benchmarkSeconds,
              0,
            )
          : null,
      stationBenchmarkDifferenceSeconds:
        hasStationBenchmarks && stationTimesComplete
          ? stations.reduce(
              (total, station) => total + station.benchmarkSeconds,
              0,
            ) - snapshot.stationBenchmarkTotalSeconds
          : null,
      runSplitTotal,
      runSplitDifference: runSplitTotal - currentData.runTotalSeconds,
      runAverageSeconds: currentData.runTotalSeconds / runs.length,
      runTotalSeconds: currentData.runTotalSeconds,
      roxzoneSeconds: currentData.roxzoneSeconds,
      bestRunSeconds: currentData.bestRunSeconds,
      penaltySeconds,
      stationTotalSeconds: stations.reduce(
        (total, station) => total + station.seconds,
        0,
      ),
    };
  }

  window.luxaHyroxRaceData = Object.freeze({
    storageKey,
    analyze,
    getSnapshot,
    getLoadWarning: () => loadWarning,
    updateSegment,
    updateSummary,
    updatePenalty,
    updateProfile,
    reload,
  });
})();
