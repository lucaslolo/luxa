-- =============================================================================
-- LUXA FIT : records semi-marathon et marathon
--
-- Ajoute deux chronos facultatifs aux performances (et à leur historique) :
-- semi-marathon (21,1 km) et marathon (42,2 km), en secondes. Les colonnes
-- existantes ne changent pas ; les nouvelles acceptent null (distance pas
-- encore courue).
--
-- À exécuter une fois dans Supabase : SQL Editor > New query > coller > Run.
-- Tant que ce fichier n'est pas exécuté, le site fonctionne : ces deux chronos
-- restent alors sur l'appareil, sans synchronisation.
-- =============================================================================

alter table public.performances
  add column half_marathon_seconds integer
    check (half_marathon_seconds between 1 and 86400),
  add column marathon_seconds integer
    check (marathon_seconds between 1 and 86400);

alter table public.performance_history
  add column half_marathon_seconds integer,
  add column marathon_seconds integer;

-- L'historique enregistre aussi les deux nouveaux chronos. Même fonction,
-- mêmes protections (security definer, search_path vide).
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
    new.five_km_seconds, new.ten_km_seconds, new.hyrox_seconds,
    new.half_marathon_seconds, new.marathon_seconds
  ) is not distinct from (
    old.bench_kg, old.squat_kg, old.deadlift_kg,
    old.five_km_seconds, old.ten_km_seconds, old.hyrox_seconds,
    old.half_marathon_seconds, old.marathon_seconds
  ) then
    return new;
  end if;

  insert into public.performance_history (
    user_id, bench_kg, squat_kg, deadlift_kg,
    five_km_seconds, ten_km_seconds, hyrox_seconds,
    half_marathon_seconds, marathon_seconds
  ) values (
    new.user_id, new.bench_kg, new.squat_kg, new.deadlift_kg,
    new.five_km_seconds, new.ten_km_seconds, new.hyrox_seconds,
    new.half_marathon_seconds, new.marathon_seconds
  );
  return new;
end;
$$;

-- Le trigger performances_log_history appelle déjà cette fonction : il n'a pas
-- besoin d'être recréé. Les droits sur les tables restent ceux des migrations
-- précédentes (les nouvelles colonnes en héritent).
