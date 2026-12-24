// Mes données · Performances : ce qui illustre SBD, course à pied et HYROX, dans
// l'esprit des notes musculaires. Barre chargée par mouvement, cadran d'allure par
// distance, frise de la course et badges de station pour HYROX, avec le rang de
// chaque performance et ce qu'il manque pour le suivant.
//
// Charges et chronos se mettent à jour pendant la saisie, avant l'enregistrement.
// Lecture seule : les seuils viennent de js/performance.js, les stations de
// js/rank-badges.js et la frise de js/hyrox-race-data.js.
(() => {
  const form = document.querySelector("[data-performance-form]");
  if (!form || !form.querySelector("[data-performance-mark]")) return;
  const Performance = window.luxaFitPerformance;
  const Race = window.luxaHyroxRaceData;
  const Badges = window.LuxaRankBadges;
  if (!Performance || !Race || !Badges) throw new Error("Les visuels des performances nécessitent js/performance.js, js/hyrox-race-data.js et js/rank-badges.js.");

  const SVG = "http://www.w3.org/2000/svg";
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
  const DISTANCES = { fiveKm: 5, tenKm: 10, halfMarathon: 21.0975, marathon: 42.195 };
  const isLift = (key) => key in SPORTS.strength.marks;

  const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
  };
  const shape = (tag, attributes) => {
    const node = document.createElementNS(SVG, tag);
    Object.entries(attributes).forEach(([name, value]) => node.setAttribute(name, String(value)));
    return node;
  };
  const drawing = (viewBox, className) => shape("svg", { viewBox, class: className, "aria-hidden": "true", focusable: "false" });
  const pad = (value) => String(value).padStart(2, "0");
  const clock = (total) => {
    const seconds = Math.round(total);
    const hours = Math.floor(seconds / 3600);
    const minutes = Math.floor((seconds % 3600) / 60);
    return hours ? `${hours}:${pad(minutes)}:${pad(seconds % 60)}` : `${minutes}:${pad(seconds % 60)}`;
  };
  const kilos = (value) => `${value.toLocaleString("fr-FR", { maximumFractionDigits: 2 })}\u00a0kg`;
  const show = (key, value) => (isLift(key) ? kilos(value) : clock(value));

  // Valeur saisie, en kg ou en secondes ; null si le champ est vide ou refusé.
  function typed(key) {
    const input = form.elements.namedItem(key);
    if (!input.value || !input.checkValidity()) return null;
    const value = isLift(key) ? Number(input.value) : input.value.split(":").reduce((total, part) => total * 60 + Number(part), 0);
    return value > 0 ? value : null;
  }

  // Place d'une performance parmi les rangs : dernier rang atteint, rang suivant
  // et part du chemin parcourue entre les deux (0 à 1).
  function place(key, value) {
    const limits = Performance.getRankLimits(key);
    const reaches = (limit) => limit === null || (isLift(key) ? value >= limit : value <= limit);
    const index = value === null ? -1 : limits.findLastIndex((limit) => reaches(limit.value));
    const next = limits[index + 1] ?? null;
    let share = 1;
    if (value === null) share = 0;
    else if (next) {
      const from = limits[index]?.value ?? null;
      const reached = isLift(key) ? value / next.value : next.value / value;
      share = from === null ? reached : (value - from) / (next.value - from);
    }
    return { limits, index, rank: limits[index]?.key ?? null, next, share: Math.max(0, Math.min(1, share)) };
  }

  // ---- Barre chargée --------------------------------------------------------
  // Disques de force athlétique : [kg, couleur, hauteur], diamètres réels (450 mm = 84).
  // 5 kg : noir, au choix du propriétaire (couleur libre dès 10 kg selon l'IPF).
  // 2,5 kg noir et 1,25 kg argenté : disques officiels Eleiko.
  const PLATES = [
    [25, "#d9262e", 84],
    [20, "#1f6fe0", 84],
    [15, "#f5c518", 75],
    [10, "#1fa34a", 61],
    [5, "#08090a", 43],
    [2.5, "#08090a", 35],
    [1.25, "#c3c9ce", 30],
  ];
  const BAR = 20;
  function barbell(kg) {
    const svg = drawing("0 0 260 100", "performance-barbell");
    svg.append(shape("rect", { x: 6, y: 47.5, width: 248, height: 5, rx: 2.5, fill: "#aab0b6" }));
    let rest = Math.max(0, ((kg ?? BAR) - BAR) / 2);
    const plates = [];
    PLATES.forEach(([weight, color, height]) => {
      for (; rest >= weight; rest -= weight) plates.push([color, height]);
    });
    // Les disques se resserrent quand la barre est très lourde.
    const step = Math.min(11, 58 / Math.max(plates.length, 1));
    [-1, 1].forEach((side) => {
      svg.append(shape("rect", { x: 130 + side * 61 - 3, y: 40, width: 6, height: 20, rx: 2, fill: "#d5d9dc" }));
      plates.forEach(([color, height], index) => {
        const near = 65 + index * step;
        svg.append(shape("rect", { x: side > 0 ? 130 + near : 130 - near - step + 1, y: 50 - height / 2, width: step - 1, height, rx: Math.min(3, step / 3), fill: color, class: "performance-plate" }));
      });
    });
    return svg;
  }

  // ---- Cadran d'allure ------------------------------------------------------
  // Une part par rang, précédée de celle qui mène à Bronze.
  const at = (share, radius) => {
    const angle = Math.PI * (1 - share);
    return [100 + radius * Math.cos(angle), 98 - radius * Math.sin(angle)].map((value) => value.toFixed(1)).join(" ");
  };
  function dial(position) {
    const svg = drawing("0 0 200 108", "performance-dial");
    const parts = position.limits.length + 1;
    ["", ...position.limits.map(({ key }) => key)].forEach((rank, index) => {
      const from = (index + 0.06) / parts;
      const to = (index + 0.94) / parts;
      const isReached = index <= position.index + 1 && position.index >= 0;
      svg.append(
        shape("path", {
          d: `M${at(from, 84)} A84 84 0 0 1 ${at(to, 84)}`,
          class: `performance-dial-part${rank ? ` rank-${rank}` : ""}${isReached ? " is-reached" : ""}`,
        }),
      );
    });
    if (position.share > 0) {
      const share = Math.min(0.99, (position.index + 1 + Math.min(position.share, position.next ? 1 : 0.5)) / parts);
      svg.append(shape("path", { d: `M${at(share, 66)} L${at(share, 95)}`, class: "performance-dial-needle" }));
    }
    return svg;
  }

  // Les sept rangs en une ligne : pleins jusqu'au rang atteint, puis en partie.
  function ladder(position) {
    const line = el("span", "performance-ladder");
    line.setAttribute("aria-hidden", "true");
    position.limits.forEach(({ key }, index) => {
      const step = el("span", `rank-${key}`);
      const part = index <= position.index ? 1 : index === position.index + 1 ? position.share : 0;
      step.style.setProperty("--part", `${Math.round(part * 100)}%`);
      line.append(step);
    });
    return line;
  }

  // Badge d'une performance ; cadenassé (gris) sans rang.
  function medal(image, rank) {
    const picture = el("img", `performance-medal${rank ? "" : " is-locked"}`);
    picture.src = `assets/${image}-${rank ?? "bronze"}.webp`;
    picture.alt = "";
    picture.width = 192;
    picture.height = 192;
    picture.loading = "lazy";
    picture.decoding = "async";
    return picture;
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
      course.replaceChildren(line, figures);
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
