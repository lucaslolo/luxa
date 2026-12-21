// Musculation V2 sur la page (moteur `physique-2`, lot P-2b) : questionnaire
// (approche, priorités, technique), réglages enregistrés avec le programme et
// lignes de séance tirées du générateur (js/musculation-v2.js).
// Un programme validé avant (`physique-1`) reste rendu par js/physique-program.js.
// Règles : docs/superpowers/specs/2026-12-17-physique-v2/conception.md (§ 2 à 7).
(() => {
  const Log = window.LuxaTrainingLog;
  const Profile = window.LuxaAthleteProfile;
  const Exercises = window.LuxaExercises;
  const Engine = window.LuxaPhysiqueEngine;
  const Tables = window.LuxaSbdTables;
  const Generator = window.LuxaMusculationV2;
  const Rhythm = window.LuxaProgramRhythm;
  if (!Log || !Profile || !Exercises || !Engine || !Tables || !Generator || !Rhythm) {
    throw new Error("Le programme Musculation V2 nécessite le journal, le profil, la bibliothèque, l'analyse, les tables Force, le générateur et le rythme.");
  }

  const ENGINE = "physique-2";
  const LIFTS = Object.keys(Tables.lifts);
  // Avant-bras exclus tant que leur liste d'exercices n'est pas validée (§ 4.3).
  const PRIORITY_GROUPS = [...Engine.MAJOR_GROUPS, ...Generator.COMPLEMENTS];
  // Au-delà, les tables Force n'ont pas de répartition (SPLITS : 2 à 5 séances).
  const FORCE_MAX_SESSIONS = 5;
  const APPROACHES = {
    powerbuilding: {
      label: "Powerbuilding",
      text: "Un mouvement lourd ouvre chaque séance (squat, développé couché ou soulevé de terre), puis du volume pour prendre du muscle.",
      priorities: "Tes priorités passent juste après le mouvement lourd.",
    },
    hypertrophie: {
      label: "Hypertrophie",
      text: "Prendre du muscle partout, en séries de 6 à 15 répétitions, avec tes muscles prioritaires en premier.",
      priorities: "Tes priorités ouvrent les séances et reçoivent plus de séries.",
    },
    force: {
      label: "Force",
      text: "Progresser au squat, au développé couché et au soulevé de terre, avec des exercices qui les renforcent.",
      priorities: "Tes priorités orientent les exercices faits après les trois mouvements.",
    },
  };

  const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  };
  const formatKg = (value) => `${new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 1 }).format(value)} kg`;
  const formatDay = (iso) => new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long" }).format(new Date(`${iso}T12:00:00`));
  function todayISO() {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  }
  const rankName = (rank) => window.luxaFitPerformance.getRankName(rank);
  const strengthRank = () => window.luxaFitPerformance.getMemberRanks()?.strength ?? null;
  const generalRank = () => Engine.generalRank(Log.assessments());
  const isV2 = (active) => Boolean(active) && Log.configOf("physique", active).engine === ENGINE;

  // ---- Questionnaire -------------------------------------------------------------
  // Remplit [data-musculation-form]. `onChange` : le nombre de séances conseillé
  // dépend des réponses (affiché par LuxaProgramRhythm.form, option `advice`).
  function questionnaire({ onChange = () => {} } = {}) {
    const root = document.querySelector("[data-musculation-form]");
    if (!root) throw new Error("Le questionnaire Musculation nécessite la zone [data-musculation-form].");
    root.classList.add("program-rhythm");

    // Approche : aucune réponse au départ, le membre choisit (§ 2.3).
    const approachSet = el("fieldset", "performance-fieldset");
    const cards = el("div", "rhythm-options");
    const radios = Object.entries(APPROACHES).map(([key, { label, text }]) => {
      const card = el("label", "rhythm-option");
      const input = el("input");
      input.type = "radio";
      input.name = "musculation-approach";
      input.value = key;
      const body = el("span", "rhythm-option-text");
      body.append(el("strong", "", label), el("small", "", text));
      card.append(input, body);
      cards.append(card);
      input.addEventListener("change", update);
      return input;
    });
    const barbell = el("p", "field-hint", "Powerbuilding et Force se font avec une barre. Avec le matériel de ton profil, le squat, le développé couché et le soulevé de terre seront remplacés par des exercices proches.");
    const missing = el("p", "program-form-error", "Choisis ton approche pour continuer.");
    missing.setAttribute("role", "alert");
    missing.hidden = true;
    approachSet.append(el("legend", "", "Mon approche"), cards, barbell, missing);

    // Priorités : deux au plus, dans l'ordre du membre ; les suggestions ne sont
    // jamais choisies à sa place (§ 5.1.1).
    const prioritySet = el("fieldset", "performance-fieldset");
    const place = el("p", "field-hint");
    const hints = el("div", "priority-hints");
    const fields = el("div", "priority-fields");
    const selects = ["Première priorité", "Deuxième priorité"].map((text) => {
      const field = el("label", "performance-field", text);
      const select = el("select", "sbd-level-select");
      const none = el("option", "", "Aucune");
      none.value = "";
      select.append(none);
      PRIORITY_GROUPS.forEach((group) => {
        const option = el("option", "", Engine.GROUP_LABELS[group]);
        option.value = group;
        select.append(option);
      });
      select.addEventListener("change", update);
      field.append(select);
      fields.append(field);
      return select;
    });
    prioritySet.append(el("legend", "", "Mes muscles prioritaires"), place, hints, fields);

    // Technique : un mouvement non coché reste en version technique (§ 2.4).
    const techniqueSet = el("fieldset", "performance-fieldset");
    const techniqueHint = el("p", "field-hint", "Un mouvement non coché commence plus léger, avec un temps d'arrêt ou une descente lente, et 3 répétitions en réserve.");
    techniqueHint.id = "musculation-technique-hint";
    const boxes = el("div", "technique-list");
    const checks = LIFTS.map((lift) => {
      const label = el("label", "technique-option");
      const input = el("input");
      input.type = "checkbox";
      input.value = lift;
      input.setAttribute("aria-describedby", techniqueHint.id);
      label.append(input, el("span", "", Tables.lifts[lift].label));
      boxes.append(label);
      return input;
    });
    techniqueSet.append(el("legend", "", "Les mouvements que je maîtrise"), techniqueHint, boxes);

    const level = el("p", "musculation-level");
    root.replaceChildren(approachSet, prioritySet, techniqueSet, level);

    const approach = () => radios.find((input) => input.checked)?.value ?? null;
    const priorities = () => [...new Set(selects.map((select) => select.value).filter(Boolean))];
    const hasBarbell = () => Profile.load().profile.equipment === "salle";
    const usesLifts = () => ["powerbuilding", "force"].includes(approach()) && hasBarbell();

    function choosePriority(group) {
      const target = selects.find((select) => !select.value) ?? selects[1];
      target.value = group;
      update();
      target.focus();
    }
    function suggestionButton(group, source) {
      const chosen = priorities().includes(group);
      const button = el("button", "priority-hint");
      button.type = "button";
      button.disabled = chosen;
      button.append(el("strong", "", Engine.GROUP_LABELS[group]), el("span", "", chosen ? "choisi" : source));
      button.addEventListener("click", () => choosePriority(group));
      return button;
    }
    function renderSuggestions() {
      const { profile, saved } = Profile.load();
      const { suggestions, ties, reason } = Engine.suggestPriorities({ assessments: Log.assessments(), profilePriority: saved ? profile.priority : "aucun" });
      const source = (entry) => (entry.source === "evaluation" ? `d'après ton évaluation du ${formatDay(entry.on)}` : "d'après ton profil");
      const list = suggestions.map((entry) => suggestionButton(entry.group, source(entry)));
      if (ties) list.push(...ties.groups.map((group) => suggestionButton(group, "à égalité dans ton évaluation")));
      const texts = [];
      if (list.length) texts.push(el("p", "field-hint", ties ? "Suggestions, à toi de choisir. Certains groupes sont à égalité." : "Suggestions, à toi de choisir."));
      else if (reason === "tous-egaux") texts.push(el("p", "field-hint", "Aucun groupe ne ressort de ton évaluation."));
      const row = el("div", "priority-hint-list");
      row.append(...list);
      hints.replaceChildren(...texts, ...(list.length ? [row] : []));
    }
    function renderLevel() {
      const general = generalRank();
      const strength = strengthRank();
      level.replaceChildren(
        el("strong", "", `Rang général ${rankName(general.rank)}${general.provisional ? " (provisoire)" : ""}`),
        document.createTextNode(general.provisional ? " : il fixe ton nombre de séries. Pour qu'il soit exact, " : `, d'après ton évaluation du ${formatDay(general.from.on)} : il fixe ton nombre de séries. `),
      );
      if (general.provisional) {
        const link = el("a", "text-link", "fais ton évaluation physique");
        link.href = "dashboard.html#evaluation";
        level.append(link, document.createTextNode(". "));
      }
      if (approach() && approach() !== "hypertrophie") {
        level.append(document.createTextNode(strength ? `Rang Force ${rankName(strength)}, d'après tes records : il dose les mouvements lourds.` : "Sans record enregistré, les mouvements lourds se règlent au ressenti, sans charge calculée."));
      }
    }
    function update() {
      const chosen = approach();
      if (chosen) missing.hidden = true;
      barbell.hidden = !chosen || chosen === "hypertrophie" || hasBarbell();
      place.textContent = `Deux au plus, dans l'ordre d'importance. ${chosen ? APPROACHES[chosen].priorities : ""}`.trim();
      // Le même muscle ne peut pas être choisi deux fois.
      selects.forEach((select, index) => {
        const other = selects[1 - index].value;
        [...select.options].forEach((option) => (option.disabled = Boolean(option.value) && option.value === other));
      });
      techniqueSet.hidden = !usesLifts();
      renderSuggestions();
      renderLevel();
      onChange();
    }
    function reset() {
      [...radios, ...checks].forEach((input) => (input.checked = false));
      selects.forEach((select) => (select.value = ""));
      missing.hidden = true;
      update();
    }
    ["luxafit:profilechange", "luxafit:performancechange", "luxafit:trainingchange"].forEach((name) => window.addEventListener(name, update));
    window.addEventListener("storage", (event) => (event.key === null ? reset() : update()));
    reset();

    return Object.freeze({
      reset,
      // « Conseillé : N séances » (§ 7.3) ; vide tant que l'approche n'est pas choisie.
      advice(rhythm) {
        const chosen = approach();
        if (!chosen) return "";
        const rank = Rhythm.rankFor({ rhythm, easy: rhythm === "douceur" }, generalRank().rank);
        const count = Generator.recommendedSessions({ approach: chosen, generalRank: rank, priorities: priorities() });
        const why = chosen === "force" ? `pour travailler les trois mouvements (${FORCE_MAX_SESSIONS} au plus dans cette approche)` : priorities().length ? "pour travailler tous les grands muscles, et tes priorités deux fois" : "pour travailler tous les grands muscles";
        return `Conseillé : ${count} séances, ${why}.`;
      },
      // Réponses, ou null si l'approche manque ou ne permet pas ce nombre de séances.
      values(sessions) {
        const chosen = approach();
        const tooMany = chosen === "force" && sessions > FORCE_MAX_SESSIONS;
        if (!chosen || tooMany) {
          missing.textContent = chosen ? `L'approche Force se fait en ${FORCE_MAX_SESSIONS} séances par semaine au plus : choisis moins de séances ou une autre approche.` : "Choisis ton approche pour continuer.";
          missing.hidden = false;
          (radios.find((input) => input.checked) ?? radios[0]).focus();
          return null;
        }
        return { approach: chosen, priorities: priorities(), technique: usesLifts() ? checks.filter((input) => !input.checked).map((input) => input.value) : [] };
      },
    });
  }

  // ---- Réglages enregistrés (`config`, § 11.3) ---------------------------------------
  // `days` : jours (0 à 6) des séances le jour de la validation. Ils fixent la
  // répartition des muscles : changer ses jours de repos ne déplace que les dates.
  function configFor(answers, settings) {
    const general = generalRank();
    const start = todayISO();
    const dates = Rhythm.dates({ choice: Rhythm.read({ settings }), start, weekIndex: 0, count: settings.sessions });
    return {
      engine: ENGINE,
      approach: answers.approach,
      priorities: answers.priorities,
      technique: answers.technique,
      generalRank: general.rank,
      generalSource: general.provisional ? "provisoire" : "evaluation",
      forceSource: settings.rank ? "record" : "provisoire",
      days: dates.map((date) => String(Log.daysFrom(start, date))),
    };
  }

  // ---- Semaines affichées ----------------------------------------------------------
  const firstNumber = (text) => Number(/\d+/.exec(String(text))?.[0]);
  // Une répétition en réserve de plus (semaine allégée à la demande), 3 au plus.
  const easierRir = (text) => {
    const bounds = String(text).split("–").map((value) => Math.min(3, Number(value) + 1));
    return [...new Set(bounds)].join("–");
  };

  // Dernière charge notée pour cet exercice : un rappel, jamais une charge
  // inventée (§ 9.5). Les hausses proposées viendront avec le lot P-3.
  function lastLoadNote(id) {
    const last = Log.itemHistory("physique", id).findLast((entry) => entry.actual.load && (entry.done || entry.actual.reps));
    if (!last) return "";
    return `Dernière charge : ${formatKg(last.actual.load)}.${last.pain ? " Douleur signalée ce jour-là : garde ou baisse la charge." : ""}`;
  }

  // Ligne d'une séance, au format de js/physique-program.js.
  function toRow(item, { priorities, light, lighten, hasLoad, timed }) {
    const exercise = Exercises.find(item.id);
    const sets = light ? lighten(item.sets) : item.sets;
    const priority = item.role !== "sbd" && priorities.includes(item.group);
    if (item.role === "core") {
      const base = timed(exercise);
      return { exercise: { id: item.id, name: item.name }, priority, timed: { ...base, text: base.text.replace(/^\d( à \d)?/, String(sets)) }, note: "" };
    }
    const rir = item.rir && light ? easierRir(item.rir) : item.rir;
    const free = item.role === "sbd" && !item.kg;
    const effort = `${free && item.load ? "Charge libre · " : ""}${item.rpe ? `RPE ${item.rpe}` : `${rir} rép. en réserve`}`;
    const notes = [];
    if (item.kg) notes.push(`${new Intl.NumberFormat("fr-FR").format(item.percentage)} % de ton record.`);
    else if (hasLoad(exercise)) notes.push(lastLoadNote(item.id));
    return {
      exercise: { id: item.id, name: item.name },
      priority,
      base: { rest: item.rest.replace("2–3 min", "2 à 3 min").replace("60–120 s", "60 à 120 s") },
      // Objectif enregistré : le bas de la fourchette. L'atteindre suffit pour
      // réussir ; le haut servira à proposer une hausse de charge (P-3).
      values: { sets, reps: item.reps.replace("–", " à "), low: firstNumber(item.reps), rir: item.rpe ? null : firstNumber(rir), effort, ...(item.kg ? { load: item.kg } : {}) },
      note: notes.join(" "),
      logLoad: !item.kg && hasLoad(exercise),
    };
  }

  // Remarques du générateur, réunies en quelques phrases (§ 7.5) : la semaine 2
  // sert de repère, avant l'allègement. « covered » n'appelle aucune action.
  function remarks({ notes }) {
    const of = (kind) => notes.filter((note) => note.kind === kind);
    const lines = [...of("too-few-sessions"), ...of("three-majors"), ...of("no-exercise")].map(({ text }) => text);
    const under = of("under").map(({ text }) => /^(.+?) : ([\d,]+) séries.* (\d+) conseillées/.exec(text)).filter(Boolean);
    if (under.length) lines.push(`Moins de séries que conseillé : ${under.map(([, name, done, target]) => `${name} (${done} sur ${target})`).join(", ")}. Ajoute une séance ou allonge tes séances pour les travailler davantage.`);
    const long = of("long").map(({ session }) => session + 1);
    if (long.length) lines.push(`Séance${long.length > 1 ? "s" : ""} ${long.join(", ")} : un peu plus longue${long.length > 1 ? "s" : ""} que la durée choisie, pour garder tes priorités et les mouvements de base.`);
    return lines;
  }

  // Les quatre semaines du bloc : [{ sessions: [{ name, rows, focus, minutes }], notes }].
  function weeks({ active, profile, flags, choice, cycle, minutes, isLight, lighten, hasLoad, timed }) {
    const config = Log.configOf("physique", active);
    const maxes = Object.fromEntries(LIFTS.map((lift) => [lift, window.luxaFitPerformance.getAmount(lift)]));
    return [0, 1, 2, 3].map((weekInBlock) => {
      const week = Generator.buildWeek({
        approach: config.approach,
        priorities: config.priorities,
        technique: config.technique,
        generalRank: Rhythm.rankFor(choice, config.generalRank),
        forceRank: active.settings.rank ? Rhythm.rankFor(choice, active.settings.rank) : null,
        beginner: config.generalSource === "provisoire" && config.forceSource === "provisoire",
        sessions: choice.sessions,
        days: (config.days ?? []).map(Number),
        minutes,
        equipment: profile.equipment,
        // En douceur : les règles de prudence, comme dans l'ancien programme.
        flags: { ...flags, conservative: flags.conservative || choice.easy },
        maxes,
        weekInBlock,
        weekIndex: 4 * cycle.index + weekInBlock,
      });
      const context = { priorities: config.priorities ?? [], light: weekInBlock !== 3 && isLight(weekInBlock), lighten, hasLoad, timed };
      return {
        notes: remarks(week),
        swaps: week.sessions.flatMap(({ items }) => items.flatMap((item) => (item.substitute ? [{ from: item.from, to: item.name, reason: item.reason }] : item.replaced ? [item.replaced] : []))),
        sessions: week.sessions.map(({ groups, items, minutes: duration }) => ({
          name: groups.map((group) => Engine.GROUP_LABELS[group]).join(", "),
          // Lu par l'analyse de la semaine (js/program-load.js) : jambes ou non.
          focus: items.some((item) => item.role !== "core" && ["quads", "hamstrings", "glutes"].includes(item.group)) ? "lower" : "upper",
          minutes: duration,
          rows: items.map((item) => toRow(item, context)),
        })),
      };
    });
  }

  // Phrases en tête du programme.
  function summary(active) {
    const config = Log.configOf("physique", active);
    const approach = APPROACHES[config.approach] ?? APPROACHES.hypertrophie;
    const names = (config.priorities ?? []).map((group) => Engine.GROUP_LABELS[group]).filter(Boolean);
    return {
      title: approach.label,
      text: approach.text,
      provisional: config.generalSource === "provisoire",
      rank: config.generalRank,
      priorities: names.length ? `Priorité${names.length > 1 ? "s" : ""} : ${names.join(" puis ")}.` : "Aucun muscle prioritaire.",
    };
  }

  window.LuxaMusculation = Object.freeze({ ENGINE, isV2, questionnaire, configFor, weeks, summary });
})();
