-- =============================================================================
-- LUXA FIT : sauvegarde automatique, chaque jour à 02 h 17 (heure UTC)
--
-- À exécuter après 20261222181000_member_backups.sql.
-- Résultat de chaque passage :
--   select status, return_message, start_time from cron.job_run_details
--   order by start_time desc limit 5;
-- Arrêt : select cron.unschedule('luxa-daily-backup');
-- =============================================================================

create extension if not exists pg_cron with schema pg_catalog;

select cron.schedule('luxa-daily-backup', '17 2 * * *', 'select backups.run_daily()');
