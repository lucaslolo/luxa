-- LUXA FIT — Vérification des protections de la base (lecture seule).
--
-- Une seule requête, 5 lignes. Après l'exécution de 20261222110000 et
-- 20261222120000, chaque ligne doit afficher « ok ». Une ligne « échec » nomme le
-- contrôle défaillant, et la colonne detail dit ce qui ne va pas.
--
-- Avant : les contrôles 3 et 4 sont en échec, 5 aussi si Supabase a accordé tous
-- les droits d'office ; 1 et 2 doivent déjà être « ok » en production.
--
-- Lit uniquement le catalogue de PostgreSQL : ni donnée des membres, ni écriture.
-- Le détail des déclencheurs est vérifié à part, par
-- ../2026-12-16-sessions-anciennes/protection-version-site-verification.sql.
with
tables (nom, droits) as (
  values
    ('profiles', 'INSERT,SELECT,UPDATE'),
    ('performances', 'DELETE,INSERT,SELECT,UPDATE'),
    ('performance_history', 'DELETE,SELECT'),
    ('hyrox_race_data', 'DELETE,INSERT,SELECT,UPDATE'),
    ('training_goals', 'DELETE,INSERT,SELECT,UPDATE'),
    ('training_log', 'DELETE,INSERT,SELECT,UPDATE'),
    ('nutrition', 'DELETE,INSERT,SELECT,UPDATE')
),
attendus (declencheur) as (
  values ('training_log_keep_format'), ('profiles_require_current_client'),
    ('performances_require_current_client'), ('hyrox_race_data_require_current_client'),
    ('training_goals_require_current_client'), ('training_log_require_current_client'),
    ('nutrition_require_current_client')
),
limites (nom, contrainte) as (
  values ('training_log', 'training_log_data_size_check'),
    ('training_goals', 'training_goals_data_size_check'),
    ('nutrition', 'nutrition_data_size_check'),
    ('hyrox_race_data', 'hyrox_race_data_data_size_check'),
    ('profiles', 'profiles_limitations_count_check')
),
-- Droits réellement accordés, sur la table entière, à chaque rôle de l'API.
accordes as (
  select t.nom, r.rolname as role,
         coalesce(string_agg(a.privilege_type, ',' order by a.privilege_type), '') as droits
  from tables t
  join pg_class c on c.relname = t.nom and c.relnamespace = 'public'::regnamespace
  cross join pg_roles r
  left join lateral aclexplode(c.relacl) a on a.grantee in (r.oid, 0)
  where r.rolname in ('anon', 'authenticated')
  group by t.nom, r.rolname
),
controles (n, controle, detail) as (
  select 1, 'RLS actif sur les 7 tables',
    (select string_agg(t.nom, ', ' order by t.nom)
     from tables t
     left join pg_class c on c.relname = t.nom and c.relnamespace = 'public'::regnamespace
     where not coalesce(c.relrowsecurity, false))
  union all
  select 2, 'Les 7 déclencheurs de protection sont présents et actifs',
    (select string_agg(e.declencheur, ', ' order by e.declencheur)
     from attendus e
     left join pg_trigger g on g.tgname = e.declencheur
     where coalesce(g.tgenabled, 'D') <> 'O')
  union all
  select 3, 'Les 5 limites de taille sont en place et vérifiées',
    (select string_agg(l.contrainte, ', ' order by l.contrainte)
     from limites l
     left join pg_constraint k on k.conname = l.contrainte
       and k.conrelid = to_regclass('public.' || l.nom)
     where not coalesce(k.convalidated, false))
  union all
  select 4, 'Fonctions de déclencheur : aucune exécution directe',
    (select string_agg(p.proname || ' (' || r.rolname || ')', ', ' order by p.proname, r.rolname)
     from pg_proc p
     cross join pg_roles r
     where p.pronamespace = 'public'::regnamespace
       and p.prorettype = 'trigger'::regtype
       and r.rolname in ('anon', 'authenticated')
       and has_function_privilege(r.oid, p.oid, 'execute'))
  union all
  select 5, 'Droits sur les tables : exactement ceux du site',
    (select string_agg(a.role || ' sur ' || a.nom || ' : ' || a.droits, ' ; ' order by a.nom, a.role)
     from accordes a
     join tables t on t.nom = a.nom
     where a.droits <> case a.role when 'authenticated' then t.droits else '' end)
)
select n, controle,
       case when detail is null then 'ok' else 'échec' end as resultat,
       coalesce(detail, '') as detail
from controles
order by n;
