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
    input.autocomplete = "off";
    input.spellcheck = false;
    input.maxLength = 9;
    // Saisi avec les listes minutes / secondes (js/duration-picker.js).
    input.dataset.duration = "auto";
    input.dataset.durationParts = "ms";
    input.value = formatDuration(seconds);
    input.setAttribute(
      "aria-label",
      `Temps ${label}${optional ? ", facultatif" : ""}`,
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
        true,
      ),
    );
    [
      ["Roxzone", "roxzoneSeconds"],
      ["Total course à pied", "runTotalSeconds"],
      ["Meilleur tour de course", "bestRunSeconds"],
    ].forEach(([label, key]) => {
      rows.push(
        createTimeRow(label, snapshot[key], "hyroxSummary", key, true),
      );
    });
    tableBody.replaceChildren(...rows);
    penaltyInput.value = String(snapshot.penaltySeconds);
  }

  function handleTimeChange(event) {
    const input = event.currentTarget;
    if (input.value.trim() === "") {
      try {
        if (input.dataset.hyroxSummary) raceData.updateSummary(input.dataset.hyroxSummary, null);
        else raceData.updateSegment(input.dataset.hyroxTimeId, null);
        input.removeAttribute("aria-invalid");
        status.textContent = "Temps laissé vide.";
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
        "Temps invalide. Choisis les minutes et les secondes.";
      return;
    }

    try {
      if (input.dataset.hyroxSummary) {
        raceData.updateSummary(input.dataset.hyroxSummary, seconds);
      } else {
        raceData.updateSegment(input.dataset.hyroxTimeId, seconds);
      }
      input.removeAttribute("aria-invalid");
      status.textContent = "Temps enregistré automatiquement.";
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
      status.textContent = "Pénalité enregistrée automatiquement.";
    } catch (error) {
      console.error("Impossible de modifier la pénalité HYROX.", error);
      penaltyInput.value = String(raceData.getSnapshot().penaltySeconds);
      penaltyInput.setAttribute("aria-invalid", "true");
      status.textContent = error.message;
    }
  });

  // Résultats collés : lus et montrés d'abord, enregistrés seulement ensuite.
  function bindPaste() {
    const paste = section.querySelector("[data-hyrox-paste]");
    if (!paste) return;
    const part = (name) => paste.querySelector(`[data-hyrox-paste-${name}]`);
    const text = part("text");
    const message = part("status");
    const preview = part("preview");
    const chrono = section.closest("form")?.elements.namedItem("hyrox");
    let result = null;

    const forget = () => {
      result = null;
      preview.hidden = true;
    };
    const row = (label, seconds) => {
      const line = document.createElement("tr");
      const name = document.createElement("td");
      const time = document.createElement("td");
      name.textContent = label;
      time.textContent = seconds === null ? "Non trouvé" : formatDuration(seconds);
      line.append(name, time);
      return line;
    };

    text.addEventListener("input", () => {
      forget();
      message.textContent = "";
    });
    part("read").addEventListener("click", () => {
      forget();
      const read = raceData.readResults(text.value);
      if (!read.count) {
        message.textContent = text.value.trim()
          ? "Aucun temps trouvé. Copie la page qui montre tes 8 courses et tes 8 stations, pas la liste des résultats."
          : "Colle d'abord le texte de tes résultats.";
        text.focus();
        return;
      }
      result = read;
      const segments = raceData.getSnapshot().segments;
      part("body").replaceChildren(
        ...segments.map(({ id, label }) => row(label, read.segments[id])),
        row("Roxzone", read.roxzoneSeconds),
        ...(read.penaltySeconds ? [row("Pénalité", read.penaltySeconds)] : []),
        ...(read.totalSeconds ? [row("Chrono total", read.totalSeconds)] : []),
      );
      const parts = [`${read.count} temps trouvés sur ${segments.length}. Vérifie-les avant de les utiliser.`];
      if (read.gapSeconds > 60) parts.push("Attention : leur somme ne correspond pas à ton chrono total, un temps est peut-être mal lu.");
      message.textContent = parts.join(" ");
      preview.hidden = false;
    });
    part("cancel").addEventListener("click", () => {
      forget();
      message.textContent = "Rien n'a été changé.";
      text.focus();
    });
    part("apply").addEventListener("click", () => {
      if (!result) return;
      try {
        raceData.updateRace(result.segments, result.roxzoneSeconds, result);
      } catch (error) {
        console.error("Impossible d'enregistrer les temps HYROX collés.", error);
        message.textContent = error.message;
        return;
      }
      renderTimes();
      const total = result.totalSeconds;
      const parts = ["Tes temps sont enregistrés. Tu peux encore les corriger dans le tableau."];
      // Le chrono n'est jamais remplacé : la course collée n'est peut-être pas la
      // meilleure. Vide, il est rempli et le membre l'enregistre avec sa date.
      // Le questionnaire d'inscription enregistre avec « Continuer ».
      const save = document.documentElement.classList.contains("is-questionnaire") ? "continue" : "indique la date de la course et enregistre tes performances";
      // Le tableau de HYROX ne contient pas ce chrono : il est alors demandé.
      if (!total && chrono instanceof HTMLInputElement && !chrono.value) {
        parts.push(`Il manque ton temps total, qui n'est pas dans ce tableau : choisis-le dans « Meilleur chrono », puis ${save}.`);
      } else if (total && chrono instanceof HTMLInputElement && !chrono.value) {
        chrono.value = `${Math.floor(total / 3600)}:${String(Math.floor((total % 3600) / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
        parts.push(`Ton chrono total est rempli aussi : vérifie-le, puis ${save}.`);
      }
      text.value = "";
      forget();
      message.textContent = parts.join(" ");
      text.focus();
    });
  }

  renderTimes();
  bindPaste();
  status.textContent = raceData.getLoadWarning()
    ? `${raceData.getLoadWarning()}`
    : "Les temps sont enregistrés automatiquement dans ton compte.";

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
