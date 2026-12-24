-- =============================================================================
-- LUXA FIT : vrai rang Musculation sur la page d'un membre
--
--   - member_pages.show_muscle_rank : le membre choisit de le montrer. Non au départ.
--   - muscle_rank : le rang des dernières notes complètes d'un journal. Elle n'est
--     ouverte à personne.
--   - member_page : donne en plus ce rang, jamais les notes ni leur moyenne.
--
-- Aucune donnée existante n'est modifiée. Le site déjà en ligne ignore ces ajouts.
--
-- Demande 20261223210000_member_pages.sql. Conception, tests et retour en arrière :
-- docs/superpowers/specs/2026-12-23-page-membre/
-- =============================================================================
begin;

-- Ne pas attendre indéfiniment une lecture en cours.
set local lock_timeout = '5s';

alter table public.member_pages
  add column show_muscle_rank boolean not null default false;

-- Mêmes règles que scoreAssessment et latestComplete (js/physique-engine.js), comparées
-- par le test. Le journal est écrit par le membre : une forme inattendue est ignorée,
-- jamais une erreur.
create function public.muscle_rank(log jsonb)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
      when n.total >= 10 * n.count then 'ultime'
      when n.total >= 9 * n.count then 'chad'
      when n.total >= 7.5 * n.count then 'champion'
      when n.total >= 6 * n.count then 'elite'
      when n.total >= 4.5 * n.count then 'or'
      when n.total >= 3 * n.count then 'argent'
      else 'bronze'
    end
  from pg_catalog.jsonb_array_elements(
    case when pg_catalog.jsonb_typeof(log -> 'assessments') = 'array'
      then log -> 'assessments' else '[]' end) as a (entry)
  cross join lateral (
    select sum(v.note) as total, count(*) as count, count(*) filter (where g.is_major) as majors
    from (values
      ('chest', true), ('back', true), ('shoulders', true), ('quads', true),
      ('hamstrings', true), ('glutes', true), ('biceps', false), ('triceps', false),
      ('forearms', false), ('abs', false), ('calves', false)
    ) as g (name, is_major)
    cross join lateral (
      select case when pg_catalog.jsonb_typeof(a.entry #> array['muscles', g.name]) = 'number'
        then (a.entry #>> array['muscles', g.name])::numeric end
    ) as v (note)
    where v.note between 1 and 10 and v.note = pg_catalog.trunc(v.note)
  ) as n
  -- Complète : les six grands groupes sont notés.
  where n.majors = 6
    and pg_catalog.jsonb_typeof(a.entry -> 'on') = 'string'
    and pg_catalog.jsonb_typeof(a.entry -> 'at') = 'string'
    and pg_catalog.jsonb_typeof(a.entry -> 'id') = 'string'
  order by a.entry ->> 'on' collate "C" desc, a.entry ->> 'at' collate "C" desc,
    a.entry ->> 'id' collate "C" desc
  limit 1
$$;
revoke all on function public.muscle_rank(jsonb) from public, anon, authenticated, service_role;

-- Mêmes paramètres : ses droits sont gardés.
create or replace function public.member_page(of_page uuid)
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
    'weight_kg', case when m.show_weight then p.weight_kg end,
    'muscle_rank', case when m.show_muscle_rank then (
      select public.muscle_rank(l.data) from public.training_log as l
      where l.user_id = r.user_id) end
  )
  from public.podium_records() as r
  join public.profiles as p on p.id = r.user_id
  left join public.member_pages as m on m.user_id = r.user_id
  where r.page_id = of_page
$$;

commit;
