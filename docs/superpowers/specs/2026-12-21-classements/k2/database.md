# Classements LUXA FIT — base de données et validation serveur (lot K-2)

Pour le propriétaire et pour les lots K-4 et K-5. Le SQL a été écrit et testé au lot K-4, puis **installé en production le 22 décembre 2026**.

**Amendement du 22 décembre 2026**, après les essais de K-4 : `numeric` sans précision et heures lisibles (3 et 4), contrôles de `save_ranking_results` et droits (6 et 7). Détail : [K-4](../k4/README.md).

Vue d'ensemble et historique des décisions : [architecture.md](architecture.md).

## 1. Tables étudiées

Les sept tables actuelles restent **inchangées** :

| Table                 | Pourquoi ne pas l'utiliser                                                       |
| --------------------- | -------------------------------------------------------------------------------- |
| `profiles`            | Profil actuel ; lu par le site pour préremplir                                   |
| `performances`        | Alimente les programmes ; y ajouter des colonnes lierait les deux systèmes       |
| `performance_history` | Remplie par déclencheur, sans date réelle ni conditions                          |
| `hyrox_race_data`     | Une seule course par membre                                                      |
| `training_goals`      | Réservée aux programmes                                                          |
| `training_log`        | Y toucher imposerait un nouveau format de journal, en concurrence avec la PR #25 |
| `nutrition`           | Autre usage                                                                      |

| Table envisagée                | Nécessaire ? | Raison                                                                             |
| ------------------------------ | ------------ | ---------------------------------------------------------------------------------- |
| Définitions des classements    | Non          | Constantes du code, contrôlées par des contraintes `CHECK`                         |
| Versions des référentiels      | Non          | Fichier versionné, figé par une empreinte                                          |
| Seuils                         | Non          | Calculés depuis les paramètres de la version                                       |
| **Performances déclarées**     | **Oui**      | `ranking_performances`                                                             |
| **Choix du membre**            | **Oui**      | `ranking_choices` : catégorie, distances, version, objectif, confirmation, retrait |
| Objectifs de classement        | Non          | Une ligne de `ranking_choices`                                                     |
| **Historique des classements** | **Oui**      | `ranking_results` : résultats officiels, écrits par le serveur seul                |

### Les deux premières tables suffisent-elles ?

| Besoin                                                    | Deux tables                             |
| --------------------------------------------------------- | --------------------------------------- |
| Garder chaque performance comme un fait                   | Oui                                     |
| Tracer un retrait, une correction ou une confirmation     | Oui, par une ligne de `ranking_choices` |
| Historiser catégorie, distances, version et objectif      | Oui                                     |
| Garder un résultat officiel, non modifiable par le membre | **Non**                                 |

Les deux tables sont écrites par le membre. Y ranger un rang reviendrait à croire le navigateur, ce qui est exclu. Une troisième table, que seul le serveur peut remplir, est donc nécessaire. Elle ne crée pas de seconde vérité : elle se reconstruit depuis les faits.

## 2. Principe : ajouter, jamais modifier

- Aucune des trois tables ne permet de modification.
- **Corriger :** ajouter la nouvelle performance, puis un retrait qui désigne l'ancienne.
- **Retirer :** ajouter un retrait daté, avec sa raison. La performance reste et ne compte plus.
- **Effacer une ligne isolée :** impossible, même par l'API. Il n'existe donc aucune suppression silencieuse.
- **Effacer toutes ses données :** action explicite et confirmée, dans une seule fonction (section 7).

## 3. `ranking_performances`

| Colonne          | Type          | Vide permis  | Règle                                                                     |
| ---------------- | ------------- | ------------ | ------------------------------------------------------------------------- |
| `user_id`        | `uuid`        | Non          | Membre ; suppression en cascade avec le compte                            |
| `id`             | `uuid`        | Non          | Créé par l'appareil, pour enregistrer hors ligne et renvoyer sans doublon |
| `discipline`     | `text`        | Non          | `running`, `strength`, `hyrox`                                            |
| `event`          | `text`        | Non          | Épreuve de la discipline                                                  |
| `category`       | `text`        | Non          | `homme` ou `femme` : catégorie de **référence** du jour de la saisie      |
| `performed_on`   | `date`        | Non          | Jour réel de la performance                                               |
| `age`            | `smallint`    | Non          | Âge ce jour-là, 14 à 99                                                   |
| `body_weight_kg` | `numeric`     | SBD : non    | Poids ce jour-là, au dixième ; toujours vide hors SBD                     |
| `load_kg`        | `numeric`     | SBD : non    | Charge réellement soulevée, par demi-kilo ; jamais arrondie               |
| `seconds`        | `integer`     | Autres : non | Temps écoulé, 1 à 359 999 s (99:59:59)                                    |
| `context`        | `text`        | HYROX : non  | `isolated` ou `competition`                                               |
| `division`       | `text`        | HYROX : non  | `open` ou `pro` ; femmes ou hommes vient de `category`                    |
| `conditions`     | `jsonb`       | Non          | Conditions déclarées                                                      |
| `proof`          | `text`        | Oui          | Lien ou note, 500 caractères au plus                                      |
| `noted_at`       | `timestamptz` | Non          | Heure de l'appareil ; identique pour toutes les lignes d'un même geste    |
| `recorded_at`    | `timestamptz` | Non          | Heure du serveur ; le membre ne peut pas la fournir                       |

Clés d'épreuve, reprises des modules actuels :

- `running` : `fiveKm`, `tenKm`, `halfMarathon`, `marathon`
- `strength` : `squat`, `bench`, `deadlift`
- `hyrox` : `skiErg`, `sledPush`, `sledPull`, `burpees`, `row`, `farmersCarry`, `sandbagLunges`, `wallBalls`

La base ne contient **aucune limite statistique**. Ses bornes sont celles du format ; les alertes et les limites appartiennent au moteur.

### Conditions

Objet JSON avec `rules` (version du formulaire, 1 au départ).

| Discipline          | Clés                                                                                                                        |
| ------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| Course              | `surface` (`road`, `track`, `treadmill`, `other`), `fullDistance`, `elapsedTime`, `downhill` (vrai ou faux)                 |
| SBD                 | `reps` (1 ou plus), `bar` (`straight`, `trap`, `smith`), `gear` (`raw`, `straps`, `wraps`, `suit`), `fullRange`, `assisted` |
| HYROX               | `season`, `loadKg` si l'épreuve a une charge, `fullStation`, `eventName` en compétition                                     |
| HYROX, sleds isolés | En plus : `surface`, `sledModel`, `totalLoadKg` (sled compris), `lengthM` (longueur de chaque passage)                      |

## 4. `ranking_choices`

| Colonne          | Type          | Vide permis  | Règle                                                       |
| ---------------- | ------------- | ------------ | ----------------------------------------------------------- |
| `user_id`        | `uuid`        | Non          | Membre ; suppression en cascade                             |
| `id`             | `uuid`        | Non          | Créé par l'appareil                                         |
| `kind`           | `text`        | Non          | Voir ci-dessous                                             |
| `discipline`     | `text`        | Selon le cas | Obligatoire pour `version` et `target`, vide sinon          |
| `performance_id` | `uuid`        | Selon le cas | Obligatoire pour `confirmation` et `withdrawal`, vide sinon |
| `value`          | `jsonb`       | Non          | Voir ci-dessous                                             |
| `noted_at`       | `timestamptz` | Non          | Comme ci-dessus                                             |
| `recorded_at`    | `timestamptz` | Non          | Comme ci-dessus                                             |

| `kind`         | `value`                                                                       | Sens                                   |
| -------------- | ----------------------------------------------------------------------------- | -------------------------------------- |
| `category`     | `{ "category": "femme" }`                                                     | Catégorie de référence                 |
| `distances`    | `{ "events": ["fiveKm", "tenKm"] }`                                           | Distances de course activées           |
| `version`      | `{ "version": "strength-1", "state": "candidate" }`                           | Seuils appliqués à la discipline       |
| `target`       | `{ "event": "squat", "rank": "elite" }` ou `{}`                               | Objectif de classement ; vide = retiré |
| `confirmation` | `{ "alerts": ["reference"], "settings": "alerts-1" }`                         | Performance inhabituelle confirmée     |
| `withdrawal`   | `{ "reason": "error" }` ou `{ "reason": "correction", "replacedBy": "<id>" }` | Performance retirée                    |

Le serveur ne croit pas ces valeurs sur parole : il recalcule les alertes, n'accepte qu'une version connue, et refuse l'état `official` pour une version qui ne l'est pas à cette heure. Il refuse aussi tout nouveau choix d'une version déjà remplacée.

## 5. `ranking_results`

Une ligne par étape officielle d'une discipline. Écrite par la fonction serveur seulement.

| Colonne             | Type          | Vide permis | Règle                                                                                                                   |
| ------------------- | ------------- | ----------- | ----------------------------------------------------------------------------------------------------------------------- |
| `user_id`           | `uuid`        | Non         | Membre ; suppression en cascade                                                                                         |
| `discipline`        | `text`        | Non         | Comme ci-dessus                                                                                                         |
| `position`          | `integer`     | Non         | 1, 2, 3… dans la discipline ; empêche deux calculs simultanés de créer deux suites                                      |
| `cause`             | `text`        | Non         | `performance`, `confirmation`, `withdrawal`, `correction`, `distances`, `category`, `version`, `recalculation`, `batch` |
| `covers`            | `uuid[]`      | Non         | Faits pris en compte par cette étape ; vide pour `recalculation` seulement                                              |
| `reference_version` | `text`        | Oui         | Version des seuils ; vide si aucune                                                                                     |
| `reference_state`   | `text`        | Oui         | `candidate` ou `official` : état confirmé par le membre                                                                 |
| `engine_version`    | `smallint`    | Non         | Numéro du moteur                                                                                                        |
| `assessments`       | `jsonb`       | Non         | Détail des performances évaluées ([calculation-engine.md](calculation-engine.md), section 6.3)                          |
| `standing`          | `jsonb`       | Non         | Classement après l'étape : épreuves, global, étendue, solidité                                                          |
| `computed_at`       | `timestamptz` | Non         | Heure du serveur                                                                                                        |

- `assessments` contient les performances de l'étape. Pour `category`, `version` et `recalculation`, il contient toutes les performances comptées, car tous leurs niveaux sont recalculés.
- Un changement d'objectif (`target`) ne crée pas d'étape.
- Le classement officiel actuel est la ligne de plus grande `position`.

## 6. SQL

Le fichier de référence est [20261222150000_rankings.sql](../../../../../supabase/migrations/20261222150000_rankings.sql), avec sa [vérification](../k4/verification.sql) et son [retour arrière](../k4/retour-arriere.sql). La première version de ce SQL, jamais installée, reste dans l'historique Git ; elle contient quatre défauts corrigés depuis.

### Points contrôlés en K-4

- Les politiques s'ajoutent aux droits : sans droit `UPDATE` ni `DELETE`, ces actions échouent même pour son propriétaire. **Testé.**
- `(recorded_at at time zone 'UTC')::date` ne dépend que de la ligne : une restauration ne peut pas échouer parce que le temps a passé. **Testé.**
- `replacedBy` n'est pas contrôlé par la base. Le moteur ignore un identifiant inconnu.
- Le second verrou attend le premier : un résultat ne peut pas réapparaître après un effacement. **Testé avec plusieurs connexions**, sur PostgreSQL 16 en local.
- L'ajout par `service_role` fonctionne car ce rôle n'est pas soumis au RLS, réglage que `verification.sql` contrôle. **Testé en local**, à confirmer sur un projet Supabase.

## 7. Droits et fonctions

| Rôle                              | Performances et choix      | Résultats officiels  |
| --------------------------------- | -------------------------- | -------------------- |
| `anon`                            | Aucun droit                | Aucun droit          |
| `authenticated` (le membre)       | Lire et ajouter ses lignes | Lire ses lignes      |
| `service_role` (fonction serveur) | Lire                       | Lire et ajouter      |
| Personne                          | Modifier, `TRUNCATE`       | Modifier, `TRUNCATE` |

| Fonction               | Droits d'exécution             | Justification                                                                                         |
| ---------------------- | ------------------------------ | ----------------------------------------------------------------------------------------------------- |
| `save_ranking_results` | `service_role`, `INVOKER`      | Enregistrer toutes les étapes ou aucune, refuser des faits disparus ou une étape manquante            |
| `erase_my_rankings`    | `authenticated`, **`DEFINER`** | Seule façon d'effacer. Aucun paramètre : un membre ne peut effacer que ses lignes. `search_path` vide |

`require_current_client` n'est pas ajouté à ces tables : une ancienne version du site les ignore. À reconsidérer si le format change. Sa présence hors du dépôt est traitée dans [architecture.md](architecture.md), section 7.2.

## 8. Fonction serveur `ranking-validate`

Edge Function Supabase, appelée par le site après l'envoi des faits et à l'ouverture de la page s'il reste des faits non couverts.

1. Refuser une requête sans membre connecté. Lire son identité dans le jeton vérifié.
2. Lire ses performances, ses choix et ses étapes avec ses propres droits, par pages de 1 000 lignes.
3. Appeler `Engine.steps`. Rien de nouveau : répondre sans écrire.
4. Appeler `save_ranking_results` avec la clé privilégiée.
5. Renvoyer les étapes enregistrées, le numéro du moteur et les versions connues.

| Cas                                                    | Réponse                                                             |
| ------------------------------------------------------ | ------------------------------------------------------------------- |
| Deux appels en même temps (`23505` sur `position`)     | Relire et recommencer, 3 fois au plus                               |
| Faits effacés pendant le calcul (`luxa-ranking-stale`) | Relire et recommencer                                               |
| Version de seuils inconnue                             | Discipline laissée en attente, message d'actualisation              |
| Étapes écrites par un moteur plus récent               | Rien n'est écrit (`newer-engine`), message d'actualisation          |
| Corps de requête contenant un rang ou un identifiant   | Ignoré                                                              |
| Erreur du moteur                                       | Rien n'est écrit ; erreur sans donnée personnelle dans les journaux |

À vérifier en K-5a : vérification du jeton avec les clés du projet, liste des en-têtes acceptés (le site envoie `x-luxa-client`), région d'exécution, import du moteur, durée avec 1 000 performances. La documentation de Supabase propose le paquet `@supabase/server` pour l'identité et les en-têtes ; l'utiliser ajoute une dépendance côté serveur, à approuver.

## 9. Copie locale et synchronisation

Clé `luxa-fit-rankings-v1` :

```json
{
  "format": 1,
  "owner": "<id du membre>",
  "performances": [],
  "choices": [],
  "results": []
}
```

- `recorded_at` est absent tant que le serveur n'a pas reçu la ligne : c'est la marque « à envoyer ».
- `results` est une copie en lecture seule, toujours remplacée par celle du serveur. La modifier sur son appareil ne change rien dans le compte.
- Lecture dans un `try/catch`, avec une fonction `normalize`. Une ligne illisible est ignorée au calcul mais conservée.
- `owner` différent du membre connecté : copie effacée, jamais envoyée.
- Format local plus récent que le code : rien n'est réécrit, la page demande un rechargement.

Nouveau type `rankings` dans `account.js`, avec sa propre fonction :

1. lire les trois tables, par pages de 1 000 lignes triées par clé ;
2. remplacer chaque copie locale par la ligne du serveur de même identifiant ;
3. envoyer les lignes sans `recorded_at`, performances puis choix : `upsert(lignes, { onConflict: "user_id,id", ignoreDuplicates: true }).select()` ;
4. relire si le serveur renvoie moins de lignes qu'envoyé : elles étaient déjà arrivées ;
5. appeler `ranking-validate` s'il reste des faits non couverts ;
6. écrire la copie locale et émettre `storage` si elle a changé.

| Cas                                           | Résultat                                                                                         |
| --------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| Deux appareils ajoutent en même temps         | Les deux lignes sont gardées                                                                     |
| Même ligne envoyée deux fois                  | Une seule ligne                                                                                  |
| Même performance saisie sur deux appareils    | Deux lignes ; le moteur n'en compte qu'une                                                       |
| Hors ligne                                    | Aperçu local ; envoi et validation au retour du réseau                                           |
| Ligne déjà reçue par le serveur, puis absente | Effacée ailleurs : jamais renvoyée, exclue du calcul, signalée ; elle disparaît à la déconnexion |
| Table absente (`PGRST205`, `42P01`)           | Données gardées sur l'appareil, avertissement, autres types non bloqués                          |
| Fonction serveur absente ou en panne          | Faits envoyés, résultat « En attente » ; le reste du site fonctionne                             |
| Ligne refusée (`23514`, `23503`)              | Envoi repris ligne par ligne ; la ligne refusée est signalée et les autres passent               |

Le comportement des six types actuels ne doit pas changer. Vérifié dans la documentation de `supabase-js` : `ignoreDuplicates` et la clé composée dans `onConflict`. Non vérifié sur une vraie instance.

## 10. Effacement des données

| Action                                  | Effet sur les classements                                                                                    |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| Retirer une performance                 | Conservée, datée et marquée « Retirée »                                                                      |
| Déconnexion                             | Copie locale effacée ; confirmation si des lignes ne sont pas envoyées                                       |
| « Effacer mes données en ligne »        | Confirmation, puis `erase_my_rankings` : les trois tables sont vidées pour ce membre, sans trace personnelle |
| Suppression du compte (PR #28)          | Lignes effacées par la cascade ; aucune modification de sa fonction                                          |
| Onglet ancien : « Effacer mes données » | **Les classements ne sont pas effacés.** Le bandeau de mise à jour limite le risque                          |

Si `erase_my_rankings` échoue, le site ne doit pas annoncer un effacement complet. Âge et poids datés sont des données de santé : la page de confidentialité de la PR #28 devra les citer avant la mise en ligne.

## 11. Installation et retour arrière

Préalables : vérifications des trois profils et résolution de la divergence des protections ([architecture.md](architecture.md), section 7). Puis, chacune avec accord explicite :

1. tests sur PostgreSQL en mémoire, puis sur un projet Supabase de test ;
2. sauvegarde vérifiée des tables existantes, bien qu'aucune ne soit modifiée ;
3. exécution du SQL par le propriétaire, puis contrôle en lecture seule des tables, politiques, droits et fonctions ;
4. déploiement de la fonction serveur, puis mise en ligne du site.

Retour arrière : remettre la version précédente du site et désactiver la fonction. Les tables inutilisées sont sans danger. **Les supprimer effacerait les performances des membres** : seulement avec un export vérifié et un accord distinct.
