-- =============================================================================
-- LUXA FIT : referme le classement public et revient au pseudonyme saisi
--
-- Pour seulement fermer l'accès sans compte, une ligne suffit :
--   revoke execute on function public.member_board(text, text, text) from anon;
--
-- Ce fichier remet tout comme avant 20261223170000_public_board.sql. Il efface les
-- accords donnés depuis : ils n'ont pas de pseudonyme, et chacun devra en choisir un.
-- Publier d'abord une version du site qui le demande.
-- =============================================================================
begin;

set local lock_timeout = '5s';

revoke execute on function public.member_board(text, text, text) from anon;

delete from public.podium_members;
alter table public.podium_members
  add column pseudonym text not null constraint podium_members_pseudonym check (
    char_length(pseudonym) between 3 and 20
    and pseudonym ~ '^[A-Za-zÀ-ÖØ-öø-ÿ0-9]+([ ._-][A-Za-zÀ-ÖØ-öø-ÿ0-9]+)*$');
create unique index podium_members_pseudonym_key on public.podium_members (lower(pseudonym));
grant insert (pseudonym), update (pseudonym) on public.podium_members to authenticated;
create policy "Podium : modification par son propriétaire"
  on public.podium_members for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create or replace function public.member_board(
  of_skill text,
  of_category text default null,
  of_division text default null
)
returns table (
  place bigint, pseudonym text, is_me boolean, load_kg numeric, seconds integer)
language sql
stable
-- La seule porte vers les records des autres : elle ne donne que ces colonnes.
security definer
set search_path = ''
as $$
  with bounds (sex, squat, bench, deadlift, five_km, ten_km, half_marathon, marathon) as (
    -- Au-delà du record connu : une faute de frappe, ou un résultat à vérifier. Mêmes
    -- valeurs que LIMITS dans js/ranking-reference.js, tous poids confondus (test).
    values
      ('homme', 491, 355, 492.5, 769, 1584, 3451, 7235),
      ('femme', 330.5, 207.5, 298.5, 834, 1726, 3772, 7796)
  ),
  floors (skill, seconds) as (
    -- HYROX n'a pas de référentiel. Moitié du temps de station d'une course en 1 h
    -- (STATION_PROFILES, js/hyrox-race-data.js) et 45 min au total : seulement de
    -- quoi écarter une faute de frappe.
    values
      ('hyrox', 2700), ('skiErg', 110), ('sledPush', 75), ('sledPull', 100),
      ('burpees', 85), ('row', 115), ('farmersCarry', 40), ('sandbagLunges', 110),
      ('wallBalls', 105)
  ),
  records as (
    select m.user_id, m.pseudonym,
      case when r.squat_kg <= b.squat then r.squat_kg end as squat,
      case when r.bench_kg <= b.bench then r.bench_kg end as bench,
      case when r.deadlift_kg <= b.deadlift then r.deadlift_kg end as deadlift,
      case of_skill
        when 'fiveKm' then case when r.five_km_seconds >= b.five_km then r.five_km_seconds end
        when 'tenKm' then case when r.ten_km_seconds >= b.ten_km then r.ten_km_seconds end
        when 'halfMarathon' then
          case when r.half_marathon_seconds >= b.half_marathon then r.half_marathon_seconds end
        when 'marathon' then case when r.marathon_seconds >= b.marathon then r.marathon_seconds end
      end as run,
      r.hyrox_seconds,
      -- Course en duo : ce n'est pas le temps d'une seule personne. Le contenu est
      -- écrit par le membre : une forme inattendue donne null, jamais une erreur
      -- qui priverait tout le monde du classement.
      coalesce(h.data #>> '{profile,format}', 'solo') = 'solo'
        and (of_division is null
          or coalesce(h.data #>> '{profile,division}', 'open') = of_division) as is_division,
      pg_catalog.jsonb_path_query_first(
        h.data, '$.segments[*] ? (@.kind == "station" && @.id == $skill).seconds ? (@.type() == "number")',
        pg_catalog.jsonb_build_object('skill', of_skill), true) as station
    from public.podium_members as m
    join public.profiles as p on p.id = m.user_id
    left join public.performances as r on r.user_id = m.user_id
    left join public.hyrox_race_data as h on h.user_id = m.user_id
    join bounds as b on b.sex = case p.sex when 'femme' then 'femme' else 'homme' end
    where (of_category is null or p.sex = of_category)
      -- Comme les autres classements : à partir de 18 ans.
      and coalesce(
        pg_catalog.date_part('year', pg_catalog.age(current_date, p.birth_date)), p.age) >= 18
  ),
  scores as (
    select user_id, pseudonym,
      case of_skill
        when 'total' then squat + bench + deadlift
        when 'squat' then squat
        when 'bench' then bench
        when 'deadlift' then deadlift
      end as load,
      coalesce(run, (
        select t.seconds from (
          select case of_skill when 'hyrox' then hyrox_seconds::numeric else (station #>> '{}')::numeric end
        ) as t (seconds)
        join floors as f on f.skill = of_skill
        where is_division and t.seconds between f.seconds and 86400
      )) as time
    from records
  ),
  board as (
    select pg_catalog.rank() over (order by s.load desc, s.time) as place, s.pseudonym,
      s.user_id = (select auth.uid()) as is_me, s.load, s.time
    from scores as s
    where s.load is not null or s.time is not null
  )
  select b.place, b.pseudonym, b.is_me, b.load, b.time::integer
  from board as b
  where (select auth.uid()) is not null and (b.place <= 50 or b.is_me)
  order by b.place, lower(b.pseudonym)
$$;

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

commit;
