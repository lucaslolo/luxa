-- LUXA FIT — Retour arrière de protection-version-site.sql.
-- Retire seulement les six déclencheurs et leur fonction. Ne touche à aucune
-- donnée, aucune table, aucune règle d'accès (RLS), aucun droit, ni aux
-- déclencheurs set_updated_at, training_log_keep_format et
-- performances_log_history. Peut être relancé sans erreur.
-- Après ce retour, le site à jour fonctionne normalement (l'en-tête est
-- simplement ignoré) ; les anciennes versions peuvent de nouveau écrire.

begin;

drop trigger if exists profiles_require_current_client on public.profiles;
drop trigger if exists performances_require_current_client on public.performances;
drop trigger if exists hyrox_race_data_require_current_client on public.hyrox_race_data;
drop trigger if exists training_goals_require_current_client on public.training_goals;
drop trigger if exists training_log_require_current_client on public.training_log;
drop trigger if exists nutrition_require_current_client on public.nutrition;
drop function if exists public.require_current_client();

commit;
