-- Vérification après installation : lecture seule, aucune donnée de membre
-- n'est affichée. Résultat attendu sous chaque requête.

-- 1. Le déclencheur existe, est actif, et passe avant celui de updated_at.
--    Attendu : training_log_keep_format | O, puis training_log_set_updated_at | O
select tgname, tgenabled
from pg_trigger
where tgrelid = 'public.training_log'::regclass and not tgisinternal
order by tgname;

-- 2. La fonction : droits de l'appelant, chemin vide, appel direct interdit.
--    Attendu : false | ["search_path=\"\""] | false | false | false
--    (service_role garde le droit d'appel : sans effet, la fonction ne fait
--    que vérifier une modification et n'est pas appelable par l'API.)
select p.prosecdef,
  p.proconfig,
  has_function_privilege('anon', p.oid, 'execute') as anon,
  has_function_privilege('authenticated', p.oid, 'execute') as authenticated,
  has_function_privilege('public', p.oid, 'execute') as public
from pg_proc p
where p.oid = 'public.keep_training_log_format()'::regprocedure;

-- 3. RLS et droits de training_log inchangés.
--    Attendu : t, et 4 politiques limitées au propriétaire.
select relrowsecurity from pg_class where oid = 'public.training_log'::regclass;
select cmd, qual, with_check from pg_policies
where schemaname = 'public' and tablename = 'training_log' order by cmd;

-- 4. Combien de journaux sont protégés (marqués). 0 tant que le lot 5 n'a
--    rien écrit : la protection ne change alors rien.
select count(*) filter (where jsonb_typeof(data -> 'format') = 'number') as proteges,
  count(*) as journaux
from public.training_log;

-- 5. Essai complet, sans rien garder : à lancer en une fois dans le SQL Editor.
--    Remplacer <ton-id> par l'identifiant de ton compte (Authentication > Users),
--    et seulement si ton journal est déjà marqué (requête 4).
--    Attendu : « ERROR: Version du site trop ancienne : recharge la page ».
--    La transaction est annulée dans tous les cas : ton journal ne change pas.
-- begin;
-- set local role authenticated;
-- select set_config('request.jwt.claims', '{"sub":"<ton-id>","role":"authenticated"}', true);
-- update public.training_log set data = data - 'format' where user_id = '<ton-id>';
-- rollback;
