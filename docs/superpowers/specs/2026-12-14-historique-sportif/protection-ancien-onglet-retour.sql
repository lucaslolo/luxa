-- Retour arrière de protection-ancien-onglet.sql : aucune donnée n'est touchée.
-- Les anciennes versions du site peuvent ensuite de nouveau réécrire le journal.
begin;
set local lock_timeout = '5s';
drop trigger if exists training_log_keep_format on public.training_log;
drop function if exists public.keep_training_log_format();
commit;
