// Dessins d'une séance, sur la ligne de chaque exercice et dans le mode séance :
// barre chargée pour le squat, le développé couché et le soulevé de terre, cadran
// de vitesse pour la course, badge du membre pour une station HYROX.
//
// Aucune donnée propre : l'objectif de l'exercice (item du journal) est dessiné
// par js/performance-drawings.js, le badge vient de js/rank-badges.js (page HYROX).
(() => {
  const Drawings = window.LuxaPerformanceDrawings;
  const Performance = window.luxaFitPerformance;
  if (!Drawings || !Performance) throw new Error("Les dessins des séances nécessitent js/performance.js et js/performance-drawings.js.");

  // Mouvements à la barre du SBD ; « squat-variante » se fait sans cette barre.
  const BARBELL = /^(?:back-)?(?:squat|bench|deadlift)(?!.*variante)(?:-|$)/;
  const STATION = /^station-(\w+)$/;
  // Bornes du cadran, en km/h : de la marche à une allure de très bon coureur.
  const SPEEDS = [4, 20];

  const el = (tag, className, text) => {
    const node = document.createElement(tag);
    node.className = className;
    if (text) node.textContent = text;
    return node;
  };
  const isBarbell = (item) => item?.kind === "strength" && BARBELL.test(item.key);

  // Disques d'un côté : « Barre de 20 kg, puis 25 + 10 kg de chaque côté ».
  // Vide si la charge ne se monte pas exactement.
  function platesText(load) {
    if (load === Drawings.BAR) return "Barre de 20 kg, sans disque";
    const plates = Drawings.plates(load);
    if (!plates.length || plates.reduce((sum, plate) => sum + plate, 0) * 2 + Drawings.BAR !== load) return "";
    return `Barre de 20 kg, puis ${plates.map((plate) => plate.toLocaleString("fr-FR")).join(" + ")} kg de chaque côté`;
  }

  function speedDial(speed) {
    const [low, high] = SPEEDS;
    const wrap = el("span", "performance-dial-wrap");
    const center = el("span", "performance-dial-text");
    center.append(el("strong", "", Drawings.clock(Math.round(3600 / speed))), el("span", "", "min/km"));
    wrap.append(Drawings.arc(Math.min(1, Math.max(0.04, (speed - low) / (high - low)))), center);
    return wrap;
  }

  // Dessin d'un exercice, ou null. `load` : charge choisie dans le mode séance.
  // La classe rest-guide l'exclut des empreintes des plans.
  function visual(item, { load = item?.target.load, withPlates = false } = {}) {
    if (!item) return null;
    const box = el("span", "rest-guide session-visual");
    if (isBarbell(item)) {
      if (!load) return null;
      box.append(Drawings.barbell(load));
      const text = withPlates ? platesText(load) : "";
      if (text) box.append(el("span", "session-visual-text", text));
      return box;
    }
    if (item.kind === "run" && item.target.speed) {
      box.append(speedDial(item.target.speed));
      return box;
    }
    const station = STATION.exec(item.key)?.[1];
    const mark = station && window.LuxaRankBadges?.detail("hyrox").find(({ part }) => part === station);
    if (!mark) return null;
    box.classList.add("is-station");
    box.append(Drawings.medal(`station-${station}`, mark.rank), el("span", "session-visual-text", mark.rank ? `Ton badge : ${Performance.getRankName(mark.rank)}` : "Badge à débloquer"));
    return box;
  }

  // Ajoute à chaque ligne d'un tableau de séance le dessin de son exercice. La
  // ligne dit déjà la charge et l'allure : les textes du dessin passent en CSS
  // (data-text) et son nom, s'il apprend quelque chose, dans aria-label.
  function decorate(table, items) {
    [...table.tBodies[0].rows].forEach((row, index) => {
      const drawing = visual(items[index]);
      if (!drawing) return;
      if (drawing.classList.contains("is-station")) {
        drawing.setAttribute("role", "img");
        drawing.setAttribute("aria-label", drawing.textContent);
      } else drawing.setAttribute("aria-hidden", "true");
      drawing.querySelectorAll("strong, span").forEach((node) => {
        if (node.children.length || !node.textContent) return;
        node.dataset.text = node.textContent;
        node.textContent = "";
      });
      row.cells[0].append(drawing);
    });
  }

  window.LuxaSessionVisuals = Object.freeze({ visual, decorate });
})();
