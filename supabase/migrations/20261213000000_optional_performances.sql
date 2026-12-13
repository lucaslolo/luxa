-- =============================================================================
-- LUXA FIT : performances facultatives une par une
--
-- Un membre peut enregistrer un seul chrono ou un seul 1RM : les six colonnes
-- de performances (et de leur historique) acceptent désormais null, qui veut
-- dire « pas encore renseigné ». Aucune donnée n'est modifiée. Les bornes
-- (check), les droits, les politiques RLS et les triggers ne changent pas.
--
-- À EXÉCUTER PAR LE PROPRIÉTAIRE, une fois dans Supabase : SQL Editor > New
-- query > coller > Run. Tant que ce fichier n'est pas exécuté, le site
-- fonctionne, mais des performances incomplètes restent sur l'appareil, sans
-- synchronisation (la page Compte le signale).
-- =============================================================================

alter table public.performances
  alter column bench_kg drop not null,
  alter column squat_kg drop not null,
  alter column deadlift_kg drop not null,
  alter column five_km_seconds drop not null,
  alter column ten_km_seconds drop not null,
  alter column hyrox_seconds drop not null;

-- L'historique copie chaque ligne : sans cela, le trigger refuserait
-- l'enregistrement d'une performance incomplète.
alter table public.performance_history
  alter column bench_kg drop not null,
  alter column squat_kg drop not null,
  alter column deadlift_kg drop not null,
  alter column five_km_seconds drop not null,
  alter column ten_km_seconds drop not null,
  alter column hyrox_seconds drop not null;
