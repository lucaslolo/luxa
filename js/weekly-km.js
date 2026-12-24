// Kilomètres de course par semaine : saisie au Dashboard, puis montée régulière
// dans les deux programmes HYROX (js/hyrox-program.js, js/hybrid-program.js).
// HYROX à 2 séances par jour et Course (js/running-program.js) montent vers un
// objectif de kilomètres choisi par le membre.
// Une semaine de charge ajoute 10 à 13 % à la précédente ; les semaines
// allégées, la simulation et l'affûtage restent plus légers. Les séances rapides
// et les tours gardent leur place : ce sont surtout les footings qui
// s'allongent. Règles : README.md, « Kilomètres par semaine (HYROX) ».
(() => {
  const Log = window.LuxaTrainingLog;
  if (!Log) throw new Error("Les kilomètres par semaine nécessitent js/training-log.js.");

  // Part des kilomètres de la dernière semaine de charge.
  const SHARES = { deload: 0.6, simulation: 0.75, pretaper: 0.6, taper: 0.4 };
  const LIGHT_SHARE = 0.75;
  // Hausse d'une semaine de charge à l'autre.
  const GROWTH = { douceur: 1.1, equilibre: 1.12, performance: 1.13 };
  // La sortie longue ne gagne jamais plus de 10 % (README, « Sources »).
  const LONG_GROWTH = 1.1;
  const LONG_MAX = 120;
  // Avec un objectif de kilomètres : la hausse nécessaire pour l'atteindre,
  // 13 % au plus (10 % avec un profil prudent).
  const GOAL_GROWTH = { usual: 1.13, prudent: 1.1 };
  // Première sortie longue du plan ; semaine de course : footings courts.
  const LONG_START = 90;
  const RACE_WEEK_MAX = 40;

  const formatKm = (km) => `${new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 1 }).format(km)} km`;
  const growthFor = (choice, prudent) => (prudent || !choice.chosen ? GROWTH.douceur : GROWTH[choice.rhythm]);

  // Objectif de kilomètres : `config.kmGoals` garde chaque choix, « date:km »,
  // pour que les semaines terminées ne changent pas quand l'objectif change.
  const goalsOf = (active) =>
    (Array.isArray(active?.config?.kmGoals) ? active.config.kmGoals : []).flatMap((entry) => {
      const [from, km] = String(entry).split(":");
      return /^\d{4}-\d{2}-\d{2}$/.test(from) && Number(km) >= Log.WEEKLY_KM.min && Number(km) <= Log.WEEKLY_KM.max ? [{ from, km: Number(km) }] : [];
    });
  // Objectif en vigueur la semaine qui commence le `weekStart`, ou null.
  const goalAt = (active, weekStart) => goalsOf(active).findLast(({ from }) => from <= Log.addDaysISO(weekStart, 6))?.km ?? null;
  const goalKm = (active) => goalsOf(active).at(-1)?.km ?? null;
  // Hausse par semaine de charge pour passer de `base` à `goal` en `left`
  // semaines de charge, `max` au plus.
  const rateTo = (goal, base, left, max) => Math.min(max, Math.max(1, (goal / base) ** (1 / Math.max(1, left))));
  const goalText = (goal, top, reason) =>
    top >= goal - 1 ? ` Ton objectif de ${formatKm(goal)} par semaine est prévu.` : ` Ton objectif de ${formatKm(goal)} n'est pas atteint d'ici la fin : ${reason}.`;

  // Répartit `target` km sur une semaine.
  //   easy : allure facile (s/km) ; fixed : minutes faciles qui ne bougent pas
  //   (échauffements, activation) ; laps : km des tours et de la simulation
  //   quality : [{ id, reps, min, km }] répétitions rapides (km par répétition)
  //   footings : [{ id, minutes, min, max }]
  //   tail : minutes faciles qu'une séance rapide peut encore recevoir
  //   usual : allure facile des chronos, quand `easy` suit le cardio (`week`)
  // Renvoie { reps, minutes, tail, km }.
  function fit({ easy, fixed = 0, laps = 0, quality = [], footings = [], tail = 0 }, target) {
    const toKm = (minutes) => (minutes * 60) / easy;
    const reps = Object.fromEntries(quality.map((item) => [item.id, item.reps]));
    const fast = () => quality.reduce((sum, item) => sum + reps[item.id] * item.km, 0);
    const least = toKm(fixed + footings.reduce((sum, item) => sum + item.min, 0)) + laps;
    // Peu de kilomètres : moins de répétitions rapides avant de dépasser.
    while (least + fast() > target) {
      const [item] = quality.filter(({ id, min }) => reps[id] > min).sort((a, b) => reps[b.id] * b.km - reps[a.id] * a.km);
      if (!item) break;
      reps[item.id] -= 1;
    }
    // Le reste en footings, à proportion de leur durée habituelle.
    const wanted = Math.max(0, ((target - laps - fast()) * easy) / 60 - fixed);
    const at = (scale) => footings.map((item) => Math.min(item.max, Math.max(item.min, item.minutes * scale)));
    const total = (list) => list.reduce((sum, value) => sum + value, 0);
    let [low, high] = [0, 50];
    for (let step = 0; step < 40; step += 1) {
      const middle = (low + high) / 2;
      if (total(at(middle)) < wanted) low = middle;
      else high = middle;
    }
    const lengths = at(high).map(Math.round);
    const rest = Math.round(wanted - total(lengths));
    const extra = rest >= 5 ? Math.min(rest, Math.max(0, Math.round(tail))) : 0;
    return {
      reps,
      minutes: Object.fromEntries(footings.map((item, index) => [item.id, lengths[index]])),
      tail: extra,
      km: laps + fast() + toKm(fixed + total(lengths) + extra),
    };
  }

  // Suit les semaines d'un programme, dans l'ordre.
  //   weeks : [{ kind, light }] (kind : build, deload, simulation, pretaper, taper)
  //   build(semaine) : construit une semaine, donc appelle `week` pour elle
  //   goalGrowth : hausse au plus avec un objectif de kilomètres
  //   earlier : hausses déjà faites dans les blocs précédents (HYROX sans date)
  // `week(index, parts)` renvoie la répartition de la semaine, ou null si elle
  // garde le contenu d'origine (programme sans kilomètres, semaine d'avant).
  // Un footing `long: true` est la sortie longue.
  function plan({ active, start, weeks, growth, goalGrowth = GOAL_GROWTH.usual, build, earlier = 0 }) {
    const saidKm = active?.config?.weeklyKm;
    if (!(saidKm >= Log.WEEKLY_KM.min && saidKm <= Log.WEEKLY_KM.max)) return null;
    const startKm = saidKm * growth ** earlier;
    const kmFrom = active.config.kmFrom ?? active.since;
    const from = weeks.findIndex((_, index) => Log.addDaysISO(start, 7 * index + 6) >= kmFrom);
    const done = new Map();
    const goalOf = (index) => goalAt(active, Log.addDaysISO(start, 7 * index));
    // Kilomètres visés par une semaine de charge, d'après la précédente. Une
    // semaine allégée à la demande compte encore : la hausse suivante la rattrape.
    function loadTarget(index, base) {
      const goal = goalOf(index);
      if (goal === null) return { km: base === null ? startKm : base * growth, rate: growth };
      if (base === null) return { km: Math.min(startKm, goal), rate: null };
      const left = weeks.filter(({ kind }, other) => other >= index && kind === "build").length;
      const rate = rateTo(goal, base, left, goalGrowth);
      return { km: Math.min(base * rate, goal), rate };
    }
    function week(index, parts) {
      if (from < 0 || index < from) return null;
      if (done.has(index)) return done.get(index);
      if (index > from && !done.has(index - 1)) build(index - 1);
      const before = done.get(index - 1) ?? { held: startKm, base: null, long: null };
      // Footings réglés sur le cardio : les répétitions rapides restent celles
      // du programme tiré des chronos, seuls les footings changent.
      const chrono = share(index, before.chrono ?? before, { ...parts, easy: parts.usual ?? parts.easy });
      const quality = parts.quality.map((item) => ({ ...item, reps: chrono.reps[item.id], min: chrono.reps[item.id] }));
      const state = parts.usual ? { ...share(index, before, { ...parts, quality }), chrono } : chrono;
      done.set(index, state);
      return state;
    }
    // Répartition d'une semaine, d'après l'état de la précédente.
    function share(index, before, parts) {
      const { kind, light } = weeks[index];
      const isLoad = kind === "build";
      const load = isLoad ? loadTarget(index, before.base) : null;
      const target = isLoad ? load.km * (light ? LIGHT_SHARE : 1) : before.held * SHARES[kind];
      const longMax = Math.min(LONG_MAX, before.long ? Math.floor(before.long * (isLoad ? LONG_GROWTH : 1)) : LONG_START);
      const race = kind === "taper";
      const footings = parts.footings.map((item) => (item.long ? { ...item, min: Math.min(item.min, longMax), max: longMax } : race ? { ...item, max: Math.min(item.max, RACE_WEEK_MAX) } : item));
      const result = fit({ ...parts, footings, tail: race ? 0 : parts.tail }, target);
      const longest = parts.footings.find((item) => item.long);
      const full = isLoad && !light;
      return {
        ...result,
        held: full ? result.km : before.held,
        // Semaine allégée à la demande : la suivante reprend où il en était.
        // Avec un objectif, la hausse part des kilomètres vraiment prévus, même
        // quand le minimum des séances dépasse ceux du membre.
        base: !full ? before.base : goalOf(index) === null ? Math.min(target, result.km) : result.km,
        rate: load?.rate ?? null,
        long: full && longest ? result.minutes[longest.id] : before.long,
        // Durées maximales atteintes : la semaine ne peut pas contenir plus.
        full: full && result.km < target - 0.5,
      };
    }
    // Résumé pour l'en-tête ; `kms` : kilomètres réels de chaque semaine.
    function summary(kms) {
      const loads = weeks.flatMap(({ kind, light }, index) => (index >= from && from >= 0 && kind === "build" && !light ? [index] : []));
      if (!loads.length) return "";
      const top = loads.reduce((best, index) => (kms[index] > kms[best] ? index : best), loads[0]);
      const goal = goalOf(weeks.length - 1);
      const rates = loads.flatMap((index) => (goalOf(index) === goal && done.get(index)?.rate ? [done.get(index).rate] : []));
      const percent = Math.max(1, Math.round(((goal === null ? growth : Math.max(1, ...rates)) - 1) * 100));
      const first = kms[loads[0]];
      const rise = kms[top] - first < 1
        ? `Tes kilomètres : ${formatKm(Math.round(kms[top]))} par semaine.`
        : `Tes kilomètres : ${formatKm(Math.round(kms[loads[0]]))} en semaine ${loads[0] + 1}, puis ${first > startKm + 1 ? "" : `environ ${percent} % de plus à chaque semaine de charge, `}jusqu'à ${formatKm(Math.round(kms[top]))} en semaine ${top + 1}. Les semaines allégées, la simulation et l'affûtage restent plus légers.`;
      const gap = earlier
        ? ""
        : first < Math.min(startKm, goal ?? startKm) - 1
        ? ` Tu as indiqué ${formatKm(startKm)} : tes séances de course n'en contiennent pas plus sans devenir trop longues.`
        : first > startKm + 1
          ? ` Tu as indiqué ${formatKm(startKm)} : c'est le minimum que contiennent ces séances. ${goal === null ? `Tes kilomètres montent dès que ta progression de ${percent} % le dépasse.` : "La hausse part de là."}`
          : "";
      const capped = loads.some((index) => done.get(index)?.full) ? " La hausse s'arrête quand tes séances atteignent leur durée maximale." : "";
      const aim = goal === null ? "" : goalText(goal, Math.max(...loads.map((index) => kms[index])), `la hausse reste à ${Math.round((goalGrowth - 1) * 100)} % au plus et tes séances gardent une durée raisonnable`);
      return `${rise}${gap}${capped}${aim}`;
    }
    return { week, summary };
  }

  const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  };

  // Objectif saisi : { km } ou { error }. `from` : kilomètres actuels.
  function readGoal(input, from) {
    const km = Math.round(input.valueAsNumber * 10) / 10;
    const { max } = Log.WEEKLY_KM;
    if (!(km > 0)) return { error: "Indique combien de kilomètres par semaine tu veux courir à la fin du programme." };
    if (km < from || km > max) return { error: `Ton objectif doit être entre ${formatKm(from)}, tes kilomètres actuels, et ${formatKm(max)} par semaine.` };
    return { km };
  }

  // Programme en cours (HYROX à 2 séances par jour, Course) : choisir ou changer
  // l'objectif de kilomètres. `from` : kilomètres actuels du membre.
  function goalBox(program, active, { from, onUpdate }) {
    if (!active) return null;
    if (!from) return box(program, active, { onUpdate });
    const goal = goalKm(active);
    const section = el("section", "adapted-banner");
    section.setAttribute("aria-labelledby", "weekly-km-title");
    const title = el("h3", "adapted-banner-title", goal ? "Change ton objectif de kilomètres" : "Fixe ton objectif de kilomètres");
    title.id = "weekly-km-title";
    const form = el("form");
    form.noValidate = true;
    const label = el("label", "performance-field", "Kilomètres par semaine à la fin du programme");
    const wrap = el("span", "performance-input-wrap");
    const input = el("input");
    Object.assign(input, { type: "number", name: "kmGoal", min: String(from), max: String(Log.WEEKLY_KM.max), step: "0.5", inputMode: "decimal", value: goal ? String(goal) : "" });
    wrap.append(input, el("span", "", "km"));
    label.append(wrap);
    const error = el("p", "field-hint");
    error.setAttribute("role", "alert");
    const button = el("button", "btn btn-primary", goal ? "Changer mon objectif" : "Monter vers cet objectif");
    button.type = "submit";
    form.append(label, error, button);
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      const answer = readGoal(input, from);
      if (answer.error) {
        error.textContent = answer.error;
        input.focus();
        return;
      }
      if (!Log.setKmGoal(program, from, answer.km)) return;
      onUpdate(`Objectif enregistré : ${formatKm(answer.km)} par semaine. Tes kilomètres montent à partir de cette semaine.`);
      document.querySelector("[data-program-today] button")?.focus();
    });
    section.append(title, el("p", "", `Ton départ : ${formatKm(from)} par semaine. Le programme calcule la hausse nécessaire, 13 % au plus par semaine de charge. Le changement commence cette semaine : tes séances validées et tes dates ne changent pas.`), form);
    return section;
  }

  // Programme en cours sans kilomètres : le membre choisit de les faire monter.
  function box(program, active, { onUpdate }) {
    if (!active || active.config?.weeklyKm) return null;
    const known = Log.weeklyKm();
    const section = el("section", "adapted-banner");
    section.setAttribute("aria-labelledby", "weekly-km-title");
    const title = el("h3", "adapted-banner-title", "Fais monter tes kilomètres");
    title.id = "weekly-km-title";
    section.append(title);
    if (!known) {
      const link = el("a", "btn btn-primary", "Indiquer mes kilomètres");
      link.href = "dashboard.html#kilometres";
      section.append(el("p", "", "Indique dans Mes données combien de kilomètres tu cours par semaine : ton programme partira de là et en ajoutera 10 à 13 % à chaque semaine de charge."), link);
      return section;
    }
    const button = el("button", "btn btn-primary", `Partir de ${formatKm(known.km)} par semaine`);
    button.type = "button";
    button.addEventListener("click", () => {
      if (!Log.startWeeklyKm(program, known.km)) return;
      onUpdate("Tes kilomètres montent à partir de cette semaine.");
      // L'encadré a disparu : le focus passe à la prochaine séance.
      document.querySelector("[data-program-today] button")?.focus();
    });
    section.append(
      el("p", "", `Ton programme part de ${formatKm(known.km)} et en ajoute 10 à 13 % à chaque semaine de charge. Ce sont surtout les footings qui changent.`),
      el("p", "", "Le changement commence cette semaine. Tes séances validées, tes dates et ton objectif ne changent pas."),
      button,
    );
    return section;
  }

  // Réglages d'un nouveau programme HYROX.
  const config = () => {
    const known = Log.weeklyKm();
    return known ? { weeklyKm: known.km } : {};
  };
  // Étape « avant de créer ton programme » (js/program-lock.js).
  const step = { label: "Tes kilomètres de course par semaine, pour les faire monter", done: () => Boolean(Log.weeklyKm()), href: "dashboard.html#kilometres", action: "Indiquer mes kilomètres", optional: true };
  // Phrase ajoutée à la clôture d'un programme.
  const keptText = (program) => {
    const known = Log.weeklyKm();
    return known?.program === program && known.on === window.LuxaGoals.today() ? ` Tes ${formatKm(known.km)} par semaine sont retenus pour le prochain.` : "";
  };

  window.LuxaWeeklyKm = Object.freeze({ GOAL_GROWTH, fit, plan, goalAt, goalKm, rateTo, goalText, readGoal, goalBox, growthFor, formatKm, box, config, step, keptText });

  // ---- Saisie au Dashboard ----------------------------------------------------
  // Ses champs sont affichés avec la course à pied, dans le formulaire des
  // performances : ils lui sont reliés par l'attribut `form`.
  const form = document.querySelector("[data-weekly-km-form]");
  if (!form) return;
  const input = form.elements.namedItem("weeklyKm");
  const current = document.querySelector("[data-weekly-km-current]");
  const status = document.querySelector("[data-weekly-km-status]");
  const NAMES = { hyrox: "HYROX", hybrid: "HYROX", running: "Course" };
  function setStatus(message, state) {
    status.textContent = message;
    status.dataset.state = state;
  }
  function render() {
    const known = Log.weeklyKm();
    const day = known && new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long", year: "numeric" }).format(new Date(`${known.on}T12:00:00`));
    current.textContent = !known ? "" : known.program ? `${formatKm(known.km)} par semaine, retenus à la fin de ton programme ${NAMES[known.program] ?? ""} le ${day}.` : `${formatKm(known.km)} par semaine, indiqués le ${day}.`;
    current.hidden = !known;
    if (document.activeElement !== input) input.value = known ? String(known.km) : "";
  }
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const { min, max } = Log.WEEKLY_KM;
    const km = Math.round(input.valueAsNumber * 10) / 10;
    if (!(km >= min && km <= max)) {
      setStatus(`Indique entre ${min} et ${max} km par semaine.`, "error");
      input.focus();
      return;
    }
    try {
      if (!Log.addWeeklyKm(km)) throw new Error("Valeur refusée.");
      setStatus("Kilomètres enregistrés. Ils servent de départ à ton prochain programme HYROX ou Course.", "success");
    } catch (error) {
      console.warn("Kilomètres non enregistrés.", error);
      setStatus("Impossible d'enregistrer tes kilomètres dans ce navigateur.", "error");
    }
  });
  render();
  window.addEventListener("luxafit:trainingchange", render);
  window.addEventListener("storage", (event) => {
    if (event.key === null || event.key === Log.STORAGE_KEY) render();
  });
})();
