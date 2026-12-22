// Records dépassés par une séance validée. Seule une performance réelle est
// proposée : charge vraiment soulevée, ou distance officielle vraiment courue ;
// jamais un 1RM estimé. Rien n'est enregistré ici sans l'accord du membre
// (js/session-tracker.js affiche la question).
(() => {
  const Log = window.LuxaTrainingLog;
  const Performance = window.luxaFitPerformance;
  if (!Log || !Performance) throw new Error("Les records d'une séance nécessitent js/training-log.js et js/performance.js.");

  // Exercices du journal et mouvement du record correspondant.
  const LIFTS = { squat: "squat", "back-squat": "squat", bench: "bench", deadlift: "deadlift" };
  const RUNS = [
    { key: "fiveKm", km: 5, label: "5 km" },
    { key: "tenKm", km: 10, label: "10 km" },
    { key: "halfMarathon", km: 21.0975, label: "Semi-marathon" },
    { key: "marathon", km: 42.195, label: "Marathon" },
  ];
  const LABELS = {
    bench: "Développé couché",
    squat: "Squat",
    deadlift: "Soulevé de terre",
    hyrox: "HYROX",
    ...Object.fromEntries(RUNS.map(({ key, label }) => [key, label])),
  };

  // Charge réellement soulevée, au moins une répétition.
  function liftedLoad(item) {
    const reps = item.done ? item.target.reps : item.actual.reps;
    return reps >= 1 ? (item.actual.load ?? item.target.load ?? 0) : 0;
  }

  // Performances de la séance : { clé: valeur }, la meilleure par record.
  function performances({ items, measures = {} }) {
    const found = {};
    const keep = (key, value, better) => {
      if (value > 0 && (found[key] === undefined || better(value, found[key]))) found[key] = value;
    };
    const heavier = (a, b) => a > b;
    const faster = (a, b) => a < b;
    items.forEach((item) => {
      if (item.kind === "strength" && LIFTS[item.key]) keep(LIFTS[item.key], liftedLoad(item), heavier);
      // Test ou course : l'allure moyenne sur la distance officielle donne le chrono.
      const speed = item.actual.speed ?? (item.done ? item.target.speed : 0);
      const race = item.target.race && RUNS.find(({ km }) => Math.abs(km - item.target.race) < 0.5);
      if (item.kind === "run" && race && speed) keep(race.key, Math.round((race.km / speed) * 3600), faster);
      if ((item.key === "hybrid-race" || item.key === "hyrox-race") && item.done && measures.seconds) keep("hyrox", measures.seconds, faster);
    });
    // Toute la sortie, mesurée, au moins aussi longue que la distance officielle
    // et plus rapide que le record.
    if (measures.source === "mesure" && measures.seconds && measures.distance) {
      RUNS.filter(({ km }) => measures.distance >= km).forEach(({ key }) => keep(key, measures.seconds, faster));
    }
    return found;
  }

  // Records dépassés et sans réponse : [{ key, label, value, known, timed }].
  // Une séance plus ancienne que le dernier record du mouvement n'est pas une
  // nouvelle performance.
  function proposals(session) {
    return Object.entries(performances(session)).flatMap(([key, value]) => {
      const known = Performance.getAmount(key);
      const timed = !Object.values(LIFTS).includes(key);
      const better = (a, b) => (timed ? a < b : a > b);
      if (known === null || !better(value, known)) return [];
      const last = Log.lastRecord([key]);
      if (last && last.at > session.date && last.session !== session.id) return [];
      const declined = Log.declinedRecord(session.id, key);
      if (declined !== null && !better(value, declined)) return [];
      return [{ key, label: LABELS[key], value, known, timed }];
    });
  }

  function localDay(dateTime) {
    const date = new Date(dateTime);
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
  }
  const accept = (session, key, value) => Performance.saveRecord(key, value, { session: session.id, on: localDay(session.date) });
  const decline = (session, { key, value }) => Log.declineRecord(session.id, key, value);

  window.LuxaSessionRecords = Object.freeze({ proposals, accept, decline });
})();
