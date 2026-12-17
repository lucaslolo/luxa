// Bibliothèque d'exercices et choix automatique d'une variante adaptée au profil.
// Chaque exercice indique le matériel requis et les profils pour lesquels il est
// déconseillé ; l'ordre dans la liste est l'ordre de préférence par défaut.
(() => {
  const ALL = ["salle", "halteres", "maison"];
  const GYM = ["salle"];
  const DB = ["salle", "halteres"];
  const HOME = ["maison"];

  // avoid : indicateurs du profil (voir LuxaAthleteProfile.flags) qui excluent l'exercice.
  const ex = (id, name, patterns, type, equip, avoid = [], level = 1) => ({
    id,
    name,
    patterns: Array.isArray(patterns) ? patterns : [patterns],
    type,
    equip,
    avoid,
    level,
  });

  const LIBRARY = [
    // Jambes, dominante genou
    ex("back-squat", "Squat barre", "squat", "compound", GYM, ["senior", "knees", "lowerBack", "hips", "cardio"], 2),
    ex("goblet-squat", "Goblet squat", "squat", "compound", DB, ["senior", "knees", "hips"]),
    ex("leg-press", "Presse à cuisses (amplitude contrôlée)", "squat", "compound", GYM),
    ex("bodyweight-squat", "Squat au poids du corps", "squat", "compound", HOME, ["senior", "knees", "hips"]),
    ex("chair-stand", "Assis-debout depuis une chaise", "squat", "compound", ALL),

    // Chaîne postérieure, dominante hanche
    ex("deadlift", "Soulevé de terre", "hinge", "compound", GYM, ["senior", "lowerBack", "hips", "cardio"], 2),
    ex("rdl", "Soulevé de terre roumain", "hinge", "compound", DB, ["senior", "lowerBack"]),
    ex("band-rdl", "Soulevé de terre roumain à l'élastique", "hinge", "compound", HOME, ["senior", "lowerBack"]),
    ex("hip-thrust", "Hip thrust", ["hinge", "glute"], "compound", DB),
    ex("pull-through", "Pull-through à la poulie", ["hinge", "glute"], "compound", GYM),
    ex("glute-bridge", "Pont fessier", ["hinge", "glute"], "compound", ALL),

    // Unilatéral
    ex("bulgarian", "Fente bulgare", "unilateral", "compound", DB, ["senior", "knees", "hips"], 2),
    ex("reverse-lunge", "Fente arrière", "unilateral", "compound", ALL, ["senior", "knees", "hips"]),
    ex("step-up", "Montée sur marche basse", "unilateral", "compound", ALL),
    ex("single-leg-bridge", "Pont fessier sur une jambe", ["unilateral", "glute"], "isolation", ALL),

    // Isolation jambes
    ex("leg-curl", "Leg curl à la machine", "hamstring", "isolation", GYM),
    ex("db-leg-curl", "Leg curl haltère allongé", "hamstring", "isolation", ["halteres"]),
    ex("band-leg-curl", "Leg curl à l'élastique", "hamstring", "isolation", HOME),
    ex("leg-extension", "Leg extension", "quad", "isolation", GYM, ["knees"]),
    ex("band-leg-extension", "Extension de jambe assis à l'élastique", "quad", "isolation", ["halteres", "maison"], ["knees"]),
    ex("wall-sit", "Chaise contre le mur (isométrie)", ["squat", "quad"], "core", ALL),
    ex("hip-abduction", "Abduction de hanche à la machine", "glute", "isolation", GYM),
    ex("band-abduction", "Abduction de hanche à l'élastique", "glute", "isolation", ["halteres", "maison"]),
    ex("calf-raise", "Extensions mollets debout", "calf", "isolation", GYM),
    ex("step-calf-raise", "Extensions mollets sur une marche", "calf", "isolation", ["halteres", "maison"]),

    // Poussée horizontale
    ex("bench", "Développé couché barre", "hpush", "compound", GYM, ["senior", "shoulders", "elbows", "cardio"]),
    ex("db-bench", "Développé couché haltères (prise neutre)", "hpush", "compound", DB),
    ex("machine-press", "Développé assis à la machine", "hpush", "compound", GYM),
    ex("incline-db", "Développé incliné haltères", ["hpush", "chest"], "compound", DB),
    ex("pushup", "Pompes", "hpush", "compound", HOME, ["senior", "elbows", "heavy"]),
    ex("incline-pushup", "Pompes inclinées (mains sur un plan surélevé)", "hpush", "compound", HOME, ["elbows"]),
    ex("band-press", "Développé à l'élastique", "hpush", "compound", HOME),

    // Poussée verticale
    ex("ohp", "Développé militaire barre", "vpush", "compound", GYM, ["senior", "shoulders", "lowerBack", "cardio"], 2),
    ex("db-ohp", "Développé épaules haltères assis", "vpush", "compound", DB, ["shoulders"]),
    ex("landmine", "Landmine press à genoux", "vpush", "compound", GYM),
    ex("pike-pushup", "Pompes piquées", "vpush", "compound", HOME, ["senior", "shoulders", "elbows", "heavy"], 2),
    ex("band-ohp", "Développé épaules à l'élastique", "vpush", "compound", HOME, ["shoulders"]),

    // Tirage horizontal
    ex("barbell-row", "Rowing barre", "hpull", "compound", GYM, ["senior", "lowerBack"], 2),
    ex("chest-supported-row", "Rowing poitrine appuyée", "hpull", "compound", DB),
    ex("cable-row", "Tirage horizontal à la poulie", "hpull", "compound", GYM),
    ex("db-row", "Rowing haltère un bras, appui sur banc", "hpull", "compound", DB),
    ex("inverted-row", "Rowing inversé sous une table solide", "hpull", "compound", HOME, ["senior", "shoulders", "heavy"], 2),
    ex("band-row", "Rowing à l'élastique", "hpull", "compound", HOME),

    // Tirage vertical
    ex("pullup", "Tractions", "vpull", "compound", GYM, ["senior", "shoulders", "elbows", "heavy"], 2),
    ex("lat-pulldown", "Tirage vertical à la poulie (prise neutre)", "vpull", "compound", GYM),
    ex("db-pullover", "Pull-over haltère", "vpull", "compound", ["halteres"], ["shoulders"]),
    ex("band-pulldown", "Tirage vertical à l'élastique", "vpull", "compound", ["halteres", "maison"]),

    // Isolation haut du corps
    ex("cable-fly", "Écarté à la poulie", "chest", "isolation", GYM, ["shoulders"]),
    ex("pec-deck", "Pec deck (amplitude contrôlée)", "chest", "isolation", GYM),
    ex("db-fly", "Écarté haltères", "chest", "isolation", ["halteres"], ["shoulders"]),
    ex("squeeze-press", "Développé serré haltères (squeeze press)", "chest", "isolation", DB),
    ex("band-fly", "Écarté à l'élastique", "chest", "isolation", HOME),
    ex("db-lateral", "Élévations latérales haltères", "lateral", "isolation", DB),
    ex("cable-lateral", "Élévations latérales à la poulie", "lateral", "isolation", GYM),
    ex("band-lateral", "Élévations latérales à l'élastique", "lateral", "isolation", HOME),
    ex("face-pull", "Face pull à la poulie", "reardelt", "isolation", GYM),
    ex("incline-reverse-fly", "Oiseau haltères sur banc incliné", "reardelt", "isolation", DB),
    ex("band-pull-apart", "Écartés arrière à l'élastique", "reardelt", "isolation", ["halteres", "maison"]),
    ex("db-curl", "Curl haltères en supination", "biceps", "isolation", DB, ["elbows"]),
    ex("hammer-curl", "Curl marteau", "biceps", "isolation", DB),
    ex("cable-curl", "Curl à la poulie", "biceps", "isolation", GYM, ["elbows"]),
    ex("band-curl", "Curl à l'élastique", "biceps", "isolation", HOME),
    ex("skull-crusher", "Barre au front", "triceps", "isolation", DB, ["elbows", "senior"], 2),
    ex("rope-pushdown", "Extension triceps à la poulie (corde)", "triceps", "isolation", GYM),
    ex("overhead-db", "Extension triceps haltère au-dessus de la tête", "triceps", "isolation", DB, ["shoulders", "elbows"]),
    ex("kickback", "Kickback haltère", "triceps", "isolation", DB),
    ex("band-pushdown", "Extension triceps à l'élastique", "triceps", "isolation", HOME),

    // Gainage
    ex("dead-bug", "Dead bug", "core", "core", ALL),
    ex("plank", "Planche", "core", "core", ALL),
    ex("pallof", "Pallof press (anti-rotation)", "core", "core", ["salle", "maison"]),
    ex("side-plank", "Gainage latéral", "core", "core", ALL),
    ex("bird-dog", "Bird dog", "core", "core", ALL),
    ex("hanging-leg-raise", "Relevés de jambes suspendu", "core", "core", GYM, ["senior", "lowerBack", "shoulders", "heavy"], 2),

    // Équilibre
    ex("single-leg-balance", "Équilibre sur une jambe, appui à portée de main", "balance", "balance", ALL),
    ex("tandem-walk", "Marche talon-pointe en ligne", "balance", "balance", ALL),

    // Cardio
    ex("run-intervals", "Fractionné course : 10 × 30 s rapide / 30 s marche", "cardio", "cardio", ["halteres", "maison"], ["lowImpact", "cardio"]),
    ex("bike", "Vélo ou elliptique", "cardio", "cardio", GYM),
    ex("rower", "Rameur", "cardio", "cardio", GYM, ["lowerBack"]),
    ex("home-circuit", "Circuit sans saut : montées de genoux marchées, shadow boxing", "cardio", "cardio", ["halteres", "maison"]),
    ex("walk", "Marche rapide ou marche inclinée", "cardio", "cardio", ALL),
  ];

  // Muscles travaillés par série, pour le comptage du volume (js/physique-engine.js) :
  // `primary` compte 1 série, `secondary` 0,5. Équilibre et cardio n'y figurent pas.
  // Table séparée : elle ne change ni l'ordre ni le choix des exercices.
  // Clés : chest, back, frontDelts, sideDelts, rearDelts, biceps, triceps,
  // quads, hamstrings, glutes, calves, abs.
  const muscles = (primary, secondary = []) => Object.freeze({ primary: Object.freeze(primary), secondary: Object.freeze(secondary) });
  const MUSCLES_BY_EXERCISE = Object.freeze({
    "back-squat": muscles(["quads"], ["glutes"]),
    "goblet-squat": muscles(["quads"], ["glutes"]),
    "leg-press": muscles(["quads"], ["glutes"]),
    "bodyweight-squat": muscles(["quads"], ["glutes"]),
    "chair-stand": muscles(["quads"], ["glutes"]),
    deadlift: muscles(["glutes", "hamstrings"], ["back", "quads"]),
    rdl: muscles(["hamstrings"], ["glutes"]),
    "band-rdl": muscles(["hamstrings"], ["glutes"]),
    "hip-thrust": muscles(["glutes"], ["hamstrings"]),
    "pull-through": muscles(["glutes"], ["hamstrings"]),
    "glute-bridge": muscles(["glutes"], ["hamstrings"]),
    bulgarian: muscles(["quads"], ["glutes"]),
    "reverse-lunge": muscles(["quads"], ["glutes"]),
    "step-up": muscles(["quads"], ["glutes"]),
    "single-leg-bridge": muscles(["glutes"], ["hamstrings"]),
    "leg-curl": muscles(["hamstrings"]),
    "db-leg-curl": muscles(["hamstrings"]),
    "band-leg-curl": muscles(["hamstrings"]),
    "leg-extension": muscles(["quads"]),
    "band-leg-extension": muscles(["quads"]),
    "wall-sit": muscles(["quads"]),
    "hip-abduction": muscles(["glutes"]),
    "band-abduction": muscles(["glutes"]),
    "calf-raise": muscles(["calves"]),
    "step-calf-raise": muscles(["calves"]),
    bench: muscles(["chest"], ["triceps", "frontDelts"]),
    "db-bench": muscles(["chest"], ["triceps", "frontDelts"]),
    "machine-press": muscles(["chest"], ["triceps", "frontDelts"]),
    "incline-db": muscles(["chest"], ["frontDelts", "triceps"]),
    pushup: muscles(["chest"], ["triceps", "frontDelts"]),
    "incline-pushup": muscles(["chest"], ["triceps", "frontDelts"]),
    "band-press": muscles(["chest"], ["triceps", "frontDelts"]),
    ohp: muscles(["frontDelts"], ["sideDelts", "triceps"]),
    "db-ohp": muscles(["frontDelts"], ["sideDelts", "triceps"]),
    landmine: muscles(["frontDelts"], ["chest", "triceps"]),
    "pike-pushup": muscles(["frontDelts"], ["sideDelts", "triceps"]),
    "band-ohp": muscles(["frontDelts"], ["sideDelts", "triceps"]),
    "barbell-row": muscles(["back"], ["biceps", "rearDelts"]),
    "chest-supported-row": muscles(["back"], ["biceps", "rearDelts"]),
    "cable-row": muscles(["back"], ["biceps", "rearDelts"]),
    "db-row": muscles(["back"], ["biceps", "rearDelts"]),
    "inverted-row": muscles(["back"], ["biceps", "rearDelts"]),
    "band-row": muscles(["back"], ["biceps", "rearDelts"]),
    pullup: muscles(["back"], ["biceps"]),
    "lat-pulldown": muscles(["back"], ["biceps"]),
    "db-pullover": muscles(["back"], ["chest"]),
    "band-pulldown": muscles(["back"], ["biceps"]),
    "cable-fly": muscles(["chest"]),
    "pec-deck": muscles(["chest"]),
    "db-fly": muscles(["chest"]),
    "squeeze-press": muscles(["chest"], ["triceps"]),
    "band-fly": muscles(["chest"]),
    "db-lateral": muscles(["sideDelts"]),
    "cable-lateral": muscles(["sideDelts"]),
    "band-lateral": muscles(["sideDelts"]),
    "face-pull": muscles(["rearDelts"]),
    "incline-reverse-fly": muscles(["rearDelts"]),
    "band-pull-apart": muscles(["rearDelts"]),
    "db-curl": muscles(["biceps"]),
    "hammer-curl": muscles(["biceps"]),
    "cable-curl": muscles(["biceps"]),
    "band-curl": muscles(["biceps"]),
    "skull-crusher": muscles(["triceps"]),
    "rope-pushdown": muscles(["triceps"]),
    "overhead-db": muscles(["triceps"]),
    kickback: muscles(["triceps"]),
    "band-pushdown": muscles(["triceps"]),
    "dead-bug": muscles(["abs"]),
    plank: muscles(["abs"]),
    pallof: muscles(["abs"]),
    "side-plank": muscles(["abs"]),
    "bird-dog": muscles(["abs"]),
    "hanging-leg-raise": muscles(["abs"]),
  });

  const REASONS = {
    senior: "60 ans et plus",
    knees: "genoux",
    lowerBack: "bas du dos",
    shoulders: "épaules",
    elbows: "coudes ou poignets",
    hips: "hanches",
    lowImpact: "impact articulaire",
    heavy: "IMC élevé",
    cardio: "cœur ou tension",
  };

  // Patterns de secours quand aucune variante n'est compatible.
  const FALLBACK = {
    vpush: ["reardelt", "lateral"],
    hpush: ["chest"],
    vpull: ["hpull"],
    squat: ["quad", "glute"],
    unilateral: ["glute"],
    quad: ["glute"],
  };

  const LEVELS = { debutant: 1, intermediaire: 2, avance: 3 };

  function blockedBy(exercise, flags) {
    return exercise.avoid.filter((flag) => flags[flag]);
  }

  // Choisit l'exercice d'un pattern. Retourne { exercise, replaced } où
  // replaced décrit la variante standard écartée et la raison, s'il y a lieu.
  function pick(pattern, profile, flags, used = new Set()) {
    const level = LEVELS[profile.experience] || 1;
    const usable = (exercise) =>
      exercise.equip.includes(profile.equipment) && exercise.level <= level;
    const patterns = [pattern, ...(FALLBACK[pattern] || [])];

    for (const current of patterns) {
      const candidates = LIBRARY.filter(
        (exercise) => exercise.patterns.includes(current) && usable(exercise),
      );
      const allowed = candidates.filter(
        (exercise) => blockedBy(exercise, flags).length === 0,
      );
      if (!allowed.length) continue;
      const chosen = allowed.find((exercise) => !used.has(exercise.id)) || allowed[0];

      const standard = LIBRARY.find(
        (exercise) => exercise.patterns.includes(pattern) && usable(exercise),
      );
      let replaced = null;
      if (standard && standard.id !== chosen.id) {
        const reasons = blockedBy(standard, flags);
        if (reasons.length) {
          replaced = {
            from: standard.name,
            to: chosen.name,
            reason: reasons.map((flag) => REASONS[flag]).join(", "),
          };
        }
      }
      return { exercise: chosen, replaced };
    }
    return { exercise: null, replaced: null };
  }

  function find(id) {
    return LIBRARY.find((exercise) => exercise.id === id) || null;
  }

  window.LuxaExercises = Object.freeze({ LIBRARY, pick, find, blockedBy, REASONS, MUSCLES_BY_EXERCISE });
})();
