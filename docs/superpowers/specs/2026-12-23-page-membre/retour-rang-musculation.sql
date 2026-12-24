-- Retire le rang Musculation de la page des membres (20261223231000_muscle_rank.sql). À
-- lancer seulement après avoir remis en ligne une version du site sans ce choix. Seul le
-- choix de montrer ce rang est effacé : les notes et les pages ne changent pas.
begin;
set local lock_timeout = '5s';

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
    'weight_kg', case when m.show_weight then p.weight_kg end
  )
  from public.podium_records() as r
  join public.profiles as p on p.id = r.user_id
  left join public.member_pages as m on m.user_id = r.user_id
  where r.page_id = of_page
$$;

drop function public.muscle_rank(jsonb);
alter table public.member_pages drop column show_muscle_rank;

commit;
