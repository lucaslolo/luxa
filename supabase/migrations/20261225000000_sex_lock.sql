-- =============================================================================
-- LUXA FIT : homme ou femme ne se change plus
--
-- Demande du propriétaire (24 décembre 2026) : une fois enregistré, le choix
-- homme ou femme ne peut plus être changé par le membre. Le site le bloque déjà ;
-- ce déclencheur le garantit pour toute écriture de l'API.
--   - homme <-> femme, ou retour à « autre » : refusé (P0001, luxa-sex-locked) ;
--   - profil vidé (« Effacer mes données en ligne ») : le choix est gardé, sinon
--     il suffirait d'effacer ses données pour en changer ;
--   - vide ou « autre » : le premier choix reste libre.
--
-- Correction par le propriétaire : colonne « sex » de public.profiles, dans le
-- Table Editor de Supabase. Il n'écrit pas par le rôle « authenticated ».
--
-- Aucune donnée, table, règle RLS ni aucun droit existant ne change.
-- À EXÉCUTER une fois dans Supabase, APRÈS la mise en ligne de la version du site
-- qui bloque ce choix.
-- Retour en arrière : drop trigger profiles_keep_sex on public.profiles;
--                     drop function public.keep_sex();
-- =============================================================================
begin;

-- Ne pas attendre indéfiniment si une écriture du site est en cours.
set local lock_timeout = '5s';

create or replace function public.keep_sex()
returns trigger
language plpgsql
-- Droits de l'utilisateur qui écrit : current_user est le rôle de l'API.
security invoker
set search_path = ''
as $$
begin
  if current_user = 'authenticated'
    and old.sex in ('homme', 'femme')
    and new.sex is distinct from old.sex
  then
    if new.sex is not null then
      raise exception using
        errcode = 'P0001',
        message = 'luxa-sex-locked : homme ou femme ne se change plus',
        hint = 'Écris à l''adresse de contact du site pour une correction.';
    end if;
    new.sex := old.sex;
  end if;
  return new;
end;
$$;

comment on function public.keep_sex() is
  'Un membre ne change plus homme ou femme une fois enregistré ; le propriétaire le corrige dans le Table Editor.';

revoke execute on function public.keep_sex() from public, anon, authenticated;

create or replace trigger profiles_keep_sex
  before update on public.profiles
  for each row execute function public.keep_sex();

commit;
