-- =============================================================================
-- LUXA FIT : page d'un membre, ouverte depuis le classement public
--
--   - member_pages : ce que le membre ajoute lui-même à sa page (photo, texte) et ce
--     qu'il choisit de montrer (âge, taille, poids). Rien n'est montré au départ.
--   - podium_members.page_id : l'adresse de sa page, tirée au hasard. Elle ne dit rien
--     du compte, et change s'il quitte le classement puis y revient.
--   - member_page : la seule lecture de la page d'un autre. Comme le classement, elle
--     est ouverte à tous et ne montre que les membres qui ont accepté d'y apparaître.
--   - podium_records : les records de ces membres, triés une seule fois pour les deux
--     fonctions. Elle n'est ouverte à personne.
--
-- member_board garde les mêmes places ; elle donne en plus l'adresse de la page. Les
-- pages ouvertes avant la mise à jour ignorent cette colonne. Aucune donnée existante
-- n'est modifiée.
--
-- Demande 20261223170000_public_board.sql. Conception, tests, vérification et retour
-- en arrière : docs/superpowers/specs/2026-12-23-page-membre/
-- =============================================================================
begin;

-- Ne pas attendre indéfiniment une lecture en cours.
set local lock_timeout = '5s';

alter table public.podium_members
  add column page_id uuid not null default gen_random_uuid() unique;

create table public.member_pages (
  user_id uuid primary key references auth.users (id) on delete cascade,
  -- JPEG en base64, réduit par le navigateur (js/member-page.js) : environ 50 Ko.
  photo text check (char_length(photo) <= 120000 and photo ~ '^[A-Za-z0-9+/]+=*$'),
  bio text check (char_length(bio) between 1 and 1000),
  show_age boolean not null default false,
  show_height boolean not null default false,
  show_weight boolean not null default false
);

alter table public.member_pages enable row level security;
create policy "Page : lecture par son propriétaire"
  on public.member_pages for select to authenticated
  using ((select auth.uid()) = user_id);
create policy "Page : ajout par son propriétaire"
  on public.member_pages for insert to authenticated
  with check ((select auth.uid()) = user_id);
create policy "Page : modification par son propriétaire"
  on public.member_pages for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
revoke all on public.member_pages from public, anon, authenticated, service_role;
grant select, insert, update on public.member_pages to authenticated;

-- Membres qui ont accepté d'apparaître, à partir de 18 ans. « marks » : leurs records,
-- en kg ou en secondes, sans ceux qui sont impossibles.
create function public.podium_records()
returns table (
  user_id uuid, page_id uuid, pseudonym text, sex text, age integer, division text, marks jsonb
)
language sql
stable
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
  members as (
    select m.user_id, m.page_id, p.sex,
      -- Le nom du compte, relu à chaque fois. Sans les caractères invisibles ou qui
      -- inversent le sens de lecture : ils serviraient à imiter un autre nom.
      coalesce(nullif(pg_catalog.btrim(pg_catalog.regexp_replace(p.display_name,
        '[\u0001-\u001f\u007f-\u009f\u00ad\u061c\u180e\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]',
        '', 'g')), ''), 'Athlète') as pseudonym,
      coalesce(
        pg_catalog.date_part('year', pg_catalog.age(current_date, p.birth_date)), p.age)::integer as age,
      h.data,
      -- Course en duo : ce n'est pas le temps d'une seule personne, donc aucune division.
      -- Le contenu est écrit par le membre : une forme inattendue donne null, jamais une
      -- erreur qui priverait tout le monde du classement.
      case when coalesce(h.data #>> '{profile,format}', 'solo') = 'solo'
        then coalesce(h.data #>> '{profile,division}', 'open') end as division
    from public.podium_members as m
    join public.profiles as p on p.id = m.user_id
    left join public.hyrox_race_data as h on h.user_id = m.user_id
  )
  select m.user_id, m.page_id, m.pseudonym, m.sex, m.age, m.division,
    pg_catalog.jsonb_strip_nulls(pg_catalog.jsonb_build_object(
      'squat', case when r.squat_kg <= b.squat then r.squat_kg end,
      'bench', case when r.bench_kg <= b.bench then r.bench_kg end,
      'deadlift', case when r.deadlift_kg <= b.deadlift then r.deadlift_kg end,
      'fiveKm', case when r.five_km_seconds >= b.five_km then r.five_km_seconds end,
      'tenKm', case when r.ten_km_seconds >= b.ten_km then r.ten_km_seconds end,
      'halfMarathon',
        case when r.half_marathon_seconds >= b.half_marathon then r.half_marathon_seconds end,
      'marathon', case when r.marathon_seconds >= b.marathon then r.marathon_seconds end
    )) || coalesce((
      select pg_catalog.jsonb_object_agg(f.skill, t.seconds)
      from floors as f
      cross join lateral (
        select case f.skill when 'hyrox' then r.hyrox_seconds::numeric
          else (pg_catalog.jsonb_path_query_first(
            m.data,
            '$.segments[*] ? (@.kind == "station" && @.id == $skill).seconds ? (@.type() == "number")',
            pg_catalog.jsonb_build_object('skill', f.skill), true) #>> '{}')::numeric end
      ) as t (seconds)
      where m.division is not null and t.seconds between f.seconds and 86400
    ), '{}')
  from members as m
  left join public.performances as r on r.user_id = m.user_id
  join bounds as b on b.sex = case m.sex when 'femme' then 'femme' else 'homme' end
  -- Comme les autres classements : à partir de 18 ans.
  where m.age >= 18
$$;
revoke all on function public.podium_records() from public, anon, authenticated, service_role;

-- Une colonne de plus : la fonction doit être recréée.
drop function public.member_board(text, text, text);
create function public.member_board(
  of_skill text, of_category text default null, of_division text default null
)
returns table (
  place bigint, pseudonym text, is_me boolean, load_kg numeric, seconds integer, page_id uuid
)
language sql
stable
security definer
set search_path = ''
as $$
  with scores as (
    select r.user_id, r.page_id, r.pseudonym,
      case
        when of_skill = 'total' then (r.marks ->> 'squat')::numeric
          + (r.marks ->> 'bench')::numeric + (r.marks ->> 'deadlift')::numeric
        when of_skill in ('squat', 'bench', 'deadlift') then (r.marks ->> of_skill)::numeric
      end as load,
      case when of_skill not in ('squat', 'bench', 'deadlift')
        then (r.marks ->> of_skill)::numeric end as time
    from public.podium_records() as r
    where (of_category is null or r.sex = of_category)
      -- Les courses à pied et la force n'ont pas de division.
      and (of_division is null or r.division = of_division
        or of_skill in ('total', 'squat', 'bench', 'deadlift',
          'fiveKm', 'tenKm', 'halfMarathon', 'marathon'))
  ),
  board as (
    select pg_catalog.rank() over (order by s.load desc, s.time) as place, s.pseudonym,
      coalesce(s.user_id = (select auth.uid()), false) as is_me, s.load, s.time, s.page_id
    from scores as s
    where s.load is not null or s.time is not null
  )
  select b.place, b.pseudonym, b.is_me, b.load, b.time::integer, b.page_id
  from board as b
  where b.place <= 50 or b.is_me
  order by b.place, lower(b.pseudonym)
$$;
revoke all on function public.member_board(text, text, text)
  from public, anon, authenticated, service_role;
grant execute on function public.member_board(text, text, text) to authenticated, anon;

-- La page d'un membre. null : adresse inconnue, ou membre qui n'apparaît plus.
create function public.member_page(of_page uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select pg_catalog.jsonb_build_object(
    'pseudonym', r.pseudonym,
    'is_me', coalesce(r.user_id = (select auth.uid()), false),
    'sex', case when r.sex in ('homme', 'femme') then r.sex end,
    'division', r.division,
    'marks', r.marks,
    'photo', m.photo,
    'bio', m.bio,
    'age', case when m.show_age then r.age end,
    'height_cm', case when m.show_height then p.height_cm end,
    'weight_kg', case when m.show_weight then p.weight_kg end
  )
  from public.podium_records() as r
  join public.profiles as p on p.id = r.user_id
  left join public.member_pages as m on m.user_id = r.user_id
  where r.page_id = of_page
$$;
revoke all on function public.member_page(uuid) from public, anon, authenticated, service_role;
grant execute on function public.member_page(uuid) to authenticated, anon;

-- « Effacer mes données en ligne » efface aussi la page.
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
  delete from public.member_pages where user_id = me;
  delete from public.ranking_results where user_id = me;
  delete from public.ranking_choices where user_id = me;
  delete from public.ranking_performances where user_id = me;
end;
$$;

commit;
