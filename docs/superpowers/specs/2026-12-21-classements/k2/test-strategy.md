# Classements LUXA FIT — stratégie de tests (lot K-2)

Pour les lots K-3 à K-9. Aucun test n'est écrit ici. Les tests ne contactent jamais le vrai Supabase.

Règles testées : [calculation-engine.md](calculation-engine.md) et [database.md](database.md). Historique des décisions : [architecture.md](architecture.md), section 9.

## 1. Niveaux de test

| Niveau             | Outil                                          | Couvre                                             | Lot      |
| ------------------ | ---------------------------------------------- | -------------------------------------------------- | -------- |
| Calculs            | `node:test`, `tests/unit/ranking-*.unit.mjs`   | Seuils, alertes, niveaux, global, étapes, versions | K-3      |
| Base               | PostgreSQL en mémoire (PGlite), hors du projet | Contraintes, RLS, droits, fonctions, cascade       | K-4      |
| Validation serveur | Fonction lancée en local, sans projet réel     | Identité, recalcul, écriture, erreurs              | K-5a     |
| Synchronisation    | Playwright avec le faux SDK                    | Deux appareils, pannes, déconnexion                | K-5b     |
| Interface          | Playwright, 5 projets                          | Parcours, messages, accessibilité, mobile          | K-6, K-7 |
| Non-régression     | `node:test` et Playwright                      | Anciens niveaux et programmes                      | Tous     |
| Ensemble réel      | Projet Supabase de test, sans donnée réelle    | Droits par l'API, accès simultanés, fonction, CORS | K-9      |

PGlite s'installe dans un dossier temporaire, comme pour la proposition du 14 décembre : aucune dépendance ajoutée.

## 2. Calculs

### Valeurs de référence

| Source                                                         | Contrôle                             |
| -------------------------------------------------------------- | ------------------------------------ |
| `tracabilite-seuils-k0.csv`, 336 lignes Course                 | `running-1` donne les mêmes temps    |
| `annexe-calibration.md`, 342 seuils « version 1 »              | `strength-1` donne les mêmes charges |
| `resultats.json`                                               | Paramètres recopiés sans différence  |
| K-0, sections 6.1 et 6.3 ; `calculation-engine.md`, section 10 | Exemples complets, global compris    |

Les 468 seuils SBD de K-0 ne sont **pas** des valeurs attendues : ils sont historiques.

### Cas obligatoires

| Thème                    | Cas                                                                                                                                                                    |
| ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Six niveaux              | Chaque rang obtenu dans chaque épreuve, plus « sous Bronze »                                                                                                           |
| Limites exactes          | Seuil exact obtenu ; une seconde de trop, ou un demi-kilo de moins, non obtenu. Balayage complet des âges et des poids                                                 |
| Âges                     | 17 / 18, 19 / 20, 57 / 58, 59 / 60, 74 / 75 en SBD ; 17 / 18 et 99 en course ; âges « à confirmer » du Bronze                                                          |
| Poids                    | 54,9 / 55 et 170 / 170,1 (homme) ; 44,9 / 45 et 140 / 140,1 (femme) ; plateau du deadlift autour de 141 kg                                                             |
| Statuts                  | 130 / 130,1, 150 / 150,1, 100 / 100,1, 120 / 120,1 kg ; règle la plus prudente quand plusieurs s'appliquent ; zone sans statut                                         |
| Valeurs rejetées         | Aucune valeur des versions rejetées en K-0 ou K-1 dans le fichier                                                                                                      |
| Catégorie                | Homme, femme, « Non précisé » sans choix ; changement puis retour : performances exclues, puis de nouveau comptées ; catégorie d'origine intacte                       |
| Rejet objectif           | Chaque règle de `calculation-engine.md`, section 3.2 ; JSON illisible                                                                                                  |
| Alertes                  | Juste sous, juste à et juste au-dessus de chaque limite ; progression à 90 et 91 jours ; HYROX sans référentiel                                                        |
| Aucun rejet statistique  | 123 % en course à 60 ans, 186 % et 239 % en SBD : enregistrés, inhabituels, comptés après confirmation                                                                 |
| Performances impossibles | Record et limite de `limits-1` : juste avant, juste à et juste après ; marathon en 1 s et 1 000 kg confirmés : aucun rang ; à vérifier : aucun rang                    |
| Appels incorrects        | Version, discipline, jeu d'alertes, `today` ou état non prévus : erreur ; horodatage illisible : saisie refusée                                                        |
| Confirmation             | Non confirmée : aperçu seulement ; confirmée : compte ; réglages modifiés ensuite : performance validée inchangée                                                      |
| Répétitions              | 60 kg × 5 vaut 60 kg                                                                                                                                                   |
| Meilleure performance    | Séance plus faible sans effet ; 200 kg à 57 ans puis 190 kg à 62 ans : Chad conservé ; égalités ; doublon ; versions jamais mélangées                                  |
| Global provisoire        | 1 ou 2 mouvements sur 3 ; tendance plafonnée à Champion ; jamais présentée comme un rang                                                                               |
| Indicatif                | Version candidate ; chaque statut non confirmé ; seuil obtenu ou suivant non confirmé dans le global                                                                   |
| Définitif conservé       | Champion définitif puis Chad indicatif : les deux sont renvoyés                                                                                                        |
| Global complet           | Moyenne juste sous (moins d'un milliardième) et juste à un entier ; Chad seulement si tout est Chad                                                                    |
| Course                   | Aucune distance active, activation d'une distance vide, désactivation                                                                                                  |
| Référentiel absent       | HYROX, version inconnue, puis débloquée par un choix valide                                                                                                            |
| Versions                 | Ancienne version conservée avant confirmation ; passage de candidate à officielle ; déclaration trop tôt ; version remplacée ; comparaison ; étapes passées inchangées |
| Étapes officielles       | Chaque cause ; correction en une étape ; fait arrivé en retard ajouté à la suite ; même classement final quel que soit l'ordre d'arrivée                               |
| Recalcul                 | Nouveau moteur sans différence : aucune étape ; avec différence : une étape `recalculation` ; moteur plus ancien : rien n'est écrit                                    |
| Pureté                   | Les objets reçus ne sont pas modifiés ; deux appels donnent le même résultat ; aucun accès au stockage, au réseau ni à l'heure                                         |

### Un seul moteur partout

Un même jeu de 5 000 cas est calculé dans Node, Chromium, Firefox, WebKit et l'environnement de la fonction serveur. Les cinq empreintes doivent être identiques. Si une copie du moteur est nécessaire côté serveur, un test compare les fichiers octet par octet.

### Versions figées

`tests/unit/ranking-versions.unit.mjs` contient l'empreinte SHA-256 de chaque version officielle et de ses résultats sur une grille fixe. Modifier une version officielle ou sa formule fait échouer le test. L'empreinte ne se remplace jamais : on publie une autre version. Une version candidate peut changer, sous un nouvel identifiant dès que des membres l'ont utilisée.

## 3. Base

À exécuter sur les 8 migrations existantes, puis la nouvelle ; et de nouveau avec les migrations qui ajouteront les deux protections manquantes ([architecture.md](architecture.md), section 7.2).

| Thème             | Cas                                                                                                                             |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| Accès             | Membre A ne lit et n'ajoute rien chez B ; `anon` refusé ; `TRUNCATE` refusé                                                     |
| Immuabilité       | `UPDATE` et `DELETE` refusés au propriétaire des lignes ; `recorded_at` fourni par le membre refusé                             |
| Résultats         | Un membre ne peut ni ajouter, ni modifier, ni effacer un résultat officiel, ni appeler `save_ranking_results`                   |
| Contraintes       | Chaque champ obligatoire, chaque borne, épreuve d'une autre discipline, charge de 100,3 kg, date trop lointaine, JSON trop long |
| Valeurs extrêmes  | 260 % de la référence et marathon de 12 h acceptés                                                                              |
| Fuseau            | Performance datée du lendemain en UTC acceptée ; deux jours d'avance refusée                                                    |
| Choix             | Impossible de confirmer ou de retirer la performance d'un autre membre                                                          |
| Envoi répété      | Aucun doublon ; ligne d'origine inchangée                                                                                       |
| Enregistrement    | Toutes les étapes ou aucune ; même `position` refusée ; faits disparus refusés                                                  |
| Effacement        | `erase_my_rankings` vide les trois tables du seul appelant ; refus sans connexion ; cascade depuis `auth.users`                 |
| Tables existantes | Structure, politiques et droits identiques avant et après                                                                       |
| Retour arrière    | Suppression puis nouvelle installation                                                                                          |

Limite : ce moteur n'a qu'une connexion et n'inclut pas l'API Supabase. Les verrous, les accès simultanés et les droits par colonne à travers l'API devront être vérifiés sur un projet de test avant la production.

## 4. Validation serveur

| Cas                                                                                            |
| ---------------------------------------------------------------------------------------------- |
| Requête sans jeton, avec un jeton expiré ou falsifié : refusée                                 |
| Corps contenant un rang, un niveau ou l'identifiant d'un autre membre : sans effet             |
| Copie locale modifiée à la main pour afficher Chad : le résultat officiel ne change pas        |
| Faits envoyés directement par l'API, avec une valeur invalide : aucun rang                     |
| Même appel répété : aucune nouvelle étape                                                      |
| Deux appels simultanés : une seule suite d'étapes                                              |
| Effacement pendant un calcul : aucun résultat ne réapparaît                                    |
| Version inconnue ou erreur du moteur : rien n'est écrit, les faits restent en attente          |
| Journaux : aucun âge, poids, résultat ou jeton                                                 |
| Requête du site avec l'en-tête `x-luxa-client` acceptée ; autre origine selon la règle retenue |

## 5. Synchronisation

Le faux SDK de `tests/fixtures.js` ne gère qu'une ligne par membre. Il faudra lui ajouter : clé composée, ajout de plusieurs lignes, `ignoreDuplicates`, lecture par pages, refus d'une colonne interdite, refus de `update` et `delete` sur les trois tables, `rpc` et appel de fonction. Sa fausse validation exécute le vrai `ranking-engine.js`. Son comportement pour les tables actuelles ne doit pas changer.

| Cas                                                                                          |
| -------------------------------------------------------------------------------------------- |
| Ajout hors ligne, puis envoi et validation au retour du réseau                               |
| Deux appareils ajoutent, retirent ou corrigent en même temps : même classement à la fin      |
| Réponse perdue après un ajout réussi : aucun doublon                                         |
| Table absente : données gardées, autres types synchronisés                                   |
| Fonction serveur en panne : faits envoyés, « En attente », autres types synchronisés         |
| Résultat du serveur différent de l'aperçu : celui du serveur est affiché                     |
| Une ligne refusée ne bloque pas les autres                                                   |
| Plus de 1 000 lignes                                                                         |
| Données effacées sur un autre appareil : jamais renvoyées                                    |
| Déconnexion : clé effacée ; confirmation si des lignes attendent                             |
| Changement de compte et déconnexion depuis un ancien onglet : rien ne passe à l'autre membre |
| « Effacer mes données en ligne » : les trois tables sont vidées ; échec signalé              |
| Session absente : page fermée, vitrine affichée                                              |

## 6. Interface

- Première visite, ajout dans chaque discipline, import d'un record, performance inhabituelle, correction, retrait, changement de catégorie, seuils, historique, nouvelle version.
- Chaque message de [user-interface.md](user-interface.md), section 4.
- Un badge plein n'apparaît que pour un rang définitif : essai de chaque condition manquante, une par une.
- Un Chad en tendance n'apparaît jamais.
- HYROX : aucun rang, contextes et divisions jamais mélangés.
- Clavier seul, focus, `axe` sans erreur, mouvement réduit, 320 px sans débordement, menu membre entre 761 et 960 px.
- Preuve contenant du HTML ou `javascript:` : affichée comme du texte.

## 7. Non-régression des anciens niveaux

À mettre en place **au début de K-3**, avant tout autre changement.

1. **Calcul :** empreinte de `getMemberRanks()` et `getRankTables()` sur une grille de profils et de records, relevée sur `main`.
2. **Programmes :** `plan-fingerprints` couvre déjà HYROX et Hybride. Ajouter les empreintes de Musculation, Force et Course, relevées sur `main`.
3. **Fichiers :** `performance.js` identique à `main` dans chaque lot (`git diff --exit-code`). Fichiers de programmes identiques aussi, sauf les textes autorisés en K-8.
4. **Isolation :** lecture des sources pour les règles 1 à 4 de [architecture.md](architecture.md), section 6.
5. **Effet réel :** ajouter, corriger et retirer des performances, puis vérifier que les clés `luxa-fit-performance-v1`, `luxa-fit-goals-v1` et `luxa-fit-training-log-v1` sont inchangées et que les plans sont identiques.
6. **Suites existantes :** `ranks`, `rank-volume`, `levelup`, `coach`, `sync`, `sync-conflicts`, `old-tab` et `legacy-session` passent sans modification. Seul K-8 change des textes attendus, à la demande du propriétaire.

## 8. Vérification avant chaque commit

`npm run lint`, `npm run format:check`, `npm run test:unit`, puis les 5 projets Playwright un par un avec `--workers=2`, comme l'exige `CLAUDE.md`. Un échec est signalé avec sa cause ; un test n'est jamais modifié pour le faire disparaître. Un lot qui ne contient que des documents, comme K-2, est contrôlé par Prettier, les liens et la lecture du diff.
