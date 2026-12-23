// Dashboard · « Améliorer mes performances » : centre de pilotage.
// Objectifs datés (SBD, course, HYROX), analyse de faisabilité, progression,
// statistiques des séances validées et raccourcis vers chaque programme.
// Aucune donnée propre : tout vient de LuxaGoals, LuxaTrainingLog et des
// performances du Dashboard, les mêmes sources que les pages de programme.
(() => {
  const Goals = window.LuxaGoals;
  const Log = window.LuxaTrainingLog;
  const section = document.querySelector("[data-coach]");
  if (!section) return;
  if (!Goals || !Log) throw new Error("Le centre de pilotage nécessite js/training-goals.js et js/training-log.js.");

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
    const container = section.querySelector("[data-coach-stats]");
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

  // ---- Courbes de progression ----------------------------------------------
  function renderCharts() {
    const container = section.querySelector("[data-coach-charts]");
    if (!container) return;
    const charts = window.LuxaTrainingCharts?.grid();
    container.replaceChildren(
      el("h3", "coach-charts-title", "Ma progression"),
      charts ?? el("p", "field-hint", "Valide tes séances : tes courbes de force, d'allure et de régularité s'afficheront ici."),
    );
  }

  // ---- Barre de progression accessible -------------------------------------
  let progressCount = 0;
  function progressRow(label, ratio, detail) {
    const row = el("div", "coach-progress");
    // Deux objectifs peuvent suivre la même mesure (HYROX) : identifiant unique.
    const id = `coach-progress-${(progressCount += 1)}`;
    const name = el("span", "coach-progress-label", label);
    name.id = id;
    const bar = document.createElement("progress");
    bar.max = 100;
    bar.value = Math.round(Math.max(0, Math.min(1, ratio)) * 100);
    bar.setAttribute("aria-labelledby", id);
    bar.textContent = percent(Math.min(1, ratio));
    row.append(name, bar, el("span", "coach-progress-detail", detail));
    return row;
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
      report.append(el("p", "field-hint", "Aucun objectif enregistré. Fixe une valeur et une date : le programme s'organise jusqu'à cette date."));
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

    if (kind === "sbd" && assessment) {
      assessment.lifts.forEach((lift) => {
        report.append(progressRow(lift.label, lift.current / lift.target, `${formatKg(Math.round(lift.current * 2) / 2)} / ${formatKg(lift.target)}`));
      });
    } else if (kind === "hybrid" && assessment) {
      [
        ["HYROX", assessment.hyrox],
        [Goals.RUN_DISTANCES[goal.distance].name.replace(/^./, (c) => c.toUpperCase()), assessment.running],
      ].forEach(([label, part]) => {
        report.append(progressRow(label, part.target / part.current, `${Goals.formatClock(part.current)} → ${Goals.formatClock(part.target)}`));
      });
    } else if (assessment) {
      report.append(progressRow(kind === "running" ? Goals.RUN_DISTANCES[goal.distance].name.replace(/^./, (c) => c.toUpperCase()) : "HYROX", assessment.target / assessment.current, `${Goals.formatClock(assessment.current)} → ${Goals.formatClock(assessment.target)}`));
    } else {
      report.append(el("p", "field-hint", "Renseigne tes performances actuelles ci-dessus pour analyser cet objectif."));
    }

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
      form.querySelector("input")?.focus();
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
      document.createTextNode("Programme validé : cet objectif est verrouillé. Pour en fixer un autre, abandonne d'abord le programme sur la "),
      link,
      document.createTextNode("."),
    );
  }

  // Test de 12 minutes : niveau estimé, mis à jour pendant la saisie.
  const testForm = document.querySelector("[data-performance-form]");
  const testInput = testForm?.elements.namedItem("runTest");
  function renderRunTest() {
    const result = document.querySelector("[data-run-test-result]");
    if (!testInput || !result) return;
    const test = { runTest: testInput.value && testInput.checkValidity() ? Number(testInput.value) : "" };
    // Ordre de grandeur : arrondi, pour ne pas laisser croire à un vrai chrono.
    const about = (time, step) => Goals.formatClock(Math.round(time.seconds / step) * step);
    result.textContent = test.runTest
      ? `Ton niveau estimé : 5 km en ${about(Goals.currentRunTime(5, test), 30)}, 10 km en ${about(Goals.currentRunTime(10, test), 60)}, HYROX en ${about(Goals.currentHyroxTime(test), 300)} environ. Un vrai chrono le remplacera.`
      : "";
  }
  testInput?.addEventListener("input", renderRunTest);

  function renderAll() {
    renderRunTest();
    renderStats();
    renderCharts();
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
