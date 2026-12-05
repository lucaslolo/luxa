-- =============================================================================
-- LUXA FIT : schéma initial
-- Comptes utilisateurs (Supabase Auth), profil d'entraînement, performances,
-- historique des performances et temps HYROX.
--
-- À exécuter une fois dans Supabase : SQL Editor > New query > coller > Run
-- (ou `supabase db push` avec la CLI Supabase).
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Fonction utilitaire : met à jour la colonne updated_at à chaque modification.
-- -----------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- -----------------------------------------------------------------------------
-- Profil : une ligne par utilisateur, créée automatiquement à l'inscription.
-- Les champs d'entraînement restent vides tant que l'utilisateur ne les a pas
-- renseignés dans le Dashboard.
-- -----------------------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text check (char_length(display_name) between 1 and 60),
  sex text check (sex in ('homme', 'femme', 'autre')),
  age smallint check (age between 14 and 99),
  weight_kg numeric(5, 1) check (weight_kg between 30 and 300),
  height_cm smallint check (height_cm between 120 and 230),
  goal text check (goal in ('muscle', 'perte-gras', 'force', 'forme', 'sante')),
  experience text check (experience in ('debutant', 'intermediaire', 'avance')),
  days_per_week smallint check (days_per_week between 2 and 6),
  session_minutes smallint check (session_minutes in (30, 45, 60, 75, 90)),
  equipment text check (equipment in ('salle', 'halteres', 'maison')),
  priority_muscle text not null default 'aucun' check (
    priority_muscle in (
      'aucun', 'pectoraux', 'dos', 'epaules', 'bras',
      'quadriceps', 'fessiers-ischios', 'abdos', 'mollets'
    )
  ),
  limitations text[] not null default '{}' check (
    limitations <@ array[
      'genoux', 'lombaires', 'epaules', 'coudes-poignets', 'hanches', 'cardio'
    ]::text[]
  ),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.profiles is
  'Profil d''entraînement : sert à adapter les programmes (âge, objectif, douleurs, matériel).';

create trigger profiles_set_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

-- -----------------------------------------------------------------------------
-- Performances actuelles : 1RM SBD et chronos.
-- -----------------------------------------------------------------------------
create table public.performances (
  user_id uuid primary key references auth.users (id) on delete cascade,
  bench_kg numeric(5, 1) not null check (bench_kg > 0 and bench_kg <= 1000),
  squat_kg numeric(5, 1) not null check (squat_kg > 0 and squat_kg <= 1000),
  deadlift_kg numeric(5, 1) not null check (deadlift_kg > 0 and deadlift_kg <= 1000),
  five_km_seconds integer not null check (five_km_seconds between 1 and 86400),
  ten_km_seconds integer not null check (ten_km_seconds between 1 and 86400),
  hyrox_seconds integer not null check (hyrox_seconds between 1 and 86400),
  updated_at timestamptz not null default now()
);

create trigger performances_set_updated_at
  before update on public.performances
  for each row execute function public.set_updated_at();

-- -----------------------------------------------------------------------------
-- Historique : une ligne à chaque enregistrement de performances, pour suivre
-- la progression dans le temps. Rempli uniquement par trigger.
-- -----------------------------------------------------------------------------
create table public.performance_history (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  recorded_at timestamptz not null default now(),
  bench_kg numeric(5, 1) not null,
  squat_kg numeric(5, 1) not null,
  deadlift_kg numeric(5, 1) not null,
  five_km_seconds integer not null,
  ten_km_seconds integer not null,
  hyrox_seconds integer not null
);

create index performance_history_user_recorded_idx
  on public.performance_history (user_id, recorded_at desc);

create or replace function public.log_performance_history()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- N'ajoute une ligne que si une valeur a réellement changé.
  if tg_op = 'UPDATE' and (
    new.bench_kg, new.squat_kg, new.deadlift_kg,
    new.five_km_seconds, new.ten_km_seconds, new.hyrox_seconds
  ) is not distinct from (
    old.bench_kg, old.squat_kg, old.deadlift_kg,
    old.five_km_seconds, old.ten_km_seconds, old.hyrox_seconds
  ) then
    return new;
  end if;

  insert into public.performance_history (
    user_id, bench_kg, squat_kg, deadlift_kg,
    five_km_seconds, ten_km_seconds, hyrox_seconds
  ) values (
    new.user_id, new.bench_kg, new.squat_kg, new.deadlift_kg,
    new.five_km_seconds, new.ten_km_seconds, new.hyrox_seconds
  );
  return new;
end;
$$;

create trigger performances_log_history
  after insert or update on public.performances
  for each row execute function public.log_performance_history();

-- -----------------------------------------------------------------------------
-- Temps HYROX détaillés (splits, profil de course) : stockés tels quels en JSON,
-- validés côté site par js/hyrox-race-data.js.
-- -----------------------------------------------------------------------------
create table public.hyrox_race_data (
  user_id uuid primary key references auth.users (id) on delete cascade,
  data jsonb not null check (jsonb_typeof(data) = 'object'),
  updated_at timestamptz not null default now()
);

create trigger hyrox_race_data_set_updated_at
  before update on public.hyrox_race_data
  for each row execute function public.set_updated_at();

-- -----------------------------------------------------------------------------
-- Création automatique du profil à l'inscription.
-- -----------------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, display_name)
  values (
    new.id,
    nullif(left(trim(new.raw_user_meta_data ->> 'display_name'), 60), '')
  );
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- -----------------------------------------------------------------------------
-- Sécurité : chaque utilisateur ne voit et ne modifie que ses propres lignes.
-- -----------------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.performances enable row level security;
alter table public.performance_history enable row level security;
alter table public.hyrox_race_data enable row level security;

create policy "Profil : lecture par son propriétaire"
  on public.profiles for select to authenticated
  using ((select auth.uid()) = id);
create policy "Profil : création par son propriétaire"
  on public.profiles for insert to authenticated
  with check ((select auth.uid()) = id);
create policy "Profil : modification par son propriétaire"
  on public.profiles for update to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

create policy "Performances : lecture par son propriétaire"
  on public.performances for select to authenticated
  using ((select auth.uid()) = user_id);
create policy "Performances : création par son propriétaire"
  on public.performances for insert to authenticated
  with check ((select auth.uid()) = user_id);
create policy "Performances : modification par son propriétaire"
  on public.performances for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
create policy "Performances : suppression par son propriétaire"
  on public.performances for delete to authenticated
  using ((select auth.uid()) = user_id);

-- L'historique est en lecture et suppression seules : les lignes viennent du trigger.
create policy "Historique : lecture par son propriétaire"
  on public.performance_history for select to authenticated
  using ((select auth.uid()) = user_id);
create policy "Historique : suppression par son propriétaire"
  on public.performance_history for delete to authenticated
  using ((select auth.uid()) = user_id);

create policy "HYROX : lecture par son propriétaire"
  on public.hyrox_race_data for select to authenticated
  using ((select auth.uid()) = user_id);
create policy "HYROX : création par son propriétaire"
  on public.hyrox_race_data for insert to authenticated
  with check ((select auth.uid()) = user_id);
create policy "HYROX : modification par son propriétaire"
  on public.hyrox_race_data for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
create policy "HYROX : suppression par son propriétaire"
  on public.hyrox_race_data for delete to authenticated
  using ((select auth.uid()) = user_id);

-- Les visiteurs non connectés n'ont aucun accès direct aux tables.
revoke all on public.profiles, public.performances,
  public.performance_history, public.hyrox_race_data from anon;

-- Les utilisateurs connectés accèdent aux tables (filtrées par les règles RLS).
grant usage on schema public to authenticated;

grant select, insert, update on public.profiles to authenticated;
grant select, insert, update, delete on public.performances to authenticated;
grant select, delete on public.performance_history to authenticated;
grant select, insert, update, delete on public.hyrox_race_data to authenticated;

-- Le profil ne peut pas être supprimé par l'utilisateur (il l'est avec le compte).
revoke delete on public.profiles from authenticated;
-- L'historique n'est écrit que par le déclencheur.
revoke insert, update on public.performance_history from authenticated;
