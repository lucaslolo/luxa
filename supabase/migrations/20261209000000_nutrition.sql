-- =============================================================================
-- LUXA FIT : nutrition (allergies, régime, pesées, plats changés)
--
-- Synchronise une donnée qui vivait jusqu'ici uniquement dans le navigateur :
--   - nutrition : préférences et pesées (clé luxa-fit-nutrition-v1).
-- Stockée telle quelle en JSON, comme training_goals, et validée côté site par
-- js/nutrition-data.js. Poids et allergies sont des données de santé.
--
-- À EXÉCUTER PAR LE PROPRIÉTAIRE, une fois dans Supabase : SQL Editor > New
-- query > coller > Run. Tant que ce fichier n'est pas exécuté, le site
-- fonctionne : la nutrition reste alors sur l'appareil, sans synchronisation
-- (objectifs et séances continuent d'être synchronisés).
-- =============================================================================

create table public.nutrition (
  user_id uuid primary key references auth.users (id) on delete cascade,
  data jsonb not null check (jsonb_typeof(data) = 'object'),
  updated_at timestamptz not null default now()
);

create trigger nutrition_set_updated_at
  before update on public.nutrition
  for each row execute function public.set_updated_at();

-- -----------------------------------------------------------------------------
-- Sécurité : chaque utilisateur ne voit et ne modifie que ses propres lignes.
-- -----------------------------------------------------------------------------
alter table public.nutrition enable row level security;

create policy "Nutrition : lecture par son propriétaire"
  on public.nutrition for select to authenticated
  using ((select auth.uid()) = user_id);
create policy "Nutrition : création par son propriétaire"
  on public.nutrition for insert to authenticated
  with check ((select auth.uid()) = user_id);
create policy "Nutrition : modification par son propriétaire"
  on public.nutrition for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
create policy "Nutrition : suppression par son propriétaire"
  on public.nutrition for delete to authenticated
  using ((select auth.uid()) = user_id);

-- Les visiteurs non connectés n'ont aucun accès direct à la table.
revoke all on public.nutrition from anon;

-- Les utilisateurs connectés accèdent à la table (filtrée par les règles RLS).
grant select, insert, update, delete on public.nutrition to authenticated;
