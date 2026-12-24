// Accueil membre (index.html, section #mon-espace) : l'univers du membre
// connecté, sans rien de l'auteur. Salutation, objectif daté le plus proche,
// rangs (rendus par performance.js dans [data-member-ranks]) et programmes
// validés avec l'accès à la prochaine séance.
// Chaque programme d'entraînement affiche ses statistiques, le bilan de la
// semaine (js/program-coach.js), une prévision et ses courbes
// (js/training-charts.js).
// Aucune donnée propre : tout vient de LuxaAccount, LuxaGoals, LuxaTrainingLog
// et luxaFitPerformance, les mêmes sources que le Dashboard et les programmes.
(() => {
  const section = document.querySelector("#mon-espace");
  if (!section) return;
  const Goals = window.LuxaGoals;
  const Log = window.LuxaTrainingLog;
  const Coach = window.LuxaProgramCoach;
  if (!Goals || !Log || !Coach) throw new Error("L'accueil membre nécessite js/training-goals.js, js/training-log.js et js/program-coach.js.");

  const DAY = 86400000;
  // Programme -> nom, page et type d'objectif daté associé.
  const PROGRAMS = [
    { key: "physique", name: "Musculation", page: "physique.html", goal: null, text: "Hypertrophie et force" },
    { key: "sbd", name: "Force SBD", page: "force.html", goal: "sbd", text: "Squat, développé, soulevé" },
    { key: "running", name: "Course à pied", page: "course.html", goal: "running", text: "Du 5 km au marathon" },
    { key: "hyrox", name: "HYROX", page: "hyrox.html", goal: "hyrox", text: "Course hybride" },
    { key: "hybrid", name: "HYROX", page: "hyrox.html?formule=2", goal: "hybrid", text: "Course le matin, salle le soir" },
    { key: "nutrition", name: "Nutrition", page: "nutrition.html", goal: null, text: "Plan alimentaire" },
    { key: "mentalite", name: "Mentalité", page: "mentalite.html", goal: null, text: "Objectifs, sommeil, stress" },
  ];
  const GOAL_NAMES = { sbd: "Force SBD", running: "Course à pied", hyrox: "HYROX", hybrid: "HYROX" };
  // Sans programme validé : les trois piliers (refonte, R-B), vers « Mes programmes ».
  const PILLAR_CARDS = [
    { name: "Entraînement", text: "Musculation, force, course à pied ou HYROX.", href: "programmes.html#entrainement" },
    { name: "Nutrition", text: "Sèche, maintien calorique ou prise de masse.", href: "programmes.html#nutrition" },
    { name: "Mentalité", text: "Bientôt disponible.", href: null },
  ];
  const VERDICT_LABELS = { reussie: "Séance réussie", partielle: "Séance partielle", ratee: "Séance ratée", absente: "Non effectuée" };

  const title = section.querySelector("#member-home-title");
  const goalBody = section.querySelector("[data-member-goal]");
  const programsBody = section.querySelector("[data-member-programs]");
  const weekBody = section.querySelector("[data-member-week]");
  const loadBody = section.querySelector("[data-member-load]");
  const status = section.querySelector("[data-member-home-status]");

  const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  };
  const link = (className, text, href) => {
    const node = el("a", className, text);
    node.href = href;
    return node;
  };

  // ---- Dates (jour local) ------------------------------------------------------
  const startOfToday = () => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), now.getDate());
  };
  const localDate = (iso) => Goals.parseISODate(iso);
  const daysBetween = (from, to) => Math.round((to - from) / DAY);
  function mondayOfThisWeek() {
    const today = startOfToday();
    return new Date(today.getFullYear(), today.getMonth(), today.getDate() - ((today.getDay() + 6) % 7));
  }
  const countdown = (days) => (days > 0 ? `J−${days}` : "Jour J");

  // Objectif daté encore à venir (date ≥ aujourd'hui), ou null.
  function upcoming(goal) {
    const date = goal ? localDate(goal.date) : null;
    if (!date) return null;
    const days = daysBetween(startOfToday(), date);
    return days >= 0 ? days : null;
  }

  function records() {
    return window.luxaFitPerformance?.getPerformance?.() ?? null;
  }

  // ---- Salutation ----------------------------------------------------------------
  function renderGreeting() {
    if (!title) return;
    const state = window.LuxaAccount?.getState?.();
    const email = state?.user?.email || "";
    const name = (state?.displayName || email.split("@")[0] || "").trim();
    title.replaceChildren("Bonjour");
    if (name) title.append(", ", el("em", "", `${name}.`));
    else title.append(".");
  }

  // ---- Objectif daté --------------------------------------------------------------
  function describeGoal(kind, goal) {
    if (kind === "sbd") {
      return Object.entries(Goals.LIFTS)
        .filter(([lift]) => goal[lift])
        .map(([lift, label]) => `${label} ${new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 1 }).format(goal[lift])} kg`)
        .join(" · ");
    }
    if (kind === "running") return `${Goals.RUN_DISTANCES[goal.distance].label} en ${Goals.formatClock(goal.time)}`;
    if (kind === "hyrox") return `HYROX en ${Goals.formatClock(goal.time)}`;
    if (kind === "hybrid") {
      return `HYROX en ${Goals.formatClock(goal.hyroxTime)} · ${Goals.RUN_DISTANCES[goal.distance].label} en ${Goals.formatClock(goal.runTime)}`;
    }
    return "";
  }

  // Programme d'entraînement en cours : seul son objectif compte, comme dans
  // Progression. L'objectif d'une autre discipline reste enregistré.
  function nearestGoal() {
    const all = Goals.loadAll();
    const training = PROGRAMS.filter(({ key }) => !["nutrition", "mentalite"].includes(key) && Log.activeProgram(key));
    let best = null;
    Object.keys(GOAL_NAMES).forEach((kind) => {
      if (training.length && !training.some((program) => program.goal === kind)) return;
      const goal = all[kind];
      const days = upcoming(goal);
      if (days === null) return;
      if (!best || days < best.days) best = { kind, goal, days };
    });
    return best;
  }

  // Objectif déjà porté par la carte de son programme en cours.
  function isOnCard(kind) {
    const place = PROGRAMS.some(({ key, goal }) => goal === kind && Log.activeProgram(key)) ? Coach.position(kind) : null;
    return Boolean(place && !place.finished && place.end);
  }

  function verdictLine(assessment) {
    const verdict = el("p", "member-home-verdict");
    verdict.append("Faisabilité : ");
    if (assessment) verdict.append(el("span", `goal-badge is-${assessment.verdict}`, assessment.label));
    else verdict.append("—");
    return verdict;
  }

  function renderGoal() {
    if (!goalBody) return;
    const nearest = nearestGoal();
    goalBody.closest(".member-home-goal").hidden = Boolean(nearest && isOnCard(nearest.kind));
    if (!nearest) {
      goalBody.replaceChildren(
        el("p", "member-home-empty", "Aucun objectif daté"),
        el("p", "field-hint", "Une barre, un chrono ou une course à une date : tu le fixes en créant ton programme, qui s'organise jusque-là."),
        link("text-link", "Fixer un objectif", "programmes.html"),
      );
      return;
    }
    const { kind, goal, days } = nearest;
    let assessment = null;
    try {
      assessment = Goals.assess(kind, goal, records());
    } catch (error) {
      // Analyse impossible : l'objectif reste affiché, sans verdict.
      console.warn("Analyse de l'objectif impossible.", error);
    }
    const head = el("div", "coach-report-head");
    head.append(el("span", "member-home-countdown", countdown(days)), el("span", "coach-countdown", Goals.formatDate(goal.date)));
    const nodes = [el("p", "member-home-goal-name", GOAL_NAMES[kind]), el("p", "member-home-goal-target", describeGoal(kind, goal)), head, verdictLine(assessment)];
    if (!assessment) nodes.push(link("text-link", "Renseigner mes performances", "dashboard.html#saisie"));
    else nodes.push(link("text-link", "Voir l'analyse", "historique.html#ameliorer"));
    goalBody.replaceChildren(...nodes);
  }

  // ---- Ma semaine -------------------------------------------------------------------------
  // Du lundi au dimanche, tous programmes d'entraînement confondus : séances
  // faites, non faites et prévues. Le calendrier vient de js/program-load.js.
  // Une case par séance : la course en bleu, la salle et le HYROX en jaune.
  const DAY_STATES = { done: "Faite", missed: "Non faite", planned: "Prévue", rest: "Repos" };
  const GYM_NAMES = { physique: "Musculation", sbd: "Force" };
  const kindOf = ({ program, run }) => (run ? "Course" : (GYM_NAMES[program] ?? "HYROX"));
  // Séance du journal hors calendrier : ses exercices disent si c'est une course.
  const isRunSession = ({ program, items }) => program === "running" || (items.length > 0 && items.every(({ kind }) => kind === "run"));
  function weekOf(date) {
    const day = new Date(date.getFullYear(), date.getMonth(), date.getDate());
    return Math.floor(daysBetween(mondayOfThisWeek(), day) / 7);
  }
  // [{ date, sessions: [{ kind, run, state }] }] : une séance prévue compte à sa date prévue, même faite
  // un autre jour ; une séance hors calendrier compte le jour où elle est faite.
  function weekDays(performed) {
    const monday = isoDay(mondayOfThisWeek());
    const today = isoDay(new Date());
    const keyOf = ({ program, week, day }) => `${program}|${week}|${day}`;
    const places = new Map(PROGRAMS.map(({ key }) => [key, Coach.position(key)]));
    const current = performed.filter((session) => places.get(session.program)?.plan === session.plan);
    const done = new Set(current.map(keyOf));
    const entries = window.LuxaProgramLoad.entries({ from: monday, to: Log.addDaysISO(monday, 6) })
      .filter((entry) => !entry.race)
      .map((entry) => ({ date: entry.date, kind: kindOf(entry), run: entry.run, key: keyOf(entry), done: done.has(keyOf(entry)), since: places.get(entry.program).active.since }))
      // Programme validé en cours de semaine : rien n'est « non fait » avant.
      .filter((entry) => entry.done || entry.date >= entry.since);
    const planned = new Set(entries.map(({ key }) => key));
    const extra = performed
      .filter((session) => !(current.includes(session) && planned.has(keyOf(session))))
      .map((session) => ({ session, run: isRunSession(session) }))
      .map(({ session, run }) => ({ date: isoDay(new Date(session.date)), kind: kindOf({ program: session.program, run }), run, done: true }));
    const all = [...entries, ...extra];
    return [0, 1, 2, 3, 4, 5, 6].map((offset) => {
      const date = Log.addDaysISO(monday, offset);
      const sessions = all
        .filter((entry) => entry.date === date)
        .map((entry) => ({ ...entry, state: entry.done ? "done" : date < today ? "missed" : "planned" }))
        // La course en premier, comme dans le programme.
        .sort((a, b) => Number(b.run) - Number(a.run));
      return { date, sessions, isToday: date === today };
    });
  }
  function renderWeek() {
    if (!weekBody) return;
    const performed = Log.list()
      .filter(Log.isPerformed)
      .filter((session) => session.program !== "nutrition" && session.program !== "mentalite" && !Number.isNaN(new Date(session.date).getTime()));
    const days = weekDays(performed);
    const total = days.reduce((sum, { sessions }) => sum + sessions.length, 0);
    weekBody.hidden = !performed.length && !total;
    if (weekBody.hidden) return;
    const weeks = new Set(performed.map((session) => weekOf(new Date(session.date))));
    // La semaine en cours compte dès qu'elle a une séance ; sinon, la série
    // part de la semaine dernière (elle n'est pas rompue en milieu de semaine).
    let streak = 0;
    for (let week = weeks.has(0) ? 0 : -1; weeks.has(week); week -= 1) streak += 1;
    weekBody.querySelector("[data-member-week-streak]").textContent = streak ? `${plural(streak, "semaine")} d'affilée` : "";
    weekBody.querySelector("[data-member-week-days]").replaceChildren(
      ...days.map(({ date, sessions, isToday }) => {
        const day = localDate(date);
        const item = el("li", "member-week-day");
        if (isToday) item.setAttribute("aria-current", "date");
        const name = el("span", "", day.toLocaleDateString("fr-FR", { weekday: "narrow" }).toUpperCase());
        const marks = (sessions.length ? sessions : [{ state: "rest" }]).map(({ state, run }) => el("span", `member-week-mark is-${state}${run ? " is-run" : ""}`, state === "done" ? "✓" : ""));
        [name, ...marks].forEach((node) => node.setAttribute("aria-hidden", "true"));
        const text = sessions.map(({ state, kind }) => `${DAY_STATES[state].toLowerCase()} (${kind})`).join(", ") || DAY_STATES.rest.toLowerCase();
        item.append(name, ...marks, el("span", "visually-hidden", `${day.toLocaleDateString("fr-FR", { weekday: "long", day: "numeric" })} : ${text}`));
        return item;
      }),
    );
    const done = days.reduce((sum, { sessions }) => sum + sessions.filter((entry) => entry.done).length, 0);
    const summary = weekBody.querySelector("[data-member-week-summary]");
    summary.replaceChildren(el("strong", "", `${plural(done, "séance")} faite${done > 1 ? "s" : ""}${total > done ? ` sur ${total}` : ""}`));
    const all = days.flatMap(({ sessions }) => sessions);
    new Map(all.map(({ kind, run }) => [kind, run])).forEach((run, kind) => summary.append(el("span", `member-week-legend${run ? " is-run" : ""}`, kind)));
    ["missed", "planned"].filter((state) => all.some((session) => session.state === state)).forEach((state) => summary.append(el("span", `member-week-legend is-${state}`, DAY_STATES[state])));
  }

  let uid = 0;
  // Avancement d'un plan daté : part du temps écoulée entre le départ et la date.
  function planProgress(goal) {
    const start = goal ? localDate(goal.start) : null;
    const end = goal ? localDate(goal.date) : null;
    if (!start || !end || end <= start) return null;
    const ratio = Math.max(0, Math.min(1, daysBetween(start, startOfToday()) / daysBetween(start, end)));
    const row = el("div", "coach-progress member-program-progress");
    const label = el("span", "coach-progress-label", "Avancement du plan");
    uid += 1;
    label.id = `member-program-progress-${uid}`;
    const bar = document.createElement("progress");
    bar.max = 100;
    bar.value = Math.round(ratio * 100);
    bar.setAttribute("aria-labelledby", label.id);
    bar.textContent = `${bar.value} %`;
    row.append(label, bar, el("span", "coach-progress-detail", `${bar.value} %`));
    return row;
  }

  // ---- Nutrition ------------------------------------------------------------------------
  const fmtKg = (kg) => Number(kg).toLocaleString("fr-FR", { maximumFractionDigits: 1 });
  const isoDay = (date) =>
    `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;

  // Profil réellement enregistré (âge du jour) : jamais les valeurs par défaut.
  function savedProfile() {
    const { profile, saved } = window.LuxaAthleteProfile?.load() ?? {};
    return saved ? profile : null;
  }

  // Raison de n'afficher aucun chiffre de nutrition (LuxaNutritionScience.blocked).
  function nutritionBlocked() {
    const Science = window.LuxaNutritionScience;
    const profile = savedProfile();
    if (!Science || !profile) return null;
    return Science.blocked(profile, Science.currentWeight(profile, window.LuxaNutrition?.load().weighIns, isoDay(new Date())));
  }

  // Lignes propres au programme Nutrition : cible du jour et dernière pesée.
  function nutritionLines(active) {
    const Nutrition = window.LuxaNutrition;
    const Science = window.LuxaNutritionScience;
    let weighIns = [];
    let result = null;
    const blocked = nutritionBlocked();
    // Avant 18 ans : ni calories ni poids.
    if (blocked === "mineur") return [el("p", "member-program-count", "Conseils généraux pour bien manger")];
    try {
      weighIns = Nutrition ? Nutrition.load().weighIns || [] : [];
      const profile = savedProfile();
      if (Science && profile) {
        result = Science.targets({ profile, weighIns, settings: active.settings, since: active.since, today: isoDay(new Date()) });
      }
    } catch {
      result = null;
    }
    const sorted = weighIns.filter((entry) => entry && entry.date).sort((a, b) => a.date.localeCompare(b.date));
    const lastWeigh = sorted[sorted.length - 1] || null;
    const kcalLine = el("p", "member-program-count");
    if (result && Number.isFinite(result.kcal)) {
      kcalLine.textContent = `${Math.round(result.kcal).toLocaleString("fr-FR")} kcal aujourd'hui`;
    } else {
      kcalLine.append("— ", link("text-link", blocked ? "Vérifier mon poids et ma taille" : "Compléter mon profil", "dashboard.html#profil"));
    }
    const weighLine = el("p", "member-program-last", `Dernière pesée : ${lastWeigh ? `${fmtKg(lastWeigh.kg)} kg` : "—"}`);
    return [kcalLine, weighLine];
  }

  // Lignes propres au programme Mentalité : thème de la semaine et semaines validées.
  function mindsetLines(active, week, sessions) {
    const Mindset = window.LuxaMindset;
    const order = Mindset ? Mindset.order(active.settings && active.settings.priority) : [];
    const module = Mindset && week <= order.length ? Mindset.MODULES[order[week - 1]] : null;
    const theme = el("p", "member-program-count", module ? `Cette semaine : ${module.title}` : "Programme terminé");
    const done = new Set(sessions.filter(Log.isPerformed).map((session) => session.week)).size;
    const total = Mindset ? Mindset.WEEKS : order.length;
    const doneLine = el("p", "member-program-last", `${done} semaine${done > 1 ? "s" : ""} validée${done > 1 ? "s" : ""} sur ${total}`);
    return [theme, doneLine];
  }

  // ---- Statistiques et prévision d'un programme d'entraînement ------------------------
  const percent = (value) => `${Math.round(value * 100)} %`;
  const plural = (count, word) => `${count} ${word}${count > 1 ? "s" : ""}`;

  // Chiffres du plan en cours (régularité : js/training-charts.js).
  function planFigures(program, place) {
    const all = Log.list(program, place.plan).filter((session) => !Log.isRaceDay(session));
    const sessions = all.filter(Log.isPerformed);
    const { counts, past, plannedPast, adherence } = window.LuxaTrainingCharts.regularity(program, place);
    const total = counts.reduce((sum, count) => sum + count, 0);
    return {
      ...Coach.summarize(all, total),
      week: sessions.filter((session) => session.week === place.current).length,
      weekPlanned: counts[place.current],
      adherence,
      // Séances en fin de plan si la régularité reste la même.
      expected: adherence === null ? null : Math.round(past + (total - plannedPast) * adherence),
    };
  }

  function statTiles(figures) {
    const list = el("dl", "coach-stat-grid member-program-stats");
    [
      ["Semaine en cours", `${figures.week} / ${figures.weekPlanned}`, "séances"],
      ["Régularité", figures.adherence === null ? "—" : percent(figures.adherence), figures.adherence === null ? "dès la semaine 2" : "des séances prévues"],
      ["Objectifs atteints", figures.success === null ? "—" : percent(figures.success), "sur ce plan"],
      ["Effort moyen", Coach.effortText(figures) ?? "—", figures.felt ? `sur ${plural(figures.felt, "séance")}` : "à noter après la séance"],
    ].forEach(([term, value, note]) => {
      const tile = el("div", "coach-stat");
      const data = el("dd", "", value);
      data.append(el("small", "", note));
      tile.append(el("dt", "", term), data);
      list.append(tile);
    });
    return list;
  }

  // Prévision à la date visée (LuxaTrainingCharts.projected), la même que sur
  // la page Progression.
  function forecastRows(kind, goal, adherence) {
    let assessment = null;
    try {
      assessment = Goals.assess(kind, goal, records());
    } catch (error) {
      console.warn("Prévision impossible.", error);
    }
    if (!assessment) return null;
    return { assessment, rows: rowsOf(kind, goal, assessment, adherence) };
  }

  function rowsOf(kind, goal, assessment, adherence) {
    const at = (part, distance) => window.LuxaTrainingCharts.projected(kind, part, adherence, distance);
    const kilos = (value) => `${fmtKg(Math.round(value * 2) / 2)} kg`;
    const runName = (distance) => Goals.RUN_DISTANCES[distance].name.replace(/^./, (letter) => letter.toUpperCase());
    const timed = (label, part, distance = null) => ({
      label,
      now: Goals.formatClock(part.current),
      then: Goals.formatClock(at(part, distance)),
      goal: Goals.formatClock(part.target),
      reached: at(part, distance) <= part.target,
    });
    if (kind === "sbd") {
      return assessment.lifts.map((lift) => ({ label: lift.label, now: kilos(lift.current), then: kilos(at(lift)), goal: kilos(lift.target), reached: at(lift) >= lift.target }));
    }
    if (kind === "hybrid") return [timed("HYROX", assessment.hyrox), timed(runName(goal.distance), assessment.running, goal.distance)];
    return [kind === "running" ? timed(runName(goal.distance), assessment, goal.distance) : timed("HYROX", assessment)];
  }

  function forecast(program, place, figures, goals) {
    const box = el("section", "member-program-block");
    const heading = el("h4", "", "Prévision");
    heading.id = `member-forecast-${program.key}`;
    box.setAttribute("aria-labelledby", heading.id);
    box.append(heading);
    const goal = place.end && program.goal ? goals[program.goal] : null;
    const { assessment, rows } = (goal && forecastRows(program.goal, goal, figures.adherence)) || {};
    if (rows) {
      const list = el("ul", "member-forecast");
      rows.forEach((row) => {
        const item = el("li");
        item.append(
          el("span", "member-forecast-label", row.label),
          el("span", "member-forecast-value", `${row.now} → ${row.then}`),
          el("span", `member-forecast-goal${row.reached ? " is-reached" : ""}`, `Objectif ${row.goal}${row.reached ? " : en bonne voie" : " : encore un écart"}`),
        );
        list.append(item);
      });
      box.append(el("p", "field-hint", `Ton niveau aujourd'hui → ton niveau estimé le ${Goals.formatDate(goal.date)}.`), list, verdictLine(assessment), link("text-link", "Voir l'analyse", "historique.html#ameliorer"));
    } else if (goal) {
      const missing = el("p", "field-hint", "Il manque des performances pour estimer ton niveau à la date visée. ");
      missing.append(link("text-link", "Compléter mes performances", "dashboard.html#saisie"));
      box.append(missing);
    }
    const unit = place.end ? "plan" : "bloc";
    box.append(
      el(
        "p",
        "",
        figures.expected === null
          ? `${plural(figures.planned, "séance")} prévues sur ce ${unit}. La prévision tient compte de ta régularité à partir de la semaine 2.`
          : `À ton rythme actuel, tu auras fait environ ${figures.expected} séances sur ${figures.planned} à la fin du ${unit}.`,
      ),
    );
    if (rows) box.append(el("p", "field-hint", "C'est une estimation, pas une garantie : elle dépend de ton niveau, du temps restant et de ta régularité."));
    return box;
  }

  // Bloc replié ; il reste ouvert quand la page se met à jour.
  const opened = new Set();
  function foldable(key, name, nodes) {
    const details = el("details", "program-more member-program-more");
    details.open = opened.has(key);
    const summary = el("summary", "program-more-summary", name);
    details.append(summary, ...nodes);
    // Au clic : « toggle » arrive trop tard si la page se recalcule aussitôt.
    summary.addEventListener("click", () => {
      if (details.open) opened.delete(key);
      else opened.add(key);
    });
    return details;
  }

  // Bilan, prévision et courbes, repliés. Le calendrier du plan est écrit
  // par la page du programme : sans lui (programme jamais ouvert sur cet
  // appareil), on invite à l'ouvrir.
  function trainingBlocks(program, goals) {
    const place = Coach.position(program.key);
    if (!place) return [el("p", "field-hint", "Ouvre ton programme une fois sur cet appareil : tes statistiques, ta prévision et le bilan de la semaine s'afficheront ici.")];
    const figures = planFigures(program.key, place);
    const feedback = Coach.feedback(program.key, "h4");
    const nodes = [];
    // Fatigue ou douleur signalée : le bilan reste visible.
    const isUrgent = feedback?.classList.contains("is-alleger");
    if (isUrgent) nodes.push(feedback);
    if (place.finished) nodes.push(el("p", "", "Ton plan est terminé. Enregistre ton résultat dans Mes données, puis crée ton prochain programme."));
    const report = [statTiles(figures)];
    if (feedback && !isUrgent) report.push(feedback);
    if (!place.finished) report.push(forecast(program, place, figures, goals));
    nodes.push(foldable(`${program.key}-bilan`, place.finished ? "Mon bilan" : "Bilan et prévision", report));
    const charts = window.LuxaTrainingCharts?.grid(program.key);
    if (charts) nodes.push(foldable(`${program.key}-courbes`, "Mes courbes", [charts]));
    return nodes;
  }

  // ---- Programmes validés ------------------------------------------------------------
  function programCard(program, active, goals) {
    const since = localDate(active.since) || startOfToday();
    const week = Math.max(0, Math.floor(daysBetween(since, startOfToday()) / 7)) + 1;
    const isNutrition = program.key === "nutrition";
    const isMindset = program.key === "mentalite";
    const monday = mondayOfThisWeek();
    const sessions = Log.list(program.key)
      .filter((session) => new Date(session.date) >= since)
      .sort((a, b) => a.date.localeCompare(b.date));
    const thisWeek = sessions.filter((session) => Log.isPerformed(session) && new Date(session.date) >= monday).length;
    const last = sessions[sessions.length - 1] || null;

    const card = el("article", "dashboard-form coach-card member-program");
    card.dataset.memberProgram = program.key;
    const heading = el("h3", "", program.name);
    heading.id = `member-program-${program.key}`;
    card.setAttribute("aria-labelledby", heading.id);
    const head = el("div", "coach-report-head");
    const isTraining = !isNutrition && !isMindset;
    const place = isTraining ? Coach.position(program.key) : null;
    if (isTraining) card.classList.add("is-training");
    head.append(el("span", "member-program-week", place ? `Semaine ${place.current + 1} sur ${place.weeks}` : `Semaine ${week}`));
    const days = program.goal ? upcoming(goals[program.goal]) : null;
    if (days !== null) head.append(el("span", "member-home-countdown", countdown(days)));
    if (days !== null && isOnCard(program.goal)) head.append(el("span", "member-program-goal", describeGoal(program.goal, goals[program.goal])));

    const count = el(
      "p",
      "member-program-count",
      `${thisWeek} séance${thisWeek > 1 ? "s" : ""} validée${thisWeek > 1 ? "s" : ""} cette semaine`,
    );
    const lastLine = el("p", "member-program-last");
    lastLine.append("Dernière séance : ");
    if (last) {
      const verdict = Log.sessionVerdict(last);
      lastLine.append(el("span", `member-program-verdict is-${verdict}`, VERDICT_LABELS[verdict]));
    } else {
      lastLine.append("—");
    }
    const actions = el("div", "coach-actions");
    const nutritionLabel = isNutrition && nutritionBlocked() === "mineur" ? "Voir mes conseils " : "Voir mon menu du jour ";
    const next = link("btn btn-primary", isNutrition ? nutritionLabel : isMindset ? "Voir ma semaine " : "Voir ma prochaine séance ", `${program.page}#programme`);
    next.append(el("span", "link-arrow", "↗︎"));
    next.lastChild.setAttribute("aria-hidden", "true");
    actions.append(next);
    const body = isNutrition ? nutritionLines(active) : isMindset ? mindsetLines(active, week, sessions) : place ? [lastLine] : [count, lastLine];
    const progress = program.goal ? planProgress(goals[program.goal]) : null;
    if (progress) body.unshift(progress);
    // L'action d'abord, les statistiques ensuite.
    card.append(el("p", "eyebrow", "Programme en cours"), heading, head, ...body, actions);
    if (isTraining) card.append(...trainingBlocks(program, goals));
    return card;
  }

  function renderPrograms() {
    if (!programsBody) return;
    const goals = Goals.loadAll();
    const active = PROGRAMS.map((program) => ({ program, active: Log.activeProgram(program.key) })).filter(
      (entry) => entry.active,
    );
    if (active.length) {
      const grid = el("div", "member-home-grid member-program-grid");
      active.forEach(({ program, active: current }) => grid.append(programCard(program, current, goals)));
      programsBody.replaceChildren(grid);
      return;
    }
    const intro = el("div", "member-home-choose");
    intro.append(
      el("p", "member-home-empty", "Choisis ton programme"),
      el("p", "field-hint", "Aucun programme validé pour l'instant. Choisis un pilier, puis ton programme : un à la fois par pilier."),
    );
    const grid = el("nav", "program-grid member-home-choices");
    grid.setAttribute("aria-label", "Choisir un programme");
    PILLAR_CARDS.forEach(({ name, text, href }) => {
      // Pilier sans programme ouvert : carte sans lien.
      const card = href ? link("program-card", undefined, href) : el("div", "program-card is-soon");
      card.append(el("h3", "", name), el("p", "", text));
      if (href) {
        const go = el("span", "program-card-link", "Voir les programmes ");
        const arrow = el("span", "", "→");
        arrow.setAttribute("aria-hidden", "true");
        go.append(arrow);
        card.append(go);
      }
      grid.append(card);
    });
    programsBody.replaceChildren(intro, grid);
  }

  // ---- Rendu -------------------------------------------------------------------------
  function render(announce) {
    renderGreeting();
    renderWeek();
    if (loadBody) window.LuxaProgramLoad.renderWeek(loadBody);
    renderGoal();
    renderPrograms();
    if (status && announce) status.textContent = "Ton espace est à jour.";
  }

  // Programme arrivé au bout (date de fin) : clôturé avant l'affichage.
  Log.settle();
  render(false);
  window.addEventListener("luxafit:accountchange", () => render(false));
  ["luxafit:goalchange", "luxafit:trainingchange", "luxafit:performancechange", "luxafit:profilechange", "luxafit:nutritionchange"].forEach((name) =>
    window.addEventListener(name, () => render(true)),
  );
  // Données distantes ou autre onglet (key: null : tout a changé).
  window.addEventListener("storage", () => render(false));
})();
