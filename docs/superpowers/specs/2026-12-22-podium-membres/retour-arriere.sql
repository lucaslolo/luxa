-- =============================================================================
-- LUXA FIT : retire le podium entre les membres
--
-- Efface seulement les pseudonymes : les performances, les choix et les rangs des
-- classements restent. Publier d'abord une version du site sans le podium.
-- erase_my_rankings redevient celle de 20261222150000_rankings.sql.
-- Une seule transaction : en cas d'erreur, rien ne change.
-- =============================================================================
begin;

set local lock_timeout = '5s';

drop function public.member_podium(text, text, text, text);

create or replace function public.erase_my_rankings()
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
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('luxa-ranking:' || me::text, 0));
  delete from public.ranking_results where user_id = me;
  delete from public.ranking_choices where user_id = me;
  delete from public.ranking_performances where user_id = me;
end;
$$;

drop table public.podium_members;

commit;
