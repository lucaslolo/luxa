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
      { id: "run1", kind: "run", label: "Running 1", seconds: null },
      {
        id: "skiErg",
        kind: "station",
        key: "skiErg",
        label: "1000m SkiErg",
        exercise: "SkiErg",
        seconds: null,
      },
      { id: "run2", kind: "run", label: "Running 2", seconds: null },
      {
        id: "sledPush",
        kind: "station",
        key: "sledPush",
        label: "50m Sled Push",
        exercise: "Sled Push",
        seconds: null,
      },
      { id: "run3", kind: "run", label: "Running 3", seconds: null },
      {
        id: "sledPull",
        kind: "station",
        key: "sledPull",
        label: "50m Sled Pull",
        exercise: "Sled Pull",
        seconds: null,
      },
      { id: "run4", kind: "run", label: "Running 4", seconds: null },
      {
        id: "burpees",
        kind: "station",
        key: "burpees",
        label: "80m Burpee Broad Jump",
        exercise: "Burpee Broad Jump",
        seconds: null,
      },
      { id: "run5", kind: "run", label: "Running 5", seconds: null },
      {
        id: "row",
        kind: "station",
        key: "row",
        label: "1000m Row",
        exercise: "Row",
        seconds: null,
      },
      { id: "run6", kind: "run", label: "Running 6", seconds: null },
      {
        id: "farmersCarry",
        kind: "station",
        key: "farmersCarry",
        label: "200m Farmers Carry",
        exercise: "Farmers Carry",
        seconds: null,
      },
      { id: "run7", kind: "run", label: "Running 7", seconds: null },
      {
        id: "sandbagLunges",
        kind: "station",
        key: "sandbagLunges",
        label: "100m Sandbag Lunges",
        exercise: "Sandbag Lunges",
        seconds: null,
      },
      { id: "run8", kind: "run", label: "Running 8", seconds: null },
      {
        id: "wallBalls",
        kind: "station",
        key: "wallBalls",
        label: "Wall Balls",
        exercise: "Wall Balls",
        seconds: null,
      },
    ],
    runTotalSeconds: null,
    roxzoneSeconds: null,
    bestRunSeconds: null,
    penaltySeconds: 0,
    // Course choisie dans js/hyrox-events.js, ou null.
    raceId: null,
  };
  // Anciennes valeurs de départ (une course de l'auteur), enregistrées dans le
  // compte dès qu'un membre changeait sa division. Intactes et sans aucun
  // temps de station, elles ne sont pas les temps du membre : ignorées.
  const OLD_DEFAULTS = {
    runs: [204, 364, 311, 323, 312, 310, 309, 344],
    runTotalSeconds: 2473,
    roxzoneSeconds: 505,
    bestRunSeconds: 309,
  };
  function isOldDefault(data) {
    const runs = data.segments.filter((segment) => segment.kind === "run");
    return (
      runs.every((run, index) => run.seconds === OLD_DEFAULTS.runs[index]) &&
      data.segments.every((segment) => segment.kind === "run" || segment.seconds === null) &&
      ["runTotalSeconds", "roxzoneSeconds", "bestRunSeconds"].every((key) => data[key] === OLD_DEFAULTS[key])
    );
  }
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
  // Répartition d'un chrono HYROX entre les huit stations, en secondes : profil
  // rapide (1 h) et profil moyen (1 h 45 et plus). Mêmes valeurs et même calcul
  // que stationShare dans js/hyrox-program.js (vérifié par un test).
  const STATION_PROFILES = {
    skiErg: { fast: 220, average: 275 },
    sledPush: { fast: 150, average: 187 },
    sledPull: { fast: 200, average: 299 },
    burpees: { fast: 170, average: 336 },
    row: { fast: 230, average: 293 },
    farmersCarry: { fast: 80, average: 131 },
    sandbagLunges: { fast: 220, average: 320 },
    wallBalls: { fast: 210, average: 431 },
  };
  // Temps estimé de chaque station pour ce chrono total.
  function stationTargets(totalSeconds) {
    const mix = Math.min(1, Math.max(0, (totalSeconds - 3600) / (6300 - 3600)));
    const shape = Object.entries(STATION_PROFILES).map(([key, { fast, average }]) => [key, fast + (average - fast) * mix]);
    const sum = shape.reduce((total, [, seconds]) => total + seconds, 0);
    const runShare = 0.5 - 0.03 * mix;
    const roxShare = 0.055 + 0.03 * mix;
    const stations = totalSeconds * (1 - runShare - roxShare);
    return Object.fromEntries(shape.map(([key, seconds]) => [key, Math.round((stations * seconds) / sum)]));
  }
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

  const isRaceId = (value) => typeof value === "string" && /^\d{4}-\d{2}-\d{2}-[a-z0-9-]{1,60}$/.test(value);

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
      const missingTime = savedSegment?.seconds === null;
      if (
        !savedSegment ||
        savedSegment.id !== defaultSegment.id ||
        (!missingTime && !isValidSeconds(savedSegment.seconds))
      ) {
        throw new Error("Un temps HYROX enregistré est invalide.");
      }
      return { ...defaultSegment, seconds: savedSegment.seconds };
    });

    if (
      !summaryKeys.every((key) => data[key] === null || isValidSeconds(data[key])) ||
      !isValidSeconds(data.penaltySeconds, true) ||
      data.penaltySeconds > 3600
    ) {
      throw new Error("Un total ou une pénalité HYROX enregistré est invalide.");
    }

    const profile = validateProfile(data.profile ?? defaultData.profile);
    // Absente des données d'avant la version 79 ; illisible, elle est ignorée.
    const raceId = isRaceId(data.raceId) ? data.raceId : null;
    if (isOldDefault({ ...data, segments })) return { ...cloneData(defaultData), profile, raceId };
    return {
      version: defaultData.version,
      profile,
      segments,
      runTotalSeconds: data.runTotalSeconds,
      roxzoneSeconds: data.roxzoneSeconds,
      bestRunSeconds: data.bestRunSeconds,
      penaltySeconds: data.penaltySeconds,
      raceId,
    };
  }

  function readStoredData() {
    const serialized = window.localStorage.getItem(storageKey);
    return serialized === null
      ? cloneData(defaultData)
      : validateStoredData(JSON.parse(serialized));
  }

  // Faux tant que rien n'a été enregistré : le profil lu est celui par défaut.
  function isSaved() {
    try {
      return window.localStorage.getItem(storageKey) !== null;
    } catch {
      return false; // stockage inaccessible : déjà signalé à la lecture
    }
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

  function snapshotOf(data) {
    const snapshot = cloneData(data);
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

  // Au-delà de cet écart, un chrono et la somme de ses temps ne se correspondent
  // pas. En dessous : arrondis (10 s sur un vrai résultat officiel).
  const TOTAL_TOLERANCE = 30;

  // Compare un chrono à la somme des courses, des stations et de la Roxzone.
  // gapSeconds est null s'il manque un temps. La pénalité est déjà comprise dans
  // une station, ou non, selon la page : le plus petit des deux écarts compte.
  function compareTotal(totalSeconds, times, roxzoneSeconds, penaltySeconds) {
    const all = [...times, roxzoneSeconds];
    const missing = all.filter((seconds) => seconds === null).length;
    const sumSeconds = all.reduce((sum, seconds) => sum + (seconds ?? 0), 0);
    if (missing || !totalSeconds) return { missing, sumSeconds, gapSeconds: null };
    const gap = totalSeconds - sumSeconds;
    return { missing, sumSeconds, gapSeconds: Math.min(Math.abs(gap), Math.abs(gap - penaltySeconds)) };
  }

  // Noms des lignes d'une page de résultats (site officiel, application, texte
  // copié d'une capture). « SkiErg In » ou « SkiErg Out » sont des heures de
  // passage, jamais le temps de la station.
  const RESULT_NAMES = [
    ["runTotalSeconds", "run(?:ning)? total|total run(?:ning)?(?: time)?|total course(?: à pied)?"],
    ["bestRunSeconds", "best run(?:ning)?(?: lap)?|fastest run|meilleur tour(?: de course)?"],
    ["roxzoneSeconds", "rox ?zone(?: time| total)?"],
    ["penaltySeconds", "penalt(?:y|ies)(?: time)?|pénalités?"],
    ["totalSeconds", "(?:overall|finish|total|final) time|temps (?:total|final)"],
    ["run", "(?:running|run|course) ?([1-8])(?![\\d:.,]| ?k?m\\b)"],
    ["skiErg", "ski ?-?erg"],
    ["sledPush", "sled push"],
    ["sledPull", "sled pull"],
    ["burpees", "burpees?(?: broad jumps?)?"],
    ["row", "row(?:ing|erg)?|rameur"],
    ["farmersCarry", "farmer(?:['’]?s)?(?: carry)?"],
    ["sandbagLunges", "(?:sandbag )?lunges"],
    ["wallBalls", "wall ?-?balls?"],
  ];
  const RESULT_TOKENS = new RegExp(
    `${RESULT_NAMES.map(([, names], index) => `(?<n${index}>(?<![\\p{L}\\d])(?:${names})(?![\\p{L}])(?! (?:in|out)(?!\\p{L})))`).join("|")}|(?<time>(?<![\\d:])(?:\\d{1,2}:)?\\d{1,3}:[0-5]\\d(?![\\d:]))`,
    "giu",
  );
  // En-têtes de tableau : ils ne séparent pas un nom de son temps.
  const RESULT_HEADERS = /^(?:workout results?|points? intermédiaires?|splits?|time|temps|place|rank|rang|[\s|/#])+$/iu;

  // Lit le texte copié d'une page de résultats, sans rien enregistrer. Renvoie
  // les temps trouvés, en secondes (null pour les autres). Un nom suivi d'un
  // autre texte avant le premier temps reste sans temps, plutôt qu'un temps faux.
  function readResults(text) {
    const found = {};
    let names = [];
    let times = [];
    const settle = () => {
      // Une colonne de noms puis une colonne de temps : même nombre, même ordre.
      // Sinon, le temps suit son nom ; un nom sans temps reste vide.
      if (names.length > 3 && times.length > 1) {
        if (names.length === times.length) names.forEach((name, index) => (found[name] ??= times[index]));
      } else if (names.length && times.length) found[names.at(-1)] ??= times[0];
      names = [];
      times = [];
    };
    String(text).split(/\r?\n/).forEach((raw) => {
      const line = raw.replace(/\s+/g, " ").trim();
      // Pénalité donnée avec son motif, « BBJ (15s) », sur la même ligne ou la suivante.
      const penalty = line.match(/\((\d{1,4}) ?s\)/i);
      if (penalty && (/^\W*(?:penalt|pénalit)/i.test(line) || names.at(-1) === "penaltySeconds")) {
        names = [];
        times = [];
        found.penaltySeconds ??= Number(penalty[1]);
        return;
      }
      const tokens = [...line.matchAll(RESULT_TOKENS)];
      if (tokens.every(({ groups }) => groups.time) && /\p{L}{2}/u.test(line) && !RESULT_HEADERS.test(line)) {
        settle();
        return;
      }
      tokens.forEach((token) => {
        if (token.groups.time) {
          if (names.length) times.push(token[0].split(":").reduce((sum, part) => sum * 60 + Number(part), 0));
          return;
        }
        if (times.length) settle();
        const [key] = RESULT_NAMES[RESULT_NAMES.findIndex((name, index) => token.groups[`n${index}`] !== undefined)];
        names.push(key === "run" ? `run${token[0].at(-1)}` : key);
      });
    });
    settle();

    const known = (key) => (isValidSeconds(found[key]) ? found[key] : null);
    const segments = Object.fromEntries(defaultData.segments.map(({ id }) => [id, known(id)]));
    const values = Object.values(segments);
    const result = {
      segments,
      count: values.filter((seconds) => seconds !== null).length,
      runTotalSeconds: known("runTotalSeconds"),
      bestRunSeconds: known("bestRunSeconds"),
      roxzoneSeconds: known("roxzoneSeconds"),
      penaltySeconds: found.penaltySeconds <= 3600 ? found.penaltySeconds : null,
      totalSeconds: known("totalSeconds"),
    };
    result.gapSeconds = compareTotal(result.totalSeconds, values, result.roxzoneSeconds, result.penaltySeconds ?? 0).gapSeconds;
    return result;
  }

  // Lecture et modification d'une course : celle des badges, ou une autre de
  // l'historique (js/hyrox-races.js). `read` donne ses données, `write` les
  // enregistre.
  function editorOf(read, write) {
    const getSnapshot = () => snapshotOf(read());

    // Vérifie un chrono avec les temps enregistrés, et le total de course à pied
    // avec les huit courses (runGapSeconds, null s'il en manque).
    function checkTotal(totalSeconds) {
      const { segments, roxzoneSeconds, penaltySeconds, runTotalSeconds } = read();
      const runs = segments.filter((segment) => segment.kind === "run").map((segment) => segment.seconds);
      const runsKnown = runTotalSeconds !== null && !runs.includes(null);
      return {
        ...compareTotal(totalSeconds, segments.map((segment) => segment.seconds), roxzoneSeconds, penaltySeconds),
        runGapSeconds: runsKnown ? Math.abs(runTotalSeconds - runs.reduce((sum, seconds) => sum + seconds, 0)) : null,
      };
    }

    function updateSegment(id, seconds) {
      const nextData = cloneData(read());
      const segment = nextData.segments.find((item) => item.id === id);
      if (!segment) throw new Error(`Segment HYROX inconnu : ${id}.`);
      if (seconds !== null && !isValidSeconds(seconds)) {
        throw new RangeError("Le temps doit être compris entre 1 seconde et 24 heures.");
      }
      segment.seconds = seconds;
      write(nextData);
    }

    // Temps d'une nouvelle course, en un seul enregistrement : { <segment>:
    // secondes } et roxzone (null si inconnue). Ils remplacent ceux de l'ancienne.
    // Le dernier objet donne les valeurs officielles, sinon elles sont calculées.
    function updateRace(times, roxzoneSeconds = null, { runTotalSeconds = null, bestRunSeconds = null, penaltySeconds = 0, raceId = null } = {}) {
      const nextData = cloneData(read());
      const known = (seconds) => (isValidSeconds(seconds) ? seconds : null);
      nextData.segments.forEach((segment) => {
        segment.seconds = known(times[segment.id]);
      });
      const runs = nextData.segments.filter((segment) => segment.kind === "run").map((segment) => segment.seconds);
      const entered = runs.filter((seconds) => seconds !== null);
      nextData.runTotalSeconds = known(runTotalSeconds) ?? (entered.length === runs.length ? entered.reduce((sum, seconds) => sum + seconds, 0) : null);
      nextData.bestRunSeconds = known(bestRunSeconds) ?? (entered.length ? Math.min(...entered) : null);
      nextData.roxzoneSeconds = known(roxzoneSeconds);
      nextData.penaltySeconds = isValidSeconds(penaltySeconds, true) && penaltySeconds <= 3600 ? penaltySeconds : 0;
      nextData.raceId = isRaceId(raceId) ? raceId : null;
      write(nextData);
    }

    // Efface la course (temps, pénalité, lieu) ; la catégorie du membre reste.
    function clearRace() {
      write({ ...cloneData(defaultData), profile: read().profile });
    }

    function updateSummary(key, seconds) {
      if (!summaryKeys.includes(key)) {
        throw new Error(`Total HYROX non modifiable : ${key}.`);
      }
      if (seconds !== null && !isValidSeconds(seconds)) {
        throw new RangeError("Le temps doit être compris entre 1 seconde et 24 heures.");
      }
      const nextData = cloneData(read());
      nextData[key] = seconds;
      write(nextData);
    }

    function updatePenalty(seconds) {
      if (!isValidSeconds(seconds, true) || seconds > 3600) {
        throw new RangeError("La pénalité doit être comprise entre 0 et 3 600 secondes.");
      }
      const nextData = cloneData(read());
      nextData.penaltySeconds = seconds;
      write(nextData);
    }

    function updateRaceId(raceId) {
      if (raceId !== null && !isRaceId(raceId)) throw new Error("Cette course HYROX est inconnue.");
      const nextData = cloneData(read());
      nextData.raceId = raceId;
      write(nextData);
    }

    function updateProfile(profile) {
      const nextData = cloneData(read());
      nextData.profile = validateProfile(profile);
      write(nextData);
    }

    return { getSnapshot, checkTotal, updateSegment, updateSummary, updateRace, clearRace, updatePenalty, updateRaceId, updateProfile };
  }
  const current = editorOf(() => currentData, commit);
  const { getSnapshot } = current;

  // Données complètes d'une course, à partir de ses seuls temps ({ <segment>:
  // secondes }) et de ses totaux.
  const restore = ({ times, ...rest }) =>
    validateStoredData({ ...defaultData, ...rest, segments: defaultData.segments.map((segment) => ({ ...segment, seconds: times[segment.id] ?? null })) });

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
    // Tours saisis seulement : un tour vide n'est jamais compté comme un temps.
    const enteredRuns = runs.filter((segment) => Number.isInteger(segment.seconds));
    const runTimesComplete = enteredRuns.length === runs.length;
    const validRuns = enteredRuns.filter(
      (segment) => segment.seconds >= (currentData.bestRunSeconds ?? 0),
    );
    const runBaselineFallback = validRuns.length === 0;
    const runsForMedian = validRuns.length ? validRuns : enteredRuns;
    const sortedRuns = runsForMedian
      .map((segment) => segment.seconds)
      .sort((first, second) => first - second);
    const middle = Math.floor(sortedRuns.length / 2);
    const medianRunSeconds = !sortedRuns.length
      ? null
      : sortedRuns.length % 2 === 0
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
    const runSplitTotal = enteredRuns.reduce(
      (total, segment) => total + segment.seconds,
      0,
    );
    // Total indiqué, sinon la somme des huit tours.
    const runTotalSeconds = currentData.runTotalSeconds ?? (runTimesComplete ? runSplitTotal : null);

    return {
      runs,
      runTimesEntered: enteredRuns.length,
      runTimesComplete,
      stations,
      validRuns,
      runBaselineFallback,
      suspiciousRuns: enteredRuns.filter(
        (segment) => segment.seconds < (currentData.bestRunSeconds ?? 0),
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
      runSplitDifference: runTimesComplete ? runSplitTotal - runTotalSeconds : null,
      runAverageSeconds: runTotalSeconds === null ? null : runTotalSeconds / runs.length,
      runTotalSeconds,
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
    ...current,
    storageKey,
    analyze,
    isSaved,
    stationTargets,
    getLoadWarning: () => loadWarning,
    readResults,
    TOTAL_TOLERANCE,
    editorOf,
    restore,
    replace: commit,
    reload,
  });
})();
