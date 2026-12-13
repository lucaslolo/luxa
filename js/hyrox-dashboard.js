(() => {
  const section = document.querySelector("[data-hyrox-analysis]");
  const raceData = window.luxaHyroxRaceData;
  const table = section?.querySelector(".hyrox-splits-table");
  const tableBody = table?.querySelector("[data-hyrox-splits]");
  const penaltyInput = section?.querySelector("[data-hyrox-penalty]");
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
  let tableRendered = false;

  if (
    !section ||
    !raceData ||
    typeof raceData.analyze !== "function" ||
    !(table instanceof HTMLTableElement) ||
    !tableBody ||
    !(penaltyInput instanceof HTMLInputElement) ||
    !calculationStatus ||
    !dataWarning ||
    !profileStatus ||
    !Object.values(profileInputs).every(
      (input) => input instanceof HTMLSelectElement,
    ) ||
    !benchmarkTotalLabel ||
    !stationTotalLabel ||
    !overallTotalLabel ||
    !benchmarkTotalOutput
  ) {
    throw new Error(
      "Le suivi HYROX nécessite ses données, son tableau, le champ de pénalité et ses résultats.",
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
  const formatEditableDuration = (seconds) => {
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
  const parseEditableDuration = (value) => {
    const match = value.trim().match(
      /^(\d{1,3}):([0-5]\d)(?::([0-5]\d))?$/,
    );
    if (!match) return null;

    const first = Number(match[1]);
    const second = Number(match[2]);
    const third = match[3] === undefined ? null : Number(match[3]);
    const seconds =
      third === null ? first * 60 + second : first * 3600 + second * 60 + third;
    return seconds > 0 && seconds <= 86400 ? seconds : null;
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
    if (resetMixedCategory) nextProfile.gender = "men";

    try {
      raceData.updateProfile(nextProfile);
      syncProfileControls();
      updateTotals();
      if (resetMixedCategory) {
        profileStatus.textContent =
          "La catégorie Mixte est réservée aux Doubles; Homme a été sélectionné pour le format Solo.";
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
        benchmark.textContent = `Moy. ${formatEditableDuration(
          segment.benchmarkSeconds,
        )} · ${formatPercentDifference(differencePercent)}`;
      } else {
        benchmark.textContent = "Pas de moyenne";
      }
      cell.append(benchmark);
    }
    return cell;
  }

  function createTimeRow(item, profile, summaryKey = "") {
    const assessment = summaryKey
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
    const input = document.createElement("input");
    input.className = "hyrox-time-input";
    input.type = "text";
    input.autocomplete = "off";
    input.spellcheck = false;
    input.maxLength = 9;
    // Saisi avec les listes minutes / secondes (js/duration-picker.js).
    input.dataset.duration = "auto";
    input.dataset.durationParts = "ms";
    input.value = formatEditableDuration(item.seconds);
    input.setAttribute(
      "aria-label",
      `Temps ${item.label}, facultatif`,
    );
    if (summaryKey) {
      input.dataset.hyroxSummary = summaryKey;
    } else {
      input.dataset.hyroxTimeId = item.id;
    }
    input.addEventListener("input", handleTimeChange);
    input.addEventListener("blur", () => {
      const seconds = parseEditableDuration(input.value);
      if (seconds !== null) input.value = formatEditableDuration(seconds);
    });
    input.addEventListener("keydown", (event) => {
      if (event.key === "Enter") {
        event.preventDefault();
        input.blur();
      }
    });
    timeCell.append(input);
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
        summaryKey: "roxzoneSeconds",
      },
      {
        id: "run-total",
        kind: "run-total",
        label: "Run Total",
        seconds: snapshot.runTotalSeconds,
        level: "good",
        summaryKey: "runTotalSeconds",
      },
      {
        id: "best-run",
        kind: "best-run",
        label: "Best Run Lap",
        seconds: profile.bestRunSeconds,
        level: "good",
        summaryKey: "bestRunSeconds",
      },
    ].forEach((summary) =>
      rows.push(
        createTimeRow(
          summary,
          profile,
          summary.summaryKey,
        ),
      ),
    );
    tableBody.replaceChildren(...rows);
    tableRendered = true;
  }

  function updateTableRatings(profile) {
    if (!tableRendered) {
      renderTable(profile);
      return;
    }

    raceData.getSnapshot().segments.forEach((segment, index) => {
      const badge = tableBody.children[index]?.children[2]?.firstElementChild;
      if (!badge) {
        throw new Error(`L'analyse du segment ${segment.label} est manquante.`);
      }
      const assessment = getSegmentAssessment(segment, profile);
      badge.className = `hyrox-split-rating is-${assessment.level}`;
      badge.textContent = assessment.label;
      const benchmark = badge.parentElement.querySelector(".hyrox-benchmark");
      if (segment.kind === "station") {
        if (!benchmark) {
          throw new Error(
            `La moyenne de référence pour ${segment.label} est manquante.`,
          );
        }
        benchmark.textContent = !Number.isInteger(segment.seconds)
          ? "Temps facultatif"
          : profile.hasStationBenchmarks
          ? `Moy. ${formatEditableDuration(
              segment.benchmarkSeconds,
            )} · ${formatPercentDifference(
              ((segment.seconds - segment.benchmarkSeconds) /
                segment.benchmarkSeconds) *
                100,
            )}`
          : "Pas de moyenne";
      }
    });
  }

  function handleTimeChange(event) {
    const input = event.currentTarget;
    if (input.value.trim() === "") {
      input.removeAttribute("aria-invalid");
      try {
        if (input.dataset.hyroxSummary) raceData.updateSummary(input.dataset.hyroxSummary, null);
        else raceData.updateSegment(input.dataset.hyroxTimeId, null);
        updateTotals();
      } catch (error) {
        console.error("Impossible d'effacer ce temps HYROX.", error);
        input.setAttribute("aria-invalid", "true");
        calculationStatus.textContent = error.message;
      }
      return;
    }

    const seconds = parseEditableDuration(input.value);
    if (seconds === null) {
      input.setAttribute("aria-invalid", "true");
      calculationStatus.textContent =
        "Temps invalide. Choisis les minutes et les secondes.";
      return;
    }

    input.removeAttribute("aria-invalid");
    try {
      if (input.dataset.hyroxSummary) {
        raceData.updateSummary(input.dataset.hyroxSummary, seconds);
      } else {
        raceData.updateSegment(input.dataset.hyroxTimeId, seconds);
      }
      updateTotals();
    } catch (error) {
      console.error("Impossible de modifier ce temps HYROX.", error);
      input.setAttribute("aria-invalid", "true");
      input.value = formatEditableDuration(
        input.dataset.hyroxSummary
          ? raceData.getSnapshot()[input.dataset.hyroxSummary]
          : raceData
              .getSnapshot()
              .segments.find(
                (segment) => segment.id === input.dataset.hyroxTimeId,
              ).seconds,
      );
      calculationStatus.textContent = error.message;
    }
  }

  function renderAnalysis(profile, burpeeAdjusted) {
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
          ? `${station.exercise} (${formatEditableDuration(
              station.seconds,
            )} vs moy. ${formatEditableDuration(
              station.benchmarkSeconds,
            )}, ${formatDifference(
              station.benchmarkDifferenceSeconds,
            )} / ${formatPercentDifference(
              station.benchmarkDifferencePercent,
            )})`
          : `${station.exercise} (${formatEditableDuration(
              station.seconds,
            )})`,
      )
      .join(", ");
    const runningLevel =
      nextRunningPriority && runningPriority.seconds / profile.medianRunSeconds >= 1.15
        ? "critical"
        : "warning";
    const anomalyNote = profile.suspiciousRuns.length
      ? ` ${profile.suspiciousRuns
          .map((run) => run.label)
          .join(", ")} est sous le Best Run Lap indiqué; vérifie cette donnée.`
      : "";
    const penaltyText =
      burpeeAdjusted === null
        ? `Temps de Burpee Broad Jump non renseigné; la pénalité de ${profile.penaltySeconds}s n'est pas incluse dans le total.`
        : `Pénalité : ${profile.penaltySeconds}s; temps corrigé ${formatEditableDuration(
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
        ? `${primaryStation.label} : ${formatEditableDuration(
            primaryStation.seconds,
          )} vs moyenne ${formatEditableDuration(
            primaryStation.benchmarkSeconds,
          )} (${formatDifference(
            primaryStation.benchmarkDifferenceSeconds,
          )}, ${formatPercentDifference(
            primaryStation.benchmarkDifferencePercent,
          )}). ${penaltyText} Priorité à la technique et au respect du standard.`
        : primaryStation
          ? `Aucune moyenne de référence n'est disponible pour ${profile.benchmarkGroup}. ${primaryStation.label} est le split brut le plus long (${formatEditableDuration(
              primaryStation.seconds,
            )}); ce classement est indicatif, car les formats diffèrent. ${penaltyText}`
          : `Aucune station renseignée ne dépasse de 5 % la moyenne de référence (${profile.benchmarkGroup}). ${penaltyText} Garde un travail d'entretien régulier.`;

    setAnalysis("primary", primaryText, primaryLevel);
    setAnalysis(
      "running",
      !nextRunningPriority
        ? "Renseigne au moins deux tours de course (Running 1 à 8) pour repérer ceux où tu ralentis."
        : `${runningPriority.label} est le tour${
        profile.runBaselineFallback ? "" : " valide"
      } le plus lent (${formatDuration(
        runningPriority.seconds,
      )}), suivi de ${nextRunningPriority.label} (${formatDuration(
        nextRunningPriority.seconds,
      )}). Travaille une allure régulière après les stations.${anomalyNote}`,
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
        : `Autres temps bruts les plus longs : ${secondaryStations}. La comparaison est indicative sans moyennes de catégorie.`,
      otherStations.length
        ? getSegmentAssessment(otherStations[0], profile).level
        : "good",
    );
    setAnalysis(
      "positive",
      profile.runTotalSeconds === null
        ? "Renseigne ton temps total de course à pied pour connaître ton allure moyenne."
        : `Le Run Total est de ${formatDuration(
            profile.runTotalSeconds,
          )}, soit environ ${formatPace(profile.runAverageSeconds)}/km.${
            profile.bestRunSeconds === null
              ? ""
              : ` Le meilleur tour indiqué est ${formatDuration(
                  profile.bestRunSeconds,
                )}; vise une allure répétable proche de ce repère.`
          }`,
      profile.runTotalSeconds === null ? "warning" : "good",
    );
  }

  const updateTotals = () => {
    if (!penaltyInput.validity.valid) {
      penaltyInput.setAttribute("aria-invalid", "true");
      calculationStatus.textContent =
        "Saisis un nombre entier de secondes entre 0 et 3 600.";
      return;
    }

    penaltyInput.removeAttribute("aria-invalid");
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

    updateTableRatings(profile);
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
      `Analyse actualisée. ${profile.stationTimesEntered}/${profile.stationTimesTotal} temps de station renseignés. Modifications enregistrées automatiquement. Pénalité : ${profile.penaltySeconds} seconde(s).`;
  };

  penaltyInput.value = String(raceData.getSnapshot().penaltySeconds);
  penaltyInput.addEventListener("input", () => {
    if (!penaltyInput.validity.valid) {
      penaltyInput.setAttribute("aria-invalid", "true");
      calculationStatus.textContent =
        "Saisis un nombre entier de secondes entre 0 et 3 600.";
      return;
    }
    try {
      raceData.updatePenalty(penaltyInput.valueAsNumber);
      penaltyInput.removeAttribute("aria-invalid");
      updateTotals();
    } catch (error) {
      console.error("Impossible de modifier la pénalité HYROX.", error);
      penaltyInput.value = String(raceData.getSnapshot().penaltySeconds);
      penaltyInput.setAttribute("aria-invalid", "true");
      calculationStatus.textContent = error.message;
    }
  });
  Object.values(profileInputs).forEach((input) => {
    input.addEventListener("change", handleProfileChange);
  });
  syncProfileControls();
  updateTotals();
  window.addEventListener("storage", (event) => {
    if (event.key !== raceData.storageKey) return;

    try {
      raceData.reload();
      const snapshot = raceData.getSnapshot();
      syncProfileControls();
      snapshot.segments.forEach((segment) => {
        const input = tableBody.querySelector(
          `[data-hyrox-time-id="${segment.id}"]`,
        );
        if (!input) {
          throw new Error(`Le champ du segment ${segment.label} est manquant.`);
        }
        input.value = formatEditableDuration(segment.seconds);
      });
      for (const [key, value] of [
        ["runTotalSeconds", snapshot.runTotalSeconds],
        ["roxzoneSeconds", snapshot.roxzoneSeconds],
        ["bestRunSeconds", snapshot.bestRunSeconds],
      ]) {
        const input = tableBody.querySelector(`[data-hyrox-summary="${key}"]`);
        if (!input) throw new Error(`Le champ du total ${key} est manquant.`);
        input.value = formatEditableDuration(value);
      }
      penaltyInput.value = String(snapshot.penaltySeconds);
      updateTotals();
    } catch (error) {
      console.error("Impossible de synchroniser les temps HYROX.", error);
      calculationStatus.textContent =
        "Impossible de synchroniser les temps HYROX. Recharge le dashboard.";
    }
  });
})();
