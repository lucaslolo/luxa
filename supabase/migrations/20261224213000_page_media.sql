-- =============================================================================
-- LUXA FIT : photos et vidéos sur la page d'un membre
--
--   - page_media : une ligne par photo ou vidéo ajoutée par un membre à sa page. « skill »
--     la rattache à une performance, avec la charge ou le temps lu par la base à cet
--     instant ; vide : une photo de lui.
--   - Rattachée à une performance, elle n'est montrée qu'une fois cette performance
--     validée. Les preuves elles-mêmes (espace « preuves ») restent privées et effacées
--     dès la décision : rien n'en est repris.
--   - Fichiers : espace privé « pages ». Tout le monde, même sans compte, lit ceux qu'une
--     page montre ; son propriétaire lit et efface tous les siens. Quitter le classement,
--     ou avoir moins de 18 ans, les cache aussitôt, comme la page.
--   - Le nom d'un fichier est tiré au hasard : il ne donne jamais l'identifiant du compte.
--
-- Aucune donnée existante n'est modifiée. Le site déjà en ligne ignore ces ajouts.
--
-- Demande 20261224140000_proofs_by_sport.sql. Conception, tests et retour en arrière :
-- docs/superpowers/specs/2026-12-24-photos-videos-page/
-- =============================================================================
begin;

-- Ne pas attendre indéfiniment une lecture en cours.
set local lock_timeout = '5s';

create table public.page_media (
  path text primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null check (kind in ('photo', 'video')),
  skill text,
  amount numeric check (amount > 0), -- kg, secondes ou rang, selon skill
  division text, -- HYROX seulement
  added_at timestamptz not null default now(),
  check ((skill is null) = (amount is null))
);
create index page_media_user on public.page_media (user_id);

alter table public.page_media enable row level security;
create policy "Photos de page : lecture par leur propriétaire"
  on public.page_media for select to authenticated
  using ((select auth.uid()) = user_id);
create policy "Photos de page : retrait par leur propriétaire"
  on public.page_media for delete to authenticated
  using ((select auth.uid()) = user_id);
revoke all on public.page_media from public, anon, authenticated, service_role;
grant select, delete on public.page_media to authenticated;

-- ---- Ce qu'une page montre --------------------------------------------------------
-- Ouverte à personne. La performance validée doit valoir au moins celle de la vidéo.
create function public.shown_page_media()
returns setof public.page_media
language sql
stable
set search_path = ''
as $$
  select m.*
  from public.page_media as m
  join public.podium_records() as r on r.user_id = m.user_id
  where m.skill is null or (
    (m.division is null or m.division = r.division)
    and case when m.skill in ('musculation', 'squat', 'bench', 'deadlift')
      then (r.marks ->> m.skill)::numeric >= m.amount
      else (r.marks ->> m.skill)::numeric <= m.amount end)
$$;
revoke all on function public.shown_page_media() from public, anon, authenticated, service_role;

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
    'media', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
        'path', s.path, 'kind', s.kind, 'skill', s.skill, 'amount', s.amount,
        'size', (o.metadata ->> 'size')::bigint)
        order by s.skill is null, s.added_at desc, s.path)
      from public.shown_page_media() as s
      join storage.objects as o on o.bucket_id = 'pages' and o.name = s.path
      where s.user_id = r.user_id
    ), '[]')
  )
  from public.podium_records() as r
  join public.profiles as p on p.id = r.user_id
  left join public.member_pages as m on m.user_id = r.user_id
  where r.page_id = of_page
$$;

-- ---- Membre -----------------------------------------------------------------------
-- « marks » : ce qu'il peut rattacher ; null s'il n'apparaît pas dans le classement.
create function public.my_page_media()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select pg_catalog.jsonb_build_object(
    'marks', (select r.marks from public.provable_records((select auth.uid())) as r),
    'media', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
        'path', m.path, 'kind', m.kind, 'skill', m.skill, 'amount', m.amount,
        'is_shown', exists (select 1 from public.shown_page_media() as s where s.path = m.path))
        order by m.added_at desc, m.path)
      from public.page_media as m
      join storage.objects as o on o.bucket_id = 'pages' and o.name = m.path
      where m.user_id = (select auth.uid())
    ), '[]'))
$$;
revoke all on function public.my_page_media() from public, anon, authenticated, service_role;
grant execute on function public.my_page_media() to authenticated;

-- Réserve une place et renvoie le nom du fichier à envoyer. Au plus 12 photos et 3 vidéos
-- par membre, et 600 Mo pour toutes les pages : l'offre gratuite s'arrête à 1 Go, et les
-- preuves en ont besoin aussi.
create function public.add_page_media(of_extension text, of_skill text default null)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  mine record;
  of_kind text := case of_extension when 'jpg' then 'photo' when 'mp4' then 'video'
    when 'mov' then 'video' end;
  of_path text := pg_catalog.gen_random_uuid()::text || '.' || of_extension;
begin
  if me is null then
    raise exception 'Connexion requise' using errcode = '42501';
  end if;
  -- Un ajout à la fois pour tout le site : la limite commune est lue juste après.
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('luxa-page-media', 0));
  select r.marks, r.division into mine from public.provable_records(me) as r;
  if mine.marks is null or of_kind is null
    or (of_skill is not null and not mine.marks ? of_skill) then
    raise exception 'luxa-media-record' using errcode = 'P0001';
  end if;
  -- Envois qui n'ont pas abouti.
  delete from public.page_media as m
    where m.user_id = me and m.added_at < now() - interval '1 hour' and not exists (
      select 1 from storage.objects as o where o.bucket_id = 'pages' and o.name = m.path);
  if (select count(*) from public.page_media as m where m.user_id = me and m.kind = of_kind)
      >= (case of_kind when 'photo' then 12 else 3 end) then
    raise exception 'luxa-media-count' using errcode = 'P0001';
  end if;
  if (select coalesce(sum((o.metadata ->> 'size')::bigint), 0) from storage.objects as o
      where o.bucket_id = 'pages') >= 600000000 then
    raise exception 'luxa-media-full' using errcode = 'P0001';
  end if;
  insert into public.page_media (path, user_id, kind, skill, amount, division)
    values (of_path, me, of_kind, of_skill, (mine.marks ->> of_skill)::numeric,
      case when of_skill not in ('musculation', 'squat', 'bench', 'deadlift',
        'fiveKm', 'tenKm', 'halfMarathon', 'marathon') then mine.division end);
  return of_path;
end;
$$;
revoke all on function public.add_page_media(text, text)
  from public, anon, authenticated, service_role;
grant execute on function public.add_page_media(text, text) to authenticated;

-- ---- Fichiers ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('pages', 'pages', false, 52428800,
  array['image/jpeg', 'video/mp4', 'video/quicktime']);

-- La réponse ne dit que si un fichier est montré, jamais à qui il est.
create function public.is_page_file_shown(of_path text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.shown_page_media() as s where s.path = of_path)
$$;
revoke all on function public.is_page_file_shown(text)
  from public, anon, authenticated, service_role;
grant execute on function public.is_page_file_shown(text) to anon, authenticated;

create policy "Pages : envoi d'un fichier réservé"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'pages' and exists (
    select 1 from public.page_media as m
    where m.path = name and m.user_id = (select auth.uid())));
create policy "Pages : lecture par leur propriétaire"
  on storage.objects for select to authenticated
  using (bucket_id = 'pages' and exists (
    select 1 from public.page_media as m
    where m.path = name and m.user_id = (select auth.uid())));
create policy "Pages : lecture de ce qu'une page montre"
  on storage.objects for select to anon, authenticated
  using (bucket_id = 'pages' and public.is_page_file_shown(name));
create policy "Pages : effacement par leur propriétaire"
  on storage.objects for delete to authenticated
  using (bucket_id = 'pages' and exists (
    select 1 from public.page_media as m
    where m.path = name and m.user_id = (select auth.uid())));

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
  delete from public.page_media where user_id = me;
  delete from public.ranking_proofs where user_id = me;
  delete from public.ranking_results where user_id = me;
  delete from public.ranking_choices where user_id = me;
  delete from public.ranking_performances where user_id = me;
end;
$$;

commit;
