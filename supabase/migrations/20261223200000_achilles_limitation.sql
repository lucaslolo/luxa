-- =============================================================================
-- LUXA FIT : douleur « Tendon d'Achille »
--
-- Ajoute la valeur 'achille' aux douleurs et limitations acceptées dans le
-- profil, et porte leur nombre maximal de 6 à 7. Les valeurs existantes restent
-- valables : aucune donnée n'est modifiée. Les droits et les politiques RLS ne
-- changent pas.
--
-- À EXÉCUTER une fois dans Supabase, AVANT la mise en ligne de la version du
-- site qui propose cette douleur. Sans ce fichier, un profil qui la coche reste
-- sur l'appareil, sans synchronisation (et il est donc perdu à la déconnexion).
--
-- Retour en arrière (possible tant qu'aucun profil ne contient 'achille') :
-- remettre la liste sans 'achille' et la limite à 6.
-- =============================================================================
begin;

-- Ne pas attendre indéfiniment si une écriture du site est en cours.
set local lock_timeout = '5s';

alter table public.profiles
  drop constraint profiles_limitations_check,
  add constraint profiles_limitations_check
    check (limitations <@ array[
      'genoux', 'lombaires', 'epaules', 'coudes-poignets', 'hanches', 'cardio', 'achille'
    ]::text[]),
  drop constraint profiles_limitations_count_check,
  add constraint profiles_limitations_count_check
    check (cardinality(limitations) <= 7);

commit;
