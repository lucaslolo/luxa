# Programme Hybride — plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ajouter un 5ᵉ programme « Hybride » (course le matin + salle le soir, jusqu'à une course HYROX datée), avec son objectif au Dashboard.

**Architecture:** Nouveau type d'objectif `hybrid` dans `LuxaGoals`, nouveau programme `hybrid` dans `LuxaTrainingLog`, nouvelle page `hybride.html` et générateur `js/hybrid-program.js` (script classique en IIFE, sans global exposé) qui réutilise `LuxaProgramLock`, `LuxaSessionTracker`, `LuxaProgramWeekPicker`, `LuxaTrainingScience`.

**Tech Stack:** HTML/CSS/JS classiques sans build ; tests Playwright (`tests/`).

**Spec:** `docs/superpowers/specs/2026-12-08-programme-hybride-design.md`

## Global Constraints

- Pas de framework, pas de build, pas de nouvelle dépendance ; JS navigateur en scripts classiques (IIFE), pas d'`import`/`export`.
- Données affichées uniquement via `textContent` / `createElement` ; jamais d'`innerHTML` avec une donnée.
- Toute lecture localStorage dans `try/catch` + `normalize…` ; aucune valeur par défaut inventée quand une donnée manque.
- Textes en français, accessibles (labels, `aria-live` pour les statuts, clavier, `prefers-reduced-motion`).
- Aucune migration Supabase, `account.js` inchangé.
- Pas de `prettier --write` sur `*.html`, `css/`, `js/`.
- **Aucun commit ni push** sans l'accord explicite du propriétaire : les étapes « Commit » sont remplacées par « Point d'arrêt : `git status` propre à relire ».
- Avant de rendre la main : `npm run check` passe.
- Identifiants : programme et objectif `"hybrid"` ; page `hybride.html` ; contexte d'accès `data-requires-account="hybride"` ; libellé « Hybride ».

## Review Focus

1. Date de course qui n'est pas un samedi : la dernière séance porte la date réelle (« Jour de course · <date> »). → test Task 4.
2. Date à 7–20 jours (plan de 3 semaines) : pas de semaine allégée, semaine 2 = simulation, semaine 3 = affûtage. → test Task 4.
3. Chrono HYROX absent mais 5 km / 10 km / SBD présents : pas de plan, étape « à faire » dans la liste, statut explicite. → test Task 4.
4. Déconnexion (`storage` avec `key: null`) pendant que le plan est affiché : le plan disparaît sans erreur. → test Task 4.
5. Objectif Hybride au Dashboard alors que le programme est validé : formulaire masqué, lien vers `hybride.html#programme`. → test Task 2.

---

### Task 1: Données — programme et objectif `hybrid`

**Files:**

- Modify: `js/training-log.js` (`PROGRAMS`, `recentOneRepMax`)
- Modify: `js/training-goals.js` (`KINDS`, `normalizeGoal`, `loadAll`, `save`, nouvelle `assessHybrid`, `assess`)
- Test: `tests/hybrid.spec.js` (nouveau)

**Interfaces:**

- Produces: `LuxaTrainingLog.PROGRAMS` contient `"hybrid"`. `LuxaGoals.save("hybrid", { date, hyroxTime, distance, runTime })` → `{ date, start, hyroxTime, distance, runTime }`. `LuxaGoals.assess("hybrid", goal, records)` → `{ kind: "hybrid", verdict, label, hyrox, running, messages }` ou `null` si `assessHyrox` ou `assessRunning` renvoie `null`. `hyrox` et `running` sont les objets renvoyés par les deux analyses existantes ; `verdict` = le plus prudent (`worst`).

- [ ] **Step 1: Écrire les tests (page `/dashboard.html`, `supabaseMode: "member"`, via `page.evaluate`)**
  - `objectif hybride : enregistré et relu` : `save("hybrid", { date: inDays(56), hyroxTime: 4800, distance: 10, runTime: 2700 })` puis `load("hybrid")` a ces valeurs et `start === today()`.
  - `objectif hybride : valeurs invalides refusées` : `hyroxTime: 2000` → `save` lève une erreur ; `distance: 21` → erreur ; `runTime` donnant 2:00/km → erreur.
  - `objectif hybride : même cible garde le départ` : 2ᵉ `save` identique → `start` inchangé.
  - `analyse hybride : verdict le plus prudent` : records `{ fiveKm: "22:30", tenKm: "47:15", hyrox: "1:25:00" }`, objectif HYROX 1:24:00 (réaliste) + 10 km en 38:00 (irréaliste) à 56 jours → `verdict === "irrealiste"`, `messages.length >= 2`.
  - `analyse hybride : sans chrono HYROX → null`.
  - `journal : une séance hybrid est conservée` : `LuxaTrainingLog.record({ program: "hybrid", plan: "p", week: 0, day: 13, title: "t", items: [{ key: "k", label: "l", kind: "check", target: {} }] })` puis `list("hybrid").length === 1`.
- [ ] **Step 2: Lancer** `npx playwright test tests/hybrid.spec.js --project=chromium` → échecs (« Type d'objectif inconnu », programme inconnu).
- [ ] **Step 3: Implémenter.** `normalizeGoal("hybrid")` : `hyroxTime` entier 2700–14400, `distance` ∈ {5, 10}, `runTime` entier avec allure 150–900 s/km. `save` : `sameTarget` compare date, `hyroxTime`, `distance`, `runTime`. `loadAll` : `empty` contient `hybrid: null`. `recentOneRepMax` parcourt `["sbd", "hyrox", "hybrid"]`.
- [ ] **Step 4: Relancer** → tous verts ; `npx playwright test tests/coaching.spec.js tests/programs.spec.js --project=chromium` toujours verts.
- [ ] **Step 5: Point d'arrêt.**

### Task 2: Dashboard — carte « Objectif Hybride »

**Files:**

- Modify: `dashboard.html` (nouvelle `article.coach-card` après la carte HYROX)
- Modify: `js/goals-dashboard.js`
- Test: `tests/coaching.spec.js`

**Interfaces:**

- Consumes: Task 1.
- Produces: `[data-goal-card="hybrid"]` contenant `form[data-goal-form="hybrid"]` aux champs nommés `hyroxTime` (`data-duration="hms"`), `distance` (select 10 / 5, 10 par défaut), `runTime` (`data-duration="auto"`), `date` ; lien « Ouvrir mon programme Hybride » → `hybride.html#programme`. `data-carousel-short="Hybride"`, `data-carousel-label="Objectif Hybride"`.

- [ ] **Step 1: Tests**
  - `Dashboard : objectif Hybride enregistré avec verdict` : performances seedées, remplir les champs (labels « Temps HYROX visé », « Distance », « Chrono course visé », « Date de la course »), Enregistrer → statut `success`, la carte contient un `.goal-badge` et deux barres de progression (`progress` × 2, libellés « HYROX » et « 10 km »).
  - `Dashboard : objectif Hybride verrouillé quand le programme est validé` (Review Focus 5) : journal seedé avec `programs: { hybrid: { since: inDays(0), settings: {} } }` → formulaire caché, lien `page Hybride` → `hybride.html#programme`.
- [ ] **Step 2: Lancer** `npx playwright test tests/coaching.spec.js --project=chromium` → échec (carte absente).
- [ ] **Step 3: Implémenter.** Remplacer les trois listes `["sbd", "running", "hyrox"]` par une constante `KINDS = ["sbd", "running", "hyrox", "hybrid"]`. `PROGRAM_LABELS.hybrid = "Hybride"`, `PROGRAM_PAGES.hybrid = "hybride.html#programme"`. `fillForm`, `readForm` (mêmes messages d'erreur que HYROX et course pour chaque champ), `renderReport` (deux `progressRow` à partir de `assessment.hyrox` et `assessment.running`, `schedule` avec min 3). La répartition des statistiques affiche « Hybride » via `PROGRAM_LABELS`.
- [ ] **Step 4: Relancer** → vert, puis `--project=mobile-safari` sur ce fichier (carrousel des cartes).
- [ ] **Step 5: Point d'arrêt.**

### Task 3: Page `hybride.html` et intégration au site

**Files:**

- Create: `hybride.html` (squelette de `hyrox.html` : en-tête, hero, section `#programme` `data-requires-account="hybride"`, pied de page ; sans la section d'analyse des temps)
- Modify: les 11 autres pages `*.html` (lien `Hybride` après `HYROX` dans `.nav` et dans la liste des programmes du pied de page ; `404.html` en `/hybride.html`)
- Modify: `index.html` (5ᵉ `.program-card`, `aria-label="Les cinq programmes"`), `training.html` (lien `sport-program`), `compte.html` (lien de la liste des programmes), `js/account-gate.js` (`CONTEXTS.hybride`, `PROGRAMS`), `js/athlete-profile.js` (liste de liens l. ~387), `sitemap.xml` (`/hybride`)
- Test: `tests/fixtures.js` (`PAGES`), `tests/access.spec.js`, `tests/responsive.spec.js`

**Interfaces:**

- Produces (markup consommé par Task 4) dans `#programme` : `[data-profile-notice][data-profile-context="hybride"]`, `[data-program-checklist]`, `[data-program-questionnaire]` contenant `select[data-hybrid-division]` (Open/Pro, label « Division »), `select[data-hybrid-gender]` (Homme/Femme, label « Catégorie »), `input[data-hybrid-hyrox-time]` (`data-duration="hms"`, label « Temps HYROX visé »), `select[data-hybrid-distance]` (label « Distance course »), `input[data-hybrid-run-time]` (`data-duration="auto"`, label « Chrono course visé »), `input[type=date][data-hybrid-date]` (label « Date de la course »), `button[data-hybrid-validate]` « Valider mon programme Hybride » ; `[data-program-lock]`, `p[data-hybrid-status][role=status][aria-live=polite]`, `#hybrid-program-results[aria-live=polite]`, puis une note de sécurité (volume très élevé, sommeil et alimentation, alléger si fatigue ou douleur). `<title>` contenant « Programme Hybride », canonical et `og:url` `https://luxa.lucaslolo1312.workers.dev/hybride`.
- Ordre des scripts : celui de `hyrox.html`, sans `hyrox-dashboard.js`, `js/hybrid-program.js` à la place de `js/hyrox-program.js` (le fichier est créé en Task 4 ; dans cette tâche, ne pas encore ajouter la balise).

- [ ] **Step 1: Tests** : ajouter `{ path: "/hybride.html", title: /Programme Hybride/ }` à `PAGES` ; dans `access.spec.js`, ajouter `["/hybride.html", /Ton programme Hybride/]` à la liste des vitrines ; dans `responsive.spec.js`, un test `realFonts: true` : sur `/index.html` en 1280 px, aucun lien de `.nav` ne déborde du header (`scrollWidth <= clientWidth`), et en mobile le lien « → Hybride » est visible dans le menu ouvert.
- [ ] **Step 2: Lancer** `npx playwright test tests/navigation.spec.js tests/access.spec.js tests/responsive.spec.js` → échecs (404).
- [ ] **Step 3: Implémenter** la page et les liens. Texte du hero et de la vitrine (`CONTEXTS.hybride.title = ["Ton programme Hybride,", "le plus exigeant."]`) au choix du constructeur, en français, casse de phrase.
- [ ] **Step 4: Relancer** les trois fichiers sur tous les projets → verts. Si le menu desktop déborde, resserrer l'espacement de `.nav` dans `css/style.css` (règle existante, pas de nouvelle feuille).
- [ ] **Step 5: Point d'arrêt.**

### Task 4: Générateur `js/hybrid-program.js`

**Files:**

- Create: `js/hybrid-program.js`
- Modify: `js/session-tracker.js` (`carousel`)
- Modify: `hybride.html` (balise `<script src="js/hybrid-program.js">`)
- Modify: `eslint.config.js` seulement si un nouveau global est lu (aucun n'est exposé)
- Test: `tests/hybrid.spec.js`, `tests/programs.spec.js` (tableau `CASES`)

**Interfaces:**

- Consumes: Tasks 1 et 3 ; `LuxaProgramLock.bind`, `LuxaSessionTracker.create/carousel/strengthNote`, `LuxaProgramWeekPicker.enhance`, `LuxaTrainingScience.vdot/paces/predict`, `LuxaGoals.currentRunTime/schedule/assess/save/load/clear`, `luxaFitPerformance.getPerformance`, `luxaHyroxRaceData.analyze`, `LuxaAthleteProfile.load/flags`.
- Produces: séances du journal `program: "hybrid"`, `plan: schedule.plan`, `week`, `day = 2 × indexDuJour + (0 matin | 1 soir)`. Clés d'items : `hybrid-vma`, `hybrid-threshold`, `hybrid-race-pace`, `hybrid-long-easy`, `hybrid-recovery-easy`, `hybrid-tuesday-easy` (la sortie longue et les footings finissent par `-easy` pour être ignorés par `speedAdjustment`), `squat`, `bench`, `deadlift`, `station-<clé>`, `hybrid-rounds`, `hybrid-simulation`, `hybrid-mobility`, `hybrid-race`.
- `LuxaSessionTracker.carousel` : un jour est `data-carousel-done="true"` quand **tous** ses `.session-tracker` sont `is-logged` ; il démarre sur le jour qui contient un tracker `data-just-saved`. Les autres programmes (un tracker par jour) gardent leur comportement.

**Règles à coder (spec, section « Le programme ») :**

- Liste de prérequis (`checklist`) : chronos 5 et 10 km, 1RM squat / développé / soulevé, chrono HYROX (obligatoires, liens vers `dashboard.html#saisie` / `#sbd`) ; profil (optionnel). L'étape « Aucun programme Course ou HYROX en cours » est ajoutée en Task 5.
- Modèle de semaines : `planTemplates(count)` identique à celui de `hyrox-program.js` (copie commentée, avec `STATIONS` et `RACE_WEIGHTS` copiés et commentés « même source que hyrox-program.js »). Clés de semaine : `build` (index 0–2, 4–5), `deload` (3), `simulation` (6), `taper` (7).
- Progression dans une fourchette spec : `step = min(1, buildIndex / max(1, buildWeeks - 1))`, où `buildIndex` compte les semaines de charge écoulées. Valeur = `round(min + (max - min) × step)`. Fourchettes : VMA 5→8 × 1000 m ; seuil 3→5 × 2 km ; allure HYROX 5→8 × 1 km ; tours hybrides 5→8 ; footing du mardi 45→65 min ; footing du jeudi 40→55 min ; sortie longue 70→100 min ; squat 72,5→85 % ; soulevé de terre 70→82,5 %.
- Allégée : volumes × 0,6 (arrondis), lundi matin = footing + accélérations, charges −10 points. Simulation : vendredi soir = `8 × (1 km + station)` à allure HYROX (item `rounds`, cible 8), sortie longue × 0,7. Affûtage : lundi à jeudi × 0,5, vendredi activation 20 min, samedi « Jour de course », ou la date réelle de `goal.date` si ce n'est pas un samedi (Review Focus 1) ; dimanche absent.
- Allures : VDOT actuel = `vdot(meters, currentRunTime(distance).seconds)`, + 1 point toutes les 3 semaines, plafonné au VDOT de l'objectif ; allure HYROX = `max(threshold, (planTarget × 0,5) / 8)`, où `planTarget = assessment.hyrox.planTarget`. Facteur `Log.speedAdjustment("hybrid")` appliqué à partir de `schedule.current`.
- Charges : `round(1RM × factor × pct / 100 / 2,5) × 2,5`, `rir: 2`, `factor = Log.strengthAdjustment("hybrid", key).factor` ; profil `conservative` → pct plafonné à 70. Sleds au poids de course + 15 % en semaine de charge ; poids issus de `RACE_WEIGHTS[`${division}-${gender === "femme" ? "women" : "men"}`]`.
- Stations : temps cible = répartition de `planTarget` comme `targetSplits` de HYROX (copie minimale), × `Log.timeAdjustment("hybrid", "station-<clé>").factor` ; lacunes = 2 premiers écarts de `luxaHyroxRaceData.analyze()` s'il y a des splits, sinon `["wallBalls", "sledPush"]`. Tours : `Log.roundsCap("hybrid", "hybrid-rounds")` plafonne comme HYROX.
- Rendu : bandeau d'en-tête (objectif, semaines, VDOT, allures de départ), bandeau de faisabilité (`goal-feasibility`, comme `running-program.js`), puis `.sbd-week-grid` → une carte par semaine (`is-current`, `is-deload` pour allégée et affûtage) → `.custom-session-list` → par jour une `section.custom-session` avec `h5` « Jour N · Lundi » et deux sous-blocs (`h6` « Matin · … » / « Soir · … », intro, tableau « Exercice / Volume / Intensité / Récupération », `Tracker.create`). Titre journal : `Hybride · semaine S · jour N · matin|soir`.
- Validation : `Goals.save("hybrid", …)` (erreurs affichées dans `[data-hybrid-status]`), puis `Log.activate("hybrid", { division, gender })`, `lock.render()`, rendu, `lock.reveal()`. `onAbandon` : `Goals.clear("hybrid")`, masquer le plan. Réécoute : `luxafit:trainingchange`, `luxafit:performancechange`, `luxafit:profilechange`, `storage` (clés goals, log, performance, `null`).

- [ ] **Step 1: Tests** (`tests/hybrid.spec.js`, performances `{ bench: 100, squat: 140, deadlift: 180, fiveKm: "22:30", tenKm: "47:15", hyrox: "1:25:00" }`, helper `validateHybrid(page, { days })` qui remplit le questionnaire avec `selectDuration` et une date à `inDays(days)` puis clique « Valider mon programme Hybride »)
  - `génère le plan : deux séances par jour` : `days = 70` → `#hybrid-program-results` visible, la semaine en cours contient 6 sections de jour, la première contient « Matin » et « Soir » et 2 boutons/summary « Valider ma séance ».
  - `valider la séance du soir adapte la suite` : dans la semaine 1, jour 1, soir : décocher le squat, saisir 2 répétitions, Enregistrer → journal contient une séance `day === 1` ; la charge de squat affichée en semaine 2 est inférieure à celle d'avant.
  - `allures : la VMA est plus rapide que le seuil` : lire les allures du tableau de la semaine 1 (lundi matin et mercredi matin) et comparer.
  - `plan de 3 semaines` (Review Focus 2) : `days = 14` → 3 cartes, aucune « Semaine allégée », la 2ᵉ contient « Simulation », la 3ᵉ « Jour de course ».
  - `course un mardi` (Review Focus 1) : `days` choisi pour tomber un mardi → la dernière carte contient « Jour de course · » suivi de la date en français.
  - `sans chrono HYROX` (Review Focus 3) : performances sans `hyrox` → résultats cachés, la liste marque « chrono HYROX » à faire, statut contenant « chrono HYROX ».
  - `déconnexion` (Review Focus 4) : plan validé, puis `page.evaluate(() => { localStorage.clear(); window.dispatchEvent(new StorageEvent("storage", { key: null })); })` → résultats cachés, aucune erreur.
  - Mobile (`mobile-chrome`) : le carrousel a des pastilles J1…J6 ; après validation des 2 séances du J1, la pastille J1 est cochée.
  - Dans `programs.spec.js`, ajouter un cas `{ name: "Hybride", path: "/hybride.html", program: "hybrid", results: "#hybrid-program-results", validate: validateHybrid }` au tableau `CASES`.
- [ ] **Step 2: Lancer** `npx playwright test tests/hybrid.spec.js --project=chromium` → échecs.
- [ ] **Step 3: Implémenter** `carousel` puis `js/hybrid-program.js`, et ajouter la balise script.
- [ ] **Step 4: Relancer** `tests/hybrid.spec.js`, `tests/programs.spec.js` sur tous les projets → verts ; vérifier à 320 px que les tableaux passent en lignes « libellé / valeur ».
- [ ] **Step 5: Point d'arrêt.**

### Task 5: Exclusivité Hybride ↔ Course / HYROX

**Files:**

- Modify: `js/hybrid-program.js`, `js/running-program.js`, `js/hyrox-program.js`
- Test: `tests/hybrid.spec.js`

**Interfaces:**

- Consumes: `LuxaTrainingLog.activeProgram(program)`.
- Produces: dans chaque page, une étape de checklist obligatoire (Hybride : « Aucun programme Course ou HYROX en cours », lien vers la page active, action « Abandonner ce programme » ; Course et HYROX : « Aucun programme Hybride en cours », lien `hybride.html#programme`), et un refus à la validation : statut `error` « Le programme Hybride remplace les programmes Course et HYROX : abandonne d'abord <nom>. » (texte miroir sur Course / HYROX).

- [ ] **Step 1: Tests** : `refusé si Course est actif` (journal seedé `programs.running`) → validation Hybride refusée, statut `error`, aucune entrée `programs.hybrid` ; `Course refusée si Hybride est actif` ; `HYROX refusé si Hybride est actif`.
- [ ] **Step 2: Lancer** → échecs.
- [ ] **Step 3: Implémenter** (garde en tête du gestionnaire de validation de chaque page, avant tout `Goals.save`).
- [ ] **Step 4: Relancer** `tests/hybrid.spec.js tests/programs.spec.js tests/coaching.spec.js` → verts.
- [ ] **Step 5: Point d'arrêt.**

### Task 6: Documentation et vérification finale

**Files:**

- Modify: `CLAUDE.md` (12 pages, 5 programmes, contexte `hybride`, programme `hybrid` dans le journal, objectif `hybrid`, liste des fichiers de test avec `hybrid`), `README.md` (règles métier du programme Hybride : semaine type, progression, allures, exclusivité)

- [ ] **Step 1:** Mettre à jour les deux documents.
- [ ] **Step 2:** `npm run check` → lint, format:check et tous les tests verts.
- [ ] **Step 3:** `npm run serve`, ouvrir `/hybride.html` en 375 px et en desktop avec un compte factice (`supabaseMode` n'existe qu'en test : vérifier via les captures Playwright si nécessaire).
- [ ] **Step 4: Point d'arrêt final** : résumé des fichiers modifiés au propriétaire, qui décide du commit.
