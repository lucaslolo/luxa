// Historique des courses HYROX. La course au meilleur temps total est dans
// js/hyrox-race-data.js : les badges, l'analyse et les programmes la lisent. Les
// autres sont dans le journal (js/training-log.js). Une course plus rapide prend
// sa place, et l'ancienne rejoint l'historique : aucune n'est perdue.
(() => {
  const Race = window.luxaHyroxRaceData;
  const Log = window.LuxaTrainingLog;
  if (!Race || !Log) throw new Error("L'historique HYROX nécessite js/hyrox-race-data.js et js/training-log.js.");

  // Course des badges. Les autres ont leur identifiant du journal.
  const CURRENT = "current";
  const isEmpty = (data) => data.segments.every(({ seconds }) => seconds === null);
  const chrono = () => window.luxaFitPerformance?.getAmount("hyrox") ?? null;
  const close = (gapSeconds) => gapSeconds !== null && gapSeconds <= Race.TOTAL_TOLERANCE;

  const entryOf = ({ profile, segments, runTotalSeconds, roxzoneSeconds, bestRunSeconds, penaltySeconds, raceId }, totalSeconds) => ({
    profile,
    times: Object.fromEntries(segments.filter(({ seconds }) => seconds !== null).map(({ id, seconds }) => [id, seconds])),
    totalSeconds,
    runTotalSeconds,
    roxzoneSeconds,
    bestRunSeconds,
    penaltySeconds,
    raceId,
  });
  const viewOf = (data) => Race.editorOf(() => data);
  // Total officiel, sinon la somme des temps, null s'il en manque un.
  function totalOf(data, official) {
    const { missing, sumSeconds, gapSeconds } = viewOf(data).checkTotal(official);
    if (official !== null && (missing || close(gapSeconds))) return official;
    return missing ? null : sumSeconds;
  }
  // Le chrono de Mes données n'est celui de cette course que s'il lui correspond.
  const officialOfCurrent = () => (close(Race.checkTotal(chrono()).gapSeconds) ? chrono() : null);

  // Courses de l'historique que ce navigateur sait lire.
  function archived() {
    return Log.hyroxRaces().flatMap((entry) => {
      try {
        const data = Race.restore(entry);
        return [{ id: entry.id, at: entry.at, official: entry.totalSeconds, data, total: totalOf(data, entry.totalSeconds) }];
      } catch (error) {
        console.warn("Course HYROX illisible, ignorée.", error);
        return [];
      }
    });
  }

  // Toutes les courses : celle des badges d'abord, puis de la plus récemment
  // ajoutée à la plus ancienne. `race` : comme luxaHyroxRaceData.getSnapshot().
  function list() {
    const race = Race.getSnapshot();
    const others = archived()
      .sort((a, b) => b.at.localeCompare(a.at))
      .map(({ id, data, total }) => ({ id, isCurrent: false, race: viewOf(data).getSnapshot(), total }));
    return isEmpty(race) ? others : [{ id: CURRENT, isCurrent: true, race, total: totalOf(race, officialOfCurrent()) }, ...others];
  }

  // Met la course la plus rapide à sa place. Seules celles de la même catégorie
  // se comparent : un duo va toujours plus vite, et la catégorie choisie règle
  // aussi les poids des programmes. Renvoie { promoted, archived } (identifiants)
  // ou null si rien ne change.
  function settle() {
    const race = Race.getSnapshot();
    const categoryOf = ({ format, division, gender }) => `${format}-${division}-${gender}`;
    const best = archived()
      .filter(({ data, total }) => total !== null && categoryOf(data.profile) === categoryOf(race.profile))
      .sort((a, b) => a.total - b.total)[0];
    if (!best) return null;
    let kept = null;
    if (!isEmpty(race)) {
      // Il manque des temps : le meilleur chrono est le sien, sauf s'il est celui de l'autre course.
      const known = totalOf(race, officialOfCurrent()) ?? (close(viewOf(best.data).checkTotal(chrono()).gapSeconds) ? null : chrono());
      if (known !== null && known <= best.total) return null;
      // Gardée avant d'être remplacée : si une écriture échoue, rien n'est perdu.
      kept = Log.saveHyroxRace(entryOf(race, officialOfCurrent()));
    }
    Race.replace({ ...best.data, profile: race.profile });
    Log.removeHyroxRace(best.id);
    return { promoted: best.id, archived: kept };
  }

  // Course à lire et à modifier, avec les fonctions de luxaHyroxRaceData. `id`
  // null : nouvelle course, enregistrée dès son premier temps. `id` et
  // `isCurrent` suivent la course quand elle change de place.
  function open(id = CURRENT, { totalSeconds = null } = {}) {
    let key = id === null && isEmpty(Race.getSnapshot()) ? CURRENT : id;
    let draft = Race.restore({ times: {}, profile: Race.getSnapshot().profile });
    const entry = () => archived().find((other) => other.id === key);
    const read = () => (key === CURRENT ? Race.getSnapshot() : key === null ? draft : (entry()?.data ?? draft));
    function write(data) {
      if (key === CURRENT) Race.replace(Race.restore(entryOf(data)));
      else if (key === null && isEmpty(data)) {
        draft = data;
        return;
      } else {
        const official = key === null ? totalSeconds : (entry()?.official ?? null);
        key = Log.saveHyroxRace(entryOf(data, totalOf(data, official) === official ? official : null), key);
      }
      const moved = settle();
      if (moved?.promoted === key) key = CURRENT;
      else if (moved && key === CURRENT) key = moved.archived ?? CURRENT;
    }
    return Object.freeze({
      ...Race.editorOf(read, write),
      get id() {
        return key;
      },
      get isCurrent() {
        return key === CURRENT;
      },
    });
  }

  // Retire une course. Celle des badges laisse sa place à la plus rapide des autres.
  function remove(id) {
    if (id !== CURRENT) {
      Log.removeHyroxRace(id);
      return;
    }
    Race.clearRace();
    settle();
  }

  // Résultat noté à la fin d'un programme. `previous` : ses temps avant une
  // correction ({ <segment>: secondes }), pour corriger la même course.
  function record(times, roxzoneSeconds, totalSeconds, previous = {}) {
    const find = (wanted) => list().find(({ race }) => race.segments.every(({ id, seconds }) => seconds === (wanted[id] ?? null)));
    // Mêmes temps déjà saisis dans Mes données : c'est la même course.
    const known = find(previous) ?? find(times);
    const { penaltySeconds, raceId } = known?.race ?? {};
    open(known?.id ?? null, { totalSeconds }).updateRace(times, roxzoneSeconds, { penaltySeconds, raceId });
  }

  window.LuxaHyroxRaces = Object.freeze({ CURRENT, list, open, remove, record });
})();
