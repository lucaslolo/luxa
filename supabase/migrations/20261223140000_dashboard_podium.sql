-- =============================================================================
-- LUXA FIT : podium des membres, lu directement dans leur Dashboard
--
--   member_board(compétence, catégorie, division)
--
-- Le membre n'a rien à ressaisir : son record du Dashboard change, sa place change.
--   total                                   squat + bench + deadlift, les trois
--   squat, bench, deadlift                  charge, table performances
--   fiveKm, tenKm, halfMarathon, marathon   temps, table performances
--   hyrox                                   chrono HYROX, table performances
--   skiErg, sledPush, sledPull, burpees, row, farmersCarry, sandbagLunges,
--   wallBalls                               stations, table hyrox_race_data
--
-- Rien d'autre ne change : ni table, ni règle RLS, ni donnée. Seuls apparaissent
-- les membres de podium_members, qui l'ont choisi. La réponse contient la place, le
-- pseudonyme et la charge ou le temps : jamais l'âge, le poids, la catégorie, la
-- date ni l'identifiant du membre.
--
-- member_podium reste en place pour les pages ouvertes avant cette version ; le site
-- ne l'appelle plus. Demande 20261222200000_member_podium.sql et
-- 20261222000000_birth_date.sql. Conception, tests, vérification et retour en
-- arrière : docs/superpowers/specs/2026-12-23-podium-dashboard/
-- =============================================================================
begin;

create function public.member_board(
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
revoke all on function public.member_board(text, text, text)
  from public, anon, authenticated, service_role;
grant execute on function public.member_board(text, text, text) to authenticated;

commit;
