-- Retire les photos et vidéos des pages (20261224213000_page_media.sql). À lancer seulement
-- après avoir remis en ligne une version du site d'avant ce changement.
-- ATTENTION : vider d'abord l'espace « pages » depuis Storage (Supabase refuse d'effacer un
-- espace qui contient des fichiers). Les photos et vidéos des membres sont perdues.
begin;
set local lock_timeout = '5s';

create or replace function public.member_page(of_page uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select pg_catalog.jsonb_build_object(
    'pseudonym', r.pseudonym,
    'is_me', coalesce(r.user_id = (select auth.uid()), false),
    'sex', case when r.sex in ('homme', 'femme') then r.sex end,
    'division', r.division,
    'marks', r.marks,
    'photo', m.photo,
    'bio', m.bio,
    'age', case when m.show_age then r.age end,
    'height_cm', case when m.show_height then p.height_cm end,
    'weight_kg', case when m.show_weight then p.weight_kg end,
    'muscle_rank', case when m.show_muscle_rank then (
      select public.muscle_rank(l.data) from public.training_log as l
      where l.user_id = r.user_id) end
  )
  from public.podium_records() as r
  join public.profiles as p on p.id = r.user_id
  left join public.member_pages as m on m.user_id = r.user_id
  where r.page_id = of_page
$$;

create or replace function public.can_send_proof()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.provable_records((select auth.uid())))
    and coalesce(sum((o.metadata ->> 'size')::bigint), 0) < 900000000
    and count(*) filter (
      where pg_catalog.starts_with(o.name, (select auth.uid())::text || '/')) < 12
  from storage.objects as o
  where o.bucket_id = 'preuves'
$$;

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
  delete from public.ranking_proofs where user_id = me;
  delete from public.ranking_results where user_id = me;
  delete from public.ranking_choices where user_id = me;
  delete from public.ranking_performances where user_id = me;
end;
$$;

drop policy "Pages : envoi d'un fichier réservé" on storage.objects;
drop policy "Pages : lecture par leur propriétaire" on storage.objects;
drop policy "Pages : lecture de ce qu'une page montre" on storage.objects;
drop policy "Pages : effacement par leur propriétaire" on storage.objects;
drop function public.is_page_file_shown(text);
drop function public.add_page_media(text, text);
drop function public.my_page_media();
drop function public.shown_page_media();
drop table public.page_media;
delete from storage.buckets where id = 'pages';

commit;
