// « Mes programmes » (programmes.html, [data-programs-pillars]) et « Historique »
// (historique.html, [data-history-past]) : les programmes du membre rangés par
// pilier (refonte, R-B). Un programme en cours par pilier, avec le lien vers sa
// page ; sans programme, les catégories du pilier. Les programmes passés
// (terminés ou abandonnés) restent consultables, jamais reprenables.
// Aucune donnée propre : tout vient de LuxaTrainingLog. Changer de programme se
// fait sur la page du programme (« J'ai terminé ce programme », « Abandonner »).
(() => {
  const pillarsBody = document.querySelector("[data-programs-pillars]");
  const historyBody = document.querySelector("[data-history-past]");
  if (!pillarsBody && !historyBody) return;
  const Log = window.LuxaTrainingLog;
  if (!Log) throw new Error("Mes programmes et l'historique nécessitent js/training-log.js.");
  const status = document.querySelector("[data-programs-status]");

  // Clé du journal (jamais renommée) -> nom affiché et page.
  const PROGRAMS = {
    physique: { name: "Musculation", page: "physique.html" },
    sbd: { name: "Force (SBD)", page: "force.html" },
    running: { name: "Course à pied", page: "course.html" },
    hyrox: { name: "HYROX", page: "hyrox.html" },
    hybrid: { name: "HYROX", page: "hybride.html" },
    nutrition: { name: "Nutrition", page: "nutrition.html" },
    mentalite: { name: "Mentalité", page: "mentalite.html" },
  };
  const NUTRITION_MODES = { masse: "Prise de masse", seche: "Sèche", maintien: "Maintien calorique" };
  const FORMULAS = {
    hyrox: "Formule 1 séance par jour",
    hybrid: "Formule 2 séances par jour : course le matin, salle le soir",
  };

  // Catégories proposées quand le pilier n'a pas de programme en cours.
  const CATALOG = {
    entrainement: [
      { name: "Musculation", text: "Hypertrophie et force : des séances construites pour toi.", page: "physique.html" },
      { name: "Force (SBD)", text: "Squat, développé couché, soulevé de terre, jusqu'à ta date.", page: "force.html" },
      { name: "Course à pied", text: "Du 5 km au marathon, à partir de tes chronos.", page: "course.html" },
      { name: "HYROX", text: "1 séance par jour : stations et course.", page: "hyrox.html" },
      { name: "HYROX", text: "2 séances par jour : course le matin, salle le soir.", page: "hybride.html" },
    ],
    nutrition: [
      { name: "Sèche", text: "Perdre du gras en gardant ta force.", page: "nutrition.html" },
      { name: "Maintien calorique", text: "Manger ce que tu dépenses, avec un menu adapté.", page: "nutrition.html" },
      { name: "Prise de masse", text: "Prendre du muscle avec un surplus maîtrisé.", page: "nutrition.html" },
    ],
  };
  const PILLARS = [
    {
      key: "entrainement",
      title: "Entraînement",
      intro: "Un programme d'entraînement à la fois.",
      change: "Pour en changer, termine-le ou abandonne-le depuis sa page, puis choisis le suivant ici.",
    },
    {
      key: "nutrition",
      title: "Nutrition",
      intro: "Ton plan alimentaire, en parallèle de ton entraînement.",
      change: "Pour changer d'objectif, termine ou abandonne ce plan depuis sa page, puis valide le nouveau.",
    },
    { key: "mentalite", title: "Mentalité", intro: "Ta préparation mentale.", change: "" },
  ];

  const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  };
  const arrow = (text) => {
    const span = el("span", "", text);
    span.setAttribute("aria-hidden", "true");
    return span;
  };
  // « 1er décembre 2026 », « 5 octobre 2026 ».
  const formatDate = (iso) =>
    new Date(`${iso}T00:00:00`).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" }).replace(/^1 /, "1er ");

  // ---- Mes programmes -----------------------------------------------------------
  function detail(program, active) {
    if (program === "nutrition") return NUTRITION_MODES[active.settings?.mode] || "";
    if (program === "hybrid") return active.settings?.perDay === 1 ? FORMULAS.hyrox : FORMULAS.hybrid;
    return FORMULAS[program] || "";
  }

  function activeCard(program, active) {
    const { name, page } = PROGRAMS[program];
    const card = el("article", "dashboard-form coach-card member-program programs-active");
    card.dataset.activeProgram = program;
    const heading = el("h3", "", name);
    heading.id = `programs-active-${program}`;
    card.setAttribute("aria-labelledby", heading.id);
    card.append(el("p", "eyebrow", "Programme en cours"), heading);
    const line = detail(program, active);
    if (line) card.append(el("p", "programs-active-detail", line));
    card.append(el("p", "programs-active-since", `Depuis le ${formatDate(active.since)}`));
    const actions = el("div", "coach-actions");
    const go = el("a", "btn btn-primary", "Voir mon programme ");
    go.href = `${page}#programme`;
    go.append(arrow("↗"));
    actions.append(go);
    card.append(actions);
    return card;
  }

  function catalog(pillar) {
    const grid = el("nav", "program-grid programs-catalog");
    grid.setAttribute("aria-label", `Choisir un programme : ${pillar.title}`);
    CATALOG[pillar.key].forEach(({ name, text, page }) => {
      const card = el("a", "program-card");
      card.href = `${page}#programme`;
      const go = el("span", "program-card-link", "Commencer ");
      go.append(arrow("→"));
      card.append(el("h3", "", name), el("p", "", text), go);
      grid.append(card);
    });
    return grid;
  }

  function pillarSection(pillar) {
    const section = el("section", "programs-pillar");
    section.id = pillar.key;
    const heading = el("h2", "", pillar.title);
    heading.id = `pillar-${pillar.key}`;
    section.setAttribute("aria-labelledby", heading.id);
    section.append(heading, el("p", "field-hint", pillar.intro));
    const active = Log.activeOfPillar(pillar.key);
    if (active.length) {
      const grid = el("div", "member-home-grid programs-active-grid");
      active.forEach((program) => grid.append(activeCard(program, Log.activeProgram(program))));
      section.append(grid);
      // Paire validée avant la règle d'un programme par pilier : gardée telle quelle.
      if (active.length > 1) {
        section.append(el("p", "field-hint", "Ces programmes ont été validés avant la règle d'un programme à la fois : ils restent suivis jusqu'à leur fin."));
      }
      if (pillar.change) section.append(el("p", "field-hint", pillar.change));
    } else if (CATALOG[pillar.key]) {
      section.append(catalog(pillar));
    } else {
      const soon = el("div", "programs-soon");
      soon.append(el("p", "member-home-empty", "Bientôt disponible"), el("p", "field-hint", "Les programmes de préparation mentale arrivent bientôt sur LUXA FIT."));
      section.append(soon);
    }
    return section;
  }

  // ---- Historique ---------------------------------------------------------------
  function historyList() {
    const past = Log.pastPrograms();
    if (!past.length) return el("p", "member-home-empty", "Aucun programme terminé ou abandonné pour l'instant.");
    const list = el("ol", "history-list");
    past.forEach((entry) => {
      const item = el("li", "dashboard-form history-item");
      item.dataset.pastProgram = entry.program;
      const head = el("div", "history-item-head");
      const completed = entry.reason === "completed";
      head.append(el("h3", "", PROGRAMS[entry.program]?.name || entry.program), el("span", `history-state is-${completed ? "completed" : "abandoned"}`, completed ? "Terminé" : "Abandonné"));
      item.append(head, el("p", "history-dates", `Du ${formatDate(entry.since)} au ${formatDate(entry.until)}`));
      if (completed && entry.closedBy === "auto") item.append(el("p", "field-hint", "Clôturé automatiquement à la fin du plan."));
      list.append(item);
    });
    return list;
  }

  // ---- Rendu --------------------------------------------------------------------
  function render(announce) {
    if (pillarsBody) pillarsBody.replaceChildren(...PILLARS.map(pillarSection));
    if (historyBody) historyBody.replaceChildren(historyList());
    if (status && announce) status.textContent = "Tes programmes sont à jour.";
  }

  // Programme arrivé au bout (date de fin) : clôturé avant l'affichage.
  Log.settle();
  render(false);
  window.addEventListener("luxafit:accountchange", () => render(false));
  window.addEventListener("luxafit:trainingchange", () => render(true));
  // Données distantes ou autre onglet (key: null : tout a changé).
  window.addEventListener("storage", () => render(false));
})();
