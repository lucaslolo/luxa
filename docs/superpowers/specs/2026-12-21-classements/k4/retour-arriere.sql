-- =============================================================================
-- LUXA FIT : retire les tables et les fonctions des classements (lot K-4)
--
-- Refuse d'agir si une seule ligne existe dans l'une des trois tables : les
-- supprimer effacerait les performances des membres. Dans ce cas, remettre la
-- version précédente du site suffit : des tables inutilisées sont sans danger.
--
-- Les sept autres tables ne sont pas modifiées. Une seule transaction : en cas
-- de refus ou d'erreur, rien ne change.
-- =============================================================================
begin;

set local lock_timeout = '5s';

-- Personne ne peut ajouter une ligne entre le contrôle et la suppression.
lock table public.ranking_performances, public.ranking_choices, public.ranking_results
  in access exclusive mode;

do $$
begin
  if exists (select 1 from public.ranking_performances)
    or exists (select 1 from public.ranking_choices)
    or exists (select 1 from public.ranking_results)
  then
    raise exception 'Les tables des classements contiennent des données : rien n''est supprimé'
      using errcode = 'P0001';
  end if;
end;
$$;

drop function public.erase_my_rankings();
drop function public.save_ranking_results(uuid, jsonb);
drop table public.ranking_results;
drop table public.ranking_choices;
drop table public.ranking_performances;
drop function public.check_ranking_limit();

commit;
