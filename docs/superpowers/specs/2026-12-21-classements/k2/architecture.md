# Classements LUXA FIT — architecture (lot K-2)

Pour le propriétaire et pour les personnes qui développeront les lots suivants. Conception seulement : aucun code, aucune table et aucun réglage n'a été créé. Base de lecture : `main` à `f159699` (version 7 du site), K-0 à `aa0b5c9`, K-1 à `a541688`.

| Document                                         | Contenu                                                   |
| ------------------------------------------------ | --------------------------------------------------------- |
| Ce document                                      | Audit, choix techniques, risques, décisions et historique |
| [database.md](database.md)                       | Tables, droits, validation serveur, synchronisation       |
| [calculation-engine.md](calculation-engine.md)   | Règles, algorithmes, référentiels, contrôle des résultats |
| [user-interface.md](user-interface.md)           | Parcours, écrans, messages                                |
| [test-strategy.md](test-strategy.md)             | Tests, valeurs de référence, non-régression               |
| [implementation-plan.md](implementation-plan.md) | Lots, critères et accords nécessaires                     |

Règles métier : [K-0](../conception.md). Seuils recalibrés : [K-1](../calibration/rapport.md). Ces documents ne sont pas modifiés ; les écarts sont listés à la section 9.

## 1. Solution retenue

1. **Le membre enregistre des faits :** ses performances et ses choix. Ils ne sont jamais modifiés.
2. **Un seul moteur de calcul**, déterministe et indépendant de l'interface, utilisé dans le navigateur et sur le serveur.
3. **Le navigateur montre un aperçu immédiat.** Il n'envoie jamais de rang.
4. **Le serveur recalcule depuis les faits enregistrés** et écrit le résultat officiel. Lui seul le peut.
5. **Les seuils sont versionnés** dans un fichier commun aux deux, figé après publication.
6. **Une page à part**, `classements.html`, sans lien avec les programmes ni avec `performance.js`.

```mermaid
flowchart LR
  subgraph Navigateur
    P[Page Classements] --> E1[ranking-engine.js<br>aperçu]
    P --> L[(copie locale)]
  end
  subgraph Supabase
    T[(ranking_performances<br>ranking_choices)]
    F[Fonction ranking-validate] --> E2[ranking-engine.js<br>même fichier]
    F --> O[(ranking_results)]
  end
  L -- faits --> T
  T --> F
  O -- résultat officiel --> L
  subgraph Inchangé
    X[performance.js] --> G[Programmes]
  end
```

Aucune flèche ne va du nouveau système vers `performance.js` ou les programmes.

## 2. Ce que montre l'audit

### 2.1 Trois systèmes de rangs utilisent les mêmes noms

| Système                           | Fichier                                        | Usage                               | Règle du global                          |
| --------------------------------- | ---------------------------------------------- | ----------------------------------- | ---------------------------------------- |
| Niveaux d'entraînement actuels    | `performance.js`                               | Dosent le volume des programmes     | Tous les seuils du rang sont atteints    |
| Rang général Musculation V2 (P-1) | `physique-engine.js`, encore chargé nulle part | Prévu pour le programme Musculation | Moyenne arrondie vers le bas             |
| Nouveaux classements (K-0)        | À créer                                        | Aucun effet sur les programmes      | Moyenne des niveaux arrondie vers le bas |

Un même membre pourra être « Or » dans l'un et « Argent » dans l'autre. Réponse : section 6 de [user-interface.md](user-interface.md).

### 2.2 Qui lit les rangs actuels

| Lecteur                                                                                                | Donnée lue                               |
| ------------------------------------------------------------------------------------------------------ | ---------------------------------------- |
| `physique-program.js`, `sbd-program.js`, `running-program.js`, `hyrox-program.js`, `hybrid-program.js` | `getMemberRanks()`, figé à la validation |
| `hyrox-program.js`, `training-goals.js`                                                                | `getRankTables()`                        |
| `program-coach.js`, `program-rhythm.js`                                                                | `getRankName()`                          |
| `index.html`, `dashboard.html`                                                                         | Bloc `[data-member-ranks]`               |
| `force.html`, `hyrox.html`                                                                             | Seuils du récit, `[data-rank-value]`     |

Tous gardent leur source. Le nom « Niveaux d'entraînement » ne touche que des textes (lot K-8).

### 2.3 Données existantes

| Table ou donnée                 | Contenu utile                                | Réutilisable pour les classements ?                                             |
| ------------------------------- | -------------------------------------------- | ------------------------------------------------------------------------------- |
| `profiles`                      | Sexe, âge entier, poids actuels              | **Pour préremplir.** Pas de date de naissance ; `sex` peut valoir « autre »     |
| `performances`                  | Une valeur par record                        | **Non.** Ni date, ni poids du jour, ni conditions ; elle nourrit les programmes |
| `performance_history`           | Copie des records à chaque changement        | **Non.** La date est celle de l'enregistrement, pas de la performance           |
| `training_log`, liste `records` | Record, valeur, date réelle, origine         | **Pour proposer un import.** Meilleure source : elle a la vraie date            |
| `hyrox_race_data`               | Splits d'une course, division, tranche d'âge | **Pour préremplir** une course. Une seule gardée, sans date ni charges          |
| `nutrition`, pesées             | Poids daté                                   | **Pour préremplir** le poids si une pesée existe ce jour-là                     |
| `training_goals`                | Objectifs datés des programmes               | **Non.** Y ajouter un objectif de classement lierait les deux systèmes          |

Aucune table ne peut accueillir une performance classable sans changer de sens.

**Modifié le 23 décembre 2026** : les records de `performances` et les dates du journal entrent maintenant seuls dans les classements, avec l'âge et le poids du profil (`../../2026-12-23-podium-dashboard/README.md`).

### 2.4 Synchronisation actuelle

`account.js` envoie une ligne par type et par membre, avec écriture conditionnelle, fusion et trois tentatives. Ce mécanisme protège des lignes **modifiables**. Pour des lignes jamais modifiées, une réunion par identifiant suffit.

Deux pièges relevés dans le code :

- un onglet resté sur une ancienne version ne connaît pas la nouvelle clé et ne l'effacera pas à la déconnexion. Le cas existe déjà pour `luxa-fit-training-safe-v1` ;
- « Effacer mes données en ligne » nomme chaque table : les classements doivent y être ajoutés.

## 3. Responsabilités

| Tâche                                  | Navigateur                     | Fonction serveur `ranking-validate`    | Base Supabase                |
| -------------------------------------- | ------------------------------ | -------------------------------------- | ---------------------------- |
| Saisie et contrôle immédiat            | **Oui**                        | Non                                    | Non                          |
| Aperçu du rang, hors ligne compris     | **Oui**, marqué « En attente » | Non                                    | Non                          |
| Envoi des performances et des choix    | **Oui**                        | Non                                    | Reçoit et date               |
| Forme des données, bornes techniques   | Prévient                       | Revérifie                              | **Autorité** (contraintes)   |
| Qui peut lire ou ajouter quoi          | Non                            | Vérifie l'identité du membre           | **Autorité** (RLS et droits) |
| Validité, alerte, niveau, rang, global | Aperçu                         | **Autorité**                           | Aucun calcul                 |
| Écrire un résultat officiel            | **Impossible**                 | **Seule autorisée**                    | Conserve, sans modification  |
| Version des seuils                     | Fichier publié avec le site    | Même fichier, déployé avec la fonction | Garde l'identifiant utilisé  |

**« Officiel » veut dire : recalculé par le serveur avec une version publiée.** Cela ne prouve pas que la performance a eu lieu : elle reste déclarée. Seule exception : au-delà du temps repère en course ou du record enregistré en SBD, une vérification par une personne est exigée avant tout rang ([calculation-engine.md](calculation-engine.md), section 3.5). Sa procédure reste à concevoir.

### Déroulement

1. Le membre enregistre une performance. L'aperçu apparaît aussitôt : « En attente de validation ».
2. Le site envoie les faits, puis appelle la fonction **sans aucun résultat, ni niveau, ni identifiant de membre**.
3. La fonction lit l'identité dans le jeton de session vérifié, puis les faits de ce membre dans la base.
4. Elle recalcule avec le même moteur et ajoute les nouvelles étapes officielles.
5. Le site affiche la réponse. En cas de différence avec l'aperçu, le résultat du serveur remplace l'aperçu.

Serveur injoignable, ou réseau coupé : le dernier résultat officiel reste affiché et l'aperçu reste « En attente ». Rien n'est perdu.

## 4. Un seul moteur, deux environnements

### 4.1 Comment partager le même fichier

`ranking-reference.js` et `ranking-engine.js` sont des scripts classiques qui déposent leur globale sur `globalThis`. Ils n'utilisent ni `window`, ni `document`, ni stockage, ni horloge.

- **Navigateur :** `<script src="js/ranking-engine.js">`, comme les autres scripts.
- **Serveur :** `import "…/js/ranking-engine.js"`, puis lecture de `globalThis.LuxaRankingEngine`.

Essai fait hors du dépôt sur un fichier de même forme : même résultat en script classique, en module Node et après assemblage par esbuild. Même résultat dans l'environnement des fonctions Supabase, en local ([K-5a](../k5a/README.md)).

### 4.2 Où exécuter le serveur

| Critère                    | Fonction Supabase (Edge Function)                                   | Worker Cloudflare                                  |
| -------------------------- | ------------------------------------------------------------------- | -------------------------------------------------- |
| Exécute du JavaScript      | Oui (Deno)                                                          | Oui                                                |
| Âge et poids datés         | **Restent chez Supabase**, seul destinataire permis par `CLAUDE.md` | Passeraient par un second prestataire              |
| Clé d'écriture privilégiée | Fournie par Supabase dans l'environnement de la fonction            | À copier et à gérer chez Cloudflare                |
| Publication du site        | Inchangée : le site reste statique                                  | Le Worker du site devrait recevoir du code serveur |
| Déploiement                | Séparé du site : versions à coordonner                              | En même temps que le site                          |

**Choix : Edge Function Supabase.** Le PL/pgSQL est écarté, car il imposerait un second moteur.

Le dépôt n'a encore aucune fonction : ce lot ajoute un type de déploiement, à approuver avant son installation.

### 4.3 Garder les deux côtés identiques

- Le moteur porte un numéro, `ENGINE`, et chaque référentiel un identifiant. Chaque résultat officiel garde les deux.
- La fonction est déployée **avant** le site, depuis le même commit.
- Version différente entre navigateur et serveur : le résultat officiel est affiché, l'aperçu est masqué et la page propose d'actualiser.
- Référentiel inconnu de la fonction : aucun résultat n'est écrit et les faits restent en attente.
- Un test calcule les mêmes cas dans Node, les trois navigateurs et l'environnement de la fonction.
- La documentation de Supabase confirme l'import de fichiers partagés par chemin relatif, avec un exemple dans `supabase/functions/`. Pour un fichier de `js/`, **c'est vérifié en local, puis en production** ([K-5a](../k5a/README.md)) : l'outil de déploiement envoie les fichiers du site tels quels. Si un projet hébergé le refusait, solution de repli : une copie produite par un script, dont un test vérifie qu'elle est identique octet par octet. Jamais une seconde écriture à la main.

### 4.4 Sécurité de la fonction

- Membre connecté obligatoire. Identité lue dans le jeton vérifié, jamais dans la requête.
- Lecture des faits avec les droits du membre, donc filtrée par le RLS.
- La clé privilégiée ne sert qu'à enregistrer les résultats. Elle reste dans l'environnement de la fonction : jamais dans le dépôt, le site, les messages ou les journaux.
- Aucun âge, poids ou contenu de performance dans les journaux.
- Appel répété sans nouveau fait : aucune écriture.

## 5. Référentiels

### 5.1 Pourquoi un fichier et pas des tables

- Les seuils sont publics, identiques pour tous et changent rarement.
- Git donne auteur, date, relecture et retour arrière.
- Un test compare l'empreinte de chaque version publiée.
- Le navigateur et le serveur lisent exactement les mêmes valeurs.

### 5.2 Cycle de vie d'une version

| État         | Sens                                   | Effet pour le membre                                                            |
| ------------ | -------------------------------------- | ------------------------------------------------------------------------------- |
| `candidate`  | Intégrée techniquement, non officielle | **Indications seulement**, jamais de rang définitif                             |
| `official`   | Publiée selon la section 5.3           | Rangs définitifs là où le seuil est confirmé                                    |
| `superseded` | Officielle, puis remplacée             | Rangs gardés jusqu'à la confirmation de la nouvelle ; relecture de l'historique |

Aucun autre état n'existe. `official` et `superseded` portent leur date (`officialFrom`, `supersededAt`) : un choix enregistré avant la publication, ou après le remplacement, ne compte pas.

Une version ou une valeur **rejetée** n'est jamais intégrée au fichier. Elle reste documentée dans K-0 et K-1.

| Version      | Contenu               | État                                        |
| ------------ | --------------------- | ------------------------------------------- |
| `running-1`  | Course, valeurs K-0   | `candidate`, à publier selon la section 5.3 |
| `strength-1` | SBD, version 1 de K-1 | `candidate`                                 |
| HYROX        | Aucune                | Référentiel indisponible                    |

Les valeurs SBD de K-0 ne sont pas programmées : une partie a été rejetée en K-1.

### 5.3 Conditions pour publier une version officielle

Toutes sont obligatoires :

1. **Sources :** provenance, version, date, licence permettant la publication et empreinte SHA-256.
2. **Reproduction :** les scripts redonnent les mêmes fichiers depuis les sources, deux fois de suite.
3. **Rapport :** méthode, effectifs, limites et comparaison avec la version précédente.
4. **Statut de chaque zone :** aucun âge, poids, épreuve ou rang sans statut, et aucune valeur rejetée.
5. **Critères d'un seuil SBD « confirmé » :** au moins 200 athlètes dans la zone, médiane observée à moins de 5 % de la courbe et, pour Chad, 3 à 10 % des compétiteurs au-dessus. Sinon, le statut est au mieux « provisoire ».
6. **Tests :** moteur, limites exactes et résultats identiques dans tous les environnements.
7. **Effet :** exemples avant et après, et raisons des changements.
8. **Accord écrit du propriétaire**, avec la date, l'identifiant et le commit.
9. **Gel :** empreintes de la version et de ses résultats enregistrées dans les tests.
10. **Mise en ligne :** fonction serveur d'abord, site ensuite, avec information des membres.

Une version officielle peut contenir des zones « provisoires » ou « à confirmer » : elles ne donnent que des indications. En course, le critère 5 est remplacé par la conformité aux tables sources et par les contrôles de K-0, section 3.3.

### 5.4 Aucun changement en silence

La version utilisée par un membre est un choix enregistré. Une nouvelle version ne s'applique qu'après une comparaison avant et après et sa confirmation. Les anciens résultats officiels restent dans l'historique, avec leur version. L'encadré reste affiché tant que le membre n'a pas confirmé.

## 6. Fichiers et isolation

| Fichier                               | Rôle                                               | Globale                |
| ------------------------------------- | -------------------------------------------------- | ---------------------- |
| `js/ranking-reference.js`             | Versions, statuts et réglages des alertes          | `LuxaRankingReference` |
| `js/ranking-engine.js`                | Calculs purs, navigateur et serveur                | `LuxaRankingEngine`    |
| `js/ranking-store.js`                 | Copie locale : lecture, contrôle, écriture         | `LuxaRankings`         |
| `js/ranking-page.js`                  | Affichage et formulaires                           | Aucune                 |
| `classements.html`                    | Page membre, `data-requires-account="classements"` | —                      |
| `supabase/functions/ranking-validate` | Validation serveur                                 | —                      |

Fichiers existants à modifier plus tard : `account.js`, `account-gate.js`, `eslint.config.js`, le menu des pages, `tests/fixtures.js`, `version.json`, `CLAUDE.md`, `README.md`, et `duration-picker.js` si une durée de plus de 9 h doit être saisie. **Jamais** `performance.js` ; les textes de deux fichiers de programmes demandent un accord particulier (K-8).

Règles d'isolation, contrôlées par des tests :

1. aucun fichier existant hors `account.js` ne cite une globale `LuxaRanking…` ou la clé des classements ;
2. aucun fichier `ranking-*` ne cite `luxaFitPerformance` ni n'écrit dans une autre clé ;
3. `classements.html` ne charge ni `performance.js` ni un programme ;
4. aucun attribut `data-performance-…`, `data-rank-…` ou `data-member-ranks` sur la nouvelle page, car `performance.js` les remplit ;
5. nouvel événement `luxafit:rankingchange`, écouté seulement par `account.js` et la page.

Conséquence : une performance ajoutée aux classements ne met pas à jour les records du Dashboard.

**Modifié le 23 décembre 2026**, à la demande du propriétaire : l'inverse est maintenant automatique. `ranking-dashboard.js` reprend les records du Dashboard dans les classements ; les points 2 et 3 ne s'appliquent donc plus. Règles : `../../2026-12-23-podium-dashboard/README.md`.

## 7. À vérifier avant toute migration

### 7.1 Les profils existants

La base contient trois profils au 21 décembre 2026. **On ne suppose pas qu'il s'agit de comptes de test :** ils sont traités comme trois membres réels. K-2 n'a lu aucun contenu de profil et n'a modifié aucune donnée.

Avant une migration, avec l'accord du propriétaire et en lecture seule :

1. demander au propriétaire à qui appartient chaque compte et s'il est utilisé ;
2. refaire le décompte des lignes de chaque table et noter leur date de dernière modification, sans extraire le contenu ;
3. faire une sauvegarde des tables existantes et la restaurer une fois ailleurs qu'en production ;
4. compter les profils sans sexe, sans âge, sans poids ou avec le sexe « autre », et les membres de moins de 18 ans, sans lister les personnes ;
5. vérifier qu'aucun membre n'a une version du site ouverte depuis longtemps ou des données non envoyées ;
6. informer les membres : nouvelles données conservées, dont l'âge et le poids datés, et page de confidentialité à jour ;
7. après la migration, vérifier que les décomptes et la structure des tables existantes sont identiques.

Aucune performance n'est créée d'office pour ces membres : ils démarrent « Non évalué » et choisissent ce qu'ils importent. (Remplacé le 23 décembre 2026 par la reprise automatique des records.)

### 7.2 Divergence entre la production et le dépôt

**Problème indépendant de K-2, documenté sans être corrigé.** D'après le suivi du projet, deux protections sont installées en production, mais aucune migration ne les contient :

| Déclencheur                | Tables                   | Rôle                                                       | Script préparé dans le dépôt                                 |
| -------------------------- | ------------------------ | ---------------------------------------------------------- | ------------------------------------------------------------ |
| `require_current_client`   | Six tables synchronisées | Refuse les écritures d'une version trop ancienne du site   | `2026-12-16-sessions-anciennes/protection-version-site.sql`  |
| `training_log_keep_format` | `training_log`           | Refuse qu'un ancien onglet réécrive un journal plus récent | `2026-12-14-historique-sportif/protection-ancien-onglet.sql` |

Conséquences : une base reconstruite depuis `supabase/migrations/` n'aurait pas ces protections, et les tests en local ne correspondraient pas exactement à la production. L'historique des migrations côté serveur est aussi vide.

À résoudre dans un lot séparé, **avant K-9** :

1. relever en lecture seule le texte exact des fonctions, des déclencheurs et des droits en production ;
2. le comparer aux scripts préparés ;
3. ajouter de **nouvelles** migrations, sans modifier les anciennes ;
4. reconstruire une base vide depuis le dépôt et comparer sa structure à la production ;
5. resynchroniser l'historique des migrations avec l'accord du propriétaire.

La structure des sept tables, lue sans SQL lors de l'audit, correspond aux huit migrations. Les politiques, fonctions et droits réels n'ont pas été relus.

## 8. Risques et points non résolus

|  N° | Risque                                                                                                                                      | Réponse prévue                                                                |
| --: | ------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
|   1 | Confusion entre trois systèmes aux mêmes rangs                                                                                              | Noms distincts, page séparée ; à vérifier auprès de vrais utilisateurs        |
|   2 | Au lancement, tous les rangs SBD sont indicatifs                                                                                            | Voulu tant que `strength-1` est candidate ; expliqué sur la page              |
|   3 | Même officielle, `strength-1` laisse le global SBD indicatif pour beaucoup de membres : les seuils deadlift de Bronze à Or sont à confirmer | Trouver des mesures de débutants (K-1, section 7)                             |
|   4 | Site et fonction déployés séparément                                                                                                        | Section 4.3                                                                   |
|   5 | Import du moteur depuis `js/` : réussi en local et sur le projet hébergé ([K-5a](../k5a/README.md))                                         | Résolu le 22 décembre 2026                                                    |
|   6 | Région d'exécution de la fonction, avec des données de santé                                                                                | Francfort demandé ([K-5b](../k5b/README.md)) et vérifié sur le projet hébergé |
|   7 | Performances déclarées, pas prouvées                                                                                                        | Dit clairement ; bloquant pour un classement public                           |
|   8 | Ancien onglet ouvert à la déconnexion                                                                                                       | Propriétaire inscrit dans la copie locale, nettoyage au chargement suivant    |
|   9 | HYROX sans référentiel                                                                                                                      | Enregistrement seul ; dépend d'autorisations extérieures                      |
|  10 | PR #25 et #28 ouvertes, qui modifient aussi `account.js`                                                                                    | Partir du `main` à jour au début de chaque lot                                |
|  11 | SQL (K-4) et fonction serveur (K-5a) testés en local seulement au départ                                                                    | Installés et essayés en production avec un compte de test                     |

## 9. Historique de conception

### 9.1 Décisions

Première proposition et corrections demandées par le propriétaire, le 21 décembre 2026.

|  N° | Première proposition                                                      | Décision finale                                                                                                                                                      | Suite                                                     |
| --: | ------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------- |
|   1 | Calcul dans le navigateur seulement                                       | **Rejetée.** Moteur unique, aperçu dans le navigateur, résultat officiel recalculé par le serveur. Conforme à K-0, section 12                                        | Sections 3 et 4                                           |
|   2 | Seuils dans un fichier versionné et figé                                  | **Conservée**, fichier commun au navigateur et au serveur                                                                                                            | Section 5                                                 |
|   3 | Deux tables en ajout seul ; rangs jamais stockés                          | **Modifiée.** Les deux tables suffisent pour les faits et les choix. Une troisième, écrite par le serveur seul, garde les résultats officiels                        | [database.md](database.md), section 1                     |
|   4 | Meilleure performance = niveau le plus haut                               | **Conservée** et complétée : toutes les données du calcul sont gardées. Corrige K-0, section 2.5                                                                     | [calculation-engine.md](calculation-engine.md), section 6 |
|   5 | Nouvelle version après confirmation du membre                             | **Conservée**                                                                                                                                                        | Section 5.4                                               |
|   6 | Publier directement `strength-1`                                          | **Rejetée.** Elle reste candidate et ne donne que des indications. Quatre statuts au lieu de trois                                                                   | Sections 5.2 et 5.3                                       |
|   7 | Changement de catégorie : anciennes performances visibles, non comptées   | **Conservée** et précisée                                                                                                                                            | [calculation-engine.md](calculation-engine.md), section 6 |
|   8 | Refus au-delà de 110 % (course) et 220 % (SBD)                            | **Rejetée.** Quatre niveaux de contrôle ; rejet seulement si une règle objective est violée, dont une limite fondée sur les records (amendement du 22 décembre 2026) | [calculation-engine.md](calculation-engine.md), section 3 |
|   9 | « Classements » au menu, « Mes rangs » devient « Niveaux d'entraînement » | **Conservée** avec l'architecture générale                                                                                                                           | [user-interface.md](user-interface.md)                    |

Autres changements de cette version : le membre ne peut plus effacer une ligne isolée, même par l'API ; seul l'effacement complet et confirmé existe. Les profils et la divergence des protections sont documentés à la section 7.

### 9.2 Écarts avec K-0 à reporter plus tard

- Section 2.5 : meilleure performance selon le niveau, et non selon le pourcentage.
- Section 2.4 et décision 1 : un seuil « à confirmer » donne un rang **indicatif**, jamais définitif.

K-0 n'est pas modifié. Ces points feront l'objet d'une proposition versionnée.

## 10. À valider avant l'implémentation

1. Troisième table `ranking_results`, ajoutée pour que le résultat officiel ne vienne jamais du navigateur. **Acceptée le 22 décembre 2026.**
2. Edge Function Supabase : nouveau type de déploiement, avec clé privilégiée côté serveur.
3. Statuts proposés pour les zones que K-1 n'a pas tranchées ([calculation-engine.md](calculation-engine.md), section 4.4).
4. Valeurs de départ des alertes ([calculation-engine.md](calculation-engine.md), section 3.3).
5. Critères chiffrés de publication (section 5.3, point 5).

6. Procédure de vérification par une personne au-delà d'un record ([calculation-engine.md](calculation-engine.md), section 3.5).

Chaque lot demande ensuite son propre accord.
