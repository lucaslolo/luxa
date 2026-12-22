// Calculs de nutrition : dépense, calories, macros, ajustement selon les pesées
// et date estimée d'arrivée. Fonctions pures, sans accès au DOM ni au stockage.
(() => {
  const MODES = Object.freeze({
    masse: "Prise de masse",
    seche: "Sèche",
    maintien: "Maintien",
  });

  const ACTIVITY = { 2: 1.375, 3: 1.45, 4: 1.55, 5: 1.65, 6: 1.725 };
  const MULTIPLIER = { maintien: 1, masse: 1.1, seche: 0.8 };
  const PROTEIN_PER_KG = { masse: 2, seche: 2.2, maintien: 1.8 };
  const FLOOR = { homme: 1500, femme: 1200, autre: 1350 };
  const WEEKLY_RATE = { masse: 0.0035, seche: 0.007 };
  const CAP = 0.2;
  const DAY = 86400000;
  // Garde-fous : repères de prudence du site, pas des seuils médicaux. Sources
  // et limites dans README.md, « Garde-fous ».
  const ADULT_AGE = 18;
  // IMC sous lequel le site n'organise aucune perte de poids (adultes seulement).
  const LOW_BMI = 18.5;
  // Protéines et lipides : poids compté jusqu'à celui d'un IMC de 30.
  const REFERENCE_BMI = 30;
  // Hors de ces bornes, le poids ou la taille est sûrement mal saisi.
  const PLAUSIBLE_BMI = [12, 80];

  // ---- Dates locales AAAA-MM-JJ -------------------------------------------
  function parseDate(value) {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value));
    if (!match) return null;
    const [y, m, d] = [Number(match[1]), Number(match[2]), Number(match[3])];
    const date = new Date(y, m - 1, d);
    if (date.getFullYear() !== y || date.getMonth() !== m - 1 || date.getDate() !== d)
      return null;
    return date;
  }

  // Numéro de jour sans dérive de fuseau ni d'heure d'été.
  function dayNumber(value) {
    const date = parseDate(value);
    if (!date) return null;
    return Math.round(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / DAY);
  }

  function formatDay(number) {
    const date = new Date(number * DAY);
    const pad = (n) => String(n).padStart(2, "0");
    return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;
  }

  // ---- Dépense -------------------------------------------------------------
  function bmr(profile, kg) {
    const common = 10 * kg + 6.25 * profile.height - 5 * profile.age;
    if (profile.sex === "homme") return common + 5;
    if (profile.sex === "femme") return common - 161;
    return common + (5 - 161) / 2;
  }

  function activityFactor(days) {
    return Object.prototype.hasOwnProperty.call(ACTIVITY, days) ? ACTIVITY[days] : null;
  }

  function cleanWeighIns(weighIns) {
    if (!Array.isArray(weighIns)) return [];
    return weighIns
      .map((entry) => ({
        day: entry ? dayNumber(entry.date) : null,
        kg: entry ? Number(entry.kg) : NaN,
        date: entry ? entry.date : null,
      }))
      .filter((entry) => entry.day !== null && Number.isFinite(entry.kg))
      .sort((a, b) => a.day - b.day);
  }

  function currentWeight(profile, weighIns, today) {
    const limit = dayNumber(today);
    let latest = null;
    cleanWeighIns(weighIns).forEach((entry) => {
      if (limit !== null && entry.day > limit) return;
      latest = entry;
    });
    return latest ? latest.kg : profile ? profile.weight : null;
  }

  // ---- Garde-fous ------------------------------------------------------------
  const weightAt = (bmi, profile) => bmi * (profile.height / 100) ** 2;

  // Raison de n'afficher aucun chiffre : « mineur », « mesures » (poids et
  // taille incohérents), ou null.
  function blocked(profile, weight) {
    if (Number(profile.age) < ADULT_AGE) return "mineur";
    const [low, high] = PLAUSIBLE_BMI;
    return weight < weightAt(low, profile) || weight > weightAt(high, profile) ? "mesures" : null;
  }

  // Plus petit poids cible accepté en sèche, au dixième de kilo supérieur.
  const minCutTarget = (profile) => Math.ceil(weightAt(LOW_BMI, profile) * 10) / 10;

  // Raison de ne pas prévoir de déficit en sèche, ou null.
  function cutBlock(profile, weight, targetKg) {
    if (weight < weightAt(LOW_BMI, profile)) return "maigreur";
    if (Number.isFinite(targetKg) && targetKg < weightAt(LOW_BMI, profile)) return "cible-basse";
    return Number.isFinite(targetKg) && weight <= targetKg ? "cible-atteinte" : null;
  }

  // Poids cible accepté, et messages communs à la page Nutrition et au
  // questionnaire d'inscription.
  const MIN_KG = 30;
  const MAX_KG = 300;
  const SEE_A_PRO = "Parles-en à un professionnel de santé (médecin ou diététicien).";
  const CHECK_MEASURES = "Vérifie ton poids et ta taille : ensemble, ils ne sont pas cohérents, et le calcul serait faux.";
  const lowTarget = (profile) =>
    `Vise au moins ${minCutTarget(profile).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} kg : en dessous, LUXA FIT n'organise pas de perte de poids.`;

  // Message qui explique pourquoi cet objectif est refusé, ou null.
  function goalRefusal({ profile, weight, mode, targetKg }) {
    const reason = blocked(profile, weight);
    if (reason) return reason === "mesures" ? CHECK_MEASURES : SEE_A_PRO;
    if (!Number.isFinite(targetKg) || targetKg < MIN_KG || targetKg > MAX_KG) return `Indique un poids cible entre ${MIN_KG} et ${MAX_KG} kg.`;
    if (mode === "masse" && targetKg <= weight) return "En prise de masse, ton poids cible doit dépasser ton poids actuel.";
    if (mode !== "seche") return null;
    if (targetKg >= weight) return "En sèche, ton poids cible doit être sous ton poids actuel.";
    const unsafe = cutBlock(profile, weight, targetKg);
    if (!unsafe) return null;
    return unsafe === "maigreur"
      ? `LUXA FIT ne propose pas de sèche à ton poids actuel. Choisis le maintien ou la prise de masse. ${SEE_A_PRO}`
      : `${lowTarget(profile)} ${SEE_A_PRO}`;
  }

  // ---- Ajustement ------------------------------------------------------------
  // Moyenne des pesées dont le jour est dans [from, to], ou null si aucune.
  function windowMean(entries, from, to) {
    const inside = entries.filter((entry) => entry.day >= from && entry.day <= to);
    if (!inside.length) return null;
    return inside.reduce((sum, entry) => sum + entry.kg, 0) / inside.length;
  }

  function adjustment({ mode, targetKg, base, weighIns, since, today }) {
    const start = dayNumber(since);
    const end = dayNumber(today);
    if (start === null || end === null || !Number.isFinite(base)) return 0;
    const entries = cleanWeighIns(weighIns);
    const limit = CAP * base;
    let total = 0;
    for (let check = start + 14; check <= end; check += 14) {
      const recent = windowMean(entries, check - 6, check);
      if (recent === null) continue;
      let step = 0;
      if (mode === "maintien") {
        const target = Number(targetKg);
        if (!Number.isFinite(target) || targetKg === null || targetKg === "") continue;
        if (recent > target + 1) step = -100;
        else if (recent < target - 1) step = 100;
      } else {
        const older = windowMean(entries, check - 20, check - 14);
        if (older === null || older <= 0) continue;
        const rate = (((recent - older) / older) * 100) / 2;
        if (mode === "seche") {
          if (-rate < 0.25) step = -150;
          else if (-rate > 1) step = 100;
        } else if (mode === "masse") {
          if (rate < 0.1) step = 150;
          else if (rate > 0.5) step = -100;
        }
      }
      total = Math.max(-limit, Math.min(limit, total + step));
    }
    return total;
  }

  // ---- Objectifs du jour -----------------------------------------------------
  function isFilled(value) {
    return value !== undefined && value !== null && value !== "";
  }

  // null : profil incomplet, ou aucun chiffre à afficher (voir blocked).
  // `suspended` : raison de l'arrêt du déficit d'une sèche (voir cutBlock).
  function targets({ profile, weighIns, settings, since, today } = {}) {
    if (!profile || typeof profile !== "object") return null;
    // Les champs doivent exister dans la saisie brute : normalize ne comble que le reste.
    const required = ["sex", "age", "height", "weight", "days"];
    if (!required.every((key) => isFilled(profile[key]))) return null;
    const clean = window.LuxaAthleteProfile.normalize(profile);
    if (!clean) return null;

    const config = settings || {};
    const mode = Object.prototype.hasOwnProperty.call(MULTIPLIER, config.mode)
      ? config.mode
      : "maintien";
    const weight = currentWeight(clean, weighIns, today);
    if (blocked(clean, weight)) return null;
    const target = isFilled(config.targetKg) ? Number(config.targetKg) : NaN;
    const suspended = mode === "seche" ? cutBlock(clean, weight, target) : null;
    // Déficit suspendu : calculé comme un maintien.
    const applied = suspended ? "maintien" : mode;
    const upkeep = bmr(clean, weight) * activityFactor(clean.days);
    const base = upkeep * MULTIPLIER[applied];
    const delta = suspended
      ? 0
      : adjustment({
          mode,
          targetKg: config.targetKg,
          base,
          weighIns,
          since,
          today,
        });
    // Le plancher est arrondi au pas de 10 kcal supérieur : jamais sous le
    // métabolisme de base, ni sous la dépense estimée quand l'IMC est bas.
    const low = weight < weightAt(LOW_BMI, clean) ? Math.round(upkeep / 10) * 10 : 0;
    const floor = Math.max(low, Math.ceil(Math.max(bmr(clean, weight), FLOOR[clean.sex]) / 10) * 10);
    const wanted = Math.round((base + delta) / 10) * 10;
    const kcal = Math.max(floor, wanted);
    const floored = floor > wanted;

    const reference = Math.min(weight, weightAt(REFERENCE_BMI, clean));
    const protein = Math.round(PROTEIN_PER_KG[applied] * reference);
    const fat = Math.max(Math.round((0.25 * kcal) / 9), Math.round(0.8 * reference));
    const carbs = Math.max(0, Math.round((kcal - 4 * protein - 9 * fat) / 4));

    let reached = false;
    let estimate = null;
    if (mode !== "maintien" && Number.isFinite(target)) {
      reached = mode === "masse" ? weight >= target : weight <= target;
      if (!reached && !suspended) {
        const weeks = Math.ceil(Math.abs(target - weight) / (weight * WEEKLY_RATE[mode]));
        const now = dayNumber(today);
        if (now !== null) estimate = formatDay(now + 7 * weeks);
      }
    }

    return {
      kcal,
      protein,
      carbs,
      fat,
      weight,
      base,
      adjustment: delta,
      floored,
      suspended,
      reached,
      estimate,
    };
  }

  window.LuxaNutritionScience = Object.freeze({
    MODES,
    blocked,
    cutBlock,
    minCutTarget,
    MIN_KG,
    MAX_KG,
    SEE_A_PRO,
    CHECK_MEASURES,
    lowTarget,
    goalRefusal,
    bmr,
    activityFactor,
    currentWeight,
    adjustment,
    targets,
  });
})();
