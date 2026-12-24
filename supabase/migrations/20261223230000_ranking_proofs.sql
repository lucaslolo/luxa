-- =============================================================================
-- LUXA FIT : une performance n'entre dans le classement qu'une fois validée
--
--   - ranking_proofs : les performances qu'un membre a envoyées avec une preuve (photo
--     ou vidéo), et la décision de l'administrateur. La charge ou le temps est lu dans
--     « Mes données » par la base, jamais reçu du navigateur.
--   - admins : les comptes qui valident. Reconnus par leur identifiant, jamais par leur
--     nom, que n'importe qui peut recopier. Personne ne peut lire ni remplir cette table
--     depuis le site : la ligne s'ajoute à la main (voir la documentation).
--   - Fichiers : espace privé « preuves » de Supabase Storage, 50 Mo au plus par fichier.
--     Seuls le membre et l'administrateur les lisent. Le site les efface après la décision.
--   - podium_records ne donne plus que les performances validées : le classement et les
--     pages des membres suivent ensemble. Les records de l'administrateur y entrent sans
--     preuve.
--
-- À l'installation, plus aucune performance n'apparaît tant qu'elle n'est pas validée,
-- sauf celles des comptes d'admins. Aucune donnée existante n'est modifiée ni effacée.
--
-- Demande 20261223210000_member_pages.sql. Conception, tests, installation et retour en
-- arrière : docs/superpowers/specs/2026-12-23-preuves-classement/
-- =============================================================================
begin;

-- Ne pas attendre indéfiniment une lecture en cours.
set local lock_timeout = '5s';

create table public.admins (
  user_id uuid primary key references auth.users (id) on delete cascade
);
alter table public.admins enable row level security;
revoke all on public.admins from public, anon, authenticated, service_role;

create function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.admins as a where a.user_id = (select auth.uid()))
$$;
revoke all on function public.is_admin() from public, anon, authenticated, service_role;
grant execute on function public.is_admin() to authenticated;

create table public.ranking_proofs (
  user_id uuid not null references auth.users (id) on delete cascade,
  skill text not null,
  status text not null default 'pending' check (status in ('pending', 'approved', 'refused')),
  amount numeric not null check (amount > 0), -- kg ou secondes, selon skill
  division text, -- HYROX seulement
  path text not null, -- fichier dans l'espace « preuves »
  reason text check (char_length(reason) between 1 and 300),
  sent_at timestamptz not null default now(),
  decided_at timestamptz,
  -- Une performance validée reste visible pendant qu'une meilleure attend.
  primary key (user_id, skill, status)
);
create index ranking_proofs_path on public.ranking_proofs (path);

alter table public.ranking_proofs enable row level security;
create policy "Preuves : lecture par leur propriétaire"
  on public.ranking_proofs for select to authenticated
  using ((select auth.uid()) = user_id);
-- Annuler un envoi, ou retirer une performance du classement. Le reste passe par les
-- fonctions ci-dessous.
create policy "Preuves : retrait par leur propriétaire"
  on public.ranking_proofs for delete to authenticated
  using ((select auth.uid()) = user_id);
revoke all on public.ranking_proofs from public, anon, authenticated, service_role;
grant select, delete on public.ranking_proofs to authenticated;

-- ---- Classement ---------------------------------------------------------------
-- Les records déclarés dans « Mes données », tels que podium_records les donnait.
-- Toujours ouverte à personne.
alter function public.podium_records() rename to declared_records;

-- Même forme, avec les seules performances validées.
create function public.podium_records()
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
revoke all on function public.podium_records() from public, anon, authenticated, service_role;

-- ---- Membre -------------------------------------------------------------------
-- Ce que la page du membre affiche. « marks » : ses records déclarés ; null s'il
-- n'apparaît pas dans le classement.
create function public.my_proofs()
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
revoke all on function public.my_proofs() from public, anon, authenticated, service_role;
grant execute on function public.my_proofs() to authenticated;

-- Un fichier, une ou plusieurs performances. Remplace un envoi en attente ou refusé.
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
revoke all on function public.submit_proof(text, text[])
  from public, anon, authenticated, service_role;
grant execute on function public.submit_proof(text, text[]) to authenticated;

-- ---- Administrateur -----------------------------------------------------------
-- Ce qui attend, du plus ancien au plus récent. Vide pour tous les autres comptes.
-- Un membre qui a quitté le classement n'y est plus.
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

-- Le fichier désigne l'envoi : une preuve remplacée entre-temps n'est pas jugée à la
-- place de celle qui a été regardée. Renvoie le nombre de performances jugées.
create function public.decide_proof(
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
revoke all on function public.decide_proof(text, text[], boolean, text)
  from public, anon, authenticated, service_role;
grant execute on function public.decide_proof(text, text[], boolean, text) to authenticated;

-- ---- Fichiers -----------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('preuves', 'preuves', false, 52428800,
  array['image/jpeg', 'video/mp4', 'video/quicktime', 'video/webm']);

-- Au plus 8 fichiers par membre et 900 Mo en tout : l'offre gratuite s'arrête à 1 Go.
create function public.can_send_proof()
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
revoke all on function public.can_send_proof() from public, anon, authenticated, service_role;
grant execute on function public.can_send_proof() to authenticated;

create policy "Preuves : envoi dans son dossier"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'preuves'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and (select public.can_send_proof()));
create policy "Preuves : lecture par le membre et l'administrateur"
  on storage.objects for select to authenticated
  using (bucket_id = 'preuves'
    and ((storage.foldername(name))[1] = (select auth.uid())::text
      or (select public.is_admin())));
create policy "Preuves : effacement par le membre et l'administrateur"
  on storage.objects for delete to authenticated
  using (bucket_id = 'preuves'
    and ((storage.foldername(name))[1] = (select auth.uid())::text
      or (select public.is_admin())));

-- Fichiers qui n'attendent plus de décision. Seule l'API de Storage peut les effacer :
-- le site le fait avec cette liste. Pour l'administrateur, aussi ceux des autres ; un
-- fichier sans aucune ligne est peut-être en cours d'envoi : on attend une heure.
create function public.unused_proofs()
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
revoke all on function public.unused_proofs() from public, anon, authenticated, service_role;
grant execute on function public.unused_proofs() to authenticated;

-- « Effacer mes données en ligne » efface aussi les preuves.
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

commit;
