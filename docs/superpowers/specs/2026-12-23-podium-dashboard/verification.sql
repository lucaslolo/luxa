-- LUXA FIT : vérification du podium lu dans le Dashboard (lecture seule).
--
-- Une seule requête, 4 lignes. Après l'installation, chaque ligne doit afficher
-- « ok ». Avant, elles sont toutes en échec. Ne lit que le catalogue de
-- PostgreSQL : ni donnée des membres, ni écriture.
with
f as (
  select p.* from pg_proc as p
  where p.pronamespace = 'public'::regnamespace and p.proname = 'member_board'
),
controles (n, controle, est_bon) as (
  select 1, 'member_board : une seule fonction, lecture seule, chemin vide',
    (select count(*) = 1 and bool_and(prosecdef and provolatile = 's' and proconfig = array['search_path=""'])
     from f)
  union all
  select 2, 'droits : membres connectés seulement',
    (select bool_and(x.grantee = 'authenticated'::regrole) and count(*) = 1
     from f, aclexplode(f.proacl) as x where x.grantee <> f.proowner)
  union all
  select 3, 'réponse : ni âge, ni poids, ni catégorie, ni identifiant',
    (select pg_get_function_result(oid) from f)
    = 'TABLE(place bigint, pseudonym text, is_me boolean, load_kg numeric, seconds integer)'
  union all
  select 4, 'seuls les membres de podium_members, à partir de 18 ans',
    (select prosrc like '%from public.podium_members as m%' and prosrc like '%>= 18%' from f)
)
select n, controle, case when est_bon then 'ok' else 'échec' end as resultat
from controles order by n;
