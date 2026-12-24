// « Mes badges » (Dashboard) : les sept rangs de chaque sport, avec la date de
// ceux qui sont obtenus ; les autres sont grisés, « À débloquer ». Chacun dit ce
// qu'il demande : temps, charge ou moyenne des notes musculaires. Sous chaque
// sport, les mêmes rangs pour chaque mouvement, distance ou station HYROX, et
// pour la course HYROX avec la Roxzone.
// Toucher un badge obtenu rejoue son passage de rang (js/rank-show.js).
//
// Aucune donnée propre : les badges viennent des performances actuelles (mêmes
// règles que « Mes niveaux d'entraînement »), les dates du registre des records
// (js/training-log.js). Musculation : rangs et dates viennent des notes
// musculaires complètes (js/physique-engine.js). Une date que le registre ne
// permet pas d'établir reste inconnue : elle n'est jamais estimée. Stations
// HYROX : meilleur temps d'une station complète, noté dans une séance
// (js/hyrox-stations.js) ou dans les temps de course du Dashboard.
//
// Sur l'accueil, sans « Mes badges », il ne fournit que ses calculs
// (window.LuxaRankBadges) au détail des rangs (js/rank-detail.js).
(() => {
  const root = document.querySelector("[data-badges]");
  const Performance = window.luxaFitPerformance;
  const Log = window.LuxaTrainingLog;
  const Engine = window.LuxaPhysiqueEngine;
  const Stations = window.LuxaHyroxStations;
  const Race = window.luxaHyroxRaceData;
  const Show = window.LuxaRankShow;
  if (!Performance || !Log || !Stations || !Race || (root && (!Engine || !Show))) {
    throw new Error("Les badges nécessitent js/performance.js, js/training-log.js, js/physique-engine.js, js/hyrox-stations.js, js/hyrox-race-data.js et js/rank-show.js.");
  }

  const SYSTEMS = {
    physique: { label: "Musculation", empty: "Note tes muscles dans Mes données, Performances, section Musculation, pour obtenir ton premier badge." },
    strength: { label: "Force", keys: ["bench", "squat", "deadlift"], empty: "Enregistre tes trois charges (développé couché, squat, soulevé de terre) pour obtenir ton premier badge." },
    running: { label: "Course", keys: ["fiveKm", "tenKm", "halfMarathon", "marathon"], empty: "Enregistre un chrono de course pour obtenir ton premier badge." },
    hyrox: { label: "HYROX", keys: ["hyrox"], empty: "Termine une course HYROX et enregistre ton chrono pour obtenir ton premier badge." },
  };
  // Sous-badges : une performance à la fois. `image` : début du nom de leurs images.
  const PARTS = {
    strength: { label: "Par mouvement", image: "mouvement", names: { squat: "Squat", bench: "Développé couché", deadlift: "Soulevé de terre" } },
    running: { label: "Par distance", image: "distance", names: { fiveKm: "5 km", tenKm: "10 km", halfMarathon: "Semi-marathon", marathon: "Marathon" } },
    hyrox: {
      label: "Course et stations",
      image: "station",
      names: { runRoxzone: "Course + Roxzone", ...Stations.STATIONS },
      note: "Course + Roxzone : temps total de tes huit courses et de la Roxzone, divisé par 8. Bronze : course ou station complète terminée. Ultime : temps médian des Elite 15, les meilleurs athlètes HYROX, avec les charges Pro. Les temps des rangs entre les deux sont estimés d'après le chrono HYROX de chaque rang.",
    },
  };
  // Badges d'un sport entier : ce que le rang demande, performance par performance.
  const SHORT_NAMES = {
    strength: { squat: "Squat", bench: "Développé", deadlift: "Soulevé" },
    running: { fiveKm: "5 km", tenKm: "10 km", halfMarathon: "Semi", marathon: "Marathon" },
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

  // Temps connus d'une station complète : [{ seconds, on }], le plus ancien
  // d'abord. Tous les badges HYROX viennent de la course au meilleur chrono : son
  // temps de station remplace les autres, même s'il est moins bon. Sans lui, les
  // temps notés à l'entraînement comptent. Il n'a pas de date (on: null).
  // En doubles, les stations se partagent à deux : ces temps ne comptent pas.
  // « runRoxzone » : (course totale + Roxzone) ÷ 8, si les deux sont connues.
  function stationTimes(key) {
    const { profile, segments } = Race.getSnapshot();
    const isSolo = profile.format === "solo";
    if (key === "runRoxzone") {
      const { runTotalSeconds, roxzoneSeconds } = Race.analyze();
      if (!isSolo || runTotalSeconds === null || roxzoneSeconds === null) return [];
      return [{ seconds: Math.round((runTotalSeconds + roxzoneSeconds) / 8), on: null }];
    }
    const dated = Stations.points(key)
      .filter((point) => point.exact && (isSolo || !point.race))
      .map(({ value, date }) => ({ seconds: value, on: localDay(date) }));
    const race = segments.find((segment) => segment.key === key).seconds;
    if (!isSolo || race === null) return dated;
    // Le même temps, déjà noté dans une séance : sa date est connue.
    return [dated.find(({ seconds }) => seconds === race) ?? { seconds: race, on: null }];
  }

  // Un temps réussi reste acquis : chaque rang est daté du premier temps qui l'atteint.
  function stationBadges(key) {
    const times = stationTimes(key);
    return Performance.getStationLimits(key).flatMap((limit) => {
      const reached = times.find(({ seconds }) => limit.seconds === null || seconds <= limit.seconds);
      if (!reached) return [];
      return [{ key: limit.key, date: reached.on ? `Obtenu le ${displayDay(reached.on)}` : "Date inconnue" }];
    });
  }
  const clock = (seconds) => (seconds < 3600 ? `${Math.floor(seconds / 60)}:${pad(seconds % 60)}` : `${Math.floor(seconds / 3600)}:${pad(Math.floor((seconds % 3600) / 60))}:${pad(seconds % 60)}`);
  const decimal = (value) => value.toLocaleString("fr-FR");

  // Ce que ce rang demande, une ligne par performance. `part` : mouvement,
  // distance ou station d'un sous-badge ; sans lui, le sport entier.
  function goalsOf(system, rank, part) {
    const limitOf = (limits) => limits.find(({ key }) => key === rank);
    if (system === "physique") return [`Moyenne ${decimal(limitOf(Engine.ASSESSMENT_RANKS).from)}/10`];
    if (system === "hyrox") {
      const seconds = part ? limitOf(Performance.getStationLimits(part)).seconds : limitOf(Performance.getRankLimits("hyrox")).value;
      return [seconds === null ? (part && part !== "runRoxzone" ? "Station terminée" : "Course terminée") : clock(seconds)];
    }
    const show = (key) => {
      const { value } = limitOf(Performance.getRankLimits(key));
      return system === "strength" ? `${decimal(value)}\u00a0kg` : clock(value);
    };
    return part ? [show(part)] : Object.entries(SHORT_NAMES[system]).map(([key, name]) => `${name} ${show(key)}`);
  }

  // Badge à débloquer le plus proche : l'écart le plus petit, en part de la
  // performance, entre un mouvement, une distance, le chrono HYROX ou une station
  // et le rang juste au-dessus. null sans performance, ou si tout est obtenu.
  function next() {
    const candidates = [];
    const add = (system, part, value, limits) => {
      if (value === null || value === undefined) return;
      const isHeavierBetter = system === "strength";
      const goal = limits.find((limit) => limit.value !== null && (isHeavierBetter ? limit.value > value : limit.value < value));
      if (!goal) return;
      const gap = Math.abs(goal.value - value);
      const show = isHeavierBetter ? (amount) => `${decimal(Math.round(amount * 10) / 10)}\u00a0kg` : (amount) => clock(Math.ceil(amount));
      candidates.push({
        system,
        part,
        rank: goal.key,
        name: part ? PARTS[system].names[part] : SYSTEMS[system].label,
        share: gap / value,
        goal: show(goal.value),
        gap: isHeavierBetter ? show(gap) : `${gap < 60 ? `${Math.ceil(gap)} s` : show(gap)} à gagner`,
      });
    };
    ["strength", "running"].forEach((system) => SYSTEMS[system].keys.forEach((key) => add(system, key, Performance.getAmount(key), Performance.getRankLimits(key))));
    add("hyrox", null, Performance.getAmount("hyrox"), Performance.getRankLimits("hyrox"));
    Object.keys(PARTS.hyrox.names).forEach((key) => {
      const times = stationTimes(key).map(({ seconds }) => seconds);
      if (times.length) add("hyrox", key, Math.min(...times), Performance.getStationLimits(key).map((limit) => ({ key: limit.key, value: limit.seconds })));
    });
    return candidates.sort((a, b) => a.share - b.share)[0] ?? null;
  }

  // Détail d'un sport : une ligne par performance, avec son propre rang, sa valeur,
  // son rang suivant (`next`, null au rang maximal) et ce qu'il demande.
  // HYROX : le chrono de la course (part: null), puis la course et les stations.
  // Musculation : une seule ligne, la moyenne des dernières notes complètes.
  function detail(system) {
    if (system === "physique") {
      const { provisional, rank: current, overall } = Engine.generalRank(Log.assessments());
      const rank = provisional ? null : current;
      const next = RANK_KEYS[RANK_KEYS.indexOf(rank) + 1] ?? null;
      return [{ part: null, name: "Moyenne de tes notes", rank, value: rank ? `${decimal(overall)}\u00a0/\u00a010` : null, next, goal: next ? goalsOf(system, next)[0] : null }];
    }
    const names = Object.entries(PARTS[system].names);
    return (system === "hyrox" ? [[null, "Course complète"], ...names] : names).map(([part, name]) => {
      const isStation = system === "hyrox" && part !== null;
      const key = part ?? "hyrox";
      const times = isStation ? stationTimes(key).map(({ seconds }) => seconds) : [];
      const value = isStation ? (times.length ? Math.min(...times) : null) : Performance.getAmount(key);
      const rank = (isStation ? stationBadges(key) : badgesOf(system, [key])).at(-1)?.key ?? null;
      const next = RANK_KEYS[RANK_KEYS.indexOf(rank) + 1] ?? null;
      return {
        part,
        name,
        rank,
        value: value === null ? null : system === "strength" ? `${decimal(value)}\u00a0kg` : clock(value),
        next,
        goal: next ? goalsOf(system, next, part)[0] : null,
      };
    });
  }

  // Image et nom du rang d'un badge donné par next().
  function picture({ system, part, rank }) {
    const box = element("div", "week-badge-picture");
    box.dataset.rankSystem = system;
    const badge = element("span", `rank-logo rank-${rank}`);
    const mark = element("span", "rank-logo-mark");
    mark.setAttribute("aria-hidden", "true");
    if (part) setPartImage(mark, system, part, rank);
    badge.append(mark, element("span", "rank-logo-name", Performance.getRankName(rank)));
    box.append(badge);
    return box;
  }

  window.LuxaRankBadges = Object.freeze({ next, picture, detail });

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

  // Chaque mouvement, distance ou station a ses images, une par rang.
  const partImage = (system, part) => `${PARTS[system].image}-${part}`;
  function setPartImage(mark, system, part, rank) {
    mark.style.background = `url("assets/${partImage(system, part)}-${rank}.webp") center / 100% 100% no-repeat`;
  }

  // Sans date : le rang n'est pas encore obtenu.
  function buildBadge(system, key, date, part) {
    const item = element("li", date ? "badge-item" : "badge-item is-locked");
    const badge = element(date ? "button" : "span", `rank-logo rank-${key}`);
    const mark = element("span", "rank-logo-mark");
    mark.setAttribute("aria-hidden", "true");
    badge.append(mark, element("span", "rank-logo-name", Performance.getRankName(key)));
    if (date) {
      const label = part ? PARTS[system].names[part] : SYSTEMS[system].label;
      badge.type = "button";
      badge.setAttribute("aria-label", `${Performance.getRankName(key)}, ${label} : revoir l'animation`);
      badge.addEventListener("click", () => Show.play({ system, label, from: RANK_KEYS[RANK_KEYS.indexOf(key) - 1] ?? null, to: key, image: part ? partImage(system, part) : null }));
    }
    if (part) setPartImage(mark, system, part, key);
    item.append(badge, element("p", "badge-date", date ?? "À débloquer"), ...goalsOf(system, key, part).map((goal) => element("p", "badge-goal", goal)));
    if (!date) item.append(lockIcon());
    return item;
  }

  function buildList(system, badges, part) {
    const list = element("ul", "badge-list");
    list.append(...RANK_KEYS.map((key) => buildBadge(system, key, badges.find((badge) => badge.key === key)?.date, part)));
    return list;
  }

  // Rang actuel du mouvement, de la distance ou de la station ; ses sept badges se déplient.
  function buildPart(system, key, name, isOpen) {
    const station = system === "hyrox" ? key : null;
    const badges = station ? stationBadges(key) : badgesOf(system, [key]);
    const current = badges.at(-1)?.key;
    const part = element("details", "badge-part");
    part.dataset.badgePart = key;
    part.open = isOpen;
    const summary = element("summary", "badge-part-summary");
    const badge = element("span", `rank-logo ${current ? `rank-${current}` : "is-locked"}`);
    const mark = element("span", "rank-logo-mark");
    mark.setAttribute("aria-hidden", "true");
    // Sans rang : son badge Bronze, grisé.
    setPartImage(mark, system, key, current ?? RANK_KEYS[0]);
    const status = station || Performance.getAmount(key) === null ? "À renseigner" : "Pas encore de badge";
    badge.append(mark, element("span", "rank-logo-name", current ? Performance.getRankName(current) : status));
    summary.append(element("span", "badge-part-name", name), badge, element("span", "badge-part-count", `${badges.length} sur ${RANK_KEYS.length}`));
    part.append(summary, buildList(system, badges, key));
    return part;
  }

  function buildParts(system, opened) {
    if (!PARTS[system]) return [];
    const { label, names, note } = PARTS[system];
    const parts = element("div", "badge-parts");
    parts.append(element("h4", "", label), ...(note ? [element("p", "field-hint", note)] : []), ...Object.entries(names).map(([key, name]) => buildPart(system, key, name, opened.includes(key))));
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
        card.append(head, ...(badges.length ? [] : [element("p", "badge-empty", empty)]), buildList(system, badges), ...buildParts(system, opened));
        return card;
      }),
    );
  }

  if (!root) return;
  ["luxafit:trainingchange", "luxafit:performancechange", "luxafit:profilechange", "luxafit:hyroxchange", "storage"].forEach((name) => window.addEventListener(name, render));
  render();
})();
