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
    return ALIASES[key] || BY_SLUG.get(key) || null;
  }

  // Contribution d'une série : { muscle: 1 | 0,5 }. Objet vide pour un exercice
  // sans muscle compté (équilibre, cardio, mobilité) ; null s'il est inconnu.
  function contribution(exercise) {
    const id = resolve(typeof exercise === "string" ? exercise : exercise?.id);
    if (!id) return exercise?.type === "mobility" ? Object.freeze({}) : null;
    const map = Exercises.MUSCLES_BY_EXERCISE[id];
    const out = {};
    if (map) {
      map.primary.forEach((muscle) => (out[muscle] = PRIMARY));
      map.secondary.forEach((muscle) => (out[muscle] = SECONDARY));
    }
    return Object.freeze(out);
  }

  const emptyTotals = () => Object.fromEntries(MUSCLES.map((muscle) => [muscle, { direct: 0, indirect: 0, total: 0 }]));

  // Ajoute `sets` séries d'un exercice ; renvoie false s'il est inconnu.
  function add(totals, key, sets) {
    const id = resolve(key);
    if (!id) return false;
    const map = Exercises.MUSCLES_BY_EXERCISE[id];
    if (!map || !(sets > 0)) return true;
    map.primary.forEach((muscle) => (totals[muscle].direct += sets * PRIMARY));
    map.secondary.forEach((muscle) => (totals[muscle].indirect += sets * SECONDARY));
    return true;
  }

  function finish(totals, unknown, extra = {}) {
    const muscles = {};
    MUSCLES.forEach((muscle) => {
      const { direct, indirect } = totals[muscle];
      muscles[muscle] = Object.freeze({ direct, indirect, total: direct + indirect });
    });
    return Object.freeze({ muscles: Object.freeze(muscles), unknown: Object.freeze([...unknown].sort()), ...extra });
  }

  // Volume prévu par muscle. séances : [{ items: [{ id, sets }] }], `id` étant
  // un identifiant de la bibliothèque ou une clé du journal.
  function plannedVolume(sessions) {
    const totals = emptyTotals();
    const unknown = new Set();
    (Array.isArray(sessions) ? sessions : []).forEach((session) => {
      (Array.isArray(session?.items) ? session.items : []).forEach((item) => {
        const sets = Number(item?.sets);
        if (!add(totals, item?.id, Number.isFinite(sets) ? sets : 0) && item?.id !== "mobility") unknown.add(String(item?.id));
      });
    });
    return finish(totals, unknown);
  }

  // Séries réellement faites d'un exercice enregistré dans le journal.
  function setsDone(item) {
    const planned = Number(item?.target?.sets) || 0;
    // Mode séance : séries cochées, une par une.
    if (Array.isArray(item?.setReps)) return item.setReps.filter((reps) => reps > 0).length;
    if (item?.done === true) return planned;
    // Objectif manqué : séries faites avec moins de répétitions ; 0 répétition = rien.
    if (item?.actual?.reps > 0) return planned;
    // « Non fait » ou absence de données : rien n'est compté, sans pénalité.
    return 0;
  }

  // Une date « AAAA-MM-JJ » est lue comme minuit à l'heure locale, pas en UTC.
  function instant(value) {
    if (value === undefined || value === null) return null;
    if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
      const [year, month, day] = value.split("-").map(Number);
      return new Date(year, month - 1, day).getTime();
    }
    const time = new Date(value).getTime();
    return Number.isNaN(time) ? null : time;
  }

  // Volume réalisé par muscle entre `from` (inclus) et `to` (exclu), tous
  // programmes confondus. journal : le journal ({ sessions }) ou ses séances.
  function loggedVolume(journal, { from, to } = {}) {
    const sessions = Array.isArray(journal) ? journal : Array.isArray(journal?.sessions) ? journal.sessions : [];
    const start = instant(from);
    const end = instant(to);
    const totals = emptyTotals();
    const unknown = new Set();
    let counted = 0;
    sessions.forEach((session) => {
      const time = instant(session?.date);
      if (time === null || !Array.isArray(session.items)) return;
      if ((start !== null && time < start) || (end !== null && time >= end)) return;
      counted += 1;
      session.items.forEach((item) => {
        // Seuls les exercices en séries comptent ; course, temps et tours non.
        if (item?.kind !== "strength") return;
        if (!add(totals, item.key, setsDone(item))) unknown.add(String(item.key));
      });
    });
    return finish(totals, unknown, { sessions: counted });
  }

  window.LuxaPhysiqueEngine = Object.freeze({ MUSCLES, LABELS, resolve, contribution, plannedVolume, loggedVolume, setsDone });
})();
