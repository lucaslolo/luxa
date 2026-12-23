-- =============================================================================
-- LUXA FIT : retire le podium lu dans le Dashboard
--
-- Supprime seulement la fonction member_board : aucune table ni donnée n'est
-- touchée. Publier d'abord une version du site qui ne l'appelle pas ; sans elle, la
-- page Classements n'affiche plus la section du podium.
-- =============================================================================
drop function public.member_board(text, text, text);
