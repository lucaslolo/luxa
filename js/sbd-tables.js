// Tables du programme Force (SBD), partagées par js/sbd-program.js et par
// l'approche Force de la Musculation V2 (conception § 2.3, décision T3) :
// une seule source, valeurs déjà en production. Toutes gelées.
(() => {
  const lifts = {
    squat: { label: "Squat", libraryId: "back-squat", pattern: "squat" },
    bench: { label: "Développé couché", libraryId: "bench", pattern: "hpush" },
    deadlift: { label: "Soulevé de terre", libraryId: "deadlift", pattern: "hinge" },
  };

  // Périodisation ondulée : chaque mouvement alterne jour lourd, jour de
  // volume et variante technique. Les accessoires renvoient à la bibliothèque
  // et sont remplacés automatiquement s'ils ne conviennent pas au profil.
  const VARIANTS = {
    technique: {
      squat: "Squat pause (2 s en bas)",
      bench: "Développé couché marqué (pause 1 s)",
      deadlift: "Soulevé de terre tempo (3 s à la descente)",
    },
  };
  const WARMUP =
    "Échauffement 8 à 10 min : cardio léger, mobilité, puis montée en charge sur le premier mouvement (50 %, 70 %, 85 % de la charge de travail).";
  const ROLE_LABELS = { heavy: "Lourd", volume: "Volume", technique: "Technique" };

  const levels = {
    beginner: {
      label: "Débutant",
      frequency: "3 séances par semaine",
      sessions: [
        { day: "Jour 1", exercises: [{ lift: "squat", role: "heavy" }, { lift: "bench", role: "volume" }], accessories: [{ id: "cable-row", reps: "8–12" }, { id: "plank", reps: "30–45 s" }] },
        { day: "Jour 2", exercises: [{ lift: "deadlift", role: "heavy" }, { lift: "bench", role: "heavy" }], accessories: [{ id: "reverse-lunge", reps: "8–10 / jambe" }, { id: "lat-pulldown", reps: "8–12" }] },
        { day: "Jour 3", exercises: [{ lift: "squat", role: "volume" }, { lift: "bench", role: "technique" }], accessories: [{ id: "hip-thrust", reps: "8–12" }, { id: "face-pull", reps: "12–15" }] },
      ],
      roles: {
        heavy: [
          { sets: 4, reps: 5, percentage: 72.5, rpe: "7" },
          { sets: 4, reps: 5, percentage: 77.5, rpe: "7–8" },
          { sets: 4, reps: 3, percentage: 82.5, rpe: "8" },
          { sets: 2, reps: 3, percentage: 65, rpe: "5–6" },
        ],
        volume: [
          { sets: 3, reps: 8, percentage: 62.5, rpe: "6–7" },
          { sets: 4, reps: 8, percentage: 65, rpe: "7" },
          { sets: 4, reps: 6, percentage: 70, rpe: "7–8" },
          { sets: 2, reps: 6, percentage: 55, rpe: "5" },
        ],
        technique: [
          { sets: 3, reps: 5, percentage: 60, rpe: "6" },
          { sets: 3, reps: 5, percentage: 62.5, rpe: "6–7" },
          { sets: 4, reps: 4, percentage: 65, rpe: "7" },
          { sets: 2, reps: 4, percentage: 55, rpe: "5" },
        ],
      },
      weeks: [
        { phase: "Accumulation", accessorySets: 2, guidance: "Technique propre avant tout : chaque série doit ressembler à la première." },
        { phase: "Progression", accessorySets: 3, guidance: "Les charges montent : garde les mêmes trajectoires de barre." },
        { phase: "Intensification", accessorySets: 3, guidance: "Semaine la plus lourde : repose-toi 3 min entre les séries lourdes." },
        { phase: "Décharge", accessorySets: 1, deload: true, guidance: "Volume divisé par deux pour assimiler le bloc. Si tout le bloc est réussi sans effort excessif, une hausse te sera proposée ensuite." },
      ],
    },
    expert: {
      label: "Intermédiaire et avancé",
      frequency: "4 séances par semaine",
      sessions: [
        { day: "Jour 1", exercises: [{ lift: "squat", role: "heavy" }, { lift: "bench", role: "volume" }], accessories: [{ id: "chest-supported-row", reps: "8–12" }, { id: "pallof", reps: "10–12 / côté" }] },
        { day: "Jour 2", exercises: [{ lift: "deadlift", role: "heavy" }, { lift: "bench", role: "technique" }], accessories: [{ id: "leg-curl", reps: "10–15" }, { id: "side-plank", reps: "30–45 s / côté" }] },
        { day: "Jour 3", exercises: [{ lift: "squat", role: "technique" }, { lift: "bench", role: "heavy" }], accessories: [{ id: "bulgarian", reps: "8–10 / jambe" }, { id: "db-lateral", reps: "12–15" }] },
        { day: "Jour 4", exercises: [{ lift: "deadlift", role: "volume" }, { lift: "squat", role: "volume" }, { lift: "bench", role: "volume" }], accessories: [{ id: "lat-pulldown", reps: "8–12" }, { id: "rope-pushdown", reps: "10–15" }] },
      ],
      roles: {
        heavy: [
          { sets: 4, reps: 4, percentage: 77.5, rpe: "7" },
          { sets: 4, reps: 3, percentage: 82.5, rpe: "7–8" },
          { sets: 3, reps: 2, percentage: 87.5, rpe: "8–9", note: "puis 1 single à RPE 8 en option" },
          { sets: 2, reps: 2, percentage: 70, rpe: "6" },
        ],
        volume: [
          { sets: 4, reps: 6, percentage: 67.5, rpe: "7" },
          { sets: 4, reps: 6, percentage: 70, rpe: "7–8" },
          { sets: 3, reps: 5, percentage: 75, rpe: "8" },
          { sets: 2, reps: 5, percentage: 60, rpe: "5–6" },
        ],
        technique: [
          { sets: 3, reps: 4, percentage: 65, rpe: "6–7" },
          { sets: 4, reps: 3, percentage: 67.5, rpe: "7" },
          { sets: 4, reps: 3, percentage: 70, rpe: "7–8" },
          { sets: 2, reps: 3, percentage: 60, rpe: "5–6" },
        ],
      },
      weeks: [
        { phase: "Accumulation", accessorySets: 3, guidance: "Volume élevé, intensité modérée : construis la base du bloc." },
        { phase: "Progression", accessorySets: 3, guidance: "Les charges montent et le volume se stabilise." },
        { phase: "Intensification", accessorySets: 2, guidance: "Séries courtes et lourdes : moins d'accessoires pour garder de la fraîcheur." },
        { phase: "Décharge", accessorySets: 1, deload: true, guidance: "Décharge pour assimiler le bloc. S'il est entièrement réussi sans effort excessif, une hausse te sera proposée ensuite." },
      ],
    },
  };

  // Répartition des séances selon le nombre choisi, commune aux deux niveaux
  // (qui gardent leurs charges, séries et répétitions).
  const SPLITS = {
    2: [
      { day: "Jour 1", exercises: [{ lift: "squat", role: "heavy" }, { lift: "bench", role: "volume" }], accessories: [{ id: "cable-row", reps: "8–12" }, { id: "plank", reps: "30–45 s" }] },
      { day: "Jour 2", exercises: [{ lift: "deadlift", role: "heavy" }, { lift: "bench", role: "heavy" }, { lift: "squat", role: "technique" }], accessories: [{ id: "lat-pulldown", reps: "8–12" }] },
    ],
    3: levels.beginner.sessions,
    4: levels.expert.sessions,
    5: [
      ...levels.expert.sessions.slice(0, 3),
      { day: "Jour 4", exercises: [{ lift: "deadlift", role: "volume" }, { lift: "squat", role: "volume" }], accessories: [{ id: "lat-pulldown", reps: "8–12" }, { id: "hip-thrust", reps: "8–12" }] },
      { day: "Jour 5", exercises: [{ lift: "bench", role: "volume" }, { lift: "deadlift", role: "technique" }], accessories: [{ id: "rope-pushdown", reps: "10–15" }, { id: "face-pull", reps: "12–15" }] },
    ],
  };

  // Volume selon le rang Force du membre, figé à la validation : séries en
  // plus ou en moins (lourd, volume, renforcement), hors semaine de décharge.
  // Un bloc validé sans rang (avant cette règle) garde le volume de base.
  const RANK_VOLUME = {
    bronze: { heavy: -1, volume: -1, accessory: -1 },
    argent: { heavy: 0, volume: 0, accessory: -1 },
    or: { heavy: 0, volume: 0, accessory: 0 },
    elite: { heavy: 0, volume: 1, accessory: 0 },
    champion: { heavy: 1, volume: 1, accessory: 0 },
    chad: { heavy: 1, volume: 1, accessory: 1 },
  };

  const PRIORITY_ACCESSORY = {
    pectoraux: "chest",
    dos: "vpull",
    epaules: "lateral",
    bras: "biceps",
    quadriceps: "quad",
    "fessiers-ischios": "glute",
    abdos: "core",
    mollets: "calf",
  };

  // Variante adaptée quand un mouvement principal est remplacé, ou 1RM inconnus
  // (« En douceur ») : pas de % du 1RM.
  const SUBSTITUTE_WEEKS = [
    { reps: 10, effort: "RPE 7 · charge libre" },
    { reps: 10, effort: "RPE 7 · charge libre" },
    { reps: 8, effort: "RPE 7–8 · charge libre" },
    { reps: 10, effort: "RPE 6 · charge légère" },
  ];

  const deepFreeze = (value) => {
    if (value && typeof value === "object" && !Object.isFrozen(value)) {
      Object.freeze(value);
      Object.values(value).forEach(deepFreeze);
    }
    return value;
  };

  window.LuxaSbdTables = deepFreeze({
    lifts,
    VARIANTS,
    WARMUP,
    ROLE_LABELS,
    levels,
    SPLITS,
    RANK_VOLUME,
    PRIORITY_ACCESSORY,
    SUBSTITUTE_WEEKS,
  });
})();
