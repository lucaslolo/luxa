-- =============================================================================
-- LUXA FIT : trois photos par page, de face, de dos et de côté
--
--   - page_photos.pose : ce que montre la photo. La page n'en montre qu'une par pose, la
--     dernière dont le fichier est arrivé : un envoi raté laisse la précédente en place.
--   - add_page_photo demande la pose. Le site en ligne n'appelle pas encore l'ancienne.
--
-- La table est vide à l'installation : aucune donnée n'est modifiée.
--
-- Demande 20261224213000_page_photos.sql. Conception, tests et retour en arrière :
-- docs/superpowers/specs/2026-12-24-photos-page/
-- =============================================================================
begin;

-- Ne pas attendre indéfiniment une lecture en cours.
set local lock_timeout = '5s';

alter table public.page_photos
  add column pose text not null check (pose in ('face', 'dos', 'cote'));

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
    -- { "face": fichier, "dos": …, "cote": … } : seules les poses qui ont une photo.
    'photos', coalesce((
      select pg_catalog.jsonb_object_agg(s.pose, s.path)
      from (
        select distinct on (i.pose) i.pose, i.path
        from public.page_photos as i
        join storage.objects as o on o.bucket_id = 'pages' and o.name = i.path
        where i.user_id = r.user_id
        order by i.pose, i.added_at desc, i.path
      ) as s
    ), '{}')
  )
  from public.podium_records() as r
  join public.profiles as p on p.id = r.user_id
  left join public.member_pages as m on m.user_id = r.user_id
  where r.page_id = of_page
$$;

-- Réserve une place et renvoie le nom du fichier à envoyer. Deux par pose au plus, le temps
-- d'un remplacement ; 300 Mo pour toutes les pages.
drop function public.add_page_photo();
create function public.add_page_photo(of_pose text)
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
  if (select count(*) from public.page_photos as p
      where p.user_id = me and p.pose = of_pose) >= 2 then
    raise exception 'luxa-photo-count' using errcode = 'P0001';
  end if;
  if (select coalesce(sum((o.metadata ->> 'size')::bigint), 0) from storage.objects as o
      where o.bucket_id = 'pages') >= 300000000 then
    raise exception 'luxa-photo-full' using errcode = 'P0001';
  end if;
  insert into public.page_photos (path, user_id, pose) values (of_path, me, of_pose);
  return of_path;
end;
$$;
revoke all on function public.add_page_photo(text)
  from public, anon, authenticated, service_role;
grant execute on function public.add_page_photo(text) to authenticated;

commit;
