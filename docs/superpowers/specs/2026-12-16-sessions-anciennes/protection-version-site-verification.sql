-- LUXA FIT — Vérification de require_current_client (lecture seule).
--
-- Une seule requête, 7 lignes. Après l'installation, chaque ligne doit afficher
-- « ok » dans la colonne resultat. Une ligne « échec » nomme le contrôle
-- défaillant, et la colonne detail dit ce qui manque, ce qui est en trop ou ce
-- qui est mal réglé.
--
-- Avant l'installation, les contrôles 1, 4, 5 et 6 sont en échec (la protection
-- n'existe pas encore) ; 2, 3 et 7 doivent déjà être « ok ».
--
-- Codes des déclencheurs (pg_trigger.tgtype) : 1 par ligne, 2 BEFORE (sinon
-- AFTER), 4 INSERT, 8 DELETE, 16 UPDATE, 32 TRUNCATE.
--   23 = par ligne, BEFORE, INSERT et UPDATE (la protection)
--   19 = par ligne, BEFORE, UPDATE (set_updated_at, training_log_keep_format)
--   21 = par ligne, AFTER, INSERT et UPDATE (performances_log_history)
-- Activation (tgenabled) : « O » = actif ; « D » = désactivé.
-- Aucune écriture : une seule instruction SELECT, qui lit uniquement le
-- catalogue de PostgreSQL (pg_trigger, pg_class, pg_proc, pg_roles). Ni INSERT,
-- ni UPDATE, ni DELETE, ni modification du schéma. Ne lit aucune donnée des
-- membres et ne demande aucune action sur le site.

with
protegees (table_name) as (
  values ('profiles'), ('performances'), ('hyrox_race_data'),
         ('training_goals'), ('training_log'), ('nutrition')
),
-- Les 8 déclencheurs installés avant cette protection.
existants (table_name, nom, fonction, tgtype) as (
  values
    ('profiles', 'profiles_set_updated_at', 'set_updated_at', 19),
    ('performances', 'performances_set_updated_at', 'set_updated_at', 19),
    ('hyrox_race_data', 'hyrox_race_data_set_updated_at', 'set_updated_at', 19),
    ('training_goals', 'training_goals_set_updated_at', 'set_updated_at', 19),
    ('training_log', 'training_log_set_updated_at', 'set_updated_at', 19),
    ('nutrition', 'nutrition_set_updated_at', 'set_updated_at', 19),
    ('performances', 'performances_log_history', 'log_performance_history', 21),
    ('training_log', 'training_log_keep_format', 'keep_training_log_format', 19)
),
declencheurs as (
  select c.relname as table_name, t.tgname, t.tgenabled, t.tgtype, p.proname
  from pg_trigger t
  join pg_class c on c.oid = t.tgrelid
  join pg_proc p on p.oid = t.tgfoid
  where c.relnamespace = 'public'::regnamespace and not t.tgisinternal
),
fonction as (
  select p.prosecdef, p.proconfig, p.prosrc,
         coalesce(p.proacl, acldefault('f', p.proowner)) as droits
  from pg_proc p
  where p.proname = 'require_current_client'
    and p.pronamespace = 'public'::regnamespace
),
controles (n, controle, detail) as (
  select 1, 'Les 6 protections : actives, BEFORE, INSERT et UPDATE, par ligne',
    (select string_agg(
              p.table_name || coalesce(
                ' (activation ' || d.tgenabled::text || ', type ' || d.tgtype
                || ', fonction ' || d.proname || ')',
                ' (absente)'),
              ', ' order by p.table_name)
     from protegees p
     left join declencheurs d on d.tgname = p.table_name || '_require_current_client'
                             and d.table_name = p.table_name
     where d.tgname is null or d.tgenabled <> 'O' or d.tgtype <> 23
        or d.proname <> 'require_current_client')
  union all
  select 2, 'Les 8 déclencheurs existants : présents, actifs, bon moment et bons événements',
    (select string_agg(
              e.nom || coalesce(
                ' (activation ' || d.tgenabled::text || ', type ' || d.tgtype
                || ' au lieu de ' || e.tgtype || ', fonction ' || d.proname || ')',
                ' (absent)'),
              ', ' order by e.nom)
     from existants e
     left join declencheurs d on d.tgname = e.nom and d.table_name = e.table_name
     where d.tgname is null or d.tgenabled <> 'O' or d.tgtype <> e.tgtype
        or d.proname <> e.fonction)
  union all
  select 3, 'Aucun déclencheur inattendu sur les tables publiques',
    (select string_agg(d.table_name || '.' || d.tgname, ', '
                       order by d.table_name, d.tgname)
     from declencheurs d
     where d.tgname not in (select nom from existants)
       and d.tgname not in (select table_name || '_require_current_client'
                            from protegees))
  union all
  select 4, 'La fonction : une seule, SECURITY INVOKER, search_path vide',
    case
      when (select count(*) from fonction) = 0 then 'fonction absente'
      when (select count(*) from fonction) > 1 then 'plusieurs fonctions de ce nom'
      else (select nullif(concat_ws(', ',
                    case when prosecdef then 'SECURITY DEFINER au lieu de INVOKER' end,
                    case when proconfig is distinct from array['search_path=""']
                         then 'réglages ' || coalesce(proconfig::text, 'absents')
                              || ' au lieu de {search_path=""}' end), '')
            from fonction)
    end
  union all
  select 5, 'Droits : aucune exécution directe pour PUBLIC, anon, authenticated',
    case
      when (select count(*) from fonction) <> 1 then 'fonction absente ou en double'
      else (select string_agg(
                     case when a.grantee = 0 then 'PUBLIC' else r.rolname end, ', ')
            from fonction f
            cross join lateral aclexplode(f.droits) a
            left join pg_roles r on r.oid = a.grantee
            where a.privilege_type = 'EXECUTE'
              and (a.grantee = 0 or r.rolname in ('anon', 'authenticated')))
    end
  union all
  select 6, 'Version minimale acceptée : 1',
    case
      when (select count(*) from fonction) <> 1 then 'fonction absente ou en double'
      when (select bool_and(prosrc like '%version::int < 1%') from fonction) then null
      else 'la fonction installée ne compare pas la version à 1'
    end
  union all
  select 7, 'RLS actif sur les 7 tables',
    (select string_agg(t.nom || case when c.oid is null then ' (table absente)'
                                     else ' (RLS désactivé)' end,
                       ', ' order by t.nom)
     from (values ('profiles'), ('performances'), ('performance_history'),
                  ('hyrox_race_data'), ('training_goals'), ('training_log'),
                  ('nutrition')) as t (nom)
     left join pg_class c on c.relname = t.nom
                         and c.relnamespace = 'public'::regnamespace
                         and c.relkind = 'r'
     where c.oid is null or not c.relrowsecurity)
)
select n, controle,
       case when detail is null then 'ok' else 'échec' end as resultat,
       coalesce(detail, '') as detail
from controles
order by n;
