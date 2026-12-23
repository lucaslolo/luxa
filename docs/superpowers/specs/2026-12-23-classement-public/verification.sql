-- LUXA FIT : vérification du classement public (lecture seule).
--
-- Une seule requête, 6 lignes. Après l'installation, chaque ligne doit afficher
-- « ok ». Ne lit que le catalogue de PostgreSQL : ni donnée des membres, ni écriture.
with
f as (
  select p.* from pg_proc as p
  where p.pronamespace = 'public'::regnamespace and p.proname = 'member_board'
),
t as (select c.* from pg_class as c where c.oid = to_regclass('public.podium_members')),
controles (n, controle, est_bon) as (
  select 1, 'member_board : une seule fonction, lecture seule, chemin vide',
    (select count(*) = 1 and bool_and(prosecdef and provolatile = 's' and proconfig = array['search_path=""'])
     from f)
  union all
  select 2, 'droits : visiteurs et membres connectés, personne d''autre',
    (select count(*) = 2 and bool_and(x.privilege_type = 'EXECUTE' and not x.is_grantable
       and x.grantee in ('anon'::regrole, 'authenticated'::regrole))
     from f, aclexplode(f.proacl) as x where x.grantee <> f.proowner)
  union all
  select 3, 'réponse : ni âge, ni poids, ni catégorie, ni identifiant',
    (select pg_get_function_result(oid) from f)
    = 'TABLE(place bigint, pseudonym text, is_me boolean, load_kg numeric, seconds integer)'
  union all
  select 4, 'nom du compte, membres qui ont accepté, à partir de 18 ans',
    (select prosrc like '%from public.podium_members as m%' and prosrc like '%p.display_name%'
       and prosrc like '%>= 18%' from f)
  union all
  select 5, 'accords : table fermée aux visiteurs, chacun ne lit que le sien',
    (select t.relrowsecurity
       and not exists (select 1 from aclexplode(t.relacl) as x
         where x.grantee not in (t.relowner, 'authenticated'::regrole))
       and (select array_agg(a.attname::text order by a.attnum) from pg_attribute as a
         where a.attrelid = t.oid and a.attnum > 0 and not a.attisdropped) = array['user_id', 'joined_at']
       and (select array_agg(p.cmd order by p.cmd) from pg_policies as p
         where p.schemaname = 'public' and p.tablename = 'podium_members') = array['DELETE', 'INSERT', 'SELECT']
       and not exists (select 1 from pg_policies as p
         where p.schemaname = 'public' and p.tablename = 'podium_members'
           and (coalesce(p.qual, p.with_check) not like '%auth.uid()%' or p.roles <> '{authenticated}'))
     from t)
  union all
  select 6, 'ancienne fonction member_podium retirée',
    not exists (select 1 from pg_proc as p
      where p.pronamespace = 'public'::regnamespace and p.proname = 'member_podium')
)
select n, controle, case when est_bon then 'ok' else 'échec' end as resultat
from controles order by n;
