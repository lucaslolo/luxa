// Objectifs de performance (SBD, course, HYROX) et analyse de faisabilité.
// Source unique des objectifs : le Dashboard (« Améliorer mes performances »)
// et les pages de programme lisent et écrivent la même clé localStorage.
(() => {
  const STORAGE_KEY = "luxa-fit-goals-v1";
  const KINDS = ["sbd", "running", "hyrox", "hybrid"];
  const LIFTS = { squat: "Squat", bench: "Développé couché", deadlift: "Soulevé de terre" };
  const DAY = 86400000;
  // Horizon maximal d'un objectif : au-delà de 24 semaines, mieux vaut fixer
  // une étape intermédiaire.
  const MAX_DAYS = 168;
  // Distances de course : valeur enregistrée dans l'objectif -> clé du
  // record (luxa-fit-performance-v1), distance réelle et libellé.
  const RUN_DISTANCES = Object.freeze({
    5: Object.freeze({ key: "fiveKm", meters: 5000, label: "5 km", name: "5 km" }),
    10: Object.freeze({ key: "tenKm", meters: 10000, label: "10 km", name: "10 km" }),
    21: Object.freeze({ key: "halfMarathon", meters: 21097.5, label: "21,1 km", name: "semi-marathon" }),
    42: Object.freeze({ key: "marathon", meters: 42195, label: "42,2 km", name: "marathon" }),
  });

  // Test de 12 minutes (records.runTest, en mètres) : sert à estimer un niveau
  // quand aucun chrono n'est enregistré.
  const RUN_TEST = Object.freeze({ seconds: 720, name: "test de 12 minutes" });
  // Chrono HYROX estimé : environ 1,85 fois le chrono sur 10 km, le rapport des
  // seuils de rangs du site (performance.js), borné à 4 h.
  const HYROX_PER_TEN_KM = 1.85;

  // ---- Dates (jour local, format AAAA-MM-JJ) --------------------------------
  function toISODate(date) {
    const pad = (value) => String(value).padStart(2, "0");
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  }
  function parseISODate(value) {
    if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
    const [year, month, day] = value.split("-").map(Number);
    const date = new Date(year, month - 1, day);
    return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day ? date : null;
  }
  const today = () => toISODate(new Date());
  const daysBetween = (from, to) => Math.round((parseISODate(to) - parseISODate(from)) / DAY);
  function formatDate(value) {
    const date = parseISODate(value);
    return date
      ? new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long", year: "numeric" }).format(date)
      : "";
  }
  function addDays(value, days) {
    const date = parseISODate(value);
    date.setDate(date.getDate() + days);
    return toISODate(date);
  }

  // ---- Durées --------------------------------------------------------------
  function parseClock(value) {
    if (typeof value !== "string") return null;
    const parts = value.trim().split(":");
    if (parts.length < 2 || parts.length > 3 || parts.some((part) => !/^\d+$/.test(part))) return null;
    const numbers = parts.map(Number);
    if (numbers.slice(1).some((number) => number > 59)) return null;
    const total = numbers.reduce((sum, number) => sum * 60 + number, 0);
    return total > 0 ? total : null;
  }
  function formatClock(totalSeconds) {
    const seconds = Math.max(0, Math.round(totalSeconds));
    const hours = Math.floor(seconds / 3600);
    const minutes = Math.floor((seconds % 3600) / 60);
    const rest = String(seconds % 60).padStart(2, "0");
    return hours ? `${hours}:${String(minutes).padStart(2, "0")}:${rest}` : `${minutes}:${rest}`;
  }
  const formatKg = (value) => `${new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 1 }).format(value)} kg`;

  // ---- Lecture / écriture ---------------------------------------------------
  function normalizeDates(value) {
    const date = parseISODate(value?.date) ? value.date : null;
    const start = parseISODate(value?.start) ? value.start : null;
    if (!date || !start || daysBetween(start, date) < 1 || daysBetween(start, date) > 730) return null;
    return { date, start };
  }

  // Analyse figée d'un objectif de course : chrono du moment et projection, en
  // secondes, calculés le jour `on`.
  function normalizeProjection(value) {
    const isTime = (seconds) => Number.isInteger(seconds) && seconds > 0 && seconds < 86400;
    return value && parseISODate(value.on) && isTime(value.current) && isTime(value.seconds)
      ? { on: value.on, current: value.current, seconds: value.seconds }
      : null;
  }

  function normalizeGoal(kind, value) {
    if (!value || typeof value !== "object") return null;
    const dates = normalizeDates(value);
    if (!dates) return null;
    if (kind === "sbd") {
      const goal = { ...dates };
      Object.keys(LIFTS).forEach((lift) => {
        const kg = Number(value[lift]);
        if (Number.isFinite(kg) && kg > 0 && kg <= 1000) goal[lift] = kg;
      });
      return Object.keys(LIFTS).some((lift) => goal[lift]) ? goal : null;
    }
    if (kind === "running") {
      const distance = Number(value.distance);
      const time = Number(value.time);
      if (!RUN_DISTANCES[distance] || !Number.isInteger(time)) return null;
      const pace = time / (RUN_DISTANCES[distance].meters / 1000);
      if (pace < 150 || pace > 900) return null;
      const goal = { ...dates, distance, time };
      const weeklyKm = Number(value.weeklyKm);
      const longestKm = Number(value.longestKm);
      const frequency = Number(value.frequency);
      if (Number.isFinite(weeklyKm) && weeklyKm >= 6 && weeklyKm <= 180) goal.weeklyKm = weeklyKm;
      if (Number.isFinite(longestKm) && longestKm >= 2 && longestKm <= 60) goal.longestKm = longestKm;
      if ([2, 3, 4, 5, 6].includes(frequency)) goal.frequency = frequency;
      const projection = normalizeProjection(value.projection);
      if (projection) goal.projection = projection;
      return goal;
    }
    if (kind === "hyrox") {
      const time = Number(value.time);
      if (!Number.isInteger(time) || time < 2700 || time > 4 * 3600) return null;
      return { ...dates, time };
    }
    if (kind === "hybrid") {
      // Cap HYROX daté + chrono de course à pied (5 ou 10 km) menés de front.
      const hyroxTime = Number(value.hyroxTime);
      const distance = Number(value.distance);
      const runTime = Number(value.runTime);
      if (!Number.isInteger(hyroxTime) || hyroxTime < 2700 || hyroxTime > 4 * 3600) return null;
      if (![5, 10].includes(distance) || !Number.isInteger(runTime)) return null;
      const pace = runTime / (RUN_DISTANCES[distance].meters / 1000);
      if (pace < 150 || pace > 900) return null;
      return { ...dates, hyroxTime, distance, runTime };
    }
    return null;
  }

  function loadAll() {
    const empty = { sbd: null, running: null, hyrox: null, hybrid: null };
    try {
      const serialized = localStorage.getItem(STORAGE_KEY);
      if (serialized === null) return empty;
      const parsed = JSON.parse(serialized);
      KINDS.forEach((kind) => {
        empty[kind] = normalizeGoal(kind, parsed?.[kind]);
      });
    } catch (error) {
      console.warn("Objectifs enregistrés illisibles, ils sont ignorés.", error);
    }
    return empty;
  }

  function load(kind) {
    return loadAll()[kind] || null;
  }

  // Enregistre un objectif. La date de départ du plan est conservée tant que
  // l'objectif ne change pas : les séances déjà validées gardent leur semaine.
  function save(kind, value) {
    if (!KINDS.includes(kind)) throw new Error("Type d'objectif inconnu.");
    const previous = load(kind);
    const sameTarget =
      previous &&
      previous.date === value.date &&
      (kind === "sbd"
        ? Object.keys(LIFTS).every((lift) => (previous[lift] || null) === (Number(value[lift]) || null))
        : kind === "running"
          ? previous.distance === Number(value.distance) && previous.time === Number(value.time)
          : kind === "hybrid"
            ? previous.hyroxTime === Number(value.hyroxTime) &&
              previous.distance === Number(value.distance) &&
              previous.runTime === Number(value.runTime)
            : previous.time === Number(value.time));
    const start = sameTarget ? previous.start : today();
    // Seuls les réglages de préparation de la course sont repris de l'ancien
    // objectif ; un mouvement SBD laissé vide est bien retiré.
    const base = kind === "running" && previous ? previous : {};
    const goal = normalizeGoal(kind, { ...base, ...value, start });
    if (!goal) throw new Error("Objectif invalide : vérifie les valeurs et la date.");
    if (!sameTarget && daysBetween(today(), goal.date) < 7) throw new Error("Choisis une date au moins 7 jours après aujourd'hui.");
    if (!sameTarget && daysBetween(today(), goal.date) > MAX_DAYS)
      throw new Error("Choisis une date dans les 24 prochaines semaines : au-delà, fixe d'abord une étape intermédiaire.");
    return write(kind, kind === "running" ? withProjection(goal) : goal);
  }

  function write(kind, goal) {
    const all = loadAll();
    all[kind] = goal;
    localStorage.setItem(STORAGE_KEY, JSON.stringify(all));
    window.dispatchEvent(new CustomEvent("luxafit:goalchange", { detail: { kind, goal: { ...goal } } }));
    return goal;
  }

  // Refait l'analyse de l'objectif de course avec les chronos actuels, à la
  // demande du membre. L'objectif, sa date et le départ du plan ne changent pas.
  function reassessRunning() {
    const goal = load("running");
    return goal ? write("running", withProjection(goal)) : null;
  }

  function clear(kind) {
    const all = loadAll();
    all[kind] = null;
    localStorage.setItem(STORAGE_KEY, JSON.stringify(all));
    window.dispatchEvent(new CustomEvent("luxafit:goalchange", { detail: { kind, goal: null } }));
  }

  // ---- Calendrier du plan ---------------------------------------------------
  // Nombre de semaines du plan, semaine en cours et identifiant stable.
  // Semaines d'un plan daté. `endOffset` : jour de la dernière semaine (0 = son
  // premier jour) où tombe la date visée ; la dernière semaine y est calée
  // (voir LuxaTrainingLog.weekDates). Par défaut 1, l'ancien découpage.
  function schedule(goal, min = 3, max = 24, endOffset = 1) {
    const total = Math.min(max, Math.max(min, Math.floor((daysBetween(goal.start, goal.date) - endOffset) / 7) + 1));
    const elapsed = Math.floor(daysBetween(goal.start, today()) / 7);
    return {
      weeks: total,
      current: Math.min(total - 1, Math.max(0, elapsed)),
      daysLeft: daysBetween(today(), goal.date),
      plan: `${goal.start}_${goal.date}`,
      start: goal.start,
      final: { date: goal.date, endOffset, weeks: total },
    };
  }

  // ---- Faisabilité ----------------------------------------------------------
  const VERDICTS = {
    atteint: { label: "Déjà atteint", rank: 0 },
    realiste: { label: "Réaliste", rank: 1 },
    ambitieux: { label: "Ambitieux mais possible", rank: 2 },
    irrealiste: { label: "Peu réaliste", rank: 3 },
  };
  const worst = (verdicts) => verdicts.reduce((a, b) => (VERDICTS[b].rank > VERDICTS[a].rank ? b : a), "atteint");

  function athlete() {
    const Profile = window.LuxaAthleteProfile;
    if (!Profile) return { profile: null, saved: false };
    const { profile, saved } = Profile.load();
    return { profile, saved };
  }

  // Les gains ralentissent avec l'âge (récupération) : facteur appliqué aux taux.
  function ageFactor(profile) {
    if (!profile) return 1;
    if (profile.age >= 60) return 0.6;
    if (profile.age >= 45) return 0.75;
    if (profile.age >= 35) return 0.9;
    return 1;
  }

  // Verdict sur un écart à combler : « progress » est la part du chemin que
  // l'on peut raisonnablement parcourir d'ici la date (1 = tout le chemin).
  function verdictFor(needed, possible) {
    if (needed <= 0) return "atteint";
    if (possible >= needed) return "realiste";
    if (possible * 1.6 >= needed) return "ambitieux";
    return "irrealiste";
  }

  // SBD : gain mensuel réaliste selon l'expérience, l'âge et le niveau relatif
  // (plus on est proche du top 1 %, plus les gains sont lents).
  function assessSbd(goal, maxes) {
    const { profile, saved } = athlete();
    const weeks = Math.max(0, daysBetween(today(), goal.date) / 7);
    const experience = saved ? profile.experience : "intermediaire";
    const baseRate = { debutant: 0.035, intermediaire: 0.015, avance: 0.0075 }[experience] || 0.015;
    const rankTables = window.luxaFitPerformance?.getRankTables?.(profile?.sex === "femme" ? "femme" : "homme");
    const chad = rankTables?.strength?.find((rank) => rank.key === "chad")?.ratios;
    const elite = rankTables?.strength?.find((rank) => rank.key === "elite")?.ratios;
    const bodyweight = saved ? profile.weight : null;
    const Log = window.LuxaTrainingLog;
    const lifts = [];
    const undeclared = [];
    Object.entries(LIFTS).forEach(([key, label]) => {
      if (!goal[key]) return;
      const declared = Number(maxes?.[key]);
      if (!(declared > 0)) {
        undeclared.push(label);
        return;
      }
      const recent = Log ? Log.recentOneRepMax(key) : null;
      const current = recent && recent > declared ? recent : declared;
      let rate = baseRate * ageFactor(saved ? profile : null);
      if (bodyweight && elite && current / bodyweight >= elite[key]) rate *= 0.6;
      const projected = current * (1 + rate) ** (weeks / 4.345);
      const target = goal[key];
      let verdict = verdictFor(target - current, projected - current);
      const notes = [];
      if (weeks < 3 && verdict !== "atteint") verdict = "irrealiste";
      if (bodyweight && chad && target / bodyweight > chad[key] * 1.05) {
        verdict = "irrealiste";
        notes.push(`${formatKg(target)} représente ${(target / bodyweight).toFixed(2).replace(".", ",")} × ton poids de corps, au-delà du top 1 % (×${String(chad[key]).replace(".", ",")}).`);
      }
      if (recent && recent < declared * 0.95) notes.push(`Tes dernières séances indiquent un 1RM proche de ${formatKg(Math.round(recent))}.`);
      const realistic = Math.max(current, Math.floor(projected / 2.5) * 2.5);
      const weeksNeeded = target > current ? Math.ceil((Math.log(target / current) / Math.log(1 + rate)) * 4.345) : 0;
      lifts.push({
        key,
        label,
        declared,
        current,
        target,
        projected,
        realistic,
        planTarget: verdict === "irrealiste" ? realistic : target,
        verdict,
        suggestedDate: weeksNeeded ? addDays(today(), weeksNeeded * 7) : null,
        monthlyRate: rate,
        notes,
      });
    });
    if (!lifts.length) return null;
    const verdict = worst(lifts.map((lift) => lift.verdict));
    const messages = lifts.map((lift) => {
      const gain = ((lift.target / lift.current - 1) * 100).toFixed(1).replace(".", ",");
      let text =
        lift.verdict === "atteint"
          ? `${lift.label} : ${formatKg(lift.target)} est déjà à ta portée (1RM actuel ${formatKg(Math.round(lift.current))}).`
          : `${lift.label} : de ${formatKg(Math.round(lift.current))} à ${formatKg(lift.target)}, soit +${gain} %. À ton niveau, on gagne environ ${(lift.monthlyRate * 100).toFixed(1).replace(".", ",")} % par mois : projection ${formatKg(lift.realistic)} à la date visée.`;
      if (lift.verdict === "irrealiste" && lift.suggestedDate) text += ` Date réaliste pour ${formatKg(lift.target)} : vers le ${formatDate(lift.suggestedDate)}. Le programme vise ${formatKg(lift.planTarget)} d'ici là.`;
      if (lift.notes.length) text += ` ${lift.notes.join(" ")}`;
      return text;
    });
    undeclared.forEach((label) => messages.push(`${label} : enregistre ton 1RM actuel pour analyser cet objectif.`));
    if (!saved) messages.push("Renseigne ton profil (niveau, date de naissance, poids) pour une analyse plus précise.");
    return { kind: "sbd", verdict, label: VERDICTS[verdict].label, lifts, messages };
  }

  // Chrono actuel sur une distance : le record s'il existe, sinon une
  // estimation à partir du meilleur niveau (VDOT) des autres records, à défaut
  // du test de 12 minutes.
  function currentRunTime(distance, records) {
    const science = window.LuxaTrainingScience;
    const info = RUN_DISTANCES[distance];
    if (!info) return null;
    const own = parseClock(records?.[info.key]);
    if (own) return { seconds: own, estimated: false };
    if (!science) return null;
    let best = null;
    Object.values(RUN_DISTANCES).forEach((other) => {
      const seconds = parseClock(records?.[other.key]);
      if (!seconds) return;
      const value = science.vdot(other.meters, seconds);
      if (!best || value > best.vdot) best = { vdot: value, from: other };
    });
    const tested = Number(records?.runTest);
    if (!best && tested > 0) best = { vdot: science.vdot(tested, RUN_TEST.seconds), from: { meters: tested, name: RUN_TEST.name } };
    if (!best) return null;
    // Sur plus long, l'endurance manque souvent : estimation prudente
    // (+3 % au-delà du double de la distance connue, +6 % au-delà du quadruple).
    const ratio = info.meters / best.from.meters;
    const factor = ratio > 4 ? 1.06 : ratio > 2 ? 1.03 : 1;
    return { seconds: Math.round(science.predict(best.vdot, info.meters) * factor), estimated: true, from: best.from.name };
  }

  // Records dont dépend le niveau de départ sur ces distances : celui de la
  // distance s'il existe, sinon tous ceux qui servent à l'estimer.
  function runBaseKeys(distances, records) {
    const all = [...Object.values(RUN_DISTANCES).map(({ key }) => key), "runTest"];
    const keys = distances.flatMap((distance) => (parseClock(records?.[RUN_DISTANCES[distance].key]) ? [RUN_DISTANCES[distance].key] : all));
    return [...new Set(keys)];
  }

  // Chrono HYROX actuel : le record, sinon une estimation d'après le 10 km (lui-
  // même estimé au besoin).
  function currentHyroxTime(records) {
    const own = parseClock(records?.hyrox);
    if (own) return { seconds: own, estimated: false };
    const run = currentRunTime(10, records);
    if (!run) return null;
    return { seconds: Math.min(4 * 3600, Math.round(run.seconds * HYROX_PER_TEN_KM)), estimated: true, from: run.from ?? RUN_DISTANCES[10].name };
  }

  // Progression réaliste en course entre deux dates : VDOT (Jack Daniels), plus
  // rapide quand le niveau de départ est modeste.
  function projectRunning(meters, currentTime, from, date) {
    const science = window.LuxaTrainingScience;
    const { profile, saved } = athlete();
    const weeks = Math.max(0, daysBetween(from, date) / 7);
    const current = science.vdot(meters, currentTime);
    const perFourWeeks = (current < 35 ? 1.5 : current < 45 ? 1 : current < 55 ? 0.6 : 0.35) * ageFactor(saved ? profile : null);
    const projectedVdot = current + Math.min(6, (perFourWeeks * weeks) / 4);
    return { weeks, current, perFourWeeks, projectedVdot, projectedTime: science.predict(projectedVdot, meters) };
  }

  // Fige l'analyse du jour dans l'objectif de course (rien sans chrono connu).
  function withProjection(value) {
    const goal = { ...value };
    delete goal.projection;
    const known = window.LuxaTrainingScience && currentRunTime(goal.distance, window.luxaFitPerformance?.getPerformance?.());
    if (!known) return goal;
    const { projectedTime } = projectRunning(RUN_DISTANCES[goal.distance].meters, known.seconds, today(), goal.date);
    return { ...goal, projection: { on: today(), current: known.seconds, seconds: Math.round(projectedTime) } };
  }

  // `from` : jour où commence la progression. Hybride la compte depuis
  // aujourd'hui. L'objectif Course (from absent) garde l'analyse datée de sa
  // validation, ou à défaut compte depuis le départ du plan : le verdict ne
  // change pas avec le seul passage du temps.
  function assessRunning(goal, records, from = null) {
    const science = window.LuxaTrainingScience;
    const info = RUN_DISTANCES[goal.distance];
    const known = currentRunTime(goal.distance, records);
    if (!science || !info || !known) return null;
    const currentTime = known.seconds;
    const { saved } = athlete();
    const meters = info.meters;
    const isDated = from === null;
    const reached = currentTime <= goal.time;
    // Objectif déjà battu : un fait, quelle que soit l'analyse enregistrée.
    const fixed = isDated && !reached ? (goal.projection ?? null) : null;
    const since = from ?? fixed?.on ?? goal.start;
    const startTime = fixed?.current ?? currentTime;
    const computed = projectRunning(meters, startTime, since, goal.date);
    const { weeks, current, perFourWeeks } = computed;
    const target = science.vdot(meters, goal.time);
    const projectedVdot = fixed ? science.vdot(meters, fixed.seconds) : computed.projectedVdot;
    const projectedTime = fixed?.seconds ?? computed.projectedTime;
    const changed = Boolean(fixed) && fixed.current !== currentTime;
    let verdict = verdictFor(target - current, projectedVdot - current);
    if (weeks < 3 && verdict !== "atteint") verdict = "irrealiste";
    // Un niveau estimé ne prouve rien : l'objectif reste à valider en course.
    if (known.estimated && verdict === "atteint") verdict = "realiste";
    const Log = window.LuxaTrainingLog;
    const speed = Log ? Log.speedAdjustment("running", undefined, runBaseKeys([goal.distance], records)) : { factor: 1, samples: 0 };
    const decimal = (value) => value.toFixed(1).replace(".", ",");
    const messages = [];
    if (known.estimated) {
      messages.push(`Pas encore de record sur ${info.name} : ton niveau actuel est estimé à ${formatClock(currentTime)} à partir de ton ${known.from}.`);
    }
    messages.push(
      currentTime <= goal.time
        ? `Ton ${known.estimated ? "niveau estimé" : "record"} sur ${info.name} (${formatClock(currentTime)}) est déjà sous ${formatClock(goal.time)}${known.estimated ? " : il reste à le confirmer en course." : "."}`
        : `${info.name[0].toUpperCase()}${info.name.slice(1)} : de ${formatClock(startTime)} à ${formatClock(goal.time)}, il faut passer d'un VDOT de ${decimal(current)} à ${decimal(target)}. À ce niveau, on gagne environ ${decimal(perFourWeeks)} point toutes les 4 semaines : projection ${formatClock(projectedTime)} à la date visée.`,
    );
    // Semi et marathon : la préparation compte autant que le niveau.
    const raise = (reason) => {
      if (verdict === "realiste") verdict = "ambitieux";
      messages.push(reason);
    };
    if (goal.distance === 42) {
      if (weeks < 12) raise("Un marathon se prépare idéalement en 12 à 20 semaines : avec moins, le plan reste prudent et l'objectif est ambitieux.");
      if (goal.weeklyKm && goal.weeklyKm < 25) raise(`Avec ${goal.weeklyKm} km par semaine, le volume de départ est faible pour un marathon (au moins 25 à 30 km conseillés).`);
      if (goal.longestKm && goal.longestKm < 12) raise(`Ta sortie la plus longue (${goal.longestKm} km) est courte : le plan l'allonge progressivement jusqu'à 30 à 32 km.`);
    } else if (goal.distance === 21) {
      if (weeks < 8) raise("Un semi-marathon se prépare idéalement en 8 à 16 semaines.");
      if (goal.weeklyKm && goal.weeklyKm < 15) raise(`Avec ${goal.weeklyKm} km par semaine, le volume de départ est faible pour un semi (au moins 15 à 20 km conseillés).`);
    }
    let suggestedDate = null;
    if (verdict === "irrealiste" && target - current <= 6 && perFourWeeks > 0) {
      suggestedDate = addDays(since, Math.ceil(((target - current) / perFourWeeks) * 4) * 7);
      messages.push(`Date réaliste pour ${formatClock(goal.time)} : vers le ${formatDate(suggestedDate)}. Les allures du plan suivent ta progression réelle.`);
    } else if (verdict === "irrealiste") {
      messages.push("L'écart dépasse ce qu'un cycle de préparation permet : fixe une étape intermédiaire.");
    }
    // Le test final (ou la course) vise ce qui est atteignable à cette date,
    // jamais plus lent que le chrono actuel. L'objectif, lui, ne change pas.
    const projected = isDated ? Math.min(projectedTime, currentTime) : projectedTime;
    const planTarget = isDated && verdict === "irrealiste" ? Math.max(goal.time, Math.round(projected)) : goal.time;
    if (planTarget !== goal.time) {
      messages.push(
        `Ton objectif reste ${formatClock(goal.time)}. ${goal.distance >= 21 ? "La course" : "Le test"} vise ${formatClock(planTarget)}, le temps atteignable à cette date (analyse du ${formatDate(since)}).`,
      );
    }
    if (changed) messages.push(`Tes chronos ont changé depuis l'analyse du ${formatDate(since)}. Refais-la sur la page Course pour mettre à jour ce verdict.`);
    if (speed.samples) {
      const percent = Math.round((speed.factor - 1) * 100);
      if (percent) messages.push(`Tes ${speed.samples} dernières séances sont ${percent > 0 ? "plus rapides" : "plus lentes"} que prévu (${percent > 0 ? "+" : "−"}${Math.abs(percent)} %) : les allures suivantes sont ajustées.`);
    }
    if (!saved) messages.push("Renseigne ton profil pour tenir compte de ton âge.");
    return { kind: "running", verdict, label: VERDICTS[verdict].label, current: currentTime, estimated: known.estimated, projected, target: goal.time, planTarget, changed, suggestedDate, messages };
  }

  // HYROX : gain réaliste par bloc de 4 semaines selon le chrono actuel.
  function assessHyrox(goal, records) {
    const known = currentHyroxTime(records);
    if (!known) return null;
    const current = known.seconds;
    const { profile, saved } = athlete();
    const weeks = Math.max(0, daysBetween(today(), goal.date) / 7);
    const rate = (current > 6300 ? 0.045 : current > 4800 ? 0.03 : current > 4080 ? 0.018 : 0.01) * ageFactor(saved ? profile : null);
    const projected = Math.max(current * 0.75, current * (1 - rate) ** (weeks / 4));
    let verdict = verdictFor(current - goal.time, current - projected);
    if (weeks < 3 && verdict !== "atteint") verdict = "irrealiste";
    // Un niveau estimé ne prouve rien : l'objectif reste à valider en course.
    if (known.estimated && verdict === "atteint") verdict = "realiste";
    const percent = ((1 - goal.time / current) * 100).toFixed(1).replace(".", ",");
    const messages = [
      ...(known.estimated ? [`Pas encore de chrono HYROX : ton niveau actuel est estimé à ${formatClock(current)} à partir de ton ${known.from}. Les stations ne sont pas mesurées : c'est un ordre de grandeur.`] : []),
      current <= goal.time
        ? `Ton ${known.estimated ? "niveau estimé" : "chrono actuel"} (${formatClock(current)}) est déjà sous ${formatClock(goal.time)}${known.estimated ? " : il reste à le confirmer en course." : "."}`
        : `De ${formatClock(current)} à ${formatClock(goal.time)}, soit −${percent} %. À ton niveau, on gagne environ ${(rate * 100).toFixed(1).replace(".", ",")} % par bloc de 4 semaines : projection ${formatClock(projected)} le jour de la course.`,
    ];
    let suggestedDate = null;
    if (verdict === "irrealiste" && goal.time >= current * 0.75) {
      const blocks = Math.log(goal.time / current) / Math.log(1 - rate);
      suggestedDate = addDays(today(), Math.ceil(blocks * 4) * 7);
      messages.push(`Date réaliste pour ${formatClock(goal.time)} : vers le ${formatDate(suggestedDate)}. Le programme vise ${formatClock(projected)} pour cette course.`);
    } else if (verdict === "irrealiste") {
      messages.push(`Plus de 25 % à gagner : vise d'abord ${formatClock(projected)}.`);
    }
    const science = window.LuxaTrainingScience;
    const tenKm = parseClock(records?.tenKm);
    if (science && tenKm && verdict !== "atteint" && current > goal.time) {
      // Les 8 km de course représentent environ la moitié du chrono HYROX.
      const runPace = (goal.time * 0.5) / 8;
      if (tenKm / 10 > runPace - 15) messages.push(`Ton 10 km (${formatClock(tenKm)}) est juste pour courir à ${formatClock(runPace)}/km en HYROX : la course sera un axe prioritaire.`);
    }
    if (!saved) messages.push("Renseigne ton profil pour tenir compte de ton âge.");
    return { kind: "hyrox", verdict, label: VERDICTS[verdict].label, current, estimated: known.estimated, projected, target: goal.time, planTarget: verdict === "irrealiste" ? Math.round(projected) : goal.time, suggestedDate, messages };
  }

  // Hybride : HYROX et course à pied sont analysés séparément ; le verdict
  // retenu est le plus prudent des deux.
  function assessHybrid(goal, records) {
    const hyrox = assessHyrox({ date: goal.date, start: goal.start, time: goal.hyroxTime }, records);
    const running = assessRunning({ date: goal.date, start: goal.start, distance: goal.distance, time: goal.runTime }, records, today());
    // Hybride part d'un vrai chrono HYROX, jamais d'une estimation.
    if (!hyrox || hyrox.estimated || !running) return null;
    const verdict = worst([hyrox.verdict, running.verdict]);
    return { kind: "hybrid", verdict, label: VERDICTS[verdict].label, hyrox, running, messages: [...hyrox.messages, ...running.messages] };
  }

  function assess(kind, goal, records) {
    if (!goal) return null;
    if (kind === "sbd") return assessSbd(goal, records);
    if (kind === "running") return assessRunning(goal, records);
    if (kind === "hyrox") return assessHyrox(goal, records);
    if (kind === "hybrid") return assessHybrid(goal, records);
    return null;
  }

  window.LuxaGoals = Object.freeze({
    STORAGE_KEY,
    MAX_DAYS,
    LIFTS,
    RUN_DISTANCES,
    currentRunTime,
    runBaseKeys,
    currentHyroxTime,
    VERDICTS,
    load,
    loadAll,
    save,
    clear,
    schedule,
    assess,
    reassessRunning,
    today,
    addDays,
    parseISODate,
    formatDate,
    parseClock,
    formatClock,
  });
})();
