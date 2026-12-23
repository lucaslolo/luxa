// Kilomètres de course par semaine : saisie au Dashboard, puis montée régulière
// dans les deux programmes HYROX (js/hyrox-program.js, js/hybrid-program.js).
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
  // Première sortie longue du plan ; semaine de course : footings courts.
  const LONG_START = 90;
  const RACE_WEEK_MAX = 40;

  const formatKm = (km) => `${new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 1 }).format(km)} km`;
  const growthFor = (choice, prudent) => (prudent || !choice.chosen ? GROWTH.douceur : GROWTH[choice.rhythm]);

  // Répartit `target` km sur une semaine.
  //   easy : allure facile (s/km) ; fixed : minutes faciles qui ne bougent pas
  //   (échauffements, activation) ; laps : km des tours et de la simulation
  //   quality : [{ id, reps, min, km }] répétitions rapides (km par répétition)
  //   footings : [{ id, minutes, min, max }]
  //   tail : minutes faciles qu'une séance rapide peut encore recevoir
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
  //   earlier : hausses déjà faites dans les blocs précédents (HYROX sans date)
  // `week(index, parts)` renvoie la répartition de la semaine, ou null si elle
  // garde le contenu d'origine (programme sans kilomètres, semaine d'avant).
  // Un footing `long: true` est la sortie longue.
  function plan({ active, start, weeks, growth, build, earlier = 0 }) {
    const saidKm = active?.config?.weeklyKm;
    if (!(saidKm >= Log.WEEKLY_KM.min && saidKm <= Log.WEEKLY_KM.max)) return null;
    const startKm = saidKm * growth ** earlier;
    const kmFrom = active.config.kmFrom ?? active.since;
    const from = weeks.findIndex((_, index) => Log.addDaysISO(start, 7 * index + 6) >= kmFrom);
    const done = new Map();
    function week(index, parts) {
      if (from < 0 || index < from) return null;
      if (done.has(index)) return done.get(index);
      if (index > from && !done.has(index - 1)) build(index - 1);
      const before = done.get(index - 1) ?? { held: startKm, next: startKm, long: null };
      const { kind, light } = weeks[index];
      const isLoad = kind === "build";
      const target = isLoad ? before.next * (light ? LIGHT_SHARE : 1) : before.held * SHARES[kind];
      const longMax = Math.min(LONG_MAX, before.long ? Math.floor(before.long * (isLoad ? LONG_GROWTH : 1)) : LONG_START);
      const race = kind === "taper";
      const footings = parts.footings.map((item) => (item.long ? { ...item, min: Math.min(item.min, longMax), max: longMax } : race ? { ...item, max: Math.min(item.max, RACE_WEEK_MAX) } : item));
      const result = fit({ ...parts, footings, tail: race ? 0 : parts.tail }, target);
      const longest = parts.footings.find((item) => item.long);
      const full = isLoad && !light;
      const state = {
        ...result,
        held: full ? result.km : before.held,
        // Semaine allégée à la demande : la suivante reprend où il en était.
        next: full ? Math.min(target, result.km) * growth : before.next,
        long: full && longest ? result.minutes[longest.id] : before.long,
        // Durées maximales atteintes : la semaine ne peut pas contenir plus.
        full: full && result.km < target - 0.5,
      };
      done.set(index, state);
      return state;
    }
    // Résumé pour l'en-tête ; `kms` : kilomètres réels de chaque semaine.
    function summary(kms) {
      const loads = weeks.flatMap(({ kind, light }, index) => (index >= from && from >= 0 && kind === "build" && !light ? [index] : []));
      if (!loads.length) return "";
      const top = loads.reduce((best, index) => (kms[index] > kms[best] ? index : best), loads[0]);
      const percent = Math.round((growth - 1) * 100);
      const first = kms[loads[0]];
      const rise = top === loads[0]
        ? `Tes kilomètres : ${formatKm(Math.round(kms[top]))} par semaine.`
        : `Tes kilomètres : ${formatKm(Math.round(kms[loads[0]]))} en semaine ${loads[0] + 1}, puis ${first > startKm + 1 ? "" : `environ ${percent} % de plus à chaque semaine de charge, `}jusqu'à ${formatKm(Math.round(kms[top]))} en semaine ${top + 1}. Les semaines allégées, la simulation et l'affûtage restent plus légers.`;
      const gap = earlier
        ? ""
        : first < startKm - 1
        ? ` Tu as indiqué ${formatKm(startKm)} : tes séances de course n'en contiennent pas plus sans devenir trop longues.`
        : first > startKm + 1
          ? ` Tu as indiqué ${formatKm(startKm)} : c'est le minimum que contiennent ces séances. Tes kilomètres montent dès que ta progression de ${percent} % le dépasse.`
          : "";
      const capped = loads.some((index) => done.get(index)?.full) ? " La hausse s'arrête quand tes séances atteignent leur durée maximale." : "";
      return `${rise}${gap}${capped}`;
    }
    return { week, summary };
  }

  const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  };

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
      section.append(el("p", "", "Indique dans le Dashboard combien de kilomètres tu cours par semaine : ton programme partira de là et en ajoutera 10 à 13 % à chaque semaine de charge."), link);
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

  window.LuxaWeeklyKm = Object.freeze({ fit, plan, growthFor, formatKm, box, config, step, keptText });

  // ---- Saisie au Dashboard ----------------------------------------------------
  const form = document.querySelector("[data-weekly-km-form]");
  if (!form) return;
  const input = form.elements.namedItem("weeklyKm");
  const current = form.querySelector("[data-weekly-km-current]");
  const status = form.querySelector("[data-weekly-km-status]");
  const NAMES = { hyrox: "HYROX", hybrid: "HYROX" };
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
      setStatus("Kilomètres enregistrés. Ils servent de départ à ton prochain programme HYROX.", "success");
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
