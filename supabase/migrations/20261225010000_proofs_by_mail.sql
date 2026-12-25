-- =============================================================================
-- LUXA FIT : photos et vidéos de preuve par e-mail, plus dans la base
--
--   - submit_proof n'enregistre plus aucun fichier. Musculation, SBD et course à pied :
--     « mail », le membre envoie sa preuve par e-mail avec le numéro de l'envoi. Le lien
--     Strava et la course officielle HYROX ne changent pas.
--   - my_proofs donne ce numéro au membre tant que l'envoi attend une décision.
--   - can_send_proof refuse tout : plus aucun fichier n'entre dans l'espace « preuves ».
--     L'espace, la lecture et l'effacement restent en place.
--
-- Aucune ligne ni aucun fichier n'est modifié. Les droits des fonctions restent les mêmes.
-- Demande 20261224140000_proofs_by_sport.sql et 20261224213000_page_photos.sql.
-- Conception, test et retour en arrière :
-- docs/superpowers/specs/2026-12-23-preuves-classement/
-- =============================================================================
begin;

-- Ne pas attendre indéfiniment une lecture en cours.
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
        'division', p.division, 'reason', p.reason,
        -- Numéro de l'e-mail que le membre doit envoyer.
        'reference', case when p.status = 'pending' and p.details ? 'mail'
          then pg_catalog.upper(pg_catalog.substr(p.path, 38, 8)) end) order by p.sent_at, p.skill)
      from public.ranking_proofs as p where p.user_id = (select auth.uid())
    ), '[]'))
$$;

-- of_path : « membre/envoi », deux identifiants. of_more ne sert plus ; une page ouverte
-- avant la mise à jour l'envoie encore, vide.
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
  elsif sport <> 'hyrox' and of_details ->> 'mail' = 'true' then
    kept := '{"mail": true}';
  else
    raise exception 'luxa-proof-details' using errcode = 'P0001';
  end if;

  -- « membre/envoi », deux identifiants : le début du second est le numéro de l'e-mail.
  if of_path is null or pg_catalog.cardinality(of_more) > 0
    or not pg_catalog.starts_with(of_path, me::text || '/')
    or pg_catalog.substr(of_path, 38)
      !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    or exists (select 1 from public.ranking_proofs as p where p.path = of_path)
  then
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
    insert into public.ranking_proofs (user_id, skill, amount, division, path, details)
      values (me, one, value, of_division, of_path, kept);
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
  select false
$$;

commit;
