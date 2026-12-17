-- =============================================================================
-- LUXA FIT : BROUILLON, NE PAS EXÉCUTER EN PRODUCTION SANS ACCORD
--
-- Une ligne par séance, par record et par mesure physiologique. Aucune table
-- existante n'est modifiée : training_log reste complet, et revenir en arrière
-- consiste à supprimer les trois tables (retour-arriere.sql).
--
-- Chaque ligne copiée garde la séance d'origine, telle quelle, dans « data » :
-- les colonnes servent aux analyses, « data » garantit qu'aucun champ n'est perdu.
-- =============================================================================
begin;

-- Une seule exécution à la fois, sans attendre indéfiniment un verrou.
set local lock_timeout = '5s';

-- -----------------------------------------------------------------------------
-- Tables
-- -----------------------------------------------------------------------------
create table public.training_sessions (
  user_id uuid not null references auth.users (id) on delete cascade,
  -- programme|plan|semaine|jour : la même séance sur tous les appareils.
  id text not null check (char_length(id) between 1 and 300),
  program text not null check (
    program in ('physique', 'sbd', 'running', 'hyrox', 'hybrid', 'nutrition', 'mentalite')
  ),
  plan text not null check (char_length(plan) between 1 and 80),
  week smallint not null check (week between 0 and 60),
  day smallint not null check (day between 0 and 14),
  title text not null check (char_length(title) between 1 and 160),
  status text not null check (status in ('reussie', 'partielle', 'ratee', 'absente')),
  performed_at timestamptz not null,
  started_at timestamptz,
  rpe smallint check (rpe between 1 and 10),
  legacy_feel text check (legacy_feel in ('facile', 'prevu', 'dur', 'trop-dur')),
  pain boolean not null default false,
  duration_seconds integer check (duration_seconds between 1 and 86400),
  distance_km numeric(6, 2) check (distance_km > 0 and distance_km <= 200),
  hr_avg smallint check (hr_avg between 30 and 240),
  hr_max smallint check (hr_max between 30 and 240),
  hr_zone_seconds integer[] check (cardinality(hr_zone_seconds) = 5),
  measure_source text check (measure_source in ('mesure', 'estimation')),
  data jsonb not null check (jsonb_typeof(data) = 'object'),
  -- Nombre de versions : chaque correction ou annulation l'augmente de 1.
  revision integer not null default 0 check (revision >= 0),
  -- Séance annulée : marquée et non supprimée, pour que les autres appareils
  -- l'apprennent.
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);
-- Historique d'un membre, et ce qui a changé depuis la dernière synchronisation.
create index training_sessions_performed_idx on public.training_sessions (user_id, performed_at desc);
create index training_sessions_updated_idx on public.training_sessions (user_id, updated_at);

create table public.athlete_records (
  user_id uuid not null references auth.users (id) on delete cascade,
  id text not null check (char_length(id) between 1 and 300),
  record_key text not null check (
    record_key in ('bench', 'squat', 'deadlift', 'fiveKm', 'tenKm', 'halfMarathon', 'marathon', 'hyrox', 'runTest')
  ),
  -- kg, secondes ou mètres selon record_key ; null : performance effacée.
  value numeric(8, 2) check (value > 0),
  previous numeric(8, 2) check (previous > 0),
  performed_on date not null,
  recorded_at timestamptz not null,
  source text not null check (source in ('saisie', 'seance')),
  -- Sans clé étrangère : le record peut arriver avant sa séance, et il reste si
  -- elle est annulée.
  session_id text check (char_length(session_id) between 1 and 300),
  created_at timestamptz not null default now(),
  primary key (user_id, id)
);
create index athlete_records_key_idx on public.athlete_records (user_id, record_key, recorded_at desc);

create table public.physiology_measures (
  user_id uuid not null references auth.users (id) on delete cascade,
  id text not null check (char_length(id) between 1 and 300),
  kind text not null check (kind in ('sv1', 'sv2', 'vma', 'lactate', 'tempo', 'fcmax', 'fcrepos')),
  -- Une allure est en secondes par km.
  value numeric(7, 2) not null check (value > 0),
  unit text not null check (unit in ('bpm', 'km/h', 'min/km', 'W')),
  measured_on date not null,
  source text not null check (source in ('test', 'laboratoire', 'montre', 'estimation')),
  recorded_at timestamptz not null,
  -- Mesure retirée par le membre (saisie erronée).
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  primary key (user_id, id)
);
create index physiology_measures_kind_idx on public.physiology_measures (user_id, kind, measured_on desc);

-- -----------------------------------------------------------------------------
-- Modifications concurrentes : une version plus ancienne, ou de même rang mais
-- différente, ne remplace jamais celle du compte. La ligne gardée est renvoyée
-- à l'appareil, qui voit l'écart, fusionne et renvoie la révision suivante.
-- -----------------------------------------------------------------------------
create function public.keep_newest_session()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.revision <= old.revision then
    return old;
  end if;
  new.created_at = old.created_at;
  new.updated_at = now();
  return new;
end;
$$;
revoke execute on function public.keep_newest_session() from public, anon, authenticated;

create trigger training_sessions_keep_newest
  before update on public.training_sessions
  for each row execute function public.keep_newest_session();

-- -----------------------------------------------------------------------------
-- Sécurité : chaque membre ne voit et ne modifie que ses propres lignes.
-- -----------------------------------------------------------------------------
alter table public.training_sessions enable row level security;
alter table public.athlete_records enable row level security;
alter table public.physiology_measures enable row level security;

create policy "Séances : lecture par son propriétaire" on public.training_sessions
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "Séances : création par son propriétaire" on public.training_sessions
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "Séances : modification par son propriétaire" on public.training_sessions
  for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "Séances : suppression par son propriétaire" on public.training_sessions
  for delete to authenticated using ((select auth.uid()) = user_id);

-- Un record ne se modifie pas : il s'ajoute, ou s'efface avec toutes les données.
create policy "Records : lecture par son propriétaire" on public.athlete_records
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "Records : création par son propriétaire" on public.athlete_records
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "Records : suppression par son propriétaire" on public.athlete_records
  for delete to authenticated using ((select auth.uid()) = user_id);

create policy "Mesures : lecture par son propriétaire" on public.physiology_measures
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "Mesures : création par son propriétaire" on public.physiology_measures
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "Mesures : modification par son propriétaire" on public.physiology_measures
  for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "Mesures : suppression par son propriétaire" on public.physiology_measures
  for delete to authenticated using ((select auth.uid()) = user_id);

-- Supabase peut accorder tous les droits sur une nouvelle table : on repart de
-- zéro (dont TRUNCATE, que le RLS ne filtre pas).
revoke all on public.training_sessions, public.athlete_records, public.physiology_measures
  from public, anon, authenticated;
grant select, insert, update, delete on public.training_sessions to authenticated;
grant select, insert, delete on public.athlete_records to authenticated;
grant select, insert, delete on public.physiology_measures to authenticated;
-- Une mesure se retire, mais sa valeur ne se réécrit pas.
grant update (deleted_at) on public.physiology_measures to authenticated;

-- -----------------------------------------------------------------------------
-- Copie du journal. Rejouable : une ligne déjà copiée n'est pas touchée. Une
-- valeur facultative impossible devient null dans sa colonne et reste dans
-- « data ». Une séance inexploitable (sans date, sans exercice…) n'est pas
-- copiée : elle reste dans training_log et verification.sql la compte.
-- -----------------------------------------------------------------------------
create function pg_temp.num(value jsonb, low numeric, high numeric, whole boolean default true)
returns numeric language sql immutable as $$
  select case when jsonb_typeof(value) = 'number'
    and (value #>> '{}')::numeric between low and high
    and (not whole or (value #>> '{}')::numeric % 1 = 0)
    then (value #>> '{}')::numeric end
$$;
create function pg_temp.ts(value text) returns timestamptz language sql stable as $$
  select case when pg_input_is_valid(value, 'timestamptz') then value::timestamptz end
$$;

with raw as (
  select l.user_id, s.value as data,
    s.value ->> 'program' as program, s.value ->> 'plan' as plan, s.value ->> 'title' as title,
    pg_temp.num(s.value -> 'week', 0, 60) as week,
    pg_temp.num(s.value -> 'day', 0, 14) as day,
    pg_temp.ts(s.value ->> 'date') as performed_at,
    coalesce(pg_temp.num(s.value -> 'rev', 0, 9999), 0) as revision,
    s.value -> 'measures' as m
  from public.training_log l
  cross join lateral jsonb_array_elements(
    case when jsonb_typeof(l.data -> 'sessions') = 'array' then l.data -> 'sessions' else '[]'::jsonb end
  ) s
  where jsonb_typeof(s.value) = 'object'
),
valid as (
  select raw.*, i.total, i.done, i.performed
  from raw
  cross join lateral (
    select count(*) as total,
      count(*) filter (where e.value -> 'done' = 'true'::jsonb) as done,
      coalesce(bool_or(e.value -> 'done' = 'true'::jsonb
        or (jsonb_typeof(e.value -> 'actual') = 'object' and e.value -> 'actual' <> '{}'::jsonb)), false) as performed
    from jsonb_array_elements(
      case when jsonb_typeof(raw.data -> 'items') = 'array' then raw.data -> 'items' else '[]'::jsonb end
    ) e
  ) i
  where i.total > 0 and week is not null and day is not null and performed_at is not null
    and program in ('physique', 'sbd', 'running', 'hyrox', 'hybrid', 'nutrition', 'mentalite')
    and char_length(plan) between 1 and 80 and char_length(title) between 1 and 160
)
insert into public.training_sessions (
  user_id, id, program, plan, week, day, title, status, performed_at, started_at, rpe, legacy_feel, pain,
  duration_seconds, distance_km, hr_avg, hr_max, hr_zone_seconds, measure_source, data, revision
)
-- Même règle que le site si une séance est en double : la plus récente gagne.
select distinct on (user_id, program, plan, week, day)
  user_id, concat_ws('|', program, plan, week, day), program, plan, week, day, title,
  case
    when not performed then 'absente'
    when done = total then 'reussie'
    when done >= ceil(total / 2.0) then 'partielle'
    else 'ratee'
  end,
  performed_at, pg_temp.ts(data ->> 'startedAt'), pg_temp.num(data -> 'rpe', 1, 10),
  case when data ->> 'feel' in ('facile', 'prevu', 'dur', 'trop-dur') then data ->> 'feel' end,
  coalesce(data -> 'pain' = 'true'::jsonb, false),
  pg_temp.num(m -> 'seconds', 1, 86400), pg_temp.num(m -> 'distance', 0.01, 200, false),
  pg_temp.num(m -> 'hrAvg', 30, 240), pg_temp.num(m -> 'hrMax', 30, 240),
  case when jsonb_typeof(m -> 'zones') = 'array' and jsonb_array_length(m -> 'zones') = 5
    and not exists (select 1 from jsonb_array_elements(m -> 'zones') z where pg_temp.num(z.value, 0, 86400) is null)
    then array(select (z.value #>> '{}')::integer from jsonb_array_elements(m -> 'zones') with ordinality z (value, n) order by n) end,
  case when m ->> 'source' in ('mesure', 'estimation') then m ->> 'source' end,
  data, revision
from valid
order by user_id, program, plan, week, day, performed_at desc, revision desc
on conflict (user_id, id) do nothing;

insert into public.athlete_records (user_id, id, record_key, value, previous, performed_on, recorded_at, source, session_id)
select l.user_id, r.value ->> 'id', r.value ->> 'key',
  pg_temp.num(r.value -> 'value', 0.01, 86400, false), pg_temp.num(r.value -> 'previous', 0.01, 86400, false),
  (r.value ->> 'on')::date, pg_temp.ts(r.value ->> 'at'),
  case when r.value ->> 'source' = 'seance' then 'seance' else 'saisie' end, r.value ->> 'session'
from public.training_log l
cross join lateral jsonb_array_elements(
  case when jsonb_typeof(l.data -> 'records') = 'array' then l.data -> 'records' else '[]'::jsonb end
) r
where char_length(r.value ->> 'id') between 1 and 300
  and r.value ->> 'key' in ('bench', 'squat', 'deadlift', 'fiveKm', 'tenKm', 'halfMarathon', 'marathon', 'hyrox', 'runTest')
  and pg_input_is_valid(r.value ->> 'on', 'date') and pg_temp.ts(r.value ->> 'at') is not null
on conflict (user_id, id) do nothing;

insert into public.physiology_measures (user_id, id, kind, value, unit, measured_on, source, recorded_at)
select l.user_id, v.value ->> 'id', v.value ->> 'kind', pg_temp.num(v.value -> 'value', 0.01, 1200, false),
  v.value ->> 'unit', (v.value ->> 'on')::date, v.value ->> 'source', pg_temp.ts(v.value ->> 'at')
from public.training_log l
cross join lateral jsonb_array_elements(
  case when jsonb_typeof(l.data -> 'vitals') = 'array' then l.data -> 'vitals' else '[]'::jsonb end
) v
where char_length(v.value ->> 'id') between 1 and 300
  and v.value ->> 'kind' in ('sv1', 'sv2', 'vma', 'lactate', 'tempo', 'fcmax', 'fcrepos')
  and v.value ->> 'unit' in ('bpm', 'km/h', 'min/km', 'W')
  and v.value ->> 'source' in ('test', 'laboratoire', 'montre', 'estimation')
  and pg_temp.num(v.value -> 'value', 0.01, 1200, false) is not null
  and pg_input_is_valid(v.value ->> 'on', 'date') and pg_temp.ts(v.value ->> 'at') is not null
on conflict (user_id, id) do nothing;

drop function pg_temp.num(jsonb, numeric, numeric, boolean);
drop function pg_temp.ts(text);
commit;
