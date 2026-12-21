// Page Musculation : ancien générateur (moteur `physique-1`, programmes validés
// avant la V2, jamais modifié) et affichage commun aux deux moteurs. Les nouveaux
// programmes utilisent le moteur `physique-2` (js/musculation-program.js).
(() => {
  const Profile = window.LuxaAthleteProfile;
  const Exercises = window.LuxaExercises;
  const weekPicker = window.LuxaProgramWeekPicker;
  const container = document.querySelector("[data-physique-program]");
  const notice = document.querySelector("[data-profile-notice]");
  const validateButton = document.querySelector("[data-physique-validate]");
  const status = document.querySelector("[data-physique-status]");
  // Suivi des séances (facultatif : le programme reste affiché sans lui).
  const Log = window.LuxaTrainingLog;
  const Tracker = window.LuxaSessionTracker;
  const Coach = window.LuxaProgramCoach;
  const Rhythm = window.LuxaProgramRhythm;
  const Musculation = window.LuxaMusculation;
  let cycle = { plan: "bloc", current: 0 };
  // Programme validé, lu une fois par rendu.
  let active = null;
  // Rythme et jours de repos choisis (js/program-rhythm.js).
  let choice = Rhythm.read(null);
  let viewedWeek = null;

  if (!Profile || !Exercises || !weekPicker || !container || !Log || !Coach || !Rhythm || !Musculation || !(validateButton instanceof HTMLButtonElement) || !status) {
    throw new Error(
      "Le programme Physique nécessite le profil, le journal, le bilan de la semaine, le rythme, le questionnaire Musculation, la bibliothèque d'exercices, le sélecteur de semaine et son bouton de validation.",
    );
  }

  function setStatus(message, state) {
    status.textContent = message;
    status.dataset.state = state;
  }

  // Réglages du profil qui définissent le programme : figés à la validation.
  // L'âge, le poids et les douleurs restent ceux du profil actuel.
  const PROGRAM_FIELDS = ["goal", "experience", "days", "duration", "equipment", "priority"];

  function programProfile() {
    const { profile, saved } = Profile.load();
    const active = Log.activeProgram("physique");
    if (!active) return { profile, saved };
    const settings = Object.fromEntries(
      PROGRAM_FIELDS.filter((key) => active.settings[key] !== undefined).map((key) => [key, active.settings[key]]),
    );
    return { profile: Profile.normalize({ ...profile, ...settings }) || profile, saved };
  }

  // ---- Répartition des séances --------------------------------------------
  const TEMPLATES = {
    fullA: { name: "Corps entier A", focus: "full", slots: ["squat", "hpush", "hpull", "hinge", "lateral", "core", "biceps"] },
    fullB: { name: "Corps entier B", focus: "full", slots: ["hinge", "vpush", "vpull", "unilateral", "chest", "triceps", "core"] },
    fullC: { name: "Corps entier C", focus: "full", slots: ["squat", "hpush", "vpull", "hamstring", "reardelt", "glute", "core"] },
    upperA: { name: "Haut du corps A", focus: "upper", slots: ["hpush", "hpull", "vpush", "vpull", "lateral", "biceps", "triceps"] },
    upperB: { name: "Haut du corps B", focus: "upper", slots: ["vpull", "hpush", "hpull", "chest", "reardelt", "triceps", "biceps"] },
    lowerA: { name: "Bas du corps A", focus: "lower", slots: ["squat", "hinge", "unilateral", "hamstring", "calf", "core", "quad"] },
    lowerB: { name: "Bas du corps B", focus: "lower", slots: ["hinge", "squat", "unilateral", "glute", "quad", "core", "calf"] },
    push: { name: "Poussée", focus: "upper", slots: ["hpush", "vpush", "chest", "lateral", "triceps", "triceps", "core"] },
    pull: { name: "Tirage", focus: "upper", slots: ["vpull", "hpull", "reardelt", "biceps", "hpull", "biceps", "core"] },
    legs: { name: "Jambes", focus: "lower", slots: ["squat", "hinge", "unilateral", "hamstring", "quad", "calf", "core"] },
  };

  function chooseSplit(profile, flags) {
    const simple = profile.experience === "debutant" || flags.conservative || choice.easy;
    // Au-delà de 3 séances, les profils prudents ajoutent des séances douces.
    const strengthDays = flags.conservative ? Math.min(profile.days, 3) : profile.days;
    let split;
    if (strengthDays === 2) split = ["fullA", "fullB"];
    else if (strengthDays === 3)
      split = simple ? ["fullA", "fullB", "fullC"] : ["upperA", "lowerA", "fullC"];
    else if (strengthDays === 4) split = ["upperA", "lowerA", "upperB", "lowerB"];
    else if (strengthDays === 5) split = ["upperA", "lowerA", "push", "pull", "legs"];
    else split = ["push", "pull", "legs", "upperB", "lowerB", "fullC"];
    return { split, recoveryDays: profile.days - strengthDays };
  }

  // ---- Objectifs : séries, répétitions, repos ------------------------------
  const GOALS = {
    muscle: {
      compound: { sets: 3, reps: [8, 12], rest: "2 min" },
      isolation: { sets: 3, reps: [10, 15], rest: "75 s" },
      rir: 2,
      summary: "Hypertrophie : 8 à 15 répétitions, volume progressif.",
    },
    force: {
      compound: { sets: 4, reps: [4, 6], rest: "2 min 30 à 3 min" },
      isolation: { sets: 3, reps: [8, 12], rest: "90 s" },
      rir: 2,
      summary: "Force : séries courtes et lourdes sur les mouvements de base.",
    },
    performance: {
      compound: { sets: 4, reps: [5, 8], rest: "2 min 30" },
      isolation: { sets: 2, reps: [10, 12], rest: "75 s" },
      rir: 2,
      summary: "Performance : du lourd sur les mouvements de base, peu d'isolation, pour rester frais en force, en course et en HYROX.",
    },
    "perte-gras": {
      compound: { sets: 3, reps: [10, 12], rest: "90 s" },
      isolation: { sets: 2, reps: [12, 15], rest: "45 à 60 s" },
      rir: 2,
      cardio: "20 min en zone 2 (tu peux parler en phrases courtes)",
      summary: "Perte de gras : garder le muscle avec la musculation, dépense en plus avec le cardio.",
    },
    forme: {
      compound: { sets: 3, reps: [10, 12], rest: "90 s" },
      isolation: { sets: 2, reps: [12, 15], rest: "60 s" },
      rir: 3,
      cardio: "15 min à allure confortable",
      summary: "Remise en forme : volume modéré, musculation et cardio dans chaque séance.",
    },
    sante: {
      compound: { sets: 2, reps: [10, 15], rest: "90 s" },
      isolation: { sets: 2, reps: [12, 15], rest: "60 s" },
      rir: 3,
      cardio: "10 à 15 min à allure confortable",
      summary: "Santé et mobilité : mouvements maîtrisés, équilibre et endurance de base.",
    },
  };

  const PRIORITY_PATTERNS = {
    pectoraux: { patterns: ["chest", "hpush"], focus: "upper" },
    dos: { patterns: ["vpull", "hpull"], focus: "upper" },
    epaules: { patterns: ["lateral", "reardelt"], focus: "upper" },
    bras: { patterns: ["biceps", "triceps"], focus: "upper" },
    quadriceps: { patterns: ["quad", "unilateral"], focus: "lower" },
    "fessiers-ischios": { patterns: ["glute", "hamstring"], focus: "lower" },
    abdos: { patterns: ["core"], focus: "any" },
    mollets: { patterns: ["calf"], focus: "lower" },
  };

  // Volume selon le rang Force du membre, figé à la validation : séries en plus
  // ou en moins (mouvements de base, isolation) et répétitions en réserve.
  // Sans records enregistrés (aucun rang), l'expérience du profil suffit.
  const RANK_VOLUME = {
    bronze: { compound: -1, isolation: -1, rir: 1 },
    argent: { compound: 0, isolation: -1, rir: 1 },
    or: { compound: 0, isolation: 0, rir: 0 },
    elite: { compound: 1, isolation: 0, rir: 0 },
    champion: { compound: 1, isolation: 1, rir: 0 },
    chad: { compound: 1, isolation: 1, rir: -1 },
  };
  const weekStart = (weekIndex) => (cycle.start ? Log.addDaysISO(cycle.start, 7 * weekIndex) : "");
  const savedRank = (weekIndex) => {
    const rank = Log.rankAt(active, weekStart(weekIndex));
    return Object.prototype.hasOwnProperty.call(RANK_VOLUME, rank) ? rank : null;
  };

  const EXERCISES_BY_DURATION = { 30: 4, 45: 5, 60: 6, 75: 7, 90: 8 };

  function prescription(exercise, profile, flags, weekIndex) {
    const goal = GOALS[profile.goal];
    const base = exercise.type === "compound" ? goal.compound : goal.isolation;
    let sets = base.sets;
    let [low, high] = base.reps;
    let rir = goal.rir;

    const rank = choice.chosen ? Rhythm.rankFor(choice, savedRank(weekIndex)) : savedRank(weekIndex);
    if (rank) {
      const volume = RANK_VOLUME[rank];
      const extra = volume[exercise.type];
      // Séries ajoutées seulement si la durée choisie le permet (60 min et plus).
      if (extra < 0 || profile.duration >= 60) sets = Math.max(2, Math.min(5, sets + extra));
      rir += volume.rir;
    }
    if (profile.experience === "debutant") {
      sets = Math.min(sets, 3);
      if (profile.goal === "force") [low, high] = [5, 8];
    }
    // En douceur : pas de séries courtes et lourdes, 3 répétitions en réserve.
    if (choice.easy) {
      low = Math.max(low, 8);
      high = Math.max(high, low + 4);
      rir = Math.max(rir, 3);
      sets = Math.min(sets, 3);
    }
    if (flags.masters && profile.goal === "force") low = Math.max(low, 5);
    if (flags.conservative) {
      low = Math.max(low, 8);
      high = Math.max(high, low + 4);
      rir = Math.max(rir, 3);
      sets = Math.min(sets, 3);
    }
    return { sets, low, high, rir, rest: base.rest };
  }

  // Exercices au temps (gainage, équilibre, cardio, mobilité).
  function timedPrescription(exercise, profile, flags) {
    if (exercise.type === "balance") return { text: "3 × 20 à 30 s par jambe", rest: "30 s", effort: "Contrôle" };
    if (exercise.type === "mobility") return { text: exercise.duration || "10 min", rest: "—", effort: "Sans douleur" };
    if (exercise.type === "cardio") {
      const goal = GOALS[profile.goal];
      return {
        text: exercise.duration || goal.cardio || "10 à 15 min",
        rest: "—",
        effort: flags.cardio ? "Intensité légère" : "Zone 2",
      };
    }
    if (["dead-bug", "bird-dog"].includes(exercise.id))
      return { text: "3 × 8 par côté", rest: "45 s", effort: "Lent et contrôlé" };
    if (exercise.id === "wall-sit") return { text: "3 × 30 à 45 s", rest: "60 s", effort: "Effort soutenu" };
    if (exercise.id === "pallof") return { text: "3 × 10 par côté", rest: "45 s", effort: "Sans rotation" };
    return {
      text: flags.conservative ? "2 à 3 × 20 à 30 s" : "3 × 30 à 45 s",
      rest: "45 s",
      effort: flags.cardio ? "Respire normalement" : "Gainage solide",
    };
  }

  // ---- Construction des séances --------------------------------------------
  function buildSessions(profile, flags) {
    const { split, recoveryDays } = chooseSplit(profile, flags);
    const goal = GOALS[profile.goal];
    const replacements = new Map();
    const weekUsed = new Set();
    const priority = PRIORITY_PATTERNS[profile.priority] || null;
    let prioritySessions = 0;

    const sessions = split.map((key, index) => {
      const template = TEMPLATES[key];
      const used = new Set();
      let maxItems = EXERCISES_BY_DURATION[profile.duration] || 6;
      const extras = [];

      // Équilibre pour les 60 ans et plus, cardio selon l'objectif.
      if (flags.senior) extras.push("balance");
      if (goal.cardio) extras.push("cardio");
      maxItems -= Math.min(extras.length, profile.duration <= 45 ? extras.length : 1);
      maxItems = Math.max(maxItems, 3);

      const pickInto = (pattern, isPriority) => {
        const { exercise, replaced } = Exercises.pick(
          pattern,
          profile,
          flags,
          new Set([...used, ...weekUsed]),
        );
        if (!exercise || used.has(exercise.id)) return null;
        used.add(exercise.id);
        weekUsed.add(exercise.id);
        if (replaced && !replacements.has(replaced.from)) replacements.set(replaced.from, replaced);
        return { exercise, priority: isPriority };
      };

      const items = [];
      for (const pattern of template.slots) {
        const item = pickInto(pattern, false);
        if (item) items.push(item);
      }

      // Muscle prioritaire : un exercice dédié placé tôt dans la séance.
      if (priority) {
        // Séance pertinente : corps entier, ou séance qui travaille déjà ce muscle.
        const matchesFocus =
          priority.focus === "any" ||
          template.focus === "full" ||
          template.slots.some((slot) => priority.patterns.includes(slot));
        const remainingSessions = split.length - index;
        const needed = 2 - prioritySessions;
        if (matchesFocus || needed >= remainingSessions) {
          const pattern = priority.patterns[prioritySessions % priority.patterns.length];
          const existing = items.find((item) => item.exercise.patterns.includes(pattern));
          if (existing) {
            existing.priority = true;
            items.splice(items.indexOf(existing), 1);
            items.splice(1, 0, existing);
          } else {
            const added = pickInto(pattern, true);
            if (added) items.splice(1, 0, added);
          }
          prioritySessions += 1;
        }
      }

      // Respecte la durée : retire d'abord les derniers exercices non prioritaires.
      while (items.length > maxItems) {
        const removable = [...items].reverse().find((item) => !item.priority);
        if (!removable) break;
        items.splice(items.lastIndexOf(removable), 1);
      }

      extras.forEach((pattern) => {
        const item = pickInto(pattern, false);
        if (item) items.push(item);
      });

      return { name: template.name, focus: template.focus, items, kind: "strength" };
    });

    for (let day = 0; day < recoveryDays; day += 1) {
      const items = [];
      const cardio = Exercises.pick("cardio", profile, flags).exercise;
      if (cardio) items.push({ exercise: { ...cardio, duration: "20 à 30 min, intensité légère" }, priority: false });
      const balance = Exercises.pick("balance", profile, flags).exercise;
      if (balance) items.push({ exercise: balance, priority: false });
      items.push({
        exercise: {
          id: "mobility",
          name: "Mobilité hanches, épaules et chevilles",
          type: "mobility",
          duration: "10 min",
        },
        priority: false,
      });
      sessions.push({ name: `Séance douce ${day + 1}`, items, kind: "recovery" });
    }

    return { sessions, replacements: [...replacements.values()], prioritySessions };
  }

  // ---- Progression sur 4 semaines ------------------------------------------
  const WEEKS = [
    { phase: "Prise en main", guidance: "Bas de la fourchette de répétitions, une répétition en réserve de plus que prévu. Note tes charges." },
    { phase: "Progression", guidance: "Ajoute des répétitions à charge égale, sans perdre la technique." },
    { phase: "Intensification", guidance: "Haut de la fourchette. Si la semaine 2 était facile, augmente la charge de 2,5 à 5 %." },
    { phase: "Semaine allégée", guidance: "Moins de séries et plus de marge : la récupération fait partie du programme.", deload: true },
  ];

  function weekValues(base, weekIndex, isPriority) {
    const { low, high } = base;
    let { sets, rir } = base;
    if (isPriority) sets += 1;
    // Semaine allégée à la demande du membre : moins de séries, plus de marge.
    if (!WEEKS[weekIndex].deload && Log.isLight(active, cycle.plan, weekIndex)) {
      sets = Coach.lighten(sets);
      rir += 1;
    }
    if (weekIndex === 0) return { sets, reps: low, rir: rir + 1 };
    if (weekIndex === 1) return { sets, reps: Math.round((low + high) / 2), rir };
    if (weekIndex === 2) return { sets, reps: high, rir };
    return { sets: Math.max(1, Math.ceil(sets * 0.6)), reps: low, rir: rir + 2 };
  }

  function warmup(flags) {
    return flags.senior || flags.masters || flags.cardio
      ? "Échauffement 10 min : 5 min de vélo ou de marche, mobilité des hanches, des épaules et des chevilles, puis 2 séries légères du premier exercice."
      : "Échauffement 5 à 8 min : cardio léger, mobilité, puis 2 séries de montée en charge sur le premier exercice.";
  }

  // ---- Rendu -----------------------------------------------------------------
  const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  };

  // ---- Charges ---------------------------------------------------------------
  // Sans charge à noter : entraînement à la maison, élastiques, poids du corps.
  const UNLOADED = ["chair-stand", "single-leg-bridge"];
  const hasLoad = (exercise, profile) => profile.equipment !== "maison" && !exercise.id.startsWith("band-") && !UNLOADED.includes(exercise.id);
  const formatKg = (value) => `${new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 1 }).format(value)} kg`;
  const roundLoad = (value) => Math.max(0.5, Math.round(value * 2) / 2);

  // Charge conseillée d'après les dernières séances : { last, load }, null tant
  // qu'aucune charge n'est notée. Elle monte quand le haut de la fourchette a
  // été réussi à cette charge sans séance dure ni douleur depuis (jamais en
  // semaine allégée), et baisse de 7,5 % après 2 échecs de suite.
  function suggestLoad(exercise, base, light, failStreak) {
    const history = Log.itemHistory("physique", exercise.id).filter((entry) => entry.done || entry.actual.reps !== undefined);
    const last = history.findLast((entry) => entry.actual.load)?.actual.load;
    if (!last) return null;
    if (failStreak >= 2) return { last, load: roundLoad(last * 0.925) };
    let earned = false;
    for (const entry of [...history].reverse()) {
      if (!entry.done || entry.pain || Log.effortLevel(entry) >= 3 || (entry.actual.load && entry.actual.load !== last)) break;
      if (entry.actual.load && entry.target.reps >= base.high) {
        earned = true;
        break;
      }
    }
    return { last, load: earned && !light ? roundLoad(last + (exercise.type === "compound" ? 2.5 : 1)) : last };
  }

  // Adapte la prescription d'un exercice aux séances déjà validées : objectif
  // manqué → on vise une répétition de plus que la dernière fois ; manqué deux
  // fois → série retirée et charge à baisser ; haut de fourchette atteint →
  // charge à augmenter. S'applique à partir de la semaine en cours.
  function adapt(exercise, base, values, weekIndex) {
    if (!Log || weekIndex < cycle.current) return { values, note: "" };
    const adjustment = Log.strengthAdjustment("physique", exercise.id);
    const { last, failStreak } = adjustment;
    if (!last) return { values, note: "" };
    const suggestion = suggestLoad(exercise, base, WEEKS[weekIndex].deload || Log.isLight(active, cycle.plan, weekIndex), failStreak);
    if (suggestion) values = { ...values, load: suggestion.load };
    const at = suggestion ? ` à ${formatKg(suggestion.last)}` : "";
    if (failStreak >= 2) {
      return {
        values: { ...values, sets: Math.max(1, values.sets - 1), reps: base.low },
        note: suggestion
          ? `Manqué 2 fois de suite${at} : charge baissée à ${formatKg(suggestion.load)} et une série en moins.`
          : "Manqué 2 fois de suite : baisse la charge de 5 à 10 % et une série en moins.",
      };
    }
    if (!last.done && last.actual.reps !== undefined) {
      const reps = Math.max(base.low, Math.min(values.reps, last.actual.reps + 1));
      return {
        values: { ...values, reps },
        note: `Dernière fois : ${last.actual.reps} rep${last.actual.reps > 1 ? "s" : ""} sur ${last.target.reps}${at}. Même charge, vise ${reps}.`,
      };
    }
    if (last.done && last.pain) return { values, note: "Douleur signalée la dernière fois : garde ou baisse la charge, et change d'exercice si elle revient." };
    if (last.done && Log.effortLevel(last) >= 3) return { values, note: "Dernière séance dure : garde la même charge." };
    if (suggestion) {
      const { last: known, load } = suggestion;
      return { values, note: load > known ? `Haut de fourchette réussi${at} : passe à ${formatKg(load)}.` : `Dernière charge : ${formatKg(known)}.` };
    }
    if (last.done && last.target.reps >= base.high) {
      return { values, note: "Haut de fourchette réussi : ajoute 2,5 kg (1 à 2 kg en isolation)." };
    }
    return { values, note: "" };
  }

  // Lignes d'une séance pour une semaine : utilisées par le tableau et par
  // la validation de séance.
  function sessionRows(session, profile, flags, weekIndex) {
    return session.items.map(({ exercise, priority }) => {
      if (["compound", "isolation"].includes(exercise.type)) {
        const base = prescription(exercise, profile, flags, weekIndex);
        const adapted = adapt(exercise, base, weekValues(base, weekIndex, priority), weekIndex);
        return { exercise, priority, base, values: adapted.values, note: adapted.note, logLoad: hasLoad(exercise, profile) };
      }
      return { exercise, priority, timed: timedPrescription(exercise, profile, flags), note: "" };
    });
  }

  const effortOf = (values) => values.effort ?? `${values.rir} reps en réserve`;
  const dose = ({ sets, reps, load }) => `${sets} × ${reps}${load ? ` à ${formatKg(load)}` : ""}`;

  function trackerItems(rows) {
    return rows.map((row) =>
      row.values
        ? {
            key: row.exercise.id,
            label: `${row.exercise.name} · ${dose(row.values)}`,
            kind: "strength",
            logLoad: row.logLoad,
            target: { sets: row.values.sets, reps: row.values.low ?? row.values.reps, ...(Number.isFinite(row.values.rir) ? { rir: row.values.rir } : {}), ...(row.values.load ? { load: row.values.load } : {}) },
          }
        : { key: row.exercise.id, label: `${row.exercise.name} · ${row.timed.text}`, kind: "check", target: {} },
    );
  }

  // Déroulé du mode séance, dans l'ordre du tableau.
  const modeSteps = (rows, items) =>
    rows.map(({ exercise, base, values, timed, note }, index) => ({
      name: exercise.name,
      dose: values ? dose(values) : timed.text,
      detail: values ? effortOf(values) : timed.effort,
      rest: values ? base.rest : timed.rest,
      note,
      item: items[index],
    }));

  function renderTable(session, rows, weekIndex) {
    const wrap = el("div", "sbd-table-wrap");
    const table = el("table", "sbd-program-table custom-program-table");
    table.setAttribute("aria-label", `${session.name}, semaine ${weekIndex + 1}`);
    const headings = ["Exercice", "Séries × reps", "Repos", "Effort"];
    const headRow = el("tr");
    headings.forEach((heading) => {
      const th = el("th", "", heading);
      th.scope = "col";
      headRow.append(th);
    });
    const head = el("thead");
    head.append(headRow);
    const body = el("tbody");

    rows.forEach(({ exercise, priority, base, values, timed, note }) => {
      const row = el("tr", priority ? "is-priority" : "");
      const cells = [];
      const name = el("td");
      name.dataset.label = headings[0];
      name.append(document.createTextNode(exercise.name));
      if (priority) name.append(el("span", "priority-badge", "Priorité"));
      if (note) name.append(el("small", "program-adapt-note", note));
      cells.push(name);

      if (values) {
        cells.push(
          [dose(values), headings[1]],
          [base.rest, headings[2]],
          [effortOf(values), headings[3]],
        );
      } else {
        cells.push([timed.text, headings[1]], [timed.rest, headings[2]], [timed.effort, headings[3]]);
      }

      cells.forEach((cell) => {
        if (cell instanceof HTMLElement) {
          row.append(cell);
          return;
        }
        const td = el("td", "", cell[0]);
        td.dataset.label = cell[1];
        row.append(td);
      });
      body.append(row);
    });

    table.append(head, body);
    wrap.append(table);
    return wrap;
  }

  // Blocs de repères : empilés sur ordinateur, en carrousel sur mobile.
  function infoStrip(blocks) {
    const strip = el("div", "program-info-strip");
    strip.append(...blocks);
    if (blocks.length > 1) {
      strip.dataset.mobileCarousel = "program-infos";
      strip.dataset.mobileCarouselStart = "0";
    }
    return strip;
  }

  // ---- Moteur `physique-2` : semaines du générateur V2, au format commun ------
  // Équilibre (60 ans et plus) et cardio selon l'objectif, comme dans l'ancien
  // programme : leur durée est retirée du temps donné au générateur.
  function musculationWeeks(profile, flags) {
    const extras = [...(flags.senior ? ["balance"] : []), ...(GOALS[profile.goal].cardio ? ["cardio"] : [])]
      .map((pattern) => Exercises.pick(pattern, profile, flags).exercise)
      .filter(Boolean)
      .map((exercise) => ({ exercise, priority: false, timed: timedPrescription(exercise, profile, flags), note: "" }));
    const minutes = extras.reduce((left, { exercise }) => left - (exercise.type === "cardio" ? 15 : 5), profile.duration);
    const weeks = Musculation.weeks({
      active,
      profile,
      flags,
      choice,
      cycle,
      minutes,
      isLight: (weekIndex) => Log.isLight(active, cycle.plan, weekIndex),
      lighten: Coach.lighten,
      hasLoad: (exercise) => hasLoad(exercise, profile),
      timed: (exercise) => timedPrescription(exercise, profile, flags),
    });
    return weeks.map((week) => ({
      ...week,
      sessions: week.sessions.map((session) => ({ ...session, minutes: session.minutes + profile.duration - minutes, rows: [...session.rows, ...extras] })),
    }));
  }

  function render() {
    if (notice) Profile.renderNotice(notice);
    // Seul un programme validé s'affiche.
    if (!lock.isActive()) {
      container.replaceChildren();
      container.hidden = true;
      return;
    }
    container.hidden = false;
    const { profile, saved } = programProfile();
    const flags = Profile.flags(profile);
    cycle = Log.cycle("physique", WEEKS.length);
    active = Log.activeProgram("physique");
    choice = Rhythm.read(active);

    // Séances par semaine : les mêmes d'une semaine à l'autre (`physique-1`) ou
    // celles du générateur V2.
    const v2 = Musculation.isV2(active) ? musculationWeeks(profile, flags) : null;
    const { sessions: fixedSessions, replacements } = v2
      ? { sessions: v2[0].sessions, replacements: [...new Map(v2.flatMap(({ swaps }) => swaps).map((swap) => [`${swap.from}|${swap.to}`, swap])).values()] }
      : buildSessions(profile, flags);
    const sessionsOf = (weekIndex) => (v2 ? v2[weekIndex].sessions : fixedSessions);
    const goal = GOALS[profile.goal];
    const volume = v2 ? Rhythm.volumeText(choice, Musculation.summary(active).provisional ? null : Musculation.summary(active).rank, "général") : Rhythm.volumeText(choice, savedRank(cycle.current), "Force");
    container.replaceChildren();

    const heading = el("div", "sbd-result-heading");
    heading.append(
      el("h3", "", `${v2 ? Musculation.summary(active).title : Profile.OPTIONS.goal[profile.goal]} · ${fixedSessions.length} séance${fixedSessions.length > 1 ? "s" : ""} par semaine`),
      el(
        "p",
        "",
        v2
          ? `${Musculation.summary(active).text} ${Musculation.summary(active).priorities} ${profile.duration} min par séance · ${Profile.OPTIONS.equipment[profile.equipment]}.${volume ? ` ${volume}.` : ""}`
          : `${goal.summary} ${Profile.OPTIONS.experience[profile.experience]} · ${profile.duration} min par séance · ${Profile.OPTIONS.equipment[profile.equipment]}.${volume ? ` ${volume}.` : ""}${saved ? "" : " Profil par défaut : renseigne le tien dans le Dashboard."}`,
      ),
    );
    if (v2 && Musculation.summary(active).provisional) {
      const provisional = el("p", "", "Rang général provisoire : Bronze, le volume le plus prudent. ");
      const link = el("a", "text-link", "Fais ton évaluation physique");
      link.href = "dashboard.html#evaluation";
      provisional.append(link, document.createTextNode(" pour que ton prochain programme parte de ton vrai niveau."));
      heading.append(provisional);
    }
    container.append(heading);

    // Règles de progression communes à toutes les séances.
    const method = el("div", "program-swaps program-method");
    method.append(el("p", "eyebrow", "Comment progresser"));
    const rules = el("ul");
    (v2
      ? [
          "Double progression : garde la même charge et ajoute des répétitions. Quand toutes tes séries atteignent le haut de la fourchette, monte un peu : 2,5 kg sur les gros mouvements, 1 à 2 kg sur l'isolation.",
          "Répétitions en réserve : arrête la série quand il te reste le nombre indiqué. L'échec n'est jamais demandé.",
          "Tempo : descente contrôlée en 2 à 3 secondes, sans rebond. Une répétition « trichée » ne compte pas.",
          "Repos : plus long sur les mouvements de base, plus court sur l'isolation.",
          "Note ta charge à chaque séance : le programme te rappelle la dernière.",
        ]
      : [
      "Double progression : garde la même charge tant que tu n'atteins pas le haut de la fourchette sur toutes les séries, puis ajoute la plus petite charge possible (2,5 kg sur les gros mouvements, 1–2 kg sur l'isolation).",
      "Tempo : descente contrôlée en 2–3 secondes, pas de rebond, montée franche. Une répétition « trichée » ne compte pas.",
      "Répétitions en réserve (RIR) : arrête la série quand il t'en reste le nombre indiqué en vrai, pas par fatigue mentale.",
      "Repos : respecte celui indiqué pour chaque exercice ; plus long sur les mouvements de base, plus court sur l'isolation.",
      "Note ta charge à chaque séance : le programme te rappelle la dernière et te propose la suivante.",
    ]).forEach((text) => rules.append(el("li", "", text)));
    method.append(rules);
    const infos = [method];

    if (replacements.length) {
      const swaps = el("div", "program-swaps");
      swaps.append(el("p", "eyebrow", "Exercices remplacés pour toi"));
      const list = el("ul");
      replacements.forEach((swap) => {
        const li = el("li");
        li.append(
          el("s", "", swap.from),
          document.createTextNode(" → "),
          el("strong", "", swap.to),
          ...(swap.reason ? [el("span", "", ` (${swap.reason})`)] : []),
        );
        list.append(li);
      });
      swaps.append(list);
      infos.push(swaps);
    }

    // Ce que le générateur n'a pas pu faire (temps, matériel, séances).
    const remarks = v2 ? v2[1].notes : [];
    if (remarks.length) {
      const box = el("div", "program-swaps");
      const list = el("ul");
      remarks.forEach((text) => list.append(el("li", "", text)));
      box.append(el("p", "eyebrow", "À savoir sur ton programme"), list);
      infos.push(box);
    }

    container.append(infoStrip(infos));
    const weekGrid = el("div", "sbd-week-grid");
    // Toutes les séances du bloc, pour le bilan et les séances manquées.
    const planned = [];
    WEEKS.forEach((week, weekIndex) => {
      const card = el("article", `sbd-week-card${week.deload ? " is-deload" : ""}`);
      card.append(
        el("p", "eyebrow", `Semaine ${weekIndex + 1}`),
        el("h4", "", week.phase),
        el("p", "sbd-week-meta", `${Log.isLight(active, cycle.plan, weekIndex) ? "Semaine allégée à ta demande : moins de séries, une répétition en réserve de plus. " : ""}${week.guidance}`),
      );
      const sessionGrid = el("div", "custom-session-list");
      // Dates réelles : la semaine 1 commence le jour du départ du bloc.
      const sessions = sessionsOf(weekIndex);
      const dates = cycle.start ? Rhythm.dates({ choice, start: cycle.start, weekIndex, count: sessions.length }) : [];
      sessions.forEach((session, index) => {
        const block = el("section", `custom-session${session.kind === "recovery" ? " is-recovery" : ""}`);
        const rows = session.rows ?? sessionRows(session, profile, flags, weekIndex);
        planned.push({ week: weekIndex, day: index, date: dates[index] ?? null, title: session.name, hard: session.kind !== "recovery", ...(session.focus === "upper" ? { load: "d" } : {}) });
        block.append(el("h5", "", `Jour ${Log.dayNumber(weekIndex, index)} · ${session.name}`));
        if (Tracker && dates[index]) block.append(Tracker.dateLine(dates[index], block));
        block.append(
          el("p", "custom-session-warmup", session.kind === "recovery" ? "Séance de récupération active, sans essoufflement important." : `${warmup(flags)}${session.minutes ? ` Durée estimée : ${session.minutes} min.` : ""}`),
          renderTable(session, rows, weekIndex),
        );
        if (Tracker) {
          const items = trackerItems(rows);
          block.append(
            Tracker.create({
              program: "physique",
              plan: cycle.plan,
              week: weekIndex,
              day: index,
              title: `Musculation · semaine ${weekIndex + 1} · jour ${Log.dayNumber(weekIndex, index)}`,
              items,
              steps: modeSteps(rows, items),
              intro: warmup(flags),
              ...(rows.some((row) => row.logLoad)
                ? {
                    texts: {
                      hint: "Réponds pour chaque exercice et note ta charge, toujours de la même façon (par haltère ou au total). Pas atteint : indique ce que tu as réellement fait, les séances suivantes s'adaptent.",
                    },
                  }
                : {}),
            }),
          );
        }
        sessionGrid.append(block);
      });
      card.append(Tracker ? Tracker.carousel(sessionGrid) : sessionGrid);
      weekGrid.append(card);
    });
    container.append(weekGrid);
    heading.before(
      Coach.render({
        program: "physique",
        agenda: {
          plan: cycle.plan,
          start: cycle.start,
          end: null,
          counts: WEEKS.map((week, index) => sessionsOf(index).length),
          fixed: WEEKS.flatMap((week, index) => (week.deload ? [index] : [])),
        },
        sessions: planned,
        rank: {
          // V2 : un rang ne change jamais en cours de bloc (conception § 3.4).
          member: choice.easy || v2 ? null : (window.luxaFitPerformance?.getMemberRanks()?.strength ?? null),
          from: Coach.nextWeekStart({ start: cycle.start, current: cycle.current, weeks: WEEKS.length, end: null }),
        },
      }),
    );
    weekPicker.enhance(weekGrid, {
      initial: viewedWeek ?? cycle.current,
      onChange: (index) => {
        viewedWeek = index;
      },
    });
    window.LuxaProgramFocus.arrange(container, weekGrid);
  }

  // Questionnaire validé : le programme est verrouillé jusqu'à son abandon.
  const lock = window.LuxaProgramLock.bind({
    program: "physique",
    checklist: [
      {
        label: "Ton profil : objectif, niveau, durée, matériel, douleurs",
        done: () => Profile.load().saved,
        href: "dashboard.html#profil",
        action: "Compléter mon profil",
      },
      {
        label: "Ton évaluation physique : elle fixe ton nombre de séries",
        done: () => !window.LuxaPhysiqueEngine.generalRank(Log.assessments()).provisional,
        href: "dashboard.html#evaluation",
        action: "Faire mon évaluation",
        optional: true,
      },
    ],
    lastStep: "Choisis ton approche, tes priorités et ta semaine, puis valide ton programme.",
    bar: document.querySelector("[data-program-lock]"),
    questionnaire: [document.querySelector("[data-program-questionnaire]")],
    plan: () => cycle.plan,
    onAbandon: (reason) => {
      approachForm.reset();
      questions.reset();
      render();
      setStatus(`${reason === "completed" ? "Programme terminé" : "Programme abandonné"}. Mets à jour ton profil si besoin, puis valide un nouveau programme.`, "info");
    },
  });

  // Séances proposées : celles du profil, 3 au plus en douceur.
  // Le nombre conseillé suit l'approche et les priorités, donc le premier questionnaire.
  let questions = null;
  const approachForm = Musculation.questionnaire({ onChange: () => questions?.refresh() });
  questions = Rhythm.form({
    counts: [2, 3, 4, 5, 6],
    advice: (rhythm) => approachForm.advice(rhythm),
    suggest: (rhythm) => (rhythm === "douceur" ? Math.min(3, Profile.load().profile.days) : Profile.load().profile.days),
  });

  validateButton.addEventListener("click", () => {
    const refused = lock.refusal();
    if (refused) {
      setStatus(refused, "error");
      return;
    }
    const { profile, saved } = Profile.load();
    if (!saved) {
      setStatus("Renseigne ton profil dans le Dashboard avant de valider ton programme : il sert de questionnaire.", "error");
      return;
    }
    const answers = questions.values();
    if (!answers) return;
    const training = approachForm.values(answers.sessions);
    if (!training) {
      setStatus("Il manque une réponse au questionnaire : regarde le message en rouge.", "error");
      return;
    }
    const rank = window.luxaFitPerformance?.getMemberRanks()?.strength;
    const settings = { ...Object.fromEntries(PROGRAM_FIELDS.map((key) => [key, profile[key]])), ...answers, days: answers.sessions, ...(rank ? { rank } : {}) };
    window.LuxaProgramLoad.check({ program: "physique", settings, trigger: validateButton }, (chosen) => {
      const validated = { ...settings, ...chosen };
      Log.activate("physique", validated, Musculation.configFor(training, validated));
      lock.render();
      render();
      setStatus("Programme Musculation validé et enregistré : modifier ton profil ne le change plus.", "success");
      lock.reveal();
    });
  });

  render();
  window.addEventListener("luxafit:profilechange", render);
  window.addEventListener("luxafit:trainingchange", render);
  window.addEventListener("storage", (event) => {
    if (event.key === Profile.STORAGE_KEY || event.key === null || (Log && event.key === Log.STORAGE_KEY)) render();
  });
})();
