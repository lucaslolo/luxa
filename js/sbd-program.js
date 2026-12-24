(() => {
  const STORAGE_KEY = "luxa-fit-performance-v1";
  const Profile = window.LuxaAthleteProfile;
  const Exercises = window.LuxaExercises;
  const results = document.getElementById("sbd-program-results");
  const status = document.querySelector("[data-sbd-status]");
  const levelInput = document.getElementById("sbd-level");
  const generateButton = document.querySelector("[data-generate-sbd]");
  const notice = document.querySelector("[data-profile-notice]");
  const goalFields = document.querySelector("[data-sbd-goal-fields]");
  const Rhythm = window.LuxaProgramRhythm;

  if (
    !Profile ||
    !Exercises ||
    !Rhythm ||
    !(goalFields instanceof HTMLFieldSetElement) ||
    !results ||
    !status ||
    !(levelInput instanceof HTMLSelectElement) ||
    !(generateButton instanceof HTMLButtonElement)
  ) {
    throw new Error(
      "Le générateur SBD nécessite le profil, le rythme, la bibliothèque d'exercices, son objectif, son niveau, son statut et sa zone de résultats.",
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
  const WARMUP =
    "Échauffement 8 à 10 min : cardio léger, mobilité, puis montée en charge sur le premier mouvement (50 %, 70 %, 85 % de la charge de travail).";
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
        { phase: "Décharge", accessorySets: 1, deload: true, guidance: "Volume divisé par deux pour assimiler le bloc. Si tout le bloc est réussi sans effort excessif, une hausse te sera proposée ensuite." },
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
        { phase: "Décharge", accessorySets: 1, deload: true, guidance: "Décharge pour assimiler le bloc. S'il est entièrement réussi sans effort excessif, une hausse te sera proposée ensuite." },
      ],
    },
  };

  // Répartition des séances selon le nombre choisi, commune aux deux niveaux
  // (qui gardent leurs charges, séries et répétitions).
  const SPLITS = {
    2: [
      { day: "Jour 1", exercises: [{ lift: "squat", role: "heavy" }, { lift: "bench", role: "volume" }], accessories: [{ id: "cable-row", reps: "8–12" }, { id: "plank", reps: "30–45 s" }] },
      { day: "Jour 2", exercises: [{ lift: "deadlift", role: "heavy" }, { lift: "bench", role: "heavy" }, { lift: "squat", role: "technique" }], accessories: [{ id: "lat-pulldown", reps: "8–12" }] },
    ],
    3: levels.beginner.sessions,
    4: levels.expert.sessions,
    5: [
      ...levels.expert.sessions.slice(0, 3),
      { day: "Jour 4", exercises: [{ lift: "deadlift", role: "volume" }, { lift: "squat", role: "volume" }], accessories: [{ id: "lat-pulldown", reps: "8–12" }, { id: "hip-thrust", reps: "8–12" }] },
      { day: "Jour 5", exercises: [{ lift: "bench", role: "volume" }, { lift: "deadlift", role: "technique" }], accessories: [{ id: "rope-pushdown", reps: "10–15" }, { id: "face-pull", reps: "12–15" }] },
    ],
  };

  // Volume selon le rang Force du membre, figé à la validation : séries en
  // plus ou en moins (lourd, volume, renforcement), hors semaine de décharge.
  // Un bloc validé sans rang (avant cette règle) garde le volume de base.
  const RANK_VOLUME = {
    bronze: { heavy: -1, volume: -1, accessory: -1 },
    argent: { heavy: 0, volume: 0, accessory: -1 },
    or: { heavy: 0, volume: 0, accessory: 0 },
    elite: { heavy: 0, volume: 1, accessory: 0 },
    champion: { heavy: 1, volume: 1, accessory: 0 },
    chad: { heavy: 1, volume: 1, accessory: 1 },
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

  // Variante adaptée quand un mouvement principal est remplacé, ou 1RM inconnus
  // (« En douceur ») : pas de % du 1RM.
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
    return new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 2 }).format(weight);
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
    // Aucun 1RM enregistré : pas de charge inventée.
    if (Object.keys(lifts).some((liftKey) => data[liftKey] === "" || data[liftKey] == null)) {
      setStatus("Enregistre tes 1RM (squat, développé couché, soulevé de terre) dans Mes données pour calculer tes charges.", "info");
      return null;
    }
    for (const liftKey of Object.keys(lifts)) {
      const value = Number(data[liftKey]);
      if (!isValidMax(value)) {
        setStatus(`Le 1RM ${lifts[liftKey].label} chargé depuis Mes données est invalide.`, "error");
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

  function renderSwaps(swaps) {
    if (!swaps.length) return null;
    const box = document.createElement("div");
    box.className = "program-swaps";
    box.append(createTextElement("p", "eyebrow", "Adaptations à ton profil"));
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

  // ---- Suivi intelligent et objectifs ----------------------------------------
  const Log = window.LuxaTrainingLog;
  const Tracker = window.LuxaSessionTracker;
  const Coach = window.LuxaProgramCoach;
  const Goals = window.LuxaGoals;
  let viewedWeek = null;
  // Plan affiché (identifiant des séances validées).
  let currentPlan = null;

  // RIR cible d'après le RPE affiché (« 7–8 » → 2 répétitions en réserve).
  const reserveFromRpe = (rpe) => Math.max(0, 10 - Math.round(Number.parseFloat(String(rpe).replace(",", ".")) || 8));
  const slug = (text) => text.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

  // Bandeau de faisabilité de l'objectif (même analyse que le Dashboard).
  function renderAssessment(goal, assessment, schedule) {
    const box = document.createElement("div");
    box.className = `goal-feasibility is-${assessment.verdict}`;
    const title = createTextElement("p", "eyebrow", "Mon objectif");
    const verdict = createTextElement("p", "goal-verdict", `${assessment.label} · ${Goals.formatDate(goal.date)} · ${schedule.weeks} semaines`);
    const list = document.createElement("ul");
    assessment.messages.forEach((message) => list.append(createTextElement("li", "", message)));
    box.append(title, verdict, list);
    return box;
  }

  // Semaines du plan : bloc de 4 semaines sans objectif ; avec un objectif
  // daté, des vagues de 4 semaines (3 de charge + 1 de décharge) jusqu'à la
  // semaine de test.
  // Calcul 2 (README « Version 3 des plans ») : la décharge tombe toujours juste
  // avant le test, et un profil prudent n'a pas de tentative maximale.
  // Calcul 3 (README « Semaine de récupération ») : la décharge garde 60 % des
  // séries de la semaine précédente, à charge allégée.
  // Calcul 4 (README « Choix d'entraînement ») : « En douceur » monte de 65 à 70 %.
  const ENGINE = "sbd-4";
  const RECOVERY_ENGINES = ["sbd-3", ENGINE];
  const REVISED_ENGINES = ["sbd-2", ...RECOVERY_ENGINES];
  const EASY_CAPS = [65, 67.5, 70, 70];
  // Vagues de 4 semaines, précédées de vagues de 3 pour tomber juste (5
  // semaines : une seule vague, avec deux semaines d'accumulation).
  function waveTemplates(count) {
    if (count === 5) return [[0, 0, 1, 2, 3]];
    const short = (4 - (count % 4)) % 4;
    const full = (count - 3 * short) / 4;
    return [...Array(short).fill([0, 1, 3]), ...Array(full).fill([0, 1, 2, 3])].map((wave, index, waves) => (index === waves.length - 1 && wave.length === 3 ? [1, 2, 3] : wave));
  }

  function planWeeks(level, totalWeeks, hasGoal, revised) {
    if (hasGoal && revised) {
      const weeks = waveTemplates(totalWeeks - 1).flatMap((wave, index) => wave.map((template) => ({ ...level.weeks[template], template, wave: index })));
      weeks[weeks.length - 1].guidance = "Semaine légère juste avant le test : peu de séries, pour arriver frais.";
      return [...weeks, ...planWeeks(level, 1, true)];
    }
    return Array.from({ length: totalWeeks }, (_, index) => {
      if (hasGoal && index === totalWeeks - 1) {
        return { test: true, phase: "Test des objectifs", accessorySets: 1, deload: true, guidance: "Semaine de test : séances courtes, montée progressive puis tentative à la charge visée. Repose-toi 48 h avant." };
      }
      const template = index % 4;
      return { ...level.weeks[template], template, wave: Math.floor(index / 4) };
    });
  }

  function renderProgram(level, maxes, profile, flags) {
    results.replaceChildren();
    const active = Log.activeProgram("sbd");
    const choice = Rhythm.read(active);
    // Sans 1RM (« En douceur ») : charges libres, réglées au ressenti.
    const free = !maxes;
    // Chaque semaine porte son rang (il peut changer en cours de plan) et dit
    // si le membre l'a allégée.
    const volumeRank = (week) => (choice.chosen ? Rhythm.rankFor(choice, week.rank) : week.rank);
    const extraSets = (week, kind) => (week.deload || !volumeRank(week) ? 0 : (RANK_VOLUME[volumeRank(week)][kind] ?? 0));
    const lighten = (week, sets) => (week.light ? Coach.lighten(sets) : sets);
    const accessorySets = (week, priority = 0) =>
      week.before
        ? Coach.recover(accessorySets(week.before, priority))
        : lighten(week, Math.max(1, week.accessorySets + extraSets(week, "accessory"))) + priority;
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

    // Objectif daté : durée du plan et faisabilité ; sinon bloc de 4 semaines.
    const goal = Goals ? Goals.load("sbd") : null;
    const assessment = goal && !free ? Goals.assess("sbd", goal, maxes) : null;
    // Semaine de test : sa dernière séance tombe le jour de l'objectif.
    const testCount = level.sessions.length >= 4 ? 3 : 2;
    const schedule = goal ? Rhythm.schedule(goal, 4, 24, choice, Log.dayOffsets(testCount).at(-1)) : null;
    const cycle = schedule
      ? { plan: schedule.plan, current: schedule.current, start: schedule.start, final: schedule.final }
      : Log
        ? Log.cycle("sbd", 4)
        : { plan: "bloc", current: 0 };
    currentPlan = cycle.plan;
    const revised = REVISED_ENGINES.includes(Log.configOf("sbd", active).engine);
    const recovery = RECOVERY_ENGINES.includes(Log.configOf("sbd", active).engine);
    const maxPercentage = (week) => (choice.easy && Log.configOf("sbd", active).engine === ENGINE ? EASY_CAPS[week.template] : 70);
    const weeks = planWeeks(level, schedule ? schedule.weeks : 4, Boolean(goal), revised).map((week, index) => {
      const weekRank = Log.rankAt(active, Log.addDaysISO(cycle.start, 7 * index));
      return {
        ...week,
        rank: Object.prototype.hasOwnProperty.call(RANK_VOLUME, weekRank) ? weekRank : null,
        light: !week.deload && Log.isLight(active, cycle.plan, index),
      };
    });
    // Calcul 3 : chaque décharge garde la semaine de charge qui la précède, dont
    // elle fait 60 % des séries (jamais la semaine de test).
    weeks.forEach((week, index) => {
      if (!recovery || !week.deload || week.test) return;
      week.before = { ...weeks[index - 1], light: false };
      if (!goal || !weeks[index + 1]?.test) week.guidance = "Environ 40 % de séries en moins que la semaine précédente, pour assimiler le bloc. Si tout le bloc est réussi sans effort excessif, une hausse te sera proposée ensuite.";
      else week.guidance = "Semaine légère juste avant le test : environ 40 % de séries en moins, pour arriver frais.";
    });
    const rank = weeks[cycle.current].rank;
    const waves = goal && revised ? weeks.at(-2).wave + 1 : Math.max(1, Math.ceil((weeks.length - (goal ? 1 : 0)) / 4));

    // 1RM de travail de chaque semaine : il monte vague après vague vers la
    // cible réaliste, puis s'ajuste aux séances validées.
    const liftPlan = {};
    Object.keys(lifts).forEach((key) => {
      const assessed = assessment?.lifts.find((lift) => lift.key === key);
      const start = assessed ? assessed.current : free ? 0 : maxes[key] + (goal ? 0 : (Log.progressOf("sbd", key)?.kg ?? 0));
      const end = assessed ? Math.max(start, assessed.planTarget) : start;
      const adjusted = Log ? Log.strengthAdjustment("sbd", key) : { factor: 1, samples: 0 };
      // Départ déjà relevé d'après les séances : elles n'ajoutent rien de plus.
      const counted = assessed && assessed.current > assessed.declared;
      const adjustment = counted ? { ...adjusted, factor: Math.min(1, adjusted.factor) } : adjusted;
      liftPlan[key] = { start, end, adjustment, attempt: assessed ? assessed.planTarget : null };
    });
    const oneRepMaxFor = (key, week, weekIndex) => {
      const { start, end, adjustment } = liftPlan[key];
      const progress = week.test ? 1 : week.wave / waves;
      const base = start * (end / start) ** progress;
      return weekIndex >= cycle.current ? base * adjustment.factor : base;
    };

    const capIntensity = flags.conservative || choice.easy;
    const allSubstituted = Object.values(mainLifts).every((lift) => lift.substitute);
    const volume = Rhythm.volumeText(choice, rank, "Force");
    const heading = document.createElement("div");
    heading.className = "sbd-result-heading";
    heading.append(
      createTextElement("h3", "", `Bloc SBD · ${level.label}${goal ? ` · ${weeks.length} semaines` : ""}`),
      createTextElement(
        "p",
        "",
        free
          ? `${level.frequency} · sans 1RM enregistrés, choisis une charge que tu maîtrises : il doit te rester 3 à 4 répétitions à la fin de chaque série. Enregistre tes 1RM dans Mes données le jour où tu les connais, et le programme calcule tes charges.`
          : allSubstituted
          ? `${level.frequency} · mouvements de la barre remplacés par des variantes adaptées à ton profil, charge réglée au ressenti (RPE).`
          : `${level.frequency} · périodisation ondulée : jour lourd, jour de volume et variante technique pour chaque mouvement, charges calculées sur tes 1RM${capIntensity ? " · intensité plafonnée à 70 % et 5 répétitions minimum" : ""}. Si le RPE réel dépasse la cible de plus d'un point, retire 5 % sur les séries suivantes.`,
      ),
      ...(volume ? [createTextElement("p", "", `${volume}.`)] : []),
    );
    const adjustments = Object.entries(liftPlan)
      .filter(([, plan]) => plan.adjustment.samples && Math.round((plan.adjustment.factor - 1) * 100) !== 0)
      .map(([key, plan]) => {
        const percent = Math.round((plan.adjustment.factor - 1) * 100);
        return `${lifts[key].label} ${percent > 0 ? "+" : "−"}${Math.abs(percent)} %`;
      });
    if (adjustments.length) {
      heading.append(
        createTextElement(
          "p",
          "program-adapt-summary",
          `Charges adaptées à tes dernières séances validées : ${adjustments.join(", ")}, à partir de la semaine ${cycle.current + 1}.`,
        ),
      );
    }
    const raised = goal || free ? [] : Object.keys(lifts).filter((key) => !mainLifts[key].substitute && Log.progressOf("sbd", key));
    if (raised.length) {
      heading.append(
        createTextElement(
          "p",
          "program-adapt-summary",
          `Charges de travail augmentées après tes blocs réussis : ${raised.map((key) => `${lifts[key].label.toLowerCase()} ${formatWeight(liftPlan[key].start)} kg`).join(", ")}. Ton record, lui, ne change pas.`,
        ),
      );
    }
    results.append(heading);
    const infos = goal && assessment ? [renderAssessment(goal, assessment, schedule)] : [];

    const method = document.createElement("div");
    method.className = "program-swaps program-method";
    method.append(createTextElement("p", "eyebrow", "SUIVI DES SÉANCES"));
    const rules = document.createElement("ul");
    [
      "Après chaque séance, ouvre « Valider ma séance » : réponds pour chaque exercice. Objectif pas atteint : indique tes répétitions et ta charge réelles.",
      "Objectif manqué : les charges des semaines suivantes baissent d'après ton 1RM estimé. Séances réussies : elles montent légèrement.",
      "Le programme s'ouvre sur la semaine en cours. Les flèches permettent de consulter les autres semaines.",
    ].forEach((text) => rules.append(createTextElement("li", "", text)));
    method.append(rules);
    infos.push(method);
    const swapBox = renderSwaps([...swaps.values()]);
    if (swapBox) infos.push(swapBox);
    // Repères empilés sur ordinateur, en carrousel sur mobile.
    const strip = document.createElement("div");
    strip.className = "program-info-strip";
    strip.append(...infos);
    if (infos.length > 1) {
      strip.dataset.mobileCarousel = "program-infos";
      strip.dataset.mobileCarouselStart = "0";
    }
    results.append(strip);

    const weekGrid = document.createElement("div");
    weekGrid.className = "sbd-week-grid";

    // Prescription d'un rôle pour la semaine, plafonnée pour les profils prudents.
    const prescriptionFor = (role, week) => {
      const planned = level.roles[role][week.template];
      const setsOf = (load) => Math.max(2, level.roles[role][load.template].sets + extraSets(load, role));
      const base = { ...planned, sets: week.before ? Coach.recover(setsOf(week.before)) : lighten(week, setsOf(week)) };
      return capIntensity
        ? { ...base, percentage: Math.min(base.percentage, maxPercentage(week)), reps: Math.max(base.reps, 5), note: "", ...(choice.easy ? { rpe: "6" } : {}) }
        : base;
    };
    const headings = ["Exercice", "Séries × reps", "Charge", "Repos", "Effort"];
    // 3 min sur les mouvements principaux, 90 s en renforcement.
    const restOf = (row) => (row.className?.includes("accessory") ? "90 s" : "3 min");

    function sessionTable(label, rows) {
      const tableWrap = document.createElement("div");
      tableWrap.className = "sbd-table-wrap";
      const table = document.createElement("table");
      table.className = "sbd-program-table custom-program-table";
      table.setAttribute("aria-label", label);
      const head = document.createElement("thead");
      const headerRow = document.createElement("tr");
      headings.forEach((headingText) => createCell(headerRow, "th", headingText, "col"));
      // Colonne ajoutée à l'affichage : le contenu du plan ne change pas.
      headerRow.children[3].className = "rest-guide-cell";
      head.append(headerRow);
      const body = document.createElement("tbody");
      const guide = window.LuxaSessionMode.restGuide(rows.map((row) => ({ dose: row.dose, rest: restOf(row), item: { kind: row.kind || "strength" } })));
      if (guide.intro) tableWrap.append(guide.intro);
      rows.forEach((rowData, rowIndex) => {
        const row = document.createElement("tr");
        row.className = rowData.className || "";
        const name = createTextElement("td", "", rowData.name);
        name.dataset.label = headings[0];
        if (rowData.priority) name.append(createTextElement("span", "priority-badge", "Priorité"));
        if (rowData.note) name.append(createTextElement("small", "program-adapt-note", rowData.note));
        row.append(name);
        createCell(row, "td", rowData.dose, "", headings[1]);
        createCell(row, "td", rowData.load, "", headings[2]);
        createCell(row, "td", restOf(rowData), "", headings[3]);
        row.lastElementChild.className = "rest-guide-cell";
        if (guide.rests[rowIndex]) row.lastElementChild.append(guide.rests[rowIndex]);
        createCell(row, "td", rowData.effort, "", headings[4]);
        body.append(row);
      });
      table.append(head, body);
      window.LuxaExerciseDemos.addColumn(table, rows, headings[3]);
      window.LuxaSessionVisuals.decorate(table, rows.map((row) => ({ key: row.key, kind: row.kind || "strength", target: row.target })));
      tableWrap.append(table);
      return tableWrap;
    }

    // Séances de la semaine de test : montée progressive puis tentative.
    function testSessions() {
      const order = level.sessions.length >= 4 ? [["squat"], ["bench"], ["deadlift"]] : [["squat", "bench"], ["deadlift"]];
      return order.map((keys, index) => ({
        day: `Jour ${index + 1}`,
        load: keys.some((key) => key !== "bench") ? "j" : "d",
        name: `Test · ${keys.map((key) => lifts[key].label).join(" + ")}`,
        rows: keys.map((key) => {
          const lift = mainLifts[key];
          const attempt = Math.round((liftPlan[key].attempt || oneRepMaxFor(key, { test: true }, weeks.length - 1)) / 2.5) * 2.5;
          // Calcul 2, profil prudent (moins de 18 ans par exemple) : pas de maximum.
          const careful = revised && flags.conservative;
          if (lift.substitute || free || careful) {
            return { key: `${key}-variante`, name: `${lift.name} · test de 5 répétitions`, dose: "1 × 5", load: "Charge libre", effort: careful ? "RPE 7–8, 2 à 3 répétitions en réserve" : "RPE 8–9", target: { sets: 1, reps: 5 } };
          }
          return {
            key,
            name: `Test 1RM · ${lift.name}`,
            dose: "Montée : 5 × 50 %, 3 × 70 %, 1 × 85 %, 1 × 92 %",
            load: `Tentative ${formatWeight(attempt)} kg`,
            effort: "RPE 9–10, technique propre",
            target: { sets: 1, reps: 1, load: attempt, rir: 0 },
          };
        }),
      }));
    }

    // Séance validée : son tableau garde les séries et les charges notées, comme
    // « Modifier ma séance ». Les résultats enregistrés ne changent que les
    // séances suivantes.
    function recordedRows(rows, saved) {
      if (!saved) return rows;
      return rows.map((row) => {
        const item = saved.items.find((entry) => entry.key === row.key);
        if (!item) return row;
        const dose = item.label.match(/ · (\d+ × .+?)(?: à [\d,]+ kg)?$/)?.[1] ?? row.dose;
        const { load } = item.target;
        const weight = load && `${formatWeight(load)} kg`;
        const shown = !load ? (row.target.load ? "Charge libre" : row.load) : row.target.load ? row.load.replace(/[\d,]+ kg/, weight) : weight;
        return { ...row, dose, load: shown, note: "", target: item.target };
      });
    }

    const planned = [];
    // Séances du test, pour le résultat final (js/program-result.js).
    const finalTests = [];
    weeks.forEach((week, weekIndex) => {
      const card = document.createElement("article");
      card.className = `sbd-week-card${week.deload ? " is-deload" : ""}${weekIndex === cycle.current ? " is-current" : ""}`;
      let meta;
      if (week.test) meta = week.guidance;
      else {
        const sub = SUBSTITUTE_WEEKS[week.template] || SUBSTITUTE_WEEKS[0];
        const roleSummary = ["heavy", "volume", "technique"]
          .map((role) => {
            const r = prescriptionFor(role, week);
            return `${ROLE_LABELS[role]} ${r.sets} × ${r.reps} à ${formatWeight(r.percentage)} %`;
          })
          .join(" · ");
        meta = `${week.light ? "Semaine allégée à ta demande : moins de séries, mêmes charges. " : ""}${free ? `Charge libre · ${sub.reps} répétitions · ${sub.effort}` : allSubstituted ? `Variantes adaptées · ${sub.reps} répétitions · ${sub.effort}` : roleSummary} · renforcement : ${accessorySets(week)} série${accessorySets(week) > 1 ? "s" : ""} par exercice. ${week.guidance}`;
      }
      card.append(
        createTextElement("p", "eyebrow", `Semaine ${weekIndex + 1}${weekIndex === cycle.current ? " · en cours" : ""}`),
        createTextElement("h4", "", week.phase),
        createTextElement("p", "sbd-week-meta", meta),
      );

      const daySessions = week.test
        ? testSessions()
        : sessions.map((session) => {
            const sub = SUBSTITUTE_WEEKS[week.template] || SUBSTITUTE_WEEKS[0];
            const rows = session.exercises.map(({ lift: liftKey, role }) => {
              const lift = mainLifts[liftKey];
              const r = prescriptionFor(role, week);
              const adjustment = liftPlan[liftKey].adjustment;
              const note = weekIndex >= cycle.current && Tracker && adjustment.lastFailed ? Tracker.strengthNote(adjustment) : "";
              if (lift.substitute || free) {
                return {
                  key: lift.substitute ? `${liftKey}-variante` : liftKey,
                  name: `${lift.name} · ${ROLE_LABELS[role].toLowerCase()}`,
                  dose: `${r.sets} × ${sub.reps}`,
                  load: "Charge libre",
                  effort: sub.effort,
                  className: `sbd-role-${role}`,
                  target: { sets: r.sets, reps: sub.reps },
                  // Sans 1RM, la charge notée sert de repère et d'estimation.
                  logLoad: free && !lift.substitute,
                };
              }
              const name = (VARIANTS[role] && VARIANTS[role][liftKey]) || lift.name;
              const oneRepMax = oneRepMaxFor(liftKey, week, weekIndex);
              const load = Math.round((oneRepMax * r.percentage) / 100 / 2.5) * 2.5;
              return {
                key: liftKey,
                name: `${ROLE_LABELS[role]} · ${name}`,
                dose: `${r.sets} × ${r.reps}`,
                load: `${formatWeight(load)} kg · ${formatWeight(r.percentage)} %`,
                effort: `RPE ${r.rpe}${r.note ? ` · ${r.note}` : ""}`,
                className: `sbd-role-${role}`,
                note,
                target: { sets: r.sets, reps: r.reps, load, rir: reserveFromRpe(r.rpe), tm: oneRepMax, ...(weekIndex >= cycle.current ? Log.appliedTarget(liftPlan[liftKey].adjustment.factor) : {}) },
              };
            });
            session.accessories.forEach((accessory) => {
              const reps = /^\d+/.test(accessory.reps) && !/\bs\b/.test(accessory.reps) ? Number.parseInt(accessory.reps, 10) : null;
              const sets = accessorySets(week, accessory.priority ? 1 : 0);
              rows.push({
                key: `acc-${slug(accessory.name)}`,
                name: `${accessory.priority ? "Priorité" : "Renforcement"} · ${accessory.name}`,
                dose: `${sets} × ${accessory.reps}`,
                load: "Au ressenti",
                effort: flags.conservative ? "RPE 6–7 · 3 reps en réserve" : "RPE 7–8 · 2–3 reps en réserve",
                className: `sbd-accessory-row${accessory.priority ? " is-priority" : ""}`,
                kind: reps ? "strength" : "check",
                target: reps ? { sets, reps } : {},
              });
            });
            const focus = session.exercises.map(({ lift: liftKey, role }) => `${lifts[liftKey].label.split(" ")[0]} ${ROLE_LABELS[role].toLowerCase()}`).join(" · ");
            // Squat ou soulevé de terre lourd, ou en volume : les jambes travaillent dur.
            const load = session.exercises.some(({ lift: liftKey, role }) => liftKey !== "bench" && role !== "technique") ? "j" : "d";
            return { day: session.day, load, name: focus, rows };
          });

      const sessionGrid = document.createElement("div");
      sessionGrid.className = "custom-session-list";
      const dates =
        Log && cycle.start ? Rhythm.dates({ choice, start: cycle.start, weekIndex, count: daySessions.length, final: cycle.final || null }) : [];
      daySessions.forEach((session, dayIndex) => {
        const dayName = `Jour ${Log.dayNumber(weekIndex, dayIndex)}`;
        const rows = recordedRows(session.rows, Log.get("sbd", cycle.plan, weekIndex, dayIndex));
        const block = document.createElement("section");
        block.className = "custom-session";
        planned.push({ week: weekIndex, day: dayIndex, date: dates[dayIndex] ?? null, title: session.name, hard: true, load: session.load });
        block.append(createTextElement("h5", "", `${dayName} · ${session.name}`));
        if (Tracker && dates[dayIndex]) block.append(Tracker.dateLine(dates[dayIndex], block));
        block.append(
          createTextElement(
            "p",
            "custom-session-warmup",
            WARMUP,
          ),
          sessionTable(`SBD semaine ${weekIndex + 1}, ${dayName}`, rows),
        );
        if (Tracker) {
          const items = rows.map((row) => ({
            key: row.key,
            label: `${row.name.replace(/^(Renforcement|Priorité) · /, "")} · ${row.dose.startsWith("Montée") ? row.load : row.dose}${row.target.load && !row.dose.startsWith("Montée") ? ` à ${formatWeight(row.target.load)} kg` : ""}`,
            kind: row.kind || "strength",
            target: row.target,
            ...(row.logLoad ? { logLoad: true } : {}),
          }));
          if (week.test) finalTests.push({ day: dayIndex, date: dates[dayIndex] ?? null, title: `SBD · semaine ${weekIndex + 1} · ${dayName.toLowerCase()}`, items });
          block.append(
            Tracker.create({
              program: "sbd",
              plan: cycle.plan,
              week: weekIndex,
              day: dayIndex,
              title: `SBD · semaine ${weekIndex + 1} · ${dayName.toLowerCase()}`,
              items,
              steps: rows.map((row, index) => ({
                name: row.name,
                dose: row.dose,
                detail: `${row.load} · ${row.effort}`,
                rest: restOf(row),
                note: row.note,
                item: items[index],
              })),
              intro: WARMUP,
            }),
          );
        }
        sessionGrid.append(block);
      });
      card.append(sessionGrid);
      weekGrid.append(card);
    });

    results.append(weekGrid);
    const weekCount = (index) => planned.filter((session) => session.week === index).length;
    const progress = goal || free ? null : progressBox(level, mainLifts, liftPlan, cycle, active);
    if (progress) heading.before(progress);
    heading.before(
      Coach.render({
        program: "sbd",
        agenda: {
          plan: cycle.plan,
          start: cycle.start,
          end: goal ? goal.date : null,
          counts: weeks.map((_, index) => weekCount(index)),
          fixed: weeks.flatMap((week, index) => (week.deload ? [index] : [])),
        },
        sessions: planned,
        rank: {
          member: choice.easy ? null : memberRank(),
          from: Coach.nextWeekStart({ start: cycle.start, current: cycle.current, weeks: weeks.length, end: goal ? goal.date : null }),
        },
      }),
    );
    window.LuxaProgramWeekPicker.enhance(weekGrid, {
      initial: viewedWeek ?? cycle.current,
      onChange: (index) => {
        viewedWeek = index;
      },
    });
    window.LuxaProgramFocus.arrange(results, weekGrid);
    // Semaine de test : meilleures barres, puis bilan du programme.
    if (finalTests.length && cycle.current === weeks.length - 1) {
      window.LuxaProgramResult.render({ container: results, program: "sbd", plan: cycle.plan, week: weeks.length - 1, date: goal.date, tests: finalTests });
    }
    results.hidden = false;
  }

  // ---- Progression sans objectif daté ------------------------------------------
  // Un bloc est réussi pour un mouvement si ses séances des 3 semaines chargées
  // ont été faites (une absence au plus), toutes réussies, sans douleur ni
  // semaine allégée. La séance la plus dure décide ensuite de la hausse : 7 au
  // plus, normale ; 8 (ou l'ancien « dur »), prudente ; 9 ou 10, aucune.
  const PROGRESS_KG = 2.5;
  const PRUDENT_KG = 1.25;
  const LOADED_WEEKS = 3;
  // Kilos proposés pour un mouvement après le bloc `plan` (0 : aucune hausse).
  function progressStep(key, level, plan, active) {
    const planned = LOADED_WEEKS * level.sessions.filter((session) => session.exercises.some(({ lift }) => lift === key)).length;
    const done = Log.list("sbd", plan).filter((session) => session.week < LOADED_WEEKS && Log.isPerformed(session) && session.items.some((item) => item.key === key));
    if (!planned || done.length < planned - 1) return 0;
    if ([0, 1, 2].some((week) => Log.isLight(active, plan, week))) return 0;
    if (done.some((session) => Log.sessionVerdict(session) !== "reussie" || session.pain || session.rpe >= 9 || Log.effortLevel(session) === 4)) return 0;
    return done.some((session) => Log.effortLevel(session) === 3) ? PRUDENT_KG : PROGRESS_KG;
  }
  // Proposée au début du bloc suivant. null si rien ne la justifie ou si le
  // membre a déjà répondu.
  function progressBox(level, mainLifts, liftPlan, cycle, active) {
    if (!active || !cycle.index) return null;
    const plan = cycle.plan.replace(/-\d+$/, `-${cycle.index - 1}`);
    if (active.progress?.answered === plan) return null;
    const known = Object.keys(lifts).filter((key) => !mainLifts[key].substitute);
    const steps = Object.fromEntries(known.map((key) => [key, progressStep(key, level, plan, active)]).filter(([, kilos]) => kilos));
    if (!Object.keys(steps).length) return null;
    const box = document.createElement("section");
    box.className = "coach-box";
    const title = createTextElement("h3", "coach-box-title", "Bloc réussi");
    title.id = "sbd-progress-title";
    box.setAttribute("aria-labelledby", title.id);
    const list = document.createElement("ul");
    list.className = "coach-box-list";
    Object.entries(steps).forEach(([key, kilos]) => {
      const { start } = liftPlan[key];
      const prudent = kilos === PRUDENT_KG ? " (hausse prudente : une séance à 8/10 d'effort)" : "";
      list.append(createTextElement("li", "", `${lifts[key].label} : ${formatWeight(start)} → ${formatWeight(start + kilos)} kg${prudent}`));
    });
    const kept = known.filter((key) => !steps[key]);
    const action = (className, text, chosen, message) => {
      const node = createTextElement("button", className, text);
      node.type = "button";
      node.addEventListener("click", () => {
        Log.answerProgress("sbd", plan, chosen);
        Tracker.announce(message);
        // Le programme vient d'être recalculé : le focus va à son titre.
        const heading = results.querySelector(".coach-box-title, h3");
        if (heading) heading.tabIndex = -1;
        heading?.focus();
      });
      return node;
    };
    const actions = document.createElement("div");
    actions.className = "struggle-box-actions";
    actions.append(
      action("btn btn-primary", "Accepter la hausse", steps, "Charges de travail augmentées. Ton record ne change pas."),
      action("btn btn-outline", "Garder mes charges", {}, "Charges gardées."),
    );
    box.append(
      title,
      createTextElement("p", "", "Tes séances du dernier bloc sont réussies sur ces mouvements. Veux-tu augmenter la base de calcul de tes charges ?"),
      list,
      ...(kept.length ? [createTextElement("p", "", `${kept.map((key) => lifts[key].label).join(" et ")} : charges gardées (séances manquées ou partielles, effort trop élevé ou douleur).`)] : []),
      actions,
    );
    return box;
  }

  function applyProfileDefaults() {
    const { profile, saved } = Profile.load();
    if (notice) Profile.renderNotice(notice);
    // Programme validé : son niveau est figé. Sinon, le rang Force propose un
    // niveau (3 séances jusqu'à Argent, 4 à partir d'Or), à défaut le profil.
    const active = Log ? Log.activeProgram("sbd") : null;
    if (active && Object.prototype.hasOwnProperty.call(levels, active.settings.level)) levelInput.value = active.settings.level;
    else if (memberRank()) levelInput.value = ["bronze", "argent"].includes(memberRank()) ? "beginner" : "expert";
    else if (saved) levelInput.value = profile.experience === "debutant" ? "beginner" : "expert";
  }
  const memberRank = () => window.luxaFitPerformance.getMemberRanks()?.strength ?? null;

  // ---- Objectif SBD (formulaire de la page, même stockage que le Dashboard) --
  const goalInputs = {
    squat: document.querySelector('[data-sbd-goal="squat"]'),
    bench: document.querySelector('[data-sbd-goal="bench"]'),
    deadlift: document.querySelector('[data-sbd-goal="deadlift"]'),
    date: document.querySelector('[data-sbd-goal="date"]'),
  };
  const hasGoalForm = Goals && Object.values(goalInputs).every((input) => input instanceof HTMLInputElement);

  function fillGoalForm() {
    if (!hasGoalForm) return;
    const goal = Goals.load("sbd");
    Object.keys(lifts).forEach((key) => {
      goalInputs[key].value = goal && goal[key] ? String(goal[key]) : "";
    });
    goalInputs.date.value = goal ? goal.date : "";
    goalInputs.date.min = Goals.addDays(Goals.today(), 7);
  }

  // Enregistre l'objectif saisi. Renvoie false si la saisie est invalide.
  function saveGoalFromForm() {
    if (!hasGoalForm) return true;
    const values = {};
    let any = false;
    for (const key of Object.keys(lifts)) {
      const raw = goalInputs[key].value.trim();
      if (!raw) continue;
      const kg = Number(raw.replace(",", "."));
      if (!isValidMax(kg)) {
        setStatus(`L'objectif ${lifts[key].label} doit être une charge entre 0,5 et 1000 kg.`, "error");
        goalInputs[key].focus();
        return false;
      }
      values[key] = kg;
      any = true;
    }
    if (!any) {
      if (Goals.load("sbd")) Goals.clear("sbd");
      return true;
    }
    if (!goalInputs.date.value) {
      setStatus("Indique la date à laquelle tu veux atteindre ces charges.", "error");
      goalInputs.date.focus();
      return false;
    }
    try {
      Goals.save("sbd", { ...values, date: goalInputs.date.value });
      return true;
    } catch (error) {
      setStatus(error.message, "error");
      goalInputs.date.focus();
      return false;
    }
  }

  // Niveau du programme : celui du programme validé, sinon celui du questionnaire.
  function currentLevelKey() {
    const active = Log ? Log.activeProgram("sbd") : null;
    return active ? active.settings.level : levelInput.value;
  }

  function generate(announce = true) {
    const levelKey = currentLevelKey();
    if (!Object.prototype.hasOwnProperty.call(levels, levelKey)) {
      setStatus("Choisis un niveau valide pour générer le bloc.", "error");
      return false;
    }
    const choice = Rhythm.read(Log.activeProgram("sbd"));
    const maxes = choice.easy && !hasLifts() ? null : readMaxes();
    if (!maxes && !(choice.easy && !hasLifts())) {
      results.hidden = true;
      return false;
    }

    const { profile, saved } = Profile.load();
    const flags = Profile.flags(profile);
    const level = choice.sessions ? { ...levels[levelKey], sessions: SPLITS[choice.sessions] ?? levels[levelKey].sessions, frequency: `${choice.sessions} séances par semaine` } : levels[levelKey];
    renderProgram(level, maxes, profile, flags);
    if (!announce) return true;
    setStatus(
      saved
        ? `Bloc ${level.label.toLowerCase()} validé et enregistré : il est ${maxes ? "calculé à partir de tes records et " : ""}adapté à ton profil.`
        : `Bloc ${level.label.toLowerCase()} validé et enregistré. Renseigne ton profil dans Mes données pour l'adapter à ton âge et à tes douleurs.`,
      "success",
    );
    return true;
  }

  // Seul un programme validé s'affiche ; il se recalcule avec les dernières
  // données (records, profil, séances validées, objectif).
  function showActive(message) {
    if (!lock.isActive()) {
      results.hidden = true;
      results.replaceChildren();
      currentPlan = null;
      return;
    }
    if (generate(false) && message) setStatus(message, "loaded");
  }

  // Étapes « avant de créer ton programme » (js/program-lock.js).
  const savedRecords = () => window.luxaFitPerformance?.getPerformance?.() ?? {};
  const hasLifts = () => ["squat", "bench", "deadlift"].every((key) => Number(savedRecords()[key]) > 0);
  const hasProfile = () => Boolean(window.LuxaAthleteProfile?.load().saved);
  let questions = null;
  let rhythmChoice = null;
  const lock = window.LuxaProgramLock.bind({
    program: "sbd",
    checklist: [
      {
        label: "Tes 1RM : squat, développé couché, soulevé de terre",
        done: hasLifts,
        href: "dashboard.html#saisie",
        action: "Enregistrer mes 1RM",
        // « En douceur » : les charges se règlent au ressenti.
        get optional() {
          return rhythmChoice === "douceur";
        },
      },
      { label: "Ton profil (date de naissance, objectif, matériel, douleurs)", done: hasProfile, href: "dashboard.html#profil", action: "Compléter mon profil", optional: true },
    ],
    lastStep: "Choisis ton rythme, tes jours de repos, ton niveau et, si tu veux, une barre visée avec une date, puis valide ton bloc.",
    bar: document.querySelector("[data-program-lock]"),
    questionnaire: [document.querySelector("[data-program-questionnaire]")],
    plan: () => currentPlan,
    onAbandon: (reason) => {
      // L'objectif faisait partie du programme abandonné.
      if (Goals && Goals.load("sbd")) Goals.clear("sbd");
      applyProfileDefaults();
      questions.reset();
      fillGoalForm();
      showActive();
      setStatus(`${reason === "completed" ? "Programme terminé" : "Programme abandonné"}. Remplis le questionnaire pour créer un nouveau bloc.`, "info");
    },
  });

  window.addEventListener("luxafit:performancechange", () => showActive());
  window.addEventListener("luxafit:trainingchange", () => showActive());
  window.addEventListener("luxafit:goalchange", (event) => {
    if (event.detail?.kind === "sbd") showActive();
  });
  window.addEventListener("storage", (event) => {
    if (event.key === null || event.key === Profile.STORAGE_KEY) {
      // Données remplacées en bloc (connexion, déconnexion) ou profil modifié.
      applyProfileDefaults();
      fillGoalForm();
      showActive();
    } else if (event.key === STORAGE_KEY) {
      showActive();
    } else if ((Log && event.key === Log.STORAGE_KEY) || (Goals && event.key === Goals.STORAGE_KEY)) {
      applyProfileDefaults();
      fillGoalForm();
      showActive();
    }
  });
  generateButton.addEventListener("click", () => {
    const refused = lock.refusal();
    if (refused) {
      setStatus(refused, "error");
      return;
    }
    if (!Object.prototype.hasOwnProperty.call(levels, levelInput.value)) {
      setStatus("Choisis un niveau valide pour générer le bloc.", "error");
      return;
    }
    const answers = questions.values();
    if (!answers) return;
    const easy = answers.rhythm === "douceur";
    if (!(easy && !hasLifts()) && !readMaxes()) return;
    const settings = { level: levelInput.value, rank: memberRank() ?? "bronze", ...answers };
    window.LuxaProgramLoad.check({ program: "sbd", settings, trigger: generateButton }, (chosen) => {
      // En douceur : pas de barre visée, donc pas de semaine de test.
      if (easy) {
        if (Goals.load("sbd")) Goals.clear("sbd");
      } else if (!saveGoalFromForm()) return;
      // Questionnaire validé : le programme est enregistré et verrouillé.
      Log.activate("sbd", { ...settings, ...chosen }, { engine: ENGINE });
      lock.render();
      generate();
      lock.reveal();
    });
  });

  applyProfileDefaults();
  fillGoalForm();
  // Séances proposées : 3 pour un débutant ou en douceur, 4 sinon.
  questions = Rhythm.form({
    counts: [2, 3, 4, 5],
    suggest: (rhythm) => (rhythm === "douceur" || levelInput.value === "beginner" ? 3 : 4),
    onChange: (rhythm) => {
      rhythmChoice = rhythm;
      goalFields.hidden = rhythm === "douceur";
      lock.render();
    },
  });
  levelInput.addEventListener("change", () => questions.refresh());
  // Un programme validé s'affiche directement, ouvert sur la semaine en cours.
  showActive("Programme chargé : il s'ouvre sur ta semaine en cours.");
})();
