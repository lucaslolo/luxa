-- LUXA FIT : vérification du podium entre les membres (lecture seule).
--
-- Une seule requête, 7 lignes. Après l'installation, chaque ligne doit afficher
-- « ok ». Avant, elles sont toutes en échec. Ne lit que le catalogue de
-- PostgreSQL : ni donnée des membres, ni écriture.
with
t as (
  select c.oid, c.relrowsecurity, c.relacl, c.relowner from pg_class as c
  where c.relname = 'podium_members' and c.relnamespace = 'public'::regnamespace
),
f as (
  select p.* from pg_proc as p
  where p.pronamespace = 'public'::regnamespace and p.proname = 'member_podium'
),
e as (
  select p.* from pg_proc as p
  where p.pronamespace = 'public'::regnamespace and p.proname = 'erase_my_rankings'
),
controles (n, controle, est_bon) as (
  select 1, 'table podium_members, avec ses trois colonnes',
    (select string_agg(a.attname || ' ' || format_type(a.atttypid, a.atttypmod), ', ' order by a.attnum)
     from pg_attribute as a, t where a.attrelid = t.oid and a.attnum > 0 and not a.attisdropped)
    = 'user_id uuid, pseudonym text, joined_at timestamp with time zone'
  union all
  select 2, 'RLS actif, une règle par opération, chacun sa ligne',
    (select relrowsecurity from t)
    and (select count(*) = 4 and count(distinct cmd) = 4
      and bool_and(roles = '{authenticated}')
      and bool_and(coalesce(qual, with_check) like '%auth.uid()%= user_id%')
      and bool_and(cmd not in ('INSERT', 'UPDATE') or with_check like '%auth.uid()%= user_id%')
      from pg_policies where schemaname = 'public' and tablename = 'podium_members')
  union all
  select 3, 'droits de la table : membres seulement, sans modifier user_id',
    (select string_agg(x.privilege_type, ',' order by x.privilege_type)
     from t, aclexplode(t.relacl) as x where x.grantee <> t.relowner) = 'DELETE,SELECT'
    and (select bool_and(x.grantee = 'authenticated'::regrole)
     from t, aclexplode(t.relacl) as x where x.grantee <> t.relowner)
    and (select string_agg(a.attname || ':' || x.privilege_type, ',' order by a.attname, x.privilege_type)
     from t join pg_attribute as a on a.attrelid = t.oid, aclexplode(a.attacl) as x)
      = 'pseudonym:INSERT,pseudonym:UPDATE,user_id:INSERT'
  union all
  select 4, 'pseudonyme contrôlé et unique, ligne effacée avec le compte',
    (select count(*) = 3 from t join pg_constraint as k on k.conrelid = t.oid
     where k.conname = 'podium_members_pseudonym'
       or k.contype = 'p'
       or (k.contype = 'f' and k.confrelid = 'auth.users'::regclass and k.confdeltype = 'c'))
    and exists (select 1 from pg_indexes where indexname = 'podium_members_pseudonym_key'
      and indexdef like '%UNIQUE%lower(pseudonym)%')
  union all
  select 5, 'member_podium : lecture seule, chemin vide, membres seulement',
    (select count(*) = 1 and bool_and(prosecdef and provolatile = 's' and proconfig = array['search_path=""'])
     from f)
    and (select bool_and(x.grantee = 'authenticated'::regrole) and count(*) = 1
     from f, aclexplode(f.proacl) as x where x.grantee <> f.proowner)
  union all
  select 6, 'member_podium : ni âge, ni poids, ni identifiant dans la réponse',
    (select pg_get_function_result(oid) from f)
    = 'TABLE(place bigint, pseudonym text, is_me boolean, rank text, load_kg numeric, seconds integer)'
  union all
  select 7, 'erase_my_rankings retire du podium, droits inchangés',
    (select prosecdef and proconfig = array['search_path=""']
      and prosrc like '%delete from public.podium_members where user_id = me%' from e)
    and (select bool_and(x.grantee = 'authenticated'::regrole) and count(*) = 1
     from e, aclexplode(e.proacl) as x where x.grantee <> e.proowner)
)
select n, controle, case when est_bon then 'ok' else 'échec' end as resultat
from controles order by n;
