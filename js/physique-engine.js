// Moteur de calcul du programme Physique (Musculation) : comptage du volume par
// muscle et, depuis P-1 (Musculation V2), analyse d'une période, note et rang
// général tirés de l'évaluation physique, suggestions de priorités.
// Aucun affichage, aucune écriture : fonctions pures, qui ne modifient jamais
// les objets reçus (les séances du journal sont partagées en mémoire).
// Conception : docs/superpowers/specs/2026-12-17-physique-v2/conception.md.
// Chargé après exercise-library.js. Règles : CLAUDE.md et README.md.
(() => {
  const Exercises = window.LuxaExercises;

  // Les 12 groupes suivis, dans l'ordre d'affichage.
  const MUSCLES = Object.freeze([
    "chest",
    "back",
    "frontDelts",
    "sideDelts",
    "rearDelts",
    "biceps",
    "triceps",
    "quads",
    "hamstrings",
    "glutes",
    "calves",
    "abs",
  ]);
  const LABELS = Object.freeze({
    chest: "Pectoraux",
    back: "Dos",
    frontDelts: "Deltoïdes antérieurs",
    sideDelts: "Deltoïdes latéraux",
    rearDelts: "Deltoïdes postérieurs",
    biceps: "Biceps",
    triceps: "Triceps",
    quads: "Quadriceps",
    hamstrings: "Ischio-jambiers",
    glutes: "Fessiers",
    calves: "Mollets",
    abs: "Abdominaux",
  });
  const PRIMARY = 1;
  const SECONDARY = 0.5;

  // Clés du journal qui ne sont pas des identifiants de la bibliothèque :
  // mouvements de Force, HYROX et Hybride (« bench » et « deadlift » en sont déjà).
  const ALIASES = Object.freeze({ squat: "back-squat" });
  // Les accessoires de Force sont enregistrés « acc-<nom de l'exercice> ».
  const slug = (text) =>
    text
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");
  const BY_SLUG = new Map(Exercises.LIBRARY.map((exercise) => [`acc-${slug(exercise.name)}`, exercise.id]));

  // Identifiant de la bibliothèque pour un identifiant ou une clé du journal ;
  // null si l'exercice est inconnu (variante libre, exercice d'un autre programme…).
  function resolve(key) {
    if (typeof key !== "string") return null;
    if (Exercises.find(key)) return key;
    // hasOwn : « constructor », « toString »… ne sont pas des alias.
    if (Object.hasOwn(ALIASES, key)) return ALIASES[key];
    return BY_SLUG.get(key) || null;
  }

  const musclesOf = (id) => (Object.hasOwn(Exercises.MUSCLES_BY_EXERCISE, id) ? Exercises.MUSCLES_BY_EXERCISE[id] : null);

  // Contribution d'une série : { muscle: 1 | 0,5 }. Objet vide pour un exercice
  // sans muscle compté (équilibre, cardio, mobilité) ; null s'il est inconnu.
  function contribution(exercise) {
    const id = resolve(typeof exercise === "string" ? exercise : exercise?.id);
    if (!id) return exercise?.type === "mobility" ? Object.freeze({}) : null;
    const map = musclesOf(id);
    const out = {};
    if (map) {
      map.primary.forEach((muscle) => (out[muscle] = PRIMARY));
      map.secondary.forEach((muscle) => (out[muscle] = SECONDARY));
    }
    return Object.freeze(out);
  }

  const emptyTotals = () => Object.fromEntries(MUSCLES.map((muscle) => [muscle, { direct: 0, indirect: 0, total: 0 }]));
  // Nombre de séries valide : entier de 0 à 50 (bornes du journal).
  const isSets = (value) => Number.isInteger(value) && value >= 0 && value <= 50;
  const isReps = (value) => Number.isInteger(value) && value >= 0 && value <= 200;

  // Ajoute `sets` séries d'un exercice connu.
  function add(totals, id, sets) {
    const map = musclesOf(id);
    if (!map || sets === 0) return;
    map.primary.forEach((muscle) => (totals[muscle].direct += sets * PRIMARY));
    map.secondary.forEach((muscle) => (totals[muscle].indirect += sets * SECONDARY));
  }

  // Avertissements : exercices inconnus (`unknown`, clés) et données invalides
  // (`invalid`, { key, reason }), jamais comptés ni corrigés.
  function finish(totals, unknown, invalid, extra = {}) {
    const muscles = {};
    MUSCLES.forEach((muscle) => {
      const { direct, indirect } = totals[muscle];
      muscles[muscle] = Object.freeze({ direct, indirect, total: direct + indirect });
    });
    const problems = [...invalid.values()].sort((a, b) => a.key.localeCompare(b.key) || a.reason.localeCompare(b.reason));
    return Object.freeze({
      muscles: Object.freeze(muscles),
      unknown: Object.freeze([...unknown].sort()),
      invalid: Object.freeze(problems.map((problem) => Object.freeze(problem))),
      ...extra,
    });
  }
  const flag = (invalid, key, reason) => invalid.set(`${key}|${reason}`, { key: String(key), reason });

  // Volume prévu par muscle. séances : [{ items: [{ id, sets }] }], `id` étant
  // un identifiant de la bibliothèque ou une clé du journal, `sets` un entier.
  function plannedVolume(sessions) {
    const totals = emptyTotals();
    const unknown = new Set();
    const invalid = new Map();
    (Array.isArray(sessions) ? sessions : []).forEach((session) => {
      (Array.isArray(session?.items) ? session.items : []).forEach((item) => {
        if (item?.id === "mobility") return;
        const id = resolve(item?.id);
        if (!id) return unknown.add(String(item?.id));
        if (!isSets(item.sets)) return flag(invalid, item.id, "séries");
        add(totals, id, item.sets);
      });
    });
    return finish(totals, unknown, invalid);
  }

  // Séries réellement faites d'un exercice enregistré dans le journal ;
  // null si ses données sont invalides (elles ne sont alors pas comptées).
  function setsDone(item) {
    if (item?.done !== undefined && typeof item.done !== "boolean") return null;
    const planned = item?.target?.sets;
    if (planned !== undefined && (!isSets(planned) || planned === 0)) return null;
    // Séries notées une par une (format 3, actual.series) : seules celles qui
    // ont au moins une répétition comptent.
    const series = item?.actual?.series;
    if (series !== undefined) {
      if (!Array.isArray(series) || !series.length || !series.every((entry) => isReps(entry?.reps))) return null;
      return series.filter((entry) => entry.reps > 0).length;
    }
    // Mode séance : séries cochées, une par une.
    if (item?.setReps !== undefined) {
      if (!Array.isArray(item.setReps) || !item.setReps.every(isReps)) return null;
      return item.setReps.filter((reps) => reps > 0).length;
    }
    const reps = item?.actual?.reps;
    if (reps !== undefined && !isReps(reps)) return null;
    if (item?.done === true || reps > 0) return planned ?? null;
    // « Non fait », 0 répétition ou absence de données : rien n'est compté, sans pénalité.
    return 0;
  }

  // Une date « AAAA-MM-JJ » est lue comme minuit à l'heure locale, pas en UTC ;
  // une date impossible (31 février) est refusée.
  function instant(value) {
    if (Object.prototype.toString.call(value) === "[object Date]") return Number.isNaN(value.getTime()) ? null : value.getTime();
    if (typeof value !== "string") return null;
    if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
      const [year, month, day] = value.split("-").map(Number);
      const date = new Date(year, month - 1, day);
      return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day ? date.getTime() : null;
    }
    const time = new Date(value).getTime();
    return Number.isNaN(time) ? null : time;
  }
  function bound(value, name, fn = "loggedVolume") {
    if (value === undefined || value === null) return null;
    const time = instant(value);
    if (time === null) throw new RangeError(`${fn} : date « ${name} » invalide.`);
    return time;
  }

  // Volume réalisé par muscle entre `from` (inclus) et `to` (exclu), tous
  // programmes confondus. journal : le journal ({ sessions }) ou ses séances.
  // `ignored` : séances écartées (date invalide, pas d'exercices, en double).
  function loggedVolume(journal, { from, to } = {}) {
    const totals = emptyTotals();
    const unknown = new Set();
    const invalid = new Map();
    const { counted, ignored } = eachLogged(journal, from, to, "loggedVolume", unknown, invalid, (id, sets) => add(totals, id, sets));
    return finish(totals, unknown, invalid, { sessions: counted, ignored });
  }

  // Parcourt les séances du journal de la période et appelle
  // onSet(id, séries, indexDeSéance) pour chaque exercice en séries reconnu.
  function eachLogged(journal, from, to, name, unknown, invalid, onSet) {
    const sessions = Array.isArray(journal) ? journal : Array.isArray(journal?.sessions) ? journal.sessions : [];
    const start = bound(from, "from", name);
    const end = bound(to, "to", name);
    if (start !== null && end !== null && start > end) throw new RangeError(`${name} : « from » est après « to ».`);
    const seen = new Set();
    let counted = 0;
    let ignored = 0;
    sessions.forEach((session) => {
      const time = instant(session?.date);
      if (time === null || !Array.isArray(session.items)) return (ignored += 1);
      if ((start !== null && time < start) || (end !== null && time >= end)) return;
      // Même séance deux fois (journal abîmé) : comptée une seule fois.
      if (typeof session.id === "string") {
        if (seen.has(session.id)) return (ignored += 1);
        seen.add(session.id);
      }
      const index = counted;
      counted += 1;
      session.items.forEach((item) => {
        // Seuls les exercices en séries comptent ; course, temps et tours non.
        if (item?.kind !== "strength") return;
        const id = resolve(item.key);
        if (!id) return unknown.add(String(item.key));
        const sets = setsDone(item);
        if (sets === null) return flag(invalid, item.key, "données de séance");
        onSet(id, sets, index);
      });
    });
    return { counted, ignored };
  }

  // ---------------------------------------------------------------------------
  // Musculation V2 (P-1) : les 11 groupes de l'évaluation physique.
  // Les trois portions d'épaule restent suivies en interne (conception § 4.5).
  const GROUPS = Object.freeze(["chest", "back", "shoulders", "biceps", "triceps", "forearms", "abs", "quads", "hamstrings", "glutes", "calves"]);
  const GROUP_LABELS = Object.freeze({
    chest: "Pectoraux",
    back: "Dos",
    shoulders: "Épaules",
    biceps: "Biceps",
    triceps: "Triceps",
    forearms: "Avant-bras",
    abs: "Abdominaux",
    quads: "Quadriceps",
    hamstrings: "Ischio-jambiers",
    glutes: "Fessiers",
    calves: "Mollets",
  });
  // Les 6 grands groupes : tous évalués = évaluation complète (§ 3.2).
  const MAJOR_GROUPS = Object.freeze(["chest", "back", "shoulders", "quads", "hamstrings", "glutes"]);
  const PORTIONS = Object.freeze({ frontDelts: "front", sideDelts: "side", rearDelts: "rear" });
  const groupOf = (muscle) => (Object.hasOwn(PORTIONS, muscle) ? "shoulders" : muscle);
  // Contribution d'une série par groupe : { groupe: 1 | 0,5 }. Une série compte
  // au plus 1 pour un même groupe : 1 si au moins une de ses parties est en
  // principal, sinon 0,5 si au moins une est en secondaire. Les trois portions
  // d'épaule ne s'additionnent donc pas (un développé militaire compte 1 série
  // d'épaules, pas 1,5) ; elles restent suivies à part (`contribution`).
  // null si l'exercice est inconnu.
  function groupContribution(exercise) {
    const muscles = contribution(exercise);
    if (!muscles) return null;
    const out = {};
    Object.entries(muscles).forEach(([muscle, value]) => {
      const group = groupOf(muscle);
      out[group] = Math.max(out[group] || 0, value);
    });
    return Object.freeze(out);
  }
  // Rangs de l'évaluation : niveau 1 (Bronze) à 6 (Chad), clés de performance.js.
  const RANK_KEYS = Object.freeze(["bronze", "argent", "or", "elite", "champion", "chad"]);
  // Priorités du profil (athlete-profile.js) → groupes V2 (§ 4.2).
  const PROFILE_PRIORITIES = Object.freeze({
    pectoraux: Object.freeze(["chest"]),
    dos: Object.freeze(["back"]),
    epaules: Object.freeze(["shoulders"]),
    bras: Object.freeze(["biceps", "triceps"]),
    quadriceps: Object.freeze(["quads"]),
    "fessiers-ischios": Object.freeze(["glutes", "hamstrings"]),
    abdos: Object.freeze(["abs"]),
    mollets: Object.freeze(["calves"]),
  });
  // Avant-bras : ni programmés ni suggérés tant que leurs exercices dédiés ne
  // sont pas validés (§ 4.3) ; ils comptent dans la note s'ils sont évalués.
  const SUGGESTABLE = Object.freeze(GROUPS.filter((group) => group !== "forearms"));

  // Analyse d'une période choisie par l'appelant (§ 6.5) : par groupe, séries
  // directes, indirectes, total, fréquence (séances où le groupe a au moins une
  // série principale) et séries directes par séance travaillée, une série
  // comptant au plus 1 par groupe (`groupContribution`) ; portions d'épaule.
  // Aucune comparaison à des fourchettes (elles ne sont pas validées).
  function analyzePeriod(journal, { from, to } = {}) {
    if (from === undefined || from === null || to === undefined || to === null) throw new RangeError("analyzePeriod : « from » et « to » sont obligatoires.");
    const totals = emptyTotals();
    const unknown = new Set();
    const invalid = new Map();
    const trained = Object.fromEntries(GROUPS.map((group) => [group, new Set()]));
    const byGroup = Object.fromEntries(GROUPS.map((group) => [group, { direct: 0, indirect: 0 }]));
    const { counted, ignored } = eachLogged(journal, from, to, "analyzePeriod", unknown, invalid, (id, sets, index) => {
      add(totals, id, sets);
      if (sets === 0) return;
      Object.entries(groupContribution(id) || {}).forEach(([group, value]) => {
        if (value === PRIMARY) {
          byGroup[group].direct += sets;
          trained[group].add(index);
        } else byGroup[group].indirect += sets * value;
      });
    });
    const groups = {};
    GROUPS.forEach((group) => {
      const { direct, indirect } = byGroup[group];
      const frequency = trained[group].size;
      groups[group] = Object.freeze({ direct, indirect, total: direct + indirect, frequency, perSession: frequency ? direct / frequency : 0 });
    });
    const portions = {};
    Object.entries(PORTIONS).forEach(([muscle, name]) => {
      const { direct, indirect } = totals[muscle];
      portions[name] = Object.freeze({ direct, indirect, total: direct + indirect });
    });
    const base = finish(totals, unknown, invalid, { sessions: counted, ignored });
    return Object.freeze({ groups: Object.freeze(groups), portions: Object.freeze(portions), unknown: base.unknown, invalid: base.invalid, sessions: counted, ignored });
  }

  // Note et rang d'une évaluation (§ 3.2), en nombres entiers :
  // note = (moyenne − 1) × 2 au demi-point le plus proche, égalité vers le bas ;
  // rang = moyenne arrondie à l'entier inférieur, seulement si l'évaluation est
  // complète (les 6 grands groupes). Aucun groupe absent n'est compté.
  function scoreAssessment(assessment) {
    const levels = {};
    GROUPS.forEach((group) => {
      const level = assessment?.muscles?.[group];
      if (Number.isInteger(level) && level >= 1 && level <= 6) levels[group] = level;
    });
    const count = Object.keys(levels).length;
    if (!count) return Object.freeze({ valid: false, complete: false, groups: 0, overall: null, level: null, rank: null, missing: MAJOR_GROUPS });
    const sum = Object.values(levels).reduce((total, level) => total + level, 0);
    // Demi-points : 4 × (somme − nombre) / nombre ; arrondi, égalité vers le bas.
    const halves = Math.ceil((8 * (sum - count) - count) / (2 * count));
    const missing = MAJOR_GROUPS.filter((group) => !Object.hasOwn(levels, group));
    const complete = missing.length === 0;
    const level = complete ? Math.floor(sum / count) : null;
    return Object.freeze({
      valid: true,
      complete,
      groups: count,
      // « || 0 » : tout au niveau 1 donne -0, affiché et comparé comme 0.
      overall: (halves || 0) / 2,
      level,
      rank: level ? RANK_KEYS[level - 1] : null,
      missing: Object.freeze(missing),
    });
  }

  // Évaluations rangées de la plus ancienne à la plus récente : date (on), puis
  // ordre d'enregistrement (at), puis identifiant (id), pour un ordre stable.
  const text = (value) => (typeof value === "string" ? value : "");
  const byRecent = (a, b) => text(a.on).localeCompare(text(b.on)) || text(a.at).localeCompare(text(b.at)) || text(a.id).localeCompare(text(b.id));
  const assessmentsOf = (source) => (Array.isArray(source) ? source : Array.isArray(source?.assessments) ? source.assessments : []);

  // Dernière évaluation complète (§ 3.2) : une incomplète plus récente ne la
  // remplace pas. null s'il n'y en a aucune.
  function latestComplete(source) {
    const complete = assessmentsOf(source).filter((entry) => entry && typeof entry === "object" && scoreAssessment(entry).complete);
    return complete.length ? complete.slice().sort(byRecent).at(-1) : null;
  }

  // Rang général (§ 3.2, § 3.4) : celui de la dernière évaluation complète,
  // sinon Bronze provisoire. Indépendant des records et de l'ancienneté.
  function generalRank(source) {
    const latest = latestComplete(source);
    if (!latest) return Object.freeze({ level: 1, rank: RANK_KEYS[0], provisional: true, overall: null, from: null });
    const score = scoreAssessment(latest);
    return Object.freeze({ level: score.level, rank: score.rank, provisional: false, overall: score.overall, from: Object.freeze({ id: latest.id, on: latest.on }) });
  }

  // Suggestions de priorités (§ 5.1, § 5.1.1) : au plus deux groupes, jamais
  // enregistrés par le moteur. D'abord les groupes les moins développés de la
  // dernière évaluation complète, sans départage inventé (égalités renvoyées
  // dans `ties`), puis la priorité du profil s'il reste une place libre.
  // `reason` : « aucune-evaluation-complete », « tous-egaux » ou null.
  function suggestPriorities({ assessments, profilePriority } = {}) {
    const latest = latestComplete(assessments);
    const suggestions = [];
    let ties = null;
    let reason = null;
    let from = null;
    if (!latest) reason = "aucune-evaluation-complete";
    else {
      from = Object.freeze({ id: latest.id, on: latest.on });
      const candidates = SUGGESTABLE.filter((group) => Number.isInteger(latest.muscles[group]) && latest.muscles[group] >= 1 && latest.muscles[group] <= 6);
      const levels = [...new Set(candidates.map((group) => latest.muscles[group]))].sort((a, b) => a - b);
      const at = (level) => candidates.filter((group) => latest.muscles[group] === level);
      const fromEvaluation = (group) => Object.freeze({ group, source: "evaluation", on: latest.on });
      if (candidates.length === 1) suggestions.push(fromEvaluation(candidates[0]));
      else if (levels.length === 1) reason = "tous-egaux";
      else {
        const lowest = at(levels[0]);
        if (lowest.length === 2) lowest.forEach((group) => suggestions.push(fromEvaluation(group)));
        else if (lowest.length > 2) ties = Object.freeze({ place: 1, groups: Object.freeze(lowest) });
        else {
          suggestions.push(fromEvaluation(lowest[0]));
          const next = at(levels[1]);
          if (next.length === 1) suggestions.push(fromEvaluation(next[0]));
          else ties = Object.freeze({ place: 2, groups: Object.freeze(next) });
        }
      }
    }
    // Les places laissées au choix du membre (égalités) ne sont pas comblées par le profil.
    const free = ties ? 0 : 2 - suggestions.length;
    const profile = Object.hasOwn(PROFILE_PRIORITIES, profilePriority) ? PROFILE_PRIORITIES[profilePriority] : [];
    profile
      .filter((group) => !suggestions.some((entry) => entry.group === group))
      .slice(0, free)
      .forEach((group) => suggestions.push(Object.freeze({ group, source: "profil" })));
    return Object.freeze({ suggestions: Object.freeze(suggestions), ties, reason, from });
  }

  window.LuxaPhysiqueEngine = Object.freeze({
    MUSCLES,
    LABELS,
    resolve,
    contribution,
    plannedVolume,
    loggedVolume,
    setsDone,
    GROUPS,
    GROUP_LABELS,
    MAJOR_GROUPS,
    RANK_KEYS,
    PROFILE_PRIORITIES,
    groupOf,
    groupContribution,
    analyzePeriod,
    scoreAssessment,
    latestComplete,
    generalRank,
    suggestPriorities,
  });
})();
