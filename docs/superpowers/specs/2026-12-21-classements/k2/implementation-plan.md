# Classements LUXA FIT — plan de développement (lot K-2)

Pour le propriétaire et pour les personnes qui développeront les lots. **K-3 à K-7 sont faits. Les tables, la fonction et la page sont en production depuis le 22 décembre 2026 (PR #54).** Chaque lot demande un accord explicite, une branche créée depuis le `main` à jour et une PR. Commit, fusion, SQL en production, déploiement de la fonction et mise en ligne ont chacun leur propre accord.

Choix techniques et historique des décisions : [architecture.md](architecture.md).

## 1. Ordre des lots

```mermaid
flowchart LR
  K3[K-3 Moteur et seuils] --> K5a[K-5a Validation serveur]
  K4[K-4 Base, en local] --> K5a
  K5a --> K5b[K-5b Stockage et synchronisation]
  K5b --> K6[K-6 Page Course et SBD]
  K6 --> K7[K-7 Saisie HYROX]
  K6 --> K8[K-8 Niveaux d'entraînement]
  K7 --> K9[K-9 Installation et mise en ligne]
  K8 --> K9
  P[Protections absentes du dépôt<br>lot indépendant] --> K9
  K9 -.-> H[Référentiels HYROX]
```

K-3 et K-4 sont indépendants. Rien n'est visible des membres avant K-9.

### Points à valider

Les cinq points de [architecture.md](architecture.md), section 10 :

| Point                                      | Bloque                 |
| ------------------------------------------ | ---------------------- |
| 1. Troisième table `ranking_results`       | K-4                    |
| 2. Edge Function Supabase                  | K-5a                   |
| 3. Statuts des zones non tranchées par K-1 | K-3                    |
| 4. Valeurs de départ des alertes           | K-3                    |
| 5. Critères chiffrés de publication        | Une version officielle |

## 2. Lots

### K-3 — Moteur et seuils

- **Contenu :** tests de non-régression des anciens niveaux, puis `js/ranking-reference.js` et `js/ranking-engine.js`, chargés par aucune page et utilisables hors navigateur.
- **Fichiers modifiés :** `eslint.config.js` ; nouveaux tests unitaires.
- **Terminé quand :** 336 temps et 342 charges retrouvés, quatre niveaux de contrôle, statuts et étapes testés, mêmes résultats dans Node et les trois navigateurs, `performance.js` et programmes identiques à `main`.
- **État des seuils :** `candidate`. Ce lot ne publie rien.

### K-4 — Base, en local seulement

**Fait le 22 décembre 2026 : [fichiers, tests et limites](../k4/README.md).**

- **Contenu :** fichier SQL (trois tables, deux fonctions), vérification en lecture seule, retour arrière et tests sur PostgreSQL en mémoire.
- **Emplacement :** `supabase/migrations/20261222150000_rankings.sql`, depuis l'installation.
- **Terminé quand :** tous les cas de [test-strategy.md](test-strategy.md), section 3, réussissent.
- **Interdit :** toute connexion à la base réelle.

### K-5a — Validation serveur, en local

**Fait le 22 décembre 2026 : [fonction, tests et limites](../k5a/README.md).**

- **Contenu :** fonction `ranking-validate`, qui importe le moteur de K-3 sans le réécrire.
- **À vérifier d'abord :** import depuis `js/`, vérification du jeton, en-têtes acceptés, région d'exécution. Si l'import est impossible, copie produite par un script et contrôlée par un test.
- **Terminé quand :** cas de [test-strategy.md](test-strategy.md), section 4, réussis et empreinte identique à celle des navigateurs. Les appels simultanés ont réussi sur le projet hébergé (K-9).
- **Accord particulier :** toute dépendance côté serveur. Aucun déploiement dans ce lot.

### K-5b — Stockage et synchronisation

**Fait le 22 décembre 2026 : [fonctionnement, écarts et limites](../k5b/README.md).**

- **Contenu :** `js/ranking-store.js`, nouveau type dans `account.js`, appel de la validation, effacement, faux SDK étendu.
- **Risque principal :** `account.js` sert à toutes les données. Le code des six types actuels ne change pas.
- **Terminé quand :** cas de synchronisation réussis et suites `sync`, `sync-conflicts`, `old-tab`, `legacy-session`, `account` sans changement.
- **Dépendance :** état des PR #25 et #28 au démarrage.

### K-6 — Page Course et SBD

**Fait le 22 décembre 2026, en local : [écrans, règles et écarts](../k6/README.md). Firefox et Safari restent à vérifier.**

- **Contenu :** `classements.html`, `js/ranking-page.js`, styles, menu, vitrine : vue d'ensemble, détail, ajout, performance inhabituelle, import des records, catégorie, seuils, historique, nouvelle version.
- **Seuils :** encore `candidate`, donc des rangs indicatifs. Seuls les tests les déclarent officiels, pour vérifier l'affichage des rangs définitifs.
- **Terminé quand :** parcours, messages, accessibilité et mobile vérifiés sur les 5 projets ; captures montrées au propriétaire.
- **Point de contrôle :** maquettes de la vue d'ensemble et de la fenêtre d'ajout approuvées avant le développement.

### K-7 — Saisie HYROX

**Fait le 22 décembre 2026, en local : [règles, décisions et charges](../k7/README.md). Firefox et Safari restent à vérifier.**

- **Contenu :** huit stations, deux contextes, quatre divisions, conditions des sleds, évolution des temps.
- **Terminé quand :** aucun rang ne peut apparaître et rien n'est mélangé entre contextes ou divisions.

### K-8 — « Niveaux d'entraînement »

**Fait le 22 décembre 2026 sur l'accueil et le Dashboard**, seul périmètre accepté par le propriétaire : le bloc « Mes rangs » s'appelle « Mes niveaux d'entraînement ». Les programmes, la vitrine et « Mes badges » parlent toujours de rangs.

- **Contenu :** textes de l'accueil, du Dashboard, des programmes et de la vitrine.
- **Terminé quand :** seuls des textes changent, plans et niveaux identiques, tests de textes mis à jour et signalés.
- **Accord particulier :** ce lot touche des **textes** dans des fichiers de programmes (`program-rhythm.js`, `program-coach.js`). Sans cet accord, il se limite aux pages HTML et à la vitrine.

### Lot indépendant — Protections absentes du dépôt

Relever, comparer et versionner `require_current_client` et `training_log_keep_format`, comme décrit dans [architecture.md](architecture.md), section 7.2. Ce lot n'appartient pas aux classements, mais **doit être résolu et vérifié avant K-9**. Il demande son propre accord.

### K-9 — Installation et mise en ligne

**Préalables obligatoires :** protections résolues ; vérifications des trois profils faites avec le propriétaire ([architecture.md](architecture.md), section 7.1).

Chaque étape a son propre accord :

1. **fait le 22 décembre 2026**, sur le projet réel avec l'accord du propriétaire, faute de place pour un projet de test : un compte créé pour l'essai puis supprimé, deux appareils, appels simultanés ([K-4](../k4/README.md), [K-5a](../k5a/README.md)) ;
2. page de confidentialité à jour (âge et poids datés, calcul par le serveur) : texte prêt sur la branche `essai/classements`, publié avec la page ;
3. choix de l'état de chaque version : rester `candidate`, avec des rangs indicatifs, ou passer `official` si les dix conditions de [architecture.md](architecture.md), section 5.3, sont remplies ;
4. **fait le 22 décembre 2026, sans sauvegarde** : le forfait gratuit n'en fait pas, et le propriétaire a donné son accord en le sachant. Le SQL n'ajoute que des objets nouveaux ; lignes comptées avant et après, huit contrôles « ok » ;
5. **fait le 22 décembre 2026** : fonction installée et contrôlée. À réinstaller si le moteur change ([K-5a](../k5a/README.md)) ;
6. version du site augmentée, fusion et mise en ligne : acceptées par le propriétaire le 22 décembre 2026, par la PR #54 ;
7. contrôle en production avec un compte créé pour l'essai, puis suivi des erreurs.

**Retour arrière :** remettre la version précédente du site et désactiver la fonction ; garder les tables, inoffensives, pour ne pas perdre de données.

### Plus tard — Référentiels HYROX

Lot séparé, impossible sans droit écrit d'utiliser les données, sans 200 athlètes par groupe et sans méthode validée. Il ajoutera une version de seuils : ni les tables ni les performances enregistrées ne changeront.

## 3. Hors du plan

- Classement public, amis, vérification des preuves par une personne : décision produit distincte.
- Date de naissance dans le profil : utile pour l'âge, mais change le profil et la confidentialité.
- Mise à jour des records du Dashboard depuis les classements : contraire à l'indépendance demandée.
- Mise à jour des documents K-0 : nouvelle proposition versionnée ([architecture.md](architecture.md), section 9.2).

## 4. Correspondance avec la demande

| Demande                                           | Réponse                                                       |
| ------------------------------------------------- | ------------------------------------------------------------- |
| Anciens niveaux inchangés                         | `architecture.md`, section 6 ; `test-strategy.md`, section 7  |
| Quatre distances, trois mouvements, huit stations | `database.md`, section 3                                      |
| Âge et poids du jour                              | `database.md`, section 3 ; `user-interface.md`, section 3.3   |
| Pas de 1RM estimé                                 | `calculation-engine.md`, section 3.2                          |
| Moteur unique, serveur seul officiel              | `architecture.md`, sections 3 et 4 ; `database.md`, section 8 |
| Statuts des seuils et du classement               | `calculation-engine.md`, sections 4.2 et 7.1                  |
| Publication d'une version officielle              | `architecture.md`, section 5.3                                |
| Quatre niveaux de contrôle des extrêmes           | `calculation-engine.md`, section 3                            |
| Historique et retraits traçables                  | `database.md`, section 2 ; `calculation-engine.md`, section 8 |
| Meilleure performance et données gardées          | `calculation-engine.md`, section 6                            |
| Changement de catégorie                           | `calculation-engine.md`, section 6.4                          |
| Trois profils existants                           | `architecture.md`, section 7.1                                |
| Protections absentes du dépôt                     | `architecture.md`, section 7.2                                |
| Aucun rang HYROX                                  | `calculation-engine.md`, section 4.5                          |
| Décisions modifiées ou rejetées                   | `architecture.md`, section 9                                  |
| Parcours et écrans                                | `user-interface.md`                                           |
