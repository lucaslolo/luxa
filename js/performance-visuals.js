// Mes données · Performances : ce qui illustre SBD, course à pied et HYROX, dans
// l'esprit des notes musculaires. Barre chargée par mouvement, cadran d'allure par
// distance, frise de la course et badges de station pour HYROX, avec le rang de
// chaque performance et ce qu'il manque pour le suivant.
//
// Charges et chronos se mettent à jour pendant la saisie, avant l'enregistrement.
// Lecture seule : les seuils viennent de js/performance.js, les stations de
// js/rank-badges.js, la frise de js/hyrox-race-data.js et les dessins de
// js/performance-drawings.js.
(() => {
  const form = document.querySelector("[data-performance-form]");
  if (!form || !form.querySelector("[data-performance-mark]")) return;
  const Performance = window.luxaFitPerformance;
  const Race = window.luxaHyroxRaceData;
  const Badges = window.LuxaRankBadges;
  const Drawings = window.LuxaPerformanceDrawings;
  if (!Performance || !Race || !Badges || !Drawings) throw new Error("Les visuels des performances nécessitent js/performance.js, js/hyrox-race-data.js, js/rank-badges.js et js/performance-drawings.js.");
  const { BAR, DISTANCES, isLift, clock, kilos, show, place, barbell, dial, ladder, medal } = Drawings;

  const SPORTS = {
    strength: {
      name: "Force",
      image: "mouvement",
      marks: { bench: "Développé couché", squat: "Squat", deadlift: "Soulevé de terre" },
      empty: "Renseigne tes trois charges pour gagner ton premier badge.",
    },
    running: {
      name: "Course",
      image: "distance",
      marks: { fiveKm: "5 km", tenKm: "10 km", halfMarathon: "Semi-marathon", marathon: "Marathon" },
      empty: "Renseigne un chrono de course pour gagner ton premier badge.",
    },
    hyrox: { name: "HYROX", marks: { hyrox: "Course complète" }, empty: "Renseigne ton chrono HYROX pour gagner ton premier badge." },
  };

  const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
  };
  // Valeur saisie, en kg ou en secondes ; null si le champ est vide ou refusé.
  function typed(key) {
    const input = form.elements.namedItem(key);
    if (!input.value || !input.checkValidity()) return null;
    const value = isLift(key) ? Number(input.value) : input.value.split(":").reduce((total, part) => total * 60 + Number(part), 0);
    return value > 0 ? value : null;
  }

  const rankLabel = (rank, empty) => el("span", `performance-rank${rank ? ` rank-${rank}` : ""}`, rank ? Performance.getRankName(rank) : empty);

  function renderMark(system, key) {
    const box = form.querySelector(`[data-performance-mark="${key}"]`);
    const value = typed(key);
    const position = place(key, value);
    const head = el("span", "performance-mark-head");
    const text = el("span", "performance-mark-text");
    text.append(el("span", "performance-mark-value", value === null ? "—" : show(key, value)), rankLabel(position.rank, value === null ? "Pas encore noté" : "Avant Bronze"));
    head.append(medal(`${SPORTS[system].image}-${key}`, position.rank), text);
    const lines = [head];
    if (system === "strength") {
      const side = value === null ? 0 : (value - BAR) / 2;
      const detail = value === null ? "Barre à vide : 20\u00a0kg" : side > 0 ? `Barre de 20\u00a0kg + ${kilos(side)} de chaque côté` : side === 0 ? "Barre à vide : 20\u00a0kg" : "Plus léger qu'une barre de 20\u00a0kg";
      lines.push(barbell(value), el("span", "performance-mark-detail", detail), ladder(position));
    } else {
      const pace = value === null ? null : value / DISTANCES[key];
      const wrap = el("span", "performance-dial-wrap");
      const center = el("span", "performance-dial-text");
      center.append(el("strong", "", pace === null ? "—" : clock(pace)), el("span", "", "min/km"));
      wrap.append(dial(position), center);
      lines.push(wrap, el("span", "performance-mark-detail", pace === null ? "Ton allure s'affichera ici" : `${(3600 / pace).toLocaleString("fr-FR", { maximumFractionDigits: 1 })}\u00a0km/h de moyenne`));
    }
    const goal = position.next ? `${Performance.getRankName(position.next.key)} : ${show(key, position.next.value)}` : "Rang maximal atteint";
    lines.push(el("span", "performance-mark-goal", goal));
    box.replaceChildren(...lines);
  }

  // ---- Résumé d'un sport ----------------------------------------------------
  function renderSummary(system) {
    const { name, marks, empty } = SPORTS[system];
    const box = form.querySelector(`[data-performance-summary="${system}"]`);
    const keys = Object.keys(marks);
    const values = Object.fromEntries(keys.map((key) => [key, typed(key)]));
    const known = keys.filter((key) => values[key] !== null);
    const isRanked = system === "strength" ? known.length === keys.length : known.length > 0;
    const rank = isRanked ? (Performance.getObtainedRanks(values)[system].at(-1) ?? null) : null;
    const head = el("div", "assessment-summary-head");
    if (rank) {
      const badge = el("span", `rank-logo rank-${rank.key}`);
      const mark = el("span", "rank-logo-mark");
      mark.setAttribute("aria-hidden", "true");
      badge.append(mark, el("span", "rank-logo-name", rank.name));
      head.append(badge);
    }
    const title =
      system === "strength" && isRanked
        ? `Total : ${kilos(keys.reduce((sum, key) => sum + values[key], 0))}`
        : system === "hyrox" && isRanked
          ? `Chrono : ${clock(values.hyrox)}`
          : rank
            ? `Rang ${name} : ${rank.name}`
            : isRanked
              ? "Tu es en route vers Bronze"
              : `Pas encore de rang ${name}`;
    const text = el("div");
    text.append(el("p", "assessment-summary-title", title));
    if (!isRanked) text.append(el("p", "", empty));
    else {
      // Rang suivant du sport : ce qui n'y est pas encore, performance par performance.
      const limits = Object.fromEntries(known.map((key) => [key, Performance.getRankLimits(key)]));
      const order = limits[known[0]];
      const next = order[order.findIndex(({ key }) => key === rank?.key) + 1];
      const missing = next
        ? known
            .map((key) => [key, limits[key].find((limit) => limit.key === next.key).value])
            .filter(([key, goal]) => (isLift(key) ? values[key] < goal : values[key] > goal))
            .map(([key, goal]) => (system === "hyrox" ? clock(goal) : `${marks[key]} ${show(key, goal)}`))
        : [];
      text.append(el("p", "", next ? `Pour passer ${Performance.getRankName(next.key)} : ${missing.join(", ")}.` : "Tu as le rang maximal."));
    }
    head.append(text);
    const lines = [head];
    if (keys.some((key) => values[key] !== Performance.getAmount(key))) lines.push(el("p", "assessment-note", "Aperçu : enregistre tes performances pour le garder."));
    box.replaceChildren(...lines);
  }

  // ---- HYROX : frise de la course, puis un badge par station ----------------
  const course = form.querySelector("[data-performance-course]");
  const stations = form.querySelector("[data-performance-stations]");
  function renderRace() {
    const rows = Badges.detail("hyrox").filter(({ part }) => part);
    const ranks = Object.fromEntries(rows.map(({ part, rank }) => [part, rank]));
    const { segments, roxzoneSeconds, profile } = Race.getSnapshot();
    const isTimed = segments.every(({ seconds }) => seconds !== null);
    course.hidden = !isTimed;
    if (isTimed) {
      const line = el("div", "performance-course-line");
      line.setAttribute("aria-hidden", "true");
      segments.forEach(({ key, kind, seconds }) => {
        const part = el("span", kind === "station" ? `is-station${ranks[key] ? ` rank-${ranks[key]}` : ""}` : "is-run");
        part.style.flexGrow = String(seconds);
        line.append(part);
      });
      const total = (kind) => segments.filter((segment) => segment.kind === kind).reduce((sum, { seconds }) => sum + seconds, 0);
      const figures = el("ul", "performance-course-figures");
      [
        ["is-run", "8 courses", total("run")],
        ["is-station", "8 stations", total("station")],
        ...(roxzoneSeconds === null ? [] : [["is-roxzone", "Roxzone", roxzoneSeconds]]),
      ].forEach(([className, label, seconds]) => {
        const item = el("li", className);
        item.append(el("span", "", label), el("strong", "", clock(seconds)));
        figures.append(item);
      });
      course.replaceChildren(el("h4", "performance-group-title", "Ma course en un coup d'œil"), line, figures);
      if (profile.format !== "solo") course.append(el("p", "field-hint", "En duo, les stations se partagent : ces temps ne donnent pas de badge de station."));
    }
    stations.replaceChildren(
      ...rows.map(({ part, name, rank, value, next, goal }) => {
        const item = el("li");
        item.append(medal(`station-${part}`, rank), el("strong", "", name), el("span", "performance-station-value", value ?? "—"), rankLabel(rank, "Verrouillé"));
        if (rank) {
          const line = el("span", "performance-mark-goal", next ? `${Performance.getRankName(next)} : ` : "Rang maximal");
          if (next) line.append(el("span", "performance-station-goal", goal));
          item.append(line);
        }
        return item;
      }),
    );
  }

  function renderSport(system) {
    if (system !== "hyrox") Object.keys(SPORTS[system].marks).forEach((key) => renderMark(system, key));
    renderSummary(system);
  }
  function render() {
    Object.keys(SPORTS).forEach(renderSport);
    renderRace();
  }

  form.addEventListener("input", (event) => {
    const system = Object.keys(SPORTS).find((name) => event.target.name in SPORTS[name].marks);
    if (system) renderSport(system);
  });
  render();
  ["luxafit:performancechange", "luxafit:profilechange", "luxafit:hyroxchange", "luxafit:trainingchange", "storage"].forEach((name) => window.addEventListener(name, render));
})();
