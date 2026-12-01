(() => {
  const section = document.querySelector("[data-hyrox-times]");
  const raceData = window.luxaHyroxRaceData;
  const tableBody = section?.querySelector("[data-hyrox-times-body]");
  const penaltyInput = section?.querySelector("[data-hyrox-times-penalty]");
  const status = section?.querySelector("[data-hyrox-times-status]");

  if (
    !section ||
    !raceData ||
    !tableBody ||
    !(penaltyInput instanceof HTMLInputElement) ||
    !status
  ) {
    throw new Error("La saisie des temps HYROX nécessite son tableau et ses contrôles.");
  }

  const formatDuration = (seconds) => {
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

  const parseDuration = (value) => {
    const match = value.trim().match(/^(\d{1,3}):([0-5]\d)(?::([0-5]\d))?$/);
    if (!match) return null;

    const first = Number(match[1]);
    const second = Number(match[2]);
    const third = match[3] === undefined ? null : Number(match[3]);
    const seconds =
      third === null ? first * 60 + second : first * 3600 + second * 60 + third;
    return seconds > 0 && seconds <= 86400 ? seconds : null;
  };

  function getCurrentValue(input) {
    const snapshot = raceData.getSnapshot();
    if (input.dataset.hyroxSummary) {
      return snapshot[input.dataset.hyroxSummary];
    }
    return snapshot.segments.find(
      (segment) => segment.id === input.dataset.hyroxTimeId,
    )?.seconds;
  }

  function createTimeRow(label, seconds, key, value, optional = false) {
    const row = document.createElement("tr");
    const name = document.createElement("td");
    const timeCell = document.createElement("td");
    const input = document.createElement("input");

    name.textContent = label;
    input.className = "hyrox-time-input";
    input.type = "text";
    input.inputMode = "numeric";
    input.autocomplete = "off";
    input.spellcheck = false;
    input.maxLength = 9;
    input.pattern = "(?:\\d{1,3}:[0-5]\\d|\\d{1,2}:[0-5]\\d:[0-5]\\d)";
    input.value = formatDuration(seconds);
    if (optional) input.placeholder = "mm:ss";
    input.setAttribute(
      "aria-label",
      `Temps ${label}${optional ? ", facultatif" : ""}, minutes et secondes`,
    );
    input.dataset[key] = value;
    input.addEventListener("input", handleTimeChange);
    input.addEventListener("blur", () => {
      const parsed = parseDuration(input.value);
      if (parsed !== null) input.value = formatDuration(parsed);
    });
    input.addEventListener("keydown", (event) => {
      if (event.key === "Enter") {
        event.preventDefault();
        input.blur();
      }
    });

    timeCell.append(input);
    row.append(name, timeCell);
    return row;
  }

  function renderTimes() {
    const snapshot = raceData.getSnapshot();
    const rows = snapshot.segments.map((segment) =>
      createTimeRow(
        segment.label,
        segment.seconds,
        "hyroxTimeId",
        segment.id,
        segment.kind === "station",
      ),
    );
    [
      ["Roxzone", "roxzoneSeconds"],
      ["Total course à pied", "runTotalSeconds"],
      ["Meilleur tour de course", "bestRunSeconds"],
    ].forEach(([label, key]) => {
      rows.push(
        createTimeRow(label, snapshot[key], "hyroxSummary", key),
      );
    });
    tableBody.replaceChildren(...rows);
    penaltyInput.value = String(snapshot.penaltySeconds);
  }

  function handleTimeChange(event) {
    const input = event.currentTarget;
    if (input.dataset.hyroxTimeId && input.value.trim() === "") {
      try {
        raceData.updateSegment(input.dataset.hyroxTimeId, null);
        input.removeAttribute("aria-invalid");
        status.textContent = "Temps de station laissé vide.";
      } catch (error) {
        console.error("Impossible d'effacer ce temps HYROX.", error);
        input.setAttribute("aria-invalid", "true");
        input.value = formatDuration(getCurrentValue(input));
        status.textContent = error.message;
      }
      return;
    }

    const seconds = parseDuration(input.value);
    if (seconds === null) {
      input.setAttribute("aria-invalid", "true");
      status.textContent =
        "Temps invalide. Utilise minutes:secondes, par exemple 04:20.";
      return;
    }

    try {
      if (input.dataset.hyroxSummary) {
        raceData.updateSummary(input.dataset.hyroxSummary, seconds);
      } else {
        raceData.updateSegment(input.dataset.hyroxTimeId, seconds);
      }
      input.removeAttribute("aria-invalid");
      status.textContent = "Temps enregistré automatiquement sur cet appareil.";
    } catch (error) {
      console.error("Impossible de modifier ce temps HYROX.", error);
      input.setAttribute("aria-invalid", "true");
      input.value = formatDuration(getCurrentValue(input));
      status.textContent = error.message;
    }
  }

  penaltyInput.addEventListener("input", () => {
    if (!penaltyInput.validity.valid) {
      penaltyInput.setAttribute("aria-invalid", "true");
      status.textContent = "Saisis un nombre entier de secondes entre 0 et 3 600.";
      return;
    }

    try {
      raceData.updatePenalty(penaltyInput.valueAsNumber);
      penaltyInput.removeAttribute("aria-invalid");
      status.textContent = "Pénalité enregistrée automatiquement sur cet appareil.";
    } catch (error) {
      console.error("Impossible de modifier la pénalité HYROX.", error);
      penaltyInput.value = String(raceData.getSnapshot().penaltySeconds);
      penaltyInput.setAttribute("aria-invalid", "true");
      status.textContent = error.message;
    }
  });

  renderTimes();
  status.textContent = raceData.getLoadWarning()
    ? `${raceData.getLoadWarning()}`
    : "Les temps sont enregistrés automatiquement sur cet appareil.";

  window.addEventListener("storage", (event) => {
    if (event.key !== raceData.storageKey) return;

    try {
      raceData.reload();
      renderTimes();
      status.textContent = "Temps synchronisés depuis un autre onglet.";
    } catch (error) {
      console.error("Impossible de synchroniser les temps HYROX.", error);
      status.textContent =
        "Impossible de synchroniser les temps HYROX. Recharge cette page.";
    }
  });
})();
