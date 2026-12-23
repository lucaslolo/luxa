// Classements remplis tout seuls (classements.html, appelé par js/ranking-page.js).
// Les records de force et de course du Dashboard deviennent des performances du
// membre, sans rien ressaisir : le record, sa date dans le journal, l'âge et le
// poids du profil. Le rang se calcule ensuite comme pour une performance ajoutée à
// la main (js/ranking-engine.js). Règles et limites : docs/superpowers/specs/
// 2026-12-23-podium-dashboard/README.md.
(() => {
  const View = window.LuxaRankingView;
  const Form = window.LuxaRankingForm;
  const Engine = window.LuxaRankingEngine;
  const { EVENTS } = window.LuxaRankingReference;
  // Marque des performances reprises, et des retraits faits ici. Le moteur l'ignore.
  const ORIGIN = "dashboard";
  const SOURCES = [...EVENTS.strength, ...EVENTS.running];

  const isLift = (event) => EVENTS.strength.includes(event);
  const isImported = (row) => row.conditions?.origin === ORIGIN;
  const markOf = (row) => row.load_kg ?? row.seconds;
  const isBeyond = (event, mark, record) => (isLift(event) ? mark > record : mark < record);

  // Même identifiant sur tous les appareils : repris par deux à la fois, un record
  // n'est enregistré qu'une fois. `rank` distingue un record retiré puis revenu.
  function idOf(event, mark, rank) {
    const number = (SOURCES.indexOf(event) * 2 ** 20 + (isLift(event) ? mark * 2 : mark)) * 2 ** 12 + rank;
    return `00000000-0000-8000-8000-${number.toString(16).padStart(12, "0")}`;
  }

  // Record actuel, avec sa date si le journal la connaît. Le moteur compte par
  // demi-kilo : 102,3 kg vaut 102 kg.
  function recordOf(event) {
    const value = window.luxaFitPerformance.getAmount(event);
    if (value === null) return null;
    const dated = window.LuxaTrainingLog.records(event).filter((entry) => entry.value === value).at(-1);
    return { mark: isLift(event) ? Math.floor(value * 2) / 2 : value, on: dated?.on ?? null };
  }

  function performanceOf(event, { mark, on }, category, taken) {
    const { profile } = window.LuxaAthleteProfile.load();
    const date = on ?? View.today();
    const known = Form.knownOn(date);
    let rank = 0;
    while (taken.has(idOf(event, mark, rank))) rank += 1;
    const row = Form.rowFrom(
      {
        id: idOf(event, mark, rank),
        event,
        date,
        age: known.age ?? profile.age,
        weight: known.weight ?? Math.round(profile.weight * 10) / 10,
        load: isLift(event) ? mark : null,
        seconds: isLift(event) ? null : mark,
        reps: 1,
        proof: "",
        answers: {}, // conditions du classement, supposées respectées
      },
      category,
    );
    return { ...row, conditions: { ...row.conditions, origin: ORIGIN, dated: on !== null } };
  }
  const isRecordable = (row) =>
    Engine.check({ ...row, noted_at: new Date().toISOString() }, { version: View.offeredVersion(row.discipline).version, today: View.today() }).recordable;

  // Ce qu'il faut enregistrer pour que les classements suivent le Dashboard.
  function changes(data) {
    const { profile, saved } = window.LuxaAthleteProfile.load();
    const category = data.category ?? (Object.hasOwn(View.CATEGORIES, profile.sex) ? profile.sex : null);
    const none = { performances: [], choices: [] };
    // Une ligne effacée ou refusée par le compte se règle avec le membre d'abord.
    if (!saved || !category || data.outdated || data.rejectedChoices.length || data.performances.some(({ row }) => row.erased)) return none;

    const choices = data.category ? [] : [Form.categoryChoice(category)];
    if (!window.luxaFitPerformance.hasPerformance()) return { ...none, choices };
    const taken = new Set(data.performances.map(({ row }) => row.id));
    const performances = [];
    const distances = [];
    SOURCES.forEach((event) => {
      const record = recordOf(event);
      const own = data.performances.filter(({ row }) => row.event === event);
      // Record corrigé ou effacé dans le Dashboard : ce qui le dépasse ne compte plus.
      // Une performance ajoutée à la main n'est jamais retirée ici.
      own
        .filter(({ row, isAlive }) => isAlive && isImported(row) && (!record || isBeyond(event, markOf(row), record.mark)))
        .forEach(({ row }) => choices.push({ kind: "withdrawal", discipline: null, performance_id: row.id, value: { reason: ORIGIN } }));
      if (!record) return;
      // Déjà là, refusée par le compte, ou retirée par le membre : rien à reprendre.
      const isKept = ({ row, withdrawal }) => markOf(row) === record.mark && row.category === category && withdrawal?.reason !== ORIGIN;
      if (own.some(isKept)) return;
      const row = performanceOf(event, record, category, taken);
      if (!isRecordable(row)) return;
      performances.push(row);
      // Première fois sur cette distance : elle compte. Ensuite, le membre choisit.
      if (!isLift(event) && !own.length) distances.push(event);
    });
    if (distances.length) choices.push(Form.distancesChoice([...data.distances, ...distances]));
    [...new Set(performances.map((row) => row.discipline))]
      .filter((discipline) => !data.disciplines[discipline].standing.version)
      .forEach((discipline) => choices.push({ kind: "version", discipline, performance_id: null, value: View.offeredVersion(discipline) }));
    return { performances, choices };
  }

  // Vrai si quelque chose a été enregistré : la page a déjà été mise à jour.
  function fill(data) {
    const gesture = changes(data);
    if (!gesture.performances.length && !gesture.choices.length) return false;
    try {
      window.LuxaRankingStore.add(gesture);
      return true;
    } catch (error) {
      // Espace du navigateur plein ou bloqué : nouvel essai au prochain changement.
      console.warn("Records du Dashboard non repris.", error);
      return false;
    }
  }

  window.LuxaRankingDashboard = Object.freeze({ ORIGIN, isImported, fill });
})();
