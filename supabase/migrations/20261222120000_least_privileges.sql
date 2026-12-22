-- =============================================================================
-- LUXA FIT : droits réduits au strict nécessaire
--
-- Selon les réglages du projet, Supabase accorde d'office tous les droits sur une
-- nouvelle table aux rôles « anon » et « authenticated ». Les migrations retirent
-- tout à « anon », mais peuvent laisser à « authenticated » des droits que le
-- site n'utilise jamais :
-- TRUNCATE (qui ignore le RLS), REFERENCES, TRIGGER et MAINTAIN. L'API de
-- Supabase ne permet pas de les exercer : c'est une précaution, pas la
-- correction d'une faille connue.
--
-- Les droits utiles sont redonnés à l'identique dans la même transaction. Les
-- politiques RLS ne changent pas.
--
-- À EXÉCUTER PAR LE PROPRIÉTAIRE, une fois dans Supabase : SQL Editor > New
-- query > coller > Run. Aucune donnée n'est modifiée. Tant que ce fichier n'est
-- pas exécuté, le site fonctionne normalement.
--
-- Vérification : docs/superpowers/specs/2026-12-22-protections-base/verification.sql
-- Retour en arrière : inutile pour le site. Si un droit manquait, relancer
-- 20261206000000_grant_authenticated.sql et les « grant » des tables JSON.
-- =============================================================================
begin;

-- Ne pas attendre indéfiniment si une écriture du site est en cours.
set local lock_timeout = '5s';

revoke all on
  public.profiles, public.performances, public.performance_history,
  public.hyrox_race_data, public.training_goals, public.training_log,
  public.nutrition
  from anon, authenticated;

-- Le profil est supprimé avec le compte, jamais seul.
grant select, insert, update on public.profiles to authenticated;
-- L'historique n'est écrit que par le déclencheur log_performance_history.
grant select, delete on public.performance_history to authenticated;
grant select, insert, update, delete on
  public.performances, public.hyrox_race_data, public.training_goals,
  public.training_log, public.nutrition
  to authenticated;

-- Compteur de l'historique : seul le déclencheur (security definer) s'en sert.
revoke all on sequence public.performance_history_id_seq from anon, authenticated;

-- Fonctions de déclencheur : jamais appelées directement. PostgreSQL ne vérifie
-- pas ce droit quand un déclencheur s'exécute.
revoke execute on function
  public.set_updated_at(), public.log_performance_history(), public.handle_new_user()
  from public, anon, authenticated;

commit;
