-- =============================================================================
-- LUXA FIT : podium entre les membres (page classements.html)
--
--   - podium_members : les membres qui ont choisi d'apparaître, et leur
--     pseudonyme. Aucune ligne au départ : personne n'apparaît sans l'avoir fait.
--   - member_podium : le classement vu par tous les membres connectés.
--
-- Le RLS des classements ne change pas : chacun ne lit toujours que ses propres
-- lignes. Seule member_podium lit celles des autres, et elle ne renvoie que la
-- place, le pseudonyme, le rang et la charge ou le temps. Jamais l'âge, le poids,
-- la date, la preuve, le niveau exact ni l'identifiant du membre.
--
-- erase_my_rankings, qui efface les classements d'un membre, le retire aussi du
-- podium. Une seule transaction : en cas d'erreur, rien n'est installé.
--
-- Demande 20261222150000_rankings.sql. Conception, tests, vérification et retour en
-- arrière : docs/superpowers/specs/2026-12-22-podium-membres/
-- =============================================================================
begin;

-- Ne pas attendre indéfiniment : la clé étrangère verrouille auth.users.
set local lock_timeout = '5s';

create table public.podium_members (
  user_id uuid primary key references auth.users (id) on delete cascade,
  -- 3 à 20 lettres latines ou chiffres, séparés par un seul espace, point, tiret ou
  -- tiret bas : ni adresse, ni caractère invisible ou d'un autre alphabet, qui
  -- permettrait d'imiter le nom d'un autre. Même règle dans js/ranking-podium.js.
  pseudonym text not null constraint podium_members_pseudonym check (
    char_length(pseudonym) between 3 and 20
    and pseudonym ~ '^[A-Za-zÀ-ÖØ-öø-ÿ0-9]+([ ._-][A-Za-zÀ-ÖØ-öø-ÿ0-9]+)*$'),
  joined_at timestamptz not null default now()
);

-- « Max » et « max » sont le même nom.
create unique index podium_members_pseudonym_key on public.podium_members (lower(pseudonym));

alter table public.podium_members enable row level security;

create policy "Podium : lecture par son propriétaire"
  on public.podium_members for select to authenticated
  using ((select auth.uid()) = user_id);
create policy "Podium : ajout par son propriétaire"
  on public.podium_members for insert to authenticated
  with check ((select auth.uid()) = user_id);
create policy "Podium : modification par son propriétaire"
  on public.podium_members for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
create policy "Podium : retrait par son propriétaire"
  on public.podium_members for delete to authenticated
  using ((select auth.uid()) = user_id);

revoke all on public.podium_members from public, anon, authenticated, service_role;
grant select, delete on public.podium_members to authenticated;
grant insert (user_id, pseudonym), update (pseudonym) on public.podium_members to authenticated;

-- -----------------------------------------------------------------------------
-- Un classement, du premier au cinquantième, plus la ligne de celui qui demande.
--
--   discipline seule            Général (Force SBD, Course) : niveau calculé par le
--                               serveur, déjà corrigé de l'âge, du poids et de la
--                               catégorie. Il faut toutes ses épreuves.
--   + épreuve et catégorie      la charge la plus lourde, ou le meilleur temps.
--   + division (HYROX)          meilleur temps de station en compétition. Un test
--                               isolé dépend du matériel et du sol : pas comparable.
--
-- Seuls comptent les résultats que le serveur a contrôlés (ranking_results) :
-- une performance refusée, à confirmer ou à vérifier n'y est jamais.
-- « security definer » : c'est la seule porte vers les lignes des autres.
-- -----------------------------------------------------------------------------
create function public.member_podium(
  of_discipline text,
  of_event text default null,
  of_category text default null,
  of_division text default null
)
returns table (
  place bigint, pseudonym text, is_me boolean, rank text, load_kg numeric, seconds integer)
language sql
stable
security definer
set search_path = ''
as $$
  with standings as (
    -- Dernière étape de chaque participant.
    select m.user_id, last.standing
    from public.podium_members as m
    cross join lateral (
      select r.standing from public.ranking_results as r
      where r.user_id = m.user_id and r.discipline = of_discipline
      order by r.position desc
      limit 1
    ) as last
  ),
  stations as (
    -- Dernière évaluation de chaque temps HYROX.
    select distinct on (r.user_id, a.value ->> 'performance_id') r.user_id, a.value as entry
    from public.podium_members as m
    join public.ranking_results as r on r.user_id = m.user_id
    cross join lateral pg_catalog.jsonb_array_elements(r.assessments) as a
    where of_discipline = 'hyrox' and r.discipline = 'hyrox'
    order by r.user_id, a.value ->> 'performance_id', r.position desc
  ),
  scores as (
    select s.user_id, (best.global ->> 'level')::numeric as score, best.global ->> 'rank' as rank,
      null::numeric as mark
    from standings as s
    cross join lateral (
      select coalesce(
        nullif(s.standing #> '{global,indicative}', 'null'),
        nullif(s.standing #> '{global,definitive}', 'null')) as global
    ) as best
    where of_event is null and best.global is not null
    union all
    select s.user_id, case of_discipline when 'strength' then best.mark else -best.mark end,
      null, best.mark
    from standings as s
    cross join lateral (
      select (s.standing #>> array['events', of_event, 'mark'])::numeric as mark
    ) as best
    where of_event is not null and best.mark is not null
      and s.standing ->> 'category' = of_category
    union all
    select t.user_id, -min((t.entry ->> 'seconds')::numeric), null,
      min((t.entry ->> 'seconds')::numeric)
    from stations as t
    -- HYROX n'a aucun référentiel : c'est la seule raison d'un temps qui compte.
    where t.entry -> 'reasons' = '["no-reference"]'
      and t.entry ->> 'context' = 'competition'
      and t.entry ->> 'event' = of_event
      and t.entry ->> 'category' = of_category
      and t.entry ->> 'division' = of_division
      -- Force et Course commencent aussi à 18 ans, par leur référentiel.
      and (t.entry ->> 'age')::integer >= 18
      and not exists (
        select 1 from public.ranking_choices as c
        where c.user_id = t.user_id and c.kind = 'withdrawal'
          and c.performance_id = (t.entry ->> 'performance_id')::uuid)
    group by t.user_id
  ),
  board as (
    select pg_catalog.rank() over (order by s.score desc) as place, m.pseudonym,
      m.user_id = (select auth.uid()) as is_me, s.rank, s.mark
    from scores as s
    join public.podium_members as m on m.user_id = s.user_id
  )
  select b.place, b.pseudonym, b.is_me, b.rank,
    case when of_discipline = 'strength' then b.mark end,
    case when of_discipline <> 'strength' then b.mark::integer end
  from board as b
  where (select auth.uid()) is not null and (b.place <= 50 or b.is_me)
  order by b.place, lower(b.pseudonym)
$$;
revoke all on function public.member_podium(text, text, text, text)
  from public, anon, authenticated, service_role;
grant execute on function public.member_podium(text, text, text, text) to authenticated;

-- -----------------------------------------------------------------------------
-- Même fonction que dans 20261222150000_rankings.sql, avec le retrait du podium :
-- « Effacer mes données en ligne » ne doit laisser aucun pseudonyme. Ses droits ne
-- changent pas.
-- -----------------------------------------------------------------------------
create or replace function public.erase_my_rankings()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
begin
  if me is null then
    raise exception 'Connexion requise' using errcode = '42501';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('luxa-ranking:' || me::text, 0));
  delete from public.podium_members where user_id = me;
  delete from public.ranking_results where user_id = me;
  delete from public.ranking_choices where user_id = me;
  delete from public.ranking_performances where user_id = me;
end;
$$;

commit;
