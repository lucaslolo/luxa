-- LUXA FIT — Vérification après installation (lecture seule).

-- 1. Les six déclencheurs existent, actifs (tgenabled = 'O'), BEFORE INSERT
--    et UPDATE, à côté des déclencheurs existants.
select c.relname as table_name, t.tgname, t.tgenabled,
       case when t.tgtype & 2 = 2 then 'BEFORE' else 'AFTER' end as timing,
       (case when t.tgtype & 4 = 4 then 'INSERT ' else '' end)
       || (case when t.tgtype & 16 = 16 then 'UPDATE ' else '' end)
       || (case when t.tgtype & 8 = 8 then 'DELETE' else '' end) as operations,
       p.proname
from pg_trigger t
join pg_class c on c.oid = t.tgrelid
join pg_namespace n on n.oid = c.relnamespace
join pg_proc p on p.oid = t.tgfoid
where n.nspname = 'public' and not t.tgisinternal
order by 1, 2;
-- Attendu : 6 lignes « …_require_current_client », BEFORE, INSERT UPDATE,
-- require_current_client ; les 8 déclencheurs d'avant sont toujours là.

-- 2. La fonction : search_path vide, SECURITY INVOKER (prosecdef = false).
select proname, prosecdef, proconfig
from pg_proc
where proname = 'require_current_client'
  and pronamespace = 'public'::regnamespace;

-- 3. Règles d'accès inchangées : RLS actif partout.
select relname, relrowsecurity
from pg_class
where relnamespace = 'public'::regnamespace and relkind = 'r'
order by 1;

-- 4. Sur le site (navigateur à jour, membre connecté) : enregistrer une
--    séance, puis vérifier dans la page Compte qu'aucune erreur ne s'affiche
--    et que la séance est dans le compte. Ne rien écrire depuis ce fichier.
