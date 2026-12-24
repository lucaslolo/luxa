-- =============================================================================
-- LUXA FIT : preuves demandées selon le sport, et classement Musculation
--
--   - Musculation : une à quatre photos ; SBD : une vidéo ; course à pied : une à
--     quatre photos ou un lien Strava ; HYROX : pas de fichier, mais de quoi retrouver
--     le temps officiel (nom, prénom, lieu, date).
--   - ranking_proofs.more : les photos qui suivent la première.
--   - ranking_proofs.details : le lien, ou de quoi retrouver le temps officiel. Effacé
--     dès la décision, comme les fichiers.
--   - Le rang Musculation entre au classement une fois validé (1 = Bronze, 7 = Ultime),
--     jamais les notes dont il vient.
--   - Un fichier ne peut être envoyé qu'à partir de 18 ans, comme le classement.
--
-- Aucune ligne existante n'est modifiée. Les droits des fonctions restent les mêmes.
--
-- Demande 20261223230000_ranking_proofs.sql et 20261223231000_muscle_rank.sql.
-- Conception, tests et retour en arrière :
-- docs/superpowers/specs/2026-12-23-preuves-classement/
-- =============================================================================
begin;

-- Ne pas attendre indéfiniment une lecture en cours.
set local lock_timeout = '5s';

alter table public.ranking_proofs
  add column more text[] not null default '{}' check (pg_catalog.cardinality(more) <= 3),
  add column details jsonb check (pg_catalog.octet_length(details::text) <= 2000);

-- ---- Records -------------------------------------------------------------------
create function public.muscle_level(of_user uuid)
returns integer
language sql
stable
set search_path = ''
as $$
  select pg_catalog.array_position(
    array['bronze', 'argent', 'or', 'elite', 'champion', 'chad', 'ultime'],
    public.muscle_rank(l.data))
  from public.training_log as l where l.user_id = of_user
$$;
revoke all on function public.muscle_level(uuid) from public, anon, authenticated, service_role;

-- Ce qu'un membre peut prouver : ses records déclarés, et son rang Musculation.
create function public.provable_records(of_user uuid)
returns table (marks jsonb, division text)
language sql
stable
set search_path = ''
as $$
  select r.marks || pg_catalog.jsonb_strip_nulls(pg_catalog.jsonb_build_object(
    'musculation', public.muscle_level(r.user_id))), r.division
  from public.declared_records() as r where r.user_id = of_user
$$;
revoke all on function public.provable_records(uuid)
  from public, anon, authenticated, service_role;

-- L'administrateur entre sans preuve ; son rang Musculation, seulement s'il a choisi de
-- le montrer sur sa page.
create or replace function public.podium_records()
returns table (
  user_id uuid, page_id uuid, pseudonym text, sex text, age integer, division text, marks jsonb
)
language sql
stable
set search_path = ''
as $$
  select r.user_id, r.page_id, r.pseudonym, r.sex, r.age, r.division,
    case when exists (select 1 from public.admins as a where a.user_id = r.user_id)
      then r.marks || case when exists (
          select 1 from public.member_pages as m
          where m.user_id = r.user_id and m.show_muscle_rank)
        then pg_catalog.jsonb_strip_nulls(pg_catalog.jsonb_build_object(
          'musculation', public.muscle_level(r.user_id)))
        else '{}' end
      else coalesce((
        select pg_catalog.jsonb_object_agg(p.skill, p.amount)
        from public.ranking_proofs as p
        where p.user_id = r.user_id and p.status = 'approved'
          -- Validé en Open, un temps ne vaut pas en Pro, ni pour une course en duo.
          and (p.division is null or p.division = r.division)
      ), '{}') end
  from public.declared_records() as r
$$;

-- Une colonne de plus : « level », le rang Musculation. Les pages ouvertes avant la mise
-- à jour l'ignorent.
drop function public.member_board(text, text, text);
create function public.member_board(
  of_skill text, of_category text default null, of_division text default null
)
returns table (
  place bigint, pseudonym text, is_me boolean, load_kg numeric, seconds integer, page_id uuid,
  level integer
)
language sql
stable
security definer
set search_path = ''
as $$
  with scores as (
    select r.user_id, r.page_id, r.pseudonym,
      case
        when of_skill = 'total' then (r.marks ->> 'squat')::numeric
          + (r.marks ->> 'bench')::numeric + (r.marks ->> 'deadlift')::numeric
        when of_skill in ('squat', 'bench', 'deadlift') then (r.marks ->> of_skill)::numeric
      end as load,
      case when of_skill not in ('squat', 'bench', 'deadlift', 'musculation')
        then (r.marks ->> of_skill)::numeric end as time,
      case when of_skill = 'musculation' then (r.marks ->> of_skill)::numeric end as level
    from public.podium_records() as r
    where (of_category is null or r.sex = of_category)
      -- La musculation, les courses à pied et la force n'ont pas de division.
      and (of_division is null or r.division = of_division
        or of_skill in ('total', 'squat', 'bench', 'deadlift', 'musculation',
          'fiveKm', 'tenKm', 'halfMarathon', 'marathon'))
  ),
  board as (
    select pg_catalog.rank() over (order by s.load desc, s.time, s.level desc) as place,
      s.pseudonym, coalesce(s.user_id = (select auth.uid()), false) as is_me,
      s.load, s.time, s.level, s.page_id
    from scores as s
    where s.load is not null or s.time is not null or s.level is not null
  )
  select b.place, b.pseudonym, b.is_me, b.load, b.time::integer, b.page_id, b.level::integer
  from board as b
  where b.place <= 50 or b.is_me
  order by b.place, lower(b.pseudonym)
$$;
revoke all on function public.member_board(text, text, text)
  from public, anon, authenticated, service_role;
grant execute on function public.member_board(text, text, text) to authenticated, anon;

-- ---- Membre --------------------------------------------------------------------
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

-- Un envoi, un seul sport, une ou plusieurs performances. of_path désigne l'envoi : le
-- premier fichier, ou, sans fichier, une adresse libre du dossier du membre. Une page
-- ouverte avant la mise à jour n'envoie que les deux premiers paramètres.
drop function public.submit_proof(text, text[]);
create function public.submit_proof(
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
revoke all on function public.submit_proof(text, text[], text[], jsonb)
  from public, anon, authenticated, service_role;
grant execute on function public.submit_proof(text, text[], text[], jsonb) to authenticated;

-- ---- Administrateur ------------------------------------------------------------
drop function public.proof_queue();
create function public.proof_queue()
returns table (
  path text, pseudonym text, sex text, division text, skill text, amount numeric,
  previous numeric, sent_at timestamptz, more text[], details jsonb
)
language sql
stable
security definer
set search_path = ''
as $$
  select p.path, r.pseudonym, r.sex, p.division, p.skill, p.amount, a.amount, p.sent_at,
    p.more, p.details
  from public.ranking_proofs as p
  join public.declared_records() as r on r.user_id = p.user_id
  left join public.ranking_proofs as a
    on a.user_id = p.user_id and a.skill = p.skill and a.status = 'approved'
  where p.status = 'pending' and public.is_admin()
  order by p.sent_at, p.path, p.skill
$$;
revoke all on function public.proof_queue() from public, anon, authenticated, service_role;
grant execute on function public.proof_queue() to authenticated;

-- Le nom, le lieu, la date et le lien ne servent plus une fois la décision prise.
create or replace function public.decide_proof(
  of_path text, of_skills text[], is_approved boolean, of_reason text default null
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  decided integer;
begin
  if not public.is_admin() or is_approved is null then
    raise exception 'Réservé à l''administrateur' using errcode = '42501';
  end if;
  delete from public.ranking_proofs as old
    using public.ranking_proofs as p
    where is_approved and p.path = of_path and p.skill = any (of_skills) and p.status = 'pending'
      and old.user_id = p.user_id and old.skill = p.skill and old.status = 'approved';
  update public.ranking_proofs as p
    set status = case when is_approved then 'approved' else 'refused' end,
      reason = case when not is_approved then nullif(pg_catalog.btrim(of_reason), '') end,
      decided_at = now(),
      details = null
    where p.path = of_path and p.skill = any (of_skills) and p.status = 'pending';
  get diagnostics decided = row_count;
  return decided;
end;
$$;

-- ---- Fichiers ------------------------------------------------------------------
-- Il faut un record à prouver, donc 18 ans. Au plus 12 fichiers par membre (plusieurs
-- photos par envoi) et 900 Mo en tout : l'offre gratuite s'arrête à 1 Go.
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

create or replace function public.unused_proofs()
returns setof text
language sql
stable
security definer
set search_path = ''
as $$
  select o.name from storage.objects as o
  where o.bucket_id = 'preuves'
    and not exists (
      select 1 from public.ranking_proofs as p
      where p.status = 'pending' and (p.path = o.name or o.name = any (p.more)))
    and (pg_catalog.starts_with(o.name, (select auth.uid())::text || '/')
      or (public.is_admin() and (o.created_at < now() - interval '1 hour' or exists (
        select 1 from public.ranking_proofs as p
        where p.path = o.name or o.name = any (p.more)))))
$$;

commit;
