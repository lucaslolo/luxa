// Classements HYROX : temps des huit stations, gardés sans aucun rang. Ce fichier
// réunit ce qui est propre à HYROX (mesures, charges, saisons, séries comparables)
// pour la page (js/ranking-page.js) et ses fenêtres (js/ranking-form.js).
// Règles : docs/superpowers/specs/2026-12-21-classements/conception.md, section 5,
// et k7/README.md.
(() => {
  const View = window.LuxaRankingView;
  const STATIONS = window.LuxaRankingReference.EVENTS.hyrox;

  // Deux contextes jamais comparés entre eux.
  const CONTEXTS = { isolated: "Test isolé", competition: "Compétition" };
  const TABS = { isolated: "Tests isolés", competition: "Compétition" };
  const DIVISIONS = { open: "Open", pro: "Pro" };
  const SURFACES = { carpet: "Moquette", turf: "Gazon synthétique", rubber: "Caoutchouc", other: "Autre" };
  const MEASURES = {
    skiErg: "1 000 m",
    sledPush: "50 m",
    sledPull: "50 m",
    burpees: "80 m",
    row: "1 000 m",
    farmersCarry: "200 m",
    sandbagLunges: "100 m",
    wallBalls: "100 répétitions",
  };
  // Charges du règlement 2025/26 (solo), sleds compris : un repère affiché à côté
  // du champ, jamais une valeur remplie d'avance, car elles peuvent changer. Mêmes
  // valeurs que RACE_WEIGHTS dans js/hyrox-program.js (vérifié par un test).
  const LOADS_SEASON = "2025/26";
  const LOADS = {
    sledPush: { label: "Poids total, sled compris", femme: { open: 102, pro: 152 }, homme: { open: 152, pro: 202 } },
    sledPull: { label: "Poids total, sled compris", femme: { open: 78, pro: 103 }, homme: { open: 103, pro: 153 } },
    farmersCarry: { label: "Poids d'une kettlebell", femme: { open: 16, pro: 24 }, homme: { open: 24, pro: 32 } },
    sandbagLunges: { label: "Poids du sac", femme: { open: 10, pro: 20 }, homme: { open: 20, pro: 30 } },
    wallBalls: { label: "Poids du ballon", femme: { open: 4, pro: 6 }, homme: { open: 6, pro: 9 } },
  };
  const isLoaded = (event) => Object.hasOwn(LOADS, event);
  // Un sled isolé demande en plus le sol, le modèle et la longueur des passages.
  const isSledTest = (event, context) => context === "isolated" && (event === "sledPush" || event === "sledPull");
  const divisionName = (category, division) => `${View.CATEGORIES[category]} ${DIVISIONS[division]}`;
  const loadText = (event, kg) => `${event === "farmersCarry" ? "2 × " : ""}${View.formatKg(kg)}`;
  function loadHelp(event, category, division) {
    const both = event === "farmersCarry" ? "Une dans chaque main. " : "";
    const official = division ? `${divisionName(category, division)}, règlement ${LOADS_SEASON} : ${loadText(event, LOADS[event][category][division])}.` : "";
    return (both + official).trim();
  }

  // ---- Saisons ---------------------------------------------------------------
  // Une saison finit avec les championnats du monde de juin.
  const FIRST_SEASON = 2017;
  const seasonName = (year) => `${year}/${String((year + 1) % 100).padStart(2, "0")}`;
  const seasonYear = (day) => Number(day.slice(0, 4)) - (Number(day.slice(5, 7)) < 7 ? 1 : 0);
  const seasonOf = (day) => (day && seasonYear(day) >= FIRST_SEASON ? seasonName(seasonYear(day)) : "");
  const seasons = () => {
    const latest = seasonYear(View.today());
    return Array.from({ length: latest - FIRST_SEASON + 1 }, (_, index) => seasonName(latest - index));
  };

  // ---- Temps comparables -----------------------------------------------------
  // Mêmes conditions que comparisonKey dans js/ranking-engine.js.
  const SETUP = ["loadKg", "surface", "sledModel", "totalLoadKg", "lengthM"];
  const setupKey = ({ conditions }) => JSON.stringify(SETUP.map((key) => conditions[key] ?? null));
  function setupText({ event, conditions }) {
    const { loadKg, surface, sledModel, lengthM } = conditions;
    return [
      loadKg ? loadText(event, loadKg) : null,
      surface ? (SURFACES[surface] ?? surface) : null,
      sledModel,
      lengthM ? `passages de ${View.formatMeters(lengthM)}` : null,
    ]
      .filter(Boolean)
      .join(" · ");
  }
  const belongs = (row, { context, division }) => row.context === context && row.division === division;

  // Temps qui comptent dans l'évolution d'une station, du plus ancien au plus
  // récent. Un temps incomplet, à confirmer ou d'une autre catégorie a une raison
  // donnée par le moteur ; un temps retiré ne compte plus.
  const countedRows = (data, event, place) =>
    data.performances
      .filter(({ row, isAlive, reasons }) => row.event === event && belongs(row, place) && isAlive && !reasons.length)
      .map(({ row }) => row)
      .reverse();
  const bestOf = (rows) => rows.reduce((best, row) => (best && best.seconds <= row.seconds ? best : row), null);

  // Une série par matériel, la dernière utilisée en premier.
  function seriesOf(data, event, place) {
    const groups = new Map();
    countedRows(data, event, place).forEach((row) => {
      const key = setupKey(row);
      groups.set(key, [...(groups.get(key) ?? []), row]);
    });
    return [...groups.values()]
      .map((rows) => ({ rows, best: bestOf(rows), setup: setupText(rows[0]) }))
      .sort((a, b) => b.rows.at(-1).performed_on.localeCompare(a.rows.at(-1).performed_on));
  }

  // Un temps face au meilleur de la même série.
  function compareText(data, row, exceptId) {
    const others = countedRows(data, row.event, row).filter((other) => ![row.id, exceptId].includes(other.id) && setupKey(other) === setupKey(row));
    const best = bestOf(others);
    if (!best) return "Premier temps dans ces conditions.";
    const gap = row.seconds - best.seconds;
    const mark = View.formatMark(best);
    if (!gap) return `Égal à ton meilleur temps (${mark}).`;
    return `${View.formatTime(Math.abs(gap))} de ${gap < 0 ? "mieux" : "plus"} que ton meilleur temps (${mark}).`;
  }

  // Stations déjà faites, comptées par le moteur, dans l'ordre des onglets.
  function summaryOf(data) {
    const series = data.disciplines.hyrox.standing.series ?? [];
    return Object.keys(TABS).flatMap((context) =>
      series
        .filter((entry) => entry.context === context)
        .map(({ division, events }) => [`${TABS[context]}, ${DIVISIONS[division]}`, `${View.plural(events.length, "station")} sur ${STATIONS.length}`]),
    );
  }

  // Conditions gardées avec un temps, en clair.
  function factsOf({ event, context, division, conditions }) {
    return [
      ["Contexte", CONTEXTS[context]],
      ["Division", DIVISIONS[division]],
      ["Compétition", conditions.eventName],
      ["Saison", conditions.season],
      ["Charge", conditions.loadKg ? loadText(event, conditions.loadKg) : null],
      ["Sol", SURFACES[conditions.surface] ?? conditions.surface],
      ["Modèle du sled", conditions.sledModel],
      ["Passages", conditions.lengthM ? View.formatMeters(conditions.lengthM) : null],
    ];
  }

  // ---- Aide à la saisie ------------------------------------------------------
  const rowsOf = (data) => data.performances.filter(({ row, isAlive }) => isAlive && row.discipline === "hyrox").map(({ row }) => row);
  // Noms déjà écrits par le membre (compétitions, modèles de sled).
  const known = (data, key) => [...new Set(rowsOf(data).map(({ conditions }) => conditions[key]).filter(Boolean))];
  // « rogue  dog » et « Rogue Dog » sont le même sled : sans cela, deux séries.
  function sameSpelling(text, names) {
    const clean = text.trim().replace(/\s+/g, " ");
    return names.find((name) => name.toLowerCase() === clean.toLowerCase()) ?? clean;
  }
  // Dernier temps de la même station, au même endroit : son matériel est proposé.
  const lastLike = (data, event, place) => rowsOf(data).find((row) => row.event === event && belongs(row, place) && row.category === data.category) ?? null;

  // Station suivante de la même course, sans temps pour l'instant.
  function nextStation(data, row) {
    if (row.context !== "competition") return null;
    const isSameRace = (other) =>
      belongs(other, row) && other.category === row.category && other.performed_on === row.performed_on && other.conditions.eventName === row.conditions.eventName;
    const done = new Set(rowsOf(data).filter(isSameRace).map(({ event }) => event));
    const start = STATIONS.indexOf(row.event) + 1;
    return [...STATIONS.slice(start), ...STATIONS.slice(0, start)].find((event) => !done.has(event)) ?? null;
  }

  // Course gardée par le Dashboard : ses temps de station, sans date ni charges.
  // Un temps en double n'est pas celui d'une seule personne.
  function raceRecords() {
    let race;
    try {
      race = window.luxaHyroxRaceData.reload();
    } catch {
      return []; // course illisible : déjà signalé par js/hyrox-race-data.js
    }
    const { profile, segments } = race;
    if (profile.format !== "solo") return [];
    return segments
      .filter(({ kind, seconds }) => kind === "station" && seconds)
      .map(({ key, seconds }) => ({ event: key, value: seconds, on: null, context: "competition", division: profile.division }));
  }

  window.LuxaRankingHyrox = Object.freeze({
    STATIONS, CONTEXTS, TABS, DIVISIONS, SURFACES, MEASURES, LOADS,
    isLoaded, isSledTest, divisionName, loadHelp, seasonOf, seasons,
    belongs, seriesOf, setupText, compareText, summaryOf, factsOf,
    known, sameSpelling, lastLike, nextStation, raceRecords,
  });
})();
