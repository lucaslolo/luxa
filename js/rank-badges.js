// « Mes badges » (Dashboard) : les sept rangs de chaque sport, avec la date de
// ceux qui sont obtenus ; les autres sont grisés, « À débloquer ». Sous chaque
// sport, les mêmes rangs pour chaque mouvement ou distance.
//
// Aucune donnée propre : les badges viennent des performances actuelles (mêmes
// règles que « Mes niveaux d'entraînement »), les dates du registre des records
// (js/training-log.js). Musculation : rangs et dates viennent des notes
// musculaires complètes (js/physique-engine.js). Une date que le registre ne
// permet pas d'établir reste inconnue : elle n'est jamais estimée.
(() => {
  const root = document.querySelector("[data-badges]");
  if (!root) return;
  const Performance = window.luxaFitPerformance;
  const Log = window.LuxaTrainingLog;
  const Engine = window.LuxaPhysiqueEngine;
  if (!Performance || !Log || !Engine) throw new Error("Les badges nécessitent js/performance.js, js/training-log.js et js/physique-engine.js.");

  const SYSTEMS = {
    physique: { label: "Musculation", empty: "Note tes muscles dans Performances, section Musculation, pour obtenir ton premier badge." },
    strength: { label: "Force", keys: ["bench", "squat", "deadlift"], empty: "Enregistre tes trois charges (développé couché, squat, soulevé de terre) pour obtenir ton premier badge." },
    running: { label: "Course", keys: ["fiveKm", "tenKm", "halfMarathon", "marathon"], empty: "Enregistre un chrono de course pour obtenir ton premier badge." },
    hyrox: { label: "HYROX", keys: ["hyrox"], empty: "Termine une course HYROX et enregistre ton chrono pour obtenir ton premier badge." },
  };
  // Sous-badges : une performance à la fois.
  const PARTS = {
    strength: { label: "Par mouvement", names: { squat: "Squat", bench: "Développé couché", deadlift: "Soulevé de terre" } },
    running: { label: "Par distance", names: { fiveKm: "5 km", tenKm: "10 km", halfMarathon: "Semi-marathon", marathon: "Marathon" } },
  };
  const RANK_KEYS = ["bronze", "argent", "or", "elite", "champion", "chad", "ultime"];

  const pad = (value) => String(value).padStart(2, "0");
  function localDay(dateTime) {
    const date = new Date(dateTime);
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  }
  // Espaces insécables : la date ne se coupe pas sur deux lignes.
  const displayDay = (day) => new Date(`${day}T12:00:00`).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" }).replace(/ /g, "\u00a0");

  // Performances du sport après chaque jour où l'une d'elles a changé. Le
  // premier état (on: null) précède le registre. null si le registre ne mène pas
  // aux performances actuelles (record non daté).
  function history(keys, records) {
    const start = {};
    const kept = [];
    for (const key of keys) {
      const entries = records.filter((entry) => entry.key === key);
      const current = Performance.getAmount(key);
      if (entries.length && entries.at(-1).value !== current) return null;
      start[key] = entries.length ? entries[0].previous : current;
      // Noté plus tard, pour le même jour ou un jour antérieur : c'est une correction.
      kept.push(...entries.filter((entry, index) => !entries.slice(index + 1).some((later) => later.on <= entry.on)));
    }
    const states = [{ on: null, amounts: start }];
    [...new Set(kept.map(({ on }) => on))].sort().forEach((on) => {
      const changes = kept.filter((entry) => entry.on === on).map(({ key, value }) => [key, value]);
      states.push({ on, amounts: { ...states.at(-1).amounts, ...Object.fromEntries(changes) } });
    });
    return states;
  }

  // Rangs atteints avec ces performances. Un mouvement de force se juge seul ;
  // une distance seule suit déjà la règle de la course.
  function obtainedRanks(system, amounts) {
    const [key, ...others] = Object.keys(amounts);
    if (system === "strength" && !others.length) return Performance.getObtainedLiftRanks(key, amounts[key]);
    return Performance.getObtainedRanks(amounts)[system];
  }

  // Badges obtenus d'un sport, ou d'une seule de ses performances :
  // [{ key, date }]. Un rang est daté du jour depuis
  // lequel les performances le tiennent sans interruption : une valeur baissée
  // est une correction.
  function badgesOf(system, keys = SYSTEMS[system].keys) {
    if (system === "physique") return physiqueBadges();
    const now = Object.fromEntries(keys.map((key) => [key, Performance.getAmount(key)]));
    const all = Log.records();
    const records = all.filter((entry) => keys.includes(entry.key));
    const states = (history(keys, records) ?? []).map((state) => ({ ...state, ranks: obtainedRanks(system, state.amounts).map(({ key }) => key) }));

    // Une performance antérieure au registre n'a pas de date : elle ne prouve
    // rien avant le premier record daté.
    const undated = states.length > 0 && Object.values(states[0].amounts).some((value) => value !== null);
    const firstDay = all.length ? localDay(all[0].at) : null;

    function dateOf(rank) {
      const reached = states[states.findLastIndex(({ ranks }) => !ranks.includes(rank)) + 1];
      if (!reached?.on || (undated && reached.on < firstDay)) return "Date inconnue";
      // Première valeur, laissée à la date du jour : peut-être un ancien record.
      const typed = records.some((entry) => entry.on === reached.on && entry.previous === null && entry.source === "saisie" && localDay(entry.at) === entry.on);
      return `${typed ? "Enregistré" : "Obtenu"} le ${displayDay(reached.on)}`;
    }
    return obtainedRanks(system, now).map(({ key }) => ({ key, date: dateOf(key) }));
  }

  // Musculation : rangs jusqu'à celui des dernières notes complètes, datés du
  // jour depuis lequel les notes les tiennent sans interruption.
  function physiqueBadges() {
    const keys = Engine.ASSESSMENT_RANKS.map(({ key }) => key);
    const entries = Log.assessments()
      .map((entry) => ({ on: entry.on, rank: keys.indexOf(Engine.scoreAssessment(entry).rank) }))
      .filter(({ rank }) => rank >= 0);
    if (!entries.length) return [];
    return keys.slice(0, entries.at(-1).rank + 1).map((key, index) => {
      const reached = entries[entries.findLastIndex(({ rank }) => rank < index) + 1];
      return { key, date: `Obtenu le ${displayDay(reached.on)}` };
    });
  }

  function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
  }

  function lockIcon() {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("class", "badge-lock");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("aria-hidden", "true");
    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.setAttribute("d", "M7 10V7a5 5 0 0 1 10 0v3h2v11H5V10h2Zm2 0h6V7a3 3 0 0 0-6 0v3Z");
    svg.append(path);
    return svg;
  }

  // Sans date : le rang n'est pas encore obtenu.
  function buildBadge(key, date) {
    const item = element("li", date ? "badge-item" : "badge-item is-locked");
    const badge = element("span", `rank-logo rank-${key}`);
    const mark = element("span", "rank-logo-mark");
    mark.setAttribute("aria-hidden", "true");
    badge.append(mark, element("span", "rank-logo-name", Performance.getRankName(key)));
    item.append(badge, element("p", "badge-date", date ?? "À débloquer"));
    if (!date) item.append(lockIcon());
    return item;
  }

  function buildList(badges) {
    const list = element("ul", "badge-list");
    list.append(...RANK_KEYS.map((key) => buildBadge(key, badges.find((badge) => badge.key === key)?.date)));
    return list;
  }

  // Rang actuel du mouvement ou de la distance ; ses sept badges se déplient.
  function buildPart(system, key, name, isOpen) {
    const badges = badgesOf(system, [key]);
    const current = badges.at(-1)?.key;
    const part = element("details", "badge-part");
    part.dataset.badgePart = key;
    part.open = isOpen;
    const summary = element("summary", "badge-part-summary");
    const badge = element("span", `rank-logo ${current ? `rank-${current}` : "rank-unranked"}`);
    const mark = element("span", "rank-logo-mark");
    mark.setAttribute("aria-hidden", "true");
    const status = Performance.getAmount(key) === null ? "À renseigner" : "Pas encore de badge";
    badge.append(mark, element("span", "rank-logo-name", current ? Performance.getRankName(current) : status));
    summary.append(element("span", "badge-part-name", name), badge, element("span", "badge-part-count", `${badges.length} sur ${RANK_KEYS.length}`));
    part.append(summary, buildList(badges));
    return part;
  }

  function buildParts(system, opened) {
    if (!PARTS[system]) return [];
    const { label, names } = PARTS[system];
    const parts = element("div", "badge-parts");
    parts.append(element("h4", "", label), ...Object.entries(names).map(([key, name]) => buildPart(system, key, name, opened.includes(key))));
    return [parts];
  }

  function render() {
    const opened = [...root.querySelectorAll("[data-badge-part][open]")].map((part) => part.dataset.badgePart);
    root.replaceChildren(
      ...Object.entries(SYSTEMS).map(([system, { label, empty }]) => {
        const badges = badgesOf(system);
        const card = element("article", "badge-card");
        card.dataset.badgeSystem = system;
        const head = element("div", "badge-card-head");
        head.append(element("h3", "", label), element("p", "", `${badges.length} sur ${RANK_KEYS.length}`));
        card.append(head, ...(badges.length ? [] : [element("p", "badge-empty", empty)]), buildList(badges), ...buildParts(system, opened));
        return card;
      }),
    );
  }

  ["luxafit:trainingchange", "luxafit:performancechange", "luxafit:profilechange", "storage"].forEach((name) => window.addEventListener(name, render));
  render();
})();
