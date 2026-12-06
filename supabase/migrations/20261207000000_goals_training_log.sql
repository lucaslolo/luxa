-- =============================================================================
-- LUXA FIT : objectifs datés et journal des séances validées
--
-- Synchronise deux données qui vivaient jusqu'ici uniquement dans le navigateur :
--   - training_goals : objectifs SBD / course / HYROX (clé luxa-fit-goals-v1) ;
--   - training_log   : séances validées et départ des blocs
--                      (clé luxa-fit-training-log-v1).
-- Les deux sont stockées telles quelles en JSON, comme hyrox_race_data, et
-- validées côté site par js/training-goals.js et js/training-log.js.
--
-- À exécuter une fois dans Supabase : SQL Editor > New query > coller > Run.
-- Tant que ce fichier n'est pas exécuté, le site fonctionne : objectifs et
-- séances restent alors sur l'appareil, sans synchronisation.
-- =============================================================================

create table public.training_goals (
  user_id uuid primary key references auth.users (id) on delete cascade,
  data jsonb not null check (jsonb_typeof(data) = 'object'),
  updated_at timestamptz not null default now()
);

create trigger training_goals_set_updated_at
  before update on public.training_goals
  for each row execute function public.set_updated_at();

create table public.training_log (
  user_id uuid primary key references auth.users (id) on delete cascade,
  data jsonb not null check (jsonb_typeof(data) = 'object'),
  updated_at timestamptz not null default now()
);

create trigger training_log_set_updated_at
  before update on public.training_log
  for each row execute function public.set_updated_at();

-- -----------------------------------------------------------------------------
-- Sécurité : chaque utilisateur ne voit et ne modifie que ses propres lignes.
-- -----------------------------------------------------------------------------
alter table public.training_goals enable row level security;
alter table public.training_log enable row level security;

create policy "Objectifs : lecture par son propriétaire"
  on public.training_goals for select to authenticated
  using ((select auth.uid()) = user_id);
create policy "Objectifs : création par son propriétaire"
  on public.training_goals for insert to authenticated
  with check ((select auth.uid()) = user_id);
create policy "Objectifs : modification par son propriétaire"
  on public.training_goals for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
create policy "Objectifs : suppression par son propriétaire"
  on public.training_goals for delete to authenticated
  using ((select auth.uid()) = user_id);

create policy "Journal : lecture par son propriétaire"
  on public.training_log for select to authenticated
  using ((select auth.uid()) = user_id);
create policy "Journal : création par son propriétaire"
  on public.training_log for insert to authenticated
  with check ((select auth.uid()) = user_id);
create policy "Journal : modification par son propriétaire"
  on public.training_log for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
create policy "Journal : suppression par son propriétaire"
  on public.training_log for delete to authenticated
  using ((select auth.uid()) = user_id);

-- Les visiteurs non connectés n'ont aucun accès direct aux tables.
revoke all on public.training_goals, public.training_log from anon;

-- Les utilisateurs connectés accèdent aux tables (filtrées par les règles RLS).
grant select, insert, update, delete on public.training_goals to authenticated;
grant select, insert, update, delete on public.training_log to authenticated;
