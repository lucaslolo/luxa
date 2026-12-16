# Historique sportif dans Supabase : audit et proposition

**Statut : proposition, rien n'a été exécuté.** Le SQL de ce dossier n'est pas dans `supabase/migrations/` : il n'y entrera qu'avec l'accord du propriétaire.

## 1. Ce que contient la base aujourd'hui

Relevé du 14 décembre 2026 sur la base réelle, en lecture seule (structure, droits et nombre de séances, sans ouvrir les séances).

| Table                 | Contenu                                                | Lignes par membre |
| --------------------- | ------------------------------------------------------ | ----------------- |
| `profiles`            | profil d'entraînement                                  | 1                 |
| `performances`        | records actuels                                        | 1                 |
| `performance_history` | ancien état des records à chaque changement            | 1 par changement  |
| `hyrox_race_data`     | splits HYROX (JSON)                                    | 1                 |
| `training_goals`      | objectifs datés (JSON)                                 | 1                 |
| `training_log`        | **toutes** les séances et tous les programmes, en JSON | 1                 |
| `nutrition`           | allergies, régime, pesées, plats changés (JSON)        | 1                 |

- RLS actif sur les 7 tables, politiques limitées au propriétaire, aucun droit pour `anon`, suppression en cascade avec le compte.
- Volume relevé : 2 comptes, 2 journaux, 3 séances Hybride (11 au 14 décembre), identifiants tous distincts, aucune séance incomplète, 1 avec l'ancien ressenti, 4 lignes d'historique, aucune pesée. La migration ne compte pas sur ce petit volume : elle est testée avec 5 000 séances et des données abîmées. **Refaire ce relevé juste avant de l'exécuter.**
- L'historique des migrations côté serveur est vide.

## 2. Ce qui est conservé, ce qui ne l'est pas

Depuis le lot 5, sans migration, `training_log.data` contient pour chaque séance : programme, plan, semaine, jour, titre, date, exercices (prévu et réalisé, répétitions de chaque série en mode séance), effort sur 10, douleur, durée, distance, fréquence cardiaque, zones, provenance, début réel et nombre de corrections. Il contient aussi les records datés (`records`), les records refusés (`declined`), les séances commencées (`open`), les programmes terminés avec leur calendrier (`past`) et les indicateurs physiologiques (`vitals`).

Pas encore conservé, ou seulement en partie :

- le test de 12 minutes est absent de `performance_history` (il est dans le registre `records`) ;
- la séance en cours d'un mode séance (séries déjà cochées) vit dans l'onglet jusqu'à l'enregistrement ;
- les splits HYROX et les objectifs : seule la dernière version est gardée ;
- les pesées : au-delà de 104, les plus anciennes sont effacées, dans le compte aussi (soit 3 mois et demi pour qui se pèse chaque jour) ;
- une séance prévue n'a pas de ligne à elle : elle se déduit du calendrier du programme ;
- la charge des exercices sans objectif chiffré n'est notée que si le membre la saisit.

## 3. Le problème exact

Le journal est **une seule ligne JSON par membre**, renvoyée en entier à chaque séance.

1. **Écrasement possible.** L'envoi ne vérifie pas que la ligne n'a pas changé depuis sa lecture. Deux appareils qui enregistrent au même instant peuvent perdre une séance.
2. **Ancienne version du site.** Un onglet resté ouvert sur l'ancienne version réécrit le journal sans les nouveaux champs (effort, fréquence cardiaque, records).
3. **Taille.** Environ 1 Ko par séance : 5 Mo, la limite habituelle du stockage d'un navigateur, est atteinte vers 4 000 à 5 000 séances. Depuis le lot 5, le site refuse alors d'enregistrer au lieu d'effacer les plus anciennes.
4. **Analyse.** Une requête sur plusieurs années (volume, allure, fréquence cardiaque) doit relire tout le JSON.

## 4. Schéma proposé

Fichiers : `migration.sql`, `verification.sql`, `retour-arriere.sql`, `test-migration.mjs`. Aucune table existante n'est modifiée.

| Table                 | Clé primaire  | Index                                                  | Écriture par le membre                          |
| --------------------- | ------------- | ------------------------------------------------------ | ----------------------------------------------- |
| `training_sessions`   | `user_id, id` | membre + date de séance, membre + date de modification | créer, modifier (révision supérieure), effacer  |
| `athlete_records`     | `user_id, id` | membre + record + date                                 | créer, effacer ; jamais modifier                |
| `physiology_measures` | `user_id, id` | membre + indicateur + date                             | créer, retirer, effacer ; valeur non modifiable |

- **Clé primaire** : `id` vaut `programme|plan|semaine|jour`. La même séance a la même clé sur tous les appareils, donc aucun doublon possible, et deux membres peuvent avoir le même `id`.
- **Clés étrangères** : `user_id` vers `auth.users`, avec suppression en cascade. `athlete_records.session_id` n'en est pas une : un record peut arriver avant sa séance et doit rester si elle est annulée.
- **`data`** garde la séance d'origine en entier. Une valeur impossible laisse sa colonne vide sans perdre l'original.
- **RLS** : une politique par opération, limitée à `(select auth.uid()) = user_id`. Aucun droit pour `anon`. `TRUNCATE` retiré à `authenticated`, car le RLS ne le filtre pas.

## 5. Plusieurs appareils

- **Séances différentes** : deux lignes, plus rien à fusionner. L'écrasement actuel disparaît.
- **Même séance** : chaque correction augmente `revision`. La base refuse une révision plus ancienne, ou de même rang, et renvoie la version gardée. L'appareil fusionne alors et renvoie la révision suivante.
- **Séance annulée** : marquée `deleted_at`, jamais supprimée. Un appareil resté hors ligne ne la fait pas revenir.
- **Synchronisation** : lire seulement les lignes où `updated_at` a changé, au lieu de tout le journal.
- **Reste à écrire côté site** : cette lecture partielle, la file d'envoi et la fusion. Rien de cela n'existe encore.

## 6. Déroulement proposé

1. **Relevé** des volumes et sauvegarde (section 7).
2. `supabase migration repair --status applied <version>` pour les 8 fichiers déjà exécutés, car l'historique serveur est vide.
3. **Migration** : tables, droits et copie, dans une seule transaction. Une erreur annule tout.
4. **`verification.sql`** : `ecart` doit valoir 0 pour chaque compte.
5. **Double écriture** : le site écrit dans les tables et dans `training_log`, 4 semaines au moins. La copie est rejouée à la mise en ligne du site, pour les séances faites entre-temps.
6. **Bascule de lecture**, compte par compte vérifié.
7. Arrêt de l'ancienne écriture : décision à part, et **point de non-retour** du script de retour arrière.

## 7. Sauvegarde et retour arrière

- **Avant** : `supabase db dump --data-only -f sauvegarde.sql`, gardé hors du dépôt, et restauré une fois sur un projet de test. Une sauvegarde jamais restaurée n'est pas une sauvegarde.
- Ce fichier contient des données de santé : accès limité, et suppression après la bascule.
- **Retour arrière** : remettre la version précédente du site, puis `retour-arriere.sql`. Sans perte tant que la double écriture est active.

## 8. Tests effectués

`test-migration.mjs`, sur PostgreSQL 17.5 en mémoire, après les 8 migrations existantes. Réussis :

- copie de 5 012 entrées, dont doublon, date illisible, valeurs impossibles, ancien ressenti et zéro répétition ;
- copie rejouée sans doublon et sans écraser une correction ;
- isolation entre deux membres, en lecture, écriture et suppression ; `anon` et `TRUNCATE` refusés ;
- records et valeurs mesurées non modifiables ;
- révisions anciennes ou concurrentes refusées, annulation conservée ;
- index utilisés, suppression d'un compte en cascade, retour arrière puis nouvelle migration.

**Pas encore testé** : deux connexions réellement simultanées (le moteur en mémoire n'en a qu'une), l'API Supabase elle-même, la restauration d'une sauvegarde et le code du site, à écrire. À faire sur un projet Supabase de test avant toute exécution en production.

## 9. Corrections indépendantes à prévoir

- Ajouter `run_test_meters` à `performance_history` et à sa fonction.
- Retirer le droit d'exécution public de `handle_new_user` et `log_performance_history`.
- Retirer `TRUNCATE` à `authenticated` sur les 7 tables existantes.
- Activer la protection contre les mots de passe divulgués.

## 10. Protection contre un ancien onglet (indépendante des trois tables)

Voir `protection-ancien-onglet.md`.
