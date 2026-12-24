// Rythme, nombre de séances et jours de repos : choix communs aux cinq
// programmes d'entraînement, à tous les rangs. Le rang ne fait que proposer.
//   rhythm   : « douceur », « equilibre » ou « performance » (volume du rang)
//   sessions : séances (Hybride : jours d'entraînement) par semaine
//   rest     : jours de repos, « 67 » = samedi et dimanche (1 = lundi)
// Ces réglages vivent dans le programme validé (js/training-log.js). Un
// programme validé avant cette règle n'en a pas et ne change pas.
(() => {
  const Log = window.LuxaTrainingLog;
  if (!Log) throw new Error("Le rythme du programme nécessite js/training-log.js.");

  const RHYTHMS = {
    douceur: { label: "En douceur", text: "Reprise ou débuts : moins de volume, des efforts faciles." },
    equilibre: { label: "Équilibré", text: "Progresser en gardant de la marge : un cran sous le volume de ton rang." },
    performance: { label: "Performance", text: "Tout le volume et l'intensité prévus pour ton rang." },
  };
  const DAY_NAMES = ["lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi", "dimanche"];
  const RANK_KEYS = ["bronze", "argent", "or", "elite", "champion", "chad"];
  // Jour de la dernière semaine d'un plan daté où tombe la course ou le test :
  // le dernier, pour que le plan garde ses semaines si les jours changent.
  const RACE_OFFSET = 6;

  // Jours de congé pour tous les membres : la séance prévue est annulée, sans
  // être déplacée (README, « Jours de congé »).
  const DAYS_OFF = { "2026-12-25": "Noël", "2027-01-01": "Nouvel An" };
  // `end` : jour de la course ou du test final, jamais annulé.
  const isOff = (date, end = null) => Boolean(date && date !== end && Object.hasOwn(DAYS_OFF, date));

  const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  };
  const button = (className, text, onClick) => {
    const node = el("button", className, text);
    node.type = "button";
    node.addEventListener("click", onClick);
    return node;
  };
  const enumerate = (words) => (words.length > 1 ? `${words.slice(0, -1).join(", ")} et ${words.at(-1)}` : (words[0] ?? ""));
  const weekday = (iso) => new Date(`${iso}T12:00:00`).getDay() || 7;
  function todayISO() {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  }

  // ---- Réglages d'un programme validé -------------------------------------------
  function read(active) {
    const settings = active?.settings ?? {};
    const chosen = Object.hasOwn(RHYTHMS, settings.rhythm);
    const sessions = Number(settings.sessions);
    return {
      chosen,
      rhythm: chosen ? settings.rhythm : "performance",
      easy: chosen && settings.rhythm === "douceur",
      sessions: chosen && Number.isInteger(sessions) && sessions >= 1 && sessions <= 7 ? sessions : null,
      rest: chosen && typeof settings.rest === "string" ? [...new Set(settings.rest)].filter((day) => /[1-7]/.test(day)).map(Number) : [],
    };
  }

  // Rang qui dose le volume : celui du membre, un cran en dessous
  // (« Équilibré »), ou Bronze (« En douceur »).
  function rankFor(choice, rank) {
    if (choice.easy) return "bronze";
    if (choice.rhythm !== "equilibre") return rank;
    // Sans rang connu (Physique sans records), le dosage d'Argent.
    return RANK_KEYS.includes(rank) ? RANK_KEYS[Math.max(0, RANK_KEYS.indexOf(rank) - 1)] : "argent";
  }
  // Phrase affichée en tête du programme, sans point final. `rank` : rang du
  // membre (null s'il est inconnu) ; `system` : « Force », « Course », « HYROX ».
  function volumeText(choice, rank, system) {
    if (choice.easy) return "Rythme « En douceur » : volume réduit et efforts faciles";
    if (!rank) return choice.rhythm === "equilibre" ? "Rythme « Équilibré » : volume modéré" : "";
    const name = `ton rang ${system} ${window.luxaFitPerformance.getRankName(rank)}`;
    return choice.rhythm === "equilibre" && rank !== "bronze" ? `Rythme « Équilibré » : un cran sous le volume de ${name}` : `Volume dosé pour ${name}`;
  }

  // ---- Jours des séances ------------------------------------------------------------
  // Choisit `count` jours parmi `days`, les plus espacés possible dans la
  // semaine ; `fixed` : jour déjà pris (la course).
  function spread(days, count, fixed = []) {
    if (days.length <= count) return days;
    let best = null;
    let bestScore = Infinity;
    const visit = (from, picked) => {
      if (picked.length === count) {
        const all = [...picked, ...fixed];
        const score = all.reduce((sum, day, index) => sum + ((index + 1 < all.length ? all[index + 1] : all[0] + 7) - day) ** 2, 0);
        if (score < bestScore) [best, bestScore] = [[...picked], score];
        return;
      }
      for (let index = from; index < days.length; index += 1) visit(index + 1, [...picked, days[index]]);
    };
    visit(0, []);
    return best;
  }
  // Décalages (0 à 6) des séances d'une semaine qui commence le jour `first`.
  function offsetsFrom(first, count, rest) {
    if (!rest.length) return Log.dayOffsets(count);
    const free = [0, 1, 2, 3, 4, 5, 6].filter((offset) => !rest.includes(((first - 1 + offset) % 7) + 1));
    return spread(free, count);
  }
  // Dernière semaine d'un plan daté : la course tombe le dernier jour, même si
  // c'est un jour de repos. `raceIsSession` : elle compte parmi les séances.
  function finalOffsets(first, count, rest, raceIsSession) {
    const others = raceIsSession ? count - 1 : count;
    const race = raceIsSession ? [RACE_OFFSET] : [];
    if (!rest.length) {
      const base = Log.dayOffsets(count);
      const shift = (raceIsSession ? RACE_OFFSET : RACE_OFFSET - 1) - base.at(-1);
      return base.map((offset) => offset + shift);
    }
    const free = [0, 1, 2, 3, 4, 5].filter((offset) => !rest.includes(((first - 1 + offset) % 7) + 1));
    return [...spread(free, others, [RACE_OFFSET]), ...race];
  }

  // Plan daté (LuxaGoals.schedule) ; `legacyEnd` : jour de la course dans la
  // dernière semaine d'un programme validé sans ces réglages.
  const schedule = (goal, min, max, choice, legacyEnd) => window.LuxaGoals.schedule(goal, min, max, choice.chosen ? RACE_OFFSET : legacyEnd);

  // Dates (ISO) des séances d'une semaine. La dernière semaine d'un plan daté
  // peut compter moins de dates que de séances : les séances en trop tombent.
  function dates({ choice, start, weekIndex, count, final = null, raceIsSession = true }) {
    if (!choice.chosen || !start) return Log.weekDates({ start, weekIndex, offsets: Log.dayOffsets(count), final });
    // Premier jour de la semaine, plan trop court compris (voir weekDates).
    const [first] = Log.weekDates({ start, weekIndex, offsets: [0], final });
    const isFinal = Boolean(final) && weekIndex === final.weeks - 1;
    const offsets = isFinal ? finalOffsets(weekday(first), count, choice.rest, raceIsSession) : offsetsFrom(weekday(first), count, choice.rest);
    return offsets.map((offset) => Log.addDaysISO(first, offset));
  }

  // ---- Choix des jours de repos --------------------------------------------------------
  let groups = 0;
  function restPicker({ count, start, unit }) {
    groups += 1;
    const box = el("div", "rest-days");
    const title = el("p", "rest-days-title", "Mes jours de repos");
    title.id = `rest-days-title-${groups}`;
    const hint = el("p", "field-hint", "Coche les jours où tu ne veux pas t'entraîner. Les séances se répartissent sur les autres.");
    hint.id = `rest-days-hint-${groups}`;
    const list = el("div", "rest-days-list");
    list.setAttribute("role", "group");
    list.setAttribute("aria-labelledby", title.id);
    list.setAttribute("aria-describedby", hint.id);
    const inputs = DAY_NAMES.map((name) => {
      const label = el("label", "rest-day");
      const input = el("input");
      input.type = "checkbox";
      const text = el("span", "", name.slice(0, 3));
      text.setAttribute("aria-hidden", "true");
      input.setAttribute("aria-label", name[0].toUpperCase() + name.slice(1));
      label.append(input, text);
      list.append(label);
      return input;
    });
    const summary = el("p", "rest-days-summary");
    summary.setAttribute("role", "status");
    const rest = () => inputs.flatMap((input, index) => (input.checked ? [index + 1] : []));
    // Trop de jours de repos pour le nombre de séances : renvoie false.
    function update() {
      const free = 7 - rest().length;
      const valid = free >= count();
      summary.dataset.state = valid ? "info" : "error";
      if (valid) {
        const first = weekday(start());
        const days = offsetsFrom(first, count(), rest()).map((offset) => (first - 1 + offset) % 7);
        summary.textContent = `${unit} prévus : ${enumerate(days.sort((a, b) => a - b).map((day) => DAY_NAMES[day]))}.`;
      } else {
        const most = 7 - count();
        summary.textContent = `Avec ${count()} jours d'entraînement par semaine, garde ${most} jour${most > 1 ? "s" : ""} de repos au plus, ou choisis moins de séances.`;
      }
      return valid;
    }
    inputs.forEach((input) => input.addEventListener("change", update));
    box.append(title, list, hint, summary);
    return {
      box,
      update,
      value: () => rest().join(""),
      set(days) {
        inputs.forEach((input, index) => {
          input.checked = days.includes(index + 1);
        });
        update();
      },
      focus: () => inputs[0].focus(),
    };
  }

  // ---- Questionnaire ---------------------------------------------------------------------
  // Rythme proposé d'après le profil : remise en forme et santé en douceur,
  // débutants équilibré, sinon le volume du rang.
  function suggestedRhythm() {
    const { profile, saved } = window.LuxaAthleteProfile?.load() ?? {};
    if (!saved) return "performance";
    if (["forme", "sante"].includes(profile.goal)) return "douceur";
    return profile.experience === "debutant" ? "equilibre" : "performance";
  }

  // Remplit [data-program-rhythm].
  //   counts : nombres de séances possibles ; suggest(rythme) : nombre proposé
  //   countLabel, unit : libellé de la liste et « Jours » / « Séances »
  //   onChange(rythme) : appelé au départ et à chaque changement de rythme
  function form({ counts, suggest, countLabel = "Séances par semaine", countWord = "séance", onChange = () => {} }) {
    const root = document.querySelector("[data-program-rhythm]");
    if (!root) throw new Error("Le questionnaire du programme nécessite la zone [data-program-rhythm].");
    root.classList.add("program-rhythm");
    // Réponses du membre : elles ne sont plus remplacées par une proposition.
    const touched = { rhythm: false, count: false };

    const rhythmSet = el("fieldset", "performance-fieldset");
    const cards = el("div", "rhythm-options");
    const radios = Object.entries(RHYTHMS).map(([key, { label, text }]) => {
      const card = el("label", "rhythm-option");
      const input = el("input");
      input.type = "radio";
      input.name = "program-rhythm";
      input.value = key;
      const body = el("span", "rhythm-option-text");
      body.append(el("strong", "", label), el("small", "", text));
      card.append(input, body);
      cards.append(card);
      input.addEventListener("change", () => {
        touched.rhythm = true;
        apply();
      });
      return input;
    });
    rhythmSet.append(el("legend", "", "Mon rythme"), cards);

    const daysSet = el("fieldset", "performance-fieldset");
    const field = el("label", "performance-field", countLabel);
    const select = el("select", "sbd-level-select");
    counts.forEach((count) => {
      const option = el("option", "", `${count} ${countWord}${count > 1 ? "s" : ""}`);
      option.value = String(count);
      select.append(option);
    });
    field.append(select);
    const picker = restPicker({ count: () => Number(select.value), start: todayISO, unit: "Jours" });
    select.addEventListener("change", () => {
      touched.count = true;
      picker.update();
    });
    daysSet.append(el("legend", "", "Ma semaine"), field, picker.box);
    root.replaceChildren(rhythmSet, daysSet);

    const rhythm = () => radios.find((input) => input.checked)?.value ?? "performance";
    function apply() {
      if (!touched.count) {
        const wanted = suggest(rhythm());
        select.value = String(counts.includes(wanted) ? wanted : counts[0]);
      }
      picker.update();
      onChange(rhythm());
    }
    // Propositions recalculées (profil, rang ou niveau modifié).
    function refresh() {
      if (!touched.rhythm) {
        const wanted = suggestedRhythm();
        radios.forEach((input) => {
          input.checked = input.value === wanted;
        });
      }
      apply();
    }
    ["luxafit:profilechange", "luxafit:performancechange"].forEach((name) => window.addEventListener(name, refresh));
    window.addEventListener("storage", (event) => {
      if (event.key === null) reset();
      else refresh();
    });
    function reset() {
      touched.rhythm = false;
      touched.count = false;
      picker.set([]);
      refresh();
    }
    reset();
    return Object.freeze({
      rhythm,
      refresh,
      reset,
      // Réglages choisis, ou null si les jours de repos ne laissent pas assez
      // de jours d'entraînement (le message est affiché et le focus placé).
      values() {
        if (!picker.update()) {
          picker.focus();
          return null;
        }
        return { rhythm: rhythm(), sessions: Number(select.value), rest: picker.value() };
      },
    });
  }

  // ---- Programme validé : changer ses jours de repos ----------------------------------------
  // Seules les dates bougent : le contenu des séances et les séances déjà
  // validées restent. Placé dans le bandeau du programme (js/program-lock.js).
  function editor(program) {
    const active = Log.activeProgram(program);
    const choice = read(active);
    if (!choice.chosen || !choice.sessions) return null;
    const box = el("div", "rest-editor");
    const off = [...choice.rest].sort((a, b) => a - b).map((day) => DAY_NAMES[day - 1]);
    const picker = restPicker({ count: () => choice.sessions, start: () => active.agenda?.start ?? active.since, unit: "Jours" });
    picker.set(choice.rest);
    const panel = el("div", "rest-editor-panel");
    panel.hidden = true;
    const open = button("btn btn-outline", "Changer mes jours de repos", () => {
      panel.hidden = false;
      open.hidden = true;
      picker.focus();
    });
    open.dataset.restEditor = "";
    const save = button("btn btn-primary", "Enregistrer mes jours", () => {
      if (!picker.update()) {
        picker.focus();
        return;
      }
      // Le programme et ce bandeau sont reconstruits par luxafit:trainingchange.
      Log.updateSettings(program, { rest: picker.value() });
      window.LuxaSessionTracker?.announce("Jours de repos enregistrés : les dates des séances sont à jour.");
      document.querySelector("[data-rest-editor]")?.focus();
    });
    const cancel = button("btn btn-outline", "Annuler", () => {
      picker.set(choice.rest);
      panel.hidden = true;
      open.hidden = false;
      open.focus();
    });
    const actions = el("div", "program-lock-actions");
    actions.append(save, cancel);
    panel.append(picker.box, actions);
    box.append(
      el("p", "program-lock-text", `Rythme « ${RHYTHMS[choice.rhythm].label} ». ${off.length ? `Jours de repos choisis : ${enumerate(off)}.` : "Aucun jour de repos imposé."}`),
      open,
      panel,
    );
    return box;
  }

  window.LuxaProgramRhythm = Object.freeze({ DAYS_OFF, isOff, read, rankFor, volumeText, schedule, dates, form, editor });
})();
