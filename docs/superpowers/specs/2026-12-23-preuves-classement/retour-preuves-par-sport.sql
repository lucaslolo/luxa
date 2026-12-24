-- Retire les preuves demandées selon le sport (20261224140000_proofs_by_sport.sql). À lancer
-- seulement après avoir remis en ligne une version du site d'avant ce changement.
-- ATTENTION : efface les envois et décisions de musculation, et ce qui attend sans fichier
-- (liens Strava, temps officiels HYROX).
begin;
set local lock_timeout = '5s';

delete from public.ranking_proofs where skill = 'musculation' or details is not null;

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
      then r.marks
      else coalesce((
        select pg_catalog.jsonb_object_agg(p.skill, p.amount)
        from public.ranking_proofs as p
        where p.user_id = r.user_id and p.status = 'approved'
          -- Validé en Open, un temps ne vaut pas en Pro, ni pour une course en duo.
          and (p.division is null or p.division = r.division)
      ), '{}') end
  from public.declared_records() as r
$$;

drop function public.member_board(text, text, text);
create function public.member_board(
  of_skill text, of_category text default null, of_division text default null
)
returns table (
  place bigint, pseudonym text, is_me boolean, load_kg numeric, seconds integer, page_id uuid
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
      case when of_skill not in ('squat', 'bench', 'deadlift')
        then (r.marks ->> of_skill)::numeric end as time
    from public.podium_records() as r
    where (of_category is null or r.sex = of_category)
      -- Les courses à pied et la force n'ont pas de division.
      and (of_division is null or r.division = of_division
        or of_skill in ('total', 'squat', 'bench', 'deadlift',
          'fiveKm', 'tenKm', 'halfMarathon', 'marathon'))
  ),
  board as (
    select pg_catalog.rank() over (order by s.load desc, s.time) as place, s.pseudonym,
      coalesce(s.user_id = (select auth.uid()), false) as is_me, s.load, s.time, s.page_id
    from scores as s
    where s.load is not null or s.time is not null
  )
  select b.place, b.pseudonym, b.is_me, b.load, b.time::integer, b.page_id
  from board as b
  where b.place <= 50 or b.is_me
  order by b.place, lower(b.pseudonym)
$$;
revoke all on function public.member_board(text, text, text) from public, anon, authenticated, service_role;
grant execute on function public.member_board(text, text, text) to authenticated, anon;

create or replace function public.my_proofs()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select pg_catalog.jsonb_build_object(
    'is_admin', public.is_admin(),
    'marks', (select r.marks from public.declared_records() as r
      where r.user_id = (select auth.uid())),
    'division', (select r.division from public.declared_records() as r
      where r.user_id = (select auth.uid())),
    'proofs', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
        'skill', p.skill, 'status', p.status, 'amount', p.amount,
        'division', p.division, 'reason', p.reason) order by p.sent_at, p.skill)
      from public.ranking_proofs as p where p.user_id = (select auth.uid())
    ), '[]'))
$$;

drop function public.submit_proof(text, text[], text[], jsonb);
create function public.submit_proof(of_path text, of_skills text[])
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  mine record;
  one text;
  value numeric;
  of_division text;
begin
  if me is null then
    raise exception 'Connexion requise' using errcode = '42501';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('luxa-ranking:' || me::text, 0));
  if not pg_catalog.starts_with(of_path, me::text || '/') or not exists (
    select 1 from storage.objects as o where o.bucket_id = 'preuves' and o.name = of_path
  ) or exists (select 1 from public.ranking_proofs as p where p.path = of_path) then
    raise exception 'luxa-proof-file' using errcode = 'P0001';
  end if;
  select r.marks, r.division into mine
    from public.declared_records() as r where r.user_id = me;
  if not found or coalesce(pg_catalog.cardinality(of_skills), 0) = 0 then
    raise exception 'luxa-proof-record' using errcode = 'P0001';
  end if;
  for one in select distinct s.name from pg_catalog.unnest(of_skills) as s (name) loop
    value := (mine.marks ->> one)::numeric;
    of_division := case when one not in ('squat', 'bench', 'deadlift',
      'fiveKm', 'tenKm', 'halfMarathon', 'marathon') then mine.division end;
    if value is null or exists (
      select 1 from public.ranking_proofs as p
      where p.user_id = me and p.skill = one and p.status = 'approved'
        and p.division is not distinct from of_division
        and case when one in ('squat', 'bench', 'deadlift')
          then p.amount >= value else p.amount <= value end
    ) then
      raise exception 'luxa-proof-record' using errcode = 'P0001';
    end if;
    delete from public.ranking_proofs as p
      where p.user_id = me and p.skill = one and p.status <> 'approved';
    insert into public.ranking_proofs (user_id, skill, amount, division, path)
      values (me, one, value, of_division, of_path);
  end loop;
end;
$$;
revoke all on function public.submit_proof(text, text[]) from public, anon, authenticated, service_role;
grant execute on function public.submit_proof(text, text[]) to authenticated;

drop function public.proof_queue();
create function public.proof_queue()
returns table (
  path text, pseudonym text, sex text, division text, skill text, amount numeric,
  previous numeric, sent_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select p.path, r.pseudonym, r.sex, p.division, p.skill, p.amount, a.amount, p.sent_at
  from public.ranking_proofs as p
  join public.declared_records() as r on r.user_id = p.user_id
  left join public.ranking_proofs as a
    on a.user_id = p.user_id and a.skill = p.skill and a.status = 'approved'
  where p.status = 'pending' and public.is_admin()
  order by p.sent_at, p.path, p.skill
$$;
revoke all on function public.proof_queue() from public, anon, authenticated, service_role;
grant execute on function public.proof_queue() to authenticated;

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
      decided_at = now()
    where p.path = of_path and p.skill = any (of_skills) and p.status = 'pending';
  get diagnostics decided = row_count;
  return decided;
end;
$$;

create or replace function public.can_send_proof()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.podium_members as m where m.user_id = (select auth.uid()))
    and coalesce(sum((o.metadata ->> 'size')::bigint), 0) < 900000000
    and count(*) filter (
      where pg_catalog.starts_with(o.name, (select auth.uid())::text || '/')) < 8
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
      select 1 from public.ranking_proofs as p where p.path = o.name and p.status = 'pending')
    and (pg_catalog.starts_with(o.name, (select auth.uid())::text || '/')
      or (public.is_admin() and (o.created_at < now() - interval '1 hour' or exists (
        select 1 from public.ranking_proofs as p where p.path = o.name))))
$$;

drop function public.provable_records(uuid);
drop function public.muscle_level(uuid);
alter table public.ranking_proofs drop column more, drop column details;

commit;
