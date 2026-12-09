# Programme Nutrition — plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** donner à chaque membre un programme Nutrition personnel sur `nutrition.html`. Il comprend une cible calorique et des macros, un menu de 4 repas par jour filtré par allergies et régime, des pesées et un ajustement automatique.

**Architecture:** trois modules de données et de calcul sans DOM :

- `nutrition-data.js` : stockage et synchronisation ;
- `nutrition-science.js` : calories, macros et ajustement ;
- `meal-library.js` : plats, filtrage, mise à l'échelle et menu.

Deux scripts d'interface s'appuient sur eux : le formulaire « Mon alimentation » du Dashboard et la page programme. La validation réutilise `LuxaTrainingLog.activate("nutrition", …)` et `LuxaProgramLock`. La synchronisation passe par une nouvelle table JSON `nutrition`.

**Tech Stack:** HTML/CSS/JS classiques (IIFE, globales gelées), Supabase (table JSON + RLS), Playwright.

**Spec:** `docs/superpowers/specs/2026-12-09-programme-nutrition-design.md`

## Global Constraints

- Scripts classiques en IIFE ; chaque nouvelle globale est gelée (`Object.freeze`) et ajoutée à `luxaGlobals` dans `eslint.config.js`.
- Aucune dépendance d'exécution. Pas de `prettier --write` sur `*.html`, `css/`, `js/`.
- DOM : uniquement `textContent` / `createElement`, jamais `innerHTML`.
- Toute lecture de localStorage dans un `try/catch`, puis `normalize`. Une donnée invalide ne casse jamais une page.
- Clé `luxa-fit-nutrition-v1`, événement `luxafit:nutritionchange`, table `public.nutrition`.
- Aucun programme ne retombe sur des valeurs par défaut : sans profil enregistré, aucun calcul n'est affiché.
- Poids et allergies : données de santé, envoyées uniquement à Supabase et jamais journalisées (pas de `console.*` avec leur valeur).
- Interface en français et accessible : labels, statuts `aria-live="polite"`, clavier. Mobile ≈ 375 px sans débordement.
- Les 14 allergènes (clé → libellé) : `gluten` Gluten, `crustaces` Crustacés, `oeufs` Œufs, `poisson` Poisson, `arachides` Arachides, `soja` Soja, `lait` Lait, `fruits-a-coque` Fruits à coque, `celeri` Céleri, `moutarde` Moutarde, `sesame` Sésame, `sulfites` Sulfites, `lupin` Lupin, `mollusques` Mollusques.
- Régimes : `aucun` Aucun, `sans-porc` Sans porc, `vegetarien` Végétarien.
- Repas (clé, libellé, part des kcal et des protéines) : `petit-dejeuner` Petit-déjeuner 0,25 ; `dejeuner` Déjeuner 0,35 ; `collation` Collation 0,10 ; `diner` Dîner 0,30.
- Tests : `npx playwright test <fichier> --workers=4` (la machine manque de mémoire au-delà). Les tests de programme utilisent `supabaseMode: "member"`.
- Ne jamais committer sans l'accord du propriétaire. Les étapes « Commit » de ce plan se limitent à `git add` des fichiers de la tâche (mise en index), sans `git commit`.

## Review Focus

1. **Allergène porté par un aliment, mais pas listé à la main sur le plat.** Le plat doit quand même être exclu. Les allergènes d'un plat sont donc _dérivés_ de ses aliments, et un test le vérifie (Tâche 3).
2. **Plat changé (`swaps`) devenu interdit après une modification des allergies.** Il ne doit jamais s'afficher (Tâche 3, `dayMenu`).
3. **Profil absent mais pesées présentes**, ou profil sans taille. Rien n'est calculé et la checklist reste ouverte (Tâches 2 et 5).
4. **Photo manquante.** L'emplacement neutre s'affiche, sans exception JS (Tâche 6, avec la route 404 annotée `expected-404`).
5. **Table `nutrition` absente côté Supabase.** Seule la synchro nutrition s'arrête ; objectifs et journal continuent (Tâche 1).

---

### Task 1: données nutrition, migration et synchronisation

**Files:**

- Create: `js/nutrition-data.js`
- Create: `supabase/migrations/20261209000000_nutrition.sql`
- Modify: `js/account.js` (`KEYS`, `EXTRA_TABLES`, disponibilité par table, écouteur d'événement)
- Modify: `eslint.config.js` (`LuxaNutrition`)
- Modify: `dashboard.html`, `nutrition.html`, `index.html` (charger `js/nutrition-data.js` avant `supabase-config.js`, avec les autres modules de données)
- Test: `tests/nutrition.spec.js` (nouveau), `tests/access.spec.js` (liste des clés effacées)

**Interfaces:**

- Produces: `window.LuxaNutrition = { STORAGE_KEY, ALLERGENS, DIETS, normalize(value), load(), savePreferences({ allergens, diet }), addWeighIn(dateISO, kg), setSwap(dateISO, mealKey, dishId), clearSwap(dateISO, mealKey) }`.
  - `load()` renvoie `{ allergens: string[], diet: string, allergiesConfirmed: string|null, weighIns: [{date, kg}], swaps: {"AAAA-MM-JJ:meal": id} }`.
  - Chaque écriture émet `luxafit:nutritionchange` et renvoie le nouvel état normalisé.
  - `addWeighIn` renvoie `null` si le poids sort de 30–300 kg ou si la date est invalide.
- `normalize` valide le format des ids de plats (`/^[a-z0-9-]{1,60}$/`) et les clés de repas, sans connaître la bibliothèque : un id inconnu est ignoré au moment de l'affichage (Tâche 3).

- [ ] **Step 1 : écrire les tests qui échouent** (`test.describe("données nutrition")`, `supabaseMode: "member"`, sur `/dashboard.html`, via `page.evaluate`) :
  - `savePreferences({ allergens: ["lait", "inconnu"], diet: "vegetarien" })` donne `allergens` `["lait"]`, `diet` `"vegetarien"` et `allergiesConfirmed` = date du jour (`inDays(0)`).
  - `addWeighIn` : deux pesées le même jour n'en laissent qu'une (la dernière) ; 25 kg renvoie `null` ; 72.44 est stocké à `72.4` ; les pesées sont triées par date ; au-delà de 104, les plus anciennes disparaissent.
  - `setSwap(inDays(-20), "dejeuner", "x")` suivi de `setSwap(inDays(0), "diner", "y")` ne garde que la seconde (purge au-delà de 14 jours).
  - Une valeur stockée corrompue (`"{"`, `[]`, `{ allergens: "lait" }`) donne l'état vide, sans exception.
  - Synchro : après `savePreferences`, `window.__fakeSupabaseTables.nutrition` contient une ligne dont `data.allergens` vaut `["lait"]` (attendre la temporisation de 800 ms avec `expect.poll`).
  - `tests/access.spec.js` : ajouter `"luxa-fit-nutrition-v1"` à la liste des clés effacées à la déconnexion.
  - Table absente : faire échouer le faux SDK pour la table `nutrition` (`PGRST205`) et vérifier que `training_goals` est toujours synchronisée. Un `console.warn` est attendu, ce n'est pas une erreur.

  Avant d'écrire ce dernier test, lire `installFakeSupabase` dans `tests/fixtures.js`. Si le faux SDK ne sait pas simuler une table absente, ajouter une option minimale (par exemple `window.__fakeSupabaseMissing = ["nutrition"]`, lue par `from(table)`) et la documenter dans le commentaire de la fixture.

- [ ] **Step 2 : lancer et constater l'échec**
      Run: `npx playwright test tests/nutrition.spec.js tests/access.spec.js --project=chromium --workers=4`
      Expected: FAIL (`LuxaNutrition` indéfini, clé non effacée).

- [ ] **Step 3 : implémenter.**
  - `js/nutrition-data.js` suit le modèle de `js/training-goals.js` (lecture protégée, `normalize`, `emit`).
  - La migration copie `20261207000000_goals_training_log.sql` pour une seule table `public.nutrition` : RLS, 4 politiques propriétaire pour `authenticated`, `GRANT select, insert, update, delete … to authenticated`, aucun droit pour `anon`, trigger `set_updated_at`. L'en-tête explique qu'elle est **à exécuter par le propriétaire**.
  - `account.js` :
    - `KEYS.nutrition = "luxa-fit-nutrition-v1"` et `EXTRA_TABLES.nutrition = "nutrition"` ;
    - remplacer le booléen `extrasAvailable` par un ensemble de tables indisponibles : `guardExtra(kind, task)` ne coupe que la table concernée, avec un `console.warn` qui nomme le fichier de migration de cette table ;
    - `window.addEventListener("luxafit:nutritionchange", () => schedule("nutrition", () => pushExtra("nutrition")))`.
    - `deleteRemoteData` couvre déjà toutes les `EXTRA_TABLES`.

- [ ] **Step 4 : relancer et constater le succès**, puis `npm run lint`.
      Expected: PASS ; lint sans erreur.

- [ ] **Step 5 : mettre en index**
      `git add js/nutrition-data.js supabase/migrations/20261209000000_nutrition.sql js/account.js eslint.config.js dashboard.html nutrition.html index.html tests/nutrition.spec.js tests/access.spec.js tests/fixtures.js`

---

### Task 2: calculs (calories, macros, ajustement, date estimée)

**Files:**

- Create: `js/nutrition-science.js`
- Modify: `eslint.config.js` (`LuxaNutritionScience`), `nutrition.html` et `index.html` (chargement après `athlete-profile.js` et `nutrition-data.js`)
- Test: `tests/nutrition.spec.js` (`test.describe("calculs nutrition")`, sur `/nutrition.html`, via `page.evaluate`)

**Interfaces:**

- Consumes : rien du DOM. Les profils ont le format de `luxa-fit-profile-v1`, et les pesées `[{date, kg}]` viennent de la Tâche 1.
- Produces: `window.LuxaNutritionScience = { MODES, bmr(profile, kg), activityFactor(days), currentWeight(profile, weighIns), adjustment({ mode, targetKg, base, weighIns, since, today }), targets({ profile, weighIns, settings: { mode, targetKg }, since, today }) }`.
  - `MODES = { masse: "Prise de masse", seche: "Sèche", maintien: "Maintien" }`.
  - `currentWeight` : la dernière pesée datée au plus tard `today`, sinon le poids du profil.
  - `targets` renvoie `null` si le profil est incomplet : sexe, âge, taille, poids ou séances manquants ou invalides, selon `LuxaAthleteProfile.normalize`.
  - Sinon il renvoie `{ kcal, protein, carbs, fat, weight, base, adjustment, floored, reached, estimate }`, où `estimate` vaut `"AAAA-MM-JJ"` ou `null`.
  - Les dates sont des chaînes `AAAA-MM-JJ` locales.

Valeurs fixées par la spec :

- Mifflin-St Jeor : `10 × kg + 6,25 × cm − 5 × âge + 5` (homme), `… − 161` (femme), moyenne des deux pour `autre`.
- Facteurs d'activité : 2 → 1,375 ; 3 → 1,45 ; 4 → 1,55 ; 5 → 1,65 ; 6 → 1,725.
- Multiplicateurs : maintien ×1,00 ; masse ×1,10 ; sèche ×0,80. `base` = dépense × multiplicateur, non arrondie.
- Plancher : `max(bmr, 1500 homme | 1200 femme | 1350 autre)`. `kcal = max(plancher, arrondiÀLaDizaine(base + adjustment))` ; `floored` est vrai si le plancher l'emporte.
- Protéines : 2,0 g/kg (masse), 2,2 (sèche), 1,8 (maintien), arrondies au gramme. Lipides : `max(round(0,25 × kcal / 9), round(0,8 × kg))`. Glucides : `max(0, round((kcal − 4P − 9L) / 4))`.
- Ajustement : points de contrôle `B_k = since + 14k` (k ≥ 1, `B_k` ≤ `today`). On compare la moyenne de `[B_k−6, B_k]` à celle de `[B_k−20, B_k−14]` ; `rate = (récente − ancienne) / ancienne × 100 / 2` (%/semaine). Fenêtre vide → pas 0.
  - Sèche : `−rate < 0,25` → −150 ; `−rate > 1` → +100.
  - Masse : `rate < 0,1` → +150 ; `rate > 0,5` → −100.
  - Maintien : moyenne récente > cible + 1 → −100 ; < cible − 1 → +100.
  - Après chaque pas, le cumul est borné à `±0,20 × base`.
- `reached` : masse si `weight ≥ targetKg`, sèche si `weight ≤ targetKg`, toujours `false` en maintien.
- `estimate` : `null` en maintien ou si la cible est atteinte. Sinon `today + 7 × ceil(écart / (weight × taux))`, avec un taux de 0,0035 (masse) ou 0,007 (sèche).

- [ ] **Step 1 : écrire les tests qui échouent** (`SAMPLE_PROFILE` de `tests/fixtures.js` : homme, 30 ans, 75 kg, 180 cm, 4 séances) :
  - Sans pesée, maintien : `kcal 2680`, `protein 135`, `fat 74`, `carbs 369`.
  - Masse : `kcal 2950`. Sèche : `kcal 2150`.
  - Plancher : femme, 60 ans, 45 kg, 150 cm, 2 séances, sèche → `kcal 1200`, `floored true`.
  - `autre` : `bmr` = moyenne des deux formules.
  - Ajustement (exemple de la spec) : sèche, `since "2027-01-01"`, pesées de 80,0 kg les 1er, 8, 15, 22 et 29 janvier 2027. `today "2027-01-15"` → `adjustment −150`, `kcal 2060` ; `today "2027-01-29"` → `adjustment −300`, `kcal 1910`, `protein 176`, `fat 64`, `carbs 158` ; `today "2027-01-14"` → `adjustment 0`.
  - Pesées qui chutent de 1,5 %/semaine en sèche : `+100` au premier point.
  - Le cumul ne dépasse jamais `−0,20 × base`, même sur 6 mois de stagnation.
  - Estimation : 75 → 70 kg en sèche, `today "2027-01-01"` → `estimate "2027-03-12"` (10 semaines) ; cible atteinte → `estimate null`, `reached true`.
  - Profil sans `height` → `targets` renvoie `null`.

- [ ] **Step 2 : lancer et constater l'échec**
      Run: `npx playwright test tests/nutrition.spec.js -g "calculs" --project=chromium --workers=4`
      Expected: FAIL.

- [ ] **Step 3 : implémenter `js/nutrition-science.js`** (fonctions pures, globale gelée).

- [ ] **Step 4 : relancer.** Expected: PASS. Puis `npm run lint`.

- [ ] **Step 5 : mettre en index** les fichiers de la tâche.

---

### Task 3: bibliothèque de plats et menu du jour

**Files:**

- Create: `js/meal-library.js`
- Modify: `eslint.config.js` (`LuxaMeals`), `nutrition.html` (chargement)
- Test: `tests/nutrition.spec.js` (`test.describe("bibliothèque de plats")`)

**Interfaces:**

- Consumes : `LuxaNutrition.ALLERGENS` (clés valides).
- Produces: `window.LuxaMeals = { MEALS, FOODS, DISHES, dishAllergens(dish), isVegetarian(dish), hasPork(dish), compatible(mealKey, prefs), scaleDish(dish, { kcal, protein }), dayMenu({ date, since, prefs, swaps, targets }), nextDish(mealKey, currentId, prefs) }`.
  - `MEALS` : `[{ key, label, share }]`, avec les valeurs des Global Constraints.
  - `FOODS[id]` : `{ name, unit: "g" | "piece", pieceGrams?, protein, carbs, fat, kcal, allergens: [], animal: null | "viande" | "porc" | "poisson" }`. Les macros sont pour 100 g (`unit "g"`) ou pour 1 pièce (`"piece"`). Crustacés et mollusques comptent comme `"poisson"`.
  - `DISHES` : `[{ id, name, meal, ingredients: [{ food, grams | pieces, role: "proteine" | "glucide" | "fixe" }], allergens?: [] }]`.
  - `dishAllergens` = union des allergènes des aliments et des `allergens` éventuels du plat. On ne fait **jamais** confiance au plat seul.
  - `isVegetarian` : aucun aliment avec `animal`. `hasPork` : au moins un aliment `animal: "porc"`.
  - `prefs` : `{ allergens, diet }`, issu de `LuxaNutrition.load()`. `compatible` renvoie les plats du repas sans aucun allergène coché, conformes au régime, triés par `id`.
  - `scaleDish` renvoie `{ dish, ingredients: [{ food, name, grams?, pieces? }], protein, carbs, fat, kcal, clamped }`. Algorithme :
    - les `fixe` gardent leur quantité ;
    - `fp = clamp((P_cible − P_fixe − P_glucide) / P_proteine, 0,5, 2,5)` ;
    - puis `fg = clamp((kcal_cible − kcal_fixe − fp × kcal_proteine) / kcal_glucide, 0,5, 2,5)` ;
    - un rôle absent donne un facteur 1 ;
    - arrondi à 5 g (minimum 5) et à la pièce (minimum 1) ;
    - macros recalculées après arrondi, arrondies au gramme et à la kcal ;
    - `clamped` est vrai si un facteur a touché une borne.
  - `dayMenu` renvoie `[{ meal: { key, label, share }, dish: null | dish, scaled: null | scaleDish(...) }]` pour les 4 repas, dans l'ordre de `MEALS`.
    - `dayIndex = max(0, jours(since → date))`, et le repas d'indice `i` prend `candidats[(dayIndex + i) % n]`.
    - Un `swaps["date:meal"]` est retenu seulement s'il figure parmi les candidats compatibles ; sinon il est ignoré.
    - La cible d'un repas est `{ kcal: targets.kcal × share, protein: targets.protein × share }`.
  - `nextDish` : le candidat qui suit `currentId` (en boucle), ou `null` s'il n'y en a pas d'autre.

Contenu : au moins 8 plats par repas (≥ 32). Pour chaque repas, au moins 3 végétariens et 3 sans `lait` ni `gluten`. Les macros des aliments suivent des valeurs de référence courantes (type table Ciqual), et les noms de plats sont en français. Un commentaire en tête du fichier explique au propriétaire comment ajouter un plat et sa photo `assets/plats/<id>.webp`.

- [ ] **Step 1 : écrire les tests qui échouent :**
  - Intégrité : tout `food` existe dans `FOODS` ; tout allergène fait partie des 14 clés ; les ids sont uniques et respectent `/^[a-z0-9-]{1,60}$/` ; chaque repas compte au moins 8 plats, au moins 3 végétariens et au moins 3 sans lait ni gluten.
  - Filtrage : pour chaque allergène `a`, `compatible(meal, { allergens: [a], diet: "aucun" })` ne contient aucun plat dont `dishAllergens` inclut `a`. En `vegetarien`, tous les plats renvoyés passent `isVegetarian`. En `sans-porc`, aucun ne passe `hasPork`.
  - Plat qui déclare un aliment au lait sans lister `lait` lui-même : un plat construit dans le test (`dishAllergens({ ingredients: [{ food: <un aliment avec lait>, grams: 100, role: "fixe" }] })`) contient `"lait"`.
  - `scaleDish` sur un déjeuner pour `{ kcal: 900, protein: 60 }` donne des kcal entre 810 et 990 quand `clamped` est faux, et tous les grammes sont des multiples de 5.
  - `dayMenu` : même entrée → même menu ; `date` +1 jour → au moins un repas différent quand il y a plusieurs candidats ; un `swap` valide est retenu ; un `swap` vers un plat qui contient un allergène coché est ignoré ; avec tous les allergènes cochés, les repas sans candidat ont `dish: null`.

- [ ] **Step 2 : lancer et constater l'échec**
      Run: `npx playwright test tests/nutrition.spec.js -g "bibliothèque" --project=chromium --workers=4`

- [ ] **Step 3 : implémenter `js/meal-library.js`** et écrire les plats.

- [ ] **Step 4 : relancer.** Expected: PASS. Puis `npm run lint`.

- [ ] **Step 5 : mettre en index.**

---

### Task 4: bloc « Mon alimentation » du Dashboard

**Files:**

- Create: `js/nutrition-preferences.js` (IIFE, aucune globale)
- Modify: `dashboard.html`
  - Dans `#profil`, après le formulaire de profil : `<form data-nutrition-preferences>`, titre `h3` « Mon alimentation » avec `id="alimentation"`.
  - Charger le script après `athlete-profile.js`.
- Modify: `css/style.css` (grille de cases, si les styles existants ne suffisent pas)
- Test: `tests/nutrition.spec.js` (`test.describe("Mon alimentation")`)

**Interfaces:**

- Consumes: `LuxaNutrition.ALLERGENS`, `DIETS`, `load()`, `savePreferences()`.

Textes exacts :

- `fieldset`, légende « Allergies et intolérances » : 14 cases `name="allergens"` avec les libellés des Global Constraints.
- `select` libellé « Régime » : Aucun / Sans porc / Végétarien.
- Phrase d'aide : « Les plats sont filtrés selon tes réponses, mais vérifie toujours les étiquettes de tes ingrédients. »
- Bouton « Enregistrer mes préférences ».
- Statut `aria-live` : « Préférences alimentaires enregistrées. »
- Le formulaire se remplit depuis `load()` au chargement, puis à chaque `storage` et `luxafit:nutritionchange` venant d'ailleurs.

- [ ] **Step 1 : tests qui échouent :**
  - Cocher « Lait » et « Fruits à coque », choisir « Végétarien », cliquer sur Enregistrer : le statut s'affiche, et la valeur stockée contient ces choix ainsi que `allergiesConfirmed`.
  - Après rechargement, les cases restent cochées.
  - Enregistrer sans rien cocher pose quand même `allergiesConfirmed`.
  - Mobile : aucun débordement horizontal (`realFonts`, même méthode que `tests/responsive.spec.js`).

- [ ] **Step 2 : constater l'échec.** **Step 3 : implémenter.** **Step 4 : relancer** (chromium et mobile-safari). **Step 5 : mettre en index.**

---

### Task 5: page Nutrition, structure, validation et cible du jour

**Files:**

- Create: `js/nutrition-program.js` (IIFE, aucune globale)
- Modify: `nutrition.html`
- Modify: `js/account-gate.js` : contexte `nutrition` (vitrine de la page) et carte « Nutrition » (« Plan alimentaire », `nutrition.html`) dans la liste des programmes de la vitrine
- Modify: `js/training-log.js` : `"nutrition"` dans `PROGRAMS`
- Modify: `css/style.css`
- Test: `tests/nutrition.spec.js` (`test.describe("page Nutrition")`), `tests/universes.spec.js` (retirer `/nutrition.html` de la boucle « page auteur remplacée par un encart »), `tests/structure.spec.js` (ajouter Nutrition au gabarit si la boucle le permet)

**Interfaces:**

- Consumes :
  - `LuxaNutrition` ;
  - `LuxaNutritionScience.targets` ;
  - `LuxaAthleteProfile.load` / `normalize` ;
  - `LuxaTrainingLog.activate("nutrition", { mode, targetKg })`, `activeProgram("nutrition")` ;
  - `LuxaProgramLock.bind({ program: "nutrition", checklist, lastStep, bar, questionnaire, plan, onAbandon })`.
- Produces :
  - les conteneurs vides `[data-nutrition-menu]` et `[data-nutrition-weigh]` dans `#programme`, remplis par les Tâches 6 et 7 dans le même fichier ;
  - la fonction interne `renderAll()` appelée sur `luxafit:nutritionchange`, `luxafit:profilechange`, `luxafit:trainingchange` et `storage`.

Structure de `nutrition.html` (gabarit des pages programmes, `CLAUDE.md`) :

- On supprime la section `.member-elsewhere`.
- On ajoute le hero membre : `section.detail-page-hero` avec `data-requires-account="nutrition" data-no-teaser`, h1 « Ton programme Nutrition. » et lien « Mon Dashboard » → `dashboard.html`.
- Après le hero visiteur, la section visiteur « Le programme » avec trois cartes :
  - **Pour qui** : « Tu veux prendre du muscle, sécher ou stabiliser ton poids, sans compter chaque aliment. »
  - **Ce que tu reçois** : « Ta cible du jour en calories et en macros, et un menu de 4 repas avec les quantités adaptées. »
  - **Comment il s'adapte** : « Tes pesées ajustent tes calories toutes les deux semaines, et tes allergies écartent les plats interdits. »
- Puis `section#programme` (`data-requires-account="nutrition"`, surtitre « Ton programme »), qui contient :
  - `[data-program-checklist] hidden` ;
  - `[data-program-questionnaire]` ;
  - `[data-program-lock] hidden` ;
  - `[data-nutrition-target]` ;
  - `[data-nutrition-menu]` ;
  - `[data-nutrition-weigh]` ;
  - un statut `[data-nutrition-status]` en `aria-live`.
- Le récit auteur existant reste `data-visitor-only`. L'action du hero visiteur « Commencer mon programme » pointe vers `#programme`.
- Section « Ton suivi » côté membre (`data-requires-account="menu" data-no-teaser`), avec le lien « Mon Dashboard ».

Checklist :

- « Ton profil (sexe, âge, taille, poids, séances) » → `dashboard.html#profil`, action « Compléter mon profil ». Faite si `targets` ne renvoie pas `null` pour le mode `maintien`.
- « Tes allergies et ton régime » → `dashboard.html#alimentation`, action « Renseigner mon alimentation ». Faite si `allergiesConfirmed`.
- `lastStep` : « Choisis ton objectif et ton poids cible, puis valide ton programme. »

Questionnaire :

- Radios `name="nutrition-mode"`, légende « Objectif », libellés de `MODES`.
- Champ nombre « Poids cible (kg) », pas 0,1, 30–300. En maintien, il est prérempli avec le poids actuel et passe en `readonly`.
- Bouton « Valider mon programme Nutrition ».
- Refus, avec un message dans le statut :
  - checklist incomplète : « Complète d'abord les étapes ci-dessus. » ;
  - masse avec une cible ≤ poids actuel : « En prise de masse, ton poids cible doit dépasser ton poids actuel. » ;
  - sèche avec une cible ≥ poids actuel : « En sèche, ton poids cible doit être sous ton poids actuel. »

Cible du jour (`[data-nutrition-target]`, après validation) :

- Titre « Ma cible du jour ».
- Quatre valeurs : « kcal », « Protéines », « Glucides », « Lipides » (en g).
- Ligne « Calculée pour <poids> kg ».
- Ligne « Cible estimée vers le <date longue fr> » si `estimate`.
- Si `reached` : « Cible atteinte : tu peux passer en maintien en abandonnant ce programme puis en le recréant. »
- Si `floored` : « Ta cible est limitée par un plancher de sécurité. »

- [ ] **Step 1 : tests qui échouent :**
  - Membre sans profil ni préférences : la checklist affiche les deux étapes à faire, et la validation est refusée.
  - Avec `SAMPLE_PROFILE` et des préférences enregistrées : choisir « Sèche », cible 70, valider. Le questionnaire disparaît, le bandeau s'affiche et « Ma cible du jour » montre 2150 kcal. Après rechargement, c'est toujours validé.
  - Masse avec une cible de 70 (poids 75) : le message d'erreur exact s'affiche.
  - Abandonner (confirmation) : le questionnaire revient, et les préférences et les pesées sont conservées.
  - Visiteur (`supabaseMode: "fake"`) : aucun `[data-nutrition-target]` visible, la vitrine d'inscription est présente et le récit de l'auteur visible.
  - Membre : pas d'encart « Ton espace est ailleurs » sur cette page.

- [ ] **Step 2 : constater l'échec.** **Step 3 : implémenter.** **Step 4 : relancer** `tests/nutrition.spec.js tests/universes.spec.js tests/structure.spec.js` (chromium). **Step 5 : mettre en index.**

---

### Task 6: cartes du menu du jour et « Changer ce plat »

**Files:**

- Modify: `js/nutrition-program.js`, `css/style.css`, `nutrition.html` (chargement de `meal-library.js` si ce n'est pas déjà fait)
- Test: `tests/nutrition.spec.js` (`test.describe("menu du jour")`)

**Interfaces:**

- Consumes : `LuxaMeals.dayMenu`, `nextDish`, `MEALS`, `FOODS` ; `LuxaNutrition.setSwap` ; la cible de la Tâche 5.

Rendu dans `[data-nutrition-menu]` :

- Titre « Menu du jour ».
- Sélecteur de jour : groupe de 7 boutons `aria-pressed`, « Aujourd'hui » puis le jour court en français (« Mar. 10 ») pour les 6 jours suivants. C'est un carrousel mobile (`data-mobile-carousel`) si cela aide.
- Pour chaque repas, un `article` intitulé par le libellé du repas, qui contient :
  - un `figure` avec `<img src="assets/plats/<id>.webp" alt="<nom>" loading="lazy">`. Sur `error`, l'image est masquée et un bloc `.meal-photo-placeholder` affiche le nom du plat ;
  - un `h4` avec le nom du plat ;
  - la liste des ingrédients « 120 g Riz basmati » / « 2 Œufs » ;
  - une ligne P / G / L ;
  - les kcal ;
  - le bouton « Changer ce plat » (désactivé si `nextDish` renvoie `null`).
- Sans candidat : « Aucun plat compatible avec tes allergies et ton régime pour ce repas. » et le lien « Modifier mon alimentation » → `dashboard.html#alimentation`.
- Pied de section : « Total du jour : X kcal · P g · G g · L g », puis « Cible : … ».
- Le statut annonce « Plat changé : <nom>. » après un changement.

Dans les tests, les photos sont servies par une route (`page.route("**/assets/plats/**", …)` qui renvoie un petit SVG valide en 200), sauf dans le test de l'emplacement neutre : celui-ci renvoie 404 et porte l'annotation `{ type: "expected-404" }`.

- [ ] **Step 1 : tests qui échouent :**
  - Après validation, 4 articles s'affichent (Petit-déjeuner, Déjeuner, Collation, Dîner), chacun avec une image, des ingrédients et des kcal.
  - Le total du jour est à ±10 % de la cible.
  - « Changer ce plat » sur le déjeuner : le nom change, et après rechargement le nouveau plat est toujours là.
  - Le bouton « demain » affiche un autre menu (au moins un plat différent).
  - Allergie « Lait » enregistrée : aucun plat affiché sur 7 jours ne contient d'aliment au lait (vérifié en croisant `LuxaMeals.dishAllergens` sur les noms affichés).
  - Photo en 404 : l'emplacement neutre avec le nom du plat est visible.
  - Mobile 320 px (`realFonts`) : aucun débordement horizontal.

- [ ] **Step 2 : constater l'échec.** **Step 3 : implémenter.** **Step 4 : relancer** (chromium et mobile-safari). **Step 5 : mettre en index.**

---

### Task 7: pesées, courbe et ajustement annoncé

**Files:**

- Modify: `js/nutrition-program.js`, `css/style.css`
- Test: `tests/nutrition.spec.js` (`test.describe("pesées")`)

**Interfaces:**

- Consumes : `LuxaNutrition.addWeighIn`, `load().weighIns` ; `LuxaNutritionScience.targets` (champ `adjustment`).

Rendu dans `[data-nutrition-weigh]` :

- Titre « Ma pesée de la semaine ».
- Champ nombre « Mon poids aujourd'hui (kg) » (pas 0,1).
- Bouton « Enregistrer ma pesée ».
- Liste des 8 dernières pesées (date longue, kg), la plus récente en premier.
- Courbe : un SVG dessiné à la main, avec `role="img"` et `aria-label="Évolution de ton poids : de X kg à Y kg, cible Z kg"`, une ligne du poids et une ligne pointillée de la cible. Rien n'est tracé sous 2 pesées (message « La courbe apparaît dès ta deuxième pesée. »).
- Après l'enregistrement d'une pesée, le statut annonce :
  - « Pesée enregistrée. » ;
  - ou, si `adjustment` a changé par rapport à la valeur avant l'enregistrement, « Tes calories passent à <kcal> kcal : <raison>. ». Raisons : « ta perte de poids a ralenti », « tu perds trop vite », « ta prise de poids a ralenti », « tu prends trop vite », « tu t'éloignes de ton poids de maintien » ;
  - si `reached` devient vrai : « Cible atteinte ! ».
- Poids invalide : « Indique un poids entre 30 et 300 kg. »

- [ ] **Step 1 : tests qui échouent :**
  - Enregistrer 74,5 : il apparaît dans la liste, et la cible du jour est recalculée sur 74,5 kg.
  - Pesées pré-remplies (`seedStorage`) qui stagnent en sèche, avec un programme validé il y a 15 jours (via `luxa-fit-training-log-v1` pré-rempli avec `programs.nutrition.since = inDays(-15)`) : la cible affichée vaut base − 150. Une nouvelle pesée qui ne change pas le pas annonce seulement « Pesée enregistrée. ».
  - Saisir 12 : message d'erreur, rien n'est enregistré.
  - La courbe porte un `aria-label` qui contient la cible.

- [ ] **Step 2 : constater l'échec.** **Step 3 : implémenter.** **Step 4 : relancer.** **Step 5 : mettre en index.**

---

### Task 8: menu, pied de page et accueil membre

**Files:**

- Modify: les 12 pages `*.html` (y compris `404.html`, chemins absolus) :
  - lien `<a href="nutrition.html" data-requires-account="menu" data-no-teaser>Nutrition</a>` dans la `.nav`, entre Hybride et Dashboard ;
  - même lien dans la colonne « Mes programmes » du pied de page.
- Modify: `js/member-home.js`
  - Ajouter `{ key: "nutrition", name: "Nutrition", page: "nutrition.html", goal: null, text: "Plan alimentaire" }` à `PROGRAMS`.
  - Dans `programCard`, une branche dédiée à `nutrition` :
    - « Semaine N » depuis `since` ;
    - ligne « <kcal> kcal aujourd'hui », ou « — » avec le lien Dashboard si `targets` vaut `null` ;
    - ligne « Dernière pesée : <kg> kg », ou « — » ;
    - bouton « Voir mon menu du jour » → `nutrition.html#programme` ;
    - pas de séances ni de verdict.
  - Recalcul aussi sur `luxafit:nutritionchange`.
- Modify: `index.html` : charger `nutrition-data.js` et `nutrition-science.js` (déjà fait aux Tâches 1–2 : à vérifier).
- Test: `tests/universes.spec.js` (« Nutrition » dans la liste du menu membre), `tests/member-home.spec.js`

- [ ] **Step 1 : tests qui échouent :**
  - Le menu membre contient « Nutrition » → `nutrition.html`. Le menu visiteur ne le contient pas.
  - Accueil membre avec un programme nutrition validé, `SAMPLE_PROFILE` et une pesée de 74 kg : la carte « Nutrition » affiche « Semaine 1 », une ligne en kcal, « Dernière pesée : 74 kg » et le lien « Voir mon menu du jour ».
  - Sans programme : « Choisis ton programme » liste 6 cartes, dont Nutrition.

- [ ] **Step 2 : constater l'échec.** **Step 3 : implémenter.** **Step 4 : relancer** `tests/universes.spec.js tests/member-home.spec.js tests/navigation.spec.js` (chromium, mobile-chrome). **Step 5 : mettre en index.**

---

### Task 9: documentation et vérification complète

**Files:**

- Modify: `CLAUDE.md`
  - Globales `LuxaNutrition`, `LuxaNutritionScience`, `LuxaMeals`.
  - Événement `luxafit:nutritionchange`.
  - Clé `luxa-fit-nutrition-v1` dans le tableau localStorage.
  - Table `nutrition` (migration `20261209000000_nutrition.sql`, **à exécuter par le propriétaire**).
  - Six programmes : Nutrition suit le gabarit, sans séances ni « Valider ma séance ».
  - `nutrition.html` retiré des « pages auteur » à encart.
  - `nutrition.spec.js` dans la liste des tests.
  - Photos `assets/plats/<id>.webp`.
- Modify: `README.md`
  - Règles de calcul (reprises de la Tâche 2).
  - Liste des photos attendues : une ligne par plat, `assets/plats/<id>.webp`, avec le nom du plat. Générer la liste depuis `LuxaMeals.DISHES` avec un petit script Node lancé une fois, sans l'ajouter au dépôt.
  - Format conseillé : webp, 800 × 600.

- [ ] **Step 1 :** rédiger la documentation.
- [ ] **Step 2 :** `npm run lint` et `npm run format:check`. Expected: aucun problème.
- [ ] **Step 3 :** `npx playwright test --workers=4`. Expected: tous les tests passent sur les 5 projets.
- [ ] **Step 4 : mettre en index** `CLAUDE.md README.md`, ainsi que les fichiers de spec et de plan.
