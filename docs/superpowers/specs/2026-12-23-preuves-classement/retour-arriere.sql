-- Retire la validation par preuve (20261223230000_ranking_proofs.sql). À lancer seulement
-- après avoir remis en ligne une version du site sans les preuves.
-- ATTENTION : efface toutes les décisions, et le classement montre de nouveau les records
-- de « Mes données » sans vérification. L'espace « preuves » de Storage et ses fichiers
-- se suppriment à la main, dans le tableau de bord de Supabase.
begin;
set local lock_timeout = '5s';

drop policy "Preuves : envoi dans son dossier" on storage.objects;
drop policy "Preuves : lecture par le membre et l'administrateur" on storage.objects;
drop policy "Preuves : effacement par le membre et l'administrateur" on storage.objects;
drop function public.unused_proofs();
drop function public.can_send_proof();
drop function public.decide_proof(text, text[], boolean, text);
drop function public.proof_queue();
drop function public.submit_proof(text, text[]);
drop function public.my_proofs();
drop function public.podium_records();
alter function public.declared_records() rename to podium_records;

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
  delete from public.podium_members where user_id = me;
  delete from public.member_pages where user_id = me;
  delete from public.ranking_results where user_id = me;
  delete from public.ranking_choices where user_id = me;
  delete from public.ranking_performances where user_id = me;
end;
$$;

drop table public.ranking_proofs;
drop function public.is_admin();
drop table public.admins;

commit;
