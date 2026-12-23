-- =============================================================================
-- LUXA FIT : classement public, sans pseudonyme à saisir
--
--   - Le nom affiché est celui du compte (profiles.display_name). Le membre accepte
--     d'apparaître, ou non : il n'écrit rien.
--   - Tout le monde peut lire le classement, même sans compte. Les tables restent
--     fermées : member_board est la seule lecture, et elle ne donne que la place, le
--     nom et la charge ou le temps.
--
-- Une ligne de podium_members veut maintenant dire « j'accepte que tout le monde me
-- voie ». Les accords donnés avant ne valaient que pour les membres connectés : ils
-- sont effacés, et chacun peut accepter de nouveau. Aucune autre donnée n'est touchée.
--
-- member_podium (version 49) n'est plus appelée par le site : elle est retirée.
-- Les pages ouvertes avant la mise à jour lisent encore le classement, mais ne peuvent
-- plus y inscrire quelqu'un avec l'ancien texte d'accord.
--
-- Demande 20261223140000_dashboard_podium.sql. Conception, tests, vérification et
-- retour en arrière : docs/superpowers/specs/2026-12-23-classement-public/
-- =============================================================================
begin;

-- Ne pas attendre indéfiniment une lecture en cours.
set local lock_timeout = '5s';

drop function public.member_podium(text, text, text, text);

delete from public.podium_members;
-- Avec la colonne partent son unicité, sa règle d'écriture et ses droits.
alter table public.podium_members drop column pseudonym;
-- Il n'y a plus rien à modifier dans une ligne : elle existe, ou non.
drop policy "Podium : modification par son propriétaire" on public.podium_members;

create or replace function public.member_board(
  of_skill text,
  of_category text default null,
  of_division text default null
)
returns table (
  place bigint, pseudonym text, is_me boolean, load_kg numeric, seconds integer)
language sql
stable
-- La seule porte vers les records des autres, ouverte à tous : elle ne donne que
-- ces colonnes, et seulement pour ceux qui ont accepté.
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
    select m.user_id,
      -- Le nom du compte, relu à chaque fois. Sans les caractères invisibles ou qui
      -- inversent le sens de lecture : ils serviraient à imiter un autre nom.
      coalesce(nullif(pg_catalog.btrim(pg_catalog.regexp_replace(p.display_name,
        '[\u0001-\u001f\u007f-\u009f\u00ad\u061c\u180e\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]',
        '', 'g')), ''), 'Athlète') as pseudonym,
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
      coalesce(s.user_id = (select auth.uid()), false) as is_me, s.load, s.time
    from scores as s
    where s.load is not null or s.time is not null
  )
  select b.place, b.pseudonym, b.is_me, b.load, b.time::integer
  from board as b
  where b.place <= 50 or b.is_me
  order by b.place, lower(b.pseudonym)
$$;
grant execute on function public.member_board(text, text, text) to anon;

commit;
