# Programme Hybride — design

Date : 2026-12-08 · Statut : à valider par le propriétaire

## Intention

Ajouter un 5ᵉ programme, **Hybride**, le plus exigeant de LUXA FIT : il développe
la course à pied **et** la performance HYROX dans le même bloc, avec **deux
séances par jour** (course le matin, salle le soir), jusqu'à une **course HYROX
datée**. Cible : un athlète avancé qui récupère bien et progresse vite, et qui
veut la progression la plus rapide possible.

Le propriétaire a laissé carte blanche sur le contenu du programme (« le
meilleur programme ») : les choix d'entraînement ci-dessous sont les miens.

## Objectifs, non-objectifs, anti-objectifs

- **Objectifs** : un plan daté de 3 à 24 semaines, deux séances par jour,
  adaptatif (allures, charges, temps de station, tours), avec un objectif
  « Hybride » au Dashboard et l'analyse de faisabilité.
- **Non-objectifs** : pas de migration Supabase, pas de nouvelle table, pas de
  refonte des programmes Course et HYROX, pas de nouvelle feuille CSS.
- **Anti-objectifs** (échec même si « ça marche ») : un programme qui se cumule
  avec Course ou HYROX (trois séances par jour) ; des valeurs inventées quand
  une donnée manque ; une donnée personnelle visible hors zone membre ; deux
  séances dures placées sur deux jours consécutifs sans jour facile entre.

## Approches considérées

| Approche                                                  | Avantage                                         | Inconvénient                                                      |
| --------------------------------------------------------- | ------------------------------------------------ | ----------------------------------------------------------------- |
| **A. Nouvel objectif « Hybride » au Dashboard** (choisie) | Visible et analysé au Dashboard comme les autres | Plus de code (objectifs, Dashboard, tests)                        |
| B. Réutiliser l'objectif HYROX                            | Peu de code                                      | Un objectif pour deux programmes : conflit de verrou et d'abandon |
| C. Objectif stocké dans les réglages du programme         | Autonome, peu de code                            | Absent du Dashboard                                               |

Le propriétaire a choisi **A**.

## Données

Aucune migration : objectifs et journal sont stockés en JSON (`training_goals`,
`training_log`) et synchronisés tels quels par `account.js`.

- **Journal** (`training-log.js`) : ajouter `"hybrid"` à `PROGRAMS`. Ajouter
  `"hybrid"` à la liste de `recentOneRepMax` (les séances de force Hybride
  comptent pour l'estimation du 1RM).
- **Objectif** (`training-goals.js`) : nouveau type `"hybrid"` dans `KINDS` :
  `{ date, start, hyroxTime, distance, runTime }`
  - `hyroxTime` : entier, 2700–14400 s (mêmes bornes que HYROX)
  - `distance` : 5 ou 10 (10 par défaut) ; `runTime` : allure 2:30–15:00 /km
  - `save` : « même cible » = même date, même `hyroxTime`, même distance, même
    `runTime`
  - `assess("hybrid", goal, records)` : appelle `assessHyrox({ date, time: hyroxTime })`
    et `assessRunning({ date, distance, time: runTime })`, renvoie
    `{ kind: "hybrid", verdict: le plus prudent des deux, label, hyrox, running, messages }`
    (messages HYROX puis course). Si l'une des deux analyses est impossible
    (chrono manquant), renvoie `null`.
  - Ancienne clé `luxa-fit-goals-v1` : format inchangé pour les trois types
    existants, on **ajoute** une clé : pas de changement de suffixe.

## Exclusivité

L'Hybride remplace Course et HYROX :

- Page Hybride : la liste « Avant de créer ton programme » contient une étape
  obligatoire « Aucun programme Course ou HYROX en cours » (lien vers la page
  concernée) ; la validation est refusée tant que l'un des deux est actif, avec
  un message d'erreur.
- Pages Course et HYROX : même étape et même refus si l'Hybride est actif.

## Le programme (`js/hybrid-program.js`, global non exposé)

### Prérequis (checklist)

Chronos 5 km et 10 km, 1RM squat / développé couché / soulevé de terre,
chrono HYROX (tous obligatoires) ; profil conseillé. Aucun repli sur des
valeurs par défaut.

### Questionnaire (`[data-program-questionnaire]`)

Division (Open / Pro) et catégorie (Homme / Femme, préremplie depuis le
profil) pour les poids de course ; objectif : date de course, temps HYROX visé,
distance (10 km / 5 km) et chrono visé. Bouton « Valider mon programme
Hybride ». À la validation : `Goals.save("hybrid", …)` puis
`Log.activate("hybrid", { division, gender })`, puis `lock.reveal()`.
L'objectif du Dashboard et celui de la page sont le même : si un objectif
Hybride existe déjà, il préremplit le questionnaire.

### Calendrier

`Goals.schedule(goal, 3, 24)`. Modèle de semaines comme HYROX
(`planTemplates`) : vagues de 3 semaines de charge + 1 allégée ;
avant-dernière semaine = **simulation**, dernière = **affûtage + course**.
Identifiant de plan = `schedule.plan`.

### Principe : « jours durs durs, jours faciles faciles »

Les séances dures du matin et du soir sont groupées le même jour, pour que les
jours faciles restent vraiment faciles. Jamais deux jours durs de suite.

| Jour     | Matin · course                                                                        | Soir · salle                                                                           | Charge |
| -------- | ------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- | ------ |
| Lundi    | VMA : 5→8 × 1000 m allure intervalles (VDOT), récup 90 s                              | Force jambes : squat (vague 72,5→85 % 1RM) + sled push / pull lourds                   | Dur    |
| Mardi    | Footing facile 45→65 min + 6 accélérations                                            | Moteur : SkiErg + rameur fractionnés, wall balls, développé couché, tractions          | Modéré |
| Mercredi | Seuil : 3→5 × 2 km allure seuil (VDOT), récup 2 min                                   | Chaîne postérieure : soulevé de terre (vague 70→82,5 %), farmers carry, sandbag lunges | Dur    |
| Jeudi    | Footing facile 40→55 min                                                              | Lacunes : 2 stations les plus faibles (technique + temps visé), gainage                | Facile |
| Vendredi | Allure HYROX : 5→8 × 1 km allure HYROX + 15 wall balls entre                          | Tours hybrides : 5→8 × (1 km + station), stations dans l'ordre des lacunes             | Dur    |
| Samedi   | Sortie longue 70→100 min facile, dernières 15 min à allure 10 km (semaines de charge) | Mobilité 30 min + gainage                                                              | Facile |
| Dimanche | Repos complet                                                                         | —                                                                                      | —      |

- **Semaine allégée** : volumes −40 %, pas de VMA (footing + accélérations),
  charges −10 points de %, tours hybrides réduits.
- **Semaine de simulation** : vendredi soir = simulation complète
  8 × (1 km + station) à allure HYROX ; samedi sortie longue raccourcie.
- **Semaine d'affûtage** : lundi à jeudi en volume −50 % avec rappels d'allure
  courts ; vendredi activation 20 min ; samedi « Jour de course » (temps visé).
  Si la date de course n'est pas un samedi, le libellé indique la date réelle.

### Intensités et adaptation

- **Allures** : VDOT du meilleur des chronos (via `Goals.currentRunTime` pour la
  distance visée), allures Daniels (`LuxaTrainingScience.paces`). Le VDOT
  d'entraînement monte d'un point toutes les **3 semaines** (Course : 4), sans
  dépasser celui de l'objectif. Allure HYROX = (temps HYROX du plan × 0,5) / 8,
  jamais plus rapide que l'allure seuil.
- **Charges** : % du 1RM arrondis à 2,5 kg, 2 répétitions en réserve. Sleds au
  poids de course + 15 % les semaines de charge (au poids de course en
  simulation ou avec un profil prudent).
- **Temps de station** : répartition du temps visé comme le programme HYROX ;
  lacunes tirées de `luxaHyroxRaceData.analyze` si des splits existent, sinon
  ordre par défaut (wall balls, sled push, burpees).
- **Adaptation** (programme `"hybrid"`) : `speedAdjustment` (allures),
  `strengthAdjustment` par mouvement, `timeAdjustment` par station,
  `roundsCap("hybrid", "hybrid-rounds")`. Appliquée à partir de la semaine en
  cours, comme ailleurs.
- **Profil** : `conservative` plafonne les charges à 70 % ; limitations
  signalées par `profile-notice.js` (contexte `hybride`).

### Affichage et validation

Même structure que les autres programmes : une carte par semaine (sélecteur de
semaine, ouverture sur la semaine en cours), puis un bloc par **jour**
(« Jour 1 · Lundi ») contenant **deux** sous-blocs « Matin · … » et
« Soir · … », chacun avec son tableau et son propre « Valider ma séance ».
Identité des séances : `day = 2 × indexDuJour + (0 matin | 1 soir)` (≤ 13, la
limite du journal est 14). Sur mobile, le carrousel reste **un jour par écran**
(6 ou 7 pastilles) ; une pastille est cochée quand **les deux** séances du jour
sont validées (petite extension de `LuxaSessionTracker.carousel`, qui ne
regarde aujourd'hui que le premier bloc). Recalcul à chaque
`luxafit:trainingchange`, comme les autres.

## Dashboard

- 4ᵉ carte `data-goal-card="hybrid"` dans « Améliorer mes performances » :
  temps HYROX visé, distance + chrono course visés, date ; lien « Ouvrir mon
  programme Hybride ».
- `goals-dashboard.js` : `"hybrid"` dans les listes de types, `PROGRAM_LABELS`
  et `PROGRAM_PAGES` ; rapport avec **deux** barres de progression (HYROX et
  course) ; verrou quand le programme est validé.
- Statistiques : « Hybride » dans la répartition des séances.

## Page et site

- Nouvelle page `hybride.html` (canonical `/hybride`, en-tête et pied communs),
  zone privée `data-requires-account="hybride"` ; vitrine `account-gate.js`
  avec un contexte `hybride`.
- Lien « Hybride » après « HYROX » dans le menu et le pied de page des 12 pages
  (dont `404.html` en chemins absolus), carte dans la grille de l'accueil
  (« Les cinq programmes »), dans `training.html`, `compte.html`,
  `account-gate.js` (`PROGRAMS`) et `athlete-profile.js` (liens).
- `sitemap.xml` : ajouter `/hybride`. `.assetsignore` couvre déjà `*.html`.
- Ordre des scripts : celui de `hyrox.html`, avec `hybrid-program.js` à la
  place de `hyrox-program.js` (sans `hyrox-dashboard.js`).
- Note de sécurité sur la page : volume très élevé, sommeil et alimentation
  prioritaires, alléger en cas de fatigue persistante ou de douleur.

## Tests (Playwright, `supabaseMode: "member"`)

- `programs` : le questionnaire génère le plan ; deux séances par jour avec
  deux validations ; validation d'une séance du soir qui adapte la suite ;
  abandon ; refus si Course ou HYROX est actif (et l'inverse).
- `coaching` : carte objectif Hybride, verdict, verrou.
- `access` : vitrine sur `/hybride.html` pour un visiteur.
- `fixtures` / `navigation` : nouvelle page dans la liste.
- `responsive` : menu à 6 programmes sans débordement (`realFonts: true`),
  desktop et 320 px.

## Documentation

`CLAUDE.md` (12 pages, 5 programmes, contexte `hybride`), `README.md` (règles
métier du programme Hybride).

## Laissé au constructeur

- Partage des constantes de stations (`STATIONS`, `RACE_WEIGHTS`) : les
  exposer depuis un module existant plutôt que les copier, si c'est simple ;
  sinon copie commentée.
- Textes exacts des intros de séance et du hero de la page.
- Progression semaine par semaine exacte à l'intérieur des fourchettes
  ci-dessus.
