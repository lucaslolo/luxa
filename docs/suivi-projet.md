# Suivi du projet LUXA FIT

Document de reprise : état réel, lots, décisions et blocages. Mis à jour à la fin de chaque lot. Les règles de travail restent celles de `CLAUDE.md`.

Dernière mise à jour : 21 décembre 2026, mise en ligne de la version 3 du site.

## État en production

- `main` = production (Cloudflare construit et publie chaque fusion).
- Version du site 3 (21 décembre 2026, PR #24), journal au format 3 (R-A).
- En ligne : refonte R-A (états et piliers des programmes), R-B (menu membre, « Mes programmes », « Historique », nom « Musculation », Mentalité « Bientôt disponible »), R-H1, P-1, logo chromé, S-1, D-1, D-2, R-C, E-1 et D-3 (détail dans le tableau).
- `require_current_client` est installé et vérifié en production (20 décembre 2026, 13:00:35 UTC) : la base refuse les écritures d'une version du site inférieure à 1.

## Lots

Ordre validé par le propriétaire : PR #7 → R-A → R-B → R-H1 → P-1 → P-J → P-2 → P-3 → P-4, puis R-H2 (historique complet).

| Lot  | Contenu                                                                                               | État                          |
| ---- | ----------------------------------------------------------------------------------------------------- | ----------------------------- |
| #7   | Moteur de volume par muscle (`js/physique-engine.js`) et tests unitaires                              | Fusionné                      |
| R-A  | Journal format 3 : piliers, un programme d'entraînement actif, clôtures, fusion                       | Fusionné (PR #9)              |
| R-B  | Navigation membre, « Mes programmes », « Historique », « Musculation »                                | Fusionné (PR #10)             |
| R-H1 | Historique : courbes, records, séances des programmes passés                                          | En ligne (PR #11)             |
| P-1  | Moteur d'analyse Musculation V2 (période, note, rang général, priorités suggérées)                    | En ligne (PR #12)             |
| P-J  | Journal format 4 : historique des adaptations                                                         | PR #25 en brouillon (et #13)  |
| P-E  | Écran « Mon évaluation physique » du Dashboard (sorti de P-2, sans valeur à valider)                  | PR #25 en brouillon (et #15)  |
| R-D1 | « Mes douleurs » du Dashboard, douleurs actives = limitations dans tous les programmes                | PR #25 en brouillon           |
| P-2a | Générateur Musculation V2 (calcul pur), tables Force partagées, empreintes `physique-1` et `sbd`      | PR #25 en brouillon (et #17)  |
| P-2b | Page Musculation : questionnaire (approche, priorités, technique), validation `physique-2`, affichage | PR en brouillon, après la #25 |
| P-2c | Transition Force : plus de nouveau `sbd`, objectif daté SBD rattaché à l'approche Force               | À faire après P-2b            |
| P-3  | Charges série par série, RIR, adaptations                                                             | Après P-2 et P-J              |
| P-4  | Ordre des exercices modifiable                                                                        | Après P-2                     |
| R-H2 | Historique complet (évaluations, chronos de circuits, adaptations)                                    | Après P-J                     |
| D-1  | Design : en-têtes courts, Dashboard par rubriques, programmes en tête des accueils                    | En ligne (PR #24)             |
| D-2  | Menu membre plus simple, bouton rouge « Abandonner » dans « Mes programmes »                          | En ligne (PR #24)             |
| R-C  | HYROX et Hybride réunis : une page, 1 ou 2 séances par jour                                           | En ligne (PR #24)             |
| S-1  | Temps réels des stations et « Jour 8 » en semaine 2                                                   | En ligne (PR #24)             |
| E-1  | Programmes HYROX et Course revus d'après les études (version 2)                                       | En ligne (PR #24)             |
| D-3  | Design : identité « la semaine », séances matin et soir côte à côte                                   | En ligne (PR #24)             |

Références : conception Musculation V2 `docs/superpowers/specs/2026-12-17-physique-v2/conception.md` ; conception R-0 (format 3) sur la branche locale `refonte/r-0-conception`, pas encore envoyée sur GitHub.

## Décisions qui attendent le propriétaire

- **Mise en ligne de la version 4** (PR #25 : évaluation, douleurs, journal au format 4) : seulement après une sauvegarde vérifiée des 7 tables Supabase, faite juste avant. Aucun SQL à écrire : le déclencheur `training_log_keep_format` accepte déjà le format 4.
- **PR à fermer** : #21 et #23 (déjà en ligne avec #24), puis #13, #14, #15 et #17 (réunies dans #25).
- **Valeurs à chiffrer** de la conception Musculation V2 : **toutes validées** le 20 décembre 2026 (V1 à V15, avec les précisions sur V9, V10, V13, V14, V15), dans `docs/superpowers/specs/2026-12-17-physique-v2/chiffrage-p2.md` (PR #14).
- **Avant-bras** (exercices dédiés) et **corrections anatomiques** : reportés par le propriétaire.
- **Plafond V5 dépassé par les seules séries SBD** (générateur V2, voir « Bugs et limites connus ») : réduire des séries SBD modifierait la progression Powerbuilding à 3 séances et plus ; non corrigé sans décision du propriétaire.
- **Fusions** : toujours faites par le propriétaire ou avec son accord (une fusion publie en production).

## Bugs et limites connus

- **Générateur V2 : plafond V5 dépassé par les séries SBD, non résolu.** Relevé le 2026-12-20 sur 15 120 combinaisons (approches Hypertrophie et Powerbuilding × 6 rangs généraux × 7 rangs de force, sans rang compris × 2 à 6 séances × 30, 60 et 120 min × semaines 1 à 4 du bloc × 3 jeux de priorités) : **180 dépassements**, tous en Powerbuilding, rang de force Champion ou Chad (+1 série lourde, `RANK_VOLUME`), rang général Bronze ou Argent, 5 ou 6 séances, semaines 1 et 2 du bloc seulement. Dans chaque cas, les séries SBD lourdes atteignent à elles seules le total relevé (aucun autre exercice du groupe ne reste) :
  - Bronze, 5 séances : quadriceps 12,5 pour un plafond de 12 (36 cas) ;
  - Bronze, 6 séances : quadriceps 15 et fessiers 15 pour 12 (36 + 36 cas) ;
  - Argent, 6 séances : quadriceps 15 et fessiers 15 pour 14 (36 + 36 cas).

  Les 1 620 combinaisons du test unitaire (rang de force Or) ne dépassent jamais. Avant les corrections de P-2a, le même relevé comptait 588 dépassements. Corriger demanderait de réduire des séries SBD issues des tables Force, donc de changer la progression Powerbuilding à 3 séances et plus : en attente d'une décision du propriétaire.

- Un très vieil onglet qui corrige une séance ne remet pas les séries notées une par une ni le marqueur `lift` (aucun code ne les écrit encore ; à traiter avec P-3).
- `normalizeAssessment` (R-A) accepte une évaluation sans aucun groupe venue d'ailleurs ; le moteur P-1 la traite comme invalide et `addAssessment` (P-E) refuse de l'écrire. Le rendre plus strict reste à décider (une telle entrée disparaîtrait à la prochaine écriture).
- Le validateur de dates commun du journal (`isISODate`) accepte une date impossible comme « 2027-02-30 » (le navigateur la reporte au mois suivant). Non corrigé : le resserrer pourrait faire disparaître des données déjà enregistrées ; à traiter dans un lot dédié, avec un relevé préalable des données.
- Échecs Playwright intermittents liés au réseau de la machine de développement (polices réelles, `ERR_NETWORK_IO_SUSPENDED`) : relancés isolément, jamais masqués.

## Journal des lots

### Version 4 — Assemblage de P-J, P-E, R-D1 et P-2a avec le nouveau design

- **Branche** : `refonte/integration-v4`, à partir de la version 3 (D-3) ; contient les PR #13, #14, #15 et #17.
- **Avant la mise en ligne** : sauvegarde vérifiée des 7 tables, car le journal passe au format 4 et ne revient pas en arrière. Aucun SQL à exécuter.
- **Conflits** : documentation et onglets du Dashboard seulement ; empreintes des plans inchangées (numéros de jour ramenés à la semaine).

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

### S-1 — Temps des stations et numéro des jours

- **Demande** : pouvoir noter le temps réel d'une station et voir le programme s'adapter en cas de gros écart ; « Jour 8 » au début de la semaine 2.
- **Fait** : temps réel possible même avec « Objectif atteint » et pour chaque station des tours hybrides et simulations ; écart de 10 % ou plus appliqué dès la séance suivante, dans les deux sens ; explication sur la ligne de la station ; jours numérotés en continu dans les cinq programmes.
- **Choix à confirmer** : seuil de 10 %, bornes 50 % à 150 %, jamais de raccourcissement après une douleur.
- **Données** : aucun nouveau champ dans le journal (format inchangé) ; les séances déjà enregistrées gardent leur titre.
- **Empreintes des plans** : valeurs d'origine inchangées, seuls les numéros de jour sont ramenés à la semaine avant le calcul.

### A-1 — Essai sans compte

- **Fait** : sur l'accueil visiteur, trois questions puis une première semaine de musculation. Rien n'est enregistré ; les programmes suivis restent réservés aux membres.
- **Dépend de** : P-2b (générateur chargé par une page).

### P-2b — Page Musculation V2

- **Fait** : questionnaire (approche, priorités, mouvements maîtrisés), séances conseillées, validation `physique-2`, affichage des quatre semaines. Les programmes déjà validés gardent l'ancien calcul ; empreintes inchangées.
- **Corrections du générateur** : une priorité passe toujours au moins deux fois par semaine dès 3 séances (V4), quitte à avoir trois grands groupes dans une séance (V7) ; deux variantes d'un exercice plutôt qu'un seul très long quand la bibliothèque le permet.
- **Choix techniques** : jours de la répartition figés à la validation ; rang figé pour tout le programme ; le bas de la fourchette suffit pour réussir une séance ; durée du cardio et de l'équilibre retirée du temps donné au générateur.
- **À décider** : ajouter un second exercice de mollets (aujourd'hui un seul par matériel, jusqu'à 9 séries dans une séance) ; dépassements du plafond en Powerbuilding, Champion et Chad, 5 à 6 séances (déjà signalés en P-2a).
- **Reste** : changement de rang ou de priorités au début d'un bloc (adaptations), hausses de charge proposées (P-3), transition de Force (P-2c).

### P-2a — Générateur Musculation V2 (calcul pur)

- **Fait** : empreintes des plans `physique-1` (3 profils) et `sbd` (débutant, expert, expert daté), relevées sur le code d'avant P-2 ; tables du programme Force sorties dans `js/sbd-tables.js` (`LuxaSbdTables`), mêmes plans ; `js/musculation-v2.js` (`LuxaMusculationV2.buildWeek`, `recommendedSessions`, `rir`, `forceLevel`). Aucune page ne charge encore le générateur : rien ne change pour les membres.
- **Choix techniques** : séries directes calculées après le volume indirect déjà reçu (séries effectives, V5), 2 séries au moins pour qu'aucun grand groupe placé ne disparaisse ; exercices découpés en blocs de 4 séries au plus ; échauffement compté 10 min (borne haute de V9) ; montée en charge : 3 séries sur le SBD (échauffement existant du programme Force), 1 sur les autres mouvements de base ; Powerbuilding à 2 séances : squat et soulevé de terre alternent d'une semaine à l'autre (un seul SBD par séance, V1), celui qui ouvre le bloc change d'un bloc à l'autre et chacun suit sa propre progression (1er passage : ligne d'entrée, 2e : suivante ; semaine allégée pour celui de la semaine 4 ; la semaine la plus lourde n'est pas atteinte, compromis validé le 2026-12-20) ; volume : une série compte au plus 1 par groupe (portions d'épaule non additionnées, validé le 2026-12-20), même règle dans P-1 ; plafond V5 : un mouvement de base est retiré si un SBD travaille déjà le groupe en principal ; niveau des exercices : débutant (ni évaluation complète ni record) = niveau 1, jamais l'ancienneté déclarée ; plafond V5 prioritaire sur le minimum des portions d'épaule (V3).
- **Tests** : 28 tests unitaires du générateur (dont plafond V5 sur 1 620 combinaisons, progression à 2 séances sur 8 semaines, même volume que P-1) ; 6 empreintes Playwright.
- **Corrections du 2026-12-20** (validées par le propriétaire) : comptage d'une série au plus 1 par groupe dans le générateur et dans P-1 (`groupContribution`) ; progression propre à chaque mouvement à 2 séances en Powerbuilding ; plafond V5 : mouvement de base retiré si un SBD travaille déjà le groupe en principal (dépassement des fessiers à 6 séances, déjà présent avant).

### P-1 — Moteur d'analyse Musculation V2

- **Fait** : `analyzePeriod`, `scoreAssessment`, `latestComplete`, `generalRank`, `suggestPriorities`, constantes des 11 groupes ; `setsDone` lit `actual.series`. Aucune page ne charge encore ces fonctions.
- **Choix techniques** : parcours du journal partagé entre `loggedVolume` et `analyzePeriod` (même volume garanti par un test) ; note calculée en nombres entiers ; la priorité du profil ne comble que les places libres, jamais celles laissées au choix du membre en cas d'égalité (aucun départage inventé).
- **Tests** : 26 nouveaux tests unitaires (77 au total).

### P-J — Journal format 4

- **Fait** : liste `adaptations` (entrées immuables, identité = l'entrée entière), `answerAdaptation`, `adaptations`, `adaptationStatus` (réponse en vigueur indépendante de l'heure des appareils, conflit avec valeur la moins exigeante), `isOutdatedAdaptation` ; fusion et `restoreLog` par entrée entière dans `account.js` ; `FORMAT` / `LOG_FORMAT` 4, `APP_VERSION` / `version.json` 3. Aucune page ne propose encore d'adaptation.
- **Choix techniques** : pas de « base » pour cette liste dans la fusion (une réponse n'est jamais annulée) ; identité canonique indépendante de l'ordre des champs ; S8 signalé dans la console sans donnée personnelle.
- **Tests** : 14 tests unitaires (`training-log-format4`), 3 scénarios Playwright à deux appareils (`adaptations.spec.js`), scénario du très vieil onglet étendu à `adaptations`.

### Préparation de P-2

- `chiffrage-p2.md` : les 15 valeurs à valider, chacune avec ce sur quoi elle repose, ce qu'elle pilote et le risque d'une mauvaise valeur. Rien n'est validé par ce document.

### P-E — Évaluation physique (Dashboard)

- **Pourquoi maintenant** : l'écran d'évaluation était prévu dans P-2, mais il ne dépend d'aucune des 15 valeurs à valider ; le sortir de P-2 permet d'avancer pendant la validation. Le questionnaire initial reste dans P-2.
- **Fait** : section `#evaluation` du Dashboard (`js/physique-assessment.js`) : niveau de 1 (Bronze) à 6 (Chad) par groupe, silhouette de face et de dos aux couleurs des rangs, note et rang en direct (moteur P-1), rang général (Bronze provisoire), réévaluation conseillée après un mois, historique. `LuxaTrainingLog.addAssessment` / `assessments`. Aucun changement de format du journal (liste `assessments` du format 3, déjà synchronisée).
- **Choix techniques** : une liste par groupe (accessible au clavier) ; la silhouette est décorative et renvoie le focus à la liste ; pas de suppression d'évaluation (une nouvelle évaluation remplace la précédente pour le rang, l'historique est gardé) ; le Dashboard charge `exercise-library.js` et `physique-engine.js` pour réutiliser le calcul de P-1 plutôt que de le dupliquer.
- **Tests** : 4 tests unitaires (`training-log-assessments`), 5 scénarios Playwright (`physique-assessment`).

### R-D1 — Douleurs (Dashboard)

- **Pourquoi maintenant** : entièrement décidé (R-0 § 3.6, décisions 3, 4 et 6 du propriétaire), sans valeur à chiffrer.
- **Fait** : section `#douleurs` (`js/pains.js`), API du journal (`addPain`, `resolvePain`, `pains`, `activePains`, `acks`, `acknowledge`), douleurs actives réunies aux limitations dans `flags`, anciennes limitations présentées une fois. Aucun changement de format (listes `pains`, `painsResolved`, `acks` du format 3).
- **Choix techniques** : confirmer une ancienne limitation la fait passer du profil aux douleurs (sinon elle resterait active après « Je n'ai plus mal ») ; le formulaire du profil met à jour ses cases de limitations quand elles changent ailleurs sur la page ; aucun code des générateurs modifié.
- **Tests** : 4 tests unitaires (`training-log-pains`), 5 scénarios Playwright (`pains`), dont l'effet sur le programme Musculation.
