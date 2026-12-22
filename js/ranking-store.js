// Classements : copie de l'appareil (clé luxa-fit-rankings-v1) des performances,
// des choix et des résultats du membre connecté. Aucun calcul ici : voir
// js/ranking-engine.js. L'envoi au compte et la lecture des résultats du
// serveur sont dans js/account.js (« Classements »).
//
// Une ligne enregistrée ne change plus : corriger ou retirer = ajouter une ligne.
// Elle a la forme de la base (docs/superpowers/specs/2026-12-21-classements/k2/
// database.md), avec trois repères propres à l'appareil :
//   recorded_at  heure du serveur ; absente tant que le compte n'a pas la ligne
//   refused      code du refus de la base : la ligne n'est que sur cet appareil
//   erased       la ligne a disparu du compte (effacée depuis un autre appareil)
(() => {
  const KEY = "luxa-fit-rankings-v1";
  // Même valeur que RANKING_FORMAT dans js/account.js.
  const FORMAT = 1;
  const MARKS = ["recorded_at", "refused", "erased"];

  const isPlain = (value) => Boolean(value) && typeof value === "object" && !Array.isArray(value);
  const list = (value) => (Array.isArray(value) ? value : []);
  const member = () => window.LuxaAccount?.getState().user?.id ?? null;

  // Copie brute du membre connecté, lignes illisibles comprises. Celle d'un
  // autre membre n'est jamais lue.
  function readCopy() {
    const owner = member();
    let copy = null;
    try {
      copy = JSON.parse(localStorage.getItem(KEY));
    } catch {
      /* copie illisible : le compte la remplacera */
    }
    if (!owner || !isPlain(copy) || copy.owner !== owner) copy = { format: FORMAT, owner };
    return { ...copy, performances: list(copy.performances), choices: list(copy.choices), results: list(copy.results) };
  }

  const isResult = (row) =>
    isPlain(row) && typeof row.discipline === "string" && Number.isInteger(row.position) && Array.isArray(row.covers) && isPlain(row.standing);

  // Lignes utilisables. `outdated` : copie écrite par une version plus récente du
  // site, que cette page ne sait pas lire (proposer d'actualiser).
  function load() {
    const { format, performances, choices, results } = readCopy();
    if (format > FORMAT) return { outdated: true, performances: [], choices: [], results: [] };
    const seen = new Set();
    const isNew = (row) => {
      if (!isPlain(row) || typeof row.id !== "string" || seen.has(row.id)) return false;
      seen.add(row.id);
      return true;
    };
    return {
      outdated: false,
      performances: performances.filter(isNew),
      choices: choices.filter(isNew),
      results: results.filter(isResult),
    };
  }

  // Faits à donner au moteur : ce que le compte a, et ce qui l'attend.
  function facts() {
    const { performances, choices } = load();
    const counts = (row) => !row.refused && !row.erased;
    return { performances: performances.filter(counts), choices: choices.filter(counts) };
  }

  function write(copy) {
    localStorage.setItem(KEY, JSON.stringify(copy));
    window.dispatchEvent(new CustomEvent("luxafit:rankingchange"));
  }

  // Enregistre un geste du membre : les lignes ajoutées ensemble partagent
  // `noted_at`, et ne forment qu'une étape du classement. `id` est facultatif :
  // le donner pour confirmer une performance dans le même geste. Lève une erreur
  // si rien n'a pu être enregistré.
  function add({ performances = [], choices = [] }) {
    const copy = readCopy();
    if (!copy.owner) throw new Error("Connecte-toi pour enregistrer une performance.");
    if (copy.format > FORMAT) throw new Error("Une nouvelle version du site est en ligne, actualise la page.");
    const rows = [...copy.performances, ...copy.choices];
    const ids = new Set(rows.map((row) => row?.id));
    const instants = new Set(rows.map((row) => Date.parse(row?.noted_at)));
    let now = Date.now();
    while (instants.has(now)) now += 1;
    const complete = (value) => {
      const row = { ...value, id: value.id ?? crypto.randomUUID(), noted_at: new Date(now).toISOString() };
      MARKS.forEach((mark) => delete row[mark]);
      if (ids.has(row.id)) throw new Error("LuxaRankingStore : identifiant déjà utilisé");
      ids.add(row.id);
      return row;
    };
    const added = { performances: performances.map(complete), choices: choices.map(complete) };
    write({
      ...copy,
      performances: [...copy.performances, ...added.performances],
      choices: [...copy.choices, ...added.choices],
    });
    return added;
  }

  // Retire de l'appareil une ligne que le compte n'a pas (refusée, ou effacée
  // depuis un autre appareil), avec les choix qui la désignent. Une ligne du
  // compte ne s'enlève jamais ainsi : elle se retire par un choix « withdrawal ».
  function discard(id) {
    const copy = readCopy();
    if (copy.format > FORMAT || ![...copy.performances, ...copy.choices].some((row) => row?.id === id && (row.refused || row.erased))) return false;
    write({
      ...copy,
      performances: copy.performances.filter((row) => row?.id !== id),
      choices: copy.choices.filter((row) => row?.id !== id && row?.performance_id !== id),
    });
    return true;
  }

  window.LuxaRankingStore = Object.freeze({ load, facts, add, discard });
})();
