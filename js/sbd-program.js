(() => {
  const STORAGE_KEY = "luxa-fit-performance-v1";
  const Profile = window.LuxaAthleteProfile;
  const Exercises = window.LuxaExercises;
  const results = document.getElementById("sbd-program-results");
  const status = document.querySelector("[data-sbd-status]");
  const levelInput = document.getElementById("sbd-level");
  const generateButton = document.querySelector("[data-generate-sbd]");
  const notice = document.querySelector("[data-profile-notice]");

  if (
    !Profile ||
    !Exercises ||
    !results ||
    !status ||
    !(levelInput instanceof HTMLSelectElement) ||
    !(generateButton instanceof HTMLButtonElement)
  ) {
    throw new Error(
      "Le générateur SBD nécessite le profil, la bibliothèque d'exercices, son niveau, son statut et sa zone de résultats.",
    );
  }

  const lifts = {
    squat: { label: "Squat", libraryId: "back-squat", pattern: "squat" },
    bench: { label: "Développé couché", libraryId: "bench", pattern: "hpush" },
    deadlift: { label: "Soulevé de terre", libraryId: "deadlift", pattern: "hinge" },
  };

  // Périodisation ondulée : chaque mouvement alterne jour lourd, jour de
  // volume et variante technique. Les accessoires renvoient à la bibliothèque
  // et sont remplacés automatiquement s'ils ne conviennent pas au profil.
  const VARIANTS = {
    technique: {
      squat: "Squat pause (2 s en bas)",
      bench: "Développé couché marqué (pause 1 s)",
      deadlift: "Soulevé de terre tempo (3 s à la descente)",
    },
  };
  const ROLE_LABELS = { heavy: "Lourd", volume: "Volume", technique: "Technique" };

  const levels = {
    beginner: {
      label: "Débutant",
      frequency: "3 séances par semaine",
      sessions: [
        { day: "Jour 1", exercises: [{ lift: "squat", role: "heavy" }, { lift: "bench", role: "volume" }], accessories: [{ id: "cable-row", reps: "8–12" }, { id: "plank", reps: "30–45 s" }] },
        { day: "Jour 2", exercises: [{ lift: "deadlift", role: "heavy" }, { lift: "bench", role: "heavy" }], accessories: [{ id: "reverse-lunge", reps: "8–10 / jambe" }, { id: "lat-pulldown", reps: "8–12" }] },
        { day: "Jour 3", exercises: [{ lift: "squat", role: "volume" }, { lift: "bench", role: "technique" }], accessories: [{ id: "hip-thrust", reps: "8–12" }, { id: "face-pull", reps: "12–15" }] },
      ],
      roles: {
        heavy: [
          { sets: 4, reps: 5, percentage: 72.5, rpe: "7" },
          { sets: 4, reps: 5, percentage: 77.5, rpe: "7–8" },
          { sets: 4, reps: 3, percentage: 82.5, rpe: "8" },
          { sets: 2, reps: 3, percentage: 65, rpe: "5–6" },
        ],
        volume: [
          { sets: 3, reps: 8, percentage: 62.5, rpe: "6–7" },
          { sets: 4, reps: 8, percentage: 65, rpe: "7" },
          { sets: 4, reps: 6, percentage: 70, rpe: "7–8" },
          { sets: 2, reps: 6, percentage: 55, rpe: "5" },
        ],
        technique: [
          { sets: 3, reps: 5, percentage: 60, rpe: "6" },
          { sets: 3, reps: 5, percentage: 62.5, rpe: "6–7" },
          { sets: 4, reps: 4, percentage: 65, rpe: "7" },
          { sets: 2, reps: 4, percentage: 55, rpe: "5" },
        ],
      },
      weeks: [
        { phase: "Accumulation", accessorySets: 2, guidance: "Technique propre avant tout : chaque série doit ressembler à la première." },
        { phase: "Progression", accessorySets: 3, guidance: "Les charges montent : garde les mêmes trajectoires de barre." },
        { phase: "Intensification", accessorySets: 3, guidance: "Semaine la plus lourde : repose-toi 3 min entre les séries lourdes." },
        { phase: "Décharge", accessorySets: 1, deload: true, guidance: "Volume divisé par deux pour assimiler le bloc. Teste ensuite un nouveau 1RM ou relance le bloc avec des 1RM à +2,5 kg." },
      ],
    },
    expert: {
      label: "Intermédiaire et avancé",
      frequency: "4 séances par semaine",
      sessions: [
        { day: "Jour 1", exercises: [{ lift: "squat", role: "heavy" }, { lift: "bench", role: "volume" }], accessories: [{ id: "chest-supported-row", reps: "8–12" }, { id: "pallof", reps: "10–12 / côté" }] },
        { day: "Jour 2", exercises: [{ lift: "deadlift", role: "heavy" }, { lift: "bench", role: "technique" }], accessories: [{ id: "leg-curl", reps: "10–15" }, { id: "side-plank", reps: "30–45 s / côté" }] },
        { day: "Jour 3", exercises: [{ lift: "squat", role: "technique" }, { lift: "bench", role: "heavy" }], accessories: [{ id: "bulgarian", reps: "8–10 / jambe" }, { id: "db-lateral", reps: "12–15" }] },
        { day: "Jour 4", exercises: [{ lift: "deadlift", role: "volume" }, { lift: "squat", role: "volume" }, { lift: "bench", role: "volume" }], accessories: [{ id: "lat-pulldown", reps: "8–12" }, { id: "rope-pushdown", reps: "10–15" }] },
      ],
      roles: {
        heavy: [
          { sets: 4, reps: 4, percentage: 77.5, rpe: "7" },
          { sets: 4, reps: 3, percentage: 82.5, rpe: "7–8" },
          { sets: 3, reps: 2, percentage: 87.5, rpe: "8–9", note: "puis 1 single à RPE 8 en option" },
          { sets: 2, reps: 2, percentage: 70, rpe: "6" },
        ],
        volume: [
          { sets: 4, reps: 6, percentage: 67.5, rpe: "7" },
          { sets: 4, reps: 6, percentage: 70, rpe: "7–8" },
          { sets: 3, reps: 5, percentage: 75, rpe: "8" },
          { sets: 2, reps: 5, percentage: 60, rpe: "5–6" },
        ],
        technique: [
          { sets: 3, reps: 4, percentage: 65, rpe: "6–7" },
          { sets: 4, reps: 3, percentage: 67.5, rpe: "7" },
          { sets: 4, reps: 3, percentage: 70, rpe: "7–8" },
          { sets: 2, reps: 3, percentage: 60, rpe: "5–6" },
        ],
      },
      weeks: [
        { phase: "Accumulation", accessorySets: 3, guidance: "Volume élevé, intensité modérée : construis la base du bloc." },
        { phase: "Progression", accessorySets: 3, guidance: "Les charges montent et le volume se stabilise." },
        { phase: "Intensification", accessorySets: 2, guidance: "Séries courtes et lourdes : moins d'accessoires pour garder de la fraîcheur." },
        { phase: "Décharge", accessorySets: 1, deload: true, guidance: "Décharge, puis test des 1RM ou nouveau bloc avec des 1RM à +2,5 à 5 kg." },
      ],
    },
  };

  const PRIORITY_ACCESSORY = {
    pectoraux: "chest",
    dos: "vpull",
    epaules: "lateral",
    bras: "biceps",
    quadriceps: "quad",
    "fessiers-ischios": "glute",
    abdos: "core",
    mollets: "calf",
  };

  // Variante adaptée quand un mouvement principal est remplacé : pas de % du 1RM.
  const SUBSTITUTE_WEEKS = [
    { reps: 10, effort: "RPE 7 · charge libre" },
    { reps: 10, effort: "RPE 7 · charge libre" },
    { reps: 8, effort: "RPE 7–8 · charge libre" },
    { reps: 10, effort: "RPE 6 · charge légère" },
  ];

  function setStatus(message, state) {
    status.textContent = message;
    status.dataset.state = state;
  }

  function formatWeight(weight) {
    return new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 1 }).format(weight);
  }

  function createTextElement(tagName, className, text) {
    const element = document.createElement(tagName);
    if (className) element.className = className;
    element.textContent = text;
    return element;
  }

  function createCell(row, tagName, text, scope, label) {
    const cell = createTextElement(tagName, "", text);
    if (scope) cell.scope = scope;
    if (label) cell.dataset.label = label;
    row.append(cell);
  }

  // Mêmes bornes que la validation du Dashboard (performance.js).
  function isValidMax(value) {
    return Number.isFinite(value) && value > 0 && value <= 1000;
  }

  // Les 1RM sont lus dans les données du Dashboard, pas dans le texte affiché
  // (formaté à la française, avec une virgule décimale).
  function readMaxes() {
    const performance = window.luxaFitPerformance;
    if (!performance || typeof performance.getPerformance !== "function") {
      throw new Error("Le générateur SBD nécessite js/performance.js.");
    }
    const data = performance.getPerformance();
    const maxes = {};
    for (const liftKey of Object.keys(lifts)) {
      const value = Number(data[liftKey]);
      if (!isValidMax(value)) {
        setStatus(`Le 1RM ${lifts[liftKey].label} chargé depuis le Dashboard est invalide.`, "error");
        return null;
      }
      maxes[liftKey] = value;
    }
    return maxes;
  }

  // Raison pour laquelle un exercice de la bibliothèque ne convient pas.
  function unsuitableReason(exercise, profile, flags) {
    if (!exercise.equip.includes(profile.equipment)) return "matériel";
    const blocked = Exercises.blockedBy(exercise, flags);
    return blocked.length ? blocked.map((flag) => Exercises.REASONS[flag]).join(", ") : "";
  }

  // Mouvement principal : la barre si possible, sinon une variante adaptée.
  function resolveLifts(profile, flags) {
    const resolved = {};
    Object.entries(lifts).forEach(([key, lift]) => {
      const reason = unsuitableReason(Exercises.find(lift.libraryId), profile, flags);
      if (!reason) {
        resolved[key] = { name: lift.label, substitute: false };
        return;
      }
      const { exercise } = Exercises.pick(lift.pattern, profile, flags);
      resolved[key] = {
        id: exercise ? exercise.id : null,
        name: exercise ? exercise.name : lift.label,
        substitute: true,
        from: lift.label,
        reason,
      };
    });
    return resolved;
  }

  function resolveAccessory(accessory, profile, flags, used) {
    const exercise = Exercises.find(accessory.id);
    const reason = unsuitableReason(exercise, profile, flags);
    if (!reason) return { name: exercise.name, reps: accessory.reps };
    const { exercise: replacement } = Exercises.pick(exercise.patterns[0], profile, flags, used);
    if (!replacement) return null;
    used.add(replacement.id);
    return { name: replacement.name, reps: accessory.reps, from: exercise.name, reason };
  }

  function invalidateProgram(message) {
    if (!results.hidden) {
      results.hidden = true;
      setStatus(message || "Tes données ont changé. Génère à nouveau le bloc pour actualiser les charges.", "info");
    }
  }

  function renderSwaps(swaps) {
    if (!swaps.length) return null;
    const box = document.createElement("div");
    box.className = "program-swaps";
    box.append(createTextElement("p", "eyebrow", "ADAPTATIONS À TON PROFIL"));
    const list = document.createElement("ul");
    swaps.forEach((swap) => {
      const li = document.createElement("li");
      li.append(
        createTextElement("s", "", swap.from),
        document.createTextNode(" → "),
        createTextElement("strong", "", swap.to),
        createTextElement("span", "", ` (${swap.reason})`),
      );
      list.append(li);
    });
    box.append(list);
    return box;
  }

  function renderProgram(level, maxes, profile, flags) {
    results.replaceChildren();
    const mainLifts = resolveLifts(profile, flags);
    const swaps = new Map();
    Object.values(mainLifts)
      .filter((lift) => lift.substitute)
      .forEach((lift) => swaps.set(lift.from, { from: lift.from, to: lift.name, reason: lift.reason }));

    // Accessoires résolus une fois pour tout le bloc.
    const used = new Set(
      Object.values(mainLifts)
        .map((lift) => lift.id)
        .filter(Boolean),
    );
    const sessions = level.sessions.map((session, index) => {
      const accessories = session.accessories
        .map((accessory) => resolveAccessory(accessory, profile, flags, used))
        .filter(Boolean);
      accessories.forEach((accessory) => {
        if (accessory.from) swaps.set(accessory.from, { from: accessory.from, to: accessory.name, reason: accessory.reason });
      });
      // Muscle prioritaire : un accessoire en plus sur deux séances.
      const priorityPattern = PRIORITY_ACCESSORY[profile.priority];
      if (priorityPattern && (index === 0 || index === level.sessions.length - 1)) {
        const { exercise } = Exercises.pick(priorityPattern, profile, flags, used);
        if (exercise) {
          used.add(exercise.id);
          accessories.push({ name: exercise.name, reps: exercise.type === "core" ? "30–45 s" : "10–15", priority: true });
        }
      }
      return { ...session, accessories };
    });

    const capIntensity = flags.conservative;
    const allSubstituted = Object.values(mainLifts).every((lift) => lift.substitute);
    const heading = document.createElement("div");
    heading.className = "sbd-result-heading";
    heading.append(
      createTextElement("h3", "", `Bloc SBD · ${level.label}`),
      createTextElement(
        "p",
        "",
        allSubstituted
          ? `${level.frequency} · mouvements de la barre remplacés par des variantes adaptées à ton profil, charge réglée au ressenti (RPE).`
          : `${level.frequency} · périodisation ondulée : jour lourd, jour de volume et variante technique pour chaque mouvement, charges calculées sur tes 1RM${capIntensity ? " · intensité plafonnée à 70 % et 5 répétitions minimum pour ton profil" : ""}. Si le RPE réel dépasse la cible de plus d'un point, retire 5 % sur les séries suivantes.`,
      ),
    );
    results.append(heading);
    const swapBox = renderSwaps([...swaps.values()]);
    if (swapBox) results.append(swapBox);

    const weekGrid = document.createElement("div");
    weekGrid.className = "sbd-week-grid";

    // Prescription d'un rôle pour la semaine, plafonnée pour les profils prudents.
    const prescriptionFor = (role, weekIndex) => {
      const base = level.roles[role][weekIndex];
      return capIntensity
        ? { ...base, percentage: Math.min(base.percentage, 70), reps: Math.max(base.reps, 5), note: "" }
        : base;
    };

    level.weeks.forEach((week, weekIndex) => {
      const sub = SUBSTITUTE_WEEKS[weekIndex] || SUBSTITUTE_WEEKS[0];
      const roleSummary = ["heavy", "volume", "technique"]
        .map((role) => {
          const r = prescriptionFor(role, weekIndex);
          return `${ROLE_LABELS[role]} ${r.sets} × ${r.reps} à ${formatWeight(r.percentage)} %`;
        })
        .join(" · ");
      const card = document.createElement("article");
      card.className = `sbd-week-card${week.deload ? " is-deload" : ""}`;
      card.append(
        createTextElement("p", "eyebrow", `SEMAINE ${weekIndex + 1}`),
        createTextElement("h4", "", week.phase),
        createTextElement(
          "p",
          "sbd-week-meta",
          `${allSubstituted ? `Variantes adaptées · ${sub.reps} répétitions · ${sub.effort}` : roleSummary} · renforcement : ${week.accessorySets} série${week.accessorySets > 1 ? "s" : ""} par exercice. ${week.guidance}`,
        ),
      );

      const tableWrap = document.createElement("div");
      tableWrap.className = "sbd-table-wrap";
      const table = document.createElement("table");
      table.className = "sbd-program-table";
      table.setAttribute("aria-label", `Programme SBD semaine ${weekIndex + 1}`);

      const head = document.createElement("thead");
      const headerRow = document.createElement("tr");
      const headings = ["Séance", "Mouvement / type", "Séries × reps", "% du 1RM", "Charge / effort"];
      headings.forEach((headingText) => createCell(headerRow, "th", headingText, "col"));
      head.append(headerRow);

      const body = document.createElement("tbody");
      sessions.forEach((session) => {
        session.exercises.forEach(({ lift: liftKey, role }) => {
          const lift = mainLifts[liftKey];
          const r = prescriptionFor(role, weekIndex);
          const row = document.createElement("tr");
          row.className = `sbd-role-${role}`;
          createCell(row, "td", session.day, "", headings[0]);
          if (lift.substitute) {
            createCell(row, "td", `${lift.name} · ${ROLE_LABELS[role].toLowerCase()}`, "", headings[1]);
            createCell(row, "td", `${r.sets} × ${sub.reps}`, "", headings[2]);
            createCell(row, "td", "—", "", headings[3]);
            createCell(row, "td", sub.effort, "", headings[4]);
          } else {
            const name = (VARIANTS[role] && VARIANTS[role][liftKey]) || lift.name;
            const load = Math.round((maxes[liftKey] * r.percentage) / 100 / 2.5) * 2.5;
            createCell(row, "td", `${ROLE_LABELS[role]} · ${name}`, "", headings[1]);
            createCell(row, "td", `${r.sets} × ${r.reps}`, "", headings[2]);
            createCell(row, "td", `${formatWeight(r.percentage)} %`, "", headings[3]);
            createCell(row, "td", `${formatWeight(load)} kg · RPE ${r.rpe}${r.note ? ` · ${r.note}` : ""}`, "", headings[4]);
          }
          body.append(row);
        });

        session.accessories.forEach((accessory) => {
          const row = document.createElement("tr");
          row.className = `sbd-accessory-row${accessory.priority ? " is-priority" : ""}`;
          createCell(row, "td", session.day, "", headings[0]);
          createCell(row, "td", `${accessory.priority ? "Priorité" : "Renforcement"} · ${accessory.name}`, "", headings[1]);
          createCell(row, "td", `${week.accessorySets + (accessory.priority ? 1 : 0)} × ${accessory.reps}`, "", headings[2]);
          createCell(row, "td", "—", "", headings[3]);
          createCell(row, "td", flags.conservative ? "RPE 6–7 · 3 reps en réserve" : "RPE 7–8 · 2–3 reps en réserve", "", headings[4]);
          body.append(row);
        });
      });

      table.append(head, body);
      tableWrap.append(table);
      card.append(tableWrap);
      weekGrid.append(card);
    });

    results.append(weekGrid);
    window.LuxaProgramWeekPicker.enhance(weekGrid);
    results.hidden = false;
  }

  function applyProfileDefaults() {
    const { profile, saved } = Profile.load();
    if (notice) Profile.renderNotice(notice);
    if (saved) levelInput.value = profile.experience === "debutant" ? "beginner" : "expert";
  }

  // performance.js met déjà à jour l'affichage des 1RM ; ici on masque
  // simplement un bloc calculé avec d'anciennes valeurs.
  window.addEventListener("luxafit:performancechange", () => invalidateProgram());
  window.addEventListener("storage", (event) => {
    if (event.key === Profile.STORAGE_KEY || event.key === null) {
      applyProfileDefaults();
      invalidateProgram("Ton profil a changé. Génère à nouveau le bloc pour l'adapter.");
    } else if (event.key === STORAGE_KEY) {
      invalidateProgram();
    }
  });
  levelInput.addEventListener("change", () =>
    invalidateProgram("Niveau modifié. Génère le bloc pour afficher le nouveau programme."),
  );
  generateButton.addEventListener("click", () => {
    if (!Object.prototype.hasOwnProperty.call(levels, levelInput.value)) {
      setStatus("Choisis un niveau valide pour générer le bloc.", "error");
      return;
    }
    const maxes = readMaxes();
    if (!maxes) return;

    const { profile, saved } = Profile.load();
    const flags = Profile.flags(profile);
    const level = levels[levelInput.value];
    renderProgram(level, maxes, profile, flags);
    setStatus(
      saved
        ? `Bloc ${level.label.toLowerCase()} généré à partir de tes records et adapté à ton profil.`
        : `Bloc ${level.label.toLowerCase()} généré. Renseigne ton profil dans le Dashboard pour l'adapter à ton âge et à tes douleurs.`,
      "success",
    );
  });

  applyProfileDefaults();
})();
