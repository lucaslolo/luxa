# CLAUDE.md — LUXA FIT

Site personnel de coaching sportif (musculation, force SBD, course, HYROX), en français, hébergé sur **Cloudflare Workers** (static assets) : `https://luxa.lucaslolo1312.workers.dev`.

Ce fichier décrit l'architecture réelle, les règles de développement et la méthode de travail à respecter pour intervenir sur LUXA FIT.

---

# MÉTHODE DE TRAVAIL — RÈGLES PRIORITAIRES

Ces règles s'appliquent à toutes les demandes de développement. Elles complètent les contraintes techniques détaillées dans ce fichier.

## 1. Comprendre avant de coder

**Ne pas supposer. Ne pas masquer les incertitudes. Identifier les risques avant d'agir.**

Avant toute implémentation :

- Reformuler brièvement le besoin et le résultat attendu.
- Examiner le code existant avant de proposer une modification.
- Identifier les fichiers, fonctions, événements et données concernés.
- Vérifier les dépendances entre les modules et l'ordre de chargement des scripts.
- Consulter les tests existants et les règles métier du `README.md` lorsqu'ils sont concernés.
- Identifier les éventuels effets de bord sur les autres pages et programmes.
- Signaler explicitement les hypothèses et les incertitudes.
- Si plusieurs interprétations sont possibles et changent sensiblement le résultat, demander une clarification avant de coder (exemples : changer la durée d'un plan déjà validé, le contenu des séances d'un programme ou une règle de calcul décrite dans le `README.md`).
- Si une solution plus simple existe, la privilégier et expliquer pourquoi.

Ne jamais inventer une architecture, une fonction, une globale ou un comportement sans avoir vérifié leur existence.

## 2. Simplicité avant tout

**Écrire le minimum de code nécessaire pour répondre au besoin.**

- Ne développer aucune fonctionnalité supplémentaire non demandée.
- Ne pas créer d'abstraction pour un seul usage sans justification.
- Ne pas ajouter de dépendance, framework ou outil sans accord.
- Ne pas rendre artificiellement le code configurable ou générique.
- Ne pas multiplier les fichiers, fonctions ou couches de logique inutilement.
- Réutiliser les fonctions et modules déjà présents.
- Respecter les conventions et le style du projet.

Avant de terminer, se demander :

« Un développeur senior considérerait-il cette solution comme inutilement complexe ? »

Si oui, simplifier.

## 3. Modifications chirurgicales

**Modifier uniquement ce qui est nécessaire.**

Lorsqu'un fichier existant doit être modifié :

- Conserver son organisation et ses conventions.
- Ne pas reformater intégralement un fichier pour une petite modification.
- Ne pas refactoriser les parties qui fonctionnent déjà.
- Ne pas modifier les commentaires, textes ou fonctionnalités sans rapport avec la demande.
- Ne pas supprimer du code existant simplement parce qu'il semble inutilisé.
- Supprimer uniquement les imports, variables et fonctions devenus inutiles à cause de la modification effectuée.
- Ne pas écraser une fonctionnalité existante pour en développer une nouvelle.

Chaque modification doit pouvoir être directement justifiée par la demande.

En cas de découverte d'un problème indépendant, le signaler sans le corriger automatiquement.

## 4. Travail guidé par des objectifs vérifiables

**Chaque demande doit avoir des critères de réussite précis.**

Avant une tâche comportant plusieurs modifications :

1. Identifier le résultat attendu.
2. Définir les fichiers concernés.
3. Définir les critères permettant de vérifier le fonctionnement.
4. Présenter un plan court, puis continuer sans attendre de réponse, sauf si le plan touche un point qui demande l'accord du propriétaire (§ 8).
5. Implémenter les modifications.
6. Exécuter les vérifications adaptées.
7. Corriger les éventuelles régressions.
8. Présenter un bilan précis.

Exemples :

- « Corriger un bug » : reproduire le problème, corriger et vérifier le comportement.
- « Ajouter une fonctionnalité » : vérifier le nouveau comportement et les fonctionnalités existantes.
- « Modifier le Dashboard » : vérifier les affichages membre, les données et le responsive.
- « Modifier un programme » : vérifier la génération, les séances, la validation et l'adaptation.
- « Modifier Supabase » : vérifier la migration, les droits et les politiques RLS sans toucher à la production sans autorisation.

Ne jamais déclarer une fonctionnalité terminée sans avoir effectué les vérifications possibles.

## 5. Protection de l'architecture LUXA FIT

Les contraintes techniques décrites dans les sections suivantes de ce fichier sont prioritaires pour toute modification du projet.

En particulier :

- Site statique sans framework ni étape de build.
- JavaScript navigateur en scripts classiques, sans modules ES.
- Communication entre modules selon les globales et événements existants.
- Une seule feuille CSS (`css/style.css`) : pas de nouvelle feuille sans raison forte.
- Respect strict de l'ordre des scripts.
- Données personnelles synchronisées selon l'architecture existante.
- Respect des univers visiteur et membre.
- Interface intégralement en français.
- Respect du responsive, de l'accessibilité et des préférences de réduction des animations.

Ne jamais contourner une contrainte technique pour obtenir un résultat plus rapidement.

## 6. Sécurité et protection des données

La sécurité et l'intégrité des données sont prioritaires sur la rapidité de développement.

- Ne jamais exposer de clé secrète, de jeton ou de mot de passe.
- Ne jamais désactiver ou assouplir les politiques RLS.
- Ne jamais envoyer de données personnelles ou de santé à un service tiers.
- Ne jamais effectuer de suppression, modification ou migration sur la base de production sans demande explicite.
- Ne jamais modifier les migrations déjà appliquées.
- Ne jamais modifier les permissions Supabase (rôles, `GRANT`, politiques) sans accord explicite du propriétaire, et après en avoir vérifié les conséquences.
- Ne jamais utiliser de données utilisateur avec `innerHTML`.
- Ne jamais supprimer des données locales ou distantes dans le cadre d'un nettoyage non demandé.

Le MCP Supabase reste en lecture seule.

Les tests ne doivent jamais contacter la véritable base Supabase.

## 7. Tests et vérifications

Après chaque modification, choisir les vérifications adaptées à son impact.

Ordre de préférence :

1. Test Playwright ciblé.
2. Vérification des pages et comportements concernés.
3. Vérification mobile et desktop si l'interface est touchée.
4. `npm run lint` si du JavaScript est modifié.
5. `npm run format:check` si le formatage est concerné.
6. Vérification complète avant de proposer un commit (voir ci-dessous).

Pendant le développement, ne pas lancer toute la suite de tests pour une modification triviale. En revanche, **tout commit**, même pour un changement trivial, exige la vérification complète : `npm run lint`, `npm run format:check`, `npm run test:unit`, puis les tests des 5 projets, **un projet à la fois** (`npx playwright test --project=<projet> --workers=2`). `npm run check` lance les 5 projets en même temps et peut saturer la mémoire de la machine de développement : il est équivalent mais à éviter ici.

Si un test échoue :

- Identifier si l'échec est lié à la modification.
- Corriger les régressions introduites.
- Ne pas modifier ou supprimer un test uniquement pour faire disparaître son échec.
- Un test peut être mis à jour lorsque le comportement attendu change à la demande du propriétaire : le bilan le signale et explique pourquoi.
- Signaler clairement tout problème préexistant ou toute vérification impossible.

Ne jamais annoncer que tous les tests passent si certains n'ont pas été exécutés.

## 8. Communication avec le propriétaire

Travailler de manière autonome sur les étapes techniques clairement définies.

Ne pas demander une validation à chaque petite décision sans conséquence.

En revanche, demander l'accord avant :

- Une modification importante de l'architecture.
- L'ajout d'une dépendance d'exécution.
- Une modification du schéma de données impliquant une décision métier (tables Supabase, mais aussi clés et formats du localStorage).
- Une migration ou une intervention sur la production.
- Une suppression de données.
- Une modification des règles de sécurité.
- Un déploiement.
- Un commit ou un push Git.

À la fin de chaque tâche, fournir un bilan comprenant :

- Ce qui a été modifié.
- Les fichiers concernés.
- Les éventuels choix techniques importants.
- Les tests réellement exécutés et leurs résultats.
- Les problèmes restants.
- Les actions qui nécessitent encore l'accord du propriétaire.

## 9. Git et livraison

- Ne jamais committer sans accord explicite.
- Ne jamais pousser sur GitHub sans accord explicite.
- Ne jamais déployer sur Cloudflare sans accord explicite.
- Ne jamais écraser des modifications locales non liées à la demande.
- Vérifier `git status` avant toute opération Git.
- `main` est la branche de référence stable, identique à la production : aucune modification ni aucun commit directement sur `main`.
- Une branche dédiée par lot, créée depuis le `main` à jour (`refonte/r-a-…`, `chore/…`, `fix/…`) ; on n'y mélange pas deux lots.
- Une PR par lot vers `main`. Avant de proposer la fusion : vérification complète (§ 7) réussie sur la branche, et CI verte.
- La fusion d'une PR est faite par le propriétaire, ou avec son accord explicite.
- Ne pas effectuer de reset, rebase destructif ou suppression de fichiers sans autorisation.

Le propriétaire garde le contrôle des livraisons.

---

# FIN DES RÈGLES GÉNÉRALES

Les sections suivantes décrivent l'architecture, les commandes, les données, les migrations, les tests et les contraintes propres à LUXA FIT. Elles doivent être conservées et respectées.

## Commandes

| Commande               | Rôle                                                                                                |
| ---------------------- | --------------------------------------------------------------------------------------------------- |
| `npm run serve`        | Serveur statique local sur `http://localhost:4173` (`scripts/serve.mjs`, sans dépendance)           |
| `npm test`             | Tests Playwright (lance le serveur tout seul)                                                       |
| `npm run test:unit`    | Tests unitaires des calculs (`node:test`, `tests/unit/*.unit.mjs`, sans navigateur ni serveur)      |
| `npm run test:ui`      | Tests en mode interactif                                                                            |
| `npm run lint`         | ESLint sur tout le JavaScript                                                                       |
| `npm run lint:fix`     | ESLint avec corrections automatiques sûres                                                          |
| `npm run format`       | Prettier : réécrit les fichiers formatables                                                         |
| `npm run format:check` | Prettier : vérifie sans rien modifier                                                               |
| `npm run check`        | `lint` + `format:check` + `test:unit` + `test` (5 projets en même temps ; voir § 7 avant un commit) |

Un test isolé : `npx playwright test tests/dashboard.spec.js --project=chromium`.

## Architecture

**Site 100 % statique, sans build ni framework.** Il n'y a ni bundler ni transpilation : chaque fichier est servi tel quel.

```
*.html                  14 pages (index, training, physique, force, course, hyrox, hybride, dashboard, compte, nutrition, mentalite, programmes, historique, 404)
css/style.css           feuille unique (thème sombre / lime, responsive)
js/*.js                 scripts navigateur classiques (pas de modules ES)
assets/                 images optimisées (webp) et icônes
supabase/migrations/    schéma SQL versionné (source de vérité de la base)
scripts/serve.mjs       serveur de développement (Node, ESM)
tests/                  tests Playwright de bout en bout
```

### HTML

- Chaque page charge ses scripts en fin de `<body>`, avec des `<script src>` classiques. **L'ordre compte** : les modules de données (`performance.js`, `athlete-profile.js`, `hyrox-race-data.js`) passent avant `supabase-config.js` → `account.js` → `account-gate.js` (toutes les pages) → `main.js`, puis viennent les scripts propres à la page.
- Dans le `<head>`, un petit script inline ajoute la classe `intro-seen` si l'intro a déjà été vue (clé `luxa-intro-seen` dans **sessionStorage**), et la classe `is-member` si l'appareil connaît un compte (`owner` dans `luxa-fit-sync-meta-v1`).
- Les balises `canonical`, `og:url`, `og:image`, le JSON-LD d'`index.html`, `robots.txt` et `sitemap.xml` utilisent l'URL de production, **sans `.html`** (`/compte`), car Cloudflare redirige `/compte.html` vers `/compte`. Si le domaine change, il faut les remplacer partout.
- `404.html` utilise des chemins absolus (`/css/…`, `/js/…`), car Cloudflare la sert pour n'importe quelle URL inconnue (`not_found_handling: "404-page"`). Toutes les autres pages utilisent des chemins relatifs.
- En-tête commun à toutes les pages : `.header`, `.nav`, `.header-account` (`[data-account-link]`), `.menu-toggle` (menu mobile). Deux menus dans `.nav` (refonte R-B) : celui du visiteur (`data-visitor-only` : Accueil, Entraînement, Nutrition, Mentalité ; « Entraînement » a une liste déroulante `.nav-group` des cinq programmes, ouverte au survol ou par son bouton, et toujours visible dans le menu mobile) et celui du membre (`data-requires-account="menu" data-no-teaser` : Mes programmes → `programmes.html`, Dashboard, Historique → `historique.html` ; le profil et le compte n'ont qu'un accès, le bouton de compte à droite), « Accueil » étant commun. La page courante est marquée par `main.js` (`aria-current="page"` ; sur une page de programme d'entraînement, « Entraînement » reçoit `aria-current="true"`, et « Mes programmes » sur une page de programme, Nutrition, Mentalité ou `training.html`).

### CSS

- Une seule feuille : `css/style.css`. Polices Google Fonts (Barlow Condensed, DM Sans).
- Pas de transition entre les pages (`@view-transition`) : elle fait planter WebKit (11 navigations sur 50 vers la même page, 0 sur 96 sans elle).
- Les animations d'apparition (`[data-reveal]`) sont désactivées si `prefers-reduced-motion` est actif.
- Pas de préprocesseur. On ne crée pas de nouvelle feuille sans raison forte.
- Carrousels mobiles (≤ 760 px) : attribut `data-mobile-carousel` (`mobile-carousels.js`, initialisé aussi sur le contenu ajouté plus tard). Options : `data-mobile-carousel-start` (élément de départ) et `data-mobile-carousel-chips` (pastilles nommées par `data-carousel-short`, `data-carousel-label` et `data-carousel-done` sur chaque élément). Une piste doit rester en `position: relative` pour contenir les éléments en position absolue, sinon la page déborde en mobile. Une piste `<ul>`/`<ol>` garde son rôle de liste (pas de `role="region"`). Si la piste a déjà un `display: grid` plus loin dans la feuille (`.rank-ladder`, `.lesson-grid`…), forcer `display: flex` dans la règle mobile.
- Mobile (iPhone) : `color-scheme: dark` sur `html` (sinon une liste déroulante claire affiche un texte blanc invisible), les `<button>` héritent de la police du site, et sur écran tactile les champs font au moins 16 px (en dessous, Safari zoome la page au toucher). Les tableaux de séances passent en lignes « libellé / valeur » sous 480 px.
- Gris de texte : `--text-soft` (texte) et `--muted` (aide, unités), jamais une nouvelle couleur en dur ; texte de 12 px au minimum.
- Pages du membre (lot D-1) : en-tête court, sans surtitre ni décor (`.detail-page-hero` avec `data-requires-account`, `.member-home-hero`, `.dashboard-hero`, `.programs-hero`, `.history-hero`, `.account-hero`). Le grand héros est réservé aux pages du visiteur.
- Titres de section : surtitre (`.eyebrow`) en casse de phrase, sans numéro « 0N — » ; seconde ligne du `h2` (`em`) en gris, le lime étant réservé au `h1` du hero, aux actions et aux données. Pas de marqueurs numérotés hors vraie séquence (les 3 étapes de `training.html`).
- **Identité « la semaine »** (lot D-3) : la course en bleu (`--run`), la salle en lime (`--gym`), le repos en gris (`--rest`) ; fonds `--bg`, `--panel`, `--panel-high`, arrondis `--radius` et `--radius-small`. `.week-board` (accueil visiteur : semaine type du programme HYROX, à tenir à jour avec `hybrid-program.js`), `.week-glyph` (pictogramme décoratif de 7 jours, `aria-hidden`) et `.week-strip` (vue de la semaine, construite par `LuxaProgramWeekPicker.enhance` entre le sélecteur et la grille, un bouton par jour ; masquée sous 761 px et à l'impression). Dans `.program-today`, fond lime : tout texte y est noir. Sur mobile, le carrousel `program-days` prend la hauteur du jour affiché.

### JavaScript

- Chaque fichier `js/*.js` est un **script classique**, le plus souvent dans une IIFE `(() => { … })()`. Pas d'`import`/`export` : ESLint les analyse en `sourceType: "script"`.
- Les modules communiquent par des **globales gelées** (`Object.freeze`) :
  - `window.luxaFitPerformance` (`performance.js`) : rangs et performances, source unique des seuils ; `saveRecord(clé, valeur)` enregistre un record accepté (kg ou secondes), daté dans le journal ; `getAmount(clé)` sa valeur en nombre. `getMemberRanks()` renvoie le rang du membre par système (`strength`, `running`, `hyrox`, au moins `bronze` ; `null` pour un système sans données, et `null` tout court sans records) et `getRankName(clé)` son nom
  - `window.LuxaAthleteProfile` (`athlete-profile.js`) : profil d'entraînement
  - `window.luxaHyroxRaceData` (`hyrox-race-data.js`) : splits HYROX, tous facultatifs (`null` tant qu'ils ne sont pas saisis ; le programme estime alors course et roxzone d'après le chrono du membre, marquées « * »)
  - `window.LuxaPhysiqueEngine` (`physique-engine.js`, chargé après `exercise-library.js` ; **encore chargé par aucune page**, premier utilisateur prévu : le programme Physique) : calculs purs, sans affichage, qui ne modifient jamais les objets reçus. `MUSCLES` (12 groupes : `chest`, `back`, `frontDelts`, `sideDelts`, `rearDelts`, `biceps`, `triceps`, `quads`, `hamstrings`, `glutes`, `calves`, `abs`) et `LABELS` (libellés français) ; `contribution(exercice)` (par série : 1 pour un muscle principal, 0,5 pour un secondaire ; `{}` pour équilibre, cardio et mobilité ; `null` si inconnu) ; `plannedVolume([{ items: [{ id, sets }] }])` et `loggedVolume(journal, { from, to })` renvoient `{ muscles: { <muscle>: { direct, indirect, total } }, unknown, invalid }` (+ `sessions` et `ignored` pour le journal) : `invalid` liste les données mal formées (`{ key, reason }`), jamais comptées ni corrigées ; `ignored` compte les séances écartées (date invalide, sans exercices, en double par `id`) ; une période invalide ou inversée lève une `RangeError`. Journal : seuls les items `strength` comptent ; objectif atteint = séries prévues, mode séance = séries cochées (`setReps` > 0), objectif manqué = séries prévues sauf 0 répétition, « Non fait » ou séance non effectuée = 0. `resolve(clé)` rattache les clés du journal à la bibliothèque (`squat` → `back-squat`, `acc-<nom>` de Force) ; les variantes libres (`…-variante`) sont signalées dans `unknown`. `from` inclus, `to` exclu ; une date `AAAA-MM-JJ` est lue à minuit **local**. Les muscles de chaque exercice sont dans `LuxaExercises.MUSCLES_BY_EXERCISE` (table séparée : elle ne change ni l'ordre ni le choix de `pick`). Règles et limites : `README.md`, « Volume par muscle ». **Musculation V2 (P-1, moteur d'analyse)** : `GROUPS` (11 groupes de l'évaluation, clés de `ASSESSED_MUSCLES`), `GROUP_LABELS`, `MAJOR_GROUPS` (6 grands groupes), `RANK_KEYS`, `PROFILE_PRIORITIES` (priorité du profil → groupes), `groupOf(muscle)` (portions d'épaule → `shoulders`) ; `analyzePeriod(journal, { from, to })` (période obligatoire, choisie par l'appelant) renvoie par groupe `{ direct, indirect, total, frequency, perSession }` et les `portions` d'épaule ; `scoreAssessment(évaluation)` → `{ valid, complete, groups, overall, level, rank, missing }` ; `latestComplete(évaluations)` et `generalRank(évaluations | journal)` (dernière évaluation complète, sinon Bronze `provisional`) ; `suggestPriorities({ assessments, profilePriority })` → `{ suggestions: [{ group, source, on? }], ties, reason, from }`. `setsDone` lit aussi `actual.series` (séries à au moins une répétition). Ni records ni ancienneté lus. Règles : `README.md`, « Analyse Musculation V2 » ; conception : `docs/superpowers/specs/2026-12-17-physique-v2/conception.md`.
  - `window.LuxaExercises` (`exercise-library.js`), `window.LuxaTrainingScience` (`training-science.js`), `window.LuxaProgramWeekPicker`
  - `window.LuxaTrainingLog` (`training-log.js`) : journal des séances validées et calculs d'adaptation ; `timeAdjustment(programme, clé)` ajuste un temps de station (un temps noté à 10 % ou plus du temps annoncé devient aussitôt la référence, bornes 0,5 à 1,5) ; `goalsOf(séance)` renvoie les exercices qui comptent comme objectifs, sans les temps de station d'un tour ou d'une simulation (`isTimeDetail`) : à utiliser pour tout compte d'objectifs ; `updateSettings(programme, réglages)` fusionne des réglages dans le programme validé (sans changer sa date), `weekDates({ start, weekIndex, offsets, final })` / `dayOffsets(n)` / `formatSessionDate(iso)` datent les séances (semaine 1 = jour du départ, dernière semaine calée sur la date visée via `Goals.schedule(goal, min, max, endOffset)`), `sessionVerdict(séance)` renvoie `reussie` / `partielle` / `ratee`, ou `absente` si rien n'a été fait (`isPerformed(séance)` : au moins un exercice réussi ou un résultat réel ; à utiliser partout où l'on compte des séances faites), `appliedTarget(facteur)` s'ajoute à l'objectif d'une séance ajustée (`target.factor`), pour que les calculs comparent le réalisé au programme d'origine ; `struggle(programme, plan, depuis)` détecte un écart trop grand (3 dernières séances hors footings faciles et mobilité : au moins 2 ratées ou vitesse moyenne < 95 % ; si `depuis` > 0, en plus, au moins 2 séances prises en compte après l'index `depuis` du journal trié par date, dont au moins une ratée ou une vitesse moyenne < 95 % sur ces seules séances). Le journal lu reste en mémoire tant que son texte ne change pas : ne jamais modifier les objets renvoyés. Registre des records : `addRecords`, `records`, `lastRecord(clés)` ; les ajustements ignorent les séances d'avant le dernier record dont ils partent (`speedAdjustment(programme, plan, clés)`, clés données par `LuxaGoals.runBaseKeys`). Aussi : `sessionStatus`, `markStarted`, `progressOf` / `answerProgress` (Force sans date), `vitals` / `addVital` / `removeVital`. **États et piliers** (refonte R-A, `docs/superpowers/specs/2026-12-17-r0-journal-format-3/conception.md`) : `PILLARS` / `pillarOf(clé)` (`entrainement` pour les cinq programmes d'entraînement, `nutrition`, `mentalite`) ; `activate` refuse un second programme actif du même pilier (erreur avec `pillar` et `active`), mais un couple d'avant la règle reste lu et n'est jamais clôturé d'office (`activeOfPillar(pilier)`) ; `pastPrograms()` liste les programmes passés (copies `{ id, program, since, until, reason, closedBy }`, du plus récemment clôturé au plus ancien) ; `close(programme, { reason: "completed" | "abandoned", by: "member" | "auto", plan })` range le programme dans `past` avec `reason` et `closedBy` (lus `abandoned` / `member` s'ils manquent, `closure(entrée)`), `abandon(programme, plan)` en est l'alias ; `settle()` termine d'office un programme daté (`agenda.end`) dont toutes les séances prévues sont faites (`isPerformed`), sinon 7 jours après sa date de fin, jamais sans date de fin. `configOf(programme, actif)` : réglages du moteur (`config`, valeurs par défaut `engine`, et `rankSource: "force-provisoire"` pour Physique)
  - `window.LuxaProgramCoach` (`program-coach.js`, pages des cinq programmes d'entraînement et accueil) : bilan de la semaine, semaine allégée, séances manquées, changement de rang. `render({ program, agenda, sessions, rank })` renvoie le bloc placé en tête du programme et enregistre son calendrier ; `feedback(programme, titre)` sert aussi à l'accueil ; `position(programme)` situe la semaine en cours. Une séance peut porter `load` (`j` grosse séance jambes, `d` autre grosse séance, `f` facile ; à défaut, déduit de `hard`), enregistré par semaine dans `agenda.loads`. Règles : `README.md`, « Bilan de la semaine ».
  - `window.LuxaProgramLoad` (`program-load.js`, cinq pages d'entraînement et accueil, chargé après `program-coach.js` et `program-rhythm.js`) : cumul des programmes validés. `entries({ from, to })` renvoie leurs séances datées, recalculées depuis `agenda` et les jours de repos (donc sans page à ouvrir après un changement de jours) ; `week(date)` l'analyse de 7 jours ; `suggest()` la meilleure répartition ; `box()` l'encadré d'une page (`null` sans conflit, appelé par `LuxaProgramCoach.render`) ; `renderWeek(zone)` la semaine de l'accueil (`[data-member-load]`) ; `check({ program, settings, trigger }, enregistrer)` ouvre la fenêtre « Ta semaine serait chargée » avant toute écriture, ou appelle aussitôt `enregistrer({})` s'il n'y a pas de conflit. Toute validation d'un programme d'entraînement passe par `check`, avant `LuxaGoals.save` et `LuxaTrainingLog.activate`. Règles : `README.md`, « Plusieurs programmes en même temps ».
  - `window.LuxaTrainingCharts` (`training-charts.js`, accueil et Dashboard) : courbes SVG tirées du journal ; `grid(programme | null)` renvoie `null` s'il n'y a rien à tracer
  - `window.LuxaGoals` (`training-goals.js`) : objectifs datés et analyse de faisabilité ; `currentRunTime(distance, records)` et `currentHyroxTime(records)` renvoient le chrono ou son estimation (`estimated`, `from`), jamais utilisée pour un rang. L'objectif Course garde une analyse datée (`projection: { on, current, seconds }`, en secondes), écrite par `save("running")` et refaite seulement par `reassessRunning()` : le verdict ne dépend pas de la date du jour (SBD, HYROX et Hybride comptent toujours depuis aujourd'hui). `assess("running")` renvoie `planTarget` (temps visé au test final : la projection si l'objectif est peu réaliste) et `changed` (chronos modifiés depuis l'analyse)
  - `window.LuxaSessionTracker` (`session-tracker.js`) : bloc « Valider ma séance », commun aux cinq programmes d'entraînement (Nutrition n'a pas de séances). Chaque exercice est un `radiogroup` sans réponse au départ : `done`, `missed` (résultat réel demandé) ou `skipped` (« Non fait », enregistré `done: false` avec `actual: {}`) ; un item `check` n'a que « Fait » / « Non fait ». L'enregistrement est refusé tant qu'une réponse manque ; « Tout est réussi » répond sans enregistrer. Une séance déjà enregistrée est modifiée à partir de ses propres exercices et objectifs, jamais de ceux du programme actuel, et garde sa date ; `rev` (facultatif, nombre de corrections) permet à `mergeLog` de reconnaître la version la plus récente. Un item `optional: true` (temps d'une station d'un tour) va dans « Temps de tes stations (facultatif) » et n'est enregistré que s'il est rempli. Ne jamais présélectionner une réponse, sauf celle du journal ou du mode séance. `texts.full` / `texts.partial` : « Séance réussie » / « Séance terminée ». Il demande aussi, sans bloquer l'enregistrement, l'effort sur 10 (`rpe`, jamais prérempli, masqué si tout est « Non fait »), une douleur (`pain`) et des données facultatives (`measures` : `seconds`, `distance`, `hrAvg`, `hrMax`, `zones`, `source` = `mesure` ou `estimation`), sauf avec `feel: false` (Mentalité). L'ancien ressenti (`feel`) n'est plus demandé mais reste dans les anciennes séances : lire l'effort avec `LuxaTrainingLog.effortLevel(séance)` (1 à 4, 0 sans note), jamais avec `FEELS`. Il affiche aussi « Enregistrer ce nouveau record ? » sous une séance qui dépasse un record. Course : allure en min/km par défaut (`data-duration`) ou km/h au choix, enregistrée en km/h. `dateLine(iso, jour)` affiche la date réelle sous le titre d'un jour ; le carrousel s'ouvre sur la séance du jour
  - `window.LuxaSessionRecords` (`session-records.js`, chargé avant `session-tracker.js` sur les cinq pages d'entraînement) : `proposals(séance)` renvoie les records réellement dépassés et sans réponse, `accept` / `decline` la réponse du membre. Jamais de 1RM estimé, jamais d'enregistrement automatique. Règles : `README.md`, « Records et progression ».
  - `window.LuxaSessionMode` (`session-mode.js`, chargé avant `session-tracker.js` sur Physique, Force, HYROX et Hybride) : mode séance en plein écran (`<dialog>`). `LuxaSessionTracker.create({ steps, intro })` affiche « Lancer ma séance » et renvoie alors un fragment (bouton + bloc) ; la dernière étape réutilise le formulaire de validation, rempli d'avance. La séance en cours vit dans sessionStorage (`luxa-session-draft`), effacée à l'enregistrement et à la déconnexion. Un item avec `logLoad: true` (Physique) demande la charge même si l'objectif est atteint. Un exercice passé arrive sur « Non fait » : enregistré `done: false` sans résultat, ignoré par `strengthAdjustment` et `roundsCap`. Règles : `README.md`.
  - `window.LuxaProgramRhythm` (`program-rhythm.js`, cinq pages d'entraînement et accueil, chargé avant `program-load.js` et `program-lock.js`) : rythme (`douceur`, `equilibre`, `performance`), séances par semaine et jours de repos, choisis à tous les rangs. `form(options)` remplit `[data-program-rhythm]` du questionnaire et renvoie `{ values(), rhythm(), refresh(), reset() }` ; `read(programme validé)` relit les réglages (`rhythm`, `sessions`, `rest` = « 67 » pour samedi et dimanche ; Hybride : `perDay` ; Course en douceur : `startStep`) ; `rankFor(choix, rang)` donne le rang qui dose le volume ; `schedule(…)` et `dates(…)` remplacent `Goals.schedule` et `Log.weekDates` dans les cinq programmes ; `editor(programme)` est le bloc « Changer mes jours de repos » du bandeau. Un programme validé sans `rhythm` garde l'ancien comportement (`choice.chosen` vaut `false`). Un programme validé a 16 réglages au plus : Hybride les utilise tous. Règles : `README.md`.
  - `window.LuxaProgramFocus` (`program-focus.js`, cinq pages d'entraînement, chargé avant `program-lock.js`) : mise en page d'un programme validé. `layout(actif)` (appelé par le verrou) ajoute `is-program-active` à `#programme` et range texte d'introduction, profil et repères dans « Mon profil et mes repères » ; `arrange(résultats, grille)` (appelé par chaque programme après son sélecteur de semaine) place la carte `[data-program-today]` en tête et replie les explications dans « Comprendre mon programme ». Sans programme validé, la page garde son ordre d'origine.
  - `window.LuxaProgramLock` (`program-lock.js`) : programme validé. Le bouton « Valider mon … » du questionnaire (`[data-program-questionnaire]`) appelle `LuxaTrainingLog.activate(programme, réglages)` ; le questionnaire est alors masqué (même après rechargement) et le bandeau `[data-program-lock]` propose « Abandonner le programme » (avec confirmation), seul moyen d'en recréer un, avec « J'ai terminé ce programme » (confirmé, `reason: "completed"`) pour un programme sans date de fin (Nutrition et Mentalité compris). `bind` appelle `LuxaTrainingLog.settle()` à l'ouverture de la page (l'accueil membre aussi). Un seul programme d'entraînement à la fois : la checklist ajoute « Aucun autre programme d'entraînement en cours » (une étape de la page peut déclarer les programmes qu'elle couvre déjà, `programs`), chaque page appelle `lock.refusal()` avant `LuxaProgramLoad.check` et affiche son message, et le bandeau signale un couple d'avant la règle. Un programme n'est affiché que s'il est validé. L'objectif daté du Dashboard est verrouillé tant que son programme est validé. Tant qu'aucun programme n'est validé, `[data-program-checklist]` liste ce qui est prêt et ce qui manque (profil, records, chronos) avec un lien vers le Dashboard ; après validation, la page défile jusqu'à la prochaine séance, à défaut jusqu'au bandeau (`lock.reveal()`).
  - `window.LuxaRankLevelUp` (`rank-levelup.js`, accueil et Dashboard) : animation « Niveau supérieur » d'un badge de rang. Sur l'accueil, un visiteur voit une démo (barres qui se remplissent, rang qui monte jusqu'à celui de l'auteur) ; un membre ne la voit pas. Au Dashboard, le bloc « Mes rangs » (`[data-member-ranks]`, rendu par `performance.js` avec le gabarit du membre) ne s'anime qu'à l'enregistrement d'une performance qui fait monter de rang, jamais au chargement ni à la synchronisation.
  - `window.LuxaNutrition` (`nutrition-data.js`) : allergies, régime, pesées et plats changés (clé `luxa-fit-nutrition-v1`) ; `load`, `savePreferences`, `addWeighIn`, `setSwap`, `clearSwap`, `normalize`, et les listes `ALLERGENS` (14 clés) et `DIETS`
  - `window.LuxaNutritionScience` (`nutrition-science.js`) : calculs purs (dépense, cible kcal / macros, ajustement selon les pesées, date estimée) ; `targets({ profile, weighIns, settings, since, today })` renvoie `null` sans profil complet, avant 18 ans ou si poids et taille sont incohérents (`blocked(profil, poids)` : `"mineur"`, `"mesures"` ou `null`) ; `suspended` donne la raison de l'arrêt du déficit d'une sèche (`cutBlock`). Avant 18 ans, la page remplace le programme par `[data-nutrition-advice]` et masque `[data-nutrition-adult]`. Règles dans `README.md`, « Garde-fous »
  - `window.LuxaMindset` (`mindset-data.js`) : programme Mentalité, `MODULES` (6 thèmes : titre, leçon, 3 actions, `video` facultative), `PRIORITIES`, `WEEKS` et `order(priorité)`. Page rendue par `mindset-program.js` (IIFE, aucune globale ; semaines validées dans le journal, programme `mentalite`, avec `LuxaSessionTracker.create({ texts })`)
  - `window.LuxaMeals` (`meal-library.js`) : aliments, plats (`DISHES`), allergènes déduits des aliments, mise à l'échelle des quantités (`scaleDish`), menu du jour (`dayMenu`) et plat suivant (`nextDish`). Pour ajouter un plat, suivre le mode d'emploi en tête du fichier
  - `window.LuxaScroll` (`account-gate.js`, toutes les pages) : `to(élément, { smooth })` rejoint un élément et le garde en place pendant que la page se met en forme (rubriques du Dashboard masquées après l'ouverture du compte, polices en retard), ce que Safari ne corrige pas. S'arrête au premier geste ou 5 secondes après le chargement. À utiliser à la place de `scrollIntoView` pour rejoindre une ancre ou une séance.
  - `window.LuxaAccount` (`account.js`) : compte et synchronisation
  - `window.LUXA_SUPABASE_CONFIG` (`supabase-config.js`)
- Ils échangent aussi des **événements** sur `window` :
  - `luxafit:profilechange`, `luxafit:performancechange`, `luxafit:hyroxchange` : une donnée locale vient d'être enregistrée
  - `luxafit:goalchange`, `luxafit:trainingchange` : un objectif ou une séance validée vient d'être enregistré
  - `luxafit:nutritionchange` : allergies, régime, pesée ou plat changé vient d'être enregistré
  - `luxafit:accountchange` : l'état du compte a changé
  - `storage` : réémis par `account.js` quand des données distantes arrivent, ce qui permet à chaque page de se recharger comme si un autre onglet avait écrit. `key: null` signifie « tout a changé » (déconnexion, changement de compte) : chaque module relit toutes ses données.
- Durées (chronos, splits) : jamais saisies au clavier (pas de « : » sur un clavier numérique de téléphone). Un `<input type="text" data-duration="ms|hms|auto">` est remplacé à l'écran par des listes heures / minutes / secondes (`duration-picker.js`, aussi pour les champs créés plus tard) ; le champ masqué garde le même format et reçoit `input`/`change`. `data-duration-parts="ms"` retire la liste des heures. En test : `selectDuration` / `durationOf` de `tests/fixtures.js`.
- Générateurs de programmes : `physique-program.js`, `sbd-program.js`, `running-program.js` (VDOT), `hyrox-program.js`, `hybrid-program.js` (course le matin, salle le soir, jusqu'à une course HYROX datée). Les règles métier sont décrites dans `README.md`.
- Les six programmes suivent le même gabarit de page ; les cinq programmes d'entraînement ont la même structure (celle de Physique) : une carte par semaine, des séances « Jour N » (numéro continu d'une semaine à l'autre, `LuxaTrainingLog.dayNumber(semaine, jour)` : la semaine 2 commence au jour 8 ; l'identité `day` d'une séance ne change pas) avec leur tableau, puis « Valider ma séance ». Ils s'ouvrent sur la semaine en cours et se recalculent à chaque `luxafit:trainingchange`. Hybride a **deux séances par jour** (« Matin · … » et « Soir · … », chacune avec son tableau et son « Valider ma séance ») ; l'identité d'une séance est `day = 2 × indexDuJour + (0 matin | 1 soir)`. Dans le carrousel mobile, une pastille est cochée quand **toutes** les séances à valider du jour sont enregistrées (`LuxaSessionTracker.carousel`).
- **Nutrition** (`nutrition.html`, sixième programme, `program: "nutrition"`) suit le gabarit des pages programmes (héros, « Le programme », `#programme`) mais sans le récit `#progression` / « Mes rangs » (son récit d'auteur reste tel quel), et n'a **ni séances ni « Valider ma séance »**. Questionnaire : objectif (prise de masse, sèche, maintien) et poids cible, validé par `LuxaTrainingLog.activate("nutrition", { mode, targetKg })`. Checklist : profil complet (dont taille) et « Mon alimentation » enregistrée (`allergiesConfirmed`, section `#alimentation` du Dashboard, `nutrition-preferences.js`). Puis cible du jour, menu de 4 repas (`[data-nutrition-menu]`) et pesées (`[data-nutrition-weigh]`), rendus par `nutrition-program.js`. Photos des plats : `assets/plats/<id>.webp` (800 × 600) ; une photo absente affiche un emplacement neutre. Règles de calcul et liste des photos : `README.md`.
- **Hybride vise les temps cibles** (même jugés peu réalistes) : montée linéaire du niveau actuel (semaine 1) jusqu'à l'objectif à la dernière semaine de charge. Si un temps est « peu réaliste », une pop-up rouge `<dialog>` « Objectif très ambitieux » s'ouvre à la validation puis une fois par session (`sessionStorage` `luxa-hybride-warning-<plan>`), et un encadré rouge reste en tête du plan. Chaque séance Hybride affiche son verdict (`LuxaSessionTracker.create({ verdict: true })`). Si `struggle` détecte un écart trop grand, l'encadré « Ça devient trop dur » (`section` nommée, statut annoncé) propose « Adapter le programme » (à partir de la semaine en cours, vise la projection de l'analyse ; bandeau « Programme adapté le … » avec « Revenir à mes temps cibles ») ou « Garder mes temps cibles » (retour seulement après 2 nouvelles séances prises en compte, dont au moins une ratée ou trop lente). L'encadré n'apparaît que si adapter change quelque chose (temps visé plus ambitieux que la projection) ; la projection adaptée est calculée à la date du choix, et le facteur d'allure des dernières séances peut s'y ajouter brièvement. Le choix vit dans les réglages du programme validé (`mode`, `adaptedFrom`, `adaptedHyrox`, `adaptedVdot`, `adaptedOn`, `keptAt`, via `updateSettings`) ; l'objectif du Dashboard n'est jamais modifié.
- **Volume selon le rang** : les cinq programmes d'entraînement figent le rang du membre à la validation (`rank` dans les réglages du programme : Force pour Physique et Force, Course, HYROX, et le plus bas de Course et HYROX pour Hybride) et dosent le volume avec leur table `RANK_VOLUME` (`LEVELS` pour HYROX), corrigée par le rythme choisi (`LuxaProgramRhythm.rankFor`). Le nombre de séances est celui du questionnaire. Le rang d'une semaine se lit avec `LuxaTrainingLog.rankAt(programme validé, date)` : après une montée de rang acceptée, `nextRank` s'applique à partir de `rankFrom`. Un programme validé sans `rank` garde son ancien volume. Barème : `README.md`.
- **Version du calcul** : `LuxaTrainingLog.activate(programme, réglages, config)` enregistre `config.engine` (`hybrid-2`, `hyrox-2`, `running-2`) ; chaque générateur le lit avec `configOf` (`modern`). Sans lui (programme validé avant), le plan d'origine est recalculé à l'identique. **Tout changement de contenu d'un plan passe par une nouvelle version**, jamais par une modification de l'ancienne. Contenu et sources : `README.md`, « Version 2 des plans et sources ».
- **Un programme par pilier** : un seul programme d'entraînement actif (Physique, Force, Course, HYROX ou Hybride), plus Nutrition et Mentalité à côté. Un couple d'avant la règle reste lisible jusqu'à sa fin. La fenêtre « Ta semaine serait chargée » (`LuxaProgramLoad.check`) ne s'ouvre donc plus pour une nouvelle validation.
- **HYROX, une page et deux formules** (fusion HYROX / Hybride) : `hyrox.html` demande « Combien de séances par jour ? » (`[data-hyrox-formulas]`). 1 séance = programme `hyrox` (`hyrox-program.js`), 2 séances = programme `hybrid` (`hybrid-program.js`, « Hybride » dans ce fichier et le `README.md`). Les clés, les objectifs, les calculs et les programmes déjà validés ne changent pas. Le contenu de chaque formule est dans un `<template data-hyrox-formula="1|2">` ; `hyrox-formula.js` (IIFE, chargé juste après `training-log.js` et **avant** tous les autres scripts) n'en place qu'un, donc les attributs `data-program-*` restent uniques, et l'autre générateur s'arrête faute de sa zone de résultats. Un programme validé impose sa formule et masque le choix ; sinon `?formule=2` dans l'adresse, 1 par défaut. `hybride.html` n'est plus qu'une redirection vers `hyrox.html?formule=2` (anciens liens). Un programme en cours affiché « HYROX » partout ; le Dashboard garde deux objectifs, « HYROX » et « HYROX · 2 séances par jour ».
- **Exclusivité** : Hybride remplace Course et HYROX (sinon trois séances par jour). La checklist de Course et de chaque formule HYROX contient l'étape « Aucun programme … en cours » (lien vers la page concernée) et la validation est refusée tant qu'un programme incompatible est actif.
- **Dashboard, une rubrique à la fois** (lot D-1, `main.js`) : `.dashboard-subnav` contient un lien par rubrique (`#profil`, `#saisie`, `#ameliorer`, `#physiologie`) ; seule celle de l'ancre est affichée (`#profil` par défaut), les autres reçoivent `is-tab-hidden`. Une ancre située dans une rubrique (`#alimentation`, `#sbd`, `#hyrox-performance`…) ouvre cette rubrique, et le `<details>` placé directement dans la cible. Une nouvelle rubrique = une `.dashboard-section` avec un `id` et son lien dans `.dashboard-subnav`. L'impression sort tout. En test : ouvrir `/dashboard.html#<rubrique>`.
- Suivi intelligent : le Dashboard (section `#ameliorer`, `goals-dashboard.js`) et les pages lisent les **mêmes** objectifs et le **même** journal. Aucune donnée de programme n'est dupliquée.

### Espace membre et records de l'auteur

- Le Dashboard et les programmes sont **réservés aux comptes connectés**. Les zones privées portent `data-requires-account="dashboard|programmes|historique|physique|force|course|hyrox|hybride|nutrition|mentalite"` ; la feuille de style les masque tant que `account-gate.js` ne les a pas ouvertes (`data-account-open`). À leur place, une vitrine (`[data-account-gate]`, construite en `createElement`) présente LUXA FIT et renvoie vers `compte.html#inscription`.
- **Deux univers.** Le visiteur ne voit que l'univers de l'auteur, le membre que le sien. Tout élément qui parle de l'auteur porte `data-visitor-only` : la feuille le masque sous `html.is-member` (indice posé par le `<head>`, sans éclair au chargement) et sous `html[data-account="member"]` (état confirmé par `account-gate.js`). `account-gate.js`, chargé par toutes les pages, ajoute `is-member` quand une session existe et la retire dès que son absence est connue (session expirée, déconnexion, comptes non configurés) ; pendant la vérification, il n'y touche pas.
- `data-requires-account="menu"` + `data-no-teaser` : interface membre sans donnée personnelle (menu membre de l'en-tête, colonne « Mes programmes » et phrase « Ton espace LUXA FIT » du pied de page, vue membre de `training.html`). Ces éléments s'affichent dès l'indice `is-member`. La vitrine se place devant le premier `[data-requires-account]:not([data-no-teaser])` ; s'il n'y en a aucun, aucune vitrine n'est construite. Seul « Accueil » est commun aux deux menus et n'a aucun attribut.
- **Accueil membre** (`index.html`, section `#mon-espace`, `data-requires-account="accueil" data-no-teaser`, donc sans vitrine pour le visiteur) : rendu par `member-home.js` (IIFE, aucune globale ; chargé après `main.js` et `training-science.js`, avec `athlete-profile.js`, `training-log.js`, `training-goals.js`, `nutrition-data.js`, `nutrition-science.js` et `mindset-data.js` parmi les modules de données). « Bonjour, <nom d'affichage ou préfixe de l'e-mail>. », objectif daté à venir le plus proche (« J−x », verdict de `LuxaGoals.assess`, sinon « Aucun objectif daté » → `dashboard.html#ameliorer`), « Ma semaine » (`[data-member-week]` : séances de la semaine, semaines d'affilée, dernière séance ; hors Nutrition et Mentalité ; masqué sans séance), « Mes rangs » (`[data-member-ranks]`, rendu par `performance.js`), une carte par programme validé (« Semaine N » depuis `since`, barre « Avancement du plan » si un objectif daté s'y rattache, séances validées depuis le lundi, verdict de la dernière séance, « Voir ma prochaine séance » → `<page>.html#programme`), sinon « Choisis ton programme » et les trois piliers (Entraînement et Nutrition → `programmes.html#entrainement` / `#nutrition`, Mentalité « Bientôt disponible », sans lien). La carte Nutrition affiche les kcal du jour et la dernière pesée, avec « Voir mon menu du jour » ; la carte Mentalité, le thème de la semaine et les semaines validées, avec « Voir ma semaine ». Valeur absente : « — » et lien vers le Dashboard. Chaque programme d'entraînement affiche en plus ses statistiques, le bilan de la semaine, une prévision et ses courbes, à partir du calendrier (`agenda`) écrit par la page du programme ; sans lui, la carte invite à ouvrir le programme. Se recalcule sur `luxafit:*change` et `storage`.
- **Gabarit des pages programmes** (Physique, Force, Course, HYROX) : hero visiteur (`.detail-page-hero[data-visitor-only]`, actions « Commencer mon programme » → `#programme` et « Mon parcours » → `#progression`, rien d'autre) et hero membre (`data-requires-account="<page>" data-no-teaser`, h1 « Ton programme <Nom>. », lien « Mon Dashboard »), puis « Le programme » (visiteur : 3 cartes Pour qui / Ce que tu reçois / Comment il s'adapte), `#programme` juste après (surtitre « Ton programme », ancre de la vitrine ; sur HYROX, `#analyse-temps` le suit directement), puis le récit visiteur dont la première section est `#progression` : « Mon parcours », « Mes rangs » (si la page en a), « Ma méthode », et enfin « Passer à l'action » (visiteur : « Commencer mon programme » et le programme voisin) ou « Ton suivi » (membre : « Mon Dashboard »). Seuils des échelles de rangs : `data-rank-value="<système>:<rang>"`, remplis par `performance.js`.
- Pages auteur (`training.html`, `mentalite.html`) : chaque section de récit est `data-visitor-only`. Un membre voit à la place, sur `training.html`, « Tes programmes d'entraînement. » et les 5 programmes (`data-requires-account="menu" data-no-teaser`) ; sur `mentalite.html`, son espace Mentalité (`data-requires-account="mentalite" data-no-teaser`, section `#programme`). Refonte R-B : Mentalité est « Bientôt disponible » pour un nouveau programme (`OPEN` dans `mindset-program.js` : le questionnaire « Ta priorité » est gardé dans le code, non affiché) ; un programme déjà validé reste affiché jusqu'à sa clôture (bandeau `[data-program-lock]`, 6 semaines avec leçon, actions et « Valider ma semaine »).
- **Nom affiché « Musculation »** (refonte R-B) : le programme de clé `physique` (page `physique.html`, générateur `physique-program.js`) s'affiche « Musculation » partout (menus, cartes, titres, boutons, messages). La clé, le nom de la page, les identifiants et les séances déjà enregistrées (titre « Physique · semaine … ») ne changent pas ; dans ce fichier et le `README.md`, « Physique » désigne toujours ce programme.
- **Mes programmes et Historique** (`programmes.html`, `historique.html`, `data-requires-account="programmes"` / `"historique"`, avec vitrine pour le visiteur ; hors `sitemap.xml`) : rendus par `member-programs.js` (IIFE, aucune globale, après `main.js` ; module de données : `training-log.js` ; sur `historique.html`, aussi `training-charts.js` avant lui et `mobile-carousels.js` après), qui appelle `LuxaTrainingLog.settle()` avant l'affichage. Un bloc par pilier (`#entrainement`, `#nutrition`, `#mentalite`) : le programme en cours (nom affiché, formule HYROX « 1 séance par jour » pour `hyrox`, « 2 séances par jour » pour `hybrid` sauf `perDay: 1`, objectif Nutrition, date de départ, « Voir mon programme » → `<page>.html#programme`), sinon les catégories du pilier (Entraînement : Physique, Force (SBD), Course à pied, HYROX, 1 ou 2 séances par jour → `hyrox.html` ; Nutrition : Sèche, Maintien calorique, Prise de masse → `nutrition.html`), Mentalité « Bientôt disponible » sauf programme en cours. Les clés `hyrox` et `hybrid` ne sont jamais renommées. Chaque carte de programme en cours a un bouton rouge « Abandonner le programme » (avec confirmation, même effet que sur la page du programme : `LuxaTrainingLog.abandon`, puis l'objectif daté effacé par `LuxaGoals.clear`, d'où `training-goals.js` sur `programmes.html`) ; « J'ai terminé ce programme » reste sur la page du programme. L'historique (R-H1) réunit « Ma progression » (`LuxaTrainingCharts.grid()`, toutes les courbes du journal), « Mes records » (registre `records()` du plus récent au plus ancien : valeur, date, valeur précédente, « tiré d'une séance » ; un record effacé n'est pas affiché) et « Programmes passés » (`pastPrograms()` : « Terminé » ou « Abandonné », dates, clôture automatique signalée, et dans un `<details>` les séances du programme entre son départ et sa clôture, jour local, avec leur verdict). Lecture seule : rien n'est écrit. Charges série par série, évaluations physiques et chronos de circuits : R-H2.
- Les pages publiques racontent le parcours de l'auteur : hors de `[data-requires-account]`, `performance.js` affiche **toujours** `AUTHOR_RECORDS` et des seuils calculés pour 70 kg (homme). Les chronos de course de l'auteur (5 km, 10 km) et son poids (56 → 70 kg) ne sont plus affichés en chiffres sur les pages publiques : le récit les raconte en texte. Les données d'un visiteur n'apparaissent que dans les zones privées, et valent « — » / vide tant qu'il n'a rien saisi. Aucun programme ne retombe sur des valeurs par défaut.

## Données

### localStorage : copie de travail du compte

Chaque module lit et écrit dans le navigateur ; `account.js` synchronise avec le compte. **À la déconnexion, toutes ces clés sont effacées de l'appareil** (elles restent dans le compte) :

| Clé                        | Contenu                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | Écrite par           |
| -------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------- |
| `luxa-fit-profile-v1`      | profil (sexe, âge, poids, objectif, limitations…)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | `athlete-profile.js` |
| `luxa-fit-performance-v1`  | bench / squat / deadlift (kg), 5 km / 10 km (`mm:ss`), semi / marathon / HYROX (`h:mm:ss`) ; test de 12 minutes `runTest` (m) ; chacun facultatif (`""` si absent), au moins un renseigné                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | `performance.js`     |
| `luxa-fit-hyrox-race-v1`   | splits HYROX (objet JSON)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | `hyrox-race-data.js` |
| `luxa-fit-hyrox-target-v1` | rang HYROX visé                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | `hyrox-program.js`   |
| `luxa-fit-sync-meta-v1`    | suivi de la synchronisation par type (date, `dirty`, `synced`, `base`), et `owner` (dernier compte)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | `account.js`         |
| `luxa-fit-goals-v1`        | objectifs datés SBD / course / HYROX / hybride (+ réglages du plan de course)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | `training-goals.js`  |
| `luxa-fit-nutrition-v1`    | allergies, régime (`allergiesConfirmed`), pesées (2 ans au plus) et plats changés (`swaps`, 14 jours)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | `nutrition-data.js`  |
| `luxa-fit-training-log-v1` | séances validées (prévu / réalisé, programmes dont `hybrid`), départ des blocs sans date et programmes validés (`programs` : réglages, calendrier `agenda`, semaines allégées `light`, dernier bilan traité `reviewed`, hausses acceptées `progress`) ; effort, douleur et mesures par séance ; records datés `records`, records refusés `declined`, séances commencées `open`, programmes terminés `past` (avec `reason` et `closedBy`), indicateurs physiologiques `vitals` ; format 3 : réglages du moteur `config` par programme, évaluations physiques `assessments`, douleurs `pains` / `painsResolved`, avis lus `acks`, séries `actual.series`, `lift` et `timeSource` par exercice (clés absentes tant qu'elles sont vides) ; marque `format` ; aucune limite de séances. Copie de sécurité : `luxa-fit-training-safe-v1`, écrite par `account.js` | `training-log.js`    |

Règles :

- Toute lecture se fait dans un `try/catch`, et toute valeur lue passe par la fonction `normalize…` du module. Une donnée invalide ne doit jamais casser une page.
- Si un format change, on **incrémente le suffixe `-vN`** de la clé et on migre l'ancienne valeur. On ne réinterprète jamais silencieusement une ancienne clé.

### Supabase (optionnel)

- `js/supabase-config.js` contient l'URL du projet et la **clé publishable/anon**. Cette clé est publique par conception : la sécurité repose entièrement sur le RLS.
- `account.js` charge le SDK `@supabase/supabase-js` depuis jsDelivr **uniquement si** la configuration est remplie. Version figée et empreinte vérifiée (`SDK_URL`, `SDK_INTEGRITY`) : pour une mise à jour, changer les deux ensemble. Sans configuration, l'espace membre reste fermé (la vitrine annonce l'ouverture des comptes).
- Tables (`public`) : `profiles`, `performances`, `performance_history`, `hyrox_race_data`, et `training_goals` / `training_log` (migration `20261207000000_goals_training_log.sql`, **à exécuter par le propriétaire**). `performances` reçoit aussi `half_marathon_seconds` / `marathon_seconds` (facultatifs, migration `20261207010000_half_marathon_marathon.sql`, à exécuter aussi ; sans elle, `account.js` les garde sur l'appareil et émet un `console.warn`). L'objectif de profil `performance` demande la migration `20261212000000_goal_performance.sql` (**à exécuter par le propriétaire** ; sans elle, le profil reste sur l'appareil avec un `console.warn`). Les performances incomplètes demandent la migration `20261213000000_optional_performances.sql` (**à exécuter par le propriétaire** ; sans elle, elles restent sur l'appareil avec un `console.warn`). `run_test_meters` (test de 12 minutes) demande `20261213010000_run_test.sql` (**à exécuter par le propriétaire** ; même repli). Table `nutrition` (JSON : allergies, régime, pesées, plats changés ; migration `20261209000000_nutrition.sql`, **à exécuter par le propriétaire**). Chacune est liée à `auth.users(id)` avec `ON DELETE CASCADE`.
  - Le RLS est actif partout, avec des politiques « propriétaire uniquement » (`(select auth.uid()) = user_id`).
  - `performance_history` n'est remplie que par le trigger `log_performance_history` (SECURITY DEFINER). Le client peut la lire et la supprimer, jamais y insérer ni la modifier.
  - Le trigger `on_auth_user_created` → `handle_new_user()` crée la ligne `profiles` à l'inscription.
  - `anon` n'a aucun droit sur les tables.

### Synchronisation (`account.js`)

1. **Par type** (`syncKind` : profil, performances, HYROX, objectifs, journal, nutrition), à la connexion comme après une modification : on lit la ligne du compte, puis on compare. `luxa-fit-sync-meta-v1` garde, par type, la date de la dernière modification locale, `dirty` (modification pas encore dans le compte), `synced` (dernier `updated_at` vu) et `base` (contenu à ce moment-là : complet pour objectifs et nutrition, `{ id: date }` des séances pour le journal, ou `date#rev` pour une séance corrigée).
   - Rien à envoyer : le compte remplace l'appareil s'il a changé (`writeLocal`, qui émet `storage` seulement si le contenu diffère, sans tenir compte de l'ordre des clés).
   - À envoyer et compte inchangé : envoi conditionnel (point 2 bis), quelle que soit l'horloge de l'appareil.
   - Modifié des deux côtés : objectifs, journal et nutrition sont **fusionnés** par rapport à `base` (`MERGES`) ; si le résultat est déjà celui du compte, rien n'est envoyé. Pour les autres (profil, performances, HYROX), la modification la plus récente gagne, d'après l'heure de l'appareil (`localIsNewer`).
   - **Données effacées ailleurs** : un type déjà synchronisé (`synced` connu) dont la ligne a disparu du compte, ou dont le profil a été vidé (« Effacer mes données en ligne » sur un autre appareil), n'est **jamais renvoyé**. L'appareil garde sa copie, marquée `dirty`, et la synchronisation échoue avec « … effacé du compte depuis un autre appareil ». Sans copie locale, les repères du type sont oubliés. Le site ne peut pas distinguer un effacement volontaire d'une perte côté serveur : toute disparition est traitée comme volontaire. Une ligne jamais synchronisée par l'appareil (ou recréée après un effacement fait sur ce même appareil, qui vide ses repères) est créée normalement.
   - Journal : `records`, `past`, `vitals`, `assessments` et `pains` sont réunis par identifiant (`LOG_LISTS`), `declined`, `open`, `painsResolved` et `acks` par clé (`LOG_MAPS`). Toute nouvelle clé du journal doit être ajoutée à l'une de ces listes, sinon la fusion la perd. Un programme présent des deux côtés avec la même date `since` est fusionné champ par champ (`mergePrograms` : `settings` et `config` clé par clé, `light` réunis) ; sinon le plus récent l'emporte. Si la fusion (ou un ancien onglet) produit plus de programmes d'entraînement actifs que le compte, et plus d'un, rien n'est envoyé ni clôturé : le type reste `dirty` et la page Compte demande d'en terminer ou abandonner un (R-0 § 5.4). Sans journal dans le compte, rien n'est comparé.
   - **Ancien onglet** : un onglet resté sur une ancienne version du site réécrit tout le journal sans les champs qu'il ne connaît pas. Le journal porte donc une marque `format` (`FORMAT` dans `training-log.js`, `LOG_FORMAT` dans `account.js`, toujours égales). Sans cette marque, `restoreLog` reprend les champs manquants de l'autre côté (appareil ou compte) ou de la copie de sécurité `luxa-fit-training-safe-v1`, et garde ce que l'ancien onglet a ajouté, corrigé ou annulé. Un journal de format plus récent n'est jamais réécrit : la page demande un rechargement. **Tout nouveau champ du journal exige d'augmenter ces deux constantes**, d'étendre `restoreLog` et de compléter `tests/old-tab.spec.js`.
   - L'appareil appartenait à un autre compte (`owner`) : il est d'abord vidé.
2. **Envois** : chaque événement `luxafit:*change` marque le type `dirty` et planifie un envoi (temporisation de 800 ms). Les synchronisations s'enchaînent (`queue`). L'échec d'un type ne bloque pas les autres ; `state.unsynced` nomme ce qui manque au compte et la page Compte l'affiche. L'événement `online` relance l'envoi.
   2 bis. **Envoi conditionnel** (`save`, `syncKind` → `syncOnce`) : une ligne lue n'est remplacée que si elle n'a pas changé depuis. `update(...).eq(<clé membre>, id).eq("updated_at", <valeur lue>).select("updated_at").maybeSingle()` : la valeur lue est renvoyée **telle que le serveur l'a écrite** (jamais convertie en `Date`, qui tronquerait les microsecondes). Aucune ligne renvoyée = la ligne a changé (ou disparu) entre la lecture et l'écriture : rien n'est écrit (`CONFLICT`), et le type est repris depuis la lecture (nouvelle fusion ou nouveau départage), **3 tentatives au plus** (`ATTEMPTS`). Ensuite, les données restent sur l'appareil, `dirty`, et l'envoi est retenté à la synchronisation suivante. Ligne absente à la lecture : `insert` ; `23505` (créée entre-temps par un autre appareil) est un conflit. Si la ligne relue a le même `updated_at` que celui d'une écriture qui n'a rien modifié, c'est un refus du serveur (droits) : erreur, sans nouvel essai. Un refus du déclencheur de format (`P0001`) n'est jamais retenté. **Limites** : la garantie repose sur le déclencheur `set_updated_at` (`now()`, à la microseconde, `before update` sur les six tables) et sur PostgreSQL, qui verrouille la ligne et revérifie la condition sur sa dernière version : deux écritures parties de la même lecture ne peuvent pas réussir toutes les deux, tant que `updated_at` change à chaque écriture (une horloge du serveur qui reculerait est la seule exception théorique ; une garantie formelle demanderait une colonne `version`, donc une migration). Comportement de supabase-js (mise à jour sans ligne : `data: null`, sans erreur) relevé dans sa documentation, **jamais testé contre une vraie instance Supabase**. Un appareil resté sur une version antérieure au lot S écrit encore sans condition (voir 2 ter). Pas de cohérence entre deux types (objectifs et journal sont deux lignes).
   2 ter. **Version du site** : `APP_VERSION` (`account.js`) et `/version.json` portent le même numéro, **à augmenter ensemble à chaque mise en ligne**. Le client Supabase envoie `x-luxa-client: <APP_VERSION>` avec chaque requête. Un onglet ouvert compare sa version à `/version.json` (`cache: "no-store"`) : au retour sur l'onglet (au plus toutes les 5 minutes), sur `pageshow` restauré, sur `online`, avant un envoi (`schedule`) et toutes les 30 minutes si la page est visible ; membres connectés seulement. Version plus récente, ou refus de la base (`luxa-client-outdated`) : `state.outdated`, bandeau `[data-update-banner]` (`role="status"`) avec « Actualiser ». Le bouton envoie d'abord ce qui attend (8 s au plus) ; s'il reste des données absentes du compte ou une séance en cours (`luxa-session-draft`, `dialog[open]`), il le dit et demande un second clic. Jamais de rechargement automatique, ni de déconnexion, ni d'effacement : localStorage et sessionStorage survivent à l'actualisation. Fichier injoignable ou illisible : rien ne change. La synchronisation continue tant que la base l'accepte. **Côté base** (préparé dans `docs/superpowers/specs/2026-12-16-sessions-anciennes/`, **non installé**, à exécuter par le propriétaire après la mise en ligne et le rechargement des appareils) : déclencheur `require_current_client` (BEFORE INSERT/UPDATE sur les six tables) qui refuse une écriture de l'API sans en-tête ou avec une version < 1 (`P0001`, `luxa-client-outdated`, jamais retenté) ; restent permis les effacements, le nom affiché seul et les écritures hors API (inscription). L'en-tête est falsifiable : protection contre un ancien code, pas contre un attaquant (le RLS reste la sécurité).
3. Chaque performance est facultative : `""` sur l'appareil, `null` dans le compte. Si la base refuse encore une ligne incomplète (`23502`, migration `20261213000000_optional_performances.sql` absente), les performances restent sur l'appareil, marquées `dirty`.
4. Si une table `training_goals` / `training_log` / `nutrition` n'existe pas, l'erreur est détectée (`PGRST205`, `42P01`), un `console.warn` le signale et les données concernées restent sur l'appareil, marquées `dirty`. La garde est **par table** (`guardExtra`) : l'absence d'une table ne coupe pas la synchronisation des autres.
5. **Déconnexion demandée** : `signOut()` envoie d'abord ce qui attend ; s'il reste des données absentes du compte, il lève une erreur `unsynced` et la page demande confirmation (`signOut({ force: true })`). `wipeLocal` efface ensuite toutes les clés ci-dessus et émet `storage` avec `key: null`. **Session perdue** (expirée, fermée ailleurs) : tout est effacé, sauf les types `dirty` et leurs repères, gardés pour ce seul compte.
6. « Effacer mes données en ligne » vide les tables et l'appareil mais ne supprime pas l'utilisateur d'authentification.

### Migrations

- La **source de vérité** est `supabase/migrations/AAAAMMJJHHMMSS_nom.sql`. On ne modifie **jamais** une migration déjà appliquée : on en ajoute une nouvelle.
- ⚠️ Aujourd'hui, l'historique des migrations côté serveur est **vide**, car les fichiers ont été exécutés dans le SQL Editor. Avant tout `supabase db push`, il faut d'abord resynchroniser avec `supabase migration repair --status applied <version>`, avec l'accord du propriétaire.
- Chaque nouvelle table doit avoir : RLS activé, des politiques par opération pour `authenticated`, des `GRANT` explicites, aucun droit pour `anon`, des fonctions avec `set search_path = ''`.

## Déploiement (Cloudflare Workers)

- `wrangler.jsonc` : Worker `luxa`, assets servis depuis la racine du dépôt, `404.html` pour les adresses inconnues, redirection de `/page.html` vers `/page`.
- `.assetsignore` est une **liste blanche** : tout est exclu, sauf `*.html`, `css/`, `js/`, `assets/`, `site.webmanifest`, `robots.txt`, `sitemap.xml` et `version.json` (jamais en cache, `_headers`). Un **nouveau fichier public à la racine** doit y être ajouté, sinon il renverra 404 en production. Inversement, rien d'autre ne doit être publié : README, migrations SQL, configuration, tests.
- `_headers` : en-têtes de sécurité (`nosniff`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`, HSTS) et cache. Cloudflare le lit sans le publier.
- Vérification locale avec le vrai runtime : `npx wrangler dev`, puis `/README.md` doit renvoyer 404 et les en-têtes doivent être présents.
- `account.js` redirige les liens d'e-mail Supabase vers `compte.html`. Dans Supabase (Authentication → URL Configuration), _Site URL_ et _Redirect URLs_ doivent pointer vers le domaine Cloudflare.

## Règles strictes

### Sécurité

- **Jamais** de clé `service_role`, de jeton d'accès, de mot de passe ou de `.env` dans le dépôt, ni dans le code client.
- **Jamais** désactiver ni assouplir le RLS. On n'ajoute jamais de politique `using (true)` sur des données utilisateur.
- **Jamais** de migration, d'écriture ou de suppression sur la base de production sans demande explicite. Le MCP Supabase est configuré en `read_only=true` : il faut le laisser ainsi.
- Toute donnée affichée dans le DOM passe par `textContent` ou `createElement`. **Pas d'`innerHTML` avec une donnée utilisateur ou distante.**
- Les données de profil (poids, âge, limitations physiques) sont des données de santé : on ne les envoie qu'à Supabase, jamais à un service tiers ou dans des journaux.

### Développement

- **Pas de framework, pas de build, pas de nouvelle dépendance d'exécution** sans accord. Les dépendances npm servent uniquement aux outils de développement (lint, format, tests).
- Le JavaScript navigateur reste en **scripts classiques**. Pour en ajouter un : créer une IIFE, exposer au besoin une globale `window.Luxa…` gelée, l'ajouter à `globals` dans `eslint.config.js`, et respecter l'ordre des `<script>`.
- Les fichiers Node (`*.config.js`, `scripts/`, `tests/`) sont en **ESM** (`"type": "module"` dans `package.json`).
- Toute donnée d'entraînement vit dans localStorage et doit être synchronisée par `account.js` (nouvelle table = nouvelle migration) et effacée à la déconnexion (ajouter sa clé à `KEYS`). Une zone qui affiche des données personnelles porte `data-requires-account`.
- Interface et textes en **français**, accessibles : labels, `aria-live` pour les statuts, navigation au clavier, respect de `prefers-reduced-motion`.
- Responsive : vérifier mobile (320 px au minimum, iPhone SE) et desktop. Les tests Playwright couvrent les deux.
- Avant de proposer un commit : la vérification complète doit passer (méthode, § 7).
- **Ne jamais committer ni pousser** sans l'accord explicite du propriétaire.

### Tests

- Les tests Playwright **n'atteignent jamais Supabase**. `tests/fixtures.js` remplace `supabase-config.js` par une configuration vide, et bloque `*.supabase.co` et le CDN du SDK. Option `supabaseMode` : `"local"` (comptes non configurés), `"fake"` (faux SDK, visiteur déconnecté), `"member"` (faux SDK connecté, tables en mémoire dans `window.__fakeSupabaseTables`, vides au début du test et gardées d'une page à l'autre dans sessionStorage, comme le vrai serveur). Il écrit comme PostgREST : `update` filtré ne modifie que les lignes qui correspondent (avec `select`, il renvoie celles-là seules), `insert` d'une ligne existante renvoie `23505`, `updated_at` est un texte à la microseconde, nouveau à chaque écriture ; ses refus (`23514`, `23502`, `PGRST204`) valent pour toutes les écritures. `window.__fakeSupabaseBeforeWrite = (table, action) => …` est appelé juste avant chaque écriture : un test y simule un autre appareil (avec `window.__fakeSupabaseStamp()` pour dater cette écriture) ; `window.__fakeSupabaseKeepFormat = true` simule le déclencheur `training_log_keep_format` (`P0001`) ; `window.__fakeSupabaseMinClient = 1` simule `require_current_client` (en-têtes passés à `createClient`, propres à chaque client : un test crée un client sans en-tête pour jouer une ancienne version). Le faux SDK simule une table absente avec `window.__fakeSupabaseMissing = ["nutrition"]` (init script) : la requête renvoie l'erreur `PGRST205`. Les tests du Dashboard et des programmes utilisent `"member"`.
- On teste depuis le point de vue de l'utilisateur : rôles, labels et textes visibles, pas de sélecteurs CSS fragiles quand on peut l'éviter.
- La fixture fait échouer un test à la moindre exception JavaScript ou au moindre `console.error`. On ne filtre une erreur que de façon étroite et commentée, comme aujourd'hui pour le 404 du document quand le test l'attend.
- Les polices Google sont remplacées par une feuille vide, sauf avec `test.use({ realFonts: true })`. Cette option est **obligatoire pour toute mesure de mise en page** : une police de secours est plus large et produit de faux débordements.
- Projets : `chromium`, `firefox`, `webkit` (desktop 1280 px), `mobile-chrome` (Pixel 7, 412 px), `mobile-safari` (iPhone SE, 320 px). En mobile, les liens du menu ont une flèche décorative (« → HYROX ») et le menu fermé est masqué.
- Les fichiers de test se trouvent dans `tests/` : `navigation`, `dashboard`, `week-view` (vue de la semaine, semaine type de l'accueil), `layout` (textes coupés à 320, 768, 1024 et 1280 px, identifiants uniques), `dashboard-sections` (rubriques du Dashboard, liens profonds, impression), `programs`, `coaching` (objectifs et suivi des séances), `hybrid` (HYROX, 2 séances par jour), `hyrox-formula` (choix de la formule, ancienne adresse, programme imposé), `ranks` (rangs, semi et marathon), `levelup` (démo visiteur, passage de rang d'un membre), `access` (espace membre, vitrine, déconnexion), `universes` (univers visiteur / membre, menus, pied de page, pages auteur), `member-home` (accueil membre), `member-programs` (menu membre, Mes programmes, Historique), `home` (accueil visiteur), `structure` (gabarit des pages programmes), `nutrition` (programme Nutrition : données, calculs, menu, pesées, allergies, table absente), `nutrition-safety` (garde-fous : mineurs, IMC bas, déficit suspendu, protéines plafonnées), `mindset` (programme Mentalité), `rank-volume` (volume des programmes selon le rang), `sync` (synchronisation : deux appareils, panne, déconnexion, horloge décalée), `sync-conflicts` (envoi conditionnel : écriture concurrente, 3 tentatives, données effacées ailleurs, contrôle du format), `legacy-session` (version du site : bandeau, actualisation sans perte, séance en cours, fichier de version en panne, écritures d'une ancienne version refusées), `accuracy` (convergence des ajustements, splits HYROX absents, chronos modifiés), `rhythm` (rythme, nombre de séances, jours de repos, marche et course), `program-focus` (prochaine séance en tête, blocs repliés), `goal-performance` (objectif « Augmenter mes performances »), `optional-performances` (performances facultatives une par une, test de 12 minutes), `session-mode` (charges de Physique, mode séance), `session-validation` (réponse exigée pour chaque exercice, « Tout est réussi », « Non fait », Mentalité), `station-times` (temps réel des stations, séances suivantes ajustées, « Jour 8 » en semaine 2), `session-history` (séance « Non effectuée », objectif d'origine conservé à la modification), `running-limits` (Course : durée maximale stricte des séances, volume réduit et expliqué, test final, verdict stable, analyse refaite à la demande), `coach` (ressenti, bilan de la semaine, semaine allégée, séances manquées, montée de rang, statistiques de l'accueil, courbes), `records` (record jamais compté deux fois, proposition après une séance, +2,5 kg en Force après un bloc réussi), `old-tab` (onglet resté sur une ancienne version : champs restaurés, séances gardées, version future refusée), `session-data` (effort sur 10, durée, fréquence cardiaque, aucune séance perdue, synchronisation des nouvelles données, indicateurs physiologiques), `program-load` (plusieurs programmes : même calendrier que les pages, conflits, répartition proposée, refus d'un second programme d'entraînement, couples d'avant la règle, allègement, fatigue cumulée), `program-states` (fin automatique et délai de grâce, « J'ai terminé ce programme », abandon, Nutrition à côté, couple créé par une fusion bloqué, `config` fusionné), `plan-fingerprints` (empreintes des plans Hybride 1 et 2 séances par jour et HYROX daté, relevées avant R-A, numéros de jour ramenés à la semaine : ne jamais les remplacer sans l'accord du propriétaire ; `config.engine` y est retiré après la validation), `research-plans` (version 2 : course le matin et salle le soir, affûtage de deux semaines, sauts, sortie longue), `account`, `responsive`, `accessibility` (audit axe-core WCAG A/AA de toutes les pages, visiteur et membre, sur `chromium` et `mobile-safari` : les défauts déjà connus sont listés dans `CONNUS`, tout nouveau défaut fait échouer le test).
- **Tests unitaires** (`npm run test:unit`, aussi en CI avant Playwright) : `tests/unit/*.unit.mjs`, avec `node:test`, sans dépendance. `tests/unit/load-scripts.mjs` exécute les scripts de `js/` dans un contexte Node isolé (`vm`, faux `window`, `localStorage` en mémoire, aucun réseau) et renvoie leur `window`. Les objets renvoyés viennent d'un autre contexte : les copier (`{ ...objet }`, `[...tableau]` ou `JSON`) avant un `assert.deepEqual` strict. Le suffixe `.unit.mjs` n'est pas ramassé par Playwright. `exercise-library.unit.mjs` compare une empreinte de la bibliothèque et de `pick` (135 profils × 20 motifs) à celle enregistrée sur `main` avant le lot 6 : elle ne doit changer que si un changement de choix des exercices est voulu et accepté par le propriétaire (Force, HYROX et Hybride en dépendent).

### Outils de Claude Code

- `.claude/settings.json` + `.claude/hooks/garde-fous-git.mjs` : hook qui refuse les commandes Git destructrices ou interdites (`push` vers `main`, poussée forcée, `reset --hard`, `clean -f`, `branch -D`, `stash drop/clear`, `checkout -- .`, `restore .`). Skills, outils (axe-core, Lighthouse) et leur mode d'emploi : `docs/developpement/skills-et-outils.md`.

### Formatage

- `.prettierignore` exclut **temporairement** `*.html`, `css/` et `js/`, qui n'ont jamais été formatés. Le premier passage changerait environ 1 100 lignes et doit se faire dans un commit dédié. Il suffira ensuite de retirer ces trois lignes.
- Ne lancez pas `prettier --write` sur ces fichiers en même temps qu'une modification fonctionnelle : le diff deviendrait illisible.
