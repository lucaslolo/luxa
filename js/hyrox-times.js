(() => {
  const section = document.querySelector("[data-hyrox-times]");
  const raceData = window.luxaHyroxRaceData;
  const tableBody = section?.querySelector("[data-hyrox-times-body]");
  const penaltyInput = document.querySelector("[data-hyrox-times-penalty]");
  const penaltyStatus = document.querySelector("[data-hyrox-penalty-status]");
  const totalCheck = document.querySelector("[data-hyrox-total-check]");
  const chronoInput = section?.closest("form")?.elements.namedItem("hyrox");
  const status = section?.querySelector("[data-hyrox-times-status]");
  const raceInput = document.querySelector("[data-hyrox-race]");
  const raceStatus = document.querySelector("[data-hyrox-race-status]");
  const Events = window.LuxaHyroxEvents;
  const categoryInput = document.querySelector("[data-hyrox-category]");
  const categoryStatus = document.querySelector("[data-hyrox-category-status]");

  if (
    !section ||
    !raceData ||
    !tableBody ||
    !(penaltyInput instanceof HTMLInputElement) ||
    !status ||
    !penaltyStatus ||
    !totalCheck ||
    !Events ||
    !(raceInput instanceof HTMLSelectElement) ||
    !raceStatus ||
    !(chronoInput instanceof HTMLInputElement) ||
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

    keepCategory();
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
      penaltyStatus.textContent = "Saisis un nombre entier de secondes entre 0 et 3 600.";
      return;
    }

    try {
      raceData.updatePenalty(penaltyInput.valueAsNumber);
      penaltyInput.removeAttribute("aria-invalid");
      penaltyStatus.textContent = "Pénalité enregistrée automatiquement.";
    } catch (error) {
      console.error("Impossible de modifier la pénalité HYROX.", error);
      penaltyInput.value = String(raceData.getSnapshot().penaltySeconds);
      penaltyInput.setAttribute("aria-invalid", "true");
      penaltyStatus.textContent = error.message;
    }
  });

  // ---- Course où les temps ont été faits -------------------------------------
  function renderRace() {
    const { raceId } = raceData.getSnapshot();
    const now = new Date();
    const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
    const years = new Map();
    Events.startedBy(today).forEach((event) => {
      const year = event.start.slice(0, 4);
      if (!years.has(year)) years.set(year, []);
      years.get(year).push(new Option(Events.labelOf(event), event.id));
    });
    const groups = [...years].map(([year, options]) => {
      const group = document.createElement("optgroup");
      group.label = year;
      group.append(...options);
      return group;
    });
    raceInput.replaceChildren(new Option("Non précisée", ""), ...groups);
    raceInput.value = raceId ?? "";
    // Course inconnue de cette liste : rien n'est choisi, l'enregistrement reste.
    if (raceInput.selectedIndex < 0) raceInput.value = "";
  }
  raceInput.addEventListener("change", () => {
    const raceId = raceInput.value || null;
    keepCategory();
    try {
      raceData.updateRaceId(raceId);
      raceInput.removeAttribute("aria-invalid");
      raceStatus.textContent = "Course enregistrée.";
    } catch (error) {
      console.error("Impossible d'enregistrer la course HYROX.", error);
      renderRace();
      raceInput.setAttribute("aria-invalid", "true");
      raceStatus.textContent = error.message;
    }
  });

  // ---- Le chrono correspond-il aux temps saisis ? ----------------------------
  const clockOf = (seconds) =>
    `${Math.floor(seconds / 3600)} h ${String(Math.floor((seconds % 3600) / 60)).padStart(2, "0")} min ${String(seconds % 60).padStart(2, "0")} s`;
  const gapOf = (seconds) => (seconds < 60 ? `${seconds} s` : `${Math.floor(seconds / 60)} min ${String(seconds % 60).padStart(2, "0")} s`);

  function renderCheck() {
    const chrono = parseDuration(chronoInput.value);
    const { missing, sumSeconds, gapSeconds, runGapSeconds } = raceData.checkTotal(chrono);
    const parts = [];
    let state = "";
    if (!sumSeconds) parts.push("Colle ou saisis tes temps plus bas : on vérifie que leur total correspond à ton chrono.");
    else if (missing) parts.push(`Il manque ${missing} temps (courses, stations ou Roxzone) pour vérifier ton chrono.`);
    else if (!chrono) parts.push(`Tes temps font ${clockOf(sumSeconds)} au total. Choisis ton chrono pour les comparer.`);
    else if (gapSeconds <= raceData.TOTAL_TOLERANCE) {
      state = "success";
      parts.push(`Ton chrono correspond à tes courses, tes stations et ta Roxzone${gapSeconds ? `, à ${gapSeconds} s près` : ""}.`);
    } else {
      state = "error";
      parts.push(`Ton chrono ne correspond pas : tes temps font ${clockOf(sumSeconds)} au total, soit ${gapOf(gapSeconds)} d'écart. Un temps est mal saisi, ou ce chrono vient d'une autre course.`);
    }
    if (runGapSeconds > raceData.TOTAL_TOLERANCE) {
      state = "error";
      parts.push(`Ton total de course à pied ne correspond pas à tes 8 courses : ${gapOf(runGapSeconds)} d'écart.`);
    }
    const message = parts.join(" ");
    // Même message : rien n'est relu aux lecteurs d'écran.
    if (totalCheck.textContent !== message) totalCheck.textContent = message;
    totalCheck.dataset.state = state;
  }
  ["luxafit:hyroxchange", "luxafit:performancechange"].forEach((name) => window.addEventListener(name, renderCheck));
  chronoInput.addEventListener("input", renderCheck);

  // ---- Catégorie de course (poids des stations) ------------------------------
  const Profile = window.LuxaAthleteProfile;
  // Tranche d'âge HYROX, d'après la date de naissance du profil.
  const ageGroupOf = (age) => {
    if (age < 25) return "16-24";
    if (age >= 70) return "70+";
    const from = age - (age % 5);
    return `${from}-${from + 4}`;
  };

  // Catégories du sexe du profil et duo mixte ; toutes s'il n'est pas précisé.
  // Celle déjà enregistrée reste proposée. Les autres sont retirées de la liste :
  // Safari affiche une option seulement masquée.
  const categoryGroups = [...categoryInput.querySelectorAll("optgroup")].map((group) => [group, [...group.children]]);
  function listCategories(gender, savedValue) {
    const fits = ({ value }) => !gender || value === savedValue || [gender, "mixed"].includes(value.split("-")[2]);
    categoryGroups.forEach(([group, options]) => group.replaceChildren(...options.filter(fits)));
  }

  // Jamais enregistrée : Open, selon le sexe du profil, à confirmer.
  function renderCategory() {
    const { profile, saved } = Profile.load();
    const gender = { homme: "men", femme: "women" }[saved ? profile.sex : ""];
    if (raceData.isSaved()) {
      const race = raceData.getSnapshot().profile;
      const value = `${race.format}-${race.division}-${race.gender}`;
      listCategories(gender, value);
      categoryInput.value = value;
      return;
    }
    listCategories(gender);
    categoryInput.value = gender ? `solo-open-${gender}` : "";
  }

  // Premiers temps enregistrés : la catégorie affichée l'est avec eux, sinon
  // celle par défaut (Homme) prendrait sa place.
  function keepCategory() {
    if (!raceData.isSaved() && categoryInput.value) categoryInput.dispatchEvent(new Event("change"));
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

  // Résultats collés : lus et montrés d'abord, enregistrés seulement ensuite.
  function bindPaste() {
    const paste = section.querySelector("[data-hyrox-paste]");
    if (!paste) return;
    const part = (name) => paste.querySelector(`[data-hyrox-paste-${name}]`);
    const text = part("text");
    const message = part("status");
    const preview = part("preview");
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
      if (read.gapSeconds > raceData.TOTAL_TOLERANCE) parts.push("Attention : leur somme ne correspond pas à ton chrono total, un temps est peut-être mal lu.");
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
      keepCategory();
      try {
        // Pénalité absente du texte : celle de la case est gardée.
        // La course choisie aussi : le texte ne dit pas laquelle c'est.
        const { penaltySeconds, raceId } = raceData.getSnapshot();
        raceData.updateRace(result.segments, result.roxzoneSeconds, { ...result, penaltySeconds: result.penaltySeconds ?? penaltySeconds, raceId });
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
      if (!total && !chronoInput.value) {
        parts.push(`Il manque ton temps total, qui n'est pas dans ce tableau : choisis-le dans « Meilleur chrono », puis ${save}.`);
      } else if (total && !chronoInput.value) {
        chronoInput.value = `${Math.floor(total / 3600)}:${String(Math.floor((total % 3600) / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
        parts.push(`Ton chrono total est rempli aussi : vérifie-le, puis ${save}.`);
      }
      if (result.penaltySeconds === null) parts.push("Vérifie aussi la case « Pénalité » : elle n'est pas dans ce texte.");
      parts.push(raceInput.value ? "Vérifie que « Ta course » est bien celle de ces temps." : "Choisis aussi ta course.");
      renderCheck();
      text.value = "";
      forget();
      message.textContent = parts.join(" ");
      text.focus();
    });
  }

  renderTimes();
  bindPaste();
  renderCategory();
  renderRace();
  renderCheck();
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
      renderRace();
      renderCheck();
      status.textContent = "Temps synchronisés depuis un autre onglet.";
    } catch (error) {
      console.error("Impossible de synchroniser les temps HYROX.", error);
      status.textContent =
        "Impossible de synchroniser les temps HYROX. Recharge cette page.";
    }
  });
})();
