// Bibliothèque de plats du programme Nutrition.
//
// AJOUTER UN PLAT (propriétaire) :
//   1. Vérifie que chaque aliment du plat existe dans FOODS ; sinon ajoute-le avec
//      food(nom, unité, protéines, glucides, lipides, allergènes, animal)
//      (valeurs pour 100 g, ou pour 1 pièce si l'unité est "piece").
//      Allergènes : clés de LuxaNutrition.ALLERGENS (gluten, lait, oeufs...).
//      Animal : null (végétal), "viande", "porc" ou "poisson" (crustacés et
//      mollusques comptent comme "poisson"). En cas de doute, coche l'allergène.
//   2. Ajoute une ligne dans DISHES avec dish(id, nom, repas, [ingrédients]).
//      - id : minuscules, chiffres et tirets (ex. "poulet-riz-brocoli"), unique.
//      - repas : "petit-dejeuner", "dejeuner", "collation" ou "diner".
//      - ingrédients : g(aliment, grammes, rôle) ou p(aliment, pièces, rôle).
//        Rôles : "proteine" (ajusté d'abord pour la cible de protéines),
//        "glucide" (ajusté ensuite pour la cible de calories), "fixe" (jamais modifié).
//        Chaque plat a au moins un ingrédient "proteine" ou "glucide".
//      Les allergènes du plat sont déduits de ses aliments : inutile de les lister.
//   3. Photo : assets/plats/<id>.webp (par exemple assets/plats/poulet-riz-brocoli.webp).
//      Sans photo, un emplacement neutre s'affiche.
(() => {
  const MEALS = Object.freeze(
    [
      { key: "petit-dejeuner", label: "Petit-déjeuner", share: 0.25 },
      { key: "dejeuner", label: "Déjeuner", share: 0.35 },
      { key: "collation", label: "Collation", share: 0.1 },
      { key: "diner", label: "Dîner", share: 0.3 },
    ].map((meal) => Object.freeze(meal)),
  );

  const DAY = 86400000;
  const MIN_FACTOR = 0.5;
  const MIN_FACTOR_CARBS = 0.25;
  const MAX_FACTOR = 2.5;

  // ---- Aliments ----------------------------------------------------------------
  function food(name, unit, protein, carbs, fat, allergens, animal, pieceGrams) {
    const entry = {
      name,
      unit,
      protein,
      carbs,
      fat,
      kcal: Math.round(4 * protein + 4 * carbs + 9 * fat),
      allergens: Object.freeze(allergens || []),
      animal: animal || null,
    };
    if (pieceGrams) entry.pieceGrams = pieceGrams;
    return Object.freeze(entry);
  }

  const FOODS = Object.freeze({
    // Féculents
    "flocons-avoine": food("Flocons d'avoine", "g", 13.5, 60, 7, ["gluten"]),
    "riz-cuit": food("Riz cuit", "g", 2.7, 28, 0.3),
    "pates-cuites": food("Pâtes cuites", "g", 5, 31, 1, ["gluten"]),
    "quinoa-cuit": food("Quinoa cuit", "g", 4.4, 21, 1.9),
    "semoule-cuite": food("Semoule cuite", "g", 3.5, 23, 0.5, ["gluten"]),
    "patate-douce": food("Patate douce cuite", "g", 1.6, 20, 0.1),
    "pomme-de-terre": food("Pommes de terre cuites", "g", 2, 17, 0.1),
    "pain-complet": food("Pain complet (tranche)", "piece", 3.2, 15.8, 1.1, ["gluten", "soja", "sesame"], null, 35),
    wrap: food("Wrap de blé", "piece", 4.8, 29, 4.2, ["gluten", "soja", "sesame"], null, 60),
    "galette-riz": food("Galettes de riz", "g", 8, 80, 2.5, ["sesame"]),
    // Légumineuses
    "lentilles-cuites": food("Lentilles cuites", "g", 9, 20, 0.5),
    "pois-chiches": food("Pois chiches cuits", "g", 8.5, 22, 3),
    edamame: food("Edamame", "g", 12, 8, 5, ["soja"]),
    // Protéines animales
    "poulet-cuit": food("Blanc de poulet cuit", "g", 29, 0, 3.5, [], "viande"),
    "dinde-cuite": food("Escalope de dinde cuite", "g", 29, 0, 2, [], "viande"),
    "boeuf-hache": food("Bœuf haché 5 % cuit", "g", 27, 0, 6, [], "viande"),
    "jambon-blanc": food("Jambon blanc", "g", 21, 1, 3, [], "porc"),
    saumon: food("Saumon cuit", "g", 22, 0, 13, ["poisson"], "poisson"),
    cabillaud: food("Cabillaud cuit", "g", 20, 0, 1, ["poisson"], "poisson"),
    thon: food("Thon au naturel", "g", 25, 0, 1, ["poisson"], "poisson"),
    crevettes: food("Crevettes cuites", "g", 20, 0, 1, ["crustaces", "sulfites"], "poisson"),
    oeuf: food("Œuf", "piece", 7, 0.5, 5.5, ["oeufs"], null, 60),
    // Produits laitiers et protéines végétales
    skyr: food("Skyr nature", "g", 11, 4, 0.2, ["lait"]),
    "fromage-blanc": food("Fromage blanc 0 %", "g", 8, 4, 0.2, ["lait"]),
    feta: food("Feta", "g", 14, 1, 21, ["lait"]),
    mozzarella: food("Mozzarella", "g", 18, 1, 18, ["lait"]),
    whey: food("Protéine whey", "g", 80, 7, 6, ["lait", "soja"]),
    tofu: food("Tofu nature", "g", 12, 1.5, 7, ["soja"]),
    // Fruits
    banane: food("Banane", "piece", 1.3, 26, 0.4, [], null, 120),
    pomme: food("Pomme", "piece", 0.4, 21, 0.3, [], null, 150),
    "fruits-rouges": food("Fruits rouges", "g", 1, 8, 0.3),
    // Légumes
    brocoli: food("Brocoli cuit", "g", 3, 4, 0.4),
    "haricots-verts": food("Haricots verts", "g", 2, 5, 0.3),
    epinards: food("Épinards cuits", "g", 3, 1.5, 0.5),
    tomate: food("Tomates", "g", 1, 3, 0.3),
    carotte: food("Carottes", "g", 0.8, 7, 0.2),
    poivrons: food("Poivrons", "g", 1, 5, 0.3),
    "courgettes-poivrons": food("Courgettes et poivrons poêlés", "g", 1.2, 5, 3),
    // Matières grasses, assaisonnements et plaisir
    "huile-olive": food("Huile d'olive", "g", 0, 0, 100),
    avocat: food("Avocat", "g", 2, 1.5, 20),
    amandes: food("Amandes", "g", 21, 6, 50, ["fruits-a-coque"]),
    noix: food("Noix", "g", 15, 7, 65, ["fruits-a-coque"]),
    "beurre-cacahuete": food("Beurre de cacahuète", "g", 25, 13, 50, ["arachides"]),
    houmous: food("Houmous", "g", 7, 10, 17, ["sesame"]),
    moutarde: food("Moutarde", "g", 5, 5, 5, ["moutarde", "sulfites"]),
    "sauce-soja": food("Sauce soja", "g", 8, 5, 0, ["soja", "gluten"]),
    miel: food("Miel", "g", 0.3, 82, 0),
  });

  // ---- Plats ---------------------------------------------------------------------
  const g = (foodId, grams, role) => ({ food: foodId, grams, role });
  const p = (foodId, pieces, role) => ({ food: foodId, pieces, role });
  const P = "proteine";
  const G = "glucide";
  const F = "fixe";

  function dish(id, name, meal, ingredients) {
    return Object.freeze({
      id,
      name,
      meal,
      ingredients: Object.freeze(ingredients.map((item) => Object.freeze(item))),
    });
  }

  const DISHES = Object.freeze([
    // Petit-déjeuner
    dish("porridge-avoine-skyr", "Porridge d'avoine, skyr et banane", "petit-dejeuner", [
      g("flocons-avoine", 60, G),
      g("skyr", 200, P),
      p("banane", 1, F),
      g("miel", 10, F),
    ]),
    dish("omelette-pain-complet", "Omelette aux tomates et pain complet", "petit-dejeuner", [
      p("oeuf", 3, P),
      p("pain-complet", 3, G),
      g("tomate", 100, F),
      g("huile-olive", 5, F),
    ]),
    dish("fromage-blanc-fruits-noix", "Fromage blanc, fruits rouges et noix", "petit-dejeuner", [
      g("fromage-blanc", 250, P),
      p("banane", 1, G),
      g("fruits-rouges", 100, F),
      g("noix", 20, F),
      g("miel", 15, F),
    ]),
    dish("pancakes-banane-oeufs", "Pancakes banane et œufs", "petit-dejeuner", [
      p("oeuf", 3, P),
      p("banane", 2, G),
      g("fruits-rouges", 80, F),
      g("huile-olive", 5, F),
      g("miel", 10, G),
    ]),
    dish("tofu-brouille-patate-douce", "Tofu brouillé, patate douce et épinards", "petit-dejeuner", [
      g("tofu", 150, P),
      g("patate-douce", 250, G),
      g("epinards", 100, F),
      g("huile-olive", 5, F),
    ]),
    dish("bowl-whey-avoine", "Bowl whey, avoine et beurre de cacahuète", "petit-dejeuner", [
      g("whey", 30, P),
      g("flocons-avoine", 70, G),
      p("banane", 1, F),
      g("beurre-cacahuete", 15, F),
    ]),
    dish("tartine-saumon-avocat", "Tartines saumon, avocat et œufs", "petit-dejeuner", [
      g("saumon", 80, P),
      p("pain-complet", 3, G),
      p("oeuf", 2, F),
      g("avocat", 50, F),
    ]),
    dish("wrap-jambon-oeufs", "Wrap jambon et œufs brouillés", "petit-dejeuner", [
      g("jambon-blanc", 80, P),
      p("wrap", 2, G),
      p("oeuf", 2, F),
      g("tomate", 80, F),
    ]),
    dish("omelette-patate-douce", "Omelette, patate douce et épinards", "petit-dejeuner", [
      p("oeuf", 3, P),
      g("patate-douce", 250, G),
      g("epinards", 80, F),
      g("huile-olive", 5, F),
    ]),

    // Déjeuner
    dish("poulet-riz-brocoli", "Poulet, riz et brocoli", "dejeuner", [
      g("poulet-cuit", 150, P),
      g("riz-cuit", 300, G),
      g("brocoli", 150, F),
      g("huile-olive", 10, F),
    ]),
    dish("saumon-patate-douce", "Saumon, patate douce et haricots verts", "dejeuner", [
      g("saumon", 140, P),
      g("patate-douce", 300, G),
      g("haricots-verts", 150, F),
      g("huile-olive", 5, F),
    ]),
    dish("pates-boeuf-tomate", "Pâtes au bœuf et aux tomates", "dejeuner", [
      g("boeuf-hache", 130, P),
      g("pates-cuites", 300, G),
      g("tomate", 150, F),
      g("huile-olive", 10, F),
    ]),
    dish("bowl-lentilles-oeufs", "Bowl de lentilles, œufs et carottes", "dejeuner", [
      p("oeuf", 2, P),
      g("lentilles-cuites", 300, G),
      g("carotte", 100, F),
      g("huile-olive", 10, F),
      g("moutarde", 10, F),
    ]),
    dish("tofu-saute-riz", "Tofu sauté, riz et courgettes", "dejeuner", [
      g("tofu", 200, P),
      g("riz-cuit", 300, G),
      g("courgettes-poivrons", 200, F),
      g("huile-olive", 10, F),
    ]),
    dish("dinde-quinoa-legumes", "Dinde, quinoa et courgettes poêlées", "dejeuner", [
      g("dinde-cuite", 150, P),
      g("quinoa-cuit", 250, G),
      g("courgettes-poivrons", 200, F),
      g("huile-olive", 10, F),
    ]),
    dish("salade-pates-thon", "Salade de pâtes au thon", "dejeuner", [
      g("thon", 120, P),
      g("pates-cuites", 300, G),
      g("tomate", 100, F),
      g("huile-olive", 10, F),
    ]),
    dish("wrap-poulet-avocat", "Wraps poulet et avocat", "dejeuner", [
      g("poulet-cuit", 150, P),
      p("wrap", 2, G),
      g("avocat", 60, F),
      g("tomate", 80, F),
    ]),
    dish("pois-chiches-feta-quinoa", "Pois chiches, feta et quinoa", "dejeuner", [
      g("feta", 100, P),
      g("pois-chiches", 250, G),
      g("quinoa-cuit", 100, G),
      g("poivrons", 100, F),
      g("huile-olive", 5, F),
    ]),
    dish("crevettes-riz-poivrons", "Crevettes sautées, riz et poivrons", "dejeuner", [
      g("crevettes", 180, P),
      g("riz-cuit", 300, G),
      g("poivrons", 150, F),
      g("huile-olive", 10, F),
    ]),

    // Collation
    dish("skyr-fruits-rouges", "Skyr et fruits rouges", "collation", [
      g("skyr", 150, P),
      p("pomme", 1, G),
      g("fruits-rouges", 80, F),
    ]),
    dish("pomme-amandes", "Pomme et amandes", "collation", [p("pomme", 1, G), g("amandes", 25, F)]),
    dish("oeufs-durs-galettes", "Œufs durs et galettes de riz", "collation", [
      p("oeuf", 2, P),
      g("galette-riz", 20, G),
    ]),
    dish("galettes-jambon", "Galettes de riz et jambon", "collation", [
      g("jambon-blanc", 60, P),
      g("galette-riz", 25, G),
      g("tomate", 50, F),
    ]),
    dish("shake-whey-banane", "Shake whey et banane", "collation", [
      g("whey", 25, P),
      p("banane", 1, G),
    ]),
    dish("fromage-blanc-miel", "Fromage blanc, miel et noix", "collation", [
      g("fromage-blanc", 200, P),
      g("miel", 15, G),
      g("noix", 10, F),
    ]),
    dish("houmous-carottes", "Houmous, carottes et galettes de riz", "collation", [
      g("galette-riz", 30, G),
      g("carotte", 100, F),
      g("houmous", 50, F),
    ]),
    dish("thon-galettes", "Thon et galettes de riz", "collation", [
      g("thon", 60, P),
      g("galette-riz", 30, G),
      g("avocat", 30, F),
    ]),
    dish("edamame-pomme", "Edamame et pomme", "collation", [g("edamame", 100, P), p("pomme", 1, G)]),

    // Dîner
    dish("poulet-patate-douce", "Poulet, patate douce et haricots verts", "diner", [
      g("poulet-cuit", 150, P),
      g("patate-douce", 300, G),
      g("haricots-verts", 150, F),
      g("huile-olive", 10, F),
    ]),
    dish("cabillaud-riz-epinards", "Cabillaud, riz et épinards", "diner", [
      g("cabillaud", 200, P),
      g("riz-cuit", 250, G),
      g("epinards", 150, F),
      g("huile-olive", 10, F),
    ]),
    dish("omelette-legumes-pain", "Omelette aux courgettes et pain complet", "diner", [
      p("oeuf", 4, P),
      p("pain-complet", 3, G),
      g("courgettes-poivrons", 200, F),
      g("huile-olive", 5, F),
    ]),
    dish("boeuf-pommes-de-terre", "Bœuf haché, pommes de terre et haricots verts", "diner", [
      g("boeuf-hache", 150, P),
      g("pomme-de-terre", 350, G),
      g("haricots-verts", 150, F),
      g("huile-olive", 10, F),
    ]),
    dish("dinde-pates-legumes", "Dinde, pâtes et courgettes poêlées", "diner", [
      g("dinde-cuite", 150, P),
      g("pates-cuites", 250, G),
      g("courgettes-poivrons", 200, F),
      g("huile-olive", 5, F),
    ]),
    dish("tofu-pois-chiches-legumes", "Tofu, pois chiches et courgettes poêlées", "diner", [
      g("tofu", 150, P),
      g("pois-chiches", 250, G),
      g("riz-cuit", 100, F),
      g("courgettes-poivrons", 200, F),
      g("huile-olive", 5, F),
    ]),
    dish("tofu-quinoa-brocoli", "Tofu, quinoa et brocoli", "diner", [
      g("tofu", 180, P),
      g("quinoa-cuit", 250, G),
      g("brocoli", 200, F),
      g("huile-olive", 10, F),
    ]),
    dish("saumon-quinoa-brocoli", "Saumon, quinoa et brocoli", "diner", [
      g("saumon", 140, P),
      g("quinoa-cuit", 250, G),
      g("brocoli", 150, F),
    ]),
    dish("pates-jambon-brocoli", "Pâtes, jambon et brocoli", "diner", [
      g("jambon-blanc", 150, P),
      g("pates-cuites", 250, G),
      g("brocoli", 150, F),
      g("huile-olive", 5, F),
    ]),
    dish("lentilles-mozzarella", "Lentilles, mozzarella et tomates", "diner", [
      g("lentilles-cuites", 300, P),
      g("riz-cuit", 150, G),
      g("mozzarella", 60, F),
      g("tomate", 150, F),
    ]),
  ]);

  // ---- Allergènes et régimes -------------------------------------------------------
  function dishAllergens(dishItem) {
    const found = new Set(
      dishItem && Array.isArray(dishItem.allergens) ? dishItem.allergens : [],
    );
    ((dishItem && dishItem.ingredients) || []).forEach((item) => {
      const entry = FOODS[item.food];
      if (entry) entry.allergens.forEach((allergen) => found.add(allergen));
    });
    return [...found];
  }

  // Un plat dont un aliment est inconnu (faute de frappe) n'est jamais sûr.
  function isKnownDish(dishItem) {
    return (
      !!dishItem &&
      Array.isArray(dishItem.ingredients) &&
      dishItem.ingredients.length > 0 &&
      dishItem.ingredients.every((item) => item && Object.prototype.hasOwnProperty.call(FOODS, item.food))
    );
  }

  function animals(dishItem) {
    return ((dishItem && dishItem.ingredients) || [])
      .map((item) => (FOODS[item.food] ? FOODS[item.food].animal : null))
      .filter(Boolean);
  }

  const isVegetarian = (dishItem) => animals(dishItem).length === 0;
  const hasPork = (dishItem) => animals(dishItem).includes("porc");

  function cleanPrefs(prefs) {
    return {
      allergens: prefs && Array.isArray(prefs.allergens) ? prefs.allergens : [],
      diet: prefs && typeof prefs.diet === "string" ? prefs.diet : "aucun",
    };
  }

  function compatible(mealKey, prefs) {
    const { allergens, diet } = cleanPrefs(prefs);
    return DISHES.filter((item) => {
      if (item.meal !== mealKey || !isKnownDish(item)) return false;
      if (dishAllergens(item).some((allergen) => allergens.includes(allergen))) return false;
      if (diet === "vegetarien" && !isVegetarian(item)) return false;
      if (diet === "sans-porc" && hasPork(item)) return false;
      return true;
    }).sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  }

  // ---- Adaptation des quantités ------------------------------------------------------
  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

  // Quantité d'un ingrédient exprimée en unités de l'aliment (100 g ou pièces).
  function units(item) {
    const entry = FOODS[item.food];
    return entry.unit === "piece" ? item.pieces : item.grams / 100;
  }

  function totals(dishItem, role) {
    const sum = { protein: 0, kcal: 0 };
    dishItem.ingredients.forEach((item) => {
      if (item.role !== role) return;
      const entry = FOODS[item.food];
      sum.protein += entry.protein * units(item);
      sum.kcal += entry.kcal * units(item);
    });
    return sum;
  }

  function factor(raw, min = MIN_FACTOR) {
    return { value: clamp(raw, min, MAX_FACTOR), hit: raw <= min || raw >= MAX_FACTOR };
  }

  function scaleDish(dishItem, target) {
    if (!isKnownDish(dishItem)) return null;
    const fixed = totals(dishItem, "fixe");
    const protein = totals(dishItem, "proteine");
    const carbs = totals(dishItem, "glucide");

    let fp = { value: 1, hit: false };
    if (protein.protein > 0) {
      fp = factor((target.protein - fixed.protein - carbs.protein) / protein.protein);
    }
    let fg = { value: 1, hit: false };
    if (carbs.kcal > 0) {
      fg = factor((target.kcal - fixed.kcal - fp.value * protein.kcal) / carbs.kcal, MIN_FACTOR_CARBS);
    }

    let proteinTotal = 0;
    let carbsTotal = 0;
    let fatTotal = 0;
    let kcalTotal = 0;
    const ingredients = dishItem.ingredients.map((item) => {
      const entry = FOODS[item.food];
      const scale = item.role === "proteine" ? fp.value : item.role === "glucide" ? fg.value : 1;
      const line = { food: item.food, name: entry.name };
      let amount;
      if (entry.unit === "piece") {
        line.pieces = item.role === "fixe" ? item.pieces : Math.max(1, Math.round(item.pieces * scale));
        amount = line.pieces;
      } else {
        line.grams =
          item.role === "fixe" ? item.grams : Math.max(5, Math.round((item.grams * scale) / 5) * 5);
        amount = line.grams / 100;
      }
      proteinTotal += entry.protein * amount;
      carbsTotal += entry.carbs * amount;
      fatTotal += entry.fat * amount;
      kcalTotal += entry.kcal * amount;
      return line;
    });

    return {
      dish: dishItem,
      ingredients,
      protein: Math.round(proteinTotal),
      carbs: Math.round(carbsTotal),
      fat: Math.round(fatTotal),
      kcal: Math.round(kcalTotal),
      clamped: fp.hit || fg.hit,
    };
  }

  // ---- Menu du jour ---------------------------------------------------------------------
  // Numéro de jour d'une date locale AAAA-MM-JJ, sans dérive de fuseau ni d'heure d'été.
  function dayNumber(value) {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value));
    if (!match) return null;
    const [y, m, d] = [Number(match[1]), Number(match[2]), Number(match[3])];
    const date = new Date(y, m - 1, d);
    if (date.getFullYear() !== y || date.getMonth() !== m - 1 || date.getDate() !== d) return null;
    return Math.round(Date.UTC(y, m - 1, d) / DAY);
  }

  function dayMenu({ date, since, prefs, swaps, targets } = {}) {
    const now = dayNumber(date);
    const start = dayNumber(since);
    const dayIndex = now !== null && start !== null ? Math.max(0, now - start) : 0;
    const chosen = swaps && typeof swaps === "object" ? swaps : {};

    return MEALS.map((meal, index) => {
      const candidates = compatible(meal.key, prefs);
      if (!candidates.length) return { meal, dish: null, scaled: null };
      const swapped = candidates.find((item) => item.id === chosen[`${date}:${meal.key}`]);
      const picked = swapped || candidates[(dayIndex + index) % candidates.length];
      const scaled = scaleDish(picked, {
        kcal: targets.kcal * meal.share,
        protein: targets.protein * meal.share,
      });
      return { meal, dish: picked, scaled };
    });
  }

  function nextDish(mealKey, currentId, prefs) {
    const candidates = compatible(mealKey, prefs);
    if (!candidates.length) return null;
    const index = candidates.findIndex((item) => item.id === currentId);
    if (index === -1) return candidates[0];
    if (candidates.length < 2) return null;
    return candidates[(index + 1) % candidates.length];
  }

  window.LuxaMeals = Object.freeze({
    MEALS,
    FOODS,
    DISHES,
    dishAllergens,
    isKnownDish,
    isVegetarian,
    hasPork,
    compatible,
    scaleDish,
    dayMenu,
    nextDish,
  });
})();
