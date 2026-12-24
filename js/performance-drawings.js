// Dessins des performances : barre chargée, cadran d'allure, échelle des rangs,
// badge et arc d'avancement. Utilisés par Mes données (js/performance-visuals.js)
// Progression (js/member-programs.js, js/goals-dashboard.js) et les séances
// (js/session-visuals.js).
//
// Aucune donnée propre, rien n'est enregistré : les seuils des rangs viennent de
// js/performance.js. Tous les dessins sont décoratifs (aria-hidden) : la valeur
// est toujours écrite à côté.
(() => {
  const Performance = window.luxaFitPerformance;
  if (!Performance) throw new Error("Les dessins des performances nécessitent js/performance.js.");

  const SVG = "http://www.w3.org/2000/svg";
  const DISTANCES = Object.freeze({ fiveKm: 5, tenKm: 10, halfMarathon: 21.0975, marathon: 42.195 });
  const isLift = (key) => ["bench", "squat", "deadlift"].includes(key);

  const el = (tag, className) => {
    const node = document.createElement(tag);
    node.className = className;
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
  // Disques d'un côté de la barre, du plus lourd au plus léger.
  function plates(kg) {
    let rest = Math.max(0, ((kg ?? BAR) - BAR) / 2);
    return PLATES.flatMap(([weight]) => {
      const count = Math.floor(rest / weight);
      rest -= count * weight;
      return Array(count).fill(weight);
    });
  }
  function barbell(kg) {
    const svg = drawing("0 0 260 100", "performance-barbell");
    svg.append(shape("rect", { x: 6, y: 47.5, width: 248, height: 5, rx: 2.5, fill: "#aab0b6" }));
    const disks = plates(kg).map((plate) => PLATES.find(([weight]) => weight === plate).slice(1));
    // Les disques se resserrent quand la barre est très lourde.
    const step = Math.min(11, 58 / Math.max(disks.length, 1));
    [-1, 1].forEach((side) => {
      svg.append(shape("rect", { x: 130 + side * 61 - 3, y: 40, width: 6, height: 20, rx: 2, fill: "#d5d9dc" }));
      disks.forEach(([color, height], index) => {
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

  // Arc rempli jusqu'à `share` (0 à 1) : du départ à l'objectif.
  function arc(share) {
    const svg = drawing("0 0 200 108", "performance-dial performance-arc");
    const path = `M${at(0, 84)} A84 84 0 0 1 ${at(1, 84)}`;
    svg.append(shape("path", { d: path, class: "performance-arc-track" }));
    if (share > 0) svg.append(shape("path", { d: path, class: "performance-arc-fill", pathLength: 100, "stroke-dasharray": `${Math.round(share * 100)} 200` }));
    return svg;
  }

  window.LuxaPerformanceDrawings = Object.freeze({ BAR, DISTANCES, isLift, clock, kilos, show, place, plates, barbell, dial, ladder, medal, arc });
})();
