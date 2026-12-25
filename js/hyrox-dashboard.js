(() => {
  const section = document.querySelector("[data-hyrox-analysis]");
  const raceData = window.luxaHyroxRaceData;
  const Stations = window.LuxaHyroxStations;
  const Log = window.LuxaTrainingLog;
  const table = section?.querySelector(".hyrox-splits-table");
  const tableBody = table?.querySelector("[data-hyrox-splits]");
  const emptyNote = document.querySelector("[data-hyrox-empty]");
  const calculationStatus = section?.querySelector(
    "[data-hyrox-calculation-status]",
  );
  const dataWarning = section?.querySelector("[data-hyrox-data-warning]");
  const profileStatus = section?.querySelector("[data-hyrox-profile-status]");
  const profileInputs = {
    format: section?.querySelector("[data-hyrox-profile-format]"),
    division: section?.querySelector("[data-hyrox-profile-division]"),
    gender: section?.querySelector("[data-hyrox-profile-gender]"),
    ageGroup: section?.querySelector("[data-hyrox-profile-age]"),
  };
  const basisNote = section?.querySelector("[data-hyrox-analysis-basis]");
  const benchmarkTotalLabel = section?.querySelector(
    "[data-hyrox-benchmark-label]",
  );
  const stationTotalLabel = section?.querySelector(
    "[data-hyrox-station-total-label]",
  );
  const overallTotalLabel = section?.querySelector(
    "[data-hyrox-overall-label]",
  );
  const benchmarkTotalOutput = section?.querySelector(
    "[data-hyrox-station-benchmark-total]",
  );

  if (
    !section ||
    !raceData ||
    !Stations ||
    !Log ||
    typeof raceData.analyze !== "function" ||
    !(table instanceof HTMLTableElement) ||
    !tableBody ||
    !emptyNote ||
    !calculationStatus ||
    !dataWarning ||
    !profileStatus ||
    !basisNote ||
    !Object.values(profileInputs).every(
      (input) => input instanceof HTMLSelectElement,
    ) ||
    !benchmarkTotalLabel ||
    !stationTotalLabel ||
    !overallTotalLabel ||
    !benchmarkTotalOutput
  ) {
    throw new Error(
      "Le suivi HYROX nécessite ses données, son tableau et ses résultats.",
    );
  }

  const formatDuration = (seconds) => {
    const roundedSeconds = Math.round(seconds);
    const hours = String(Math.floor(roundedSeconds / 3600)).padStart(2, "0");
    const minutes = String(
      Math.floor((roundedSeconds % 3600) / 60),
    ).padStart(2, "0");
    const remainder = String(roundedSeconds % 60).padStart(2, "0");
    return `${hours}:${minutes}:${remainder}`;
  };
  const formatSplit = (seconds) => {
    if (seconds === null) return "";
    const totalMinutes = Math.floor(seconds / 60);
    const remainder = String(seconds % 60).padStart(2, "0");
    if (totalMinutes <= 999) {
      return `${String(totalMinutes).padStart(2, "0")}:${remainder}`;
    }
    const hours = Math.floor(seconds / 3600);
    const minutes = String(Math.floor((seconds % 3600) / 60)).padStart(2, "0");
    return `${hours}:${minutes}:${remainder}`;
  };
  const formatPace = (seconds) => {
    const rounded = Math.round(seconds);
    return `${Math.floor(rounded / 60)}:${String(rounded % 60).padStart(2, "0")}`;
  };
  const formatDifference = (seconds) =>
    seconds === 0
      ? "0:00"
      : `${seconds > 0 ? "+" : "−"}${formatPace(Math.abs(seconds))}`;
  const formatPercentDifference = (percent) =>
    `${percent > 0 ? "+" : ""}${Math.round(percent)}%`;
  const setOutput = (selector, seconds) => {
    const output = section.querySelector(selector);
    if (!output) throw new Error(`Résultat HYROX manquant : ${selector}.`);
    output.textContent = seconds === null ? "—" : formatDuration(seconds);
  };
  const setAnalysis = (key, message, level) => {
    const card = section.querySelector(
      `[data-hyrox-analysis-card="${key}"]`,
    );
    const text = section.querySelector(`[data-hyrox-analysis-${key}]`);
    const status = card?.querySelector(".hyrox-analysis-status");
    if (!card || !text || !status) {
      throw new Error(`Analyse HYROX manquante : ${key}.`);
    }

    card.classList.remove("is-critical", "is-warning", "is-good");
    card.classList.add(`is-${level}`);
    status.textContent =
      level === "critical"
        ? "IMPORTANT"
        : level === "warning"
          ? "ATTENTION"
          : "BON";
    text.textContent = message;
  };
  const analysisLabel = (level) =>
    level === "critical"
      ? "IMPORTANT"
      : level === "warning"
        ? "ATTENTION"
        : "BON";

  // Le duo mixte n'existe pas en Solo : la catégorie du profil prend sa place.
  const soloCategory = () => window.LuxaAthleteProfile.limitCategories(profileInputs.gender) ?? "men";

  function syncProfileControls() {
    const profile = raceData.getSnapshot().profile;
    for (const [key, input] of Object.entries(profileInputs)) {
      input.value = profile[key];
    }
    const mixedOption = profileInputs.gender.querySelector(
      'option[value="mixed"]',
    );
    if (!mixedOption) {
      throw new Error("L’option de catégorie mixte est manquante.");
    }
    window.LuxaAthleteProfile.limitCategories(profileInputs.gender);
    mixedOption.disabled = profile.format === "solo";
    profileInputs.gender.querySelector('option[value="men"]').textContent =
      profile.format === "doubles" ? "Homme-Homme · doubles" : "Homme";
    profileInputs.gender.querySelector('option[value="women"]').textContent =
      profile.format === "doubles" ? "Femme-Femme · doubles" : "Femme";
    mixedOption.textContent = "Mixte · doubles";
  }

  function handleProfileChange() {
    const nextProfile = {
      format: profileInputs.format.value,
      division: profileInputs.division.value,
      gender: profileInputs.gender.value,
      ageGroup: profileInputs.ageGroup.value,
    };
    const resetMixedCategory =
      nextProfile.format === "solo" && nextProfile.gender === "mixed";
    if (resetMixedCategory) nextProfile.gender = soloCategory();

    try {
      raceData.updateProfile(nextProfile);
      syncProfileControls();
      updateTotals();
      if (resetMixedCategory) {
        profileStatus.textContent =
          `La catégorie Mixte est réservée aux Doubles; ${nextProfile.gender === "women" ? "Femme" : "Homme"} a été sélectionné pour le format Solo.`;
      }
    } catch (error) {
      console.error("Impossible de modifier le profil HYROX.", error);
      syncProfileControls();
      profileStatus.textContent = error.message;
    }
  }

  function getSegmentAssessment(segment, profile) {
    if (!Number.isInteger(segment.seconds)) {
      return { level: "unknown", label: "NON SAISI" };
    }

    if (segment.kind === "run") {
      if (profile.bestRunSeconds && segment.seconds < profile.bestRunSeconds) {
        return { level: "warning", label: "À VÉRIFIER" };
      }

      const ratio = segment.seconds / profile.medianRunSeconds;
      if (ratio >= 1.15) return { level: "critical", label: "IMPORTANT" };
      if (ratio >= 1.08) return { level: "warning", label: "ATTENTION" };
      return { level: "good", label: "BON" };
    }

    if (!profile.hasStationBenchmarks) {
      const stationIndex = profile.prioritizedStations.findIndex(
        (station) => station.key === segment.key,
      );
      if (stationIndex === 0)
        return { level: "critical", label: "IMPORTANT" };
      if (stationIndex <= 2)
        return { level: "warning", label: "ATTENTION" };
      return { level: "good", label: "BON" };
    }

    const benchmarkDifferencePercent =
      segment.benchmarkDifferencePercent ??
      ((segment.seconds - segment.benchmarkSeconds) /
        segment.benchmarkSeconds) *
        100;
    if (benchmarkDifferencePercent >= 15) {
      return { level: "critical", label: "IMPORTANT" };
    }
    if (benchmarkDifferencePercent > 5) {
      return { level: "warning", label: "ATTENTION" };
    }
    return { level: "good", label: "BON" };
  }

  function createRatingCell(
    assessment,
    segment = null,
    hasStationBenchmarks = true,
  ) {
    const cell = document.createElement("td");
    const badge = document.createElement("span");
    badge.className = `hyrox-split-rating is-${assessment.level}`;
    badge.textContent = assessment.label;
    cell.append(badge);
    if (segment?.kind === "station") {
      const benchmark = document.createElement("small");
      benchmark.className = "hyrox-benchmark";
      if (!Number.isInteger(segment.seconds)) {
        benchmark.textContent = "Temps facultatif";
      } else if (hasStationBenchmarks) {
        const differencePercent =
          ((segment.seconds - segment.benchmarkSeconds) /
            segment.benchmarkSeconds) *
          100;
        benchmark.textContent = `Moy. ${formatSplit(
          segment.benchmarkSeconds,
        )} · ${formatPercentDifference(differencePercent)}`;
      } else {
        benchmark.textContent = "Pas de moyenne";
      }
      cell.append(benchmark);
    }
    return cell;
  }

  function createTimeRow(item, profile, isSummary = false) {
    const assessment = isSummary
      ? item.seconds === null
        ? { level: "unknown", label: "NON SAISI" }
        : { level: item.level, label: analysisLabel(item.level) }
      : getSegmentAssessment(item, profile);
    const row = document.createElement("tr");
    row.dataset.hyroxKind = item.kind || item.id;
    if (item.key) row.dataset.hyroxStation = item.key;

    const name = document.createElement("td");
    name.textContent = item.label;
    const timeCell = document.createElement("td");
    timeCell.textContent = item.seconds === null ? "—" : formatSplit(item.seconds);
    row.append(
      name,
      timeCell,
      createRatingCell(assessment, item, profile.hasStationBenchmarks),
    );
    return row;
  }

  function renderTable(profile) {
    const snapshot = raceData.getSnapshot();
    const rows = snapshot.segments.map((segment) =>
      createTimeRow(segment, profile),
    );

    [
      {
        id: "roxzone",
        kind: "roxzone",
        label: "Roxzone Time",
        seconds: profile.roxzoneSeconds,
        level: "warning",
      },
      {
        id: "run-total",
        kind: "run-total",
        label: "Run Total",
        seconds: snapshot.runTotalSeconds,
        level: "good",
      },
      {
        id: "best-run",
        kind: "best-run",
        label: "Best Run Lap",
        seconds: profile.bestRunSeconds,
        level: "good",
      },
    ].forEach((summary) =>
      rows.push(
        createTimeRow(summary, profile, true),
      ),
    );
    tableBody.replaceChildren(...rows);
  }

  // ---- Niveau actuel : temps de course, puis séances notées depuis ------------
  // Chacun des 3 derniers temps notés à l'entraînement pèse un quart, la course
  // garde le reste : une station se fait plus vite fraîche qu'en pleine course.
  // Sans temps de course, le niveau est la moyenne de ces temps d'entraînement.
  const TRAINING_WEIGHT = 0.25;
  const dayOf = (point) => point.date.slice(0, 10);
  const average = (values) => values.reduce((sum, value) => sum + value, 0) / values.length;
  const formatDay = (iso) => new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long" }).format(new Date(iso));

  function currentStation(station, raceDay) {
    const points = Stations.points(station.key);
    // Course enregistrée avec le programme, si elle est plus récente.
    const race = points.filter((point) => point.race && dayOf(point) > raceDay).at(-1);
    const since = race ? dayOf(race) : raceDay;
    const raceSeconds = race?.value ?? station.seconds;
    const recent = points.filter((point) => !point.race && dayOf(point) > since).slice(-3);
    if (!recent.length) return { ...station, seconds: raceSeconds, raceSeconds, last: null };
    const training = average(recent.map((point) => point.value));
    const share = raceSeconds === null ? 1 : recent.length * TRAINING_WEIGHT;
    return {
      ...station,
      seconds: Math.round((raceSeconds ?? 0) * (1 - share) + training * share),
      raceSeconds,
      last: recent.at(-1),
    };
  }

  // Même forme que raceData.analyze(), avec le niveau actuel des stations. Les
  // programmes, eux, continuent de lire les temps de course.
  function currentProfile(profile) {
    const { raceId, segments } = raceData.getSnapshot();
    const raceDay = raceId?.slice(0, 10) ?? "";
    const stations = segments
      .filter((segment) => segment.kind === "station")
      .map((station) => currentStation(station, raceDay))
      .filter((station) => station.seconds !== null)
      .map((station) => {
        const difference = profile.hasStationBenchmarks ? station.seconds - station.benchmarkSeconds : null;
        return {
          ...station,
          benchmarkDifferenceSeconds: difference,
          benchmarkDifferencePercent: difference === null ? null : (difference / station.benchmarkSeconds) * 100,
        };
      });
    return {
      ...profile,
      prioritizedStations: stations.sort((first, second) =>
        profile.hasStationBenchmarks
          ? second.benchmarkDifferenceSeconds - first.benchmarkDifferenceSeconds
          : second.seconds - first.seconds,
      ),
      stationTimesEntered: stations.length,
      trainingRuns: recentRuns(raceDay),
    };
  }

  // Trois dernières séances de course rapides (les footings sont lents exprès) :
  // { count, gap (0,02 = 2 % plus vite que prévu), date }, ou null.
  function recentRuns(raceDay) {
    const runs = ["hyrox", "hybrid"]
      .flatMap((program) => Log.list(program))
      .filter((session) => dayOf(session) > raceDay)
      .flatMap((session) =>
        session.items
          .filter((item) => !item.key.endsWith("-easy") && item.target.speed && item.actual.speed)
          .map((item) => ({ date: session.date, ratio: item.actual.speed / item.target.speed })),
      )
      .sort((first, second) => first.date.localeCompare(second.date))
      .slice(-3);
    return runs.length ? { count: runs.length, gap: average(runs.map((run) => run.ratio)) - 1, date: runs.at(-1).date } : null;
  }

  const levelText = (station) => `${station.last ? "≈ " : ""}${formatSplit(station.seconds)}`;
  function trainingText(station) {
    if (!station.last) return "";
    const last = `dernier temps à l'entraînement ${station.last.exact ? "" : "≈ "}${formatSplit(station.last.value)} le ${formatDay(station.last.date)}`;
    return station.raceSeconds === null
      ? ` D'après tes séances : ${last}.`
      : ` Course : ${formatSplit(station.raceSeconds)}, ${last}.`;
  }
  function runningText(runs) {
    const percent = Math.round(Math.abs(runs.gap) * 100);
    const which = runs.count === 1 ? "ta dernière séance rapide est" : `tes ${runs.count} dernières séances rapides sont en moyenne`;
    const result = percent < 1 ? "à l'allure prévue" : `${percent}\u00a0% plus ${runs.gap > 0 ? "rapide" : "lente"}${runs.count === 1 ? "" : "s"} que prévu`;
    return ` À l'entraînement, ${which} ${result}.`;
  }

  function renderAnalysis(raceProfile, burpeeAdjusted) {
    const profile = currentProfile(raceProfile);
    const { trainingRuns: runs } = profile;
    const trained = profile.prioritizedStations.filter((station) => station.last);
    const lastDate = [...trained.map((station) => station.last.date), ...(runs ? [runs.date] : [])].sort().at(-1);
    basisNote.textContent = lastDate
      ? `Cette analyse évolue avec tes séances : elle part de ta course et tient compte de tes 3 derniers temps notés par station. Dernière séance prise en compte : ${formatDay(lastDate)}.`
      : "Cette analyse évolue avec tes séances : note le temps de tes stations quand tu valides une séance.";
    const stationFocus = profile.hasStationBenchmarks
      ? profile.prioritizedStations.filter(
          (station) => station.benchmarkDifferencePercent > 5,
        )
      : profile.prioritizedStations.slice(0, 3);
    const [primaryStation, ...otherStations] = stationFocus;
    const [runningPriority, nextRunningPriority] = profile.slowestRuns;
    const secondaryStations = otherStations
      .slice(0, 2)
      .map((station) =>
        profile.hasStationBenchmarks
          ? `${station.exercise} (${levelText(
              station,
            )} vs moy. ${formatSplit(
              station.benchmarkSeconds,
            )}, ${formatDifference(
              station.benchmarkDifferenceSeconds,
            )} / ${formatPercentDifference(
              station.benchmarkDifferencePercent,
            )})`
          : `${station.exercise} (${levelText(
              station,
            )})`,
      )
      .join(", ");
    // Allures tenues à l'entraînement (à 2 % près) : un cran de moins.
    const runningHeld = Boolean(runs) && runs.gap >= -0.02;
    const runningLevel =
      nextRunningPriority && runningPriority.seconds / profile.medianRunSeconds >= 1.15
        ? runningHeld ? "warning" : "critical"
        : runningHeld ? "good" : "warning";
    const anomalyNote = profile.suspiciousRuns.length
      ? ` ${profile.suspiciousRuns
          .map((run) => run.label)
          .join(", ")} est sous le Best Run Lap indiqué; vérifie cette donnée.`
      : "";
    const penaltyText =
      burpeeAdjusted === null
        ? `Temps de Burpee Broad Jump non renseigné; la pénalité de ${profile.penaltySeconds}s n'est pas incluse dans le total.`
        : `Pénalité : ${profile.penaltySeconds}s; temps corrigé ${formatSplit(
            burpeeAdjusted,
          )}.`;
    const primaryLevel = primaryStation
      ? getSegmentAssessment(primaryStation, profile).level
      : profile.stationTimesEntered
        ? "good"
        : "warning";
    const primaryText = !profile.stationTimesEntered
      ? "Aucun temps de station saisi. Renseigne seulement les splits que tu connais pour obtenir une comparaison."
      : primaryStation && profile.hasStationBenchmarks
        ? `${primaryStation.label} : ${levelText(
            primaryStation,
          )} vs moyenne ${formatSplit(
            primaryStation.benchmarkSeconds,
          )} (${formatDifference(
            primaryStation.benchmarkDifferenceSeconds,
          )}, ${formatPercentDifference(
            primaryStation.benchmarkDifferencePercent,
          )}).${trainingText(primaryStation)}${primaryStation.key === "burpees" ? ` ${penaltyText}` : ""} Priorité à la technique et au respect du standard.`
        : primaryStation
          ? `Aucune moyenne de référence n'est disponible pour ${profile.benchmarkGroup}. ${primaryStation.label} est le split brut le plus long (${levelText(
              primaryStation,
            )}); ce classement est indicatif, car les formats diffèrent.${trainingText(primaryStation)}${primaryStation.key === "burpees" ? ` ${penaltyText}` : ""}`
          : `Aucune station renseignée ne dépasse de 5 % la moyenne de référence (${profile.benchmarkGroup}). ${penaltyText} Garde un travail d'entretien régulier.`;

    setAnalysis("primary", primaryText, primaryLevel);
    setAnalysis(
      "running",
      (!nextRunningPriority
        ? "Renseigne au moins deux tours de course (Running 1 à 8) pour repérer ceux où tu ralentis."
        : `${runningPriority.label} est le tour${
        profile.runBaselineFallback ? "" : " valide"
      } le plus lent (${formatDuration(
        runningPriority.seconds,
      )}), suivi de ${nextRunningPriority.label} (${formatDuration(
        nextRunningPriority.seconds,
      )}). Travaille une allure régulière après les stations.${anomalyNote}`) + (runs ? runningText(runs) : ""),
      runningLevel,
    );
    setAnalysis(
      "secondary",
      !profile.stationTimesEntered
        ? "Aucun temps de station renseigné pour le moment."
        : profile.hasStationBenchmarks
        ? secondaryStations
          ? `${secondaryStations} sont les autres stations au-dessus de leur moyenne de référence.`
          : "Aucune autre station ne dépasse la moyenne fournie."
        : !secondaryStations
          ? "Aucune autre station renseignée."
          : `Autres temps bruts les plus longs : ${secondaryStations}. La comparaison est indicative sans moyennes de catégorie.`,
      otherStations.length
        ? getSegmentAssessment(otherStations[0], profile).level
        : "good",
    );
    // Station qui a le plus gagné sur son temps de course (5 s au moins).
    const best = trained
      .filter((station) => station.raceSeconds !== null && station.raceSeconds - station.seconds >= 5)
      .sort((first, second) => second.raceSeconds - second.seconds - (first.raceSeconds - first.seconds))[0];
    const progressText = best
      ? `Plus gros progrès : ${best.exercise}, de ${formatSplit(best.raceSeconds)} en course à un niveau actuel de ${levelText(best)}. `
      : "";
    setAnalysis(
      "positive",
      progressText + (profile.runTotalSeconds === null
        ? "Renseigne ton temps total de course à pied pour connaître ton allure moyenne."
        : `Le Run Total est de ${formatDuration(
            profile.runTotalSeconds,
          )}, soit environ ${formatPace(profile.runAverageSeconds)}/km.${
            profile.bestRunSeconds === null
              ? ""
              : ` Le meilleur tour indiqué est ${formatDuration(
                  profile.bestRunSeconds,
                )}; vise une allure répétable proche de ce repère.`
          }`),
      profile.runTotalSeconds === null && !best ? "warning" : "good",
    );
  }

  const updateTotals = () => {
    const profile = raceData.analyze();
    const burpees = profile.stations.find(
      (station) => station.key === "burpees",
    );
    const burpeeAdjusted = burpees
      ? burpees.seconds + profile.penaltySeconds
      : null;
    // Total seulement si tous les temps qui le composent sont saisis.
    const overallComplete =
      profile.stationTimesComplete && profile.runTotalSeconds !== null && profile.roxzoneSeconds !== null;
    const overallTotal =
      profile.runTotalSeconds +
      profile.stationTotalSeconds +
      profile.roxzoneSeconds +
      profile.penaltySeconds;

    // Sans aucun temps, ni en course ni à l'entraînement, l'analyse n'aurait que
    // des tirets : elle laisse la place au lien vers la saisie.
    const empty =
      !Stations.KEYS.some((key) => Stations.points(key).length) &&
      !profile.stationTimesEntered &&
      !profile.runTimesEntered &&
      [profile.runTotalSeconds, profile.roxzoneSeconds, profile.bestRunSeconds].every((seconds) => seconds === null);
    section.hidden = empty;
    emptyNote.hidden = !empty;

    renderTable(profile);
    setOutput("[data-hyrox-run-total]", profile.runTotalSeconds);
    stationTotalLabel.textContent = profile.stationTimesComplete
      ? "Total des 8 stations"
      : `Total partiel (${profile.stationTimesEntered}/${profile.stationTimesTotal})`;
    const stationTotalOutput = section.querySelector(
      "[data-hyrox-station-total]",
    );
    if (!stationTotalOutput) {
      throw new Error("Le total des stations HYROX est manquant.");
    }
    stationTotalOutput.textContent = profile.stationTimesEntered
      ? formatDuration(profile.stationTotalSeconds)
      : "—";
    benchmarkTotalLabel.textContent = `Moyenne stations · ${profile.benchmarkGroup}`;
    benchmarkTotalOutput.textContent =
      profile.hasStationBenchmarks && profile.stationTimesComplete
      ? formatDuration(profile.stationBenchmarkTotalSeconds)
      : "—";
    setOutput("[data-hyrox-roxzone-total]", profile.roxzoneSeconds);
    setOutput("[data-hyrox-penalty-total]", profile.penaltySeconds);
    const burpeeTotalOutput = section.querySelector(
      "[data-hyrox-burpee-total]",
    );
    const overallTotalOutput = section.querySelector(
      "[data-hyrox-overall-total]",
    );
    if (!burpeeTotalOutput || !overallTotalOutput) {
      throw new Error("Un total HYROX calculé est manquant.");
    }
    burpeeTotalOutput.textContent =
      burpeeAdjusted === null ? "—" : formatDuration(burpeeAdjusted);
    overallTotalOutput.textContent = overallComplete
      ? formatDuration(overallTotal)
      : "—";
    overallTotalLabel.textContent = overallComplete
      ? "Total estimé des splits"
      : "Total estimé (course, roxzone et 8 stations requises)";
    renderAnalysis(profile, burpeeAdjusted);

    const runDifferenceText = !profile.runTimesComplete
      ? `${profile.runTimesEntered}/8 tours de course renseignés.`
      : profile.runSplitDifference === 0
        ? "Les Running 1 à 8 correspondent au Run Total indiqué."
        : `Les Running 1 à 8 totalisent ${formatDuration(
            profile.runSplitTotal,
          )}, soit ${formatDuration(
            Math.abs(profile.runSplitDifference),
          )} ${
            profile.runSplitDifference > 0 ? "de plus" : "de moins"
          } que le Run Total indiqué (${formatDuration(
            profile.runTotalSeconds,
          )}).`;
    const anomalyText = profile.suspiciousRuns
      .map(
        (run) =>
          ` ${run.label} (${formatDuration(
            run.seconds,
          )}) est plus rapide que le Best Run Lap indiqué (${formatDuration(
            profile.bestRunSeconds,
          )}); vérifie cette donnée.`,
      )
      .join("");
    const benchmarkAnalysis = !profile.stationTimesEntered
      ? "Aucun temps de station n'est saisi; les comparaisons de stations sont en attente."
      : !profile.stationTimesComplete
        ? `Comparaison des totaux indisponible : ${profile.stationTimesEntered}/${profile.stationTimesTotal} temps de station renseignés.`
        : profile.hasStationBenchmarks
      ? (() => {
          const benchmarkTotalDifference =
            profile.stationTotalSeconds -
            profile.stationBenchmarkTotalSeconds;
          const benchmarkReferenceWarning =
            profile.stationBenchmarkDifferenceSeconds === 0
              ? ""
              : ` Les moyennes par station fournies totalisent ${formatDuration(
                  profile.stationBenchmarkSumSeconds,
                )}, soit ${formatDuration(
                  Math.abs(profile.stationBenchmarkDifferenceSeconds),
                )} ${
                  profile.stationBenchmarkDifferenceSeconds > 0
                    ? "de plus"
                    : "de moins"
                } que le total moyen fourni (${formatDuration(
                  profile.stationBenchmarkTotalSeconds,
                )}); vérifie cette référence.`;
          return (
            `Les stations sont comparées aux moyennes ${profile.benchmarkGroup} (hors pénalité); ` +
            "rouge = au moins 15 % plus lent, orange = plus de 5 % et moins de 15 %, vert = dans la marge ou plus rapide. " +
            `Le total des stations est ${formatDifference(
              benchmarkTotalDifference,
            )} par rapport au total moyen fourni.${benchmarkReferenceWarning}`
          );
        })()
      : `Aucune moyenne de station n'est enregistrée pour ${profile.benchmarkGroup}. Les priorités affichées reposent sur les temps bruts et sont indicatives, car les formats diffèrent.`;
    dataWarning.textContent =
      `${runDifferenceText}${anomalyText} ` +
      `${
        overallComplete
          ? "Le total estimé additionne le Run Total, les 8 stations, la Roxzone et la pénalité."
          : "Le total estimé sera affiché lorsque la course, la Roxzone et les 8 stations seront renseignées."
      } ` +
      `${benchmarkAnalysis} ` +
      raceData.getLoadWarning();
    profileStatus.textContent = profile.hasStationBenchmarks
      ? `Moyennes chargées pour ${profile.benchmarkGroup}.`
      : `Pas de moyenne de référence chargée pour ${profile.benchmarkGroup}; fournis les temps de cette catégorie pour une comparaison précise.`;
    calculationStatus.textContent =
      `Analyse actualisée. ${profile.stationTimesEntered}/${profile.stationTimesTotal} temps de station renseignés. Pénalité : ${profile.penaltySeconds} seconde(s).`;
  };

  Object.values(profileInputs).forEach((input) => {
    input.addEventListener("change", handleProfileChange);
  });
  syncProfileControls();
  updateTotals();
  // Séance validée, modifiée ou effacée : l'analyse suit.
  window.addEventListener("luxafit:trainingchange", updateTotals);
  window.addEventListener("storage", (event) => {
    // key null : données remplacées en bloc (connexion, déconnexion).
    if (![null, raceData.storageKey, Log.STORAGE_KEY].includes(event.key)) return;

    try {
      raceData.reload();
      syncProfileControls();
      updateTotals();
    } catch (error) {
      console.error("Impossible de synchroniser les temps HYROX.", error);
      calculationStatus.textContent =
        "Impossible de synchroniser les temps HYROX. Recharge la page.";
    }
  });
})();
