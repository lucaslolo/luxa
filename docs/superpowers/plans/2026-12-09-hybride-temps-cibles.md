# Hybride calé sur les temps cibles — plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Le programme Hybride vise les temps cibles (montée linéaire depuis le niveau actuel), avertit par une pop-up rouge animée quand l'objectif est peu réaliste, donne un verdict à chaque séance et propose d'adapter le programme quand l'écart devient trop grand.

**Architecture:** Fonctions de données dans `js/training-log.js` (réglages du programme, verdict de séance, détection d'écart) ; progression, pop-up et encadré « trop dur » dans `js/hybrid-program.js` ; verdict affiché par `js/session-tracker.js` sur option ; styles dans `css/style.css`.

**Tech Stack:** HTML/CSS/JS classiques sans build ; Playwright.

**Spec:** `docs/superpowers/specs/2026-12-09-hybride-temps-cibles-design.md`

## Global Constraints

- Scripts classiques (IIFE), pas d'`import`/`export` ; DOM via `textContent` / `createElement`, jamais d'`innerHTML` avec une donnée.
- Lecture localStorage en `try/catch` + normalisation ; aucune valeur par défaut inventée.
- Français, accessible : labels, `aria-live` pour les statuts, clavier, `prefers-reduced-motion` respecté (aucun mouvement ni pulsation).
- Pas de nouvelle feuille CSS ; pas de `prettier --write` sur `*.html`, `css/`, `js/`.
- Programmes Course, HYROX, Physique, SBD et Dashboard : comportement inchangé.
- **Aucun commit** sans accord du propriétaire ; `npm run check` doit passer à la fin.
- Données de test communes : records `{ bench: 100, squat: 140, deadlift: 180, fiveKm: "22:30", tenKm: "47:15", hyrox: "1:25:00" }` ; objectif irréaliste = HYROX 1:10:00 + 10 km 38:00 ; objectif réaliste = HYROX 1:24:00 + 10 km 46:30 ; `validateHybrid(page, { days, … })` de `tests/fixtures.js` (à étendre si besoin pour choisir les temps).

## Review Focus

1. Objectif déjà atteint (cible plus lente que l'actuel) : le plan garde le niveau actuel, ne ralentit pas. → test Task 2.
2. Plan de 3 semaines (dernière semaine de charge = semaine 1) : `p = 1` partout, pas de division par zéro. → test Task 2.
3. Recharger la page après avoir fermé la pop-up : elle ne réapparaît pas dans la même session ; elle réapparaît après validation d'un nouveau programme. → test Task 2.
4. « Garder mes temps cibles » puis une seule nouvelle séance ratée : l'encadré ne revient pas ; après 2 nouvelles séances validées dont l'écart reste trop grand, il revient. → test Task 4.
5. Déconnexion (`storage` `key: null`) avec la pop-up ouverte : elle se ferme sans erreur. → test Task 2.

---

### Task 1: Données — réglages, verdict de séance, écart

**Files:** Modify `js/training-log.js` ; Test `tests/hybrid.spec.js` (nouveau `describe`, `page.evaluate` sur `/dashboard.html`, mode `member`).

**Interfaces (Produces):**

- `LuxaTrainingLog.updateSettings(program: string, settings: object): object | null` — fusionne `settings` dans les réglages du programme actif (même normalisation que `activate`, max 12 clés simples), **ne change pas** `since` ni `starts`, émet `luxafit:trainingchange` `{ program }` ; `null` si le programme n'est pas actif.
- `LuxaTrainingLog.sessionVerdict(session): "reussie" | "partielle" | "ratee"` — sur `session.items` : tous `done` → `reussie` ; `done ≥ moitié` (arrondi supérieur) → `partielle` ; sinon `ratee`.
- `LuxaTrainingLog.struggle(program: string, plan: string, sinceCount = 0): { tooHard: boolean, ratio: number | null, failed: number, considered: number, total: number }` — séances du plan triées par date ; **considérées** = les 3 dernières dont au moins un item n'a pas une clé finissant par `-easy` et n'est pas `kind: "check"` ; `failed` = nombre de `ratee` parmi elles ; `ratio` = moyenne `actual.speed / target.speed` (ou 1 si `done` sans vitesse) des items `run` non `-easy` de ces séances, `null` si aucun ; `tooHard = considered === 3 && (failed >= 2 || (ratio !== null && ratio < 0.95)) && total - sinceCount >= 2` où `total` = nombre total de séances validées du plan.

- [ ] **Step 1: Tests** — `updateSettings garde since` ; `updateSettings sans programme actif → null` ; `sessionVerdict` sur 3/3, 2/3, 1/3 items atteints → `reussie`, `partielle`, `ratee` ; `struggle` : 3 séances de course ratées (vitesse 10 vs cible 12) → `tooHard` vrai, `ratio ≈ 0.833` ; 3 séances réussies → faux ; 2 séances seulement → faux ; footings `-easy` ignorés ; `sinceCount = total - 1` → faux.
- [ ] **Step 2:** `npx playwright test tests/hybrid.spec.js --project=chromium -g "données"` → échecs.
- [ ] **Step 3:** Implémenter et exporter les trois fonctions.
- [ ] **Step 4:** Relancer → vert ; `tests/coaching.spec.js` chromium vert.

### Task 2: Progression vers les cibles + pop-up rouge animée

**Files:** Modify `js/hybrid-program.js`, `css/style.css` ; Test `tests/hybrid.spec.js`.

**Interfaces:** Consumes Task 1 (rien d'obligatoire). Produces : `progress(weekIndex): number` (0→1) et les valeurs `targets = { hyroxTime, vdot }` utilisées par la semaine ; la fonction de rendu accepte une cible HYROX et un VDOT final substituables (Task 4 les remplace en mode adapté).

- [ ] **Step 1: Tests**
  - `cible irréaliste : semaine 1 au niveau actuel, dernière semaine de charge à la cible` : allure VMA S1 = `Science.paces(vdotNow).interval` (± 1 s), allure VMA de la dernière semaine de charge = `paces(vdotGoal).interval` (± 1 s) — valeurs calculées dans le test via `page.evaluate` sur `LuxaTrainingScience`.
  - `simulation au temps visé` : la carte Simulation affiche `1:10:00` ; aucun texte « plan 1: ».
  - `progression monotone` : l'allure VMA ne ralentit jamais d'une semaine de charge à la suivante.
  - `cible déjà atteinte` (Review Focus 1) : HYROX visé 1:30:00 et 10 km 50:00 → allures identiques au niveau actuel sur toutes les semaines de charge.
  - `plan de 3 semaines` (Review Focus 2) : pas d'erreur, semaine 1 à la cible.
  - `pop-up : objectif irréaliste` : après validation, `getByRole("dialog", { name: "Objectif très ambitieux" })` visible, contient « −» suivi de « s/km par semaine » et le gain HYROX par semaine ; le bouton « J'ai compris » a le focus ; Échap ferme ; l'encadré rouge du plan contient le même titre.
  - `pop-up : une fois par session` (Review Focus 3) : fermer, recharger → pas de dialogue ; encadré toujours là.
  - `pop-up : objectif réaliste` → aucun dialogue ni encadré.
  - `pop-up : mouvement réduit` : `page.emulateMedia({ reducedMotion: "reduce" })` → l'animation calculée de la carte est `none` (ou durée 0).
  - `pop-up : déconnexion` (Review Focus 5) : dialogue ouvert, `storage` `key: null` → dialogue fermé, aucune erreur.
  - Ajuster les tests existants qui supposaient « +1 VDOT / 3 semaines » ou la mention « plan » (le test du bornage par le seuil reste valable : l'allure HYROX n'est jamais plus rapide que le seuil de la semaine).
- [ ] **Step 2:** Lancer → échecs.
- [ ] **Step 3: Implémenter.**
  - `lastLoad` = index de la dernière semaine dont le gabarit n'est ni simulation ni affûtage ; `progress(w) = lastLoad <= 0 ? 1 : Math.min(1, w / lastLoad)`, et `1` pour simulation et affûtage.
  - VDOT(w) = `vdotNow + Math.max(0, vdotGoal - vdotNow) * progress(w)`. HYROX(w) = `current - Math.max(0, current - goal.hyroxTime) * progress(w)`, `current` = chrono HYROX du Dashboard. `targetSplits` et l'allure HYROX (bornée au seuil de la semaine) calculés **par semaine**. Ne plus utiliser `assessment.hyrox.planTarget`.
  - Avertissement si `assessment.hyrox.verdict === "irrealiste" || assessment.running.verdict === "irrealiste"`. Chiffres : gain course en s/km par semaine = `(allure 10 km actuelle − allure 10 km cible) / lastLoad`, gain HYROX en s par semaine = `(current − objectif) / lastLoad` (formatés « −6 s/km », « −1 min 30 »). Date réaliste : `suggestedDate` la plus tardive des deux analyses, si présente.
  - `<dialog class="ambition-dialog" aria-labelledby=…>` créé en `createElement`, ouvert par `showModal()` à la validation (si irréaliste) et à l'affichage si `sessionStorage["luxa-hybride-warning-" + plan]` est absent ; la clé est posée à la fermeture. Sur `storage` `key: null` : `close()`.
  - Encadré `div.ambition-warning` (rouge, statique) en tête des résultats ; statut de validation complété d'une phrase « Objectif très ambitieux : la difficulté augmente nettement au fil des semaines. »
  - CSS : variables rouges locales (ex. `#ff4d4d`), `::backdrop` en fondu (200 ms), carte `@keyframes` montée + léger rebond (~450 ms), halo de l'icône `@keyframes` pulsation ×2 ; `@media (prefers-reduced-motion: reduce)` → `animation: none`. Mobile : carte pleine largeur avec marges, texte ≥ 16 px.
- [ ] **Step 4:** `tests/hybrid.spec.js` sur tous les projets + `npm run lint` → vert.

### Task 3: Verdict de chaque séance

**Files:** Modify `js/session-tracker.js`, `js/hybrid-program.js` ; Test `tests/hybrid.spec.js`.

**Interfaces:** Consumes `LuxaTrainingLog.sessionVerdict`. Produces : option `config.verdict: boolean` de `LuxaSessionTracker.create` (défaut `false` → autres programmes inchangés). Libellés : `reussie` → « Séance réussie », `partielle` → « Séance partielle », `ratee` → « Séance ratée ».

- [ ] **Step 1: Tests** : séance Hybride enregistrée avec tous les objectifs → le résumé contient « Séance réussie » et l'annonce `role=status` aussi ; avec un objectif sur deux décoché → « Séance partielle » ; aucun → « Séance ratée » ; une séance Course validée ne contient aucun de ces libellés.
- [ ] **Step 2:** Lancer → échecs.
- [ ] **Step 3:** Afficher le verdict dans `.session-tracker-state` (avec une classe `is-reussie|is-partielle|is-ratee` pour la couleur : lime / gris clair / rouge) et le préfixer à l'annonce ; passer `verdict: true` dans `hybrid-program.js`.
- [ ] **Step 4:** `tests/hybrid.spec.js`, `tests/programs.spec.js`, `tests/coaching.spec.js` chromium + mobile-safari → vert.

### Task 4: « Ça devient trop dur » — adapter ou garder

**Files:** Modify `js/hybrid-program.js`, `css/style.css`, `CLAUDE.md`, `README.md` ; Test `tests/hybrid.spec.js`.

**Interfaces:** Consumes `updateSettings`, `struggle` (Task 1), cibles substituables (Task 2). Réglages enregistrés : `mode` (`"cible"` par défaut | `"adapte"`), `adaptedFrom` (index de semaine, nombre), `adaptedHyrox` (secondes), `adaptedVdot` (nombre), `adaptedOn` (AAAA-MM-JJ), `keptAt` (nombre de séances au moment du refus).

- [ ] **Step 1: Tests**
  - `écart trop grand → encadré` : seed du journal avec 3 séances Hybride du plan, items `run` cible 12 km/h réalisés à 10 → `getByRole("region", { name: "Ça devient trop dur" })` (ou `group`) visible avec « 83 % » et les deux boutons.
  - `adapter` : clic « Adapter le programme » → réglages `mode: "adapte"` ; bandeau « Programme adapté le » contenant la cible HYROX adaptée et « au lieu de 1:10:00 » ; les semaines avant la semaine en cours inchangées (allure VMA S1 identique) ; l'objectif `luxa-fit-goals-v1` inchangé.
  - `revenir aux cibles` : clic « Revenir à mes temps cibles » → `mode: "cible"`, bandeau disparu, allures de nouveau vers 38:00.
  - `garder` (Review Focus 4) : clic « Garder mes temps cibles » → encadré disparu, `keptAt` = nombre de séances ; une nouvelle séance ratée → toujours absent ; une deuxième → réapparaît.
  - `pas d'écart` : 3 séances réussies → pas d'encadré.
- [ ] **Step 2:** Lancer → échecs.
- [ ] **Step 3: Implémenter.** Calculer `struggle("hybrid", plan, settings.keptAt || 0)` au rendu ; encadré `section` avec `aria-labelledby`, statut annoncé. « Adapter » : `adaptedFrom = schedule.current`, `adaptedHyrox = assessment.hyrox.planTarget` (projection), `adaptedVdot` = VDOT de la projection course (`Science.vdot(meters, assessment.running.projected)`), puis la progression des semaines `≥ adaptedFrom` va de la valeur de la semaine `adaptedFrom` vers ces cibles adaptées (même formule linéaire jusqu'à `lastLoad`) ; semaines antérieures inchangées. « Revenir » remet `mode: "cible"`. Ne jamais modifier l'objectif du Dashboard.
- [ ] **Step 4:** Documentation : `CLAUDE.md` (Hybride vise les temps cibles, pop-up, verdict de séance, encadré « trop dur », `updateSettings`/`sessionVerdict`/`struggle`) et `README.md` (règles métier).
- [ ] **Step 5:** `npm run check` → vert (lint, format, tous les tests).
