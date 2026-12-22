# Classements LUXA FIT — base de données et validation serveur (lot K-2)

Pour le propriétaire et pour les lots K-4 et K-5. **Le SQL de ce document n'a jamais été exécuté**, ni en production ni ailleurs. Il fixe la conception et servira de base à la migration.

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

| Colonne          | Type           | Vide permis  | Règle                                                                     |
| ---------------- | -------------- | ------------ | ------------------------------------------------------------------------- |
| `user_id`        | `uuid`         | Non          | Membre ; suppression en cascade avec le compte                            |
| `id`             | `uuid`         | Non          | Créé par l'appareil, pour enregistrer hors ligne et renvoyer sans doublon |
| `discipline`     | `text`         | Non          | `running`, `strength`, `hyrox`                                            |
| `event`          | `text`         | Non          | Épreuve de la discipline                                                  |
| `category`       | `text`         | Non          | `homme` ou `femme` : catégorie de **référence** du jour de la saisie      |
| `performed_on`   | `date`         | Non          | Jour réel de la performance                                               |
| `age`            | `smallint`     | Non          | Âge ce jour-là, 14 à 99                                                   |
| `body_weight_kg` | `numeric(5,1)` | SBD : non    | Poids ce jour-là ; toujours vide hors SBD                                 |
| `load_kg`        | `numeric(5,1)` | SBD : non    | Charge réellement soulevée, par demi-kilo                                 |
| `seconds`        | `integer`      | Autres : non | Temps écoulé, 1 à 359 999 s (99:59:59)                                    |
| `context`        | `text`         | HYROX : non  | `isolated` ou `competition`                                               |
| `division`       | `text`         | HYROX : non  | `open` ou `pro` ; femmes ou hommes vient de `category`                    |
| `conditions`     | `jsonb`        | Non          | Conditions déclarées                                                      |
| `proof`          | `text`         | Oui          | Lien ou note, 500 caractères au plus                                      |
| `noted_at`       | `timestamptz`  | Non          | Heure de l'appareil ; identique pour toutes les lignes d'un même geste    |
| `recorded_at`    | `timestamptz`  | Non          | Heure du serveur ; le membre ne peut pas la fournir                       |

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

## 6. SQL proposé (non exécuté)

```sql
begin;
set local lock_timeout = '5s';

create table public.ranking_performances (
  user_id uuid not null references auth.users (id) on delete cascade,
  id uuid not null,
  discipline text not null,
  event text not null,
  category text not null check (category in ('homme', 'femme')),
  performed_on date not null check (performed_on >= date '1970-01-01'),
  age smallint not null check (age between 14 and 99),
  body_weight_kg numeric(5, 1) check (body_weight_kg between 30 and 300),
  load_kg numeric(5, 1) check (load_kg > 0 and load_kg <= 1000 and load_kg * 2 = trunc(load_kg * 2)),
  seconds integer check (seconds between 1 and 359999),
  context text check (context in ('isolated', 'competition')),
  division text check (division in ('open', 'pro')),
  conditions jsonb not null
    check (jsonb_typeof(conditions) = 'object' and char_length(conditions::text) <= 2000),
  proof text check (char_length(proof) between 1 and 500),
  noted_at timestamptz not null,
  recorded_at timestamptz not null default clock_timestamp(),
  primary key (user_id, id),
  -- Un jour d'avance toléré : le serveur est en UTC, le membre non.
  constraint ranking_performances_not_future
    check (performed_on <= (recorded_at at time zone 'UTC')::date + 1),
  constraint ranking_performances_event check (
    (discipline = 'running' and event in ('fiveKm', 'tenKm', 'halfMarathon', 'marathon'))
    or (discipline = 'strength' and event in ('squat', 'bench', 'deadlift'))
    or (discipline = 'hyrox' and event in (
      'skiErg', 'sledPush', 'sledPull', 'burpees',
      'row', 'farmersCarry', 'sandbagLunges', 'wallBalls'))
  ),
  constraint ranking_performances_measure check (
    case discipline
      when 'strength' then load_kg is not null and body_weight_kg is not null and seconds is null
      else seconds is not null and load_kg is null and body_weight_kg is null
    end
  ),
  constraint ranking_performances_hyrox check (
    case discipline
      when 'hyrox' then context is not null and division is not null
      else context is null and division is null
    end
  )
);

create table public.ranking_choices (
  user_id uuid not null references auth.users (id) on delete cascade,
  id uuid not null,
  kind text not null check (kind in
    ('category', 'distances', 'version', 'target', 'confirmation', 'withdrawal')),
  discipline text check (discipline in ('running', 'strength', 'hyrox')),
  performance_id uuid,
  value jsonb not null
    check (jsonb_typeof(value) = 'object' and char_length(value::text) <= 500),
  noted_at timestamptz not null,
  recorded_at timestamptz not null default clock_timestamp(),
  primary key (user_id, id),
  -- Le couple (membre, performance) interdit de désigner la ligne d'un autre.
  foreign key (user_id, performance_id)
    references public.ranking_performances (user_id, id) on delete cascade,
  constraint ranking_choices_discipline
    check ((discipline is not null) = (kind in ('version', 'target'))),
  constraint ranking_choices_performance
    check ((performance_id is not null) = (kind in ('confirmation', 'withdrawal')))
);

create index ranking_choices_performance_idx
  on public.ranking_choices (user_id, performance_id)
  where performance_id is not null;

create table public.ranking_results (
  user_id uuid not null references auth.users (id) on delete cascade,
  discipline text not null check (discipline in ('running', 'strength', 'hyrox')),
  position integer not null check (position > 0),
  cause text not null check (cause in (
    'performance', 'confirmation', 'withdrawal', 'correction', 'distances',
    'category', 'version', 'recalculation', 'batch')),
  covers uuid[] not null,
  reference_version text check (char_length(reference_version) between 1 and 40),
  reference_state text check (reference_state in ('candidate', 'official')),
  engine_version smallint not null check (engine_version > 0),
  assessments jsonb not null check (jsonb_typeof(assessments) = 'array'),
  standing jsonb not null check (jsonb_typeof(standing) = 'object'),
  computed_at timestamptz not null default clock_timestamp(),
  primary key (user_id, discipline, position),
  constraint ranking_results_covers
    check ((cardinality(covers) = 0) = (cause = 'recalculation')),
  constraint ranking_results_reference
    check ((reference_version is null) = (reference_state is null))
);

alter table public.ranking_performances enable row level security;
alter table public.ranking_choices enable row level security;
alter table public.ranking_results enable row level security;

create policy "Classements, performances : lecture par son propriétaire"
  on public.ranking_performances for select to authenticated
  using ((select auth.uid()) = user_id);
create policy "Classements, performances : ajout par son propriétaire"
  on public.ranking_performances for insert to authenticated
  with check ((select auth.uid()) = user_id);
create policy "Classements, choix : lecture par son propriétaire"
  on public.ranking_choices for select to authenticated
  using ((select auth.uid()) = user_id);
create policy "Classements, choix : ajout par son propriétaire"
  on public.ranking_choices for insert to authenticated
  with check ((select auth.uid()) = user_id);
create policy "Classements, résultats : lecture par son propriétaire"
  on public.ranking_results for select to authenticated
  using ((select auth.uid()) = user_id);

-- Tout retirer (y compris TRUNCATE, que le RLS ne filtre pas), puis accorder.
revoke all on public.ranking_performances, public.ranking_choices, public.ranking_results
  from public, anon, authenticated, service_role;
grant select on public.ranking_performances, public.ranking_choices, public.ranking_results
  to authenticated, service_role;
-- recorded_at est absent : seul le serveur le remplit.
grant insert (user_id, id, discipline, event, category, performed_on, age,
  body_weight_kg, load_kg, seconds, context, division, conditions, proof, noted_at)
  on public.ranking_performances to authenticated;
grant insert (user_id, id, kind, discipline, performance_id, value, noted_at)
  on public.ranking_choices to authenticated;
grant insert on public.ranking_results to service_role;

-- Enregistre les étapes calculées par la fonction serveur. Ne calcule rien.
create function public.save_ranking_results(member uuid, steps jsonb)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  -- Un seul enregistrement ou effacement à la fois pour un membre.
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('luxa-ranking:' || member::text, 0));
  -- Des faits effacés depuis la lecture : rien n'est enregistré.
  if exists (
    select 1
    from pg_catalog.jsonb_array_elements(steps) as step,
      pg_catalog.jsonb_array_elements_text(step -> 'covers') as fact
    where not exists (
      select 1 from public.ranking_performances p
      where p.user_id = member and p.id = fact::uuid)
    and not exists (
      select 1 from public.ranking_choices c
      where c.user_id = member and c.id = fact::uuid)
  ) then
    raise exception 'luxa-ranking-stale' using errcode = 'P0001';
  end if;
  insert into public.ranking_results (
    user_id, discipline, position, cause, covers,
    reference_version, reference_state, engine_version, assessments, standing)
  select member, step ->> 'discipline', (step ->> 'position')::integer, step ->> 'cause',
    array(select pg_catalog.jsonb_array_elements_text(step -> 'covers')::uuid),
    step ->> 'reference_version', step ->> 'reference_state',
    (step ->> 'engine_version')::smallint, step -> 'assessments', step -> 'standing'
  from pg_catalog.jsonb_array_elements(steps) as step;
end;
$$;
revoke all on function public.save_ranking_results(uuid, jsonb)
  from public, anon, authenticated;
grant execute on function public.save_ranking_results(uuid, jsonb) to service_role;

-- Effacement complet, demandé par le membre pour lui-même.
create function public.erase_my_rankings()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
begin
  if me is null then
    raise exception 'Connexion requise' using errcode = '42501';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('luxa-ranking:' || me::text, 0));
  delete from public.ranking_results where user_id = me;
  delete from public.ranking_choices where user_id = me;
  delete from public.ranking_performances where user_id = me;
end;
$$;
revoke all on function public.erase_my_rankings() from public, anon;
grant execute on function public.erase_my_rankings() to authenticated;

commit;
```

### Points à contrôler en K-4

- Les politiques s'ajoutent aux droits : sans droit `UPDATE` ni `DELETE`, ces actions échouent même pour son propriétaire.
- `(recorded_at at time zone 'UTC')::date` ne dépend que de la ligne : une restauration ne peut pas échouer parce que le temps a passé.
- `replacedBy` n'est pas contrôlé par la base. Le moteur ignore un identifiant inconnu.
- Le second verrou attend le premier : un résultat ne peut pas réapparaître après un effacement. À vérifier avec deux connexions réelles.
- Vérifier que l'ajout par `service_role` fonctionne avec le RLS du projet.

## 7. Droits et fonctions

| Rôle                              | Performances et choix      | Résultats officiels  |
| --------------------------------- | -------------------------- | -------------------- |
| `anon`                            | Aucun droit                | Aucun droit          |
| `authenticated` (le membre)       | Lire et ajouter ses lignes | Lire ses lignes      |
| `service_role` (fonction serveur) | Lire                       | Lire et ajouter      |
| Personne                          | Modifier, `TRUNCATE`       | Modifier, `TRUNCATE` |

| Fonction               | Droits d'exécution             | Justification                                                                                         |
| ---------------------- | ------------------------------ | ----------------------------------------------------------------------------------------------------- |
| `save_ranking_results` | `service_role`, `INVOKER`      | Enregistrer toutes les étapes ou aucune, et refuser des faits disparus                                |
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
