-- Retour arrière : supprime les trois nouvelles tables. training_log n'a jamais
-- été modifié, donc rien n'est perdu TANT QUE le site écrit encore dans
-- training_log (double écriture). Après l'arrêt de la double écriture, ce
-- script perdrait les séances récentes : ne plus l'utiliser.
begin;
drop table if exists public.training_sessions, public.athlete_records, public.physiology_measures;
drop function if exists public.keep_newest_session();
commit;
