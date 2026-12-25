// Progression · « Mon objectif ».
// Objectif daté du programme en cours (SBD, course, HYROX), analyse de
// faisabilité, progression, et statistiques des séances validées.
// Aucune donnée propre : tout vient de LuxaGoals, LuxaTrainingLog et des
// performances du Dashboard, les mêmes sources que les pages de programme.
(() => {
  const Goals = window.LuxaGoals;
  const Log = window.LuxaTrainingLog;
  const section = document.querySelector("[data-coach]");
  if (!Goals || !Log) throw new Error("Le centre de pilotage nécessite js/training-goals.js et js/training-log.js.");

  if (!section) return;

  const KINDS = ["sbd", "running", "hyrox", "hybrid"];
  const PROGRAM_LABELS = { physique: "Musculation", sbd: "Force SBD", running: "Course à pied", hyrox: "HYROX", hybrid: "HYROX · 2 séances par jour", nutrition: "Nutrition" };
  const PROGRAM_PAGES = { sbd: "force.html#programme", running: "course.html#programme", hyrox: "hyrox.html#programme", hybrid: "hyrox.html?formule=2#programme" };

  const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  };
  const formatKg = (value) => `${new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 1 }).format(value)} kg`;
  const percent = (value) => `${Math.round(value * 100)} %`;

  // Séances effectuées d'un groupe, en signalant celles qui ne l'ont pas été.
  const sessionCount = (count) => `${count} séance${count > 1 ? "s" : ""} validée${count > 1 ? "s" : ""}`;
  const skippedCount = (count) => `${count} séance${count > 1 ? "s" : ""} non effectuée${count > 1 ? "s" : ""}`;
  function sessionParts(all) {
    const sessions = all.filter(Log.isPerformed);
    const items = sessions.flatMap(Log.goalsOf);
    const parts = [sessionCount(sessions.length)];
    if (items.length) parts.push(`${percent(items.filter((item) => item.done).length / items.length)} des objectifs atteints`);
    if (all.length > sessions.length) parts.push(skippedCount(all.length - sessions.length));
    return parts;
  }

  function records() {
    return window.luxaFitPerformance?.getPerformance?.() ?? null;
  }

  // ---- Statistiques globales ------------------------------------------------
  function renderStats() {
    const container = document.querySelector("[data-coach-stats]");
    const stats = Log.stats();
    const tiles = [
      ["Séances validées", String(stats.total)],
      ["Sur 4 semaines", String(stats.lastFourWeeks)],
      ["Objectifs atteints", stats.successRate === null ? "—" : percent(stats.successRate)],
      ["Semaines d'affilée", String(stats.streak)],
    ];
    const list = el("dl", "coach-stat-grid");
    tiles.forEach(([label, value]) => {
      const tile = el("div", "coach-stat");
      tile.append(el("dt", "", label), el("dd", "", value));
      list.append(tile);
    });
    const last = stats.last
      ? `Dernière séance : ${stats.last.title}, le ${new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long" }).format(new Date(stats.last.date))}.`
      : "Aucune séance validée pour l'instant : ouvre un programme et valide ta première séance.";
    const split = Object.entries(stats.byProgram)
      .filter(([, count]) => count)
      .map(([program, count]) => `${PROGRAM_LABELS[program]} ${count}`)
      .join(" · ");
    const skipped = stats.skipped ? ` ${skippedCount(stats.skipped)}.` : "";
    container.replaceChildren(list, el("p", "field-hint coach-stat-note", `${split ? `${last} Répartition : ${split}.` : last}${skipped}`));
  }

  // ---- Du départ à l'objectif ----------------------------------------------
  let progressCount = 0;
  // Chemin fait entre le niveau du départ et l'objectif, en cadran. `less` : une
  // valeur plus petite est meilleure (chronos). Sans niveau de départ connu, le
  // niveau actuel en tient lieu. `estimated` : niveau d'après les séances, pas
  // encore prouvé par un chrono. `forecast` : niveau prévu à la date `on`.
  function goalDial(label, { start, current, target, less, format, estimated = false, forecast = null, on }) {
    const from = start ?? current;
    const gap = less ? from - target : target - from;
    const left = less ? current - target : target - current;
    const share = left <= 0 ? 1 : gap <= 0 ? 0 : Math.max(0, Math.min(0.99, (gap - left) / gap));
    const box = el("div", "goal-dial");
    // Deux objectifs peuvent suivre la même mesure (HYROX) : identifiant unique.
    const id = `coach-progress-${(progressCount += 1)}`;
    const name = el("span", "coach-progress-label", label);
    name.id = id;
    const wrap = el("div", "performance-dial-wrap");
    wrap.setAttribute("role", "progressbar");
    wrap.setAttribute("aria-labelledby", id);
    wrap.setAttribute("aria-valuemin", "0");
    wrap.setAttribute("aria-valuemax", "100");
    wrap.setAttribute("aria-valuenow", String(Math.round(share * 100)));
    const center = el("span", "performance-dial-text");
    center.append(el("strong", "", format(current)), el("span", "", estimated ? "Estimé aujourd'hui" : "Aujourd'hui"));
    wrap.append(window.LuxaPerformanceDrawings.arc(share), center);
    const ends = el("p", "goal-dial-ends");
    [["Départ", from], ["Objectif", target]].forEach(([text, value]) => {
      const end = el("span");
      end.append(el("span", "", text), " ", el("strong", "", format(value)));
      ends.append(end);
    });
    box.append(name, wrap, ends, el("p", "goal-dial-left", left <= 0 ? (estimated ? "Objectif à ta portée, à confirmer" : "Objectif atteint") : `Encore ${format(left)} à gagner`));
    if (forecast) {
      const line = el("p", "goal-dial-forecast", `Prévision le ${Goals.formatDate(on)} : `);
      line.append(el("strong", "", format(forecast)));
      box.append(line);
    }
    return box;
  }

  // Les 8 stations HYROX : temps de la course, estimé aujourd'hui, prévu à la
  // date visée. `ratio` : part du chrono HYROX d'aujourd'hui prévue ce jour-là.
  function stationForecast(ratio, date) {
    const box = el("section", "station-forecast");
    const title = el("h4", "", "Prévision de tes 8 stations");
    title.id = "station-forecast-title";
    box.setAttribute("aria-labelledby", title.id);
    const table = el("table");
    const head = el("tr");
    const day = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short" }).format(Goals.parseISODate(date));
    ["Station", "Ta course", "Aujourd'hui", day].forEach((text) => {
      const cell = el("th", "", text);
      cell.scope = "col";
      head.append(cell);
    });
    const body = el("tbody");
    window.LuxaHyroxStations.estimates().forEach(({ key, name, race, today }) => {
      const row = el("tr");
      row.dataset.stationForecast = key;
      const heading = el("th", "", name);
      heading.scope = "row";
      const clock = (seconds) => (seconds ? Goals.formatClock(seconds) : "—");
      row.append(heading, el("td", "", clock(race)), el("td", "", clock(today)), el("td", "is-forecast", clock(today && today * ratio)));
      body.append(row);
    });
    const thead = el("thead");
    thead.append(head);
    table.append(thead, body);
    box.append(
      title,
      table,
      el("p", "field-hint", "Estimation prudente, d'après les temps notés après tes séances. À l'entraînement tu es moins fatigué qu'en course : le gain compté est limité à 15 % par station. «\u00a0—\u00a0» : note un temps pour avoir ta prévision."),
    );
    return box;
  }

  // Séances validées dans le plan en cours.
  function planSummary(program, plan, weeks, current) {
    // Programme validé : semaines du calendrier écrit par sa page, qui tient
    // compte des jours de repos et du jour de course.
    const agenda = Log.activeProgram(program)?.agenda;
    if (agenda?.plan === plan) {
      weeks = agenda.counts.length;
      current = Math.min(weeks - 1, Math.max(0, Math.floor(Log.daysFrom(agenda.start, Goals.today()) / 7)));
    }
    return [`Semaine ${current + 1} sur ${weeks}`, ...sessionParts(Log.list(program, plan))].join(" · ");
  }

  function renderReport(kind) {
    const card = section.querySelector(`[data-goal-card="${kind}"]`);
    const report = card.querySelector("[data-goal-report]");
    const clearButton = card.querySelector("[data-goal-clear]");
    const goal = Goals.load(kind);
    clearButton.hidden = !goal;
    report.replaceChildren();
    if (!goal) {
      // Programme en cours : renderLock dit déjà qu'il n'a pas d'objectif daté.
      if (!Log.activeProgram(kind)) report.append(el("p", "field-hint", "Aucun objectif enregistré. Fixe une valeur et une date : le programme s'organise jusqu'à cette date."));
      return;
    }
    const data = records();
    const assessment = Goals.assess(kind, goal, data);
    const schedule = Goals.schedule(goal, kind === "sbd" ? 4 : 3, 24);
    const head = el("div", "coach-report-head");
    if (assessment) head.append(el("span", `goal-badge is-${assessment.verdict}`, assessment.label));
    head.append(
      el(
        "span",
        "coach-countdown",
        schedule.daysLeft > 0 ? `J−${schedule.daysLeft} · ${Goals.formatDate(goal.date)}` : `Date atteinte · ${Goals.formatDate(goal.date)}`,
      ),
    );
    report.append(head);

    const since = Log.activeProgram(kind)?.since ?? goal.start;
    const dials = el("div", "goal-dials");
    // Prévision du programme en cours, la même que dans « Courbes » et sur
    // l'accueil (LuxaTrainingCharts.projected).
    const Charts = window.LuxaTrainingCharts;
    const place = Log.activeProgram(kind) ? window.LuxaProgramCoach.position(kind) : null;
    const isRunning = Boolean(place && !place.finished && schedule.daysLeft > 0);
    const adherence = isRunning ? Charts.regularity(kind, place).adherence : null;
    const forecastOf = (part, distance) => (isRunning ? { forecast: Charts.projected(kind, part, adherence, distance), on: goal.date } : {});
    const clockDial = (label, key, part, distance = null) => {
      const current = isRunning ? Charts.today(kind, part, distance) : part.current;
      return goalDial(label, {
        start: window.LuxaProgramResult.startValue(key, since),
        current,
        target: part.target,
        less: true,
        format: Goals.formatClock,
        estimated: Math.round(current) !== Math.round(part.current),
        ...forecastOf(part, distance),
      });
    };
    const runKey = { 5: "fiveKm", 10: "tenKm", 21: "halfMarathon", 42: "marathon" }[goal.distance];
    if (assessment) report.append(dials);
    if (kind === "sbd" && assessment) {
      assessment.lifts.forEach((lift) => {
        const half = (kg) => formatKg(Math.round(kg * 2) / 2);
        dials.append(goalDial(lift.label, { start: window.LuxaProgramResult.startValue(lift.key, since), current: lift.current, target: lift.target, less: false, format: half, ...forecastOf(lift) }));
      });
    } else if (kind === "hybrid" && assessment) {
      [
        ["HYROX", "hyrox", assessment.hyrox],
        [Goals.RUN_DISTANCES[goal.distance].name.replace(/^./, (c) => c.toUpperCase()), runKey, assessment.running, goal.distance],
      ].forEach(([label, key, part, distance]) => dials.append(clockDial(label, key, part, distance)));
    } else if (assessment) {
      dials.append(clockDial(kind === "running" ? Goals.RUN_DISTANCES[goal.distance].name.replace(/^./, (c) => c.toUpperCase()) : "HYROX", kind === "running" ? runKey : "hyrox", assessment, goal.distance));
    } else {
      report.append(el("p", "field-hint", "Renseigne tes performances actuelles ci-dessus pour analyser cet objectif."));
    }

    const race = kind === "hybrid" ? assessment?.hyrox : kind === "hyrox" ? assessment : null;
    if (race && isRunning) report.append(stationForecast(Charts.projected(kind, race, adherence) / Charts.today(kind, race), goal.date));

    const plan = kind === "running" && !(goal.weeklyKm && goal.longestKm && goal.frequency)
      ? "Complète ton volume et ta fréquence sur la page Course pour générer le plan."
      : planSummary(kind, schedule.plan, schedule.weeks, schedule.current);
    report.append(el("p", "coach-plan-summary", plan));

    if (assessment) {
      const details = el("details", "coach-analysis");
      details.append(el("summary", "", "Pourquoi ce verdict ?"));
      const list = el("ul");
      assessment.messages.forEach((message) => list.append(el("li", "", message)));
      details.append(list);
      report.append(details);
    }
  }

  // Bloc Physique : pas d'objectif daté, seulement le suivi du bloc en cours.
  function renderPhysique() {
    const report = section.querySelector("[data-physique-report]");
    if (!report) return;
    const sessions = Log.list("physique");
    report.replaceChildren(
      el(
        "p",
        "coach-plan-summary",
        sessions.length
          ? `${sessionParts(sessions).join(" · ")}.`
          : "Aucune séance validée. Le programme s'adapte à ton profil, puis à chaque séance validée.",
      ),
    );
  }

  // ---- Formulaires ---------------------------------------------------------
  function fillForm(kind) {
    const form = section.querySelector(`[data-goal-form="${kind}"]`);
    const goal = Goals.load(kind);
    const field = (name) => form.elements.namedItem(name);
    field("date").min = Goals.addDays(Goals.today(), 7);
    field("date").max = Goals.addDays(Goals.today(), Goals.MAX_DAYS);
    field("date").value = goal ? goal.date : "";
    if (kind === "sbd") {
      Object.keys(Goals.LIFTS).forEach((lift) => {
        field(lift).value = goal && goal[lift] ? String(goal[lift]) : "";
      });
    } else if (kind === "running") {
      field("distance").value = goal ? String(goal.distance) : "5";
      field("time").value = goal ? Goals.formatClock(goal.time) : "";
    } else if (kind === "hybrid") {
      field("hyroxTime").value = goal ? Goals.formatClock(goal.hyroxTime) : "";
      field("distance").value = goal ? String(goal.distance) : "10";
      field("runTime").value = goal ? Goals.formatClock(goal.runTime) : "";
    } else {
      field("time").value = goal ? Goals.formatClock(goal.time) : "";
    }
  }

  function readForm(kind, form) {
    const value = (name) => String(form.elements.namedItem(name).value).trim();
    const date = value("date");
    if (kind === "sbd") {
      const goal = { date };
      let any = false;
      for (const lift of Object.keys(Goals.LIFTS)) {
        if (!value(lift)) continue;
        const kg = Number(value(lift).replace(",", "."));
        if (!Number.isFinite(kg) || kg <= 0 || kg > 1000) return { error: `${Goals.LIFTS[lift]} : indique une charge entre 0,5 et 1000 kg.`, field: lift };
        goal[lift] = kg;
        any = true;
      }
      if (!any) return { error: "Indique au moins une barre visée (squat, développé couché ou soulevé de terre).", field: "squat" };
      if (!date) return { error: "Indique la date visée.", field: "date" };
      return { goal };
    }
    if (kind === "hybrid") {
      const hyroxTime = Goals.parseClock(value("hyroxTime"));
      const distance = Number(value("distance"));
      const km = Goals.RUN_DISTANCES[distance]?.meters / 1000;
      const runTime = Goals.parseClock(value("runTime"));
      if (!hyroxTime || hyroxTime < 2700 || hyroxTime > 4 * 3600) return { error: "Indique un temps visé entre 0:45:00 et 4:00:00 (format h:mm:ss).", field: "hyroxTime" };
      if (distance !== 5 && distance !== 10) return { error: "Choisis une distance.", field: "distance" };
      if (!runTime || runTime / km < 150 || runTime / km > 900) return { error: "Indique un chrono (min:s) correspondant à une allure entre 2:30 et 15:00 min/km.", field: "runTime" };
      if (!date) return { error: "Indique la date de ta course.", field: "date" };
      return { goal: { hyroxTime, distance, runTime, date } };
    }
    const time = Goals.parseClock(value("time"));
    if (kind === "running") {
      const distance = Number(value("distance"));
      const km = Goals.RUN_DISTANCES[distance]?.meters / 1000;
      if (!km) return { error: "Choisis une distance.", field: "distance" };
      if (!time || time / km < 150 || time / km > 900) return { error: "Indique un chrono (min:s, ou h:mm:ss pour le semi et le marathon) correspondant à une allure entre 2:30 et 15:00 min/km.", field: "time" };
      if (!date) return { error: "Indique la date du test ou de la course.", field: "date" };
      return { goal: { distance, time, date } };
    }
    if (!time || time < 2700 || time > 4 * 3600) return { error: "Indique un temps visé entre 0:45:00 et 4:00:00 (format h:mm:ss).", field: "time" };
    if (!date) return { error: "Indique la date de ta course.", field: "date" };
    return { goal: { time, date } };
  }

  function bindForm(kind) {
    const card = section.querySelector(`[data-goal-card="${kind}"]`);
    const form = card.querySelector(`[data-goal-form="${kind}"]`);
    const status = card.querySelector("[data-goal-status]");
    const setStatus = (message, state) => {
      status.textContent = message;
      status.dataset.state = state;
    };
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      const { goal, error, field } = readForm(kind, form);
      if (error) {
        setStatus(error, "error");
        form.elements.namedItem(field)?.focus();
        return;
      }
      try {
        Goals.save(kind, goal);
        const assessment = Goals.assess(kind, Goals.load(kind), records());
        setStatus(`Objectif enregistré${assessment ? ` : ${assessment.label.toLowerCase()}` : ""}. Le programme est mis à jour.`, "success");
      } catch (saveError) {
        setStatus(saveError.message, "error");
        form.elements.namedItem("date")?.focus();
      }
    });
    card.querySelector("[data-goal-clear]").addEventListener("click", () => {
      Goals.clear(kind);
      fillForm(kind);
      setStatus("Objectif retiré.", "info");
      // La carte disparaît avec son objectif : le focus revient au titre.
      const title = document.getElementById("ameliorer-title");
      title.tabIndex = -1;
      title.focus();
    });
  }

  // Programme validé : son objectif en fait partie et ne se modifie plus
  // ici. Il faut d'abord abandonner le programme sur sa page.
  function renderLock(kind) {
    const card = section.querySelector(`[data-goal-card="${kind}"]`);
    const form = card.querySelector(`[data-goal-form="${kind}"]`);
    const active = Log.activeProgram(kind);
    form.hidden = Boolean(active);
    let note = card.querySelector("[data-goal-locked]");
    if (!note) {
      note = el("p", "field-hint coach-locked-note");
      note.dataset.goalLocked = "";
      form.after(note);
    }
    note.hidden = !active;
    if (!active) return;
    const link = el("a", "text-link", `page ${PROGRAM_LABELS[kind]}`);
    link.href = PROGRAM_PAGES[kind];
    note.replaceChildren(
      document.createTextNode(
        Goals.load(kind)
          ? "Programme validé : cet objectif est verrouillé. Pour en fixer un autre, abandonne d'abord le programme sur la "
          : "Ton programme en cours n'a pas d'objectif daté. Pour en fixer un, abandonne d'abord le programme sur la ",
      ),
      link,
      document.createTextNode("."),
    );
  }

  // Seul l'objectif du programme en cours est affiché. Sans programme, un
  // objectif déjà enregistré reste visible, pour le modifier ou le retirer.
  function renderCards() {
    const active = ["physique", ...KINDS].filter((kind) => Log.activeProgram(kind));
    const shown = active.length ? active : KINDS.filter((kind) => Goals.load(kind));
    section.querySelectorAll("[data-goal-card]").forEach((card) => {
      card.hidden = !shown.includes(card.dataset.goalCard);
    });
    section.querySelector("[data-goal-none]").hidden = shown.length > 0;
  }

  function renderAll() {
    renderStats();
    renderCards();
    KINDS.forEach(renderLock);
    KINDS.forEach(renderReport);
    renderPhysique();
  }

  KINDS.forEach((kind) => {
    fillForm(kind);
    bindForm(kind);
  });
  renderAll();

  ["luxafit:goalchange", "luxafit:trainingchange", "luxafit:performancechange", "luxafit:profilechange"].forEach((name) =>
    window.addEventListener(name, renderAll),
  );
  window.addEventListener("storage", (event) => {
    if (event.key === Goals.STORAGE_KEY || event.key === null) KINDS.forEach(fillForm);
    renderAll();
  });
})();
