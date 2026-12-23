(() => {
  const section = document.querySelector("[data-hyrox-times]");
  const raceData = window.luxaHyroxRaceData;
  const tableBody = section?.querySelector("[data-hyrox-times-body]");
  const penaltyInput = section?.querySelector("[data-hyrox-times-penalty]");
  const status = section?.querySelector("[data-hyrox-times-status]");
  const categoryInput = document.querySelector("[data-hyrox-category]");
  const categoryStatus = document.querySelector("[data-hyrox-category-status]");

  if (
    !section ||
    !raceData ||
    !tableBody ||
    !(penaltyInput instanceof HTMLInputElement) ||
    !status ||
    !(categoryInput instanceof HTMLSelectElement) ||
    !categoryStatus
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

  // ---- Catégorie de course (poids des stations) ------------------------------
  const Profile = window.LuxaAthleteProfile;
  // Tranche d'âge HYROX, d'après la date de naissance du profil.
  const ageGroupOf = (age) => {
    if (age < 25) return "16-24";
    if (age >= 70) return "70+";
    const from = age - (age % 5);
    return `${from}-${from + 4}`;
  };

  // Jamais enregistrée : Open, selon le sexe du profil, à confirmer.
  function renderCategory() {
    if (raceData.isSaved()) {
      const { format, division, gender } = raceData.getSnapshot().profile;
      categoryInput.value = `${format}-${division}-${gender}`;
      return;
    }
    const { profile, saved } = Profile.load();
    const gender = { homme: "men", femme: "women" }[saved ? profile.sex : ""];
    categoryInput.value = gender ? `solo-open-${gender}` : "";
  }

  categoryInput.addEventListener("change", () => {
    if (!categoryInput.value) {
      renderCategory();
      return;
    }
    const [format, division, gender] = categoryInput.value.split("-");
    const { profile, saved } = Profile.load();
    const current = raceData.getSnapshot().profile;
    const next = { format, division, gender, ageGroup: saved ? ageGroupOf(profile.age) : current.ageGroup };
    categoryInput.removeAttribute("aria-invalid");
    // Rien de nouveau : pas d'envoi inutile vers le compte.
    if (raceData.isSaved() && Object.keys(next).every((key) => next[key] === current[key])) return;
    try {
      raceData.updateProfile(next);
      categoryStatus.textContent = "Catégorie enregistrée.";
    } catch (error) {
      console.warn("Impossible d'enregistrer la catégorie HYROX.", error);
      categoryInput.setAttribute("aria-invalid", "true");
      categoryStatus.textContent = error.message;
    }
  });
  window.addEventListener("luxafit:profilechange", renderCategory);

  renderTimes();
  renderCategory();
  status.textContent = raceData.getLoadWarning()
    ? `${raceData.getLoadWarning()}`
    : "Les temps sont enregistrés automatiquement dans ton compte.";

  window.addEventListener("storage", (event) => {
    if (event.key === Profile.STORAGE_KEY) renderCategory();
    if (event.key !== raceData.storageKey) return;

    try {
      raceData.reload();
      renderTimes();
      renderCategory();
      status.textContent = "Temps synchronisés depuis un autre onglet.";
    } catch (error) {
      console.error("Impossible de synchroniser les temps HYROX.", error);
      status.textContent =
        "Impossible de synchroniser les temps HYROX. Recharge cette page.";
    }
  });
})();
