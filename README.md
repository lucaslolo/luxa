# LUXA FIT

Site personnel de coaching sportif, en français : musculation, force (SBD), course à pied et HYROX, avec nutrition et mentalité.

- **En ligne** : <https://luxa.lucaslolo1312.workers.dev> (Cloudflare Workers).
- **Visiteur** : le parcours et les records de l'auteur, et la semaine type de chaque programme.
- **Membre connecté** : son profil, ses records, ses objectifs datés, des programmes qui s'adaptent à ses séances, son historique. Les données sont synchronisées avec Supabase.

Le site est entièrement statique : ni framework, ni étape de construction.

Dans ce document, « Dashboard » désigne la page « Mes données » (`dashboard.html`) et « Historique » la page « Progression » (`historique.html`), qui réunit aussi les objectifs et les badges.

## Où trouver quoi

| Document                                                                           | Contenu                                                                                                      |
| ---------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| `README.md` (ce fichier)                                                           | installation, fichiers, règles de calcul des programmes, comptes                                             |
| [`CLAUDE.md`](CLAUDE.md)                                                           | méthode, règles strictes, commandes, migrations, déploiement ; le détail technique est dans `.claude/rules/` |
| [`docs/suivi-projet.md`](docs/suivi-projet.md)                                     | ce qui est en ligne, ce qui est en préparation, décisions en attente                                         |
| [`docs/developpement/skills-et-outils.md`](docs/developpement/skills-et-outils.md) | outils de développement et garde-fous                                                                        |
| `docs/superpowers/`                                                                | conceptions et plans d'origine, datés : l'état au jour de leur rédaction                                     |

## Lancer le site en local

Node.js est nécessaire.

```sh
npm install           # outils de développement uniquement
npm run serve         # http://localhost:4173
npm run lint          # ESLint
npm run format:check  # Prettier
npm run test:unit     # calculs seuls (node:test, quelques secondes)
npx playwright test --project=chromium --workers=2   # un navigateur
```

Les cinq projets de test sont `chromium`, `firefox`, `webkit`, `mobile-chrome` et `mobile-safari`. `npm run check` lance tout en même temps et peut saturer la mémoire de la machine. Les tests n'atteignent jamais la vraie base.

## Pages

| Page                                        | Visiteur                                                                | Membre                                                                                             |
| ------------------------------------------- | ----------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| `index.html`                                | récit, photos des débuts et d'aujourd'hui, programmes et semaines types | son programme, sa prochaine séance, son objectif, ses rangs                                        |
| `training.html`                             | présentation des programmes d'entraînement                              | les quatre programmes                                                                              |
| `physique.html` (Musculation), `force.html` | parcours de l'auteur                                                    | le programme, ses séances et leur validation                                                       |
| `course.html`, `hyrox.html`                 | parcours de l'auteur                                                    | de même ; HYROX propose 1 ou 2 séances par jour, l'analyse des temps et la progression par station |
| `nutrition.html`                            | approche personnelle                                                    | cible du jour, menu de 4 repas, pesées                                                             |
| `mentalite.html`                            | repères personnels                                                      | « Bientôt disponible » (un programme déjà validé reste affiché)                                    |
| `programmes.html`                           | vitrine                                                                 | « Mes programmes » : en cours, ou à choisir ; bouton « Abandonner »                                |
| `dashboard.html`                            | vitrine                                                                 | profil, records, objectifs, alimentation, temps HYROX, indicateurs physiologiques, courbes         |
| `classements.html`                          | podium des membres, puis vitrine                                        | podium des membres et rangs, remplis avec les records du Dashboard ; stations HYROX, seuils        |
| `membre.html`                               | page publique d'un membre du podium                                     | la même                                                                                            |
| `historique.html`                           | vitrine                                                                 | courbes, records, stations HYROX, programmes en cours ou terminés                                  |
| `compte.html`                               | connexion et inscription                                                | onglets Compte (identité, synchronisation), Ma page, Historique et Effacer                         |
| `installer.html`                            | installer LUXA sur l'écran d'accueil, iPhone et Android                 | de même                                                                                            |
| `404.html`, `hybride.html`                  | page d'erreur ; ancienne adresse d'Hybride, renvoyée vers `hyrox.html`  | de même                                                                                            |

L'en-tête est commun à toutes les pages. Pour un membre, toucher son nom ouvre « Mon compte » et « Se déconnecter ».

## Scripts (`js/`)

Le détail des modules et de leur ordre de chargement est dans `.claude/rules/javascript.md` et `.claude/rules/html-css.md`.

- **Programmes** : `physique-program.js`, `sbd-program.js` (Force), `running-program.js`, `hyrox-program.js` (1 séance par jour), `hybrid-program.js` (2 séances par jour), `hyrox-formula.js` (choix entre les deux), `nutrition-program.js`, `mindset-program.js`.
- **Règles communes aux programmes** : `program-rhythm.js` (rythme, jours de repos), `program-lock.js` (validation, abandon), `program-coach.js` (bilan de la semaine), `program-load.js` (plusieurs programmes), `program-focus.js` et `program-week-picker.js` (affichage), `program-result.js` (résultat final et bilan), `weekly-km.js` (kilomètres par semaine, HYROX).
- **Séances** : `session-tracker.js` (valider), `session-mode.js` (plein écran), `session-visuals.js` (barre, cadran ou badge de chaque exercice), `session-records.js` (nouveaux records).
- **Données** : `training-log.js` (journal), `training-goals.js` (objectifs), `performance.js` (records et rangs), `athlete-profile.js`, `hyrox-race-data.js`, `hyrox-stations.js`, `nutrition-data.js`, `physiology.js`.
- **Bibliothèques de contenu et calculs** : `exercise-library.js`, `training-science.js`, `physique-engine.js` (pas encore utilisé), `nutrition-science.js`, `meal-library.js`, `mindset-data.js`.
- **Compte** : `account.js` (connexion et synchronisation), `account-gate.js` (accès aux zones privées), `account-page.js`, `account-history.js`, `supabase-config.js`.
- **Pages et affichage** : `main.js` (menus, menu du compte, écran de chargement), `member-home.js`, `member-programs.js`, `goals-dashboard.js`, `performance-drawings.js` (barre, cadran, badge), `performance-visuals.js`, `hyrox-times.js`, `hyrox-dashboard.js`, `nutrition-preferences.js`, `profile-notice.js`, `training-charts.js`, `week-board.js`, `rank-levelup.js`, `duration-picker.js`, `mobile-carousels.js`.

## Autres fichiers

- `css/style.css` : la seule feuille de style (sombre et lime ; course en bleu, salle en lime).
- `assets/luxa-logo.png` : seule source du logo ; `luxa-logo-chrome.webp`, `luxa-logo-chrome-sm.webp`, `og-image.jpg` et les icônes en sont tirés.
- `assets/rangs-sbd.webp`, `rangs-course.webp`, `rangs-hyrox-coureur.webp`, `rangs-musculation.webp` : badges de rang (`sbd` : Force). Une planche par sport, six cases de 192 × 192 px dans l'ordre Bronze, Argent, Or, Elite, Champion, Chad, et `rang-ultime-sbd.webp`, `-course`, `-hyrox-coureur`, `-musculation` pour Ultime ; `css/style.css` (`.rank-…`) choisit la planche et la case. Les images sont en cache une semaine : pour en changer une, lui donner un nouveau nom de fichier.
- `assets/badge-<musculation|sbd|course|hyrox-coureur>-<rang>.webp` : les mêmes badges en 560 × 560 px, un fichier par rang, chargés seulement par l'animation de passage de rang (`js/rank-show.js`).
- `assets/son-badge-<rang>.mp3` : le son de cette animation, un fichier par rang (`js/rank-sound.js`). Fabriqués pour LUXA FIT, sans extrait existant. Comme les images, ils sont en cache une semaine : pour en changer un, lui donner un nouveau nom.
- `assets/station-<clé>-<rang>.webp` : badges des huit stations HYROX, en 192 × 192 px, un fichier par station et par rang (`js/rank-badges.js`) ; `assets/badge-station-<clé>-<rang>.webp` : les mêmes en 560 × 560 px, chargés seulement par l'animation (`js/rank-show.js`). `runRoxzone` : la course HYROX avec la Roxzone. Athlète et matériel modélisés en 3D pour LUXA FIT, à partir du corps MakeHuman (licence CC0).
- `assets/mouvement-<bench|squat|deadlift>-<rang>.webp` et `assets/distance-<fiveKm|tenKm|halfMarathon|marathon>-<rang>.webp` : badges de chaque mouvement et de chaque distance, en 192 × 192 px ; `assets/badge-mouvement-…` et `assets/badge-distance-…` : les mêmes en 560 × 560 px, pour l'animation.
- `assets/plats/` : à créer pour les photos des plats (voir « Photos des plats ») ; aucune n'est encore fournie.
- `supabase/migrations/` : schéma de la base.
- `wrangler.jsonc`, `.assetsignore` (fichiers publiés), `_headers` (sécurité et cache), `version.json` (version du site), `site.webmanifest`, `robots.txt`, `sitemap.xml`.

**Vocabulaire** : dans ce document, « Physique » désigne le programme affiché « Musculation », « SBD » le programme Force, et « Hybride » la formule HYROX à 2 séances par jour. Avec Course et HYROX (1 séance par jour), cela fait cinq programmes d'entraînement sur quatre pages.

## Comment les programmes sont construits

- **Physique** : split choisi selon le nombre de séances (full body, haut/bas, push/pull/legs), séries et répétitions selon l'objectif (« Augmenter mes performances » : 4 × 5 à 8 sur les mouvements de base, 2 × 10 à 12 en isolation), +1 série pour le muscle prioritaire, double progression et bloc de 4 semaines avec semaine allégée.
- **SBD** : périodisation ondulée (jour lourd, jour de volume, variante technique), charges en % du 1RM et RPE cible, décharge en semaine 4.
- **Course** : objectif 5 km, 10 km, semi-marathon ou marathon. Allures calculées par le VDOT (Jack Daniels) à partir du record de la distance, ou à défaut estimées depuis les autres chronos (+3 % au-delà du double de la distance connue, +6 % au-delà du quadruple). Progression du volume avec semaine de récupération toutes les 3 ou 4 semaines. Semi et marathon : fractions de 1 km et tempo une semaine sur deux, sortie longue allongée jusqu'à 20 km (semi) ou 32 km (marathon), au plus 55 % du volume et dans la limite de durée ci-dessous, et terminée à allure course en fin de préparation ; le marathon a deux semaines d'affûtage. Un marathon préparé en moins de 12 semaines, ou avec moins de 25 km par semaine, est au mieux « ambitieux » (semi : 8 semaines, 15 km).
  - **Durée des séances** (échauffement et retour au calme compris) : footing 75 min au plus (rappel d'allure compris), séance rapide 90 min, sortie longue 2 h (5 et 10 km), 2 h 30 (semi) ou 3 h (marathon). Le test final et la course n'ont pas de plafond. Dans un tempo, la partie au seuil dure au plus 20 min (Bronze, Argent), 25 min (Or) ou 30 min (Elite et plus) et 10 % des kilomètres de la semaine (au moins 10 min) ; le reste se court en endurance.
  - **Volume déclaré** : les kilomètres qui ne tiennent pas dans une séance passent sur les footings, puis sur les séances rapides (en endurance). S'il n'y a plus de place, c'est le volume de la semaine qui baisse : aucune séance ne dépasse sa durée maximale pour garder les kilomètres déclarés. Sous le volume déclaré, l'encadré « Volume hebdomadaire réduit » l'explique et conseille d'ajouter une sortie (sauf à 6 sorties, le maximum). L'objectif et les chronos enregistrés ne changent pas. Les semaines allégées et l'affûtage se calculent sur le volume réellement prévu.
  - Ces durées sont des **repères de prudence du site**, pas des seuils médicaux : les 3 h au marathon viennent surtout de l'avis d'entraîneurs.
  - **Analyse datée** : à l'enregistrement de l'objectif, le chrono du moment et la projection sont gardés avec leur date. Le verdict ne change donc pas parce que le temps passe. Si un chrono change, la page propose « Refaire l'analyse » ; rien n'est recalculé sans ce clic, sauf « Déjà atteint » dès qu'un chrono bat l'objectif. Un objectif plus ancien, sans analyse gardée, est jugé depuis le départ de son plan.
  - **Test final** : si l'objectif est peu réaliste, le test (ou la course) vise la projection, jamais plus lente que le chrono actuel. L'objectif affiché et les allures d'entraînement ne changent pas.
- **HYROX** : part des splits (course, 8 stations, roxzone) et du rang visé (par défaut le rang suivant). Le chrono du rang est réparti en temps cibles par segment, en gardant les segments déjà assez rapides ; les 3 plus gros écarts deviennent les lacunes travaillées chaque semaine. Le rang actuel fixe le volume (voir « Volume selon le rang » ; 4 à 6 séances, intervalles, tours hybrides, simulation). Squat et développé couché sont comparés au poids de corps pour choisir entre traîneaux lourds ou au poids de course, et ajouter du renforcement du haut du corps ; les allures viennent des chronos 5 km et 10 km. Au-delà de 8 % à gagner, le bloc vise une étape intermédiaire (−6 %).
- **Sans chrono** (Course et HYROX) : un chrono manquant est estimé à partir des autres chronos de course, à défaut à partir du **test de 12 minutes** du Dashboard (distance de 1 000 à 4 800 m, convertie en VDOT, avec les mêmes marges que ci-dessus : +3 % au-delà du double de la distance, +6 % au-delà du quadruple). Ce test n'est plus proposé à la saisie depuis la version 105 : seuls les tests déjà enregistrés servent encore. Chrono HYROX estimé : 1,85 × le 10 km, le rapport des seuils de rangs du site, 4 h au plus ; les stations ne sont pas mesurées, c'est un ordre de grandeur. Une estimation est signalée comme telle, ne donne aucun rang (le volume part de Bronze) et disparaît dès qu'un vrai chrono est enregistré. Hybride demande toujours de vrais chronos.
- **HYROX, 2 séances par jour** (« Hybride » dans ce document, réuni avec HYROX sur `hyrox.html`) : course le matin, salle le soir, six jours sur sept (7e jour repos), jusqu'à une course HYROX datée (3 à 24 semaines). Point de départ : chronos 5 km et 10 km, 1RM des trois mouvements et chrono HYROX, tous obligatoires. Le volume dépend du rang (voir « Volume selon le rang »). Semaine type complète, celle du rang Chad (jour 1 = jour du départ) : jour 1 VMA (5 à 8 × 1000 m) + squat et traîneaux lourds ; jour 2 footing 45 à 65 min + moteur (SkiErg, rameur, wall balls, développé couché, tractions) ; jour 3 seuil (3 à 5 × 2 km) + soulevé de terre, farmers, sandbag lunges ; jour 4 footing 40 à 55 min + deux stations les plus faibles et gainage ; jour 5 footing d'activation de 30 min + tours hybrides (5 à 8 × 1 km + station : l'allure HYROX n'est courue qu'une fois dans la journée) ; jour 6 sortie longue 70 à 100 min (15 dernières minutes à allure 10 km en semaine de charge) + mobilité. Les séances dures sont groupées (jours 1, 3 et 5) : jamais deux jours durs de suite. Chaque jour affiche sa nature (jour dur, facile, allégé, de course) ; le matin et le soir sont deux blocs distincts, chacun avec son intensité (intense, modéré, facile, récupération), séparés par l'écart conseillé (6 h et un repas avant une séance du soir intense, sinon 4 h). Vagues de 3 semaines de charge + 1 allégée (volume −40 %, pas de VMA, charges −10 points de %) ; avant-dernière semaine = simulation (8 × 1 km + station) ; dernière = affûtage (volume −50 %, activation la veille, course le jour 6, calé sur la date réelle). Charges : % du 1RM arrondis à 2,5 kg (squat 72,5 → 85 %, développé couché 70 → 80 %, soulevé de terre 70 → 82,5 %), 2 répétitions en réserve, plafonnées à 70 % si le profil demande de la prudence ; traîneaux au poids de course + 15 % les semaines de charge (sans surcharge en simulation ni avec un profil prudent). **Temps cibles** : le plan vise les temps de l'objectif, même jugés peu réalistes. VDOT et chrono HYROX de chaque semaine montent linéairement du niveau actuel (semaine 1) jusqu'à l'objectif, atteint à la dernière semaine de charge (simulation et affûtage à l'objectif ; jamais en dessous du niveau actuel) ; allure HYROX = temps HYROX de la semaine × 0,5 / 8, jamais plus rapide que le seuil, et temps de station répartis semaine par semaine. Si l'analyse juge un des temps « peu réaliste », un message en tête du plan l'explique (« Ton programme vise tes temps cibles… », marche par semaine, date réaliste), sans pop-up ni couleur d'alerte. Chaque séance validée affiche son verdict : réussie (tous les objectifs), partielle (au moins la moitié) ou ratée. **Ça devient trop dur** : si, sur les 3 dernières séances validées du plan (hors footings faciles et mobilité), au moins 2 sont ratées ou la vitesse de course moyenne est sous 95 % du prévu, et si adapter change vraiment quelque chose (un temps visé plus ambitieux que la projection de l'analyse), un encadré propose « Adapter le programme » (à partir de la semaine en cours, la montée part de la valeur de cette semaine et vise la projection de l'analyse, jamais plus ambitieuse que l'objectif ; semaines passées inchangées ; plus de message sur les temps cibles ; un bandeau « Programme adapté le … » permet de revenir aux temps cibles) ou « Garder mes temps cibles ». Après un choix (garder, ou revenir aux temps cibles), l'encadré ne revient qu'avec au moins 2 nouvelles séances prises en compte (hors footings faciles et mobilité), dont au moins une ratée ou une vitesse moyenne sous 95 % sur ces seules séances : les anciens échecs ne suffisent plus. La projection visée en mode adapté est calculée le jour du choix (date du jour → date de course), puis figée dans les réglages. Juste après l'adaptation, le facteur d'allure tiré des dernières séances (plus lentes que prévu) s'applique encore en plus de la cible adaptée : les allures peuvent être un peu plus lentes pendant quelques séances, le temps que de nouvelles séances le recalculent. Sur la page Hybride, la phrase de l'analyse « Le programme vise … pour cette course » (propre au programme HYROX) devient « Le programme Hybride vise quand même … » (ou la cible adaptée). Le choix est enregistré dans les réglages du programme validé (`mode`, `adaptedFrom`, `adaptedHyrox`, `adaptedVdot`, `adaptedOn`, `keptAt`), donc synchronisé avec le compte ; l'objectif du Dashboard n'est jamais modifié. Temps de station répartis comme en HYROX ; lacunes tirées des splits, sinon wall balls et sled push. Adaptation par les séances validées (allures, charges, temps de station, tours hybrides) dans les mêmes bornes que les autres programmes. Un programme Hybride ne se cumule pas avec Course ni HYROX : la validation est refusée tant que l'un des deux est actif, et inversement.

### Rythme, séances et jours de repos (js/program-rhythm.js)

Les questionnaires des cinq programmes d'entraînement commencent par les mêmes choix, libres à tous les rangs, Chad compris. Le rang ne fait que proposer. Les réponses sont figées à la validation (`rhythm`, `sessions`, `rest` dans les réglages du programme), sauf les jours de repos, modifiables à tout moment. Un programme validé avant cette règle n'a pas ces réglages et ne change pas.

- **Rythme** : « Performance » garde le volume du rang ; « Équilibré » prend le volume du rang juste en dessous (Bronze reste Bronze ; Physique sans records : dosage d'Argent) ; « En douceur » prend le volume de Bronze avec des efforts faciles. Proposition : « En douceur » si l'objectif du profil est la remise en forme ou la santé, « Équilibré » pour un débutant, sinon « Performance ».
- **Séances par semaine** : Physique, Course et HYROX 2 à 6, Force 2 à 5, Hybride 3 à 6 jours avec une ou deux séances par jour.
- **Jours de repos** : aucune séance ces jours-là. Les séances se répartissent le plus régulièrement possible sur les autres jours ; sans jour coché, la répartition de « Dates des séances » s'applique. Il faut laisser au moins autant de jours que de séances. Le bandeau du programme validé permet de les changer : seules les dates bougent.
- **Jours de congé** : le 25 décembre 2026 et le 1er janvier 2027 (`DAYS_OFF`, à la demande du propriétaire), les séances prévues sont annulées pour tous les membres, dans les cinq programmes. Elles ne sont pas déplacées et ne comptent ni comme prévues ni comme manquées (« Ma semaine », bilan, régularité). Une séance déjà validée garde son contenu, et une course ou un test final prévu ce jour-là a lieu. Les kilomètres affichés pour la semaine comptent encore ces séances. Un plan daté dont tout le reste est fait se clôture 7 jours après sa date de fin, et non aussitôt.
- **Plans datés** : la course ou le test tombe le dernier jour de la dernière semaine, même un jour de repos. En HYROX, la semaine de course perd une séance si les jours de repos ne laissent pas la place.

« En douceur », programme par programme :

- **Course** : marche et course en alternance, sans chrono ni temps visé (aucun record demandé). 12 semaines, de 8 × (1 min de course + 2 min de marche) à 30 minutes sans s'arrêter ; 8 ou 4 semaines selon le point de départ ; puis 30 à 40 minutes entretenues. Trois courses au plus par semaine, les autres séances sont de la marche active.
- **Force** : charges plafonnées à 70 % et 5 répétitions au moins, pas de barre visée ni de semaine de test. Sans 1RM, les charges sont libres, réglées au ressenti, et se notent à la validation.
- **Physique** : 3 séries au plus, 8 répétitions au moins, 3 répétitions en réserve au moins ; corps entier jusqu'à 3 séances.
- **HYROX** : niveau Bronze, charges plafonnées à 70 %, intervalles jamais plus rapides que l'allure 10 km.
- **Hybride** : volume Bronze, pas de VMA, charges plafonnées à 70 %, une séance par jour proposée, et le plan vise les temps atteignables de l'analyse au lieu des temps cibles.

Avec moins de séances, les moins importantes disparaissent. HYROX garde dans l'ordre : force et tours hybrides, course de qualité, footing, lacunes, allure de course (les lacunes passent dans la séance de force sous 5 séances). Hybride garde : 3 jours = 1, 3 et 5 de la semaine type ; 4 = plus la sortie longue ; 5 = plus le moteur ; 6 = tout. Avec une seule séance par jour : course, moteur, force, footing, tours hybrides, sortie longue.

### Volume selon le rang

Les cinq programmes d'entraînement dosent leur volume selon le rang actuel du membre (celui de « Mes niveaux d'entraînement » ; sous le premier seuil : Bronze). Le rang est **figé à la validation** (`rank` dans les réglages du programme). Si le membre monte de rang, la page propose de passer au nouveau volume **à partir de la semaine suivante** (`nextRank`, `rankFrom`), sans abandonner le programme ; il peut aussi garder son volume (`rankKept`). La proposition n'apparaît pas quand le bilan conseille d'alléger. Un programme validé avant cette règle n'a pas de rang et garde son ancien volume tant que le membre n'accepte pas cette proposition. Le nombre de séances, lui, est choisi par le membre (voir « Rythme, séances et jours de repos ») : les nombres ci-dessous sont ceux proposés, au rythme « Performance ».

- **Hybride** (rang le plus bas entre Course et HYROX) : 7 séances par semaine en Bronze, 8 en Argent, 9 en Or, 11 en Elite, 12 en Champion et Chad. De Bronze à Or, VMA et seuil alternent une semaine de charge sur deux et les deux stations les plus faibles passent dans la séance « Moteur ».

| Hybride (début → pic) | Bronze  | Argent  | Or      | Elite   | Champion | Chad     |
| --------------------- | ------- | ------- | ------- | ------- | -------- | -------- |
| VMA (× 1000 m)        | 3 → 5   | 4 → 5   | 4 → 6   | 4 → 6   | 5 → 7    | 5 → 8    |
| Seuil (× 2 km)        | 2 → 3   | 2 → 3   | 2 → 4   | 2 → 4   | 3 → 4    | 3 → 5    |
| Footing jour 2 (min)  | —       | 30 → 40 | 35 → 50 | 40 → 55 | 45 → 60  | 45 → 65  |
| Footing jour 4 (min)  | 25 → 35 | 30 → 40 | 35 → 45 | 35 → 45 | 40 → 50  | 40 → 55  |
| Tours hybrides        | 2 → 4   | 3 → 5   | 4 → 6   | 4 → 6   | 5 → 7    | 5 → 8    |
| Sortie longue (min)   | 40 → 60 | 50 → 70 | 60 → 85 | 65 → 90 | 70 → 95  | 70 → 100 |
| Simulation (tours)    | 4       | 6       | 6       | 8       | 8        | 8        |
| Squat, pic (% 1RM)    | 75      | 77,5    | 80      | 82,5    | 85       | 85       |

- **HYROX** (rang HYROX) : 4 séances de Bronze à Or, 5 en Elite et Champion, 6 en Chad. Le rang visé ne fixe que les temps cibles.
- **Course** (rang Course) : volume plafonné à × 1,3 / 1,4 / 1,5 / 1,6 / 1,7 / 1,8 du volume de départ (Bronze → Chad), sans descendre sous 20 km par semaine pour un 5 km, 28 pour un 10 km, 40 pour un semi et 55 pour un marathon. Les répétitions augmentent avec le rang ; la deuxième séance rapide (tempo, 5 ou 6 sorties) n'apparaît qu'à partir d'Or.
- **Force** (rang Force) : niveau proposé « Débutant » jusqu'à Argent, « Intermédiaire et avancé » à partir d'Or (modifiable). Séries lourdes / volume / renforcement : Bronze −1 / −1 / −1, Argent 0 / 0 / −1, Or inchangé, Elite 0 / +1 / 0, Champion +1 / +1 / 0, Chad +1 / +1 / +1, hors semaine de décharge.
- **Physique** (rang Force) : séries des mouvements de base / isolation : Bronze −1 / −1, Argent 0 / −1, Or inchangé, Elite +1 / 0, Champion et Chad +1 / +1 (séries ajoutées seulement à partir de 60 min) ; une répétition en réserve de plus jusqu'à Argent, une de moins en Chad. Sans records, l'expérience du profil suffit.

### Version 2 des plans et sources

Les programmes HYROX (les deux formules) et Course validés depuis cette révision portent `config.engine` = `hybrid-2`, `hyrox-2` ou `running-2`. **Un programme validé avant garde exactement son plan** (vérifié par `tests/plan-fingerprints.spec.js`) ; pour profiter du nouveau contenu, il faut valider un nouveau programme. Force et Physique ne changent pas. Les règles décrites plus haut restent valables, sauf :

- **HYROX, 2 séances par jour : course le matin, salle le soir, les cinq premiers jours, à tous les rangs.** De Bronze à Or, un footing court s'ajoute les matins qui étaient vides et la séance « Lacunes » les soirs vides (11 séances en Bronze et Argent, 12 à partir d'Or, au lieu de 7 à 11). Avec une seule séance par jour, VMA et seuil alternent à tous les rangs et les lacunes passent dans « Moteur ».

| Course du matin (début → pic) | Bronze    | Argent    | Or          | Elite et plus |
| ----------------------------- | --------- | --------- | ----------- | ------------- |
| Footing jour 2 (min)          | 20 → 30   | 30 → 40   | 35 → 50     | inchangé      |
| Footing jour 3 (min)          | 20 → 25   | 20 → 30   | 25 → 35     | seuil         |
| Activation jour 5 (min)       | 20        | 20        | 25          | 30            |
| Squat (% 1RM)                 | 70 → 77,5 | 72,5 → 80 | 77,5 → 82,5 | 80 → 85       |

- **Affûtage** (HYROX, 10 km et semi ; plans d'au moins 8 semaines) : deux semaines au lieu d'une. HYROX : volume −40 % puis −60 %, allures inchangées, charges presque inchangées, plus de stations les deux derniers jours. Course : 75 % du volume, puis une semaine de course réduite de moitié (course non réductible) ; la séance rapide reste, plus courte.
- **Simulation** environ deux semaines avant la course au lieu d'une, dans une semaine à −25 % de volume. Une semaine allégée qui tomberait juste avant devient une semaine de charge.
- **Tours hybrides** : lacunes d'abord, puis, en seconde moitié de préparation, stations dans l'ordre de la course, en alternant début (depuis le SkiErg) et fin (jusqu'aux wall balls).
- **Sauts pogo** (3 × 10) avant le squat les semaines de charge, à partir d'Argent ; jamais avec un profil prudent ou à faible impact, ni « En douceur ».
- **Sortie longue** (HYROX, 2 séances par jour) : jamais plus de 10 % de plus que la semaine de charge précédente.
- **HYROX, 1 séance par jour** avec course datée : mêmes affûtage et simulation, soulevé de terre +5 points de %, pas d'exercice secondaire pendant l'affûtage.

Ce que disent les études, et leurs limites :

- HYROX, 11 athlètes loisir : environ 60 % du temps en course ; le temps final suit la VO2max (ρ = −0,71) et le volume d'endurance (ρ = −0,68), pas la force de préhension ni le volume de musculation. Petit groupe : des liens, pas des preuves de cause. [Brandt 2025](https://pmc.ncbi.nlm.nih.gov/articles/PMC11994925/)
- Affûtage, 14 études d'endurance : meilleurs effets sur 8 à 14 jours, avec 41 à 60 % de volume en moins et la même intensité. [Wang 2023](https://pmc.ncbi.nlm.nih.gov/articles/PMC10171681/)
- Économie de course, 31 études : effet des charges lourdes (≥ 80 %), plus grand encore associées à d'autres méthodes comme les sauts. [Llanos-Lagos 2024](https://pmc.ncbi.nlm.nih.gov/articles/PMC11052887/)
- Course et musculation le même jour : chez les sportifs entraînés, la gêne sur la force des jambes n'apparaît que si les deux sont faites dans la même séance. L'écart de 4 à 6 h du site est une marge de prudence. [Petré 2021](https://pmc.ncbi.nlm.nih.gov/articles/PMC8053170/)
- Blessures, environ 5 200 coureurs : une sortie plus longue de plus de 10 % que la plus longue des 30 derniers jours est associée à plus de blessures. Étude d'observation. [Frandsen 2025](https://pmc.ncbi.nlm.nih.gov/articles/PMC12421110/)
- Powerlifting : les athlètes réduisent le volume (souvent de 40 à 60 %) avant l'épreuve et gardent l'intensité, sans protocole prouvé ; Force le fait déjà. [Travis 2020](https://pmc.ncbi.nlm.nih.gov/articles/PMC7552788/)

Le nombre exact de fractions, de séries et de minutes par rang, la semaine de simulation à −25 % et l'alternance des stations sont des choix d'entraînement du site, pas des résultats d'études.

**Compléter un ancien programme** : un programme HYROX à 2 séances par jour validé avant cette version peut recevoir les séances qui manquent avec le bouton « Mettre à jour mon programme » (`config.fullDaysFrom`). Le changement commence le lendemain, ou le lendemain du dernier jour déjà validé d'avance. Mêmes footings et même séance « Lacunes » que ci-dessus, mais 5 min de souplesse remplacent le gainage. Les charges, les allures et l'affûtage d'origine ne changent pas. Kilomètres par semaine : les séances ajoutées comptent à partir de la première semaine complétée en entier.

### Version 3 des plans : sécurité et logique

Les programmes validés depuis cette révision portent `config.engine` = `hyrox-3`, `hybrid-3`, `running-3`, `sbd-2` ou `physique-2`. **Un programme validé avant garde exactement son plan** ; pour profiter des corrections, il faut valider un nouveau programme. Les règles de la version 2 restent valables, sauf :

- **Douleurs, HYROX à 2 séances par jour** : squat, développé couché et soulevé de terre sont remplacés par la variante de la bibliothèque quand le profil les écarte, comme dans la formule à 1 séance par jour. Avec une douleur déclarée : traîneaux au poids de course, pas de sauts pogo, tendons à charge légère.
- **Problème cardiaque ou tension** (Course et HYROX) : pas d'intervalles, de seuil ni d'allure de course à l'entraînement, tout se court en endurance facile ; les temps visés des stations sont allongés de 25 % ; la page demande un avis médical avant de commencer et avant la course. Ce n'est pas un avis médical.
- **Force, profil prudent** (moins de 18 ans, IMC de 35 ou plus) : test de 5 répétitions avec 2 à 3 répétitions en réserve au lieu d'une tentative maximale.
- **Force avec date** : la décharge tombe toujours juste avant la semaine de test. Les vagues de 4 semaines sont précédées, si la durée l'exige, de vagues de 3 (2 de charge + 1 de décharge) ; 6 semaines : deux semaines d'accumulation, progression, intensification, décharge, test.
- **HYROX, 1 séance par jour** :
  - les huit stations tournent : les tours hybrides suivent l'ordre de la course d'une semaine à l'autre, le travail ciblé prend tes lacunes ou, sans temps de station, deux stations différentes chaque semaine ;
  - squat sous le repère du rang : une série de squat en plus, mais traîneaux et sac au poids de course au plus ;
  - semaine allégée : intervalles de 800 m à l'allure 10 km, moins nombreux ;
  - course datée : plus de stations, de force ni d'intervalles les deux derniers jours, et 20 min très faciles la veille.
- **Musculation** : un exercice retiré faute de temps peut servir dans une autre séance de la semaine ; la semaine allégée a toujours au moins une série de moins par exercice, gainage compris.

Les 25 %, les durées de footing et l'ordre de rotation des stations sont des choix d'entraînement du site, pas des résultats d'études.

### Semaine de récupération : 40 % de volume en moins

Les programmes validés depuis cette révision portent `config.engine` = `hyrox-4`, `hybrid-4`, `running-4`, `sbd-3` ou `physique-3`. **Un programme validé avant garde exactement son plan.** Les règles de la version 3 restent valables, sauf pour la semaine allégée prévue par le plan (la décharge en Force) et la **dernière semaine avant la course** : elles gardent **60 % du volume de la dernière semaine de charge** (`LuxaProgramCoach.recover`).

- **Course** : 60 % des kilomètres (80 % avant), sortie longue comprise.
- **HYROX, 1 séance par jour** : 60 % des séries, des mètres rapides, des tours et des minutes de footing.
- **HYROX, 2 séances par jour** : même règle, sans le minimum de 20 min par footing cette semaine-là.
- **Force** : 60 % des séries (environ la moitié avant), charges allégées inchangées.
- **Musculation** : 60 % des séries, arrondi au plus proche.
- **Dernière semaine avant le jour J** : 60 % aussi, au lieu de 40 % (HYROX, 2 séances par jour) ou 50 % (Course). En Course, la distance de la course compte dans la semaine : sur semi et marathon, la course seule peut dépasser ce total. En HYROX, les deux derniers jours restent très faciles, sans station. En Force, c'est la décharge juste avant la semaine de test.

Une série ne se coupe pas : l'arrondi donne 3 → 2, 4 → 2 et 5 → 3, donc 33 à 50 % de moins sur un exercice et environ 40 % sur la semaine. Ne changent pas : la première semaine d'affûtage (l'avant-dernière du plan), la semaine de test en Force, la semaine allégée à la demande du membre (−25 %) et le programme Course « En douceur ». Les 40 % sont un choix d'entraînement du propriétaire du site.

### Choix d'entraînement

Les programmes validés depuis cette révision portent `config.engine` = `running-5`, `hybrid-5`, `sbd-4` ou `physique-4` (`hyrox-4` ne change pas). **Un programme validé avant garde exactement son plan.** Les règles précédentes restent valables, sauf :

- **Course** :
  - la sortie longue est au moins aussi longue que les autres séances de la semaine, hors affûtage et semaine de course ;
  - 5 et 10 km à 4 séances : une séance au seuil les semaines paires (hors semaines allégées), des intervalles les autres ;
  - avant-dernière semaine : 40 % de fractions en moins, même allure ;
  - semaine allégée et affûtage : la sortie longue est réduite à partir de la dernière vraiment prévue, pas d'une cible théorique.
- **Force « En douceur »** : charges plafonnées à 65 %, 67,5 % puis 70 % au lieu de 70 % dès la première semaine.
- **Musculation** : dès 60 min par séance, une semaine sans mollets ou sans abdos reçoit deux séries de l'exercice manquant ; en 30 ou 45 min, ces muscles peuvent rester absents. Objectif « Santé » : squat barre et soulevé de terre en 8 à 12 répétitions au lieu de 10 à 15.
- **HYROX, 2 séances par jour** : 2 min de repos entre les 1000 m au lieu de 90 s, comme dans la formule à 1 séance par jour.

Ce sont des choix d'entraînement du site, pas des résultats d'études.

### Stations trop faciles, tendons et mobilité (HYROX)

Ce contenu s'applique aux programmes HYROX (les deux formules) qui portent `config.contentFrom`, la date à partir de laquelle il vaut : posée à la validation d'un nouveau programme, ou par le bouton « Mettre à jour mon programme » d'un programme déjà en cours. Les semaines terminées avant cette date ne changent pas, ni un programme sans cette date.

**Station trop facile** (`LuxaTrainingLog.stationEase`, `LuxaHyroxStations.drill` et `lap`) : en plus du temps visé, déjà raccourci (voir « Temps de station »), la station devient plus exigeante.

| Temps visé, comparé au programme d'origine | Exercice seul                                                                                      | Tours enchaînés                           |
| ------------------------------------------ | -------------------------------------------------------------------------------------------------- | ----------------------------------------- |
| Raccourci de moins de 10 %                 | inchangé                                                                                           | inchangé                                  |
| Raccourci de 10 à 20 %                     | récupération réduite d'un tiers (60 → 40 s, 45 → 30 s, 90 → 60 s)                                  | trois quarts de station au lieu d'un demi |
| Raccourci de 20 % ou plus                  | demi-station au lieu d'un quart, à l'allure de course, 40 % de séries en moins (arrondi au-dessus) | trois quarts de station au lieu d'un demi |

Seulement à partir de la semaine en cours et les semaines de charge : jamais en semaine allégée, simulation ou affûtage, « En douceur », avec un profil prudent, ni si le dernier temps vient d'une séance dure (effort de 8 ou plus) ou douloureuse. Si les temps ralentissent, la station revient d'elle-même à son dosage d'origine.

**Séance déjà validée** (`LuxaHyroxStations.recorded`) : son tableau garde ce qui a été noté (volume, temps visé, charge, récupération, nombre de tours), comme « Modifier ma séance ». Les temps enregistrés ne changent que les séances suivantes, même celles de la même semaine.

**Tendons et mobilité** (2 séances par jour, jour 6, après la sortie longue ; à partir d'Or, comme l'ancienne séance « Mobilité ») : mollets jambe tendue puis genou plié, chaise contre un mur, pont sur une jambe (3 séries, 2 hors des semaines de charge), puis mobilité des chevilles, des hanches, de l'arrière des cuisses et du haut du dos. Elle remplace la mobilité générale et le gainage de ce jour.

**Rappel du jour 3** (même formule et mêmes rangs ; `config.tendonsFrom`, posé comme `contentFrom`) : la séance « Chaîne postérieure » se termine par environ 15 min de mollets (jambe tendue, puis genou plié) et de souplesse (chevilles, hanches). Trois jours le séparent de la séance du jour 6. Les mollets y passent en premier car le squat et le soulevé de terre ne les travaillent pas. Une seule réponse à la validation. Jamais la semaine de la course, ni avec une séance par jour.

- Adaptation des tendons, 27 études sur des adultes en bonne santé : les charges élevées (plus de 70 % du maximum) rendent le tendon plus rigide, les charges légères presque pas ; le type de contraction (maintien ou mouvement) compte peu. D'où des charges lourdes et des maintiens. [Bohm 2015](https://pmc.ncbi.nlm.nih.gov/articles/PMC4532714/)
- Tendon d'Achille douloureux, 58 patients : le travail lourd et lent donne d'aussi bons résultats que l'excentrique, et il est mieux suivi. Ce sont des patients, pas une preuve de prévention chez le coureur. [Beyer 2015](https://pubmed.ncbi.nlm.nih.gov/26018970/)
- Tendon d'Achille, 52 hommes en bonne santé, 16 semaines à 90 % de l'effort maximal : gain de rigidité d'environ 33 %, sans différence nette entre 2,5 et 5 séances par semaine. D'où deux séances, et pas davantage. Une seule séance par semaine n'a pas été testée, et l'effet sur les blessures n'est pas mesuré. [Scientific Reports, 2024](https://link.springer.com/article/10.1038/s41598-024-56840-6)

Les seuils, les durées de repos, le choix des exercices et leur dosage sont des choix d'entraînement du site, pas des résultats d'études.

### Course rapide et tours sous fatigue (HYROX)

Ce contenu s'applique aux deux formules HYROX qui portent `config.mixFrom`, la date à partir de laquelle il vaut : posée à la validation, ou par le bouton « Mettre à jour mon programme ». Avec 2 séances par jour, il commence le lendemain ; avec 1 séance par jour, la semaine suivante. Un programme sans cette date ne change pas. Jamais « En douceur » ni avec un problème cardiaque.

**Course rapide** (`LuxaHyroxStations.fastRun`), une seule fois par semaine, à la place de la séance d'origine, les semaines de charge :

- une semaine sur deux, 4 × 4 min vite avec 3 min de trot (3 répétitions avec un profil prudent) ;
- l'autre semaine, des fractions qui s'allongent : 400 m au premier tiers du plan, 800 m, puis 1 km, pour environ les mêmes kilomètres rapides qu'à l'origine. Les 200 m sont des accélérations dans l'échauffement des 400 m ;
- 2 séances par jour, semaines de simulation et d'avant-dernière semaine : 1 km à l'allure de la course.

**Tours sous fatigue** (`circuitRows`), à la place des tours hybrides, les semaines de charge : 1 km à l'allure HYROX, puis sans pause 20 burpees et un quart de station de fentes, sled push, farmers carry et wall balls. Repos de 2 à 3 min après chaque tour seulement.

| Rang             | Tours, du début à la fin du plan |
| ---------------- | -------------------------------- |
| Bronze, Argent   | tours hybrides d'origine         |
| Or, Elite        | 2 → 3                            |
| Champion et plus | 4 → 5                            |

Avec 2 séances par jour, si un jour de congé annule les tours de la dernière semaine de charge, la semaine allégée qui suit reçoit 2 tours à la place de ses tours hybrides.

Des tours manqués plafonnent la séance suivante à un tour de plus que ce qui a été fait. Au moins un footing facile reste chaque semaine.

- 4 × 4 min à 90-95 % de la fréquence cardiaque maximale, 40 étudiants, 3 fois par semaine pendant 8 semaines : la VO2max progresse plus qu'avec le même travail total à allure modérée. Le site n'en met qu'une toutes les deux semaines, car le programme contient déjà d'autres séances dures. [Helgerud 2007](https://coachsci.sdsu.edu/csa/vol131/helgerud.htm)
- L'intérêt de la VO2max et du volume facile en HYROX vient de [Brandt 2025](https://pmc.ncbi.nlm.nih.gov/articles/PMC11994925/), un petit groupe.

L'alternance, les distances, le nombre de tours et les repos sont des choix d'entraînement du site, pas des résultats d'études.

### Résultats HYROX collés

Au Dashboard, « Temps de course et de stations » lit le texte copié d'une page de résultats (`readResults`, `js/hyrox-race-data.js`). Le site ne se connecte jamais à HYROX, dont les conditions interdisent la lecture automatique : c'est le membre qui copie ses propres temps.

- **Lecture sur l'appareil** : le texte n'est ni envoyé ni gardé, seuls les temps le sont, après un aperçu et l'accord du membre. Le membre choisit d'ajouter une nouvelle course ou de corriger celle qui est affichée ; un temps non trouvé reste vide.
- **Prudence** : le premier temps qui suit un nom est le sien, sauf si un autre texte les sépare. Une colonne de noms suivie d'une colonne de temps n'est lue que si les deux ont la même longueur. Les heures de passage (« SkiErg In », « SkiErg Out ») sont ignorées. Un écart de plus de 30 secondes avec le chrono total est signalé.
- **Pénalité** : lue si le membre copie aussi le reste de la page (« BBJ (15s) »). Le tableau « Résumé de la course » ne la contient pas, ni le chrono total, alors demandé au membre. Elle a sa case, sous « Meilleur chrono » ; absente du texte collé, celle de la case est gardée.
- **Vérification du chrono** (`checkTotal`) : « Meilleur chrono » est comparé à la somme des 8 courses, des 8 stations et de la Roxzone, dès qu'aucun temps ne manque. Un écart de plus de 30 secondes est signalé, sans rien bloquer. La pénalité peut être déjà comprise dans une station ou non : le plus petit des deux écarts compte. Les 30 secondes sont un choix du site : un vrai résultat officiel a 10 secondes d'écart, dues aux arrondis. Le total de course à pied est comparé de la même façon aux 8 courses.
- **Meilleur chrono** : rempli s'il est vide ou si la course ajoutée est plus rapide, et enregistré par le membre avec la date de la course.

### Historique des courses HYROX (js/hyrox-races.js)

- **Toutes les courses sont gardées**, avec leurs temps, leur lieu, leur catégorie et leur pénalité. « Course affichée » (Mes données) choisit celle à lire ou à corriger ; « Ajouter une course » en commence une nouvelle, enregistrée dès son premier temps. Le résultat du dernier jour d'un programme HYROX s'ajoute aussi.
- **Une seule compte pour les badges**, l'analyse et les programmes : la plus rapide au total. Une course plus rapide prend sa place, et tous les badges de station sont recalculés avec ses temps, même s'ils baissent. Une course plus lente ne change rien.
- **Total comparé** : le temps officiel s'il est connu, sinon la somme des 8 courses, des 8 stations et de la Roxzone. S'il manque un temps, la course n'est pas comparée.
- **Même catégorie seulement** (seul ou duo, Open ou Pro, homme, femme ou mixte) : un duo va toujours plus vite, et la catégorie choisie règle les poids des programmes.
- **Suppression** : dans Mon compte. Si c'est la course des badges, la plus rapide des autres prend sa place.

### Capture ROXFIT (téléphone)

Sur téléphone (760 px au plus), la case propose d'abord une capture d'écran de l'application ROXFIT ; le collage du site HYROX reste, replié. Le lien « Partager les résultats » de ROXFIT ne contient que le chrono total : il ne peut pas remplir les temps.

- **Lecture sur l'appareil** (`js/hyrox-capture.js`) : l'image n'est ni envoyée ni gardée. Sans service ni dépendance, les chiffres sont comparés à ceux de la police de ROXFIT, relevés sur une vraie capture.
- **Prudence** : la place de chaque ligne vient de « Run 1 » à « Run 8 », qui doivent tous être d'accord. Un chiffre douteux laisse le temps vide. Le membre vérifie avant d'enregistrer, et la somme est comparée à « Overall ».
- **Plusieurs captures** d'une même course sont réunies. Si elles se contredisent, rien n'est lu.
- **Limite** : relevé sur un seul téléphone (iPhone), et essayé à d'autres tailles et en JPEG. Si ROXFIT change son écran ou sa police, les temps ne sont plus trouvés ; ils restent à coller ou à saisir.

### Lieu de la course HYROX

Au Dashboard et dans le questionnaire, « Ta course » propose les courses HYROX depuis janvier 2025 (`js/hyrox-events.js`). Une course n'apparaît qu'à partir de sa date de début.

- **Sources**, lues le 23 décembre 2026 : [hyranking.com](https://hyranking.com/events?tab=completed) et [tryformd.com](https://tryformd.com/results/events) pour les courses passées, [hyrox.com](https://hyrox.com/find-my-race/) pour 2027. Les deux premières diffèrent parfois d'un jour : le site affiche seulement le mois.
- **Mise à jour à la main** : ajouter les nouvelles courses en fin de liste. New York 2027 n'avait pas encore de date.
- **Une seule course gardée**, avec ses temps (`raceId`, dans les données HYROX du membre). Elle est vidée quand le résultat d'un programme remplace ces temps.

### Kilomètres par semaine (HYROX)

Le membre indique au Dashboard (rubrique « Performances », ou à l'étape course du questionnaire) combien de kilomètres il court par semaine, entre 5 et 200. Son prochain programme HYROX, dans les deux formules, part de ce nombre. Un programme déjà en cours ne change que par le bouton de la page HYROX, à partir de la semaine en cours. Sans kilomètres indiqués, le programme garde son contenu d'origine. Règles dans `js/weekly-km.js`.

- **Hausse d'une semaine de charge à l'autre**, sans objectif de kilomètres (1 séance par jour, ou programme validé avant cette question) : 10 % en douceur, avec un profil prudent, sans impact ou cardiaque ; 12 % en équilibré ; 13 % en performance.
- **Semaines plus légères**, en part de la dernière semaine de charge : récupération 60 %, simulation 75 %, première semaine d'affûtage 60 %, semaine de course 40 % (sans compter la course, footings de 40 min au plus). Une semaine allégée à la demande compte pour 75 %, et la suivante reprend où la progression en était.
- **Ce qui s'allonge** : les footings et la sortie longue, puis le retour au calme des séances rapides. Les répétitions rapides et les tours ne dépassent jamais le programme d'origine ; ils baissent si le membre court peu. Quand les footings suivent le cardio, les répétitions restent celles calculées avec l'allure des chronos : seuls les footings changent de durée.
- **Limites** : sortie longue de 90 min au plus au départ, +10 % au plus par semaine de charge, 120 min au maximum ; footing de 60 min (2 séances par jour) ou 75 min (1 séance par jour) ; séance rapide d'environ 90 min. La hausse s'arrête quand toutes les séances sont à leur maximum : 13 % par semaine sans limite feraient plus que doubler les kilomètres en sept semaines de charge.
- **Minimum** : si le membre court moins que ce que contiennent les séances les plus courtes, la page le dit, et les kilomètres montent quand la progression dépasse ce minimum.
- **À la fin** (programme terminé ou abandonné) : les kilomètres de la plus grosse semaine vraiment faite (trois quarts des séances au moins) sont retenus au Dashboard s'ils dépassent la valeur connue. Une valeur saisie par le membre pendant le programme n'est jamais remplacée.
- **Sans date de course** : chaque nouveau bloc repart des semaines de charge vraiment faites dans les précédents.

Le pourcentage de hausse est une demande du propriétaire ; les parts, durées et limites sont des choix d'entraînement du site. La limite de 10 % de la sortie longue suit la source déjà citée dans « Version 2 des plans et sources ».

### Objectif de kilomètres (HYROX à 2 séances par jour et Course)

Le questionnaire demande les kilomètres par semaine voulus à la fin du programme : obligatoire en Course ; en HYROX, à remplir avec les kilomètres actuels, ou à laisser vide avec eux. Un programme en cours peut fixer ou changer son objectif depuis sa page. Les semaines terminées ne changent pas.

- **Hausse** : celle qu'il faut pour arriver à l'objectif à la dernière semaine de charge, répartie également. Elle dépasse 10 % seulement si l'objectif le demande, et jamais 13 %. Limites plus basses : 10 % en HYROX avec un profil prudent, sans impact ou cardiaque ; 3 % en Course avec un profil sans impact ou cardiaque, comme avant.
- **Objectif trop haut** : la page dit jusqu'où le plan monte. Les durées maximales des séances ne changent pas.
- **Course** : l'objectif remplace la hausse de 5 % et le plafond selon le rang. Semaines allégées, affûtage, allures et sortie longue suivent les règles habituelles. Un programme sans objectif garde son plan.
- **HYROX** : si les séances contiennent au minimum plus que les kilomètres déclarés, la hausse part de ce minimum.
- **À la fin** : les kilomètres atteints sont retenus au Dashboard, en Course aussi, sans compter le test ou la course.

### Objectifs et suivi intelligent

- **Objectifs** (en créant le programme, sur sa page ; Progression → « Objectif » montre seulement celui du programme en cours, ou, sans programme, ceux déjà enregistrés) : barre visée en SBD, distance et chrono en course, temps final en HYROX, double objectif HYROX + course en Hybride, chacun avec une date (entre 7 jours et 24 semaines). Un seul enregistrement est partagé par le Dashboard et les pages.
- **Faisabilité** : le gain réaliste dépend du niveau, de l'âge et des séances récentes. Pour le SBD : environ 3,5 % par mois pour un débutant, 1,5 % pour un intermédiaire et 0,75 % pour un avancé, avec un ralentissement au-dessus du rang Elite. Pour la course, on suit la progression du VDOT. Pour HYROX, un pourcentage par bloc de 4 semaines selon le chrono. Verdict : déjà atteint, réaliste, ambitieux ou peu réaliste. Un objectif peu réaliste reçoit une date conseillée, et le programme vise la valeur atteignable (sauf Hybride, qui vise les temps cibles : voir plus haut).
- **Validation des séances** : rien n'est répondu d'avance. Chaque exercice demande une réponse : « Objectif atteint », « Pas atteint » (on saisit alors les répétitions et la charge, les tours, le temps ou l'allure) ou « Non fait » (« Fait » ou « Non fait » pour une action sans résultat, comme la mobilité). « Tout est réussi » répond pour toute la séance sans l'enregistrer. Tant qu'une réponse manque, l'enregistrement est refusé. Une séance affiche « Séance réussie » si tout est atteint, sinon « Séance terminée » ; Hybride garde ses verdicts (réussie, partielle, ratée).
- **Non fait** : ni réussi ni manqué. Les charges, répétitions, allures, temps et tours suivants ne bougent pas, et un plafond de tours déjà appliqué reste. Dans une séance en partie réalisée, il compte comme un objectif non atteint dans les pourcentages et les verdicts. Une charge plus lourde que prévu reste affichée avec « Objectif atteint », car elle fait monter les suivantes. Les séances enregistrées avant cette règle ne sont pas modifiées.
- **Séance non effectuée** : une séance dont tout est « Non fait » reste dans le journal avec le statut « Non effectuée ». Elle ne compte pas comme une séance faite (régularité, semaines d'affilée, séances validées, courbes) ni comme une séance ratée : elle ne fait conseiller ni d'alléger, ni d'adapter Hybride, et son effort est ignoré. Une douleur signalée compte toujours. Le bilan, l'accueil et le Dashboard affichent le nombre de séances non effectuées, et elle reste proposée dans « Séance manquée » pendant 3 jours. Même règle pour une semaine Mentalité sans action tenue.
- **Modifier une séance enregistrée** : elle garde ses exercices, ses objectifs, son titre et sa date d'origine, même si le programme a été recalculé ou changé ; seuls les réponses, les résultats réels, l'effort, les données facultatives et la douleur se corrigent. Un ancien enregistrement sans objectif reste sans objectif. Seule exception : une séance « Non effectuée » puis faite prend la date du jour.
- **Tableau d'une séance validée** (Musculation, Force, Course ; HYROX : voir « Séance déjà validée ») : il garde les séries, répétitions, charges, distances et allures notées, comme « Modifier ma séance ». Les résultats enregistrés, une semaine allégée ensuite ou de nouveaux records ne changent que les séances suivantes. En Course, les autres allures de la séance suivent l'allure notée dans la même proportion.
- **Dates des séances** (cinq programmes d'entraînement) : chaque séance affiche sa date réelle. Sans jour de repos choisi, la semaine 1 commence le jour du départ (validation du programme, ou début de l'objectif daté), pas forcément un lundi ; les séances se répartissent sur 7 jours (2 séances : jours 1 et 4 ; 3 : jours 1, 3, 5 ; 4 : jours 1, 2, 4, 5 ; 5 : jours 1, 2, 3, 5, 6 ; 6 : jours 1 à 6). Avec une date visée, la dernière semaine est calée pour que la course ou le test tombe ce jour-là (dernière séance de Course et de Force, jour 6 d'Hybride, lendemain de la dernière séance d'HYROX) : des jours de repos s'ajoutent avant elle, ou le plan compte une semaine de moins. Dans la page du programme, les séances de la semaine sont repliées sous un bouton par jour (sa date et ses séances, cochées une fois validées) : choisir un jour affiche sa séance et referme l'autre.
- **Allure ou vitesse** : à la validation d'une séance de course, l'allure se saisit en min/km par défaut (listes minutes / secondes) ou en km/h au choix ; le journal garde une vitesse en km/h.
- **Zéro répétition ou zéro tour** saisi avec « Pas atteint » est un échec enregistré tel quel (charge suivante : −10 %, le maximum), et non une séance non effectuée.
- **Adaptation** (à partir de la semaine en cours) : charges SBD et HYROX recalculées sur le 1RM estimé (Epley) des 3 dernières séances, entre −10 % et +5 %. Répétitions Physique calées sur la dernière séance manquée. Allures de course et de HYROX corrigées selon la vitesse réelle, entre −8 % et +5 %. Tours hybrides plafonnés selon les résultats ; temps de station : voir ci-dessous. Le réalisé est toujours comparé au programme d'origine, pas à l'objectif déjà ajusté (`target.factor` garde l'ajustement appliqué à chaque séance) : une allure ralentie puis tenue reste ralentie. Pour les charges, seul un allègement se reporte d'une séance à l'autre ; les hausses repartent du programme.
- **Temps de station** (HYROX et Hybride) : le temps réel peut être noté même avec « Objectif atteint », et pour chaque station d'un tour hybride ou d'une simulation (« Temps de tes stations », facultatif, enregistré seulement s'il est rempli ; il ne compte ni dans les objectifs atteints ni dans le verdict). Si le temps noté s'écarte d'au moins 10 % du temps annoncé, plus rapide ou plus lent, toutes les séances suivantes repartent de ce temps et les anciennes ne comptent plus. En dessous de 10 %, le programme suit la moyenne des 3 dernières séances. Le temps visé reste entre 50 % et 150 % de celui du programme d'origine, et ne descend jamais sous celui-ci après une séance avec une douleur. À partir de 5 % d'écart, la ligne de la station l'explique (« Temps visé raccourci : tu es plus rapide que prévu. »).
- **Un temps par série** (stations seules, à partir de deux séries) : chaque série a son temps, facultatif, et la moyenne, affichée seulement, se calcule avec celles qui sont remplies : elle ne se saisit jamais. « Pas atteint » demande au moins une série. Les calculs n'utilisent que la moyenne (`actual.seconds`) ; le détail est gardé dans `setSeconds` (format 5 du journal, `0` pour une série non chronométrée). Une ancienne séance notée avec une seule moyenne la garde tant qu'aucune série n'est remplie.
- **Numéro des jours** : les séances se suivent d'une semaine à l'autre, 7 numéros par semaine (semaine 1 à partir du jour 1, semaine 2 du jour 8, semaine 3 du jour 15). C'est l'ordre des séances dans la semaine, pas le jour du calendrier, qui est affiché sous le titre. Une séance déjà enregistrée garde son ancien titre.

### Records et progression

- **Registre des records** : chaque performance modifiée (Dashboard ou séance) y ajoute une ligne avec l'ancienne valeur, la nouvelle, le jour de la performance et le moment de l'enregistrement. Rien n'y est réécrit. Les records saisis avant ce registre n'ont pas de date : ils sont traités comme avant.
- **Jamais compté deux fois** : charges (Force, HYROX, Hybride), allures et temps de station partent du record. Dès qu'il change, seules les séances faites après ce moment les ajustent encore, car le nouveau record contient déjà les progrès d'avant. En course, seul compte le chrono dont part le plan (celui de la distance, ou à défaut ceux qui servent à l'estimer). Même règle pour le 1RM estimé des 8 dernières semaines.
- **Nouveau record proposé** (`js/session-records.js`) : sous la séance enregistrée, « Enregistrer ce nouveau record ? » montre l'ancien et le nouveau. Rien n'est enregistré sans réponse, et un refus est définitif, sauf si la séance est corrigée avec un meilleur résultat.
- **Ce qui est proposé** : une charge vraiment soulevée au moins une fois, jamais un 1RM estimé ; le chrono d'un test final ou d'une course ; une sortie entière, mesurée, au moins aussi longue que 5 km, 10 km, semi ou marathon et plus rapide que le record ; la course HYROX d'Hybride si sa durée est notée. Un chrono est calculé d'après la séance et se corrige avant d'être accepté. Un premier record se saisit toujours au Dashboard.
- **Force sans objectif daté** : au début du bloc suivant, « Bloc réussi » propose d'augmenter la base de calcul de chaque mouvement. Il faut que ses séances des 3 semaines chargées soient faites (une absence au plus) et toutes réussies, sans douleur ni semaine allégée. La séance la plus dure décide : effort de 1 à 7 (ou non noté), +2,5 kg ; de 8 (ou ancien « dur »), hausse prudente de +1,25 kg ; de 9 ou 10, aucune hausse. Le membre accepte ou refuse, une fois par bloc. Le record ne change pas, et un nouveau record remplace les kilos ajoutés.

### Mes dernières performances (js/account-history.js)

- Page Compte : les 10 derniers enregistrements de `performance_history`. Chaque fiche montre seulement ce qui a changé depuis l'enregistrement précédent, et de combien.
- **Course HYROX** : lieu, mois, catégorie, chrono, pénalité, Roxzone et les 16 temps, lus dans Mes données. Chaque course gardée est montrée ; celle des badges est ouverte et signalée. Elle s'affiche sous l'enregistrement dont le chrono correspond à la somme des temps (30 s au plus) ; sinon sur sa propre ligne, en premier, avec ce qui reste à compléter. La pénalité est affichée à part, jamais ajoutée au total.
- **Supprimer une ligne** : après confirmation, elle quitte l'historique du compte. Les records actuels, les rangs et les classements ne changent pas. Une valeur toujours en vigueur peut donc réapparaître sur la ligne suivante. Si la ligne porte le détail de la course HYROX, ses temps, sa pénalité et son lieu sont effacés aussi (la catégorie reste) : ils ne comptent plus pour les badges de station ni pour le programme HYROX.

### Données sportives conservées

- **Pour chaque séance** : programme, date, exercices, prévu et réalisé, effort, douleur, et, sans obligation, durée, fréquence cardiaque moyenne et maximale. En course s'ajoutent la distance et le temps dans 5 zones. Dès qu'une distance ou une fréquence est notée, le membre précise si les valeurs sont **mesurées ou estimées**. Le mode séance garde aussi le début réel, les répétitions de chaque série et propose la durée.
- **Fichier de la montre** (Course et HYROX, `js/run-file.js`) : dans « Valider ma séance », le membre dépose le `.zip` de Garmin Connect (« Exporter l'original ») ou le `.fit`. Le fichier est lu dans le navigateur, jamais envoyé ni gardé, et le parcours GPS n'est pas lu. Il remplit la date, la durée (sans les pauses), la distance, la fréquence cardiaque et les zones, notées « mesurées » ; le membre répond lui-même à la séance et peut tout corriger. L'analyse affichée (allure, zones, tour par tour) n'est pas enregistrée : il suffit de redéposer le fichier. Comparaison avec le prévu : footing et sortie longue, allure moyenne (tenue à moins de 3 s/km) ; test ou course, les kilomètres les plus rapides d'affilée sur la distance officielle, pauses comprises ; fractions, tempo et allure HYROX, distance courue à l'allure prévue ou plus vite (1 % de marge), sans allure proposée.
- **Conseils après la course** (`advise` dans `js/run-file.js`, choix du site) : 3 au plus, affichés avec l'analyse et jamais enregistrés. Séance facile : trop vite au-delà de 5 % (plus lent n'est jamais une erreur), cœur trop haut (plage du membre, sinon plus de 50 % du temps en zones 4 et 5), dernier kilomètre 10 % plus rapide que le reste, seconde moitié 5 % plus lente, cœur qui monte de 5 % à allure égale (40 minutes au moins), distance trop courte (10 %) ou trop longue (15 %). Fractions, seuil et allure HYROX : les parties rapides sont retrouvées dans la course (45 secondes au moins à 90 % de la vitesse prévue), puis leur allure est jugée à 3 % près, ainsi que l'écart entre la première et la dernière. Test ou course : première et seconde moitié à 3 % près. Les 200 m du rappel d'allure, trop courts pour le GPS, ne sont pas jugés. Ces conseils ne changent pas le programme : seule l'allure validée par le membre l'adapte.
- **Courses Garmin automatiques** (propriétaire du site seulement, `js/garmin-runs.js` et la fonction Supabase `garmin`) : les 3 dernières courses se choisissent d'un geste dans « Valider ma séance », sans fichier, et les 20 dernières s'analysent dans « Historique », même hors programme. Une course y reçoit ses conseils si une seule séance de course validée ce jour-là lui correspond (distance à 2 % près quand elle est notée). Elles viennent de Garmin à chaque visite et ne sont pas copiées ; seule une séance validée est gardée. Installation et limites : `docs/superpowers/specs/2026-12-22-garmin-automatique/README.md`.
- **Date de réalisation** : aujourd'hui par défaut, modifiable à la première validation.
- **Statuts** : prévue (calendrier du programme), commencée (mode séance lancé), puis réussie, partielle, ratée ou non effectuée.
- **États d'un programme** : actif, terminé ou abandonné (pas de brouillon : valider le questionnaire l'active). Un programme daté se termine tout seul quand toutes ses séances prévues sont faites, sinon 7 jours après sa date de fin ; pendant ces 7 jours il reste actif et sa dernière séance s'enregistre normalement. Sans date de fin, le membre clique sur « J'ai terminé ce programme » (avec confirmation), distinct de « Abandonner le programme ». Un ancien programme clôturé sans motif est lu comme abandonné.
- **Aucune séance n'est effacée** pour faire de la place ni quand un programme change. Un programme terminé ou abandonné est gardé dans le journal avec son calendrier ; la page Historique ne montre que les programmes en cours et terminés. S'il avait été validé le jour même, ses séances changent d'identifiant (`~1`), jamais de résultat. Seul « Annuler la validation », demandé par le membre, retire une séance.
- **Questionnaire d'inscription** (`dashboard.html?questionnaire`, `js/questionnaire.js`) : ouvert à la première connexion d'un membre sans profil. Huit étapes : identité, entraînement et douleurs, charges, course, HYROX, seuils, alimentation, puis choix du programme d'entraînement et de nutrition. Charges, chronos et seuils sont facultatifs. « Terminer plus tard » garde ce qui est déjà enregistré ; le lien « Renseigner » de la page Compte le rouvre tant que le profil manque.
- **Accueil d'un nouveau membre** (`js/welcome.js`) : à l'arrivée depuis l'inscription, une animation souhaite la bienvenue et confirme l'inscription. Quand il quitte le questionnaire (« Terminer » ou « Terminer plus tard »), une visite guidée présente les pages, puis joue l'animation de chaque badge que ses performances lui donnent déjà : un par sport, ou un par mouvement s'il manque une des trois charges. Elle se passe, ne se joue qu'une fois par membre et se revoit depuis « Mon compte ».
- **Homme ou femme** : une fois enregistré dans « Mes données », le choix ne se change plus (« Non précisé » peut encore devenir l'un des deux). Le membre qui s'est trompé écrit à fitluxa@gmail.com ; le propriétaire corrige `profiles.sex` dans le Table Editor de Supabase, et l'appareil du membre suit à la synchronisation. « Effacer mes données en ligne » garde ce choix. La catégorie des classements suit celle du profil.
- **Catégorie HYROX** (Mes données et questionnaire) : Open ou Pro, homme ou femme, seul ou en duo, duo mixte. Seules les catégories du sexe du profil et le duo mixte sont proposés (toutes si le sexe n'est pas précisé) ; une catégorie déjà enregistrée reste dans la liste. La page HYROX suit la même règle. Proposée en Open d'après le sexe du profil tant que rien n'est enregistré. Elle fixe les poids des stations ; le duo mixte utilise les poids Homme Open ([tableau des poids par division](https://eu.puma.com/lt/en/articles/hyrox-weights-repetitions-distance-division)).
- **Douleur « Tendon d'Achille »** : profil à faible impact, comme les genoux et les hanches (voir « Version 3 des plans »). Les mollets lents restent au programme : la recommandation de 2024 pour la douleur du milieu du tendon est de le charger progressivement et de rester actif selon la douleur, pas de l'immobiliser ([résumé](https://physicaltherapyfirst.com/blog/2024-clnical-practice-guideline-for-midportion-achilles-tendinopathy/)). Les conseils du site ne remplacent pas un avis médical.
- **Âge** : calculé chaque jour depuis la date de naissance (14 à 99 ans). Un profil d'avant cette question garde son âge jusqu'à ce que le membre donne sa date.
- **Indicateurs physiologiques** (Dashboard, `js/physiology.js`) : SV1, SV2, VMA, seuil lactique, allure tempo, fréquences cardiaques maximale et de repos, avec unité, date et provenance (test personnel, laboratoire, montre, estimation). Chaque valeur s'ajoute aux précédentes. Une estimation s'affiche avec « ≈ ». Les fréquences cardiaques et les seuils en bpm donnent la plage cardio des séances de course ; l'allure des footings règle les programmes Course et HYROX ; les autres valeurs ne servent pas encore. Le formulaire dit à quoi sert chaque valeur et affiche la plage obtenue. Pour le propriétaire du site, « Remplir avec ma montre Garmin » lit ses 3 dernières courses et propose FC maximale, FC au repos et seuil lactique (provenance « montre »), SV1 et SV2 estimés : rien n'est ajouté sans qu'il le confirme, et ni une estimation ni la FC au repos ne sont cochées d'avance.
- **Ancien onglet** : si un onglet resté ouvert sur une ancienne version du site enregistre une séance, les données qu'il ne connaît pas (effort, mesures, records…) sont restaurées par le site à jour. Seul cas non couvert : tous les appareils à jour sont déconnectés, donc sans copie.
- **Limites** : le journal est une seule ligne JSON par membre dans le compte. Deux appareils qui enregistrent au même instant peuvent donc s'écraser, les anciennes versions d'un objectif ne sont pas gardées, et les séries cochées d'une séance en cours sont perdues si l'onglet est fermé avant l'enregistrement.

### Fréquence cardiaque en course (js/heart-rate.js)

- **Choix du membre**, désactivé au départ : « Ma fréquence cardiaque », sous un programme Course ou HYROX validé. Conseillé avec une ceinture cardio. Le choix est gardé dans les réponses du journal (`acks`, `cardio-oui` / `cardio-non`, la plus récente compte), sans nouveau champ ni migration.
- **Seule l'allure des footings peut changer** (voir « Allure des footings ») : la plage est un repère affiché avant « Valider ma séance ». Ordre des repères pour une séance facile : pouvoir parler, puis la fréquence cardiaque, puis l'allure.
- **Plage** : séances faciles, 60 à 70 % de la réserve cardiaque (FC max − FC de repos, ajoutée à la FC de repos), ou SV1 mesuré comme plafond ; seuil, 80 à 90 % de la réserve, ou 95 à 100 % de SV2 mesuré. Ces pourcentages sont un choix du site, prudent pour le facile : le seuil réel varie d'une personne à l'autre.
- **Pas de plage** : fractions et allure HYROX (le cœur réagit en retard, l'allure guide), test final, FC max estimée d'après l'âge, problème cardiaque ou tension dans le profil. Une FC max donnée par la montre affiche « à confirmer ».
- **Allure des footings** (footings et sorties longues faciles, dans Course et les deux formules HYROX) : quand le site lit les courses Garmin du membre, elle vient de son cardio et non de ses chronos. Pour chaque course de 20 min et plus des 6 dernières semaines (8 au plus, sans les jours de séance rapide validée), la vitesse est ramenée au milieu de la plage facile, à proportion des battements au-dessus de la FC de repos. Le site garde la médiane, à partir de 3 courses. Une allure ajoutée par le membre dans « Mes données » (« Allure des footings ») passe avant.
  - Jamais plus rapide que l'allure tirée des chronos, ni plus de 30 % plus lente.
  - À partir de la semaine en cours. Les semaines passées et les séances déjà validées gardent leur durée et leur allure.
  - Fractions, VMA, seuil, tours et allure de course ne changent pas, ni leur nombre de répétitions.
  - Sans courses Garmin, sans FC max mesurée ou FC de repos, ou avec un problème cardiaque : allure des chronos, comme avant.
- **Après la course** : avec le fichier de la montre, la moyenne d'une séance facile est comparée à la plage (à la place du conseil tiré des zones de la montre). Une FC plus haute que la FC max notée est signalée, jamais enregistrée d'office.
- **Sources** : premier seuil ventilatoire variable d'une personne à l'autre, d'où la prudence sur un pourcentage fixe ([étude sur la zone 2](https://pmc.ncbi.nlm.nih.gov/articles/PMC11986187/)) ; formules d'après l'âge, erreur typique de 11 à 12 bpm ([comparaison de neuf équations](https://pmc.ncbi.nlm.nih.gov/articles/PMC7523886)) ; test de la parole aussi efficace que la réserve cardiaque pour guider l'effort, chez des adultes sédentaires à vélo ([étude ACE](https://www.acefitness.org/education-and-resources/professional/certified/may-2018/6988/ace-sponsored-research-a-comparison-of-the-talk-test-and-percent-heart-rate-reserve)) ; dérive cardiaque avec la chaleur et la durée ([Polar](https://www.polar.com/en/guide/cardiac-drift-effect-on-training)).

### Bilan des courses (js/run-analysis.js)

Dans « Ma progression », sous « Mes courses Garmin » (propriétaire du site seulement). « Analyser toutes mes courses » lit les fichiers des 20 dernières courses au plus, dans le navigateur. Le bilan n'est pas enregistré et ne change aucun programme.

- **Progression** : vitesse par battement au-dessus de la FC de repos, sur des morceaux de 3 minutes après 10 minutes de course, ramenée à une même FC. Seules les courses à allure régulière comptent : pendant des fractions, le cœur est en retard sur l'allure. Il faut 5 courses sur 3 semaines. « Tu progresses » ou « Ton allure baisse » demande 2 % d'écart et une tendance deux fois plus grande que son erreur ; sinon, « Pas de progression nette ».
- **SV1 et SV2** : estimés à 75 à 85 % et 90 à 94 % de la FC max, donnés en plage. Une mesure du membre (test, laboratoire, montre) les remplace. L'allure n'est affichée que si cette FC est à 10 bpm au plus de celles vues en course.
- **FC max** : celle notée par le membre, sinon le réglage de la montre ; plus haute si une course l'a dépassée pendant 30 secondes.
- **Seuil lactique et VO2 max** : ceux de la montre, lus dans le fichier. Le seuil est un champ officiel du format FIT ; la VO2 max est un champ que Garmin ne documente pas (message 140, champ 7), et n'est pas recalculée par le site.
- **« Mes données »** : les seuils y sont ajoutés seulement si le membre clique, SV1 et SV2 comme estimations (ils ne règlent donc pas la plage cardio des séances), le seuil lactique avec la provenance « montre ».
- **Intensité** : temps sous SV1, entre SV1 et SV2, et au-dessus, sur 28 jours et une heure au moins.
- **Conseils**, 4 au plus : reprise après 14 jours sans course ; course plus longue de 10 % que toutes celles des 30 jours d'avant ; plus de zone 2 sous 65 % de temps facile (80 % visés) ; semaine légère si l'allure baisse ; une sortie de plus sous 2,5 par semaine ; sinon 10 % de kilomètres en plus ; une séance rapide si presque rien n'est rapide. Ces limites sont des choix du site.
- **Problème cardiaque ou tension dans le profil** : ni seuil ni conseil.
- **Sources** : seuils en part de la FC max, avec de grands écarts d'une personne à l'autre ([1 272 personnes sur tapis](https://pmc.ncbi.nlm.nih.gov/articles/PMC11829848/) : SV1 à 75 à 83 %, SV2 à 91 à 96 % ; [1 411 coureurs](https://pmc.ncbi.nlm.nih.gov/articles/PMC12845794/) : SV1 à 81 à 87 %, SV2 à 91 à 95 % de la FC la plus haute du test) ; VO2 max d'une montre Garmin, écart moyen de 7 à 8 % avec le laboratoire ([Forerunner 245](https://link.springer.com/article/10.1007/s00421-025-05923-x)) ; course plus longue de 10 % que la plus longue des 30 derniers jours et blessures ([5 200 coureurs](https://pmc.ncbi.nlm.nih.gov/articles/PMC12421110), étude d'observation, sans lien trouvé avec la hausse d'une semaine à l'autre) ; champ de la VO2 max ([forum intervals.icu](https://forum.intervals.icu/t/garmin-vo2-max-from-fit-file/24268)).

### Bilan de la semaine (js/program-coach.js)

Le site conseille, le membre décide : rien n'est allégé ni augmenté sans un clic.

- **Effort sur 10** (RPE), demandé après la séance, jamais rempli d'avance : 1 très facile, 2 et 3 facile, 4 et 5 modéré, 6 et 7 difficile, 8 et 9 très difficile, 10 effort maximal. Il est indépendant de la réussite, se corrige plus tard sans changer la date ni les résultats, et n'est pas demandé pour une séance non effectuée. S'y ajoute « J'ai eu une douleur ».
- **Effet de l'effort sur les charges** (Force, HYROX, Hybride) : une réussite vaut +2 % de 1 à 3, +1 % de 4 à 7 ou sans note, +0,5 % à 8, 0 % à 9 et 10 ou avec une douleur. La charge ne monte jamais juste après un 9, un 10, une douleur, un échec ou, en Force, une séance partielle ; une séance réussie à 10 ne la fait pas baisser. En Physique et en course, rien ne monte à partir de 8.
- **Ancien ressenti** (facile, comme prévu, dur, trop dur) : les séances qui l'ont le gardent, avec ses anciens effets (−3 % en force et −2 % en course après « trop dur »).
- **Semaine du bilan** : la dernière semaine terminée, ou la semaine en cours si elle est complète ou montre déjà trop de fatigue.
- **Alléger** est conseillé dès 2 séances avec douleur, 2 séances à l'effort maximal (10, ou l'ancien « trop dur »), 2 séances ratées, ou un effort en moyenne très difficile (8 ou plus) sur au moins 3 séances. La semaine suivante perd environ 25 % de volume (séries, répétitions, tours, minutes ou kilomètres), avec les mêmes charges et les mêmes allures. Les semaines déjà allégées, la simulation, l'affûtage et le test ne sont jamais allégés.
- **Régularité** : moins de 70 % des séances prévues ont été effectuées. Conseil : ne pas rattraper, reprendre le plan là où il en est.
- **Séances manquées** (3 derniers jours) : une séance dure se rattrape au plus 2 jours après, un jour sans séance, et jamais la veille d'une séance dure. Une séance facile ne se rattrape pas. Les séances des autres programmes comptent : pas de rattrapage s'il y en a une aujourd'hui, ou une dure demain.
- **Fatigue tous programmes confondus** : mêmes seuils, sur les séances de tous les programmes d'entraînement pendant la semaine du bilan, si au moins deux programmes montrent de la fatigue.
- **Accueil membre** : semaine en cours, régularité (séances effectuées sur séances prévues, semaines terminées), objectifs atteints, effort moyen, bilan, prévision et courbes. La **prévision** est la projection de l'analyse de faisabilité, dont le gain est multiplié par la régularité, puis, en Force et en course, par l'ajustement tiré des dernières séances (celui des charges ou des allures du programme, `LuxaTrainingCharts.projected`) : ce n'est pas une garantie. Le chrono HYROX prévu part du chrono enregistré, moins ce que les séances ont fait gagner depuis : temps de station (dernière moyenne de 3, allongée de 15 % car l'entraînement est moins fatigant, gain limité à 15 % du temps de la course, jamais de perte) et allure des kilomètres (`LuxaHyroxStations.estimates` et `gainSince`). Progression → « Objectif » montre l'estimation du jour, la prévision à la date visée et les 8 stations.
- **Courbes** (accueil et Progression, `js/training-charts.js`) : celles de la discipline du programme en cours. **Force** : 1RM estimé des trois mouvements, rien d'autre, précédé de deux diagrammes à la même échelle (1RM au départ ; 1RM prévus à la date de l'objectif, ou à la fin du bloc de 4 semaines sans objectif). **Course** : chrono au départ, prévu et visé, séances et kilomètres par semaine, allures VMA et seuil, sortie longue. **HYROX** : chronos, séances par semaine, allures de course, puis les stations. **Musculation** : séances par semaine et charge utilisée (4 exercices les plus notés). Sans programme en cours : toutes les courbes du journal. Une courbe ne mélange jamais deux types de séance.
- **Données** : tout est dans le journal (`luxa-fit-training-log-v1`), sans migration. Douleur, fréquence cardiaque et indicateurs physiologiques sont des données de santé : ils restent sur l'appareil et dans le compte.

### Bilan de la semaine dans la Progression (js/week-review.js)

Page « Progression », onglet « Semaine », avec un lien depuis « Ma semaine » sur l'accueil. Le bilan ci-dessus suit les semaines d'un programme ; celui-ci va du lundi au dimanche, tous programmes d'entraînement confondus. Lecture seule : rien n'est enregistré.

- **Semaine affichée** : la dernière semaine terminée, ou celle en cours le dimanche ou si la précédente est vide. Deux boutons remontent jusqu'à la première séance.
- **Séances** : effectuées cette semaine-là, à côté du nombre prévu par les programmes en cours.
- **Kilomètres** : distance notée dans la séance, sinon celle du programme pour une course réussie (signalée) ; une course sans aucune distance est signalée, jamais devinée. Pour le propriétaire, les courses Garmin s'ajoutent : pour chaque jour, le plus grand des deux totaux, pour ne pas compter deux fois la même course.
- **Records battus** : registre des records, du record d'avant à celui de la fin de semaine. Une première valeur ou une correction à la baisse ne compte pas.
- **Badge le plus proche** : plus petit écart, en part de la performance, entre un mouvement, une distance, le chrono HYROX ou une station et son rang suivant. Musculation n'y est pas : ses rangs viennent de notes, pas de performances.
- **Conseils** : ceux du bilan de chaque programme (`LuxaProgramCoach.advice`), et ceux du bilan des courses qui passent avant tout (reprise après 14 jours, course trop longue ; `LuxaRunAnalysis.advise`), sauf problème cardiaque dans le profil. Badge et conseils partent d'aujourd'hui : ils ne s'affichent pas pour une semaine plus ancienne.

### Plusieurs programmes en même temps (js/program-load.js)

Le site conseille, le membre décide : aucun programme n'est supprimé, déplacé ou allégé sans un clic. Seuls les cinq programmes d'entraînement comptent, pas Nutrition ni Mentalité.

**Depuis la refonte (R-A), un seul programme d'entraînement à la fois** : valider un second programme est refusé avec un message (« Ton programme … est en cours : un seul programme d'entraînement à la fois. Termine-le ou abandonne-le d'abord sur sa page. »). Nutrition et Mentalité restent possibles à côté. Les règles ci-dessous ne servent plus qu'aux couples validés avant cette règle, gardés tels quels jusqu'à leur fin.

- **Semaine commune** : les 7 prochains jours, à partir d'aujourd'hui. Accueil membre, « Mes programmes ensemble », dès que deux programmes sont validés. Les pages des programmes n'affichent l'encadré que s'il y a un conflit.
- **Difficulté** d'une séance : grosse séance pour les jambes (bas du corps ou corps entier, squat ou soulevé de terre lourd ou en volume, course hors footing, HYROX, sortie longue), autre grosse séance (haut du corps, moteur, lacunes d'Hybride) ou facile.
- **Conflits signalés** : deux programmes le même jour, aucun jour sans séance, jambes chargées au moins 3 jours d'affilée par plusieurs programmes, grosse séance d'un autre programme le jour ou la veille d'un test ou d'une course. Une séance déjà enregistrée n'est plus un conflit.
- **Avant de valider un programme** (avant R-A) : la fenêtre « Ta semaine serait chargée » s'ouvrait s'il créait un conflit ; elle ne s'ouvre plus, le second programme étant refusé. Rien n'est enregistré tant que le membre n'a pas choisi : valider avec la répartition proposée (seul le nouveau programme bouge), valider quand même, ou modifier ses choix. La semaine du nouveau programme est une semaine type : la vraie s'affiche une fois le programme validé.
- **Répartition proposée** : d'autres jours d'entraînement, comparés sur deux semaines. Elle ajoute des jours de repos au programme, sans jamais utiliser ceux que le membre a choisis, ni faire passer une séance à venir dans le passé. Un programme validé avant le choix des jours de repos ne peut pas être déplacé.
- **Tout ne rentre pas** : s'il reste des grosses séances le même jour ou aucun jour sans séance, le site l'explique. Il conseille de garder en entier le programme à l'objectif daté le plus proche et propose d'alléger les autres la semaine suivante (environ 25 % de volume en moins).
- **Hybride** contient déjà la course et le HYROX. Si Course ou HYROX est actif en même temps (deux appareils synchronisés), il n'est pas compté en plus, et le site demande de choisir. Avec Course et HYROX ensemble, il signale qu'Hybride peut préparer les deux.
- **Limites** : la durée des séances, facultative, n'est pas comptée. Les charges et les allures d'un programme ne tiennent pas compte des autres.

### Charges dans Physique (js/physique-program.js)

La charge utilisée se note à la validation, même quand l'objectif est atteint (sans obligation ; jamais demandée à la maison, aux élastiques ou au poids du corps). La séance suivante affiche la charge conseillée :

- **Haut de la fourchette réussi** : +2,5 kg sur un mouvement de base, +1 kg en isolation. Jamais en semaine allégée : la hausse est reportée à la semaine suivante.
- **Réussi avant le haut de la fourchette, séance dure, douleur ou objectif manqué une fois** : même charge.
- **Manqué 2 fois de suite** : −7,5 % et une série en moins.

### Volume par muscle (js/physique-engine.js)

Fondation de la refonte de Physique. Le moteur n'est encore chargé par aucune page : rien ne change à l'écran.

- **12 groupes suivis** : pectoraux, dos, deltoïdes antérieurs, latéraux et postérieurs, biceps, triceps, quadriceps, ischio-jambiers, fessiers, mollets, abdominaux.
- **Comptage** : chaque exercice de musculation a des muscles principaux et secondaires (`MUSCLES_BY_EXERCISE` dans `js/exercise-library.js`). Une série compte 1 pour un muscle principal (volume direct) et 0,5 pour un secondaire (volume indirect). Développé couché 3 × 8 : pectoraux 3 en direct, triceps 1,5 et deltoïdes antérieurs 1,5 en indirect. Équilibre, cardio et mobilité ne comptent pas.
- **Séances enregistrées** : objectif atteint = séries prévues ; mode séance = séries réellement cochées ; objectif manqué = séries prévues, sauf à 0 répétition ; « Non fait », séance non effectuée ou donnée absente = 0, jamais une pénalité. Squat, développé couché et soulevé de terre de Force, HYROX et Hybride, et les accessoires de Force, sont comptés ; une variante libre est signalée, pas devinée.
- **Limites** : ces repères sont prudents, pas des vérités scientifiques. Le 0,5 d'un muscle secondaire est une convention répandue, pas une mesure : la sollicitation réelle dépend de l'amplitude, de la technique et de la proximité de l'échec. Le choix des muscles principaux et secondaires de chaque exercice est une décision de programmation, à relire par un entraîneur. Le volume ne dit rien de l'intensité (charge, répétitions en réserve) ni de la récupération : il sert à repérer les déséquilibres, pas à prédire la progression.

### Analyse Musculation V2 (js/physique-engine.js, lot P-1)

Moteur d'analyse de la future Musculation V2. Seules la note et le rang sont affichés (Dashboard, Performances, section « Musculation ») ; le reste n'est utilisé par aucune page. Conception : `docs/superpowers/specs/2026-12-17-physique-v2/conception.md` (sa note et ses niveaux de 1 à 6 sont remplacés par les règles ci-dessous).

- **11 groupes** (clés de l'évaluation du journal) : pectoraux, dos, épaules, biceps, triceps, avant-bras, abdominaux, quadriceps, ischio-jambiers, fessiers, mollets. Les **épaules** additionnent les trois portions (antérieure, latérale, postérieure), détaillées à part. Les **avant-bras** n'ont aucun volume tant qu'aucun exercice dédié n'est validé ; aucun volume ne leur est attribué depuis d'autres exercices.
- **Période** : l'appelant donne toujours le début (inclus) et la fin (exclue) ; le moteur ne choisit aucun calendrier. Par groupe : séries directes, indirectes, total, **fréquence** (séances où le groupe reçoit au moins une série où il est muscle principal, comptée une fois par séance) et séries directes par séance travaillée. Aucune comparaison à des fourchettes de volume : elles ne sont pas encore validées.
- **Séries notées une par une** (`actual.series`) : seules celles qui ont au moins une répétition comptent.
- **Notes musculaires** : le membre note chaque groupe de 1 à 10 (développement du muscle, jamais les charges). Une couleur par note, du bleu (1) au rouge (10) en passant par le violet ; la note est toujours aussi écrite. Repères affichés sous la silhouette : 1 à 2 débutant, 3 à 4 premiers résultats visibles, 5 à 6 développé, 7 bien développé, 8 très développé, 9 exceptionnel, 10 niveau compétition. **Moyenne** : tous les groupes notés, au demi-point inférieur (5,57 → 5,5), calcul exact en nombres entiers.
- **Rang Musculation** (`ASSESSMENT_RANKS`), d'après la moyenne exacte : Bronze 1 · Argent 3 · Or 4,5 · Elite 6 · Champion 7,5 · Chad 9 · Ultime 10 (10 partout). Il exige une évaluation **complète** : les 6 grands groupes (pectoraux, dos, épaules, quadriceps, ischio-jambiers, fessiers) notés. Une évaluation incomplète a une moyenne, pas de rang ; une évaluation sans aucun groupe est refusée. Le rang retenu est celui de la **dernière évaluation complète** (une incomplète plus récente ne la remplace pas), rangées par date, puis moment d'enregistrement, puis identifiant. Sans évaluation complète : aucun badge (le moteur donne aux futurs programmes un **Bronze provisoire**, et le niveau de Chad à un membre Ultime).
- **Indépendance** : le rang général ne lit ni les records (niveau de force) ni l'ancienneté déclarée.
- **Suggestions de priorités** (deux au plus, jamais enregistrées par le moteur) : les groupes les moins développés de la dernière évaluation complète. Deux au plus bas : tous deux ; plus de deux : présentés « à égalité », au choix du membre ; un seul : proposé, puis le niveau suivant (un groupe : proposé ; plusieurs : « à égalité » pour la seconde place) ; tous égaux : aucune. Un groupe non évalué n'est jamais candidat ; les avant-bras non plus tant que leurs exercices ne sont pas validés. La priorité du profil complète ensuite les places restées libres (pas celles laissées au choix du membre), avec sa source. Un record faible ne rend jamais un groupe candidat.

### Résultat final et bilan du programme (js/program-result.js)

La dernière semaine d'un programme daté (Force, Course, HYROX à une ou deux séances par jour), une carte en tête de la page annonce le jour du test, puis demande le résultat ce jour-là.

- **Force** : la meilleure barre réussie sur chaque mouvement. **Course** : le chrono sur la distance du plan. **HYROX** : le temps total, puis, au choix, les 8 kilomètres et les 8 stations dans l'ordre de la course. La somme des étapes ne peut pas dépasser le temps total ; quand les 16 temps sont là, le reste donne la roxzone.
- Le résultat est enregistré dans la séance du test : rien n'est noté deux fois. Le HYROX à une séance par jour n'a pas de séance le jour de la course : son résultat est rangé à part et ne compte pas parmi les séances prévues. Ce programme attend ce résultat, ou 7 jours après la date, pour se clôturer tout seul.
- Le bilan compare le résultat à l'objectif et au niveau d'avant, compte les séances faites, les objectifs atteints et l'effort moyen, puis donne ce qui a marché et la suite. Seuils : régularité bonne dès 85 % des séances et faible sous 70 % ; station à travailler dès 3 % de retard ; baisse d'allure signalée dès 15 s par kilomètre entre les quatre premiers et les quatre derniers ; effort très élevé dès 8,5/10.
- « Prévu » est le temps du plan le jour de la saisie ; une correction ne le change pas. Avec l'accord du membre (case cochée), les temps remplacent ceux de « Analyse de mes temps ». Un record battu est proposé, jamais enregistré d'office.
- Le bilan reste dans l'Historique, sous le programme terminé. Un programme sans date n'a pas de test final, donc pas de bilan.

### Progression des stations HYROX (js/hyrox-stations.js)

« Ma progression par station » (page HYROX et Historique) réunit les temps notés après les séances des deux formules et ceux des courses. Pour chaque station : dernier temps, temps gagné ou perdu depuis le premier, écart au temps prévu ce jour-là, meilleur temps et courbe. Une ligne « Course (1 km) » suit l'allure HYROX. Si une course est notée dans Mes données, chaque ligne montre aussi son temps « En course » (moyenne des kilomètres pour la course à pied) et l'écart avec le dernier temps d'entraînement. S'il y en a plusieurs, c'est celle des badges, la plus rapide.

Une fraction de station est ramenée à la station complète et marquée « ≈ » : une moitié compte double ; un quart compte quatre fois, divisé par 0,95, car les quarts sont prescrits 5 % plus vite avec du repos. Dans les tours sous fatigue, le quart est prévu à l'allure de course : il compte simplement quatre fois.

**Analyse des points faibles** (`js/hyrox-dashboard.js`, en bas de la page HYROX) : elle évolue après chaque séance. Le niveau actuel d'une station part de son temps de course ; chacun des 3 derniers temps notés à l'entraînement depuis cette course pèse un quart, la course garde le reste, car une station se fait plus vite fraîche qu'en pleine course. Sans temps de course, c'est la moyenne de ces temps d'entraînement. Un « ≈ » signale un niveau corrigé. Les priorités et les couleurs suivent ce niveau. Pour la course, la couleur baisse d'un cran quand les 3 dernières séances rapides (hors footings) sont tenues à 2 % près. Le tableau « Voir chaque temps », les totaux et les programmes gardent les temps de course.

### Mode séance (js/session-mode.js)

« Lancer ma séance » (Physique, Force, HYROX, Hybride ; pas pour une sortie de course seule) ouvre la séance en plein écran, un exercice à la fois : séries à valider, répétitions et charge réelles, repos décompté avec un signal de fin, écran gardé allumé si le navigateur le permet.

- **Séries et repos** : le repos indiqué se prend entre les séries, et aussi après la dernière, avant l'exercice suivant. Le tableau de chaque séance le dit sous le repos (`LuxaSessionMode.restGuide`), avec une phrase d'exemple au-dessus ; le décompte du mode séance annonce ce qui suit (« Repos avant : Rowing barre »). Force affiche 3 min sur les mouvements principaux et 90 s en renforcement.
- À la fin, le formulaire de validation est rempli d'avance et reste modifiable. Un objectif est atteint si toutes les séries sont validées avec les répétitions prévues, sans baisser la charge calculée par le programme. Sinon, les répétitions retenues sont la moyenne sur les séries prévues.
- Un exercice passé arrive sur « Non fait » : sans répétitions, il ne fait ni monter ni baisser les charges. Un exercice que le mode séance n'a pas suivi attend une réponse.
- En Force, HYROX et Hybride, une séance réussie plus lourd que prévu fait monter les charges suivantes.
- La séance en cours est gardée dans l'onglet (`sessionStorage`) jusqu'à l'enregistrement ou la déconnexion.

### Nutrition (js/nutrition-science.js, js/meal-library.js)

Réservé aux membres. Le membre déclare ses allergies (14 allergènes) et son régime (aucun, sans porc, végétarien) dans le Dashboard, choisit un objectif (prise de masse, sèche ou maintien) et un poids cible sur `nutrition.html`, puis valide. Le programme n'a ni séances ni « Valider ma séance » : il affiche la cible du jour, un menu de 4 repas et les pesées.

- **Dépense** : métabolisme de base de Mifflin-St Jeor (10 × kg + 6,25 × taille − 5 × âge, puis +5 pour un homme, −161 pour une femme, moyenne des deux si non précisé) × facteur selon les séances par semaine du profil (2 → 1,375 ; 3 → 1,45 ; 4 → 1,55 ; 5 → 1,65 ; 6 → 1,725). Le poids pris en compte est la dernière pesée (jusqu'à aujourd'hui), sinon le poids du profil.
- **Cible de base** : maintien × 1,00 ; prise de masse × 1,10 ; sèche × 0,80. Arrondie à 10 kcal.
- **Plancher** : jamais sous le métabolisme de base, ni sous 1 500 kcal (homme), 1 200 kcal (femme) ou 1 350 kcal (non précisé). Le plancher gagne toujours, arrondi au pas de 10 kcal supérieur.
- **Protéines** : 2 g/kg en prise de masse, 2,2 g/kg en sèche, 1,8 g/kg en maintien. **Lipides** : 25 % des kcal, au moins 0,8 g/kg. Dans ces deux calculs, le poids est compté **jusqu'à celui d'un IMC de 30** (30 × taille en m²) : voir « Garde-fous ». **Glucides** : le reste (4 kcal/g pour protéines et glucides, 9 kcal/g pour les lipides).
- **Date estimée** : prise de masse +0,35 % du poids par semaine, sèche −0,7 % par semaine ; pas de date en maintien. Cible atteinte : le poids a rejoint le poids cible ; en sèche, le déficit s'arrête alors et la cible du jour couvre la dépense estimée.
- **Ajustement selon les pesées** : un point de contrôle tous les 14 jours depuis la validation. On compare la moyenne des pesées des 7 derniers jours à celle de la fenêtre de 7 jours qui finit 14 jours plus tôt (évolution en % par semaine). Sèche : moins de 0,25 %/semaine → −150 kcal, plus de 1 %/semaine → +100 kcal. Prise de masse : moins de 0,1 %/semaine → +150 kcal, plus de 0,5 %/semaine → −100 kcal. Maintien : moyenne des 7 derniers jours à plus d'1 kg au-dessus du poids cible → −100 kcal, à plus d'1 kg en dessous → +100 kcal. Sans pesée dans une fenêtre, rien n'est évalué. Le cumul est borné à ±20 % de la cible de base.
- **Repas** : petit-déjeuner 25 %, déjeuner 35 %, collation 10 %, dîner 30 % des kcal et des protéines. Chaque plat est mis à l'échelle : les ingrédients « fixe » gardent leur quantité, les « protéine » sont multipliés par un facteur pour la part de protéines, puis les « glucide » pour la part de kcal. Le facteur « protéine » reste entre 0,5 et 2,5, le facteur « glucide » entre 0,25 et 2,5 (aucun autre repas ne compense ; le total du jour reste dans ±10 % de la cible à partir de 1 800 kcal, sinon la page l'indique), les grammes sont arrondis à 5 g, les pièces à l'entier (au moins 1), et les macros affichées sont recalculées après arrondi.
- **Menu du jour** : les plats compatibles (aucun allergène du membre, régime respecté) sont triés par identifiant ; le plat du jour tourne selon le nombre de jours écoulés depuis la validation. « Changer ce plat » passe au suivant ; le choix vaut pour ce jour et ce repas (conservé 14 jours), et n'est jamais affiché s'il devient interdit. Les allergènes d'un plat sont déduits de ses aliments.
- **Sans profil complet** (sexe, âge, taille, poids, séances par semaine), aucun calcul n'est affiché et la checklist reste ouverte.

#### Garde-fous

Ces règles sont des **repères de prudence du site, pas des seuils médicaux validés**. Elles ne posent aucun diagnostic et n'ont pas été relues par un professionnel de santé. Elles s'appliquent aussi aux programmes déjà validés, sans modifier leurs réglages, les pesées ni l'historique.

- **Avant 18 ans** : aucun programme, donc ni calories, ni macros, ni menu, ni pesées, sur la page comme sur l'accueil. La page affiche des conseils généraux et invite à consulter un professionnel. Aucun seuil d'IMC n'est appliqué à un mineur. Un programme déjà validé reste enregistré et peut être abandonné.
- **IMC sous 18,5 (adulte)** : sèche refusée. Si une pesée passe sous ce seuil pendant une sèche, le déficit est suspendu. Quel que soit l'objectif, la cible ne descend plus sous la dépense estimée.
- **Poids cible d'une sèche sous un IMC de 18,5** : refusé, avec le poids minimal accepté. Sur une sèche déjà validée, le déficit est suspendu.
- **Déficit suspendu** : la cible du jour est celle d'un maintien (dépense estimée, 1,8 g/kg de protéines), sans ajustement par les pesées, avec l'explication et le renvoi vers un professionnel.
- **IMC sous 12 ou au-dessus de 80** : poids ou taille sûrement mal saisis. Aucun chiffre ; la pesée du jour reste corrigeable.

Sources et limites (consultées en décembre 2026) :

- **18,5** : repère de l'[OMS](https://apps.who.int/nutrition/landscape/help.aspx?helpid=392) pour l'insuffisance pondérale de l'adulte, et l'un des critères de dénutrition de la [HAS](https://www.has-sante.fr/upload/docs/application/pdf/2022-05/reco368_fiche_outil_denutrition_pa_cd_20211110_v1.pdf). L'IMC ne distingue pas muscle et graisse ; un IMC normal n'exclut ni une dénutrition ni un trouble alimentaire.
- **70 ans et plus** : la HAS utilise un seuil plus élevé (22). Il n'est **pas** appliqué ici : il demande d'abord une validation professionnelle.
- **Poids plafonné à un IMC de 30** : simplification proposée dans une [revue sur l'obésité](https://pure.amsterdamumc.nl/ws/files/142148308/Protein-requirement-in-obesity.pdf), qui reconnaît que ces besoins sont mal connus et évoque environ 1,2 g/kg de ce poids pendant une perte de poids. Les 2,2 g/kg du site restent donc élevés en cas d'obésité : à faire relire par un diététicien. Elle corrige les quantités excessives (150 kg pour 1,78 m, en sèche : 209 g au lieu de 330 g) ; ce n'est pas une prescription.
- **Protéines par kg** : 1,4 à 2 g/kg pour les personnes actives selon l'[ISSN](https://pubmed.ncbi.nlm.nih.gov/28642676/), davantage en déficit pour les pratiquants de musculation. Les 2,2 g/kg de la sèche sont un choix du site. Inadapté en cas de maladie rénale.
- **Dépense** : la formule de Mifflin-St Jeor vient de [498 adultes en bonne santé de 19 à 78 ans](https://agris.fao.org/search/fr/records/65de26fe7c7033e84be9ee76). En dehors, l'estimation est moins sûre.
- **Ce que le site ne sait pas** : grossesse, allaitement, diabète, maladie rénale, trouble du comportement alimentaire. La page invite à demander conseil ; rien n'est demandé ni enregistré.

#### Photos des plats

Une photo par plat, dans `assets/plats/<id>.webp`. Format conseillé : webp, 800 × 600. Sans photo, la carte du repas n'affiche pas de cadre. Fichiers attendus (38 plats, d'après `LuxaMeals.DISHES`) :

**Petit-déjeuner**

- `assets/plats/porridge-avoine-skyr.webp` : Porridge d'avoine, skyr et banane
- `assets/plats/omelette-pain-complet.webp` : Omelette aux tomates et pain complet
- `assets/plats/fromage-blanc-fruits-noix.webp` : Fromage blanc, fruits rouges et noix
- `assets/plats/pancakes-banane-oeufs.webp` : Pancakes banane et œufs
- `assets/plats/tofu-brouille-patate-douce.webp` : Tofu brouillé, patate douce et épinards
- `assets/plats/bowl-whey-avoine.webp` : Bowl whey, avoine et beurre de cacahuète
- `assets/plats/tartine-saumon-avocat.webp` : Tartines saumon, avocat et œufs
- `assets/plats/wrap-jambon-oeufs.webp` : Wrap jambon et œufs brouillés
- `assets/plats/omelette-patate-douce.webp` : Omelette, patate douce et épinards

**Déjeuner**

- `assets/plats/poulet-riz-brocoli.webp` : Poulet, riz et brocoli
- `assets/plats/saumon-patate-douce.webp` : Saumon, patate douce et haricots verts
- `assets/plats/pates-boeuf-tomate.webp` : Pâtes au bœuf et aux tomates
- `assets/plats/bowl-lentilles-oeufs.webp` : Bowl de lentilles, œufs et carottes
- `assets/plats/tofu-saute-riz.webp` : Tofu sauté, riz et courgettes
- `assets/plats/dinde-quinoa-legumes.webp` : Dinde, quinoa et courgettes poêlées
- `assets/plats/salade-pates-thon.webp` : Salade de pâtes au thon
- `assets/plats/wrap-poulet-avocat.webp` : Wraps poulet et avocat
- `assets/plats/pois-chiches-feta-quinoa.webp` : Pois chiches, feta et quinoa
- `assets/plats/crevettes-riz-poivrons.webp` : Crevettes sautées, riz et poivrons

**Collation**

- `assets/plats/skyr-fruits-rouges.webp` : Skyr et fruits rouges
- `assets/plats/pomme-amandes.webp` : Pomme et amandes
- `assets/plats/oeufs-durs-galettes.webp` : Œufs durs et galettes de riz
- `assets/plats/galettes-jambon.webp` : Galettes de riz et jambon
- `assets/plats/shake-whey-banane.webp` : Shake whey et banane
- `assets/plats/fromage-blanc-miel.webp` : Fromage blanc, miel et noix
- `assets/plats/houmous-carottes.webp` : Houmous, carottes et galettes de riz
- `assets/plats/thon-galettes.webp` : Thon et galettes de riz
- `assets/plats/edamame-pomme.webp` : Edamame et pomme

**Dîner**

- `assets/plats/poulet-patate-douce.webp` : Poulet, patate douce et haricots verts
- `assets/plats/cabillaud-riz-epinards.webp` : Cabillaud, riz et épinards
- `assets/plats/omelette-legumes-pain.webp` : Omelette aux courgettes et pain complet
- `assets/plats/boeuf-pommes-de-terre.webp` : Bœuf haché, pommes de terre et haricots verts
- `assets/plats/dinde-pates-legumes.webp` : Dinde, pâtes et courgettes poêlées
- `assets/plats/tofu-pois-chiches-legumes.webp` : Tofu, pois chiches et courgettes poêlées
- `assets/plats/tofu-quinoa-brocoli.webp` : Tofu, quinoa et brocoli
- `assets/plats/saumon-quinoa-brocoli.webp` : Saumon, quinoa et brocoli
- `assets/plats/pates-jambon-brocoli.webp` : Pâtes, jambon et brocoli
- `assets/plats/lentilles-mozzarella.webp` : Lentilles, mozzarella et tomates

### Fiches et vidéos des exercices (js/exercise-demos.js)

« Voir la vidéo », dans la colonne juste à droite du repos (sous l'exercice dans le mode séance et sur téléphone), ouvre sa fiche : le bon geste en trois points, l'erreur fréquente et un conseil. Les fiches couvrent tous les exercices des deux formules HYROX, sauf la course : les 8 stations (règles du règlement HYROX Singles), le squat, le développé couché, le soulevé de terre et les 28 fiches d'`OTHERS` (renforcement, tendons, mobilité, et les mouvements proposés en cas de douleur ou sans matériel). Ces dernières sont reconnues au nom exact affiché dans la séance : renommer un exercice demande de mettre à jour `names`. Force et Musculation montrent la même fiche pour un exercice du même nom.

- **Vidéos actuelles, provisoires** : animations 3D sans son, en boucle, muscles qui travaillent en rouge. Elles sont faites pour LUXA FIT avec un corps MakeHuman (CC0, libre de droits), en attendant les vidéos du propriétaire.
- **Remplacer une vidéo** : déposer un MP4 court et compressé dans `assets/videos/` sous un **nouveau nom** (l'ancien reste une semaine en cache), puis changer `video` dans la fiche. Le cadre est carré. Sans vidéo (`null`), le bouton est « Comment faire » et la fiche ne montre que le texte. Une vidéo avec du son demande de retirer `muted`.
- **Lecture** : Cloudflare ne répond pas aux demandes partielles (`Range`) sur les fichiers du site (vérifié le 24 décembre 2026 : réponse 200 au lieu de 206), ce dont Safari a besoin. La vidéo est donc chargée en entier à l'ouverture de la fiche, puis lue depuis la mémoire (`media-src 'self' blob:` dans `_headers`). Elle doit rester légère. Avec « réduire les animations », elle attend un appui. Si elle ne se charge pas, le texte reste seul.

### Mentalité (js/mindset-data.js)

Réservé aux membres. **Depuis la refonte (R-B), Mentalité est « Bientôt disponible »** : aucun nouveau programme ne peut être validé (le questionnaire reste dans le code, prêt à être rouvert) ; un programme déjà validé reste affiché et se termine normalement. Ce qui suit décrit ce programme. Le membre choisit sa priorité (tenir mes objectifs, mieux dormir, gérer le stress) sur `mentalite.html`, puis valide. Le programme dure **6 semaines à partir du jour de validation**, un thème par semaine : fixer ton cap, mieux dormir, construire tes habitudes, les jours sans, stress et récupération, tenir sur la durée. Le thème de la priorité passe en semaine 1, les autres suivent dans cet ordre, et « Tenir sur la durée » ferme toujours le programme.

- **Chaque semaine** : une leçon courte, une vidéo facultative et 3 actions concrètes. « Valider ma semaine » demande « Fait » ou « Non fait » pour chaque action (aucune action tenue est une réponse valable : « Non effectuée », 0/3, sans compter parmi les semaines validées), puis les enregistre dans le journal des séances (programme `mentalite`, même clé et même table que les autres programmes, sans migration). Ces validations ne comptent pas dans « Ma semaine » de l'accueil.
- **Ajouter une vidéo** : déposer le fichier dans `assets/videos/` (MP4, court, compressé) et renseigner `video: "assets/videos/<nom>.mp4"` dans le thème concerné de `js/mindset-data.js`. Sans vidéo (`null`), rien n'est affiché. Les vidéos sont servies par le site, sans service tiers.
- Au-delà de la 6e semaine, le programme est terminé : le membre garde ses semaines validées et l'abandonne pour en recommencer un.

### Rangs (js/performance.js)

Source unique pour toutes les pages et le programme HYROX. Une échelle pour tout le monde : Bronze se valide dans les premiers mois d'entraînement, Chad correspond au top 1 %, les autres rangs sont répartis entre les deux. **Ultime**, au-dessus de Chad, se situe au-delà du top 1 % : c'est un rang d'affichage, sans effet sur les programmes, qui voient un Ultime comme un Chad (`getMemberRanks`, `getRankTables`). Ses seuils prolongent l'écart Champion → Chad en Force et en Course (VDOT 69 homme, 59 femme) ; en HYROX, ils retirent environ 8 % au chrono de Chad. Chaque rang affiche à qui il correspond. Seuils homme (femme entre parenthèses) :

- **Force**, en multiple du poids de corps (développé couché / squat / soulevé de terre) : Bronze 0,5 / 0,75 / 1 · Argent 0,75 / 1 / 1,25 · Or 1 / 1,35 / 1,6 · Elite 1,25 / 1,65 / 2 · Champion 1,5 / 2 / 2,4 · Chad 1,75 / 2,4 / 2,9 · Ultime 2 / 2,8 / 3,4 (femme : Bronze 0,35 / 0,6 / 0,8 … Chad 1,15 / 1,9 / 2,3 · Ultime 1,35 / 2,25 / 2,7). Sans profil enregistré, le calcul utilise 70 kg.
- **Course** (5 km / 10 km / semi / marathon, même VDOT pour un rang) : Bronze 35:00 / 1:13:00 / 2:41:00 / 5:30:00 · Argent 30:00 / 1:02:30 / 2:18:00 / 4:45:00 · Or 26:00 / 54:00 / 2:00:00 / 4:08:00 · Elite 22:30 / 46:45 / 1:43:30 / 3:35:00 · Champion 19:30 / 40:30 / 1:29:30 / 3:07:00 · Chad 17:00 / 35:15 / 1:18:00 / 2:43:00 · Ultime 15:05 / 31:20 / 1:09:15 / 2:25:00 (femme : un rang plus lent, Bronze 40:00 … Chad 19:45 / 41:00 / 1:30:45 / 3:09:00 · Ultime 17:15 / 35:50 / 1:19:15 / 2:45:45). Semi et marathon sont facultatifs ; chaque distance renseignée doit atteindre le seuil.
- **HYROX** : Bronze = course terminée · Argent 1:55 · Or 1:40 · Elite 1:25 · Champion 1:12 · Chad 1:02 · Ultime 0:57 (femme 2:10 · 1:52 · 1:36 · 1:22 · 1:10 · 1:04).
- **Musculation** (échelle de `physique.html`, rang du membre d'après ses notes musculaires, voir « Analyse Musculation V2 ») : moyenne sur 10 des muscles notés, jamais les charges : Bronze 1 · Argent 3 · Or 4,5 · Elite 6 · Champion 7,5 · Chad 9 · Ultime 10. Repères FFMI (masse sans graisse en kg / taille² en m), indicatifs : Argent 19,5 · Or 20,5 · Elite 21,5 · Champion 22,5 · Chad 24 · Ultime 25 (femme 16 · 17 · 18 · 19 · 20,5 · 22). Choix de LUXA FIT, placés entre la médiane des 18-34 ans (18,9 et 15,4, Schutz 2002) et le haut des sportifs étudiés (25,0 au plus chez les hommes sans stéroïdes, Kouri 1995 ; 18,8 ± 2,1 chez des sportives universitaires, Harty 2019).
- **Mes badges** (Dashboard, `js/rank-badges.js`) : les sept rangs de chaque sport, de Bronze à Ultime. Jusqu'au rang actuel, ils sont obtenus ; les autres sont grisés, « À débloquer ». Chaque badge, obtenu ou non, affiche ce que le rang demande : temps, charge ou moyenne des notes musculaires (`getRankLimits`, `getStationLimits`). Toucher un badge obtenu, sous-badges compris, rejoue l'animation et le son de son passage de rang (`LuxaRankShow`), sans rien enregistrer. Un rang est daté du jour depuis lequel les performances le tiennent sans interruption, d'après le registre des records ; une valeur baissée est donc une correction, et un rang perdu redevient « À débloquer ». « Obtenu le » : date de la performance ; « Enregistré le » : première valeur laissée à la date du jour, peut-être plus ancienne ; « Date inconnue » : performance antérieure au registre, jamais estimée. La Force utilise le poids actuel du profil, comme « Mes niveaux d'entraînement ». Musculation : dates des évaluations complètes qui tiennent le rang sans interruption. Sous Force et Course, des **sous-badges** donnent les sept rangs de chaque mouvement (squat, développé couché, soulevé de terre) et de chaque distance (5 km, 10 km, semi-marathon, marathon), chacun jugé seul, avec les mêmes seuils et les mêmes règles de date. Sous HYROX, un sous-badge par **station** : temps de la course la plus rapide, même s'il est moins bon qu'un autre ; sans lui, meilleur temps d'une station complète à l'entraînement (jamais une fraction, ni une course en doubles). Bronze : station terminée. Ultime : temps médian des Elite 15 par sexe, avec les charges Pro (`ELITE_15_STATIONS`, relevé sur roxtimes.com le 22/12/2026). Les rangs entre les deux demandent la part de la station dans le chrono HYROX du rang, avec la répartition du programme HYROX (`stationTargets`) : ce sont des estimations, annoncées comme telles ; si celle de Chad est plus rapide que les Elite 15 (wall balls hommes), Chad se place à mi-chemin entre Champion et Ultime. Le sous-badge **Course + Roxzone** (`runRoxzone`) juge la moyenne par kilomètre, Roxzone comprise : (course totale + Roxzone) ÷ 8, si les deux sont connues et hors doubles, sans date. Bronze : course terminée. Ultime : course totale médiane des Elite 15 ÷ 8 (3:54 et 4:14), qui comprend déjà la Roxzone puisqu'ajoutée aux huit stations elle donne leur chrono final. Entre les deux : ce qui reste du chrono HYROX du rang sans les stations, ÷ 8 (estimation). Seuils sans rapport avec « Mes classements », qui n'a toujours aucun seuil HYROX.
- **Détail d'un rang** (accueil, `js/rank-detail.js`) : passer la souris sur un rang de « Mes niveaux d'entraînement », ou toucher « Voir le détail », montre chaque mouvement, distance ou station avec son propre badge, la valeur actuelle et ce que demande **son propre rang suivant** (« Chad : 4:14 »), avec les seuils de « Mes badges » ; au rang Ultime, « Rang maximal ». Le rang suivant du sport reste celui de la barre. HYROX : la course complète d'abord, seule à décider du rang ; les temps des stations et de « Course + Roxzone » sont annoncés comme estimés. Musculation : une seule ligne, la moyenne des dernières notes complètes et celle que demande le rang suivant. Rien n'est enregistré.
- **Adaptation au profil** : à 60 ans et plus, ou en cas de douleur, les mouvements à risque sont remplacés (ex. squat barre → presse à cuisses) et l'intensité est plafonnée. Ces programmes ne remplacent pas un avis médical.

## Base de données et comptes (Supabase)

Le Dashboard et les programmes sont réservés aux membres connectés ; les pages publiques affichent toujours les records de l'auteur. Sans configuration, l'espace membre reste fermé.

Deux univers : le visiteur découvre celui de l'auteur (récit, records, pages Entraînement et Mentalité, et page Nutrition vue comme un visiteur), le membre ne voit que le sien. Les éléments propres à l'auteur portent `data-visitor-only` et disparaissent dès qu'une session est ouverte ; le pied de page change aussi. Le visiteur a le menu de l'auteur : Accueil, Entraînement, Nutrition, Mentalité. Le membre a le sien : Accueil, Mes programmes, Dashboard, Historique ; le compte s'ouvre par le bouton à son nom, à droite. « Mes programmes » range ses programmes par pilier (Entraînement, Nutrition, Mentalité) : le programme en cours, ou les catégories à choisir (HYROX en deux formules : 1 séance par jour, programme HYROX ; 2 séances par jour, programme Hybride). « Historique » réunit ses courbes de progression, ses records datés (avec la valeur précédente) et ses programmes terminés et abandonnés, chacun avec ses séances et leur verdict ; rien n'y est modifiable ni reprenable. Le programme Physique s'affiche « Musculation » (refonte R-B) ; sa clé `physique` et sa page `physique.html` ne changent pas. Sur `training.html`, un membre voit ses 5 programmes d'entraînement ; sur `mentalite.html`, « Bientôt disponible » ou son programme Mentalité déjà validé. Le Dashboard affiche une rubrique à la fois : Profil, Performances, Objectifs, Physiologie. Sur l'accueil, un membre voit son propre espace, son programme en premier : salutation, objectif daté le plus proche et sa faisabilité, ses rangs, « Ma semaine » (une case par séance, course en bleu, salle et HYROX en jaune ; séances validées cette semaine, semaines d'affilée avec au moins une séance, dernière séance ; masqué sans séance), une carte par programme validé (semaine en cours, avancement du plan s'il vise une date, séances validées cette semaine, verdict de la dernière séance, lien vers la prochaine séance), ou, s'il n'en a validé aucun, les trois piliers vers « Mes programmes » (Mentalité : bientôt disponible).

Pour activer les comptes :

1. Créer un projet sur [supabase.com](https://supabase.com).
2. Dans **SQL Editor**, exécuter les fichiers de `supabase/migrations/` **dans l'ordre de leur date**. Ils créent les tables `profiles`, `performances`, `performance_history`, `hyrox_race_data`, `training_goals`, `training_log` et `nutrition`, puis les trois tables des classements (`ranking_*`) ; chaque utilisateur n'accède qu'à ses propres lignes (RLS). S'il en manque un, les données concernées restent sur l'appareil et le site le signale. Deux protections contre les anciens onglets s'ajoutent ensuite : `docs/superpowers/specs/2026-12-14-historique-sportif/` (format du journal) et `docs/superpowers/specs/2026-12-16-sessions-anciennes/` (version du site). **En production, tout est déjà en place** (vérifié le 21 décembre 2026).
3. Dans **Project Settings → API**, copier la _Project URL_ et la clé _anon public_ dans `js/supabase-config.js`. **Ne jamais y mettre la clé `service_role`.**
4. Dans **Authentication → URL Configuration** :
   - mettre `https://luxa.lucaslolo1312.workers.dev` en _Site URL_ ;
   - ajouter `https://luxa.lucaslolo1312.workers.dev/compte.html` et `https://luxa.lucaslolo1312.workers.dev/compte` dans _Redirect URLs_, pour la confirmation d'e-mail et le mot de passe oublié.
5. Dans **Authentication → Providers → Email**, laisser « Confirm email » activé (recommandé).

Fonctionnement :

- À la connexion, les données du compte sont récupérées. Si l'appareil a des données plus récentes, ce sont elles qui sont envoyées.
- Ensuite, chaque modification est synchronisée automatiquement. Deux appareils utilisés en même temps ne s'écrasent plus : séances, programmes, objectifs, pesées et allergies sont réunis (une séance annulée reste annulée) ; pour le profil, les performances et les temps HYROX, la dernière modification gagne (d'après l'heure de l'appareil).
- **Envoi conditionnel** : l'appareil ne remplace une ligne du compte que si elle n'a pas changé depuis qu'il l'a lue (même membre, même `updated_at`). Si un autre appareil a écrit entre-temps, rien n'est écrasé : l'appareil relit le compte, refait la fusion (ou le départage), puis renvoie, 3 fois au plus. Après trois échecs, ses modifications restent sur l'appareil, signalées « à envoyer », et repartent à la synchronisation suivante.
- **Données effacées depuis un autre appareil** (« Effacer mes données en ligne ») : un appareil qui les avait déjà synchronisées ne les renvoie jamais. Il garde sa copie et le signale sur la page Compte ; seule une déconnexion confirmée l'efface. Le site ne distingue pas un effacement volontaire d'une perte côté serveur : toute disparition est traitée comme volontaire.
- Limites : la protection repose sur le déclencheur `set_updated_at` (heure du serveur, à la microseconde) et sur le verrouillage de ligne de PostgreSQL ; elle n'a été vérifiée qu'avec le faux Supabase des tests, pas contre une vraie instance. Une version du site antérieure à cette règle écrirait sans condition : la base refuse maintenant ses écritures (« Nouvelle version du site », ci-dessous).
- **Nouvelle version du site** : un onglet resté ouvert compare sa version (`APP_VERSION` dans `js/account.js`) à `/version.json` et affiche « Une nouvelle version de LUXA FIT est disponible… » avec un bouton « Actualiser » et les nouveautés des versions que l'onglet n'a pas encore (les 3 plus récentes, les autres repliées). Rien n'est rechargé sans le membre ; avant d'actualiser, le site envoie ce qui attend et dit honnêtement ce qui n'est pas encore dans le compte ou qu'une séance est en cours. Aucune déconnexion, aucune donnée effacée. **À chaque mise en ligne, augmenter le numéro dans `js/account.js` et `version.json`, et ajouter en tête de `news` (`version.json`) une phrase simple qui dit au membre ce qui change.** Côté base, une protection refuse les écritures d'une version trop ancienne ; elle est installée depuis le 20 décembre 2026 (`docs/superpowers/specs/2026-12-16-sessions-anciennes/`).
- Ce qui n'a pas pu être envoyé est nommé sur la page Compte (« Synchronisation incomplète »), puis renvoyé au retour du réseau.
- Chaque changement de record est historisé côté serveur.
- « Se déconnecter » se trouve dans l'en-tête de toutes les pages : toucher son nom ouvre un petit menu (« Mon compte », « Se déconnecter »).
- À la déconnexion, les modifications en attente sont envoyées, puis toutes les données d'entraînement sont effacées de l'appareil ; elles reviennent à la connexion suivante. Si l'envoi échoue, une confirmation est demandée. Si la session expire toute seule, seul ce qui n'a pas été envoyé reste sur l'appareil, pour le même compte.

Limite : le bouton « Effacer mes données en ligne » vide les tables mais ne supprime pas l'utilisateur d'authentification. Pour cela, utiliser le tableau de bord Supabase ou une Edge Function avec la clé `service_role`.

## Hébergement (Cloudflare Workers)

Le site est publié sur `https://luxa.lucaslolo1312.workers.dev`. Seuls les fichiers autorisés dans `.assetsignore` sont mis en ligne. Pour vérifier en local avec le runtime Cloudflare : `npx wrangler dev`.

Chaque fusion dans `main` met le site en ligne en une à deux minutes. Avant chaque mise en ligne, augmenter ensemble le numéro de `js/account.js` (`APP_VERSION`) et de `version.json`, et y ajouter la nouveauté en tête de `news`.

## Pas encore disponible

- Paiements, vidéos privées et formations.
