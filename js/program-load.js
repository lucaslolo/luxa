// Cumul des programmes d'entraînement : semaine commune, conflits et
// propositions, sur les pages des cinq programmes et l'accueil membre.
// Tout se calcule depuis les programmes validés (js/training-log.js) : leur
// calendrier (agenda) et leurs jours de repos. Rien n'est enregistré ici. Le
// site conseille, le membre décide : aucun programme n'est modifié sans un clic.
//
// Difficulté d'une séance (agenda.loads) : « j » grosse séance pour les
// jambes, « d » autre grosse séance, « f » facile. Une semaine s'écrit jour
// par jour : « d j d j » ; deux lettres pour deux séances le même jour.
(() => {
  const Log = window.LuxaTrainingLog;
  const Coach = window.LuxaProgramCoach;
  const Rhythm = window.LuxaProgramRhythm;
  if (!Log || !Coach || !Rhythm) throw new Error("Le cumul des programmes nécessite js/training-log.js, js/program-coach.js et js/program-rhythm.js.");

  const { NAMES } = Coach;
  const PAGES = { running: "course.html", hyrox: "hyrox.html" };
  const DAY_NAMES = ["lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi", "dimanche"];
  const LOAD_LABELS = { j: "Dure · jambes", d: "Dure", f: "Facile" };
  // Semaine type d'un programme selon son nombre de séances : avant la
  // validation, ou tant que sa page n'a pas écrit la difficulté des séances.
  const TYPICAL = {
    physique: { 2: "j j", 3: "j j j", 4: "d j d j", 5: "d j d d j", 6: "d d j d j j" },
    sbd: { 2: "j j", 3: "j j j", 4: "j j d j", 5: "j j d j d" },
    running: { 2: "j j", 3: "f j j", 4: "f j f j", 5: "f j f j j", 6: "f j f j f j" },
    hyrox: { 2: "j j", 3: "j j j", 4: "j j j f", 5: "j j j f j", 6: "j j j f j j" },
    hybrid: { 3: "jj jj fj", 4: "jj jj fj jf", 5: "jj fd jj fj jf", 6: "jj fd jj fd fj jf" },
    // Hybride, une séance par jour.
    single: { 3: "j j j", 4: "j j j j", 5: "j d j j j", 6: "j d j f j j" },
  };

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
  const link = (text, href) => {
    const node = el("a", "text-link", text);
    node.href = href;
    return node;
  };
  const plural = (count, word) => `${count} ${word}${count > 1 ? "s" : ""}`;
  const enumerate = (words) => (words.length > 1 ? `${words.slice(0, -1).join(", ")} et ${words.at(-1)}` : (words[0] ?? ""));
  const capital = (text) => text[0].toUpperCase() + text.slice(1);
  const weekday = (iso) => new Date(`${iso}T12:00:00`).getDay() || 7;
  const dayName = (iso) => DAY_NAMES[weekday(iso) - 1];
  const todayISO = () => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  };
  const isHard = (entry) => entry.load !== "f";

  // ---- Programmes --------------------------------------------------------------
  function typicalWeek(program, choice, settings, count) {
    if (program === "running" && choice.easy) return Array(count).fill("f");
    const table = TYPICAL[program === "hybrid" && settings.perDay === 1 ? "single" : program];
    return table[count]?.split(" ") ?? Array(count).fill("j");
  }

  // Calendrier d'un programme validé. null s'il n'y en a pas, si le plan est
  // terminé ou si sa page ne l'a jamais écrit.
  function describe(program) {
    const place = Coach.position(program);
    return !place || place.finished ? null : itemOf(program, place);
  }
  function itemOf(program, place) {
    const { active, weeks, counts, loads, end, plan, start, current, fixed } = place;
    const choice = Rhythm.read(active);
    const daysIn = (week) => (program === "hybrid" ? (choice.sessions ?? 6) : counts[week]);
    const loadOf = (week) => (loads ? loads[week].split(" ").filter(Boolean) : typicalWeek(program, choice, active.settings, daysIn(week)));
    // Jour de la course ou du test dans la dernière semaine (voir
    // LuxaProgramRhythm.schedule et chaque programme).
    const lastDay = (week) => Log.dayOffsets(daysIn(week)).at(-1);
    const legacyEnd = { hybrid: 5, hyrox: lastDay(0) + 1 }[program] ?? lastDay(weeks - 1);
    const final = end ? { date: end, endOffset: choice.chosen ? 6 : legacyEnd, weeks } : null;
    // Lu une seule fois : le journal entier est relu à chaque appel.
    const recorded = new Set(Log.list(program, plan).map((session) => `${session.week}|${session.day}`));
    return { program, choice, active, plan, start, current, weeks, end, fixed, final, recorded, loadOf: (week) => loadOf(week % weeks) };
  }

  // Programme en cours de validation : il commencerait aujourd'hui.
  function candidate(program, settings) {
    const choice = Rhythm.read({ settings });
    const week = typicalWeek(program, choice, settings, choice.sessions);
    return { program, choice, plan: "", start: todayISO(), current: 0, weeks: Infinity, end: null, fixed: [], final: null, recorded: new Set(), loadOf: () => week };
  }

  // Séance de course à pied, sinon salle ou HYROX. Le calendrier enregistré ne le
  // dit pas : cela se déduit de la place de la séance dans la semaine.
  //   Hybride : la première de deux séances le même jour ; seule, d'après le jour
  //   type (jours gardés selon le nombre de jours, voir hybrid-program.js).
  //   HYROX : force, course, HYROX, sortie longue, lacunes, allure de course.
  const HYBRID_DAYS = { 3: [0, 2, 4], 4: [0, 2, 4, 5], 5: [0, 1, 2, 4, 5], 6: [0, 1, 2, 3, 4, 5] };
  const HYBRID_RUN_DAYS = [0, 3, 5];
  function isRun({ program, active, end, weeks }, { week, index, part, count, date, alone }) {
    if (program === "running") return true;
    const isLast = Boolean(end) && week === weeks - 1;
    if (program === "hybrid") {
      if (date === end) return false;
      if (!alone) return part === 0;
      // Semaine de la course : la veille, un footing d'activation.
      if (isLast && index === count - 2) return true;
      return HYBRID_RUN_DAYS.includes(HYBRID_DAYS[count]?.[index] ?? index);
    }
    if (program !== "hyrox") return false;
    // Les deux derniers jours avant la course : footing (sauf calculs 1 et 2).
    if (isLast && !["hyrox-1", "hyrox-2"].includes(Log.configOf(program, active).engine) && Log.daysFrom(date, end) <= 2) return true;
    return count > 2 && index % 2 === 1;
  }

  // Séances d'un programme entre deux dates. `rest` : autres jours de repos à
  // essayer ; `onlyPlan` : sans les blocs suivants d'un programme répété ;
  // `withOff` : avec les séances annulées des jours de congé.
  function sessionsOf(item, { from, to, rest = item.choice.rest, onlyPlan = false, withOff = false }) {
    const { program, choice, start, weeks, end, final, recorded } = item;
    const out = [];
    const inRange = (date) => date >= from && date <= to;
    const last = end || onlyPlan ? weeks : Math.floor(Math.max(0, Log.daysFrom(start, to)) / 7) + 1;
    for (let week = 0; week < last; week += 1) {
      const days = item.loadOf(week);
      const dates = Rhythm.dates({ choice: { ...choice, rest }, start, weekIndex: week, count: days.length, final, raceIsSession: program !== "hyrox" });
      dates.forEach((date, index) => {
        if (!inRange(date)) return;
        [...days[index]].forEach((load, part) => {
          const day = program === "hybrid" ? 2 * index + part : index;
          // Jour de congé : séance annulée, sauf si elle est déjà enregistrée.
          if (!withOff && Rhythm.isOff(date, end) && !recorded.has(`${week}|${day}`)) return;
          out.push({ program, week, day, date, load, done: recorded.has(`${week}|${day}`), event: date === end, run: isRun(item, { week, index, part, count: days.length, date, alone: days[index].length === 1 }) });
        });
      });
    }
    // La course HYROX n'est pas une séance du programme.
    if (program === "hyrox" && end && inRange(end)) out.push({ program, date: end, load: "j", done: recorded.has(`${weeks - 1}|${Log.RACE_DAY}`), event: true, race: true });
    return out;
  }

  // Hybride contient déjà la course et le HYROX : actifs en même temps (deux
  // appareils synchronisés), ces programmes ne comptent pas en plus.
  function activeItems() {
    const items = Object.keys(NAMES).map(describe).filter(Boolean);
    const hybrid = items.some(({ program }) => program === "hybrid");
    const isDuplicate = ({ program }) => hybrid && (program === "running" || program === "hyrox");
    return { items: items.filter((item) => !isDuplicate(item)), duplicates: items.filter(isDuplicate).map(({ program }) => program) };
  }

  function entries({ from, to, plan = null }) {
    return activeItems()
      .items.filter((item) => !plan || item.plan === plan)
      .flatMap((item) => sessionsOf(item, { from, to, onlyPlan: Boolean(plan) }));
  }

  // Séances prévues de chaque semaine, sans celles qu'un jour de congé annule.
  //   place : voir LuxaProgramCoach.position, ou { active, ...agenda } d'un
  //   programme terminé.
  function plannedCounts(program, place) {
    const item = itemOf(program, place);
    const counts = [...place.counts];
    Object.keys(Rhythm.DAYS_OFF)
      .flatMap((date) => sessionsOf(item, { from: date, to: date, onlyPlan: true, withOff: true }))
      .filter(({ date, done, race }) => !done && !race && Rhythm.isOff(date, item.end))
      .forEach(({ week }) => {
        counts[week] -= 1;
      });
    return counts;
  }

  // ---- Analyse de sept jours -----------------------------------------------------
  // Programmes présents, toujours dans le même ordre.
  const distinct = (list) => Object.keys(NAMES).filter((name) => list.some(({ program }) => program === name));
  // Deux programmes le même jour : « fort » (jambes), « moyen » ou « leger ».
  function levelOf(list) {
    if (distinct(list.filter(({ load }) => load === "j")).length > 1) return "fort";
    return distinct(list.filter(isHard)).length > 1 ? "moyen" : "leger";
  }
  function analyze(list, programs, from) {
    const days = [0, 1, 2, 3, 4, 5, 6].map((offset) => {
      const date = Log.addDaysISO(from, offset);
      return { date, sessions: list.filter((entry) => entry.date === date) };
    });
    const several = programs.length > 1;
    const shared = days.flatMap(({ date, sessions }) => {
      const left = sessions.filter(({ done }) => !done);
      const names = distinct(left);
      return names.length > 1 ? [{ date, programs: names, level: levelOf(left) }] : [];
    });
    // Jambes chargées au moins 3 jours d'affilée par plusieurs programmes.
    const legs = [];
    let run = [];
    [...days, { sessions: [] }].forEach((day) => {
      const heavy = day.sessions.filter(({ load, done }) => load === "j" && !done);
      if (heavy.length) run.push({ date: day.date, sessions: heavy });
      else {
        if (run.length > 2 && distinct(run.flatMap(({ sessions }) => sessions)).length > 1) legs.push(run.map(({ date }) => date));
        run = [];
      }
    });
    // Grosse séance d'un autre programme le jour ou la veille d'une course
    // (`list` contient aussi le lendemain du dernier jour).
    const lastDay = days.at(-1).date;
    const races = list
      .filter(({ event }) => event)
      .flatMap((race) =>
        list
          .filter((entry) => entry.program !== race.program && entry.date >= from && entry.date <= lastDay && !entry.done && isHard(entry) && [0, 1].includes(Log.daysFrom(entry.date, race.date)))
          .map((entry) => ({ date: entry.date, program: entry.program, race: race.program, eve: entry.date !== race.date })),
      );
    const sessions = days.flatMap((day) => day.sessions).filter(({ race }) => !race);
    const restDays = days.filter((day) => !day.sessions.length).length;
    return {
      from,
      programs,
      days,
      total: sessions.length,
      hard: sessions.filter(isHard).length,
      restDays,
      shared,
      legs,
      races,
      conflict: several && Boolean(shared.length || legs.length || races.length || !restDays),
    };
  }

  function analyzeItems(items, from) {
    const list = items.flatMap((item) => sessionsOf(item, { from, to: Log.addDaysISO(from, 7) }));
    return analyze(
      list,
      items.map(({ program }) => program),
      from,
    );
  }
  function week(from = todayISO()) {
    const { items, duplicates } = activeItems();
    return { ...analyzeItems(items, from), duplicates };
  }

  // ---- Autre répartition des jours ---------------------------------------------------
  // Deux semaines sont comparées. Les jours de repos choisis par le membre ne
  // sont jamais utilisés, et aucune séance à venir ne part dans le passé.
  const COSTS = { noRest: 15, race: 12, fort: 10, moyen: 4, legs: 2, leger: 1, change: 0.5 };
  function costOf(list, programs, today) {
    let cost = 0;
    [0, 7].forEach((offset) => {
      const from = Log.addDaysISO(today, offset);
      const result = analyze(list, programs, from);
      cost += result.restDays ? 0 : COSTS.noRest;
      cost += result.shared.reduce((sum, day) => sum + COSTS[day.level] * (day.programs.length - 1), 0);
      cost += result.legs.reduce((sum, dates) => sum + COSTS.legs * (dates.length - 2), 0);
      cost += result.races.length * COSTS.race;
    });
    return cost;
  }

  // Jours d'entraînement d'un programme pendant une semaine normale.
  const trainingDays = ({ choice, start }, rest = choice.rest) =>
    Rhythm.dates({ choice: { ...choice, rest }, start, weekIndex: 0, count: choice.sessions })
      .map(weekday)
      .sort((a, b) => a - b);
  const daysText = (days) => enumerate(days.map((day) => DAY_NAMES[day - 1]));

  // Répartitions possibles : l'actuelle, puis chaque choix de jours parmi ceux
  // que le membre laisse libres.
  function optionsFor(item, today, movable) {
    const range = { from: Log.addDaysISO(today, -7), to: Log.addDaysISO(today, 20) };
    const id = (entry) => `${entry.week}|${entry.day}`;
    const build = (rest) => {
      const all = sessionsOf(item, { ...range, rest });
      return { rest, all, list: all.filter(({ date }) => date >= today && Log.daysFrom(today, date) < 15) };
    };
    const now = { ...build(item.choice.rest), cost: 0, changed: false };
    const { chosen, sessions, rest } = item.choice;
    if (!movable || !chosen || !sessions) return [now];
    const current = trainingDays(item);
    const upcoming = now.list.filter(({ done, race }) => !done && !race).map(id);
    const free = [1, 2, 3, 4, 5, 6, 7].filter((day) => !rest.includes(day));
    const options = [now];
    const visit = (from, days) => {
      if (days.length === sessions) {
        const moved = days.filter((day) => !current.includes(day)).length;
        if (!moved) return;
        const option = build([1, 2, 3, 4, 5, 6, 7].filter((day) => !days.includes(day)));
        const ahead = new Set(option.all.filter(({ date }) => date >= today).map(id));
        if (!upcoming.every((session) => ahead.has(session))) return;
        options.push({ ...option, days, changed: true, cost: COSTS.change + moved / 10 });
        return;
      }
      for (let index = from; index < free.length; index += 1) visit(index + 1, [...days, free[index]]);
    };
    visit(0, []);
    return options;
  }

  // Meilleure répartition, en ne déplaçant que les programmes `movable`.
  // Renvoie { changes: [{ program, rest, before, after }], after } ou null.
  function arrange(items, movable = items) {
    if (items.length < 2) return null;
    const today = todayISO();
    const programs = items.map(({ program }) => program);
    const all = items.map((item) => optionsFor(item, today, movable.includes(item)));
    const picked = all.map((options) => options[0]);
    const total = () =>
      costOf(
        picked.flatMap(({ list }) => list),
        programs,
        today,
      ) + picked.reduce((sum, { cost }) => sum + cost, 0);
    const initial = total();
    let best = initial;
    // Deux programmes à la fois, jusqu'à ce que plus rien ne s'améliore : un
    // seul à la fois laisserait de côté de meilleures répartitions.
    const improvePair = (first, second) => {
      let pair = [picked[first], picked[second]];
      let improved = false;
      all[first].forEach((a) => {
        all[second].forEach((b) => {
          picked[first] = a;
          picked[second] = b;
          const cost = total();
          if (cost < best - 1e-6) {
            best = cost;
            pair = [a, b];
            improved = true;
          }
        });
      });
      [picked[first], picked[second]] = pair;
      return improved;
    };
    for (let improved = true; improved; ) {
      improved = false;
      for (let first = 0; first < all.length; first += 1) {
        for (let second = first + 1; second < all.length; second += 1) improved = improvePair(first, second) || improved;
      }
    }
    if (initial - best < 1) return null;
    const changes = picked.flatMap((option, index) =>
      option.changed ? [{ program: programs[index], rest: option.rest.join(""), before: trainingDays(items[index]), after: option.days }] : [],
    );
    const after = analyze(
      picked.flatMap(({ list }) => list),
      programs,
      Log.addDaysISO(today, 7),
    );
    return { changes, after };
  }
  const suggest = () => arrange(activeItems().items);

  // ---- Textes --------------------------------------------------------------------------
  const LEVEL_TEXT = {
    fort: "avec plusieurs grosses séances pour les jambes.",
    moyen: "avec plusieurs grosses séances.",
    leger: "dont une facile : laisse quelques heures entre les deux.",
  };
  const facts = ({ total, hard, restDays }) =>
    [plural(total, "séance"), `${hard} dure${hard > 1 ? "s" : ""}`, restDays ? `${plural(restDays, "jour")} sans séance` : "aucun jour sans séance"].join(" · ");

  function conflictTexts(result) {
    const texts = [];
    // Mêmes programmes et même niveau : une seule ligne pour tous les jours.
    const groups = new Map();
    result.shared.forEach(({ date, programs, level }) => {
      const key = `${programs.join("+")}|${level}`;
      if (!groups.has(key)) groups.set(key, { programs, level, dates: [] });
      groups.get(key).dates.push(date);
    });
    groups.forEach(({ programs, level, dates }) => {
      texts.push([capital(enumerate(dates.map(dayName))), ` : ${programs.map((program) => NAMES[program]).join(" + ")} le même jour, ${LEVEL_TEXT[level]}`]);
    });
    result.races.forEach(({ date, program, race, eve }) => {
      texts.push([capital(dayName(date)), ` : grosse séance ${NAMES[program]} ${eve ? "la veille de ton test ou de ta course" : "le jour de ton test ou de ta course"} (${NAMES[race]}). Décale-la ou passe-la.`]);
    });
    result.legs.forEach((dates) => {
      texts.push([`${capital(dayName(dates[0]))} à ${dayName(dates.at(-1))}`, ` : jambes très sollicitées ${dates.length} jours d'affilée.`]);
    });
    if (!result.restDays) texts.push(["Récupération", " : aucun jour sans séance sur ces 7 jours. Garde-en au moins un."]);
    return texts;
  }
  function conflictList(result) {
    const list = el("ul", "coach-box-list");
    conflictTexts(result).forEach(([title, text]) => {
      const item = el("li");
      item.append(el("strong", "", title), text);
      list.append(item);
    });
    return list;
  }
  function changeList(changes) {
    const list = el("ul", "coach-box-list");
    changes.forEach(({ program, before, after }) => {
      const item = el("li");
      item.append(el("strong", "", NAMES[program]), ` : ${daysText(after)} (au lieu de ${daysText(before)})`);
      list.append(item);
    });
    return list;
  }
  // Séances demandées face à celles prévues dans le profil.
  function profileText(total) {
    const { profile, saved } = window.LuxaAthleteProfile?.load() ?? {};
    return saved && total > profile.days ? `Ton profil prévoit ${plural(profile.days, "séance")} par semaine : tes programmes en demandent ${total}.` : "";
  }
  const isHeavy = ({ shared, restDays }) => !restDays || shared.some(({ level }) => level !== "leger");

  // ---- Encadré et semaine commune ---------------------------------------------------------
  const TITLE_ID = "program-load-title";
  function announce(message) {
    if (window.LuxaSessionTracker) window.LuxaSessionTracker.announce(message);
    else {
      const status = document.querySelector("[data-member-home-status]");
      if (status) status.textContent = message;
    }
    // L'encadré est reconstruit par luxafit:trainingchange.
    document.getElementById(TITLE_ID)?.focus();
  }

  // Tout ne rentre pas : ce qui est gardé, ce qui peut être allégé.
  function compromise(items, again) {
    const nodes = [];
    const dated = items.filter(({ end }) => end).sort((a, b) => a.end.localeCompare(b.end))[0];
    const others = items.filter((item) => item !== dated);
    nodes.push(
      el(
        "p",
        "",
        `Tout ne rentre pas${again ? ", même en changeant les jours" : ""} : tu ne peux pas progresser partout à la fois. ${
          dated ? `Conseil : garde ${NAMES[dated.program]} en entier, c'est ton objectif daté le plus proche, et allège le reste.` : "Conseil : choisis le programme qui compte le plus et allège les autres."
        } Les jours à deux séances, fais la plus importante en premier et laisse au moins 6 heures entre les deux. Si la fatigue dure, abandonne un programme ou refais-le avec moins de séances.`,
      ),
    );
    const actions = el("div", "struggle-box-actions");
    others.forEach(({ program, active, plan, current, weeks, fixed }) => {
      const next = current + 1;
      if (next >= weeks || fixed.includes(next)) return;
      const name = NAMES[program];
      if (Log.isLight(active, plan, next)) {
        actions.append(
          button("btn btn-outline", `Remettre ${name} à son volume normal`, () => {
            Log.restoreWeek(program, plan, next);
            announce(`${name} : semaine prochaine remise à son volume normal.`);
          }),
        );
      } else {
        actions.append(
          button("btn btn-outline", `Alléger ${name} la semaine prochaine`, () => {
            Log.lightenWeek(program, plan, next);
            announce(`${name} : semaine prochaine allégée, environ 25 % de volume en moins.`);
          }),
        );
      }
    });
    if (actions.childElementCount) nodes.push(actions);
    const both = ["running", "hyrox"].every((key) => items.some(({ program }) => program === key));
    if (both) {
      const line = el("p", "", "Course et HYROX se recoupent : un seul programme peut préparer les deux. ");
      line.append(link("Voir la formule HYROX à 2 séances par jour", "hyrox.html?formule=2#programme"));
      nodes.push(line);
    }
    return nodes;
  }

  function adviceNodes(items, result) {
    const nodes = [];
    if (!result.conflict) return nodes;
    nodes.push(conflictList(result));
    const proposal = arrange(items);
    if (proposal) {
      const actions = el("div", "struggle-box-actions");
      actions.append(
        button("btn btn-primary", "Appliquer cette répartition", () => {
          proposal.changes.forEach(({ program, rest }) => Log.updateSettings(program, { rest }));
          announce("Nouvelle répartition enregistrée : les dates des prochaines séances sont à jour.");
        }),
      );
      nodes.push(
        el("p", "", "Répartition proposée. Seuls les jours changent : ni le contenu des séances, ni tes séances validées, ni tes jours de repos."),
        changeList(proposal.changes),
        actions,
      );
    }
    const fixed = items.filter(({ choice }) => !choice.chosen || !choice.sessions).map(({ program }) => NAMES[program]);
    if (fixed.length) nodes.push(el("p", "", `${enumerate(fixed)} : programme validé avant le choix des jours de repos, ses jours ne peuvent pas être déplacés.`));
    if (isHeavy(proposal ? proposal.after : result)) nodes.push(...compromise(items, Boolean(proposal)));
    return nodes;
  }

  function duplicateNode(duplicates) {
    const names = enumerate(duplicates.map((program) => NAMES[program]));
    const line = el("p", "", `Ton programme HYROX à 2 séances par jour contient déjà la course et les stations : ${names} ${duplicates.length > 1 ? "ne sont pas comptés" : "n'est pas compté"} en plus. Garde l'un ou l'autre, tes séances validées restent dans ton historique. `);
    duplicates.forEach((program) => line.append(link(`Ouvrir ${NAMES[program]}`, `${PAGES[program]}#programme`), " "));
    return line;
  }

  const heading = (level, className) => {
    const title = el(level, className, "Mes programmes ensemble");
    title.id = TITLE_ID;
    title.tabIndex = -1;
    return title;
  };

  // Page d'un programme (LuxaProgramCoach.render) : null si tout va bien.
  function box() {
    const { items, duplicates } = activeItems();
    const result = analyzeItems(items, todayISO());
    if (!result.conflict && !duplicates.length) return null;
    const node = el("section", "coach-box is-regularite");
    node.setAttribute("aria-labelledby", TITLE_ID);
    node.append(heading("h3", "coach-box-title"));
    if (duplicates.length) node.append(duplicateNode(duplicates));
    if (result.conflict) node.append(el("p", "coach-box-facts", `7 prochains jours : ${facts(result)}`), ...adviceNodes(items, result));
    return node;
  }

  function calendar(result) {
    const list = el("ol", "load-week");
    result.days.forEach(({ date, sessions }, index) => {
      const item = el("li", `load-day${index === 0 ? " is-today" : ""}`);
      item.append(el("p", "load-day-name", index === 0 ? "Aujourd'hui" : `${capital(dayName(date))} ${Number(date.slice(8))}`));
      if (!sessions.length) item.append(el("p", "load-day-rest", "Repos"));
      sessions.forEach(({ program, load, done, race }) => {
        const line = el("p", `load-session${isHard({ load }) ? " is-hard" : ""}${done ? " is-done" : ""}`);
        line.append(el("strong", "", NAMES[program]), el("span", "", race ? "Jour de course" : done ? "Enregistrée" : LOAD_LABELS[load]));
        item.append(line);
      });
      list.append(item);
    });
    return list;
  }

  // Accueil membre : semaine commune, dès que deux programmes sont validés.
  function renderWeek(root) {
    const { items, duplicates } = activeItems();
    root.hidden = items.length + duplicates.length < 2;
    root.replaceChildren();
    if (root.hidden) return;
    const result = analyzeItems(items, todayISO());
    root.append(heading("h2", "load-title"), el("p", "load-facts", `7 prochains jours : ${facts(result)}`), calendar(result));
    const note = profileText(result.total);
    if (note) root.append(el("p", "field-hint", note));
    const advice = [...(duplicates.length ? [duplicateNode(duplicates)] : []), ...adviceNodes(items, result)];
    if (advice.length) {
      const node = el("div", "coach-box is-regularite");
      node.append(...advice);
      root.append(node);
    }
  }

  // ---- Avant la validation d'un programme ------------------------------------------------------
  // `settings` : réponses du questionnaire ; `proceed(réponses)` enregistre le
  // programme. Sans conflit, il est appelé aussitôt. Sinon le membre choisit,
  // avant tout enregistrement.
  function check({ program, settings, trigger }, proceed) {
    const { items } = activeItems();
    const added = candidate(program, settings);
    const all = [...items, added];
    const result = analyzeItems(all, todayISO());
    if (!items.length || !result.conflict) {
      proceed({});
      return;
    }
    const proposal = arrange(all, [added]);
    const dialog = el("dialog", "load-dialog");
    const title = el("h2", "load-dialog-title", "Ta semaine serait chargée");
    title.id = "load-dialog-title";
    dialog.setAttribute("aria-labelledby", title.id);
    const body = el("div", "load-dialog-body");
    body.append(el("p", "coach-box-facts", `Avec ${NAMES[program]}, tes 7 prochains jours : ${facts(result)}.`), conflictList(result));
    const note = profileText(result.total);
    if (note) body.append(el("p", "", note));
    if (proposal) {
      body.append(el("p", "", "Répartition proposée, sans toucher à tes autres programmes :"), changeList(proposal.changes));
      if (isHeavy(proposal.after)) body.append(el("p", "", "Des séances resteront le même jour : choisis moins de séances pour mieux récupérer."));
    } else {
      body.append(el("p", "", "Aucune autre répartition ne règle ces conflits : choisis moins de séances, ou garde-les en connaissance de cause."));
    }
    const close = (answer) => {
      dialog.close();
      dialog.remove();
      if (answer) proceed(answer);
      else trigger?.focus();
    };
    const actions = el("div", "load-dialog-actions");
    if (proposal) actions.append(button("btn btn-primary", "Valider avec cette répartition", () => close({ rest: proposal.changes[0].rest })));
    actions.append(
      button("btn btn-outline", "Modifier mes choix", () => close(null)),
      button("btn btn-outline", "Valider quand même", () => close({})),
    );
    dialog.append(title, body, actions);
    dialog.addEventListener("cancel", (event) => {
      event.preventDefault();
      close(null);
    });
    document.body.append(dialog);
    dialog.showModal();
    // Texte plus haut que l'écran : il défile aussi au clavier.
    if (body.scrollHeight > body.clientHeight) body.tabIndex = 0;
  }

  window.LuxaProgramLoad = Object.freeze({ entries, plannedCounts, week, suggest, box, renderWeek, check });
})();
