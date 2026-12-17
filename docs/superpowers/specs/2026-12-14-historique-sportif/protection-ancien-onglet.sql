-- =============================================================================
-- LUXA FIT : protection du journal contre une ancienne version du site
-- BROUILLON : à exécuter par le propriétaire, dans le SQL Editor de Supabase.
--
-- Le site à jour écrit « format » (un nombre) dans training_log.data. Une
-- version plus ancienne du site réécrit tout le journal sans cette marque, ni
-- les champs qu'elle ne connaît pas. Ce déclencheur refuse cette réécriture
-- quand le journal du compte porte déjà la marque.
--
-- Ne change aucune colonne, aucune donnée, aucun droit, aucune politique RLS.
-- Retour arrière : protection-ancien-onglet-retour.sql.
-- =============================================================================
begin;

-- Ne pas attendre indéfiniment si une écriture du site est en cours.
set local lock_timeout = '5s';

create function public.keep_training_log_format()
returns trigger
language plpgsql
-- Droits de l'utilisateur qui écrit (pas de security definer), et aucun schéma
-- implicite : la fonction ne peut rien lire ni écrire d'autre.
security invoker
set search_path = ''
as $$
begin
  -- Journal déjà marqué : l'envoi doit porter une marque au moins égale.
  if jsonb_typeof(old.data -> 'format') = 'number'
    and (
      jsonb_typeof(new.data -> 'format') is distinct from 'number'
      or (new.data ->> 'format')::numeric < (old.data ->> 'format')::numeric
    )
  then
    raise exception 'Version du site trop ancienne : recharge la page'
      using errcode = 'P0001',
        hint = 'Recharge la page pour retrouver la dernière version du site.';
  end if;
  return new;
end;
$$;

comment on function public.keep_training_log_format() is
  'Refuse qu''une ancienne version du site réécrive un journal marqué « format » (voir js/account.js, restoreLog).';

-- Personne n'a besoin d'appeler la fonction directement : seul le
-- déclencheur l'utilise.
revoke execute on function public.keep_training_log_format() from public, anon, authenticated;

-- Avant la modification : un refus annule la requête entière, et rien n'est
-- écrit. Les insertions (premier envoi, ou après « Effacer mes données ») et les
-- suppressions ne sont pas concernées.
create trigger training_log_keep_format
  before update on public.training_log
  for each row execute function public.keep_training_log_format();

commit;
