-- =============================================================================
-- LUXA FIT : test de 12 minutes
--
-- Ajoute aux performances la distance parcourue (en mètres) au test de 12
-- minutes, pour estimer le niveau d'un membre qui n'a aucun chrono. Aucune
-- donnée n'est modifiée. Les droits et les politiques RLS ne changent pas ; la
-- distance n'est pas un record, elle n'entre donc pas dans l'historique.
--
-- À EXÉCUTER PAR LE PROPRIÉTAIRE, une fois dans Supabase, après
-- 20261213000000_optional_performances.sql : SQL Editor > New query > coller >
-- Run. Tant que ce fichier n'est pas exécuté, le site fonctionne, mais le
-- résultat du test reste sur l'appareil, sans synchronisation.
-- =============================================================================

alter table public.performances
  add column run_test_meters integer
    check (run_test_meters between 1000 and 4800);
