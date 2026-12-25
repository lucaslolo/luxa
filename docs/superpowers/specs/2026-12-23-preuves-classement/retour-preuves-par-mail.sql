-- Retour en arrière de 20261225010000_proofs_by_mail.sql : l'envoi de fichiers revient.
-- À lancer avec l'ancienne version du site, après avoir décidé des envois par e-mail en
-- attente (l'ancien site les afficherait sans fichier).
begin;
set local lock_timeout = '5s';

create or replace function public.my_proofs()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select pg_catalog.jsonb_build_object(
    'is_admin', public.is_admin(),
    'marks', (select r.marks from public.provable_records((select auth.uid())) as r),
    'division', (select r.division from public.provable_records((select auth.uid())) as r),
    'proofs', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
        'skill', p.skill, 'status', p.status, 'amount', p.amount,
        'division', p.division, 'reason', p.reason) order by p.sent_at, p.skill)
      from public.ranking_proofs as p where p.user_id = (select auth.uid())
    ), '[]'))
$$;

create or replace function public.submit_proof(
  of_path text, of_skills text[], of_more text[] default '{}', of_details jsonb default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  mine record;
  sport text;
  one text;
  value numeric;
  of_division text;
  of_files text[] := array[of_path] || coalesce(of_more, '{}');
  -- Type attendu de chaque fichier ; null : aucun fichier.
  of_type text;
  kept jsonb;
begin
  if me is null then
    raise exception 'Connexion requise' using errcode = '42501';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('luxa-ranking:' || me::text, 0));

  select r.marks, r.division into mine from public.provable_records(me) as r;
  select case when count(distinct g.sport) = 1 then min(g.sport) end into sport
    from (select case
        when s.name = 'musculation' then 'musculation'
        when s.name in ('squat', 'bench', 'deadlift') then 'strength'
        when s.name in ('fiveKm', 'tenKm', 'halfMarathon', 'marathon') then 'running'
        else 'hyrox' end as sport
      from pg_catalog.unnest(of_skills) as s (name)) as g;
  if mine.marks is null or sport is null then
    raise exception 'luxa-proof-record' using errcode = 'P0001';
  end if;

  -- Seuls les champs attendus sont gardés.
  if sport = 'hyrox' then
    kept := pg_catalog.jsonb_build_object(
      'first_name', pg_catalog.btrim(of_details ->> 'first_name'),
      'last_name', pg_catalog.btrim(of_details ->> 'last_name'),
      'place', pg_catalog.btrim(of_details ->> 'place'),
      'date', of_details ->> 'date');
    if (kept ->> 'date') !~ '^\d{4}-\d{2}-\d{2}$' or exists (
      select 1 from pg_catalog.jsonb_each_text(kept) as k (name, content)
      where k.content is null or pg_catalog.char_length(k.content) not between 1 and 100
    ) then
      raise exception 'luxa-proof-details' using errcode = 'P0001';
    end if;
    begin
      -- Première course HYROX : 2017. Un jour d'avance pour les autres fuseaux horaires.
      if (kept ->> 'date')::date not between date '2017-01-01' and current_date + 1 then
        raise exception 'luxa-proof-details' using errcode = 'P0001';
      end if;
    exception when datetime_field_overflow then
      raise exception 'luxa-proof-details' using errcode = 'P0001';
    end;
  elsif sport = 'running' and of_details ? 'link' then
    if coalesce(of_details ->> 'link', '')
      !~ '^https://((www\.)?strava\.com/activities/\d{1,20}|strava\.app\.link/[A-Za-z0-9]{1,40})$'
    then
      raise exception 'luxa-proof-details' using errcode = 'P0001';
    end if;
    kept := pg_catalog.jsonb_build_object('link', of_details ->> 'link');
  else
    of_type := case when sport = 'strength' then 'video/%' else 'image/%' end;
  end if;

  if of_path is null or pg_catalog.cardinality(of_files) > (case
      when of_type = 'image/%' then 4 else 1 end)
    or exists (
      select 1 from pg_catalog.unnest(of_files) as f (name)
      where f.name is null or not pg_catalog.starts_with(f.name, me::text || '/')
        or exists (select 1 from public.ranking_proofs as p
          where p.path = f.name or f.name = any (p.more))
        or (of_type is not null and not exists (
          select 1 from storage.objects as o
          where o.bucket_id = 'preuves' and o.name = f.name
            and o.metadata ->> 'mimetype' like of_type))
    ) then
    raise exception 'luxa-proof-file' using errcode = 'P0001';
  end if;

  for one in select distinct s.name from pg_catalog.unnest(of_skills) as s (name) loop
    value := (mine.marks ->> one)::numeric;
    of_division := case when sport = 'hyrox' then mine.division end;
    if value is null or exists (
      select 1 from public.ranking_proofs as p
      where p.user_id = me and p.skill = one and p.status = 'approved'
        and p.division is not distinct from of_division
        and case when sport in ('strength', 'musculation')
          then p.amount >= value else p.amount <= value end
    ) then
      raise exception 'luxa-proof-record' using errcode = 'P0001';
    end if;
    delete from public.ranking_proofs as p
      where p.user_id = me and p.skill = one and p.status <> 'approved';
    insert into public.ranking_proofs (user_id, skill, amount, division, path, more, details)
      values (me, one, value, of_division, of_path, coalesce(of_more, '{}'), kept);
  end loop;
end;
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
    and count(*) filter (where o.bucket_id = 'preuves'
      and pg_catalog.starts_with(o.name, (select auth.uid())::text || '/')) < 12
  from storage.objects as o
  where o.bucket_id in ('preuves', 'pages')
$$;

commit;
