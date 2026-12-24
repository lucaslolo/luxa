-- =============================================================================
-- LUXA FIT : photos de son physique sur la page d'un membre
--
--   - page_photos : une ligne par photo ajoutée par un membre à sa page.
--   - Fichiers : espace privé « pages », en JPEG seulement, donc jamais de vidéo. Tout le
--     monde, même sans compte, lit ceux qu'une page montre ; leur propriétaire lit et efface
--     les siens. Quitter le classement, ou avoir moins de 18 ans, les cache aussitôt, comme
--     la page.
--   - Le nom d'un fichier est tiré au hasard : il ne donne jamais l'identifiant du compte.
--   - Les preuves (espace « preuves ») ne changent pas : privées, et effacées dès la décision.
--     Leur place tient compte des photos : au-delà de 900 Mo en tout, plus aucun envoi.
--
-- Aucune donnée existante n'est modifiée. Le site déjà en ligne ignore ces ajouts.
--
-- Demande 20261224140000_proofs_by_sport.sql. Conception, tests et retour en arrière :
-- docs/superpowers/specs/2026-12-24-photos-page/
-- =============================================================================
begin;

-- Ne pas attendre indéfiniment une lecture en cours.
set local lock_timeout = '5s';

create table public.page_photos (
  path text primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  added_at timestamptz not null default now()
);
create index page_photos_user on public.page_photos (user_id);

alter table public.page_photos enable row level security;
create policy "Photos de page : lecture par leur propriétaire"
  on public.page_photos for select to authenticated
  using ((select auth.uid()) = user_id);
create policy "Photos de page : retrait par leur propriétaire"
  on public.page_photos for delete to authenticated
  using ((select auth.uid()) = user_id);
revoke all on public.page_photos from public, anon, authenticated, service_role;
grant select, delete on public.page_photos to authenticated;

-- Mêmes paramètres : ses droits sont gardés.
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
      where l.user_id = r.user_id) end,
    'photos', coalesce((
      select pg_catalog.jsonb_agg(s.path order by s.added_at desc, s.path)
      from public.page_photos as s
      join storage.objects as o on o.bucket_id = 'pages' and o.name = s.path
      where s.user_id = r.user_id
    ), '[]')
  )
  from public.podium_records() as r
  join public.profiles as p on p.id = r.user_id
  left join public.member_pages as m on m.user_id = r.user_id
  where r.page_id = of_page
$$;

-- Réserve une place et renvoie le nom du fichier à envoyer. Au plus 12 photos par membre,
-- et 300 Mo pour toutes les pages : l'offre gratuite s'arrête à 1 Go.
create function public.add_page_photo()
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  of_path text := pg_catalog.gen_random_uuid()::text || '.jpg';
begin
  if me is null then
    raise exception 'Connexion requise' using errcode = '42501';
  end if;
  -- Un ajout à la fois pour tout le site : la limite commune est lue juste après.
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('luxa-page-photos', 0));
  if not exists (select 1 from public.podium_records() as r where r.user_id = me) then
    raise exception 'luxa-photo-member' using errcode = 'P0001';
  end if;
  -- Envois qui n'ont pas abouti.
  delete from public.page_photos as p
    where p.user_id = me and p.added_at < now() - interval '1 hour' and not exists (
      select 1 from storage.objects as o where o.bucket_id = 'pages' and o.name = p.path);
  if (select count(*) from public.page_photos as p where p.user_id = me) >= 12 then
    raise exception 'luxa-photo-count' using errcode = 'P0001';
  end if;
  if (select coalesce(sum((o.metadata ->> 'size')::bigint), 0) from storage.objects as o
      where o.bucket_id = 'pages') >= 300000000 then
    raise exception 'luxa-photo-full' using errcode = 'P0001';
  end if;
  insert into public.page_photos (path, user_id) values (of_path, me);
  return of_path;
end;
$$;
revoke all on function public.add_page_photo() from public, anon, authenticated, service_role;
grant execute on function public.add_page_photo() to authenticated;

-- ---- Fichiers ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('pages', 'pages', false, 3145728, array['image/jpeg']);

-- La réponse ne dit que si une photo est montrée, jamais à qui elle est.
create function public.is_page_photo_shown(of_path text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.page_photos as p
    join public.podium_records() as r on r.user_id = p.user_id
    where p.path = of_path)
$$;
revoke all on function public.is_page_photo_shown(text)
  from public, anon, authenticated, service_role;
grant execute on function public.is_page_photo_shown(text) to anon, authenticated;

create policy "Pages : envoi d'une photo réservée"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'pages' and exists (
    select 1 from public.page_photos as p
    where p.path = name and p.user_id = (select auth.uid())));
create policy "Pages : lecture par leur propriétaire"
  on storage.objects for select to authenticated
  using (bucket_id = 'pages' and exists (
    select 1 from public.page_photos as p
    where p.path = name and p.user_id = (select auth.uid())));
create policy "Pages : lecture de ce qu'une page montre"
  on storage.objects for select to anon, authenticated
  using (bucket_id = 'pages' and public.is_page_photo_shown(name));
create policy "Pages : effacement par leur propriétaire"
  on storage.objects for delete to authenticated
  using (bucket_id = 'pages' and exists (
    select 1 from public.page_photos as p
    where p.path = name and p.user_id = (select auth.uid())));

-- Les deux espaces partagent la même place : 900 Mo en tout.
create or replace function public.can_send_proof()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.provable_records((select auth.uid())))
    and coalesce(sum((o.metadata ->> 'size')::bigint), 0) < 900000000
    and count(*) filter (where o.bucket_id = 'preuves'
      and pg_catalog.starts_with(o.name, (select auth.uid())::text || '/')) < 12
  from storage.objects as o
  where o.bucket_id in ('preuves', 'pages')
$$;

-- « Effacer mes données en ligne » : le site efface d'abord les fichiers.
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
  delete from public.page_photos where user_id = me;
  delete from public.ranking_proofs where user_id = me;
  delete from public.ranking_results where user_id = me;
  delete from public.ranking_choices where user_id = me;
  delete from public.ranking_performances where user_id = me;
end;
$$;

commit;
