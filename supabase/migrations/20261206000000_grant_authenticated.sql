-- =============================================================================
-- LUXA FIT : droits explicites pour les utilisateurs connectés.
--
-- Selon les réglages du projet (Data API), Supabase n'accorde pas toujours
-- automatiquement les droits sur les nouvelles tables au rôle « authenticated ».
-- Sans ces droits, l'envoi du profil et des performances échoue et les lignes
-- restent vides. Les règles RLS limitent toujours chaque utilisateur à ses données.
--
-- À exécuter une fois dans Supabase : SQL Editor > New query > coller > Run.
-- Sans risque si les droits existent déjà.
-- =============================================================================

grant usage on schema public to authenticated;

grant select, insert, update on public.profiles to authenticated;
grant select, insert, update, delete on public.performances to authenticated;
grant select, delete on public.performance_history to authenticated;
grant select, insert, update, delete on public.hyrox_race_data to authenticated;

-- Le profil ne peut pas être supprimé par l'utilisateur (il l'est avec le compte).
revoke delete on public.profiles from authenticated;
-- L'historique n'est écrit que par le déclencheur.
revoke insert, update on public.performance_history from authenticated;
