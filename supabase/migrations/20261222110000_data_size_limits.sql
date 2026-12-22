-- =============================================================================
-- LUXA FIT : taille maximale des données d'un compte
--
-- Le journal, les objectifs, la nutrition et les temps HYROX sont stockés en
-- JSON, sans limite de taille. Le RLS n'autorise un membre qu'à écrire ses
-- propres lignes, mais rien ne l'empêche d'y envoyer des centaines de Mo.
--
-- Les limites sont hors de portée du site :
--   - journal : 8 Mo. Le site le garde dans le localStorage, que les navigateurs
--     limitent à environ 5 millions de caractères pour tout le site ;
--   - objectifs, nutrition, temps HYROX : 1 Mo, pour quelques dizaines de Ko au
--     plus (104 pesées, 14 jours de plats, quatre objectifs) ;
--   - douleurs et limitations du profil : 6 valeurs, le nombre de choix proposés
--     (la règle existante vérifie les valeurs, pas leur nombre).
--
-- À EXÉCUTER PAR LE PROPRIÉTAIRE, une fois dans Supabase : SQL Editor > New
-- query > coller > Run. Aucune donnée n'est modifiée. Si une ligne existante
-- dépasse une limite, tout le script est annulé et rien ne change. Tant que ce
-- fichier n'est pas exécuté, le site fonctionne normalement.
--
-- Vérification : docs/superpowers/specs/2026-12-22-protections-base/verification.sql
-- Retour en arrière :
--   alter table public.training_log drop constraint training_log_data_size_check;
--   alter table public.training_goals drop constraint training_goals_data_size_check;
--   alter table public.nutrition drop constraint nutrition_data_size_check;
--   alter table public.hyrox_race_data drop constraint hyrox_race_data_data_size_check;
--   alter table public.profiles drop constraint profiles_limitations_count_check;
-- =============================================================================
begin;

-- Ne pas attendre indéfiniment si une écriture du site est en cours.
set local lock_timeout = '5s';

-- Taille du texte JSON, en octets : la même avant et après l'enregistrement,
-- alors que pg_column_size dépend de la compression.
alter table public.training_log
  add constraint training_log_data_size_check
    check (octet_length(data::text) <= 8 * 1024 * 1024);
alter table public.training_goals
  add constraint training_goals_data_size_check
    check (octet_length(data::text) <= 1024 * 1024);
alter table public.nutrition
  add constraint nutrition_data_size_check
    check (octet_length(data::text) <= 1024 * 1024);
alter table public.hyrox_race_data
  add constraint hyrox_race_data_data_size_check
    check (octet_length(data::text) <= 1024 * 1024);

alter table public.profiles
  add constraint profiles_limitations_count_check
    check (cardinality(limitations) <= 6);

commit;
