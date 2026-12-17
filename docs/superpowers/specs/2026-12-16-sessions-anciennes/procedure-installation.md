# Installer `require_current_client` : procédure pas à pas

À suivre par le propriétaire, dans le SQL Editor de Supabase. Rien n'est automatisé, et aucun outil
du dépôt n'exécute ce SQL. Contexte et limites : [`protection-version-site.md`](protection-version-site.md).

## Déjà fait

- Le site qui envoie l'en-tête `x-luxa-client: 1` est en ligne : PR #5 fusionnée dans `main`
  (`3ae90b1`), production identique à `main` (60 fichiers comparés le 16 décembre 2026).
- Le déclencheur n'est pas installé (vérifié en lecture seule le 16 décembre 2026).

## 1. Conditions à remplir avant d'installer

Ne pas installer tant qu'une seule de ces cases n'est pas cochée :

- [ ] **Chaque appareil connecté a rechargé le site** depuis la mise en ligne : fermer tous les onglets
      LUXA FIT ouverts avant la mise en ligne, puis rouvrir le site (ordinateurs, téléphones,
      tablettes, pour chaque compte).
- [ ] **Aucune donnée n'attend d'être envoyée** : sur chaque appareil, la page Compte n'affiche aucune
      donnée « absente du compte » ni aucune erreur de synchronisation.
- [ ] **Aucune séance en cours** en mode séance au moment de l'installation.
- [ ] **Sauvegarde** : export des tables (au minimum `training_log`) depuis le tableau de bord
      Supabase, ou vérification qu'une sauvegarde automatique récente existe.

Pourquoi : un onglet resté sur une version antérieure n'envoie pas l'en-tête. Après l'installation,
ses écritures sont refusées. Rien n'est perdu (les données restent sur l'appareil), mais elles
n'arrivent dans le compte qu'après un rechargement.

## 2. Installation

1. Ouvrir le SQL Editor du projet Supabase de LUXA FIT.
2. Coller **tout** le contenu de [`protection-version-site.sql`](protection-version-site.sql) et
   l'exécuter une fois. Le script est une seule transaction : en cas d'erreur, rien n'est installé.
3. Si l'erreur est « trigger … already exists », la protection est déjà en place : passer à
   l'étape 3 sans relancer le script.

## 3. Vérification

1. Exécuter [`protection-version-site-verification.sql`](protection-version-site-verification.sql)
   (lecture seule). Résultats attendus :
   - 6 déclencheurs `…_require_current_client`, actifs (`O`), `BEFORE`, `INSERT UPDATE` ;
   - les 8 déclencheurs existants toujours présents (`…_set_updated_at` sur les 6 tables,
     `performances_log_history`, `training_log_keep_format`) ;
   - fonction avec `prosecdef = false` et `search_path=""` ;
   - RLS actif sur les 7 tables.
2. Sur un navigateur à jour, connecté : enregistrer une séance (ou modifier le profil), puis
   ouvrir la page Compte. Aucune erreur ne doit s'afficher et la donnée doit être dans le compte.
3. Facultatif : sur un autre appareil, modifier une donnée et vérifier qu'elle arrive.

## 4. En cas de problème

- **Toutes les écritures sont refusées** (« version du site trop ancienne » alors que le site est
  à jour) : exécuter [`protection-version-site-retour.sql`](protection-version-site-retour.sql).
  Il retire les 6 déclencheurs et la fonction, ne touche à aucune donnée et peut être relancé.
  Le site continue de fonctionner normalement. Les données refusées entre-temps sont restées sur
  les appareils : elles repartent à la synchronisation suivante.
- **Un seul appareil est refusé** : il est resté sur une version antérieure à la version 1, qui
  n'envoie pas l'en-tête et n'a pas de bandeau « Actualiser » (la page Compte affiche seulement une
  erreur de synchronisation). Fermer puis rouvrir l'onglet suffit : ses données partent alors.

## 5. Après l'installation

- Prévenir Claude ou noter la date d'installation, pour mettre à jour le statut de
  [`protection-version-site.md`](protection-version-site.md) (« Non installé en production »).
- Pour relever la version minimale plus tard : nouvelle migration (`create or replace function`),
  jamais de modification de ce fichier.
