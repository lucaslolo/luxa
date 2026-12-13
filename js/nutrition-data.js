// Données de nutrition d'un membre : allergies, régime, pesées et plats changés.
// Source unique : la clé localStorage ci-dessous, synchronisée par account.js.
// Poids et allergies sont des données de santé : jamais journalisées.
(() => {
  const STORAGE_KEY = "luxa-fit-nutrition-v1";
  const ALLERGENS = Object.freeze({
    gluten: "Gluten",
    crustaces: "Crustacés",
    oeufs: "Œufs",
    poisson: "Poisson",
    arachides: "Arachides",
    soja: "Soja",
    lait: "Lait",
    "fruits-a-coque": "Fruits à coque",
    celeri: "Céleri",
    moutarde: "Moutarde",
    sesame: "Sésame",
    sulfites: "Sulfites",
    lupin: "Lupin",
    mollusques: "Mollusques",
  });
  const DIETS = Object.freeze({
    aucun: "Aucun",
    "sans-porc": "Sans porc",
    vegetarien: "Végétarien",
  });
  const MEALS = ["petit-dejeuner", "dejeuner", "collation", "diner"];
  const MIN_KG = 30;
  const MAX_KG = 300;
  // Deux ans de pesées hebdomadaires.
  const MAX_WEIGH_INS = 104;
  // Un plat changé n'a de sens que pour la semaine en cours.
  const SWAP_DAYS = 14;
  const DISH_ID = /^[a-z0-9-]{1,60}$/;
  const DAY = 86400000;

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

  // ---- Normalisation --------------------------------------------------------
  function normalizeWeighIns(value) {
    const byDate = new Map();
    (Array.isArray(value) ? value : []).forEach((entry) => {
      const kg = Math.round(Number(entry && entry.kg) * 10) / 10;
      if (!parseISODate(entry && entry.date) || !Number.isFinite(kg) || kg < MIN_KG || kg > MAX_KG) return;
      byDate.set(entry.date, kg);
    });
    return [...byDate.entries()]
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .slice(-MAX_WEIGH_INS)
      .map(([date, kg]) => ({ date, kg }));
  }

  function normalizeSwaps(value) {
    const swaps = {};
    if (!value || typeof value !== "object" || Array.isArray(value)) return swaps;
    const limit = Date.now() - SWAP_DAYS * DAY;
    Object.entries(value).forEach(([key, id]) => {
      const [date, meal, ...rest] = key.split(":");
      const day = parseISODate(date);
      if (rest.length || !day || !MEALS.includes(meal) || typeof id !== "string" || !DISH_ID.test(id)) return;
      if (day.getTime() < limit) return;
      swaps[key] = id;
    });
    return swaps;
  }

  function normalize(value) {
    const state = { allergens: [], diet: "aucun", allergiesConfirmed: null, weighIns: [], swaps: {} };
    if (!value || typeof value !== "object" || Array.isArray(value)) return state;
    if (Array.isArray(value.allergens)) {
      state.allergens = Object.keys(ALLERGENS).filter((key) => value.allergens.includes(key));
    }
    if (Object.prototype.hasOwnProperty.call(DIETS, value.diet)) state.diet = value.diet;
    if (parseISODate(value.allergiesConfirmed)) state.allergiesConfirmed = value.allergiesConfirmed;
    state.weighIns = normalizeWeighIns(value.weighIns);
    state.swaps = normalizeSwaps(value.swaps);
    return state;
  }

  // ---- Lecture / écriture ---------------------------------------------------
  function load() {
    try {
      const serialized = localStorage.getItem(STORAGE_KEY);
      return normalize(serialized === null ? null : JSON.parse(serialized));
    } catch {
      return normalize(null);
    }
  }

  function write(state) {
    const next = normalize(state);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch (error) {
      // Stockage plein ou refusé : rien n'est enregistré, la page l'annonce.
      throw new Error("Impossible d'enregistrer dans ce navigateur : vérifie ses réglages de stockage.", { cause: error });
    }
    window.dispatchEvent(new CustomEvent("luxafit:nutritionchange"));
    return next;
  }

  function savePreferences({ allergens, diet } = {}) {
    return write({ ...load(), allergens, diet, allergiesConfirmed: today() });
  }

  function addWeighIn(dateISO, kg) {
    const rounded = Math.round(Number(kg) * 10) / 10;
    if (!parseISODate(dateISO) || !Number.isFinite(rounded) || rounded < MIN_KG || rounded > MAX_KG) return null;
    const current = load();
    return write({ ...current, weighIns: [...current.weighIns, { date: dateISO, kg: rounded }] });
  }

  function setSwap(dateISO, mealKey, dishId) {
    const current = load();
    return write({ ...current, swaps: { ...current.swaps, [`${dateISO}:${mealKey}`]: dishId } });
  }

  function clearSwap(dateISO, mealKey) {
    const current = load();
    const swaps = { ...current.swaps };
    delete swaps[`${dateISO}:${mealKey}`];
    return write({ ...current, swaps });
  }

  window.LuxaNutrition = Object.freeze({
    STORAGE_KEY,
    ALLERGENS,
    DIETS,
    normalize,
    load,
    savePreferences,
    addWeighIn,
    setSwap,
    clearSwap,
  });
})();
