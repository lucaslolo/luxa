-- =============================================================================
-- LUXA FIT : suppression définitive de son propre compte
--
-- Le bouton « Supprimer mon compte » (compte.html) appelle cette fonction. Elle
-- supprime l'utilisateur connecté dans auth.users ; ses lignes des sept tables
-- partent avec lui (clés étrangères « on delete cascade »).
--
-- Aucun paramètre : l'identité vient du jeton de la session (auth.uid()), un
-- membre ne peut donc supprimer que son propre compte.
--
-- À EXÉCUTER PAR LE PROPRIÉTAIRE, une fois dans Supabase : SQL Editor > New
-- query > coller > Run. Tant que ce fichier n'est pas exécuté, le bouton
-- l'explique et n'efface rien.
--
-- Vérification en lecture seule, après exécution :
--   select has_function_privilege('anon', 'public.delete_my_account()', 'execute') as anon,
--          has_function_privilege('authenticated', 'public.delete_my_account()', 'execute') as membre;
--   Résultat attendu : anon = false, membre = true.
-- Retour en arrière : drop function public.delete_my_account();
-- =============================================================================

create function public.delete_my_account()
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
  delete from auth.users where id = me;
end;
$$;

revoke execute on function public.delete_my_account() from public;
revoke execute on function public.delete_my_account() from anon;
grant execute on function public.delete_my_account() to authenticated;
