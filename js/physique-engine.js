// Moteur de calcul du programme Physique : comptage du volume par muscle.
// Aucun affichage, aucune écriture : fonctions pures, qui ne modifient jamais
// les objets reçus (les séances du journal sont partagées en mémoire).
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
  function bound(value, name) {
    if (value === undefined || value === null) return null;
    const time = instant(value);
    if (time === null) throw new RangeError(`loggedVolume : date « ${name} » invalide.`);
    return time;
  }

  // Volume réalisé par muscle entre `from` (inclus) et `to` (exclu), tous
  // programmes confondus. journal : le journal ({ sessions }) ou ses séances.
  // `ignored` : séances écartées (date invalide, pas d'exercices, en double).
  function loggedVolume(journal, { from, to } = {}) {
    const sessions = Array.isArray(journal) ? journal : Array.isArray(journal?.sessions) ? journal.sessions : [];
    const start = bound(from, "from");
    const end = bound(to, "to");
    if (start !== null && end !== null && start > end) throw new RangeError("loggedVolume : « from » est après « to ».");
    const totals = emptyTotals();
    const unknown = new Set();
    const invalid = new Map();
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
      counted += 1;
      session.items.forEach((item) => {
        // Seuls les exercices en séries comptent ; course, temps et tours non.
        if (item?.kind !== "strength") return;
        const id = resolve(item.key);
        if (!id) return unknown.add(String(item.key));
        const sets = setsDone(item);
        if (sets === null) return flag(invalid, item.key, "données de séance");
        add(totals, id, sets);
      });
    });
    return finish(totals, unknown, invalid, { sessions: counted, ignored });
  }

  window.LuxaPhysiqueEngine = Object.freeze({ MUSCLES, LABELS, resolve, contribution, plannedVolume, loggedVolume, setsDone });
})();
