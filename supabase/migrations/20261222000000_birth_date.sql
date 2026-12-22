-- =============================================================================
-- LUXA FIT : date de naissance du profil
--
-- Ajoute aux profils la date de naissance, dont le site déduit l'âge. Aucune
-- donnée n'est modifiée : la colonne « age » reste, avec ses valeurs, pour les
-- membres qui n'ont pas encore donné leur date et pour un onglet resté sur une
-- version antérieure du site. Les droits et les politiques RLS ne changent pas
-- (ceux de la table profiles couvrent la nouvelle colonne).
--
-- À EXÉCUTER PAR LE PROPRIÉTAIRE, une fois dans Supabase, AVANT la mise en
-- ligne de la version 9 du site : SQL Editor > New query > coller > Run. Tant
-- que ce fichier n'est pas exécuté, le site fonctionne, mais la date de
-- naissance reste sur l'appareil, sans synchronisation.
-- =============================================================================

alter table public.profiles
  add column birth_date date
    check (birth_date between date '1900-01-01' and date '2100-01-01');
