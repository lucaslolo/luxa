-- =============================================================================
-- LUXA FIT : objectif principal « Augmenter mes performances »
--
-- Ajoute la valeur 'performance' aux objectifs acceptés dans le profil. Les
-- valeurs existantes restent valables : aucune donnée n'est modifiée. Les
-- droits et les politiques RLS ne changent pas.
--
-- À EXÉCUTER PAR LE PROPRIÉTAIRE, une fois dans Supabase : SQL Editor > New
-- query > coller > Run. Tant que ce fichier n'est pas exécuté, le site
-- fonctionne, mais un profil avec ce nouvel objectif reste sur l'appareil,
-- sans synchronisation (et il est donc perdu à la déconnexion).
-- =============================================================================

alter table public.profiles
  drop constraint profiles_goal_check,
  add constraint profiles_goal_check
    check (goal in ('muscle', 'perte-gras', 'force', 'forme', 'sante', 'performance'));
