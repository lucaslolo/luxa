// Dashboard · Performances · « Musculation » : une note de 1 (bleu) à 10 (rouge) par
// groupe musculaire, sur une silhouette de face et de dos. La moyenne et le
// rang Musculation viennent de LuxaPhysiqueEngine ; chaque évaluation s'ajoute
// aux précédentes (LuxaTrainingLog.addAssessment).
// Une évaluation sans aucun groupe est refusée. Aucune donnée personnelle
// n'est insérée par innerHTML.
(() => {
  const section = document.querySelector("[data-assessment]");
  if (!section) return;
  const Log = window.LuxaTrainingLog;
  const Engine = window.LuxaPhysiqueEngine;
  if (!Log || !Engine) throw new Error("Les notes musculaires nécessitent js/training-log.js et js/physique-engine.js.");
  const rankName = (key) => window.luxaFitPerformance?.getRankName(key) || key;

  const form = section.querySelector("[data-assessment-form]");
  const map = section.querySelector("[data-assessment-map]");
  const groupsZone = section.querySelector("[data-assessment-groups]");
  const preview = section.querySelector("[data-assessment-preview]");
  const summary = section.querySelector("[data-assessment-summary]");
  const history = section.querySelector("[data-assessment-history]");
  const status = section.querySelector("[data-assessment-status]");
  const dateInput = form.elements.namedItem("on");
  const SVG = "http://www.w3.org/2000/svg";
  const MAJOR = new Set(Engine.MAJOR_GROUPS);

  const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  };
  const today = () => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  };
  const formatDay = (iso) => new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long", year: "numeric" }).format(new Date(`${iso}T12:00:00`));
  const formatNote = (value) => new Intl.NumberFormat("fr-FR", { minimumFractionDigits: value % 1 ? 1 : 0 }).format(value);
  const labelList = (groups) => groups.map((group) => Engine.GROUP_LABELS[group]).join(", ");
  // Réévaluation mensuelle : un mois après la dernière évaluation.
  function nextMonth(iso) {
    const [year, month, day] = iso.split("-").map(Number);
    const last = new Date(year, month + 1, 0).getDate();
    const date = new Date(year, month, Math.min(day, last));
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
  }
  function setStatus(message, state) {
    status.textContent = message;
    status.dataset.state = state;
  }

  // ---- Silhouette -----------------------------------------------------------
  // Côté gauche de l'écran seulement : le côté droit est son reflet. Les zones
  // sans groupe (tête, mains, genoux, pieds) restent neutres.
  const FRONT = [
    ["shoulders", "M72 70 C60 71 51 80 50 94 L52 108 C57 99 64 93 74 89 Z"],
    ["chest", "M98 74 L76 76 C71 85 71 99 77 109 C86 115 95 114 98 110 Z"],
    ["biceps", "M51 111 C47 122 46 135 48 148 L60 149 C64 135 66 120 66 102 Z"],
    ["forearms", "M48 153 C44 170 42 187 42 203 L52 205 C58 188 62 170 61 153 Z"],
    ["abs", "M98 116 L85 116 L85 137 L98 137 Z"],
    ["abs", "M98 140 L85 140 L85 161 L98 161 Z"],
    ["abs", "M98 164 L86 164 L87 186 L98 189 Z"],
    ["abs", "M81 115 C76 132 76 162 82 185 L84 186 C82 164 81 138 82 115 Z"],
    ["quads", "M85 198 C75 222 71 252 74 290 L92 292 C96 262 98 230 98 203 Z"],
    ["calves", "M75 313 C70 340 72 368 78 391 L88 391 C91 368 92 340 90 313 Z"],
  ];
  const BACK = [
    ["back", "M100 56 L86 65 L73 71 L91 86 L100 99 Z"],
    ["shoulders", "M72 72 C59 74 51 84 50 98 L53 107 C59 97 66 91 75 88 Z"],
    ["back", "M100 102 L90 89 L76 91 C73 106 77 125 86 140 L100 149 Z"],
    ["back", "M100 152 L86 143 C84 158 84 171 86 184 L100 186 Z"],
    ["triceps", "M53 110 C47 122 46 135 48 148 L60 149 C64 133 66 117 67 98 Z"],
    ["forearms", "M48 153 C44 170 42 187 42 203 L52 205 C58 188 62 170 61 153 Z"],
    ["glutes", "M100 189 L86 187 C76 194 74 211 78 224 C86 232 96 230 100 226 Z"],
    ["hamstrings", "M78 229 C74 250 74 272 76 292 L94 292 C96 272 98 250 98 230 Z"],
    ["calves", "M76 305 C68 322 70 346 78 364 C82 376 85 385 86 392 L92 392 C94 370 96 340 94 305 Z"],
  ];
  const NEUTRAL = [
    "M100 11 C111 11 117 20 117 31 C117 43 110 52 100 52 C90 52 83 43 83 31 C83 20 89 11 100 11 Z",
    "M92 52 L108 52 L109 64 L91 64 Z",
    "M40 207 L53 208 L52 226 C49 230 42 229 40 224 Z",
    "M77 296 C77 291 91 291 92 296 L91 309 C88 312 79 312 77 309 Z",
    "M78 395 L90 395 L92 409 L71 409 C71 403 74 399 78 395 Z",
  ];
  // Bassin, de face seulement (de dos, les fessiers le couvrent).
  const FRONT_NEUTRAL = ["M82 186 L98 190 L98 205 L85 199 Z"];
  // Où écrire la note de chaque groupe (reflétée à droite).
  const FRONT_NOTES = { shoulders: [61, 86], chest: [86, 97], biceps: [56, 132], forearms: [51, 180], abs: [91.5, 131], quads: [85, 250], calves: [81, 350] };
  const BACK_NOTES = { shoulders: [62, 89], back: [88, 116], triceps: [56, 132], forearms: [51, 180], glutes: [88, 212], hamstrings: [86, 264], calves: [82, 346] };
  const zones = new Map();
  const notes = new Map();
  function figure(shapes, positions, name, extra = []) {
    const wrap = el("figure", "assessment-figure");
    const svg = document.createElementNS(SVG, "svg");
    svg.setAttribute("viewBox", "30 4 140 410");
    svg.setAttribute("aria-hidden", "true");
    svg.setAttribute("focusable", "false");
    [false, true].forEach((mirrored) => {
      const side = document.createElementNS(SVG, "g");
      if (mirrored) side.setAttribute("transform", "matrix(-1 0 0 1 200 0)");
      [...NEUTRAL, ...extra].forEach((d) => {
        const path = document.createElementNS(SVG, "path");
        path.setAttribute("d", d);
        path.setAttribute("class", "body-neutral");
        side.append(path);
      });
      shapes.forEach(([group, d]) => {
        const path = document.createElementNS(SVG, "path");
        path.setAttribute("d", d);
        path.setAttribute("class", "body-zone");
        path.dataset.group = group;
        const title = document.createElementNS(SVG, "title");
        title.textContent = Engine.GROUP_LABELS[group];
        path.append(title);
        path.addEventListener("click", () => selects.get(group)?.focus());
        side.append(path);
        if (!zones.has(group)) zones.set(group, []);
        zones.get(group).push(path);
      });
      svg.append(side);
    });
    Object.entries(positions).forEach(([group, [x, y]]) => {
      [x, 200 - x].forEach((left) => {
        const text = document.createElementNS(SVG, "text");
        text.setAttribute("x", String(left));
        text.setAttribute("y", String(y));
        text.setAttribute("class", "body-note");
        svg.append(text);
        if (!notes.has(group)) notes.set(group, []);
        notes.get(group).push(text);
      });
    });
    wrap.append(svg, el("figcaption", "", name));
    return wrap;
  }

  // ---- Groupes : une liste par groupe, utilisable au clavier -----------------
  const selects = new Map();
  const NOTES = Array.from({ length: Engine.MAX_NOTE }, (_, index) => index + 1);
  function groupField(group) {
    const label = el("label", `assessment-group${MAJOR.has(group) ? " is-major" : ""}`);
    label.dataset.group = group;
    const name = el("span", "assessment-group-name", Engine.GROUP_LABELS[group]);
    if (MAJOR.has(group)) name.append(el("span", "assessment-tag", "Pour le rang"));
    const select = el("select", "sbd-level-select");
    select.name = group;
    select.append(new Option("Non noté", ""), ...NOTES.map((note) => new Option(`${note} / ${Engine.MAX_NOTE}`, String(note))));
    select.addEventListener("change", update);
    selects.set(group, select);
    label.append(name, select);
    return label;
  }
  const levels = () => Object.fromEntries([...selects].filter(([, select]) => select.value).map(([group, select]) => [group, Number(select.value)]));

  // Couleurs et aperçu de la note, à chaque changement.
  function update() {
    const muscles = levels();
    selects.forEach((select, group) => {
      const level = muscles[group];
      (zones.get(group) || []).forEach((path) => (level ? path.setAttribute("data-level", String(level)) : path.removeAttribute("data-level")));
      (notes.get(group) || []).forEach((text) => (text.textContent = level ? String(level) : ""));
      select.closest("label").dataset.level = level ? String(level) : "";
    });
    const score = Engine.scoreAssessment({ muscles });
    if (!score.valid) {
      preview.textContent = "Note au moins un muscle.";
      return;
    }
    const coverage = `${score.groups} muscle${score.groups > 1 ? "s notés" : " noté"} sur ${Engine.GROUPS.length}`;
    preview.textContent = score.complete
      ? `Moyenne : ${formatNote(score.overall)} / 10 · Rang Musculation : ${rankName(score.rank)} (${coverage}).`
      : `Moyenne : ${formatNote(score.overall)} / 10 (${coverage}). Pour obtenir ton rang, note aussi : ${labelList(score.missing)}.`;
  }

  // ---- Résumé et historique ---------------------------------------------------
  function badge(rank) {
    const logo = el("span", `rank-logo rank-${rank ?? "unranked"}`);
    const mark = el("span", "rank-logo-mark");
    mark.setAttribute("aria-hidden", "true");
    logo.append(mark, el("span", "rank-logo-name", rank ? rankName(rank) : "—"));
    return logo;
  }
  function renderSummary(entries) {
    const rank = Engine.generalRank(entries);
    const latest = entries.at(-1);
    const head = el("div", "assessment-summary-head");
    if (!rank.provisional) head.append(badge(rank.rank));
    const text = el("div");
    if (rank.provisional) {
      text.append(el("p", "assessment-summary-title", "Pas encore de rang Musculation"), el("p", "", `Note ces six muscles pour gagner ton premier badge : ${labelList(Engine.MAJOR_GROUPS)}.`));
    } else {
      text.append(el("p", "assessment-summary-title", `Moyenne : ${formatNote(rank.overall)} / 10`), el("p", "", `Rang Musculation d'après tes notes du ${formatDay(rank.from.on)}.`));
    }
    head.append(text);
    const lines = [head];
    if (latest && rank.from?.id !== latest.id) {
      const missing = Engine.scoreAssessment(latest).missing;
      lines.push(el("p", "assessment-note", `Tes notes du ${formatDay(latest.on)} sont incomplètes (il manque ${labelList(missing)}) : elles ne changent pas ton rang.`));
    }
    if (latest) {
      const next = nextMonth(latest.on);
      lines.push(el("p", "assessment-note", next <= today() ? "Un mois est passé depuis tes dernières notes : c'est le moment de les refaire." : `Prochaines notes conseillées : à partir du ${formatDay(next)}.`));
    }
    summary.replaceChildren(...lines);
  }
  // Première ligne de « Mes niveaux d'entraînement » ; les autres viennent de
  // js/performance.js. Avancement : la moyenne face au seuil du rang suivant.
  const ranksList = document.querySelector("[data-member-ranks-list]");
  function renderLevel(entries) {
    if (!ranksList) return;
    const { provisional, rank, overall } = Engine.generalRank(entries);
    const row = el("li", "member-rank");
    row.dataset.memberRank = "physique";
    const head = el("div", "member-rank-head");
    const logo = badge(provisional ? null : rank);
    logo.setAttribute("role", "img");
    logo.setAttribute("aria-label", `Rang Musculation : ${provisional ? "En progression" : rankName(rank)}`);
    head.append(el("strong", "", "Musculation"), logo);
    row.append(head);
    if (provisional) {
      row.append(el("p", "member-rank-meta", "Note tes six grands muscles pour être classé."));
    } else {
      const next = Engine.ASSESSMENT_RANKS[Engine.ASSESSMENT_RANKS.findIndex(({ key }) => key === rank) + 1];
      const value = next ? Math.min(99, Math.round((overall / next.from) * 100)) : 100;
      const track = el("div", "progress-track");
      track.setAttribute("role", "progressbar");
      track.setAttribute("aria-valuemin", "0");
      track.setAttribute("aria-valuemax", "100");
      track.setAttribute("aria-valuenow", String(value));
      track.setAttribute("aria-label", next ? `Musculation : progression vers ${rankName(next.key)}` : "Musculation : rang maximal");
      const fill = el("span");
      fill.style.setProperty("--progress", `${value}%`);
      track.append(fill);
      row.append(track, el("p", "member-rank-meta", next ? `${value} % vers ${rankName(next.key)}` : "Rang maximal atteint."));
    }
    const shown = ranksList.querySelector('[data-member-rank="physique"]');
    if (shown) shown.replaceWith(row);
    else ranksList.prepend(row);
  }
  function renderHistory(entries) {
    if (!entries.length) {
      history.hidden = true;
      history.replaceChildren();
      return;
    }
    const open = history.open;
    const items = el("ul");
    entries
      .slice()
      .reverse()
      .forEach((entry) => {
        const score = Engine.scoreAssessment(entry);
        const item = el("li");
        const title = el("strong", "", formatDay(entry.on));
        const result = score.complete ? `${formatNote(score.overall)} / 10 · ${rankName(score.rank)}` : `${formatNote(score.overall)} / 10 · incomplet`;
        const detail = Engine.GROUPS.filter((group) => entry.muscles[group])
          .map((group) => `${Engine.GROUP_LABELS[group]} ${entry.muscles[group]}`)
          .join(" · ");
        item.append(title, el("span", "vital-meta", result), el("span", "assessment-detail", detail));
        items.append(item);
      });
    history.replaceChildren(el("summary", "", `Mes notes passées (${entries.length})`), items);
    history.open = open;
    history.hidden = false;
  }
  // Le formulaire repart de la dernière évaluation (réévaluation mensuelle).
  function fill(entry) {
    selects.forEach((select, group) => {
      select.value = entry?.muscles?.[group] ? String(entry.muscles[group]) : "";
    });
    update();
  }
  function render({ refill } = {}) {
    const entries = Log.assessments();
    renderSummary(entries);
    renderLevel(entries);
    renderHistory(entries);
    if (refill) fill(entries.at(-1));
  }

  map.append(figure(FRONT, FRONT_NOTES, "Face", FRONT_NEUTRAL), figure(BACK, BACK_NOTES, "Dos"));
  // Échelle des couleurs, sous la silhouette (les notes sont aussi en chiffres).
  const scale = el("div", "assessment-scale");
  scale.setAttribute("aria-hidden", "true");
  scale.append(
    ...NOTES.map((note) => {
      const step = el("span", "", String(note));
      step.dataset.level = String(note);
      return step;
    }),
  );
  map.after(scale);
  groupsZone.append(...Engine.GROUPS.map(groupField));
  dateInput.max = today();
  dateInput.value = today();

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const muscles = levels();
    const score = Engine.scoreAssessment({ muscles });
    if (!score.valid) {
      setStatus("Note au moins un muscle avant d'enregistrer.", "error");
      selects.values().next().value.focus();
      return;
    }
    if (!dateInput.value || dateInput.value > today()) {
      setStatus("Indique la date de tes notes, au plus tard aujourd'hui.", "error");
      dateInput.focus();
      return;
    }
    const before = currentRank();
    try {
      const saved = Log.addAssessment({ on: dateInput.value, overall: score.overall, muscles });
      if (!saved) throw new Error("Évaluation refusée.");
      setStatus(score.complete ? `Notes enregistrées : ${formatNote(score.overall)} / 10, rang ${rankName(score.rank)}.` : "Notes enregistrées. Il manque des grands muscles : ton rang ne change pas.", "success");
    } catch (error) {
      console.warn("Évaluation non enregistrée.", error);
      setStatus("Impossible d'enregistrer tes notes dans ce navigateur.", "error");
      return;
    }
    celebrate(before, currentRank());
  });

  // Passage de rang en plein écran (js/rank-show.js) : seulement quand des notes
  // qui viennent d'être enregistrées font monter le rang.
  function currentRank() {
    const { provisional, rank } = Engine.generalRank(Log.assessments());
    return provisional ? null : rank;
  }
  function celebrate(from, to) {
    const index = (key) => Engine.ASSESSMENT_RANKS.findIndex((rank) => rank.key === key);
    if (index(to) > index(from)) window.LuxaRankShow?.play({ system: "physique", label: "Musculation", from, to });
  }

  render({ refill: true });
  window.addEventListener("luxafit:trainingchange", () => render());
  window.addEventListener("storage", (event) => {
    if (event.key === null || event.key === Log.STORAGE_KEY) render({ refill: event.key === null });
  });
})();
