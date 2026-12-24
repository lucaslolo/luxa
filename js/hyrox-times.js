(() => {
  const section = document.querySelector("[data-hyrox-times]");
  const raceData = window.luxaHyroxRaceData;
  const Races = window.LuxaHyroxRaces;
  const tableBody = section?.querySelector("[data-hyrox-times-body]");
  const penaltyInput = document.querySelector("[data-hyrox-times-penalty]");
  const penaltyStatus = document.querySelector("[data-hyrox-penalty-status]");
  const totalCheck = document.querySelector("[data-hyrox-total-check]");
  const chronoInput = section?.closest("form")?.elements.namedItem("hyrox");
  const status = section?.querySelector("[data-hyrox-times-status]");
  const racesBox = document.querySelector("[data-hyrox-races]");
  const racesInput = racesBox?.querySelector("[data-hyrox-races-list]");
  const racesStatus = racesBox?.querySelector("[data-hyrox-races-status]");
  const raceInput = document.querySelector("[data-hyrox-race]");
  const raceStatus = document.querySelector("[data-hyrox-race-status]");
  const Events = window.LuxaHyroxEvents;
  const categoryInput = document.querySelector("[data-hyrox-category]");
  const categoryStatus = document.querySelector("[data-hyrox-category-status]");

  if (
    !section ||
    !raceData ||
    !Races ||
    !(racesInput instanceof HTMLSelectElement) ||
    !racesStatus ||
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

  // Course affichée et modifiée ici : celle des badges, sauf choix du membre.
  let shown = Races.open();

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
    const snapshot = shown.getSnapshot();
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
    const snapshot = shown.getSnapshot();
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
        if (input.dataset.hyroxSummary) shown.updateSummary(input.dataset.hyroxSummary, null);
        else shown.updateSegment(input.dataset.hyroxTimeId, null);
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
        shown.updateSummary(input.dataset.hyroxSummary, seconds);
      } else {
        shown.updateSegment(input.dataset.hyroxTimeId, seconds);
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
      shown.updatePenalty(penaltyInput.valueAsNumber);
      penaltyInput.removeAttribute("aria-invalid");
      penaltyStatus.textContent = "Pénalité enregistrée automatiquement.";
    } catch (error) {
      console.error("Impossible de modifier la pénalité HYROX.", error);
      penaltyInput.value = String(shown.getSnapshot().penaltySeconds);
      penaltyInput.setAttribute("aria-invalid", "true");
      penaltyStatus.textContent = error.message;
    }
  });

  // ---- Course où les temps ont été faits -------------------------------------
  function renderRace() {
    const { raceId } = shown.getSnapshot();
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
      shown.updateRaceId(raceId);
      raceInput.removeAttribute("aria-invalid");
      raceStatus.textContent = "Course enregistrée.";
    } catch (error) {
      console.error("Impossible d'enregistrer la course HYROX.", error);
      renderRace();
      raceInput.setAttribute("aria-invalid", "true");
      raceStatus.textContent = error.message;
    }
  });

  // ---- Courses gardées -------------------------------------------------------
  const hasTimes = () => shown.getSnapshot().segments.some(({ seconds }) => seconds !== null);
  const nameOf = ({ race, total }) => {
    const event = Events.find(race.raceId);
    return `${event ? Events.labelOf(event) : "Course sans lieu"}, ${total === null ? "temps incomplets" : clockOf(total)}`;
  };
  function renderRaces() {
    const races = Races.list();
    racesBox.hidden = !races.length;
    racesInput.replaceChildren(
      ...(shown.id === null ? [new Option("Nouvelle course", "")] : []),
      ...races.map((entry) => new Option(`${nameOf(entry)}${entry.isCurrent && races.length > 1 ? " (tes badges)" : ""}`, entry.id)),
    );
    racesInput.value = shown.id ?? "";
  }
  // Affiche une autre course dans toute la partie HYROX.
  function show(editor) {
    shown = editor;
    status.textContent = "";
    raceStatus.textContent = "";
    penaltyStatus.textContent = "";
    categoryStatus.textContent = "";
    [raceInput, penaltyInput, categoryInput].forEach((input) => input.removeAttribute("aria-invalid"));
    renderTimes();
    renderCategory();
    renderRace();
    renderRaces();
    renderCheck();
  }
  racesInput.addEventListener("change", () => {
    if (!racesInput.value) return;
    show(Races.open(racesInput.value));
    racesStatus.textContent = shown.isCurrent ? "Course de tes badges affichée." : "Course affichée.";
  });
  racesBox.querySelector("[data-hyrox-races-add]").addEventListener("click", () => {
    show(Races.open(null));
    racesStatus.textContent = "Nouvelle course : colle ou saisis ses temps. Les autres restent gardées.";
    section.open = true;
    section.querySelector("summary").focus();
  });
  // Seulement la liste et la vérification : la saisie en cours reste en place.
  function refresh() {
    renderRaces();
    renderCheck();
  }

  // ---- Le chrono correspond-il aux temps saisis ? ----------------------------
  const clockOf = (seconds) =>
    `${Math.floor(seconds / 3600)} h ${String(Math.floor((seconds % 3600) / 60)).padStart(2, "0")} min ${String(seconds % 60).padStart(2, "0")} s`;
  // Total d'une course de l'historique, sans le comparer au meilleur chrono.
  function checkOther() {
    const total = Races.list().find(({ id }) => id === shown.id)?.total ?? null;
    if (total === null) return "Il manque des temps à cette course : complète-les pour la comparer aux autres.";
    const category = ({ format, division, gender }) => `${format}-${division}-${gender}`;
    const isSame = category(shown.getSnapshot().profile) === category(raceData.getSnapshot().profile);
    return `Cette course fait ${clockOf(total)}. Elle est gardée, sans changer tes badges : ${isSame ? "une autre est plus rapide" : "elle n'est pas dans la catégorie de ta course principale"}.`;
  }
  const gapOf = (seconds) => (seconds < 60 ? `${seconds} s` : `${Math.floor(seconds / 60)} min ${String(seconds % 60).padStart(2, "0")} s`);

  function renderCheck() {
    if (!shown.isCurrent) {
      totalCheck.textContent = checkOther();
      totalCheck.dataset.state = "";
      return;
    }
    const chrono = parseDuration(chronoInput.value);
    const { missing, sumSeconds, gapSeconds, runGapSeconds } = shown.checkTotal(chrono);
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
  ["luxafit:hyroxchange", "luxafit:performancechange"].forEach((name) => window.addEventListener(name, refresh));
  window.addEventListener("luxafit:trainingchange", ({ detail }) => {
    if (detail?.hyroxRaces) refresh();
  });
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
    if (isSaved()) {
      const race = shown.getSnapshot().profile;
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
  // Une course de l'historique a déjà la sienne.
  const isSaved = () => !shown.isCurrent || raceData.isSaved();
  function keepCategory() {
    if (!isSaved() && categoryInput.value) categoryInput.dispatchEvent(new Event("change"));
  }

  categoryInput.addEventListener("change", () => {
    if (!categoryInput.value) {
      renderCategory();
      return;
    }
    const [format, division, gender] = categoryInput.value.split("-");
    const { profile, saved } = Profile.load();
    const current = shown.getSnapshot().profile;
    const next = { format, division, gender, ageGroup: saved ? ageGroupOf(profile.age) : current.ageGroup };
    categoryInput.removeAttribute("aria-invalid");
    // Rien de nouveau : pas d'envoi inutile vers le compte.
    if (isSaved() && Object.keys(next).every((key) => next[key] === current[key])) return;
    try {
      shown.updateProfile(next);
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
    const captureInput = paste.querySelector("[data-hyrox-capture-file]");
    let result = null;
    // Champ d'où viennent les temps montrés : il reprend le focus ensuite.
    let source = text;

    // Téléphone : la capture ROXFIT d'abord, le site HYROX replié.
    const site = part("site");
    const phone = window.matchMedia("(max-width: 760px)");
    const foldSite = () => (site.open = !phone.matches);
    foldSite();
    phone.addEventListener("change", foldSite);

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
      source = text;
      showResults(
        text.value,
        text.value.trim()
          ? "Aucun temps trouvé. Copie la page qui montre tes 8 courses et tes 8 stations, pas la liste des résultats."
          : "Colle d'abord le texte de tes résultats.",
      );
    });

    // Lignes « Running 1 03:24 » lues sur une image, sans l'envoyer ni la garder.
    async function readCapture(file) {
      const bitmap = await createImageBitmap(file);
      const scale = Math.min(1, 1320 / bitmap.width);
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(bitmap.width * scale);
      canvas.height = Math.round(bitmap.height * scale);
      const context = canvas.getContext("2d", { willReadFrequently: true });
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      bitmap.close();
      return window.LuxaHyroxCapture.read(context.getImageData(0, 0, canvas.width, canvas.height)).split("\n").filter(Boolean);
    }
    let lastReading = 0;
    captureInput.addEventListener("change", async () => {
      const files = [...captureInput.files];
      if (!files.length) return;
      // Un nouveau choix pendant la lecture remplace le précédent.
      const reading = (lastReading += 1);
      source = captureInput;
      forget();
      message.textContent = "Lecture de ta capture…";
      let lines;
      try {
        lines = [...new Set((await Promise.all(files.map(readCapture))).flat())];
      } catch (error) {
        console.warn("Capture illisible.", error);
        if (reading === lastReading) message.textContent = "Cette image ne peut pas être lue. Choisis une capture d'écran.";
        return;
      } finally {
        // La même capture peut être choisie à nouveau.
        if (reading === lastReading) captureInput.value = "";
      }
      if (reading !== lastReading) return;
      const names = lines.map((line) => line.replace(/ [\d:]+$/, ""));
      if (new Set(names).size !== names.length) {
        message.textContent = "Ces captures montrent des temps différents pour la même ligne. Choisis celles d'une seule course.";
        return;
      }
      showResults(lines.join("\n"), "Aucun temps trouvé. Choisis une capture de ROXFIT qui montre la liste « Run 1, Ski, Run 2… », sans la recadrer.");
    });

    function showResults(content, emptyMessage) {
      forget();
      const read = raceData.readResults(content);
      if (!read.count) {
        message.textContent = emptyMessage;
        source.focus();
        return;
      }
      result = read;
      const isFilled = hasTimes();
      part("add").hidden = !isFilled;
      part("apply").textContent = isFilled ? "Corriger la course affichée" : "Utiliser ces temps";
      part("apply").className = isFilled ? "btn btn-outline" : "btn btn-primary";
      part("hint").textContent = isFilled
        ? "Une nouvelle course s'ajoute aux autres. Corriger remplace tous les temps de la course affichée. Une ligne « Non trouvé » restera vide."
        : "Ces temps remplissent le tableau plus bas. Une ligne « Non trouvé » y restera vide.";
      const segments = shown.getSnapshot().segments;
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
    }
    part("cancel").addEventListener("click", () => {
      forget();
      message.textContent = "Rien n'a été changé.";
      source.focus();
    });
    part("add").addEventListener("click", () => {
      if (!result) return;
      shown = Races.open(null, { totalSeconds: result.totalSeconds });
      apply();
    });
    part("apply").addEventListener("click", apply);
    function apply() {
      if (!result) return;
      keepCategory();
      try {
        // Pénalité absente du texte : celle de la case est gardée.
        // La course choisie aussi : le texte ne dit pas laquelle c'est.
        const { penaltySeconds, raceId } = shown.getSnapshot();
        shown.updateRace(result.segments, result.roxzoneSeconds, { ...result, penaltySeconds: result.penaltySeconds ?? penaltySeconds, raceId });
      } catch (error) {
        console.error("Impossible d'enregistrer les temps HYROX collés.", error);
        message.textContent = error.message;
        return;
      }
      show(shown);
      racesStatus.textContent = "";
      const isAdded = racesBox.hidden === false && Races.list().length > 1;
      // Course devenue la plus rapide : son total devient le chrono à enregistrer.
      const total = result.totalSeconds ?? (shown.isCurrent && isAdded ? Races.list()[0].total : null);
      const known = parseDuration(chronoInput.value);
      const fillsChrono = total && (!known || (shown.isCurrent && isAdded && total < known));
      const parts = ["Tes temps sont enregistrés. Tu peux encore les corriger dans le tableau."];
      // Vide ou battu par la course ajoutée, le chrono est rempli et le membre
      // l'enregistre avec sa date. Il n'est jamais remplacé par un temps plus lent.
      // Le questionnaire d'inscription enregistre avec « Continuer ».
      const save = document.documentElement.classList.contains("is-questionnaire") ? "continue" : "indique la date de la course et enregistre tes performances";
      // Le tableau de HYROX ne contient pas ce chrono : il est alors demandé.
      if (!total && !chronoInput.value) {
        parts.push(`Il manque ton temps total, qui n'est pas dans ces résultats : choisis-le dans « Meilleur chrono », puis ${save}.`);
      } else if (fillsChrono) {
        chronoInput.value = `${Math.floor(total / 3600)}:${String(Math.floor((total % 3600) / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
        parts.push(`Ton chrono total est rempli aussi : vérifie-le, puis ${save}.`);
      }
      if (result.penaltySeconds === null) parts.push("Vérifie aussi la case « Pénalité » : elle n'est pas dans ces résultats.");
      parts.push(raceInput.value ? "Vérifie que « Ta course » est bien celle de ces temps." : "Choisis aussi ta course.");
      renderCheck();
      text.value = "";
      forget();
      message.textContent = parts.join(" ");
      source.focus();
    }
  }

  bindPaste();
  show(shown);
  status.textContent = raceData.getLoadWarning()
    ? `${raceData.getLoadWarning()}`
    : "Les temps sont enregistrés automatiquement dans ton compte.";

  window.addEventListener("storage", (event) => {
    if (event.key === Profile.STORAGE_KEY) renderCategory();
    if (event.key !== raceData.storageKey && event.key !== window.LuxaTrainingLog.STORAGE_KEY) return;

    try {
      raceData.reload();
      show(shown);
      status.textContent = "Temps synchronisés depuis un autre onglet.";
    } catch (error) {
      console.error("Impossible de synchroniser les temps HYROX.", error);
      status.textContent =
        "Impossible de synchroniser les temps HYROX. Recharge cette page.";
    }
  });
})();
