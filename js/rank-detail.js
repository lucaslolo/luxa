// Accueil membre, « Mes niveaux d'entraînement » : le détail de chaque rang. Un
// badge par mouvement, distance ou station HYROX (Musculation : la moyenne), la valeur actuelle et celle
// que demande son propre rang suivant (js/rank-badges.js).
//
// La souris l'ouvre en passant sur le rang, un clic le garde ouvert ; au toucher
// et au clavier, « Voir le détail » l'ouvre et le ferme. Échap le ferme.
(() => {
  const list = document.querySelector("[data-member-ranks-list]");
  if (!list) return;
  const Performance = window.luxaFitPerformance;
  const Badges = window.LuxaRankBadges;
  if (!Performance || !Badges) throw new Error("Le détail des rangs nécessite js/performance.js et js/rank-badges.js.");

  // Sur téléphone, le détail pousse la suite de la page : on ne ferme pas les
  // autres, sinon le rang touché se déplacerait sous le doigt.
  const overlay = window.matchMedia("(min-width: 761px)");
  const NOTES = {
    physique: "Ton rang Musculation vient de la moyenne de tes notes, de 1 à 10. Il faut au moins noter les six grands muscles.",
    strength: "Ton rang Force est celui de ton mouvement le plus bas.",
    running: "Seules les distances que tu as remplies comptent pour ton rang.",
    hyrox: "Ton rang dépend du temps de ta course complète. « Course + Roxzone » est ta moyenne par kilomètre, Roxzone comprise. Les autres temps sont estimés d'après le chrono du rang (Ultime : temps des Elite 15).",
  };

  function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
  }

  function buildRow(system, { part, name, rank, value, next, goal }) {
    const row = element("li", "rank-detail-row");
    const picture = Badges.picture({ system, part, rank: rank ?? "bronze" }).firstElementChild;
    picture.setAttribute("role", "img");
    picture.setAttribute("aria-label", rank ? `Rang ${Performance.getRankName(rank)}` : "Pas encore de rang");
    if (!rank) picture.classList.add("is-locked");
    const text = element("div", "rank-detail-text");
    text.append(element("strong", "", name), element("span", "", value ?? "À renseigner"));
    text.append(next ? element("span", "rank-detail-goal", `${Performance.getRankName(next)} : ${goal}`) : element("span", "rank-detail-goal is-reached", "Rang maximal ✓"));
    row.append(picture, text);
    return row;
  }

  function fill(panel, system) {
    const rowList = element("ul", "rank-detail-list");
    rowList.append(...Badges.detail(system).map((row) => buildRow(system, row)));
    panel.replaceChildren(
      element("p", "", "À atteindre pour le prochain rang"),
      rowList,
      ...(NOTES[system] ? [element("p", "rank-detail-note", NOTES[system])] : []),
    );
  }

  const details = [...list.querySelectorAll("[data-member-rank]")].map((item) => {
    const system = item.dataset.memberRank;
    const toggle = element("button", "rank-detail-toggle", "Voir le détail");
    toggle.type = "button";
    toggle.setAttribute("aria-expanded", "false");
    toggle.setAttribute("aria-label", `Voir le détail : ${item.querySelector("strong").textContent}`);
    const panel = element("div", "rank-detail");
    panel.id = `rank-detail-${system}`;
    panel.hidden = true;
    toggle.setAttribute("aria-controls", panel.id);
    item.append(toggle, panel);
    return { item, system, toggle, panel, isPinned: false };
  });

  function close(detail) {
    detail.panel.hidden = true;
    detail.isPinned = false;
    detail.toggle.setAttribute("aria-expanded", "false");
  }

  function open(detail) {
    if (overlay.matches) details.filter((other) => other !== detail).forEach(close);
    if (!detail.panel.hidden) return;
    fill(detail.panel, detail.system);
    detail.panel.hidden = false;
    detail.toggle.setAttribute("aria-expanded", "true");
  }

  details.forEach((detail) => {
    const { item, panel } = detail;
    item.addEventListener("pointerenter", (event) => {
      if (event.pointerType === "mouse" && overlay.matches) open(detail);
    });
    item.addEventListener("pointerleave", (event) => {
      if (event.pointerType === "mouse" && overlay.matches && !detail.isPinned) close(detail);
    });
    item.addEventListener("click", (event) => {
      if (panel.contains(event.target)) return;
      if (detail.isPinned) {
        close(detail);
        return;
      }
      open(detail);
      detail.isPinned = true;
    });
    item.addEventListener("focusout", (event) => {
      if (overlay.matches && event.relatedTarget && !item.contains(event.relatedTarget)) close(detail);
    });
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") details.forEach(close);
  });
  document.addEventListener("click", (event) => {
    if (overlay.matches) details.filter(({ item }) => !item.contains(event.target)).forEach(close);
  });
  ["luxafit:trainingchange", "luxafit:performancechange", "luxafit:profilechange", "luxafit:hyroxchange", "storage"].forEach((name) =>
    window.addEventListener(name, () => details.filter(({ panel }) => !panel.hidden).forEach(({ panel, system }) => fill(panel, system))),
  );
})();
