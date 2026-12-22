// « Mes badges » (Dashboard) : les rangs obtenus par sport et leur date.
//
// Aucune donnée propre : les badges viennent des performances actuelles (mêmes
// règles que « Mes rangs »), les dates du registre des records
// (js/training-log.js). Musculation : rangs et dates viennent des notes
// musculaires complètes (js/physique-engine.js). Une date que le registre ne permet pas d'établir reste
// inconnue : elle n'est jamais estimée.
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
  const RANK_COUNT = 7;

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

  // Badges d'un sport : [{ key, name, date }]. Un rang est daté du jour depuis
  // lequel les performances le tiennent sans interruption : une valeur baissée
  // est une correction.
  function badgesOf(system) {
    if (system === "physique") return physiqueBadges();
    const { keys } = SYSTEMS[system];
    const now = Object.fromEntries(keys.map((key) => [key, Performance.getAmount(key)]));
    const all = Log.records();
    const records = all.filter((entry) => keys.includes(entry.key));
    const states = (history(keys, records) ?? []).map((state) => ({ ...state, ranks: Performance.getObtainedRanks(state.amounts)[system].map(({ key }) => key) }));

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
    return Performance.getObtainedRanks(now)[system].map(({ key, name }) => ({ key, name, date: dateOf(key) }));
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
      return { key, name: Performance.getRankName(key), date: `Obtenu le ${displayDay(reached.on)}` };
    });
  }

  function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
  }

  function buildBadge({ key, name, date }) {
    const item = element("li", "badge-item");
    const badge = element("span", `rank-logo rank-${key}`);
    const mark = element("span", "rank-logo-mark");
    mark.setAttribute("aria-hidden", "true");
    badge.append(mark, element("span", "rank-logo-name", name));
    item.append(badge, element("p", "badge-date", date));
    return item;
  }

  function render() {
    root.replaceChildren(
      ...Object.entries(SYSTEMS).map(([system, { label, empty }]) => {
        const badges = badgesOf(system);
        const card = element("article", "badge-card");
        card.dataset.badgeSystem = system;
        const head = element("div", "badge-card-head");
        head.append(element("h3", "", label), element("p", "", `${badges.length} sur ${RANK_COUNT}`));
        const list = element("ul", "badge-list");
        // Le plus haut rang d'abord.
        list.append(...badges.reverse().map(buildBadge));
        card.append(head, badges.length ? list : element("p", "badge-empty", empty));
        return card;
      }),
    );
  }

  ["luxafit:trainingchange", "luxafit:performancechange", "luxafit:profilechange", "storage"].forEach((name) => window.addEventListener(name, render));
  render();
})();
