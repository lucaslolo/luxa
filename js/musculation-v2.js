// Générateur Musculation V2 (moteur `physique-2`, lot P-2). Calcul pur : reçoit
// les données du membre et renvoie la semaine prévue, sans rien lire ni écrire.
// Règles : docs/superpowers/specs/2026-12-17-physique-v2/conception.md, valeurs
// validées par le propriétaire dans chiffrage-p2.md (V1 à V15).
// Les anciens programmes (`physique-1`, `sbd`) ne passent jamais par ce fichier.
(() => {
  const Exercises = window.LuxaExercises;
  const Engine = window.LuxaPhysiqueEngine;
  const Tables = window.LuxaSbdTables;
  if (!Exercises || !Engine || !Tables) {
    throw new Error("Le générateur Musculation V2 nécessite la bibliothèque, le moteur d'analyse et les tables Force.");
  }

  const APPROACHES = Object.freeze(["powerbuilding", "hypertrophie", "force"]);
  const RANKS = Engine.RANK_KEYS;
  const MAJORS = Engine.MAJOR_GROUPS;
  // Avant-bras : non programmés tant que leur liste d'exercices n'est pas validée (§ 4.3).
  const COMPLEMENTS = Object.freeze(["biceps", "triceps", "calves", "abs"]);
  const rankIndex = (rank) => Math.max(0, RANKS.indexOf(rank));

  // V5 : séries effectives par groupe et par semaine, départ au bas de la fourchette.
  // Un groupe prioritaire part au bas de sa colonne (= haut de la fourchette normale, V4).
  const VOLUME = Object.freeze({
    bronze: { normal: 6, priority: 10, cap: 12 },
    argent: { normal: 8, priority: 12, cap: 14 },
    or: { normal: 10, priority: 14, cap: 16 },
    elite: { normal: 10, priority: 16, cap: 18 },
    champion: { normal: 12, priority: 18, cap: 20 },
    chad: { normal: 12, priority: 18, cap: 20 },
  });
  // V7 : grands groupes par séance (le plus, puis le moins) ; compléments par séance.
  const MAJORS_PER_SESSION = Object.freeze({
    bronze: [3, 2],
    argent: [3, 2],
    or: [2, 2],
    elite: [2, 2],
    champion: [2, 1],
    chad: [2, 1],
  });
  const COMPLEMENTS_PER_SESSION = 2;
  // V8 : 6 à 8 séries par groupe et par séance, 10 au plus.
  const SESSION_TARGET = 8;
  const SESSION_MAX = 10;
  // Une même séance découpe un groupe en exercices de 4 séries au plus.
  const SETS_PER_EXERCISE = 4;
  // V10 : délais en jours (48 h, 72 h, 24 h), prolongés seulement par la fatigue (P-3).
  const GAP_MAJOR = 2;
  const GAP_HEAVY_LOWER = 3;
  const GAP_COMPLEMENT = 1;
  // V9 : budget de durée, en secondes.
  const SET_SECONDS = 45;
  const REST_BASE = 150; // 2 à 3 min
  const REST_ISOLATION = 90; // 60 à 120 s
  const TRANSITION = 60;
  const RAMP_SET = SET_SECONDS + 60;
  const RAMP_SETS_SBD = 3; // 50 %, 70 %, 85 % (échauffement existant du programme Force)
  const RAMP_SETS_BASE = 1;
  const WARMUP_SECONDS = 600; // 5 à 10 min : la borne haute, pour ne jamais sous-estimer

  // Exercices par groupe : mouvement de base, puis isolation (§ 7.4).
  const PATTERNS = Object.freeze({
    chest: { base: ["hpush"], isolation: ["chest"] },
    back: { base: ["hpull", "vpull"], isolation: [] },
    shoulders: { base: ["vpush"], isolation: ["lateral", "reardelt"] },
    quads: { base: ["squat"], isolation: ["quad"] },
    hamstrings: { base: ["hinge"], isolation: ["hamstring"] },
    glutes: { base: ["glute"], isolation: [] },
    biceps: { base: [], isolation: ["biceps"] },
    triceps: { base: [], isolation: ["triceps"] },
    calves: { base: [], isolation: ["calf"] },
    abs: { base: [], isolation: ["core"] },
  });
  // Groupes travaillés en principal par un mouvement SBD (§ 7.2).
  const LIFT_GROUPS = Object.freeze({
    squat: ["quads", "glutes"],
    bench: ["chest"],
    deadlift: ["hamstrings", "glutes", "back"],
  });
  const LIFT_ORDER = Object.freeze(["squat", "bench", "deadlift"]);
  // Accessoire de l'approche Force orienté par une priorité (comme PRIORITY_ACCESSORY).
  const PRIORITY_PATTERN = Object.freeze({
    chest: "chest",
    back: "vpull",
    shoulders: "lateral",
    biceps: "biceps",
    triceps: "triceps",
    quads: "quad",
    hamstrings: "hamstring",
    glutes: "glute",
    abs: "core",
    calves: "calf",
  });

  // V1 et V12 : répétitions et RIR de base, avant ajustements.
  const PROFILES = Object.freeze({
    hypertrophie: { base: { reps: "6–12", rir: [1, 2] }, isolation: { reps: "6–15", rir: [0, 1] } },
    powerbuilding: { sbd: { rir: [2, 3] }, base: { reps: "6–12", rir: [1, 2] }, isolation: { reps: "6–12", rir: [0, 2] } },
    force: { base: { reps: "5–10", rir: [2, 3] }, isolation: { reps: "5–10", rir: [1, 2] } },
  });

  const clampInt = (value, min, max) => Math.min(max, Math.max(min, Math.round(value)));

  // V12 : un seul ajustement de prudence, le plus grand ; plafond 3 ; profil prudent 3 au minimum.
  function rir([low, high], { rank, weekInBlock, deload, conservative }) {
    const shift = Math.max(rankIndex(rank) <= 1 ? 1 : 0, weekInBlock === 0 ? 1 : 0, deload ? 2 : 0);
    let lo = Math.min(3, low + shift);
    let hi = Math.min(3, high + shift);
    if (conservative) {
      lo = Math.max(3, lo);
      hi = Math.max(3, hi);
    }
    return lo === hi ? String(lo) : `${lo}–${hi}`;
  }

  // V15 : tables expert à partir du rang de force Or, avec un record sur les trois mouvements.
  function forceLevel(forceRank, maxes) {
    const records = LIFT_ORDER.every((lift) => Number(maxes?.[lift]) > 0);
    return forceRank && rankIndex(forceRank) >= 2 && records ? "expert" : "beginner";
  }

  // `pick` filtre par niveau d'après l'ancienneté déclarée : V2 ne la lit jamais
  // (§ 3.3). Le niveau vient des données : débutant (ni évaluation complète ni
  // record) = exercices de niveau 1 ; sinon, toute la bibliothèque.
  const pickProfile = (equipment, beginner) => ({ equipment, experience: beginner ? "debutant" : "avance" });

  function liftExercise(lift, ctx) {
    const meta = Tables.lifts[lift];
    const barbell = Exercises.find(meta.libraryId);
    const blocked = !barbell.equip.includes(ctx.equipment) ? ["matériel"] : Exercises.blockedBy(barbell, ctx.flags).map((flag) => Exercises.REASONS[flag]);
    if (!blocked.length) return { id: barbell.id, name: meta.label, substitute: false };
    const { exercise } = Exercises.pick(meta.pattern, ctx.pickProfile, ctx.flags, ctx.used);
    if (!exercise) return null;
    return { id: exercise.id, name: exercise.name, substitute: true, from: meta.label, reason: blocked.join(", ") };
  }

  // Travail SBD d'une séance : rôle « lourd » (Powerbuilding) ou rôle des tables Force.
  // `step` : ligne des tables (0 à 3, 3 = semaine allégée), la semaine du bloc
  // par défaut ; à 2 séances en Powerbuilding, celle du mouvement (liftStep).
  function sbdItem(lift, role, ctx, step = ctx.weekInBlock) {
    const chosen = liftExercise(lift, ctx);
    if (!chosen) return null;
    ctx.used.add(chosen.id);
    const level = Tables.levels[ctx.level];
    const technique = ctx.technique.includes(lift);
    const actualRole = technique ? "technique" : role;
    const row = level.roles[actualRole][step];
    const extra = ctx.deload || !ctx.forceRank ? 0 : (Tables.RANK_VOLUME[ctx.forceRank]?.[actualRole === "heavy" ? "heavy" : "volume"] ?? 0);
    const sets = Math.max(1, row.sets + extra);
    const base = { id: chosen.id, lift, group: LIFT_GROUPS[lift][0], role: "sbd", sbdRole: actualRole, sets, rest: "2–3 min", ramp: RAMP_SETS_SBD };
    const variant = actualRole === "technique" && !chosen.substitute ? Tables.VARIANTS.technique[lift] : null;
    const name = variant || chosen.name;
    // Profil prudent (V2) : 8 à 12 répétitions, RIR 3 au minimum, jamais de % du 1RM.
    if (ctx.conservative) return { ...base, name, reps: "8–12", rir: "3", load: "charge libre", substitute: chosen.substitute, from: chosen.from, reason: chosen.reason };
    const max = Number(ctx.maxes?.[lift]);
    const free = chosen.substitute || !(max > 0);
    if (free) {
      const sub = Tables.SUBSTITUTE_WEEKS[step] || Tables.SUBSTITUTE_WEEKS[0];
      return { ...base, name, reps: String(sub.reps), rir: technique ? "3" : rir(PROFILES.powerbuilding.sbd.rir, { ...ctx.rirContext, rank: ctx.forceRank }), load: "charge libre", substitute: chosen.substitute, from: chosen.from, reason: chosen.reason };
    }
    // Approche Force : l'effort des tables Force (RPE), tel quel.
    const effort = ctx.approach === "force" ? { rir: null, rpe: row.rpe } : { rir: technique ? "3" : rir(PROFILES.powerbuilding.sbd.rir, { ...ctx.rirContext, rank: ctx.forceRank }) };
    return { ...base, name, reps: String(row.reps), ...effort, percentage: row.percentage, kg: Math.round((max * row.percentage) / 100 / 2.5) * 2.5 };
  }

  // Volume visé par groupe pour la semaine (V4, V5), avant toute réduction.
  function weeklyTargets({ generalRank, priorities }) {
    const table = VOLUME[generalRank] || VOLUME.bronze;
    const targets = {};
    [...MAJORS, ...COMPLEMENTS].forEach((group) => {
      targets[group] = priorities.includes(group) ? table.priority : table.normal;
    });
    return { targets, cap: table.cap };
  }

  // Jours (0 = départ) de chaque séance ; à défaut, répartis sur la semaine.
  function sessionDays(sessions, days) {
    if (Array.isArray(days) && days.length === sessions && days.every(Number.isInteger)) return days.slice();
    return Array.from({ length: sessions }, (_, index) => Math.floor((index * 7) / sessions));
  }

  // Écart circulaire entre deux jours d'une semaine qui se répète.
  const gap = (a, b) => {
    const d = Math.abs(a - b) % 7;
    return Math.min(d, 7 - d);
  };

  // Place chaque grand groupe dans assez de séances (V4, V7, V8, V10). Renvoie
  // null si impossible même à 3 grands groupes par séance.
  function placeMajors({ order, appearances, sessions, days, maxPerSession, fixed }) {
    const slots = Array.from({ length: sessions }, (_, index) => new Set(fixed[index] || []));
    let forced = false;
    for (const group of order) {
      const wanted = appearances[group] - slots.filter((slot) => slot.has(group)).length;
      for (let n = 0; n < wanted; n += 1) {
        const candidates = slots
          .map((slot, index) => ({ slot, index }))
          .filter(({ slot, index }) => !slot.has(group) && slots.every((other, j) => !other.has(group) || gap(days[index], days[j]) >= GAP_MAJOR));
        if (!candidates.length) break;
        const fits = candidates.filter(({ slot }) => slot.size < maxPerSession);
        const pool = fits.length ? fits : candidates.filter(({ slot }) => slot.size < 3);
        if (!pool.length) break;
        if (!fits.length) forced = true;
        pool.sort((a, b) => a.slot.size - b.slot.size || a.index - b.index);
        pool[0].slot.add(group);
      }
      if (!slots.some((slot) => slot.has(group))) return null;
    }
    return { slots: slots.map((slot) => [...slot]), forced };
  }

  function placeComplements({ groups, slots, days }) {
    const placed = slots.map(() => []);
    const counts = (index) => placed[index].length;
    groups.forEach(({ group, times }) => {
      for (let n = 0; n < times; n += 1) {
        const candidates = slots
          .map((_, index) => index)
          .filter((index) => !placed[index].includes(group) && counts(index) < COMPLEMENTS_PER_SESSION && placed.every((other, j) => !other.includes(group) || gap(days[index], days[j]) >= GAP_COMPLEMENT));
        if (!candidates.length) break;
        candidates.sort((a, b) => counts(a) - counts(b) || slots[a].length - slots[b].length || a - b);
        placed[candidates[0]].push(group);
      }
    });
    return placed;
  }

  // Nombre d'apparitions d'un groupe dans la semaine : 6 à 8 séries par séance
  // (V8), et 2 séances au moins pour une priorité dès 3 séances (V4).
  function appearancesFor(target, priority, sessions, perSession = SESSION_TARGET) {
    const byVolume = Math.ceil(target / perSession);
    const byPriority = priority && sessions >= 3 ? 2 : 1;
    return Math.min(sessions, Math.max(byVolume, byPriority));
  }

  function sessionSeconds(items) {
    return (
      WARMUP_SECONDS +
      items.reduce((total, item) => {
        const rest = item.role === "isolation" || item.role === "core" ? REST_ISOLATION : REST_BASE;
        return total + TRANSITION + (item.ramp || 0) * RAMP_SET + item.sets * (SET_SECONDS + rest);
      }, 0)
    );
  }

  // Exercices d'un groupe dans une séance : base puis isolation (§ 7.4), par
  // blocs de 4 séries au plus. Une priorité en Hypertrophie reçoit au moins deux
  // exercices d'angles différents (§ 5.3).
  function groupItems(group, sets, ctx, { priority, occurrence }) {
    const patterns = PATTERNS[group];
    const order = [...patterns.base.slice(occurrence % Math.max(1, patterns.base.length)), ...patterns.base.slice(0, occurrence % Math.max(1, patterns.base.length)), ...patterns.isolation];
    const pieces = Math.max(Math.ceil(sets / SETS_PER_EXERCISE), priority && ctx.approach === "hypertrophie" && sets >= 3 ? 2 : 1);
    const items = [];
    let left = sets;
    for (let i = 0; i < pieces && left > 0; i += 1) {
      const share = Math.ceil(left / (pieces - i));
      const pattern = order[Math.min(i, order.length - 1)];
      let { exercise, replaced } = Exercises.pick(pattern, ctx.pickProfile, ctx.flags, ctx.used);
      if (!exercise) continue;
      // Variantes déjà toutes faites dans la semaine : en reprendre une autre que
      // celle de cette séance, plutôt que d'allonger le même exercice.
      if (items.some((item) => item.id === exercise.id)) ({ exercise, replaced } = Exercises.pick(pattern, ctx.pickProfile, ctx.flags, new Set(items.map((item) => item.id))));
      // Plus aucune variante libre : les séries rejoignent l'exercice déjà choisi.
      const same = items.find((item) => item.id === exercise.id);
      if (same) {
        same.sets += share;
        left -= share;
        continue;
      }
      ctx.used.add(exercise.id);
      const isolation = exercise.type !== "compound";
      const kind = exercise.type === "core" ? "core" : isolation ? "isolation" : "base";
      const profile = PROFILES[ctx.approach][kind === "base" ? "base" : "isolation"];
      items.push({
        id: exercise.id,
        name: exercise.name,
        group,
        role: kind,
        sets: share,
        reps: kind === "core" ? "au temps" : profile.reps,
        rir: kind === "core" ? null : rir(profile.rir, { ...ctx.rirContext, rank: ctx.generalRank }),
        rest: kind === "base" ? "2–3 min" : "60–120 s",
        ramp: kind === "base" ? RAMP_SETS_BASE : 0,
        replaced: replaced || null,
      });
      left -= share;
    }
    return items;
  }

  // Séances de l'approche Force : tables du programme Force (T3), assistance
  // orientée par les priorités musculaires (§ 5.2).
  function forceSessions(ctx) {
    const split = Tables.SPLITS[Math.min(5, Math.max(2, ctx.sessions))];
    const week = Tables.levels[ctx.level].weeks[ctx.weekInBlock];
    return split.map((session, index) => {
      const items = session.exercises.map(({ lift, role }) => sbdItem(lift, role, ctx)).filter(Boolean);
      const accessorySets = ctx.deload ? 1 : clampInt(week.accessorySets + (ctx.forceRank ? Tables.RANK_VOLUME[ctx.forceRank].accessory : 0), 2, 3);
      const accessories = session.accessories.map((accessory) => Exercises.find(accessory.id));
      const priority = ctx.priorities[index % Math.max(1, ctx.priorities.length)];
      if (priority && PRIORITY_PATTERN[priority]) {
        const { exercise } = Exercises.pick(PRIORITY_PATTERN[priority], ctx.pickProfile, ctx.flags, ctx.used);
        if (exercise && !accessories.some((existing) => existing.id === exercise.id)) accessories.push(exercise);
      }
      accessories.forEach((accessory) => {
        const usable = accessory.equip.includes(ctx.equipment) && !Exercises.blockedBy(accessory, ctx.flags).length;
        const exercise = usable ? accessory : Exercises.pick(accessory.patterns[0], ctx.pickProfile, ctx.flags, ctx.used).exercise;
        if (!exercise) return;
        ctx.used.add(exercise.id);
        const kind = exercise.type === "core" ? "core" : exercise.type === "compound" ? "base" : "isolation";
        const group = Engine.groupOf(Exercises.MUSCLES_BY_EXERCISE[exercise.id]?.primary[0]) || null;
        const profile = PROFILES.force[kind === "base" ? "base" : "isolation"];
        items.push({ id: exercise.id, name: exercise.name, group, role: kind, sets: accessorySets, reps: kind === "core" ? "au temps" : profile.reps, rir: kind === "core" ? null : rir(profile.rir, { ...ctx.rirContext, rank: ctx.generalRank }), rest: kind === "base" ? "2–3 min" : "60–120 s", ramp: 0, replaced: usable ? null : { from: accessory.name, to: exercise.name } });
      });
      return { index, day: ctx.days[index], groups: [...new Set(items.map((item) => item.group).filter(Boolean))], items };
    });
  }

  // Mouvement SBD de chaque séance en Powerbuilding : un par séance (V1), les
  // trois dans la semaine dès 3 séances ; à 2 séances, squat et soulevé de terre
  // alternent d'une semaine à l'autre, celui qui ouvre le bloc changeant d'un
  // bloc à l'autre (bloc = 4 semaines : S, D, S, D puis D, S, D, S). Squat et
  // soulevé de terre lourds à 72 h.
  function powerbuildingLifts(sessions, days, weekIndex, weekInBlock) {
    if (sessions === 2) {
      const opener = Math.floor(weekIndex / 4) % 2 ? "deadlift" : "squat";
      const other = opener === "squat" ? "deadlift" : "squat";
      return [weekInBlock % 2 ? other : opener, "bench"];
    }
    // Toutes les répartitions équilibrées (chaque mouvement ⌊n/3⌋ ou ⌈n/3⌉ fois),
    // dans un ordre fixe ; la première qui écarte de 72 h les séances lourdes de
    // squat et de soulevé de terre, à défaut la première équilibrée.
    let fallback = null;
    const total = 3 ** sessions;
    for (let code = 0; code < total; code += 1) {
      const lifts = Array.from({ length: sessions }, (_, index) => LIFT_ORDER[Math.floor(code / 3 ** (sessions - 1 - index)) % 3]);
      const counts = LIFT_ORDER.map((lift) => lifts.filter((other) => other === lift).length);
      if (Math.max(...counts) - Math.min(...counts) > 1) continue;
      fallback ??= lifts;
      const lower = lifts.map((lift, index) => (lift === "bench" ? null : days[index])).filter((day) => day !== null);
      if (lower.every((day, i) => lower.slice(i + 1).every((other) => gap(day, other) >= GAP_HEAVY_LOWER))) return lifts;
    }
    return fallback;
  }

  // Ligne des tables d'un mouvement SBD. À 2 séances en Powerbuilding, squat et
  // soulevé de terre n'ont que 2 semaines chacun par bloc : chacun suit sa propre
  // progression, selon ses passages dans le bloc (1er passage : ligne d'entrée,
  // 2e : ligne suivante), et la semaine allégée du bloc (semaine 4) est celle du
  // mouvement qui la reçoit. La semaine la plus lourde n'est pas atteinte
  // (compromis validé). Développé couché et autres cas : la semaine du bloc.
  function liftStep(lift, ctx) {
    if (ctx.approach !== "powerbuilding" || ctx.sessions !== 2 || lift === "bench") return ctx.weekInBlock;
    return ctx.weekInBlock === 3 ? 3 : Math.floor(ctx.weekInBlock / 2);
  }

  // Place les grands groupes : 8 séries par séance de préférence, 10 au plus si
  // les séances manquent (V8), sans dépasser le nombre de grands groupes du rang.
  function placeWeek(ctx, sessions, days, lifts) {
    const { targets } = weeklyTargets(ctx);
    const [maxMajors] = MAJORS_PER_SESSION[ctx.generalRank] || MAJORS_PER_SESSION.bronze;
    const majorPriorities = ctx.priorities.filter((group) => MAJORS.includes(group));
    const complementPriorities = ctx.priorities.filter((group) => COMPLEMENTS.includes(group));
    const order = [...majorPriorities, ...complementPriorities, ...MAJORS.filter((group) => !majorPriorities.includes(group))];
    const fixed = lifts.map((lift) => [LIFT_GROUPS[lift][0]]);
    let best = null;
    for (const perSession of [SESSION_TARGET, SESSION_MAX, Infinity, null]) {
      // Dernier recours : une séance par groupe, pour qu'aucun ne manque. Jamais
      // préféré à un plan qui garde les priorités deux fois (V4) : trois grands
      // groupes dans une séance sont permis si besoin (V7).
      if (perSession === null && best) break;
      const appearances = {};
      order.forEach((group) => (appearances[group] = perSession === null ? 1 : appearancesFor(targets[group], ctx.priorities.includes(group), sessions, perSession)));
      const placement = placeMajors({ order, appearances, sessions, days, maxPerSession: maxMajors, fixed });
      if (placement && (!best || (best.placement.forced && !placement.forced))) best = { placement, appearances, order };
      if (placement && !placement.forced) break;
    }
    return best;
  }

  // Ordre d'affichage dans une séance (§ 7.4) : SBD, priorités musculaires dans
  // l'ordre du membre, autres grands groupes, compléments ; base avant isolation.
  function displayRank(item, ctx) {
    if (item.role === "sbd") return 0;
    const group = item.group;
    const base = ctx.priorities.includes(group) ? 1 + ctx.priorities.indexOf(group) : COMPLEMENTS.includes(group) ? 30 + COMPLEMENTS.indexOf(group) : 10 + MAJORS.indexOf(group);
    return base * 10 + (item.role === "base" ? 0 : item.role === "isolation" ? 1 : 2);
  }

  // Grands groupes générés dans cet ordre : les gros contributeurs d'abord, pour
  // que le volume indirect qu'ils donnent soit compté (V5 : séries effectives).
  const BUILD_ORDER = Object.freeze(["chest", "back", "quads", "hamstrings", "shoulders", "glutes"]);

  function hypertrophySessions(ctx, notes) {
    const { targets } = weeklyTargets(ctx);
    const lifts = ctx.approach === "powerbuilding" ? powerbuildingLifts(ctx.sessions, ctx.days, ctx.weekIndex, ctx.weekInBlock) : [];
    const plan = placeWeek(ctx, ctx.sessions, ctx.days, lifts);
    if (!plan) {
      notes.push({ kind: "too-few-sessions", text: "Pas assez de séances pour placer chaque grand groupe : ajoute une séance." });
      return [];
    }
    const { placement } = plan;
    if (placement.forced) notes.push({ kind: "three-majors", text: "Trois grands groupes dans certaines séances, pour qu'aucun ne manque dans la semaine." });

    const sessionsOut = placement.slots.map((groups, index) => ({ index, day: ctx.days[index], groups: [...groups], items: [] }));
    lifts.forEach((lift, index) => {
      const item = sbdItem(lift, "heavy", ctx, liftStep(lift, ctx));
      if (item) sessionsOut[index].items.push(item);
    });
    const all = () => sessionsOut.flatMap((session) => session.items);
    const counts = {};
    const occurrence = (group) => (counts[group] = (counts[group] ?? -1) + 1);
    const complementPriorities = ctx.priorities.filter((group) => COMPLEMENTS.includes(group));
    const sequence = [...ctx.priorities, ...BUILD_ORDER.filter((group) => !ctx.priorities.includes(group))];
    // Séries directes = volume visé moins le volume déjà reçu (indirect et SBD),
    // 2 au moins pour qu'aucun grand groupe placé ne disparaisse, 10 par séance au plus.
    sequence.forEach((group) => {
      const hosts = sessionsOut.filter((session) => session.groups.includes(group));
      if (!hosts.length) return;
      const remaining = Math.max(0, targets[group] - (volumeOf(all())[group] || 0));
      hosts.forEach((session) => {
        const fromSbd = session.items.some((item) => item.role === "sbd" && LIFT_GROUPS[item.lift].includes(group));
        const share = Math.ceil(remaining / hosts.length);
        const sets = Math.min(SESSION_MAX, fromSbd ? share : Math.max(2, share));
        if (sets > 0) session.items.push(...groupItems(group, sets, ctx, { priority: ctx.priorities.includes(group), occurrence: occurrence(group) }));
      });
    });

    // Compléments non prioritaires : même règle, placés après les grands groupes.
    const complementGroups = COMPLEMENTS.filter((group) => !complementPriorities.includes(group)).map((group) => ({ group, times: appearancesFor(targets[group], false, ctx.sessions) }));
    const complements = placeComplements({ groups: complementGroups, slots: placement.slots, days: ctx.days });
    complementGroups.forEach(({ group }) => {
      const hosts = sessionsOut.filter((session) => complements[session.index].includes(group));
      if (!hosts.length) return;
      const remaining = Math.max(0, targets[group] - (volumeOf(all())[group] || 0));
      if (remaining <= 0) {
        notes.push({ kind: "covered", group, text: `${Engine.GROUP_LABELS[group]} : déjà travaillés par les exercices de base.` });
        return;
      }
      const perHost = Math.max(2, Math.ceil(remaining / hosts.length));
      hosts.forEach((session) => {
        session.groups.push(group);
        session.items.push(...groupItems(group, perHost, ctx, { priority: false, occurrence: occurrence(group) }));
      });
    });
    return sessionsOut;
  }

  // V5 : plafond par groupe. Retire des séries d'isolation non prioritaire (2 au moins par exercice).
  function enforceCap(sessionsOut, ctx, cap) {
    const items = () => sessionsOut.flatMap((session) => session.items);
    const over = (group) => (volumeOf(items())[group] || 0) > cap;
    [...MAJORS, ...COMPLEMENTS].forEach((group) => {
      const mine = (role) => items().filter((item) => item.group === group && item.role === role);
      // isolation (2 séries au moins), puis isolation retirée, puis mouvement de base (2 au moins).
      while (over(group) && mine("isolation").some((item) => item.sets > 2)) mine("isolation").find((item) => item.sets > 2).sets -= 1;
      while (over(group) && mine("isolation").length > 0) {
        const item = mine("isolation").pop();
        const session = sessionsOut.find((one) => one.items.includes(item));
        session.items.splice(session.items.indexOf(item), 1);
      }
      while (over(group) && mine("base").some((item) => item.sets > 2)) mine("base").find((item) => item.sets > 2).sets -= 1;
      // Encore au-dessus (séries SBD des tables Force, jamais réduites ici) :
      // mouvement de base retiré, seulement si un mouvement SBD travaille déjà
      // le groupe en principal (V7 : aucun grand groupe absent de la semaine).
      const bySbd = () => items().some((item) => item.role === "sbd" && Exercises.MUSCLES_BY_EXERCISE[item.id]?.primary.some((muscle) => Engine.groupOf(muscle) === group));
      while (over(group) && mine("base").length > 0 && bySbd()) {
        const item = mine("base").pop();
        const session = sessionsOut.find((one) => one.items.includes(item));
        session.items.splice(session.items.indexOf(item), 1);
      }
    });
  }

  // V3 : au moins 2 séries directes de portion latérale et de portion
  // postérieure par semaine, si les épaules sont prioritaires ou dès 4 séances.
  function shoulderPortions(sessionsOut, ctx) {
    if (!(ctx.priorities.includes("shoulders") || ctx.sessions >= 4)) return;
    const volume = Engine.plannedVolume(sessionsOut.map((session) => ({ items: session.items.map((item) => ({ id: item.id, sets: item.sets })) })));
    [
      ["sideDelts", "lateral"],
      ["rearDelts", "reardelt"],
    ].forEach(([portion, pattern]) => {
      const direct = volume.muscles[portion]?.direct || 0;
      if (direct >= 2) return;
      const target = sessionsOut.find((session) => session.groups.includes("shoulders")) || sessionsOut[sessionsOut.length - 1];
      if (!target) return;
      const { exercise } = Exercises.pick(pattern, ctx.pickProfile, ctx.flags, ctx.used);
      if (!exercise) return;
      ctx.used.add(exercise.id);
      const profile = PROFILES[ctx.approach].isolation;
      target.items.push({ id: exercise.id, name: exercise.name, group: "shoulders", role: "isolation", sets: 2 - Math.floor(direct), reps: profile.reps, rir: rir(profile.rir, { ...ctx.rirContext, rank: ctx.generalRank }), rest: "60–120 s", ramp: 0, replaced: null });
    });
  }

  // Séries effectives par groupe (1 en principal, 0,5 en secondaire ; § 6.4),
  // une série comptant au plus 1 par groupe : même règle que l'analyse P-1.
  function volumeOf(items) {
    const groups = {};
    items.forEach((item) => {
      Object.entries(Engine.groupContribution(item.id) || {}).forEach(([group, value]) => (groups[group] = (groups[group] || 0) + value * item.sets));
    });
    return groups;
  }

  // V9 et § 7.5 : réduit les séances trop longues, dans l'ordre validé. Jamais
  // une priorité, le mouvement de base d'un grand groupe ni le SBD.
  function fitDuration(sessionsOut, ctx, notes) {
    const budget = ctx.minutes * 60;
    const { targets } = weeklyTargets(ctx);
    const items = () => sessionsOut.flatMap((session) => session.items);
    const protectedItem = (item) => item.role === "sbd" || ctx.priorities.includes(item.group) || (item.role === "base" && MAJORS.includes(item.group));
    const complement = (item) => !protectedItem(item) && COMPLEMENTS.includes(item.group);
    const above = (item) => !protectedItem(item) && item.sets > 2 && (volumeOf(items())[item.group] || 0) - 1 >= targets[item.group];
    const dropped = new Set();
    sessionsOut.forEach((session) => {
      const over = () => sessionSeconds(session.items) > budget;
      // 1. séries au-delà du volume visé des groupes non prioritaires ;
      while (over() && session.items.some(above)) session.items.find(above).sets -= 1;
      // 2. une série de moins sur chaque complément (2 au moins) ;
      while (over() && session.items.some((item) => complement(item) && item.sets > 2)) {
        session.items.filter((item) => complement(item) && item.sets > 2).forEach((item) => (item.sets -= 1));
      }
      // 3. un complément déplacé vers une séance qui a du temps, 4. sinon retiré ;
      while (over() && session.items.some(complement)) {
        const index = session.items.map(complement).lastIndexOf(true);
        const [item] = session.items.splice(index, 1);
        const host = sessionsOut.find((other) => other !== session && !other.items.some((x) => x.group === item.group) && sessionSeconds([...other.items, item]) <= budget);
        if (host) host.items.push(item);
        else dropped.add(`${item.group}|${session.index}`);
      }
      // 5. en dernier recours, l'isolation non prioritaire d'un grand groupe (2 séries au moins).
      while (over() && session.items.some((item) => !protectedItem(item) && item.sets > 2)) {
        session.items.filter((item) => !protectedItem(item) && item.sets > 2).forEach((item) => (item.sets -= 1));
      }
    });
    dropped.forEach((key) => {
      const [group, index] = key.split("|");
      notes.push({ kind: "dropped", group, text: `${Engine.GROUP_LABELS[group]} : retiré de la séance ${Number(index) + 1}, faute de temps.` });
    });
    sessionsOut.forEach((session) => {
      session.groups = session.groups.filter((group) => session.items.some((item) => item.group === group || (item.lift && LIFT_GROUPS[item.lift].includes(group))));
      session.items.sort((a, b) => displayRank(a, ctx) - displayRank(b, ctx));
      session.minutes = Math.round(sessionSeconds(session.items) / 60);
      if (session.minutes > ctx.minutes) notes.push({ kind: "long", session: session.index, text: `Séance ${session.index + 1} : environ ${session.minutes} min, plus que les ${ctx.minutes} min choisies.` });
    });
  }

  // V10 : semaine allégée, 60 % des séries (1 au moins).
  function deloadSets(sessionsOut) {
    sessionsOut.forEach((session) => session.items.forEach((item) => {
      if (item.role !== "sbd") item.sets = Math.max(1, Math.round(item.sets * 0.6));
    }));
  }

  function normalizeOptions(options = {}) {
    const approach = APPROACHES.includes(options.approach) ? options.approach : "hypertrophie";
    const generalRank = RANKS.includes(options.generalRank) ? options.generalRank : "bronze";
    const forceRank = RANKS.includes(options.forceRank) ? options.forceRank : null;
    const priorities = (Array.isArray(options.priorities) ? options.priorities : []).filter((group, index, list) => [...MAJORS, ...COMPLEMENTS].includes(group) && list.indexOf(group) === index).slice(0, 2);
    const sessions = clampInt(Number(options.sessions) || 3, 2, 6);
    const minutes = clampInt(Number(options.minutes) || 60, 30, 120);
    const equipment = ["salle", "halteres", "maison"].includes(options.equipment) ? options.equipment : "salle";
    const flags = options.flags && typeof options.flags === "object" ? options.flags : {};
    const weekInBlock = clampInt(Number(options.weekInBlock) || 0, 0, 3);
    const weekIndex = Math.max(0, Math.floor(Number(options.weekIndex) || 0));
    const technique = (Array.isArray(options.technique) ? options.technique : []).filter((lift) => LIFT_ORDER.includes(lift));
    const maxes = options.maxes && typeof options.maxes === "object" ? options.maxes : {};
    const beginner = Boolean(options.beginner);
    const conservative = Boolean(flags.conservative);
    const deload = weekInBlock === 3;
    return {
      approach,
      generalRank,
      forceRank,
      priorities,
      sessions,
      minutes,
      equipment,
      flags,
      weekInBlock,
      weekIndex,
      technique,
      maxes,
      beginner,
      conservative,
      deload,
      days: sessionDays(sessions, options.days),
      level: forceLevel(forceRank, maxes),
      pickProfile: pickProfile(equipment, beginner),
      used: new Set(),
      rirContext: { weekInBlock, deload, conservative },
    };
  }

  // Semaine prévue. Renvoie { sessions, volume, targets, notes, level }.
  function buildWeek(options) {
    const ctx = normalizeOptions(options);
    const notes = [];
    const sessionsOut = ctx.approach === "force" ? forceSessions(ctx) : hypertrophySessions(ctx, notes);
    if (ctx.approach !== "force") {
      shoulderPortions(sessionsOut, ctx);
      enforceCap(sessionsOut, ctx, weeklyTargets(ctx).cap);
    }
    if (ctx.deload) deloadSets(sessionsOut);
    fitDuration(sessionsOut, ctx, notes);
    const volume = volumeOf(sessionsOut.flatMap((session) => session.items));
    const { targets, cap } = weeklyTargets(ctx);
    if (!ctx.deload && ctx.approach !== "force") {
      [...MAJORS, ...COMPLEMENTS].forEach((group) => {
        const done = Math.floor((volume[group] || 0) * 2) / 2;
        if (done < targets[group]) notes.push({ kind: "under", group, text: `${Engine.GROUP_LABELS[group]} : ${String(done).replace(".", ",")} séries cette semaine, en dessous des ${targets[group]} conseillées.` });
      });
    }
    MAJORS.forEach((group) => {
      if (!PATTERNS[group].base.concat(PATTERNS[group].isolation).some((pattern) => Exercises.pick(pattern, ctx.pickProfile, ctx.flags).exercise)) {
        notes.push({ kind: "no-exercise", group, text: `${Engine.GROUP_LABELS[group]} : aucun exercice possible avec ton matériel et tes limitations.` });
      }
    });
    const freeze = (value) => {
      if (value && typeof value === "object" && !Object.isFrozen(value)) {
        Object.freeze(value);
        Object.values(value).forEach(freeze);
      }
      return value;
    };
    const sessions = sessionsOut.map(({ index, day, groups, items, minutes }) => ({
      index,
      day,
      groups: groups.filter((group) => items.some((item) => item.group === group || (item.lift && LIFT_GROUPS[item.lift].includes(group)))),
      items: items.map((item) => ({ ...item })),
      minutes,
    }));
    return freeze({ approach: ctx.approach, level: ctx.approach === "hypertrophie" ? null : ctx.level, sessions, volume, targets, cap, notes });
  }

  // § 7.3 : le plus petit nombre de séances (2 à 6) qui place chaque grand
  // groupe sans dépasser le nombre de grands groupes du rang, et chaque priorité
  // deux fois. En Force, les tables couvrent les trois mouvements dès 2 séances.
  function recommendedSessions(options = {}) {
    const ctx = normalizeOptions({ ...options, sessions: 3 });
    if (ctx.approach === "force") return 3;
    for (let sessions = 2; sessions <= 6; sessions += 1) {
      const days = sessionDays(sessions);
      const lifts = ctx.approach === "powerbuilding" ? powerbuildingLifts(sessions, days, 0, 0) : [];
      const plan = placeWeek(ctx, sessions, days, lifts);
      const prioritiesTwice = sessions < 3 || ctx.priorities.every((group) => plan?.placement.slots.filter((slot) => slot.includes(group)).length >= 2);
      if (plan && !plan.placement.forced && prioritiesTwice) return sessions;
    }
    return 6;
  }

  window.LuxaMusculationV2 = Object.freeze({
    APPROACHES,
    COMPLEMENTS,
    VOLUME,
    MAJORS_PER_SESSION,
    rir,
    forceLevel,
    buildWeek,
    recommendedSessions,
  });
})();
