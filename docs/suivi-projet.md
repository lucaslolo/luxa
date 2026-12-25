# Suivi du projet LUXA FIT

Document de reprise : état réel, lots, décisions et blocages. Mis à jour à la fin de chaque lot. Les règles de travail restent celles de `CLAUDE.md`.

Dernière mise à jour : 23 décembre 2026, avec les classements remplis par le Dashboard (version 56 du site).

## État en production

- `main` = production (Cloudflare construit et publie chaque fusion).
- **Version du site** : `version.json` sur `main`. Journal au format 6. Toutes les migrations de `supabase/migrations/` sont appliquées, `20261223140000_dashboard_podium.sql` depuis le 23 décembre 2026 ; la dernière, `20261223170000_public_board.sql`, s'installe avant la fusion de la PR #95 ; les limites de taille et la réduction des droits le sont depuis le 22 décembre 2026 (cinq contrôles « ok », nombre de lignes inchangé dans les sept tables). Les trois tables des classements et la fonction `ranking-validate` sont installées depuis le même jour. RLS actif sur les 7 tables (vérifié en lecture seule le 21 décembre 2026).
- En ligne : refonte R-A (états et piliers des programmes), R-B (menu membre, « Mes programmes », « Historique », nom « Musculation », Mentalité « Bientôt disponible »), R-H1, P-1, logo chromé, S-1, D-1, D-2, R-C, E-1, D-3, D-5 et T-1 (détail dans le tableau).
- `require_current_client` est installé et vérifié en production (20 décembre 2026, 13:00:35 UTC) : la base refuse les écritures d'une version du site inférieure à 1.

### Versions mises en ligne

| Version | Contenu                                                                                                          | PR   | Date       |
| ------- | ---------------------------------------------------------------------------------------------------------------- | ---- | ---------- |
| 3       | Nouveau design, HYROX sur une page, programmes revus, temps des stations                                         | #24  | 21/12/2026 |
| 4       | Flèches des réseaux sociaux retirées sur mobile                                                                  | #26  | 21/12/2026 |
| 5       | Accueil : semaines types des quatre programmes, qui défilent                                                     | #27  | 21/12/2026 |
| 6       | Résultat du dernier jour, bilan du programme, progression par station HYROX                                      | #31  | 21/12/2026 |
| 7       | « Se déconnecter » dans l'en-tête                                                                                | #32  | 21/12/2026 |
| 8       | Comptes sur un appareil partagé, historique complet, conflit de profil                                           | #33  | 22/12/2026 |
| 9       | Date de naissance, questionnaire d'inscription                                                                   | #35  | 22/12/2026 |
| 10      | Effacement des données interrompu : ce qui reste est dit, second essai                                           | #41  | 22/12/2026 |
| 15      | Page Confidentialité et mentions légales, suppression du compte                                                  | #28  | 22/12/2026 |
| 18      | Même ordre partout : Musculation, Force SBD, Course à pied, HYROX                                                | #57  | 22/12/2026 |
| 19      | Historique : programmes en cours et terminés seulement                                                           | #55  | 22/12/2026 |
| 20      | « Mes badges » : de Bronze à Ultime, avec ceux qui restent à débloquer                                           | #56  | 22/12/2026 |
| 21      | Notes musculaires de 1 à 10, badges Musculation                                                                  | #58  | 22/12/2026 |
| 22      | Page « Mes classements » (Force SBD, Course, temps HYROX) ; « Mes rangs » devient « Mes niveaux d'entraînement » | #54  | 22/12/2026 |
| 23      | Sous-badges par mouvement et par distance                                                                        | #59  | 22/12/2026 |
| 24      | Animation et son au passage de rang                                                                              | #60  | 22/12/2026 |
| 25      | Inscriptions avec un code d'invitation                                                                           | #61  | 22/12/2026 |
| 26      | Animation et son pour les rangs Musculation                                                                      | #62  | 22/12/2026 |
| 27      | Message clair si le code d'invitation est faux                                                                   | #65  | 22/12/2026 |
| 28      | Sauvegarde quotidienne des données des membres                                                                   | #64  | 22/12/2026 |
| 29      | Séries et repos expliqués dans chaque séance                                                                     | #66  | 22/12/2026 |
| 30      | Accueil : rangs au centre, badges plus grands                                                                    | #67  | 22/12/2026 |
| 31      | Conseils après une course, selon la séance prévue                                                                | #69  | 22/12/2026 |
| 32      | Badges HYROX par station et nouveau badge général                                                                | #71  | 22/12/2026 |
| 33      | HYROX : stations trop faciles, renforcement du samedi pour les coureurs                                          | #70  | 22/12/2026 |
| 35      | Notes musculaires : ce que vaut chaque note                                                                      | #73  | 22/12/2026 |
| 37      | Logique et sécurité des programmes                                                                               | #74  | 22/12/2026 |
| 38      | Badges HYROX : rang Ultime aux temps des Elite 15                                                                | #76  | 23/12/2026 |
| 39      | Notes musculaires : repères plus accessibles                                                                     | #78  | 23/12/2026 |
| 40      | Accueil : « Mon parcours » en carte au trésor                                                                    | #79  | 23/12/2026 |
| 41      | Semaine de récupération et dernière semaine : 40 % de volume en moins                                            | #75  | 23/12/2026 |
| 43      | Choix d'entraînement des programmes                                                                              | #80  | 23/12/2026 |
| 44      | Accueil : badges sans le nom du rang                                                                             | #81  | 23/12/2026 |
| 45      | HYROX : second travail des tendons et de la souplesse, au jour 3                                                 | #82  | 23/12/2026 |
| 46      | Mes badges : le temps ou la charge à atteindre sur chaque badge                                                  | #83  | 23/12/2026 |
| 47      | HYROX : kilomètres par semaine                                                                                   | #84  | 23/12/2026 |
| 48      | Mes badges : revoir l'animation d'un badge obtenu                                                                | #85  | 23/12/2026 |
| 49      | Podium des membres                                                                                               | #72  | 23/12/2026 |
| 56      | Classements remplis par le Dashboard, podium par compétence                                                      | #91  | 23/12/2026 |
| 60      | Classement public, nom du compte, accord en un clic                                                              | #95  | 23/12/2026 |
| 62      | Progression : bilan de la semaine                                                                                | #98  | 23/12/2026 |
| 64      | HYROX : coller ses résultats au lieu de les saisir                                                               | #100 | 23/12/2026 |
| 65      | Tendon d'Achille, catégorie HYROX dans le questionnaire                                                          | #102 | 23/12/2026 |
| 66      | Accueil des nouveaux membres : bienvenue, visite guidée, premiers badges                                         | #101 | 23/12/2026 |
| 72      | Page d'un membre, ouverte depuis le classement                                                                   | #108 | 23/12/2026 |
| 73      | Page d'un membre : « Bio » à la place de « Mon parcours »                                                        | #109 | 23/12/2026 |
| 74      | HYROX : une séance validée garde ses distances, temps et charges                                                 | #111 | 23/12/2026 |
| 76      | HYROX : un temps par série de station, moyenne calculée                                                          | #112 | 23/12/2026 |
| 80      | « Mes dernières performances » : supprimer une ligne, détail de la course HYROX                                  | #116 | 24/12/2026 |
| 81      | Page d'un membre : badges pas encore obtenus verrouillés                                                         | #117 | 24/12/2026 |
| 82      | Accueil visiteur : nouveaux logos des trois piliers, Entraînement en premier                                     | #118 | 24/12/2026 |
| 85      | En-tête et cases du visiteur à la couleur de chaque pilier                                                       | #120 | 24/12/2026 |
| 86      | Page d'un membre : vrai rang Musculation, si le membre le montre                                                 | #121 | 24/12/2026 |
| 87      | HYROX : toutes les courses gardées, badges de la plus rapide                                                     | #123 | 24/12/2026 |
| 88      | Force, Course, Musculation : une séance validée garde son tableau                                                | #124 | 24/12/2026 |
| 89      | Page « Installer LUXA sur ton téléphone », icône Android plus nette                                              |      | 24/12/2026 |
| 93      | HYROX : temps moyen par série calculé, plus jamais saisi                                                         | #129 | 24/12/2026 |
| 95      | Bandeau « Actualiser » : les nouveautés de la mise à jour                                                        |      | 24/12/2026 |
| 96      | En-tête jaune partout, sauf Nutrition et Mentalité dans le menu                                                  | #132 | 24/12/2026 |
| 97      | Séances du 25 décembre et du 1er janvier annulées dans tous les programmes                                       |      | 24/12/2026 |
| 98      | « Classements » toujours en jaune dans le menu                                                                   | #133 | 24/12/2026 |
| 99      | Musculation sur l'accueil visiteur ; « Mes données » : niveaux en tête, puis données par sport                   | #135 | 24/12/2026 |
| 101     | Icône de l'application : le mot LUXA au lieu du L                                                                |      | 24/12/2026 |
| 102     | HYROX : 4 × 4 min, fractionné varié et tours sous fatigue                                                        | #137 | 24/12/2026 |
| 103     | Accueil membre : Musculation dans « Mes niveaux d'entraînement »                                                 | #138 | 24/12/2026 |
| 104     | « Classements » en jaune seulement sur sa page                                                                   |      | 24/12/2026 |
| 105     | « Mes données » : SBD, course et HYROX illustrés ; test de 12 minutes retiré                                     | #141 | 24/12/2026 |
| 107     | Progression : courbes d'entraînement qui dépassaient de l'écran sur téléphone                                    |      | 24/12/2026 |
| 108     | HYROX : points faibles qui évoluent avec les séances, sans alerte rouge                                          |      | 24/12/2026 |
| 109     | Progression : courbes selon le programme en cours, départ et prévision                                           |      | 24/12/2026 |
| 110     | Séances : « Comment faire » pour le SBD et les 8 stations HYROX, prêt pour les vidéos                            |      | 24/12/2026 |
| 112     | Séances : 11 vidéos 3D provisoires du mouvement, muscles en rouge                                                |      | 24/12/2026 |
| 113     | Progression : l'onglet Objectif montre seulement le programme en cours                                           |      | 24/12/2026 |
| 115     | Course et HYROX : footings réglés sur le cardio des courses Garmin, séances rapides inchangées                   |      | 24/12/2026 |
| 116     | Progression : temps de la course HYROX à côté des temps d'entraînement, par station                              |      | 24/12/2026 |
| 117     | Programmes : séances repliées, affichées en choisissant leur jour                                                |      | 24/12/2026 |
| 120     | Mes programmes : badge, couleur et semaine type ; Nutrition : cadran des calories                                |      | 24/12/2026 |
| 121     | Progression : records et objectif dessinés ; Mon compte en onglets                                               |      | 24/12/2026 |
| 122     | Séances : barre chargée, cadran d'allure, badge de station                                                       |      | 24/12/2026 |
| 126     | HYROX : une vidéo pour chaque exercice des séances, sauf la course                                               |      | 24/12/2026 |
| 127     | Page d'un membre : photos de son physique, photo de profil à cadrer                                              | #160 | 24/12/2026 |
| 128     | Page d'un membre : titres des photos, vue de face, de dos et de profil                                           |      | 25/12/2026 |
| 129     | Mes programmes : un onglet par pilier ; Mes données : partie HYROX rangée                                        |      | 25/12/2026 |
| 130     | Progression, Objectif : prévisions en course, en HYROX et pour les 8 stations                                    |      | 25/12/2026 |
| 131     | Homme ou femme ne se change plus une fois enregistré                                                             |      | 25/12/2026 |
| 132     | Preuves du classement : photos et vidéos par e-mail                                                              |      | 25/12/2026 |
| 133     | Confidentialité : copie chiffrée sur l'ordinateur de l'éditeur, 14 jours au plus                                 |      | 25/12/2026 |

Sans nouveau numéro, le 22/12/2026 : choix de 1 ou 2 séances HYROX dans le questionnaire (#34), badges de rang par sport (#37), rang Ultime (#39), migrations de protection de la base (#36), tests GitHub en parallèle (#38), scripts étrangers bloqués par le navigateur (#40), instructions de Claude allégées et rangées par zone (#43).

### PR ouvertes

| PR  | Contenu                                                                 | Ce qui manque                                                                                   |
| --- | ----------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| #25 | Évaluation physique, douleurs, journal au format 4 (brouillon)          | **sauvegarde vérifiée des 7 tables juste avant**, fusion de `main`, numéro de version à changer |
| #29 | Musculation V2 : questionnaire et page (brouillon, posée sur #25)       | #25 d'abord, décisions ci-dessous                                                               |
| #30 | Accueil : essayer une première semaine sans compte (brouillon, sur #29) | #29 d'abord                                                                                     |

Les PR #13, #14, #15, #17, #21 et #23 sont fermées (contenu repris dans #24 et #25) ; leurs branches sont gardées.

## Lots

Ordre validé par le propriétaire : PR #7 → R-A → R-B → R-H1 → P-1 → P-J → P-2 → P-3 → P-4, puis R-H2 (historique complet).

| Lot  | Contenu                                                                            | État                                                      |
| ---- | ---------------------------------------------------------------------------------- | --------------------------------------------------------- |
| #7   | Moteur de volume par muscle (`js/physique-engine.js`) et tests unitaires           | Fusionné                                                  |
| R-A  | Journal format 3 : piliers, un programme d'entraînement actif, clôtures, fusion    | Fusionné (PR #9)                                          |
| R-B  | Navigation membre, « Mes programmes », « Historique », « Musculation »             | Fusionné (PR #10)                                         |
| R-H1 | Historique : courbes, records, séances des programmes passés                       | En ligne (PR #11)                                         |
| P-1  | Moteur d'analyse Musculation V2 (période, note, rang général, priorités suggérées) | En ligne (PR #12)                                         |
| P-J  | Journal format 4 : historique des adaptations                                      | PR #25 en brouillon                                       |
| P-2  | Nouveau générateur Musculation, écran d'évaluation, questionnaire initial          | PR #25 (générateur, évaluation) et #29 (page), brouillons |
| P-3  | Charges série par série, RIR, adaptations                                          | Après P-2 et P-J                                          |
| P-4  | Ordre des exercices modifiable                                                     | Après P-2                                                 |
| R-H2 | Historique complet (évaluations, chronos de circuits, adaptations)                 | Après P-J                                                 |
| D-1  | Design : en-têtes courts, Dashboard par rubriques, programmes en tête des accueils | En ligne (PR #24)                                         |
| D-2  | Menu membre plus simple, bouton rouge « Abandonner » dans « Mes programmes »       | En ligne (PR #24)                                         |
| R-C  | HYROX et Hybride réunis : une page, 1 ou 2 séances par jour                        | En ligne (PR #24)                                         |
| S-1  | Temps réels des stations et « Jour 8 » en semaine 2                                | En ligne (PR #24)                                         |
| E-1  | Programmes HYROX et Course revus d'après les études (version 2)                    | En ligne (PR #24)                                         |
| D-3  | Design : identité « la semaine », séances matin et soir côte à côte                | En ligne (PR #24)                                         |
| D-5  | Accueil : semaines types des quatre programmes, flèches des réseaux retirées       | En ligne (PR #26 et #27)                                  |
| T-1  | Résultat du dernier jour, bilan du programme, progression par station HYROX        | En ligne (PR #31)                                         |
| D-4  | « Se déconnecter » dans l'en-tête, retiré de la page Compte                        | Fusionné (PR #32)                                         |
| S-2  | Comptes : appareil partagé, historique complet, conflit de profil                  | En ligne (PR #33)                                         |
| S-3  | Comptes : effacement interrompu, ce qui reste est dit et un second essai termine   | En ligne (PR #41)                                         |
| K-0  | Classements : règles et seuils                                                     | Branche `docs/k-0-classements`, sans PR                   |
| K-1  | Classements : calibration SBD reproductible                                        | Branche `refonte/k-1-calibration`, sans PR                |
| K-2  | Classements : architecture et plan de développement                                | Branche `refonte/k-2-conception`, sans PR                 |
| K-3  | Classements : moteur et seuils                                                     | Branche `refonte/k-3-moteur`, sans PR                     |
| K-4  | Classements : base de données (trois tables), installée en production              | PR #54 (d'abord #42)                                      |
| K-5a | Classements : calcul des rangs par le serveur, installé en production              | PR #54 (d'abord #44)                                      |
| K-5b | Classements : enregistrement et synchronisation                                    | PR #54 (d'abord #48)                                      |
| K-6  | Classements : page « Mes classements », Force et Course                            | PR #54 (d'abord #49)                                      |
| K-7  | Classements : temps des stations HYROX, sans rang                                  | PR #54 (d'abord #51)                                      |
| K-8  | « Mes rangs » devient « Mes niveaux d'entraînement » sur l'accueil et le Dashboard | PR #54                                                    |
| K-9  | Classements : podium des membres                                                   | PR #72                                                    |
| K-10 | Classements : remplis par le Dashboard, podium par compétence                      | PR #91                                                    |
| K-11 | Classements : podium public, sans pseudonyme à saisir                              | PR #95                                                    |
| K-12 | Classements : performances validées sur preuve                                     | Branche `feat/preuves-classement`                         |

Références : conception Musculation V2 `docs/superpowers/specs/2026-12-17-physique-v2/conception.md` ; conception R-0 (format 3) sur la branche locale `refonte/r-0-conception`, pas encore envoyée sur GitHub.

## Décisions qui attendent le propriétaire

- **Mise en ligne de la PR #25** (version du site suivante : évaluation, douleurs, journal au format 4) : seulement après une sauvegarde vérifiée des 7 tables Supabase, faite juste avant. Aucun SQL à écrire : le déclencheur `training_log_keep_format` accepte déjà le format 4.
- **Mentions légales et confidentialité (PR #28)** : page complétée le 22 décembre 2026 avec les informations du propriétaire (site personnel et gratuit, Belgique, sans adresse postale). À revoir si le site rapporte de l'argent. Restent conseillés : la relecture par une personne compétente, et l'accord des membres déjà inscrits, dont l'ancien texte ne citait pas les données de santé.
- **Musculation V2 (PR #29)** : ajouter un second exercice de mollets ? Que faire du plafond de séries dépassé en Powerbuilding, rang Champion ou Chad, 5 ou 6 séances ?
- **Valeurs chiffrées de Musculation V2** (V1 à V15) : validées le 20 décembre 2026, dans `chiffrage-p2.md` (PR #25).
- **Avant-bras** (exercices dédiés) et **corrections anatomiques** : reportés par le propriétaire.
- **Fusions** : toujours faites par le propriétaire ou avec son accord (une fusion publie en production). Chaque fusion demande un accord pour cette PR précise ; les PR #25, #29 et #30 attendent en plus les points ci-dessus.

## Bugs et limites connus

- Objectif de kilomètres (version 51) : HYROX à 2 séances par jour et Course montent vers un nombre de kilomètres choisi (`config.kmGoals`), 13 % au plus par semaine de charge. Le journal reste au format 4.
- Un temps par série de station (version 76) : le journal passe au **format 5** (`setSeconds` par exercice). La PR 25 devra prendre un format plus haut.
- Kilomètres par semaine (version 47) : le journal passe au **format 4** (`weeklyKm`, `agenda.km`). La PR 25 (`refonte/integration-v4`), pas fusionnée, utilise aussi le format 4 pour d'autres champs : elle devra passer au format 5 et garder `weeklyKm`. Un onglet resté ouvert sur une version antérieure demande d'actualiser la page avant d'enregistrer.
- Notes musculaires (version 21) : le journal reste au format 3. Un onglet resté sur une version antérieure ne connaît que les notes de 1 à 6 : s'il réécrit le journal, il efface les notes de 7 à 10, à ressaisir. Accepté par le propriétaire le 22 décembre 2026.
- Un très vieil onglet qui corrige une séance ne remet pas les séries notées une par une ni le marqueur `lift` (aucun code ne les écrit encore ; à traiter avec P-3).
- `normalizeAssessment` (R-A) accepte une évaluation sans aucun groupe ; le moteur P-1 la traite comme invalide, l'écran d'évaluation (P-2) devra refuser de l'enregistrer.
- Échecs Playwright intermittents liés au réseau de la machine de développement (polices réelles, `ERR_NETWORK_IO_SUSPENDED`) : relancés isolément, jamais masqués.

- Un échec isolé de « Valider ma séance » sur Safari (2 tests, machine surchargée, 21 décembre 2026) n'a pas pu être reproduit en 20 essais chacun sous charge. Cause probable : clic pendant le défilement du carrousel ; non prouvée.

## Journal des lots

### D-16 — Mes programmes en onglets, HYROX rangé (version 129)

- **Demande** (25 décembre 2026) : pas de case Nutrition sur la page Entraînement ; refaire la partie HYROX des performances, désordonnée.
- « Mes programmes » s'ouvre sur Entraînement seul. Nutrition et Mentalité ont leur onglet (`#nutrition`, `#mentalite`), pour rester accessibles.
- « Mes données », HYROX, dans l'ordre : rang et chrono, course en un coup d'œil, badges de station, « Modifier ma course » (chrono, course, catégorie, pénalité), puis temps détaillés. Sur ordinateur, coller et saisir à la main sont côte à côte.
- Aucun champ retiré, aucun calcul ni donnée modifié.

### Zoom sur téléphone (version 125)

- **Demande** (24 décembre 2026) : que la page s'adapte à l'écran quand on zoome ou dézoome sur le téléphone.
- **Cause** : à partir de 175 % de zoom du navigateur, le menu du bas, l'en-tête et plusieurs cartes étaient plus larges que l'écran, sur toutes les pages. Aucun débordement à 100 % ni en dézoomant à 50 %.
- **Correction** : bloc `@media (max-width: 280px)` en fin de `css/style.css`. Le zoom avec deux doigts reste permis et garde son comportement normal (il agrandit l'image, sans refaire la mise en page).

### D-15 — Séances dessinées (version 122)

- Chaque exercice a son dessin dans le tableau de la séance et dans le mode séance : barre chargée (squat, développé couché, soulevé de terre), cadran de vitesse (4 à 20 km/h) avec l'allure visée, badge du membre pour une station HYROX.
- Mode séance : les disques à mettre de chaque côté sont écrits, et suivent la charge saisie.
- Le contenu des plans ne change pas : empreintes identiques.

### D-14 — Progression et Mon compte plus visuels (version 121)

- **Records** : une carte par performance, avec badge, barre chargée ou cadran d'allure ; les records précédents sont repliés dessous. Une performance sans record daté a aussi sa carte.
- **Objectif** : un cadran par mesure, du niveau au départ du programme jusqu'à l'objectif.
- **Mon compte** : quatre onglets (Compte, Ma page, Historique, Effacer), une rubrique à la fois.
- Les dessins de « Mes performances » sont passés dans `js/performance-drawings.js`, partagé entre les pages.

### D-13 — Mes programmes et Nutrition plus visuels (version 120)

- **Demande** (24 décembre 2026) : donner aux autres pages le style de « Mes données », rubrique Performances, que le propriétaire apprécie. Cinq propositions acceptées ; la suite (Progression, Mon compte, Séance) vient dans les versions 121 et 122.
- **Fait** : cartes de « Mes programmes » avec le badge du membre, la couleur du sport et la semaine type ; programme en cours daté avec sa semaine sur le total ; Nutrition avec un cadran des calories et une barre de macros par repas ; plus de cadre vide sans photo de plat ; « Classements » dit quand le rang diffère de celui de « Mes données », et pourquoi.
- **Données** : aucune, lecture seule.

### Nouveautés dans le bandeau « Actualiser » (version 95)

- **Demande du propriétaire (24 décembre 2026)** : quand le site propose d'actualiser, voir ce qui a été ajouté.
- **Fait** : le bandeau liste les nouveautés des versions que l'onglet n'a pas encore : les 3 plus récentes, les autres repliées. Elles sont écrites dans `version.json` (`news`), une phrase par version ; un test refuse une version sans sa phrase.
- **Limite connue** : un onglet ouvert avant la version 95 garde l'ancien bandeau, sans liste. La première liste visible est celle de la version 96.

### D-12 — Plus de flèches bleues sur téléphone (version 94)

- **Demande** (24 décembre 2026) : supprimer les flèches bleues sur la version mobile.
- **Fait** : toutes les flèches ↗ et ↘ des liens et des boutons portent la classe `link-arrow`, cachée jusqu'à 760 px. Elles restent sur ordinateur.

### Capture ROXFIT pour les temps HYROX (version 91)

- **Demande du propriétaire (24 décembre 2026)** : sur téléphone, remplacer le copier-coller du site HYROX par ROXFIT et son bouton « Partager les résultats ».
- **Constat** : la page du lien partagé ne montre que le chrono total. La capture d'écran contient tous les temps : c'est elle qui est lue. Règles : `README.md`, « Capture ROXFIT (téléphone) ».
- **Corrigé au passage** : « Ajouter comme nouvelle course » s'affichait dans cette case même sans course enregistrée.
- **Données** : format inchangé, aucune migration.

### D-11 — Menu en bas du téléphone pour tous (version 90)

- **Demande** (24 décembre 2026) : le menu en bas de l'écran aussi sans être connecté, avec les logos et Classements ; « Accueil » et « Mes données » étaient en partie cachés sur l'iPhone.
- **Fait** : même barre pour le visiteur (Accueil, Entraînement, Nutrition, Mentalité, Classements), avec des dessins au trait inspirés des logos des piliers. Le bouton ☰ disparaît. La barre remonte au-dessus des coins arrondis et du trait du bas de l'iPhone, avec plus de marge à gauche et à droite. Les flèches ↗ et ↘ ne deviennent plus des emojis bleus.
- **Choix** : les quatre programmes ne sont plus dans le menu du téléphone ; on y va par « Entraînement ».

### Historique des courses HYROX (version 87)

- **Demande du propriétaire (23 décembre 2026)** : garder toutes les courses, n'afficher que les badges de celle au meilleur temps, et les remplacer tous quand une course plus rapide arrive, même si une station baisse.
- **Fait** : `js/hyrox-races.js`, choix de la course dans Mes données, toutes les courses dans Mon compte. Règles : `README.md`, « Historique des courses HYROX ». Le journal passe au **format 6** (`hyroxRaces`). Aucune migration ; la course déjà enregistrée reste où elle est.
- **Conséquence** : un temps de station plus rapide à l'entraînement ne donne plus le badge si la course a un temps pour cette station.

### « Mes dernières performances » (version 80)

- **Demande du propriétaire (23 décembre 2026)** : supprimer une ligne, voir le détail de la course HYROX (lieu, temps) et revoir le design. Les temps HYROX saisis dans Mes données n'y apparaissaient pas : seul le chrono total entrait dans l'historique.
- **Fait** : une fiche par enregistrement à la place du tableau de neuf colonnes, suppression confirmée, détail de la course. Règles : `README.md`, « Mes dernières performances ». Aucune migration : le droit de supprimer ses lignes existait déjà.
- **Limite** : une seule course HYROX est gardée, jusqu'à la version 87.

### Lieu de la course HYROX (version 79)

- **Demande du propriétaire (23 décembre 2026)** : choisir où la performance a été faite, parmi les courses de janvier 2025 à aujourd'hui, sans pouvoir choisir une course à venir.
- **Fait** : liste « Ta course », tenue à la main (`js/hyrox-events.js`). Les courses annoncées pour 2027 y sont déjà et apparaissent le jour venu. Règles et sources : `README.md`, « Lieu de la course HYROX ».
- **Données** : un champ facultatif `raceId` dans les données HYROX existantes, aucune migration.

### Pénalité et vérification du chrono HYROX (version 78)

- **Demande du propriétaire (23 décembre 2026)** : une case à part pour la pénalité, et vérifier que le chrono correspond aux stations et aux courses.
- **Fait** : la pénalité sort du bloc replié et passe sous « Meilleur chrono ». Un message compare en direct le chrono à la somme des temps. Coller un texte sans pénalité ne remet plus la pénalité à zéro. Règles : `README.md`, « Résultats HYROX collés ». Format des données inchangé, aucune migration.

### Catégories HYROX selon le sexe du profil (version 77)

- **Demande du propriétaire (23 décembre 2026)** : dans « Performances », ne proposer que les catégories qui correspondent au membre (pour un homme : Open, Pro, duo homme, duo mixte).
- **Fait** : liste filtrée dans Mes données et dans le questionnaire, qui partagent le même champ. Règle : `README.md`, « Catégorie HYROX ». Données inchangées.

### D-10 — Une photo avant, une photo après (version 75)

- **Demande** : une seule photo avant et une seule après sur l'accueil visiteur.
- **Fait** : la photo des débuts, puis celle de face avec les lunettes de course, choisie par le propriétaire. Une ligne lime passe de l'une à l'autre ; deux boutons, « Avant » et « Après », remplacent les cinq vignettes et rejouent l'animation dans les deux sens. Les trois autres photos sont retirées du site et du dépôt (elles restent dans l'historique Git).

### K-15 — Homme ou femme ne se change plus (version 131)

- **Demande du propriétaire (24 décembre 2026)** : un homme ne peut pas passer dans la catégorie femme, ni l'inverse ; le choix de « Mes données » est définitif, et un membre qui s'est trompé écrit à l'adresse de contact.
- **Fait** : champ verrouillé après le premier choix, avec l'adresse ; page HYROX et classements limités à la catégorie du profil ; le choix du compte l'emporte sur celui de l'appareil ; « Effacer mes données en ligne » le garde.
- **Correction par le propriétaire** : Supabase, Table Editor, `profiles`, colonne `sex` (`homme` ou `femme`).
- **En attente** : la migration `20261225000000_sex_lock.sql` n'est pas installée. Sans elle, le site bloque le changement, mais une écriture directe dans l'API reste possible. Essais : `docs/superpowers/specs/2026-12-25-genre-verrouille/test-base.mjs`.

### K-14 — Photos de son physique sur la page d'un membre (version 127)

- **Demande du propriétaire (24 décembre 2026)** : mettre des photos de soi sur sa page. Précisée le même jour : seulement des photos de son physique, aucune vidéo ; trois au plus, de face, de dos et de côté, avec une silhouette qui montre la pose ; une vidéo de preuve reste effacée dès la décision, et plus rien ne s'envoie quand la place manque.
- **Fait** : section « Photos » de la page, gérée dans « Ma page » (Mon compte). À la demande du propriétaire, la photo de profil se déplace et se zoome dans le rond avant l'enregistrement.
- **Données** : migrations `20261224213000_page_photos.sql` et `20261224223000_page_photo_poses.sql`, installées et vérifiées le 24 décembre 2026. Aucune ligne existante modifiée. Règles : `docs/superpowers/specs/2026-12-24-photos-page/README.md`.
- **Limite connue** : pas de signalement ; l'administrateur retire une photo depuis Storage.

### K-14 — Photos et vidéos de preuve par e-mail (version 132)

- **Demande du propriétaire (25 décembre 2026)** : « je veux qu'ils envoient les preuves sur le mail car il y aura pas assez de place sur la bdd ».
- **Fait** : la demande est enregistrée sans fichier, puis le membre envoie un e-mail déjà rempli à `fitluxa@gmail.com`, avec un numéro que l'administrateur retrouve dans « Performances à valider ». Strava et HYROX ne changent pas.
- **Données** : migration `20261225010000_proofs_by_mail.sql`, installée et vérifiée en production le 25 décembre 2026. Plus aucun fichier n'entre dans l'espace `preuves`, déjà vide. L'administrateur supprime lui-même les e-mails.

### K-13 — Preuves demandées selon le sport (version 106)

- **Demande du propriétaire (24 décembre 2026)** : Musculation, des photos de la personne ; SBD, une vidéo par mouvement, une seule si on veut ; course à pied, Strava, ou une photo de la montre ou de la compétition ; HYROX, seulement le temps officiel, avec le lieu, la catégorie, le nom, le prénom et la date.
- **Fait** : « Mes preuves » propose un envoi par sport, et la Musculation entre au classement par son rang validé. Le nom, le lieu, la date et le lien sont effacés dès la décision.
- **Données** : migration `20261224140000_proofs_by_sport.sql`, installée et vérifiée en production le 24 décembre 2026. Aucune ligne existante modifiée. Règles : `docs/superpowers/specs/2026-12-23-preuves-classement/README.md`.

### K-12 — Page d'un membre (version 72)

- **Demande du propriétaire (23 décembre 2026)** : cliquer sur un nom du classement pour voir la page de la personne : badges, performances, âge, taille, poids, photo et parcours.
- **Fait** : `membre.html`, ouverte par le nom dans le podium, et la carte « Ma page » dans Mon compte. Âge, taille, poids, photo et bio n'y sont que si le membre les ajoute ; les badges de force suivent le poids. Version 81 : tout sport, mouvement, distance ou station sans badge y est verrouillé ; version 86 : le vrai rang Musculation, si le membre coche la case, sans ses notes.
- **Données** : migration `20261223210000_member_pages.sql`, installée et vérifiée le 23 décembre 2026. Aucune ligne existante modifiée. Pour la version 86, `20261223231000_muscle_rank.sql`, installée et vérifiée le 23 décembre 2026, avant la publication.
- **Limite connue** : pas de signalement des photos ni des textes. Règles : `docs/superpowers/specs/2026-12-23-page-membre/README.md`.

### D-9 — Accueil membre plus court (version 71)

- **Demande** (23 décembre 2026) : troisième des propositions de design acceptées.
- **Fait** : l'objectif passe sur la carte du programme, le bilan, la prévision et les courbes sont repliés, la semaine se lit jour par jour et les trois rangs sont côte à côte sur téléphone. Un bilan de fatigue ou de douleur reste visible. Règles : `.claude/rules/espace-membre.md`.
- **Choix** : une séance passée s'affiche « Non faite » et non « À rattraper », car le site conseille souvent de ne pas la rattraper.

### D-8 — La semaine juste après la prochaine séance (version 70)

- **Demande** (23 décembre 2026) : deuxième des propositions de design acceptées.
- **Fait** : dans les cinq programmes, les messages (bilan, séances manquées, kilomètres, mises à jour) sont repliés sous la semaine dans « À savoir », avec un lien en haut ; une fatigue ou une douleur reste dépliée. Règles : `.claude/rules/javascript.md`.

### D-7 — Menu fixe en bas du téléphone pour les membres (version 69)

- **Demande** (23 décembre 2026) : première des propositions de design acceptées.
- **Fait** : les cinq rubriques restent visibles en bas de l'écran ; le pied de page du membre est réduit. Règles : `.claude/rules/html-css.md`.

### D-6 — Photos « Mes débuts » et « Aujourd'hui » (version 68)

- **Demande** (23 décembre 2026) : une photo de l'auteur à ses débuts, puis une transition vers sa photo de dos.
- **Fait** : en haut de l'accueil visiteur, à la place de la semaine type, qui passe sous les cartes des programmes. Règles : `.claude/rules/html-css.md`.
- **Choix** : parmi les trois photos proposées, celle dont le visage est caché par le téléphone, avec un cadrage proche de la photo de dos.
- **Ensuite** : trois photos de plus, choisies par des vignettes. Sur l'une d'elles, le texte et les boutons de l'application sont effacés à sa demande.

### A-1 — Accueil des nouveaux membres (version 66)

- **Demande** (23 décembre 2026) : à l'inscription, une animation qui souhaite la bienvenue dans le programme LUXA et confirme l'inscription, un didacticiel qui présente chaque page, puis les animations des badges qui viennent d'être débloqués.
- **Fait** : `js/welcome.js`. Règles : `README.md`, « Accueil d'un nouveau membre ».
- **Lecture retenue** : la visite vient après le questionnaire, car les badges dépendent de ses réponses. Elle se joue une fois, se passe et se revoit depuis « Mon compte ».
- **Données** : une réponse ajoutée dans `acks` (`visite-guidee`), format du journal inchangé, aucune migration.

### Q-2 — Tendon d'Achille et catégorie HYROX (version 65)

- **Demande du propriétaire (23 décembre 2026)** : ajouter le tendon d'Achille aux douleurs, et demander la catégorie HYROX (Open homme ou femme, duo…) dans le questionnaire d'inscription.
- **Fait** : la douleur « Tendon d'Achille » a les mêmes effets que les genoux sur l'impact (pas de fractionné dans le cardio de Musculation, pas de sauts pogo, kilomètres augmentés plus lentement) et, en HYROX à 2 séances par jour, des traîneaux au poids de course et des tendons à charge légère. L'étape HYROX du questionnaire demande d'abord « As-tu déjà fait un HYROX ? » : si oui, la catégorie et les temps ; si non, rien d'autre, et la catégorie Open du sexe du profil est gardée pour les poids. La catégorie se change dans Mes données ; elle est écrite dans les données de course (`luxa-fit-hyrox-race-v1`, `profile`), que les deux formules HYROX, l'analyse et le podium lisent déjà. La tranche d'âge suit la date de naissance.
- **Données** : migration `20261223200000_achilles_limitation.sql` (une valeur acceptée de plus, 7 douleurs au plus), installée en production le 23 décembre 2026, avant la publication. Aucune donnée modifiée.
- **Limites** : pas de catégorie Relais, ni Duo Pro mixte. Un programme HYROX à 2 séances par jour déjà validé garde les poids choisis à sa validation ; un programme à 1 séance par jour suit la catégorie actuelle.

### Résultats HYROX collés (version 64)

- **Demande** : remplir les temps HYROX à partir d'un lien, la saisie station par station étant trop longue.
- **Décidé** : pas de lecture par lien, que les conditions de HYROX interdisent ; le membre colle le texte de son « Résumé de la course » (choix du propriétaire, 23 décembre 2026). Règles : `README.md`, « Résultats HYROX collés ».
- **Fait** : case à coller, étapes et image d'exemple tirée de sa capture, aperçu avant l'enregistrement. Format des données inchangé, aucune migration.
- **Depuis** : les captures ROXFIT sont lues directement (version 91).

### K-12 — Performances validées sur preuve (version 84)

- **Demande du propriétaire (23 décembre 2026)** : pour apparaître dans le classement, une performance doit être validée par l'administrateur, sur une photo ou, de préférence, une vidéo envoyée par le membre.
- **Fait** : « Mes preuves » pour le membre et « Performances à valider » pour l'administrateur, dans Classements. Le classement et les pages des membres ne montrent que ce qui est validé. Confidentialité mise à jour.
- **Données** : migration `20261223230000_ranking_proofs.sql` et une ligne dans `admins`, installées et vérifiées en production le 23 décembre 2026. Fichiers privés dans Supabase Storage, effacés après la décision.
- **Limite connue** : aucun e-mail ne prévient l'administrateur ni le membre. Règles et installation : `docs/superpowers/specs/2026-12-23-preuves-classement/README.md`.

### K-11 — Classement public (version 60)

- **Demande du propriétaire (23 décembre 2026)** : le pseudonyme n'est plus saisi ; un membre connecté accepte ou refuse d'apparaître ; une personne sans compte peut lire le classement, seulement pour voir qui y est.
- **Fait** : le podium affiche le « Prénom ou pseudo » du compte. La fenêtre « Apparaître dans le classement ? » dit ce qui devient public, avec « J'accepte » et « Je refuse ». « Classements » est dans le menu des visiteurs, qui voient le podium au-dessus de la vitrine. Confidentialité et Mon compte le disent aussi.
- **Données** : migration `20261223170000_public_board.sql`, à installer avant la fusion. Elle retire la colonne `pseudonym` et la fonction `member_podium`, ouvre `member_board` aux visiteurs, et efface les accords donnés avant, qui ne valaient que pour les membres connectés.
- **Limite connue** : deux comptes peuvent avoir le même nom ; seul « Toi » distingue le sien. Règles et retour en arrière : `docs/superpowers/specs/2026-12-23-classement-public/README.md`.

### K-10 — Classements remplis par le Dashboard (version 56)

- **Demande du propriétaire (23 décembre 2026)** : les classements se font tout seuls avec les données du Dashboard, et une liste déroulante choisit la compétence. Pas de Musculation pour l'instant.
- **Décision** : chaque membre choisit toujours d'apparaître sur le podium, en un clic et sous un pseudonyme.
- **Fait** : les records du Dashboard entrent seuls dans les rangs Force SBD et Course (`ranking-dashboard.js`). Le podium lit les données du Dashboard (`member_board`) : total SBD, squat, bench, deadlift, 5 km à marathon, chrono HYROX et 8 stations. Le « Général » par rang global disparaît.
- **Données** : migration `20261223140000_dashboard_podium.sql`, une fonction de lecture, installée avant la publication ; ni table, ni règle, ni ligne modifiée. Règles et limites : `docs/superpowers/specs/2026-12-23-podium-dashboard/README.md`.
- **Limite connue** : le Dashboard ne garde pas la date de la course HYROX. Ses temps entrent dans le podium, mais pas seuls dans l'évolution par station.

### U-1 — Revue du site : corrections

- **Demande (23 décembre 2026)** : réorganiser le site au complet, vérifier la structure, corriger les bugs ; l'ancien pseudo apparaissait une seconde à chaque changement de page.
- **Fait** : le pseudo est gardé sur l'appareil (`displayName` dans `luxa-fit-sync-meta-v1`), effacé à la déconnexion ; lien « Confidentialité » ajouté à Classements ; bas de page des membres complété ; « Force SBD » et « Course à pied » dans les menus, cartes et titres (les phrases gardent « Course ») ; « Crée ton compte » n'est plus montré à un membre ; temps HYROX saisis seulement au Dashboard, analysés sur la page HYROX, qui n'affiche rien de vide.

### U-2 — Menu des membres regroupé par usage

- **Décision du propriétaire (23 décembre 2026)** : Accueil, Programmes, Progression, Classements, Mes données.
- **Fait** : « Progression » (`historique.html`) réunit courbes, records, objectifs, badges et programmes passés ; « Mes données » (`dashboard.html`) garde profil, performances et seuils. Les courbes, affichées deux fois avant, ne le sont plus qu'une.
- **Inchangé** : adresses, données, calculs et séances. Les anciens liens vers les badges et les objectifs mènent à Progression.

### K-9 — Podium des membres (version 49)

- **Demande du propriétaire (22 décembre 2026)** : la page Classements classe les utilisateurs de l'application entre eux, pour qu'ils voient leur podium.
- **Fait** : section « Podium des membres » en tête de `classements.html` : Général et par épreuve en Force SBD et Course, par station en HYROX. Chaque membre choisit d'apparaître, sous un pseudonyme, et peut quitter le podium. Les rangs personnels restent en dessous.
- **Données** : migration `20261222200000_member_podium.sql`, à installer juste avant la fusion de la PR #72 ; le RLS des classements ne change pas. Conception, limites et installation : `docs/superpowers/specs/2026-12-22-podium-membres/README.md`.
- **Corrigé avant la mise en ligne** : le clavier perdait parfois sa place dans la page, dans Safari à la fermeture d'une fenêtre des classements (`ranking-form.js`), et partout quand la page se mettait à jour pendant que le podium avait le focus (`ranking-podium.js`).
- **Accord du propriétaire (22 décembre 2026)** : participation choisie, pseudonyme, installation puis mise en ligne.

### D-6 — « Mon parcours » en carte au trésor (version 40)

- **Demande (22 décembre 2026)** : trop de texte sur l'accueil visiteur ; une carte au trésor en pointillés, avec 2021 (débutant, 56 kg), 2022 (70 kg) et quelques performances par an.
- **Fait** : `#transformation` devient une carte (`.treasure-map`, une étape par `<li>`) : 2021, 2022, aujourd'hui, puis le trésor (Elite 15).
- **Décision du propriétaire** : son poids s'affiche sur cette carte, contrairement au reste des pages publiques.
- **Performances (version 52, 23 décembre 2026)** : étapes de 2020 à 2026 données par le propriétaire, qui a commencé la salle en octobre 2020. Ses chronos 5 et 10 km restent hors de la carte : relevés avec son téléphone, il les juge peu précis.
- **« Un nouveau défi. Elite 15. »** : section retirée de l'accueil à sa demande, l'objectif étant déjà le trésor de la carte.
- **Années de salle (version 58)** : « 5 ans de salle » avant la course, au lieu de 4 (octobre 2020 à septembre 2025), à sa demande.
- **Records et forme du jour** : 170 kg au squat (2024) et 215 kg au soulevé de terre sont ses records ; il s'estime aujourd'hui vers 160 et 190 kg. Les pages publiques disent donc « record », plus « charge actuelle ».
- **Carte plus courte sur téléphone (version 61)** : jugée trop longue par le propriétaire. Sous 1200 px, les étapes alternent à gauche et à droite du tracé ; environ 800 px de haut au lieu de 1 370 sur un téléphone de 412 px, sans rien retirer. Disposition sur ordinateur inchangée.

### P-E — Notes musculaires (version 21)

- **Fait** : Dashboard, Performances, section « Musculation » (`js/physique-assessment.js`, `#musculation`), en premier : une note de 1 (bleu) à 10 (rouge) par muscle, sur une silhouette de face et de dos ; moyenne, rang et badges Musculation. Repris de la PR #25, sans les douleurs, le format 4 ni le générateur : aucune sauvegarde requise.
- **Décisions du propriétaire (22 décembre 2026)** : notes sur 10 ; moyennes Bronze 1, Argent 3, Or 4,5, Elite 6, Champion 7,5, Chad 9, Ultime 10 ; ordre Musculation, SBD, course, HYROX.
- **Repères des notes (version 35)** : ce que vaut chaque note, de « débutant » à « niveau compétition », sous la silhouette ; rendus plus accessibles en version 39 à la demande du propriétaire (seuils des badges inchangés). L'analyse des muscles par photo est écartée pour l'instant par le propriétaire.
- **PR #25** : à la mise à jour, retirer sa copie de l'évaluation (section `#evaluation`, niveaux de 1 à 6) et garder celle-ci.

### Q-1 — Questionnaire d'inscription et date de naissance

- **Demande** : remplacer l'âge par la date de naissance ; après la création du compte, un questionnaire qui remplit le profil, les temps et les charges, puis demande le programme d'entraînement et de nutrition.
- **Fait** : l'âge est calculé chaque jour depuis la date de naissance ; un ancien profil garde son âge jusqu'à ce que le membre donne sa date. Questionnaire en 8 étapes avec les formulaires du Dashboard ; seuls le profil et l'alimentation sont demandés, le reste est facultatif. Le programme Nutrition est créé à la fin ; le programme d'entraînement se termine sur sa page (rythme, repos, objectif, date).
- **Données** : migration `20261222000000_birth_date.sql` (une colonne ajoutée, rien de modifié), exécutée en production le 22 décembre 2026 (colonne, contrainte, RLS et politiques vérifiées).
- **Branche** : posée sur la PR #33. Limite d'âge inchangée (14 à 99 ans) ; 14 ans est au-dessus du minimum belge de 13 ans pour un service en ligne.
- **Version du site** : 9.

### S-2 — Comptes : appareil partagé, historique et conflit de profil

- **Origine** : audit de reprise du 21 décembre 2026. Chaque défaut a été reproduit par un test avant correction.
- **Corrigé** : l'historique d'un membre pouvait rester affiché pour le membre suivant du même onglet ; la séance en cours n'était pas effacée en se déconnectant depuis une page sans mode séance ; un profil modifié ici était perdu si le pseudo avait changé sur un autre appareil ; l'historique de la page Compte ignorait le semi et le marathon, et pouvait rester sur « Chargement… » ; l'effacement des données n'annonçait pas la nutrition.
- **Données** : aucune migration, aucun nouveau champ dans le journal. `base` du suivi de synchronisation est maintenant gardé aussi pour le profil, les performances et les temps HYROX.
- **Version du site** : 8.

### D-4 — « Se déconnecter » dans l'en-tête

- **Demande** : retirer le bouton de la page Compte et le mettre à un endroit plus logique.
- **Fait** : pour un membre, son nom dans l'en-tête ouvre « Mon compte » et « Se déconnecter », sur toutes les pages, au clavier aussi (Échap ferme). Rien ne change pour un visiteur. La confirmation avant d'effacer des données pas encore envoyées est gardée.
- **Bug corrigé au passage** (T-1) : à l'ouverture du formulaire de résultat, le curseur pouvait être retiré du champ que le membre venait de toucher, sur un appareil lent.
- **Documentation** : README réécrit au début (pages, scripts, documents), migrations et protection de la base notées comme installées, quatre pages d'entraînement au lieu de cinq.

### T-1 — Résultat final, bilan et stations HYROX

- **Demande** : analyser chaque station HYROX pour suivre la progression ; le dernier jour, écrire son résultat (Force, Course, HYROX avec stations et course) et lire un bilan du programme.
- **Fait** : carte du dernier jour, bilan comparé à l'objectif et au niveau d'avant, ce qui a marché et la suite ; bilan gardé dans l'Historique ; « Ma progression par station » sur la page HYROX et dans l'Historique.
- **Données** : aucun nouveau champ dans le journal ; séances des plans inchangées (empreintes identiques).
- **Version du site** : 6.

### D-5 — Semaines types de l'accueil

- **Demande** : montrer une semaine type pour chaque programme, avec un défilement automatique.
- **Fait** : quatre semaines, 7 secondes chacune ; pause au survol, hors de l'écran et après un choix du visiteur ; aucun défilement si le visiteur a demandé moins d'animations. Flèches des réseaux sociaux retirées sur mobile.
- **À savoir** : ces semaines viennent de vrais programmes générés ; les mettre à jour si un programme change.
- **Versions du site** : 4 et 5.

### D-3 — Identité « la semaine »

- **Demande** : une nette progression du design.
- **Fait** : couleurs accordées au logo chromé, une couleur par discipline (course bleue, salle lime) ; semaine type sur l'accueil visiteur ; pictogramme de semaine sur les cartes et les pages programmes ; vue cliquable de la semaine dans les programmes ; matin et soir côte à côte sur ordinateur ; prochaine séance sur fond lime ; tableaux allégés ; sur mobile, plus de vide sous une séance courte ni de libellé coupé.
- **Bugs corrigés au passage** : titres et réseaux coupés selon la largeur, identifiants en double au Dashboard, vitrine de « Mes programmes » inaccessible au clavier sur mobile ; plantage de WebKit causé par la transition entre pages, supprimée ; sur Safari, les liens vers une rubrique ou une séance pouvaient s'arrêter jusqu'à 2 300 px trop bas (page raccourcie après le défilement).
- **Inchangé** : textes du récit, menus, données, calculs et séances.
- **Version du site** : 3 (`APP_VERSION` et `version.json`).

### E-1 — Programmes fondés sur la recherche

- **Demande** : améliorer les programmes d'après des recherches, surtout HYROX : course le matin, salle le soir.
- **Fait** : HYROX à deux séances par jour du jour 1 au jour 5 pour tous les rangs ; affûtage de deux semaines et simulation avancée ; charges plus lourdes et sauts courts ; affûtage de deux semaines sur 10 km et semi. Force était déjà conforme ; Musculation attend P-2b.
- **Programmes en cours** : inchangés (version du calcul enregistrée à la validation) ; empreintes d'origine conservées.
- **Confirmé par le propriétaire (2026-12-21)** : 11 séances par semaine dès Bronze dans la formule à deux séances par jour.

### R-C — HYROX et Hybride réunis

- **Demande** : une seule structure, en gardant les fonctions utiles d'Hybride.
- **Fait** : page `hyrox.html` unique avec « Combien de séances par jour ? » ; toutes les fonctions d'Hybride sont dans la formule à 2 séances (double objectif, temps cibles, alerte « trop dur », verdicts, une séance par jour possible). Quatre programmes d'entraînement au lieu de cinq dans les menus et les cartes ; l'ancienne adresse redirige.
- **Données** : clés `hyrox` et `hybrid` inchangées, aucune migration ; empreintes des plans identiques.

### D-2 — Menu membre et bouton « Abandonner »

- **Menu** : Accueil, Mes programmes, Dashboard, Historique. « Profil » est retiré : il menait à la même page que le bouton de compte.
- **Abandonner** : bouton rouge à droite de chaque programme en cours, avec confirmation ; l'objectif daté du programme est effacé avec lui, comme sur sa page.

### D-1 — Design et structure plus simples

- **Fait** : en-têtes courts sur les pages du membre ; Dashboard affiché une rubrique à la fois (liens profonds et bouton Retour compris) ; temps HYROX repliés ; accueil du membre qui commence par son programme ; programmes juste après le héros sur l'accueil visiteur ; deux gris de texte plus lisibles au lieu d'une quarantaine ; texte de 12 px au minimum ; points de carrousel de 24 px.
- **Inchangé** : menus, adresses, ancres, données, calculs et textes des programmes.
- **À la fusion de P-E et R-D1** : leurs rubriques « Évaluation » et « Douleurs » fonctionnent dès que leur lien est dans `.dashboard-subnav` ; retirer les numéros (« 05 · ») et ouvrir leurs tests sur leur ancre.

### S-8 — Fractionné varié, 4 × 4 min et tours sous fatigue (version 102)

- **Demande** : fractionné de 200 m à 1 km, 4 × 4 min, et tours enchaînés (1 km, 20 burpees, fentes, sled push, farmers carry, wall balls) : 2 à 3 tours en Or et Elite, 4 à 5 à partir de Champion. Aussi dans les programmes en cours, sans toucher aux séances validées.
- **Fait** : règles dans `README.md`, « Course rapide et tours sous fatigue ». Un programme en cours change avec « Mettre à jour mon programme ».
- **Données** : une date ajoutée dans `config` (`mixFrom`), format du journal inchangé, aucune migration ; empreintes d'origine conservées.

### S-7 — Jours de congé (version 97)

- **Demande** : pas d'entraînement le 25 décembre ni le 1er janvier, pour tout le monde ; les séances sont annulées, pas déplacées.
- **Fait** : liste `DAYS_OFF` de `js/program-rhythm.js`. Règles : `README.md`, « Rythme, séances et jours de repos ».
- **Données** : aucune, le calendrier enregistré ne change pas.

### S-6 — Compléter les jours à une séance d'un ancien programme

- **Demande** : dans le programme HYROX à 2 séances par jour validé avec l'ancienne version, mettre à jour les prochaines séances, sans toucher aux séances validées ni à celles du jour.
- **Fait** : le bouton « Mettre à jour mon programme » ajoute les séances manquantes à partir du lendemain. Règles : `README.md`, « Compléter un ancien programme ».
- **Données** : une date ajoutée dans `config` (`fullDaysFrom`), format du journal inchangé, aucune migration ; empreintes d'origine conservées.

### S-5 — Choix d'entraînement

- **Demande** : décider des 8 conseils restés ouverts après la vérification des programmes (« Je te laisse décider »).
- **Fait** : les 8 sont appliqués (`README.md`, « Choix d'entraînement »), sauf les mollets et abdos des séances de 30 et 45 min, laissés de côté pour respecter la durée. Les programmes déjà validés ne changent pas.

### S-4 — Semaine de récupération à −40 %

- **Demande** : « Pour la séance de récupération on diminue le volume de 40 % ».
- **Fait** : la semaine allégée prévue par les cinq programmes garde 60 % du volume de la semaine précédente (`README.md`, « Semaine de récupération »). Les programmes déjà validés ne changent pas.
- **Précision du propriétaire** : la dernière semaine avant le jour J est aussi à −40 % (au lieu de −50 à −60 %).
- **Lecture retenue** : les semaines de récupération du plan et la dernière avant la course. La semaine allégée à la demande du membre reste à −25 %, l'avant-dernière semaine et le test de Force ne changent pas.

### S-3 — Logique et sécurité des programmes

- **Demande** : vérifier que les programmes sont logiques et sans erreur, puis corriger les 10 erreurs trouvées et les textes faux.
- **Fait** : version 3 des plans (`README.md`, « Version 3 des plans »). Les programmes déjà validés ne changent pas.
- **Décidé ensuite** : les choix d'entraînement restés ouverts sont traités dans S-5.

### S-3 — Second travail des tendons, au jour 3

- **Demande** : pas de gainage, plutôt une ou plusieurs séances pour les tendons ou la souplesse ; « fais ce qui est le plus opti ».
- **Fait** : 15 min de mollets et de souplesse à la fin de « Chaîne postérieure » (2 séances par jour, à partir d'Or), en plus du jour 6. Règles et source : `README.md`.
- **Programmes en cours** : inchangés, avec le bouton « Mettre à jour mon programme » ; empreintes d'origine conservées.
- **Données** : une date ajoutée dans `config` (`tendonsFrom`), format du journal inchangé, aucune migration.

### S-2 — Stations trop faciles et samedi « Tendons et mobilité »

- **Demande** : si les temps des stations sont beaucoup trop simples, moins de récupération ou plus de longueur ; le samedi, renforcer les tendons et travailler la mobilité du coureur au lieu de la mobilité et du gainage.
- **Fait** : récupération raccourcie dès 10 % d'avance, distance doublée dès 20 %, trois quarts de station dans les tours enchaînés ; nouvelle séance du jour 6. Règles et sources : `README.md`.
- **Programmes en cours** : inchangés, avec un bouton « Mettre à jour mon programme » ; empreintes d'origine conservées.
- **Données** : une date ajoutée dans `config` (`contentFrom`), format du journal inchangé, aucune migration.

### S-1 — Temps des stations et numéro des jours

- **Demande** : pouvoir noter le temps réel d'une station et voir le programme s'adapter en cas de gros écart ; « Jour 8 » au début de la semaine 2.
- **Fait** : temps réel possible même avec « Objectif atteint » et pour chaque station des tours hybrides et simulations ; écart de 10 % ou plus appliqué dès la séance suivante, dans les deux sens ; explication sur la ligne de la station ; jours numérotés en continu dans les cinq programmes.
- **Choix à confirmer** : seuil de 10 %, bornes 50 % à 150 %, jamais de raccourcissement après une douleur.
- **Données** : aucun nouveau champ dans le journal (format inchangé) ; les séances déjà enregistrées gardent leur titre.
- **Empreintes des plans** : valeurs d'origine inchangées, seuls les numéros de jour sont ramenés à la semaine avant le calcul.

### P-1 — Moteur d'analyse Musculation V2

- **Fait** : `analyzePeriod`, `scoreAssessment`, `latestComplete`, `generalRank`, `suggestPriorities`, constantes des 11 groupes ; `setsDone` lit `actual.series`. Aucune page ne charge encore ces fonctions.
- **Choix techniques** : parcours du journal partagé entre `loggedVolume` et `analyzePeriod` (même volume garanti par un test) ; note calculée en nombres entiers ; la priorité du profil ne comble que les places libres, jamais celles laissées au choix du membre en cas d'égalité (aucun départage inventé).
- **Tests** : 26 nouveaux tests unitaires (77 au total).
