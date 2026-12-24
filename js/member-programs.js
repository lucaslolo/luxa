// « Mes programmes » (programmes.html, [data-programs-pillars]) et « Historique »
// (historique.html) : les programmes du membre rangés par pilier (refonte,
// R-B). Un programme en cours par pilier, avec le lien vers sa page ; sans
// programme, les catégories du pilier. L'historique (R-H1) réunit les courbes
// de progression (LuxaTrainingCharts), les records datés et les programmes en
// cours ou terminés (jamais les abandonnés, qui restent dans le journal) avec
// leur bilan (LuxaProgramResult) et leurs séances, et la progression par station
// HYROX : consultables, jamais reprenables. Aucune donnée propre : tout vient de
// LuxaTrainingLog. Un programme s'abandonne ici (avec confirmation) ou sur sa page, qui propose aussi
// « J'ai terminé ce programme ».
(() => {
  const pillarsBody = document.querySelector("[data-programs-pillars]");
  const historyBody = document.querySelector("[data-history-past]");
  const progressBody = document.querySelector("[data-history-progress]");
  const recordsBody = document.querySelector("[data-history-records]");
  const stationsBody = document.querySelector("[data-history-stations]");
  const runsBlock = document.querySelector("[data-history-runs-block]");
  if (!pillarsBody && !historyBody) return;
  const Log = window.LuxaTrainingLog;
  if (!Log) throw new Error("Mes programmes et l'historique nécessitent js/training-log.js.");
  const status = document.querySelector("[data-programs-status]");
  // Programmes dont l'objectif daté est effacé avec eux (mes programmes seulement).
  const Goals = window.LuxaGoals;
  const GOAL_PROGRAMS = ["sbd", "running", "hyrox", "hybrid"];
  // Badges du membre, sur les cartes des programmes et des records.
  const Performance = window.luxaFitPerformance;
  const Engine = window.LuxaPhysiqueEngine;
  if (pillarsBody && (!Goals || !Performance || !Engine)) throw new Error("Mes programmes nécessite js/training-goals.js, js/performance.js et js/physique-engine.js.");
  // Confirmation d'abandon ouverte : la fin d'une synchronisation ne la referme pas.
  let confirming = false;

  // Clé du journal (jamais renommée) -> nom affiché et page.
  const PROGRAMS = {
    physique: { name: "Musculation", page: "physique.html" },
    sbd: { name: "Force (SBD)", page: "force.html" },
    running: { name: "Course à pied", page: "course.html" },
    hyrox: { name: "HYROX", page: "hyrox.html" },
    hybrid: { name: "HYROX", page: "hyrox.html?formule=2" },
    nutrition: { name: "Nutrition", page: "nutrition.html" },
    mentalite: { name: "Mentalité", page: "mentalite.html" },
  };
  const NUTRITION_MODES = { masse: "Prise de masse", seche: "Sèche", maintien: "Maintien calorique" };
  const FORMULAS = {
    hyrox: "Formule 1 séance par jour",
    hybrid: "Formule 2 séances par jour : course le matin, salle le soir",
  };

  // Couleur de la carte, sport de son badge et semaine type (les mêmes que dans
  // training.html) : g salle, r course, b les deux, - repos.
  const LOOKS = {
    physique: { sport: "physique", tone: "gym", week: "gg-gg--" },
    sbd: { sport: "strength", tone: "gym", week: "g-g-g--" },
    running: { sport: "running", tone: "run", week: "r-r-rr-" },
    hyrox: { sport: "hyrox", tone: "both", week: "bbbbbb-" },
    hybrid: { sport: "hyrox", tone: "both", week: "bbbbbb-" },
    nutrition: { tone: "nutrition" },
    mentalite: { tone: "mindset" },
  };
  const SPORT_NAMES = { physique: "Musculation", strength: "Force", running: "Course", hyrox: "HYROX" };
  const SPORT_KEYS = { strength: ["bench", "squat", "deadlift"], running: ["fiveKm", "tenKm", "halfMarathon", "marathon"], hyrox: ["hyrox"] };
  const WEEK_MARKS = { g: "is-gym", r: "is-run", b: "is-both" };
  // Calories du plan face à la dépense du jour.
  const ENERGY = { seche: "Sous ta dépense", maintien: "Égal à ta dépense", masse: "Au-dessus de ta dépense" };

  // Catégories proposées quand le pilier n'a pas de programme en cours.
  const CATALOG = {
    entrainement: [
      { program: "physique", name: "Musculation", text: "Hypertrophie et force : des séances construites pour toi.", page: "physique.html" },
      { program: "sbd", name: "Force (SBD)", text: "Squat, développé couché, soulevé de terre, jusqu'à ta date.", page: "force.html" },
      { program: "running", name: "Course à pied", text: "Du 5 km au marathon, à partir de tes chronos.", page: "course.html" },
      { program: "hyrox", name: "HYROX", text: "Course, force et stations, à 1 ou 2 séances par jour.", page: "hyrox.html" },
    ],
    nutrition: [
      { energy: "seche", name: "Sèche", text: "Perdre du gras en gardant ta force.", page: "nutrition.html" },
      { energy: "maintien", name: "Maintien calorique", text: "Manger ce que tu dépenses, avec un menu adapté.", page: "nutrition.html" },
      { energy: "masse", name: "Prise de masse", text: "Prendre du muscle avec un surplus maîtrisé.", page: "nutrition.html" },
    ],
  };
  const PILLARS = [
    {
      key: "entrainement",
      title: "Entraînement",
      intro: "Un programme d'entraînement à la fois.",
      change: "Pour en changer, termine-le depuis sa page ou abandonne-le ici, puis choisis le suivant.",
    },
    {
      key: "nutrition",
      title: "Nutrition",
      intro: "Ton plan alimentaire, en parallèle de ton entraînement.",
      change: "Pour changer d'objectif, termine ce plan depuis sa page ou abandonne-le ici, puis valide le nouveau.",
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

  // Rang actuel du membre dans un sport, comme dans « Mes badges » ; null sans rang.
  function rankOf(sport) {
    if (sport === "physique") {
      const { provisional, rank } = Engine.generalRank(Log.assessments());
      return provisional ? null : rank;
    }
    const amounts = Object.fromEntries(SPORT_KEYS[sport].map((key) => [key, Performance.getAmount(key)]));
    return Performance.getObtainedRanks(amounts)[sport].at(-1)?.key ?? null;
  }
  function rankBadge(program) {
    const { sport } = LOOKS[program];
    const rank = rankOf(sport);
    const box = el("span", "programs-rank");
    box.dataset.rankSystem = sport;
    const badge = el("span", `rank-logo rank-${rank ?? "unranked"}`);
    const mark = el("span", "rank-logo-mark");
    mark.setAttribute("aria-hidden", "true");
    badge.append(mark, el("span", "visually-hidden", `Ton rang ${SPORT_NAMES[sport]} :`), el("span", "rank-logo-name", rank ? Performance.getRankName(rank) : "Pas encore de rang"));
    box.append(badge);
    return box;
  }
  function weekGlyph(program) {
    const glyph = el("span", "week-glyph");
    glyph.setAttribute("aria-hidden", "true");
    [...LOOKS[program].week].forEach((day) => glyph.append(el("i", WEEK_MARKS[day] ?? "")));
    return glyph;
  }
  function energyGauge(mode) {
    const gauge = el("span", `programs-energy is-${mode}`);
    const line = el("span", "programs-energy-line");
    line.setAttribute("aria-hidden", "true");
    line.append(el("i"));
    gauge.append(line, el("span", "programs-energy-text", ENERGY[mode]));
    return gauge;
  }
  // Semaine en cours d'un plan daté ; null sans date de fin ou sans calendrier.
  function planWeeks(agenda) {
    if (!agenda?.end || !agenda.counts.length) return null;
    const today = localDay(new Date().toISOString());
    const total = agenda.counts.length;
    const current = Math.min(total, Math.max(1, Math.floor(Log.daysFrom(agenda.start, today) / 7) + 1));
    const box = el("div", "programs-weeks");
    const line = el("span", "programs-weeks-line");
    line.setAttribute("aria-hidden", "true");
    for (let week = 1; week <= total; week += 1) line.append(el("i", week < current ? "is-past" : week === current ? "is-current" : ""));
    box.append(el("p", "programs-weeks-text", `Semaine ${current} sur ${total}`), line);
    return box;
  }

  // Confirmation de l'abandon, comme sur la page du programme
  // (js/program-lock.js) : l'objectif daté du programme part avec lui.
  function abandonConfirm({ program, name, plan, actions, abandon }) {
    const box = el("div", "program-lock-confirm");
    box.hidden = true;
    box.setAttribute("role", "group");
    box.setAttribute("aria-label", `Confirmer l'abandon du programme ${name}`);
    const yes = el("button", "btn btn-outline programs-abandon", "Oui, abandonner");
    yes.type = "button";
    const no = el("button", "btn btn-outline", "Garder mon programme");
    no.type = "button";
    const choices = el("div", "program-lock-actions");
    choices.append(no, yes);
    box.append(
      el("p", "", `Abandonner ton programme ${name} ? Tes séances validées restent enregistrées, et tu pourras en créer un nouveau.`),
      choices,
    );
    const toggle = (open) => {
      confirming = open;
      actions.hidden = open;
      box.hidden = !open;
      (open ? no : abandon).focus();
    };
    abandon.addEventListener("click", () => toggle(true));
    no.addEventListener("click", () => toggle(false));
    yes.addEventListener("click", () => {
      confirming = false;
      try {
        Log.abandon(program, plan);
        if (GOAL_PROGRAMS.includes(program) && Goals.load(program)) Goals.clear(program);
      } catch (error) {
        console.warn("Programme non abandonné.", error);
        if (status) status.textContent = "Le programme n'a pas pu être abandonné. Réessaie.";
        return;
      }
      if (status) status.textContent = `Programme ${name} abandonné. Tes séances validées restent enregistrées.`;
      const title = document.getElementById(`pillar-${Log.pillarOf(program)}`);
      if (title) {
        title.tabIndex = -1;
        title.focus();
      }
    });
    return box;
  }

  function activeCard(program, active) {
    const { name, page } = PROGRAMS[program];
    const card = el("article", "dashboard-form coach-card member-program programs-active");
    card.dataset.activeProgram = program;
    card.dataset.tone = LOOKS[program].tone;
    const heading = el("h3", "", name);
    heading.id = `programs-active-${program}`;
    card.setAttribute("aria-labelledby", heading.id);
    card.append(el("p", "eyebrow", "Programme en cours"), heading);
    const line = detail(program, active);
    if (line) card.append(el("p", "programs-active-detail", line));
    card.append(el("p", "programs-active-since", `Depuis le ${formatDate(active.since)}`));
    if (LOOKS[program].sport) card.append(rankBadge(program));
    if (ENERGY[active.settings?.mode] && program === "nutrition") card.append(energyGauge(active.settings.mode));
    const weeks = planWeeks(active.agenda);
    if (weeks) card.append(weeks);
    const actions = el("div", "coach-actions");
    const go = el("a", "btn btn-primary", "Voir mon programme ");
    go.href = `${page}#programme`;
    const out = arrow("↗︎");
    out.className = "link-arrow";
    go.append(out);
    const abandon = el("button", "btn btn-outline programs-abandon", "Abandonner le programme");
    abandon.type = "button";
    actions.append(go, abandon);
    card.append(actions, abandonConfirm({ program, name, plan: active.agenda?.plan, actions, abandon }));
    return card;
  }

  function catalog(pillar) {
    const grid = el("nav", "program-grid programs-catalog");
    grid.setAttribute("aria-label", `Choisir un programme : ${pillar.title}`);
    CATALOG[pillar.key].forEach(({ program, energy, name, text, page }) => {
      const card = el("a", "program-card");
      card.dataset.tone = LOOKS[program ?? "nutrition"].tone;
      card.href = `${page}#programme`;
      const go = el("span", "program-card-link", "Commencer ");
      go.append(arrow("→"));
      card.append(el("h3", "", name));
      card.append(...(program ? [rankBadge(program), weekGlyph(program)] : [energyGauge(energy)]), el("p", "", text), go);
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
  const VERDICTS = { reussie: "Séance réussie", partielle: "Séance partielle", ratee: "Séance ratée", absente: "Non effectuée" };
  // Records du registre (kg, secondes ou mètres) : nom et format d'affichage.
  const RECORDS = {
    squat: ["Squat", "kg"],
    bench: ["Développé couché", "kg"],
    deadlift: ["Soulevé de terre", "kg"],
    fiveKm: ["5 km", "time"],
    tenKm: ["10 km", "time"],
    halfMarathon: ["Semi-marathon", "time"],
    marathon: ["Marathon", "time"],
    hyrox: ["HYROX", "time"],
    runTest: ["Test de 12 minutes", "m"],
  };
  const number = (value) => new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 1 }).format(value);
  function duration(seconds) {
    const total = Math.round(seconds);
    const [h, m, sec] = [Math.floor(total / 3600), Math.floor((total % 3600) / 60), total % 60];
    const pad = (value) => String(value).padStart(2, "0");
    return h ? `${h}:${pad(m)}:${pad(sec)}` : `${m}:${pad(sec)}`;
  }
  const formatRecord = (unit, value) => (unit === "kg" ? `${number(value)} kg` : unit === "m" ? `${number(value)} m` : duration(value));
  // Jour local d'une séance (son heure est en UTC).
  const localDay = (iso) => {
    const date = new Date(iso);
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
  };

  // Programme d'entraînement en cours, dont dépendent les courbes. null : aucun,
  // ou deux validés avant la règle d'un seul à la fois (toutes les courbes).
  function currentTraining() {
    const active = Log.activeOfPillar("entrainement");
    return active.length === 1 ? active[0] : null;
  }

  function progress(program) {
    if (program) return [el("p", "field-hint", `Programme en cours : ${PROGRAMS[program].name}.`), ...window.LuxaTrainingCharts.panel(program)];
    const charts = window.LuxaTrainingCharts?.grid() ?? null;
    return [charts || el("p", "member-home-empty", "Aucune courbe pour l'instant : valide des séances pour voir ta progression.")];
  }

  // Une carte par record, illustrée comme dans Mes données (badge, barre chargée ou
  // cadran d'allure) : le dernier noté d'abord, les précédents repliés dessous. Un
  // record effacé (valeur nulle) n'est pas affiché. Une performance sans registre
  // (notée avant lui) a sa carte, sans date.
  const HYROX_BADGE = "badge-hyrox-coureur";
  function recordCard(key, entries) {
    const Drawings = window.LuxaPerformanceDrawings;
    const [name, unit] = RECORDS[key];
    const [last, ...older] = entries;
    const card = el("li", "history-record performance-mark");
    card.dataset.record = key;
    card.append(el("span", "history-record-name", name));
    const head = el("span", "performance-mark-head");
    const text = el("span", "performance-mark-text");
    text.append(el("strong", "history-record-value performance-mark-value", formatRecord(unit, last.value)));
    head.append(text);
    card.append(head);
    if (key !== "runTest") {
      const position = Drawings.place(key, last.value);
      text.append(el("span", `performance-rank${position.rank ? ` rank-${position.rank}` : ""}`, position.rank ? Performance.getRankName(position.rank) : "Avant Bronze"));
      head.prepend(Drawings.medal(key === "hyrox" ? HYROX_BADGE : `${unit === "kg" ? "mouvement" : "distance"}-${key}`, position.rank));
      if (unit === "kg") card.append(Drawings.barbell(last.value));
      if (Drawings.DISTANCES[key]) {
        const dial = el("span", "performance-dial-wrap");
        const center = el("span", "performance-dial-text");
        center.append(el("strong", "", duration(last.value / Drawings.DISTANCES[key])), el("span", "", "min/km"));
        dial.append(Drawings.dial(position), center);
        card.append(dial);
      } else card.append(Drawings.ladder(position));
      card.append(el("span", "performance-mark-goal", position.next ? `${Performance.getRankName(position.next.key)} : ${Drawings.show(key, position.next.value)}` : "Rang maximal atteint"));
    }
    card.append(el("span", "history-record-meta", recordMeta(unit, last)));
    if (older.length) {
      const details = el("details", "history-record-older");
      const list = el("ol");
      older.forEach((entry) => list.append(el("li", "", `${formatRecord(unit, entry.value)} · ${recordMeta(unit, entry)}`)));
      details.append(el("summary", "", older.length > 1 ? `Mes ${older.length} records précédents` : "Mon record précédent"), list);
      card.append(details);
    }
    return card;
  }
  function recordMeta(unit, entry) {
    if (!entry.on) return "Date inconnue";
    const meta = [`Le ${formatDate(entry.on)}`];
    if (entry.previous) meta.push(`avant : ${formatRecord(unit, entry.previous)}`);
    if (entry.source === "seance") meta.push("tiré d'une séance");
    return meta.join(" · ");
  }
  function recordList() {
    const all = Log.records();
    const byKey = new Map();
    [...all].reverse().forEach((entry) => {
      if (entry.value === null || !RECORDS[entry.key]) return;
      byKey.set(entry.key, [...(byKey.get(entry.key) ?? []), entry]);
    });
    if (Performance.hasPerformance())
      Object.keys(RECORDS).forEach((key) => {
        const value = key === "runTest" ? null : Performance.getAmount(key);
        if (value && !all.some((entry) => entry.key === key)) byKey.set(key, [{ value, on: null }]);
      });
    if (!byKey.size) return el("p", "member-home-empty", "Aucun record enregistré pour l'instant.");
    const list = el("ol", "history-records");
    byKey.forEach((entries, key) => list.append(recordCard(key, entries)));
    return list;
  }

  // Séances d'un programme : celles entre son départ et sa clôture (sans clôture
  // s'il est en cours), de la plus ancienne à la plus récente.
  function pastSessions(entry) {
    const sessions = Log.list(entry.program)
      .filter((session) => {
        const day = localDay(session.date);
        return day >= entry.since && (!entry.until || day <= entry.until);
      })
      .sort((a, b) => a.date.localeCompare(b.date));
    const details = el("details", "history-sessions");
    const done = sessions.filter(Log.isPerformed).length;
    details.append(el("summary", "", sessions.length ? `Voir les séances (${done} faite${done > 1 ? "s" : ""} sur ${sessions.length} enregistrée${sessions.length > 1 ? "s" : ""})` : "Aucune séance enregistrée"));
    if (!sessions.length) return details;
    const list = el("ol", "history-session-list");
    sessions.forEach((session) => {
      const verdict = Log.sessionVerdict(session);
      const row = el("li", "history-session");
      row.append(
        el("span", "history-session-date", formatDate(localDay(session.date))),
        el("span", "history-session-title", session.title),
        el("span", `member-program-verdict is-${verdict}`, VERDICTS[verdict]),
      );
      list.append(row);
    });
    details.append(list);
    return details;
  }

  function historyList() {
    const active = PILLARS.flatMap(({ key }) => Log.activeOfPillar(key)).map((program) => ({ program, since: Log.activeProgram(program).since }));
    const completed = Log.pastPrograms().filter((entry) => entry.reason === "completed");
    if (!active.length && !completed.length) return el("p", "member-home-empty", "Aucun programme en cours ou terminé pour l'instant.");
    const list = el("ol", "history-list");
    [...active, ...completed].forEach((entry) => {
      const item = el("li", "dashboard-form history-item");
      item.dataset.pastProgram = entry.program;
      const running = !entry.until;
      const head = el("div", "history-item-head");
      head.append(el("h3", "", PROGRAMS[entry.program]?.name || entry.program), el("span", `history-state is-${running ? "active" : "completed"}`, running ? "En cours" : "Terminé"));
      item.append(head, el("p", "history-dates", running ? `Depuis le ${formatDate(entry.since)}` : `Du ${formatDate(entry.since)} au ${formatDate(entry.until)}`));
      if (entry.closedBy === "auto") item.append(el("p", "field-hint", "Clôturé automatiquement à la fin du plan."));
      // Programme daté terminé : résultat final et bilan.
      const debrief = running ? null : window.LuxaProgramResult?.debriefOf(entry);
      if (debrief) item.append(window.LuxaProgramResult.debriefCard(debrief, 4));
      item.append(pastSessions(entry));
      list.append(item);
    });
    return list;
  }

  // ---- Rendu --------------------------------------------------------------------
  function render(announce) {
    if (pillarsBody) pillarsBody.replaceChildren(...PILLARS.map(pillarSection));
    if (historyBody) historyBody.replaceChildren(historyList());
    const program = currentTraining();
    if (progressBody) progressBody.replaceChildren(...progress(program));
    if (recordsBody) recordsBody.replaceChildren(recordList());
    if (stationsBody) {
      // Un programme en cours ne montre que sa discipline.
      const isHyrox = ["hyrox", "hybrid"].includes(program);
      const stations = program && !isHyrox ? null : window.LuxaHyroxStations.panel({ title: false, always: isHyrox });
      stationsBody.replaceChildren(...(stations ? [stations] : []));
      stationsBody.closest("[data-history-stations-block]").hidden = !stations;
    }
    // js/garmin-runs.js décide si ses courses existent.
    runsBlock?.toggleAttribute("data-off-program", ["sbd", "physique"].includes(program));
    if (status && announce) status.textContent = "Tes programmes sont à jour.";
  }

  // Programme arrivé au bout (date de fin) : clôturé avant l'affichage.
  Log.settle();
  render(false);
  window.addEventListener("luxafit:accountchange", () => {
    if (!confirming) render(false);
  });
  window.addEventListener("luxafit:trainingchange", () => render(true));
  // La prévision dépend de l'objectif et des records, les stations de la course notée.
  if (progressBody) ["luxafit:goalchange", "luxafit:performancechange", "luxafit:hyroxchange"].forEach((name) => window.addEventListener(name, () => render(false)));
  // Données distantes ou autre onglet (key: null : tout a changé).
  window.addEventListener("storage", () => render(false));
})();
