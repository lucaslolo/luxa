-- LUXA FIT — Vérification des tables des classements (lecture seule).
--
-- Une seule requête, 8 lignes. Après l'exécution de classements.sql, chaque ligne
-- doit afficher « ok ». Une ligne « échec » nomme le contrôle défaillant, et la
-- colonne detail dit ce qui ne va pas. Avant l'installation, les huit lignes sont
-- en échec, sauf la dernière, qui ne dépend que du projet Supabase.
--
-- Lit uniquement le catalogue de PostgreSQL : ni donnée des membres, ni écriture.
with
tables (nom, colonnes, membre, ajout_membre, serveur) as (
  values
    ('ranking_performances',
      'user_id uuid!, id uuid!, discipline text!, event text!, category text!, '
      || 'performed_on date!, age smallint!, body_weight_kg numeric, load_kg numeric, '
      || 'seconds integer, context text, division text, conditions jsonb!, proof text, '
      || 'noted_at timestamp with time zone!, recorded_at timestamp with time zone!',
      'SELECT',
      'user_id, id, discipline, event, category, performed_on, age, body_weight_kg, '
      || 'load_kg, seconds, context, division, conditions, proof, noted_at',
      'SELECT'),
    ('ranking_choices',
      'user_id uuid!, id uuid!, kind text!, discipline text, performance_id uuid, value jsonb!, '
      || 'noted_at timestamp with time zone!, recorded_at timestamp with time zone!',
      'SELECT',
      'user_id, id, kind, discipline, performance_id, value, noted_at',
      'SELECT'),
    ('ranking_results',
      'user_id uuid!, discipline text!, position integer!, cause text!, covers uuid[]!, '
      || 'reference_version text, reference_state text, engine_version smallint!, '
      || 'assessments jsonb!, standing jsonb!, computed_at timestamp with time zone!',
      'SELECT', '', 'INSERT,SELECT')
),
presentes as (
  select t.*, c.oid, c.relrowsecurity, c.relforcerowsecurity, c.relacl, c.relowner
  from tables t
  left join pg_class c on c.relname = t.nom and c.relnamespace = 'public'::regnamespace
),
contraintes (nom, contrainte) as (
  values
    ('ranking_performances', 'ranking_performances_pkey'),
    ('ranking_performances', 'ranking_performances_user_id_fkey'),
    ('ranking_performances', 'ranking_performances_category_check'),
    ('ranking_performances', 'ranking_performances_performed_on_check'),
    ('ranking_performances', 'ranking_performances_age_check'),
    ('ranking_performances', 'ranking_performances_body_weight_kg_check'),
    ('ranking_performances', 'ranking_performances_load_kg_check'),
    ('ranking_performances', 'ranking_performances_seconds_check'),
    ('ranking_performances', 'ranking_performances_context_check'),
    ('ranking_performances', 'ranking_performances_division_check'),
    ('ranking_performances', 'ranking_performances_conditions_check'),
    ('ranking_performances', 'ranking_performances_proof_check'),
    ('ranking_performances', 'ranking_performances_noted_at_check'),
    ('ranking_performances', 'ranking_performances_not_future'),
    ('ranking_performances', 'ranking_performances_event'),
    ('ranking_performances', 'ranking_performances_measure'),
    ('ranking_performances', 'ranking_performances_hyrox'),
    ('ranking_choices', 'ranking_choices_pkey'),
    ('ranking_choices', 'ranking_choices_user_id_fkey'),
    ('ranking_choices', 'ranking_choices_user_id_performance_id_fkey'),
    ('ranking_choices', 'ranking_choices_kind_check'),
    ('ranking_choices', 'ranking_choices_discipline_check'),
    ('ranking_choices', 'ranking_choices_value_check'),
    ('ranking_choices', 'ranking_choices_noted_at_check'),
    ('ranking_choices', 'ranking_choices_discipline'),
    ('ranking_choices', 'ranking_choices_performance'),
    ('ranking_results', 'ranking_results_pkey'),
    ('ranking_results', 'ranking_results_user_id_fkey'),
    ('ranking_results', 'ranking_results_discipline_check'),
    ('ranking_results', 'ranking_results_position_check'),
    ('ranking_results', 'ranking_results_cause_check'),
    ('ranking_results', 'ranking_results_reference_version_check'),
    ('ranking_results', 'ranking_results_reference_state_check'),
    ('ranking_results', 'ranking_results_engine_version_check'),
    ('ranking_results', 'ranking_results_assessments_check'),
    ('ranking_results', 'ranking_results_standing_check'),
    ('ranking_results', 'ranking_results_covers'),
    ('ranking_results', 'ranking_results_reference')
),
-- Politiques attendues : table, commande, puis la seule condition permise.
politiques (nom, commande) as (
  values ('ranking_performances', 'SELECT'), ('ranking_performances', 'INSERT'),
    ('ranking_choices', 'SELECT'), ('ranking_choices', 'INSERT'),
    ('ranking_results', 'SELECT')
),
reelles as (
  select p.tablename::text as nom, p.cmd as commande,
         p.permissive = 'PERMISSIVE' and p.roles = array['authenticated']::name[]
         and coalesce(case p.cmd when 'INSERT' then p.with_check else p.qual end, '')
           ~ '^\(\( SELECT auth\.uid\(\) AS uid\) = user_id\)$' as conforme
  from pg_policies p
  where p.schemaname = 'public' and p.tablename in (select nom from tables)
),
-- Droits réellement accordés, sur la table entière, à chaque rôle de l'API.
-- « public » (0) donne ses droits à tous les rôles.
accordes as (
  select t.nom, r.rolname as role,
         coalesce(string_agg(distinct a.privilege_type, ',' order by a.privilege_type), '') as droits,
         case r.rolname when 'authenticated' then t.membre when 'service_role' then t.serveur
           else '' end as attendus
  from presentes t
  cross join pg_roles r
  left join lateral aclexplode(t.relacl) a on a.grantee in (r.oid, 0)
  where r.rolname in ('anon', 'authenticated', 'service_role')
  group by t.nom, r.rolname, t.membre, t.serveur
),
-- Droits accordés colonne par colonne.
accordes_colonnes as (
  select t.nom, r.rolname as role,
         coalesce(string_agg(d.attname, ', ' order by d.attnum), '') as colonnes,
         bool_or(d.privilege_type <> 'INSERT') as autre_droit,
         case r.rolname when 'authenticated' then t.ajout_membre else '' end as attendues
  from presentes t
  cross join pg_roles r
  left join lateral (
    select c.attname, c.attnum, a.privilege_type
    from pg_attribute c
    cross join lateral aclexplode(c.attacl) a
    where c.attrelid = t.oid and a.grantee in (r.oid, 0)
  ) d on true
  where r.rolname in ('anon', 'authenticated', 'service_role')
  group by t.nom, r.rolname, t.ajout_membre
),
fonctions (signature, definer, role) as (
  values ('public.save_ranking_results(uuid, jsonb)', false, 'service_role'),
    ('public.erase_my_rankings()', true, 'authenticated'),
    -- Aucun rôle de l'API : seuls les déclencheurs l'appellent.
    ('public.check_ranking_limit()', false, '')
),
controles (n, controle, detail) as (
  select 1, 'Les 3 tables ont les colonnes prévues',
    (select string_agg(t.nom, ', ' order by t.nom)
     from presentes t
     where t.colonnes is distinct from (
       select string_agg(
         c.attname || ' ' || format_type(c.atttypid, c.atttypmod)
           || case when c.attnotnull then '!' else '' end, ', ' order by c.attnum)
       from pg_attribute c
       where c.attrelid = t.oid and c.attnum > 0 and not c.attisdropped))
  union all
  select 2, 'Les 38 contraintes sont en place et vérifiées',
    (select string_agg(e.contrainte, ', ' order by e.contrainte)
     from contraintes e
     left join pg_constraint k on k.conname = e.contrainte
       and k.conrelid = to_regclass('public.' || e.nom)
     where not coalesce(k.convalidated, false))
  union all
  -- Un RLS « forcé » empêcherait erase_my_rankings d'effacer.
  select 3, 'RLS actif, non forcé, sur les 3 tables',
    (select string_agg(t.nom, ', ' order by t.nom)
     from presentes t
     where not coalesce(t.relrowsecurity and not t.relforcerowsecurity, false))
  union all
  select 4, 'Exactement 5 politiques : lire et ajouter ses propres lignes',
    (select string_agg(coalesce(p.nom, r.nom) || ' ' || coalesce(p.commande, r.commande), ', ')
     from politiques p
     full join reelles r on r.nom = p.nom and r.commande = p.commande
     where p.nom is null or not coalesce(r.conforme, false))
  union all
  select 5, 'Droits : le membre lit et ajoute sans recorded_at, le serveur ajoute les résultats',
    (select string_agg(ecart, ' ; ' order by ecart)
     from (
       select a.role || ' sur ' || a.nom || ' : ' || a.droits as ecart
       from accordes a where a.droits <> a.attendus
       union all
       select c.role || ' sur les colonnes de ' || c.nom || ' : ' || c.colonnes
       from accordes_colonnes c
       where c.colonnes <> c.attendues or coalesce(c.autre_droit, false)
     ) e)
  union all
  select 6, 'Les 3 fonctions : mode, search_path vide, propriétaire et droits d''exécution',
    (select string_agg(f.signature, ', ' order by f.signature)
     from fonctions f
     left join pg_proc p on p.oid = to_regprocedure(f.signature)
     where p.oid is null
       or p.prosecdef <> f.definer
       or p.proconfig is distinct from array['search_path=""']
       -- erase_my_rankings agit avec les droits du propriétaire des tables.
       or exists (select 1 from presentes t where t.relowner is distinct from p.proowner)
       or exists (
         select 1 from pg_roles r
         where r.rolname in ('anon', 'authenticated', 'service_role')
           and has_function_privilege(r.oid, p.oid, 'execute') <> (r.rolname = f.role)))
  union all
  -- tgtype 4 : après l'ajout, une fois par requête.
  select 7, 'Limite de lignes par membre : un déclencheur actif sur les 2 tables de faits',
    (select string_agg(t.nom, ', ' order by t.nom)
     from presentes t
     where t.nom <> 'ranking_results' and not exists (
       select 1 from pg_trigger g
       where g.tgrelid = t.oid and g.tgname = t.nom || '_limit'
         and g.tgfoid = to_regprocedure('public.check_ranking_limit()')
         and g.tgenabled in ('O', 'A') and g.tgtype = 4 and g.tgqual is null))
  union all
  select 8, 'service_role n''est pas soumis au RLS (réglage de Supabase)',
    (select 'service_role absent ou soumis au RLS'
     where not exists (
       select 1 from pg_roles where rolname = 'service_role' and rolbypassrls))
)
select n, controle,
       case when detail is null then 'ok' else 'échec' end as resultat,
       coalesce(detail, '') as detail
from controles
order by n;
