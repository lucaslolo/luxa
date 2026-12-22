-- =============================================================================
-- LUXA FIT : classements Course, SBD et HYROX (lot K-4)
--
-- Trois tables en ajout seul :
--   - ranking_performances : performances déclarées par le membre ;
--   - ranking_choices : ses choix (catégorie, distances, version, objectif,
--     confirmation, retrait) ;
--   - ranking_results : résultats officiels, écrits par le serveur seulement.
-- Trois fonctions : save_ranking_results (serveur), erase_my_rankings (membre) et
-- check_ranking_limit (limite de lignes par membre).
--
-- NE PAS EXÉCUTER EN PRODUCTION sans l'accord d'installation du propriétaire :
-- ce fichier reste dans le dossier de conception, hors de supabase/migrations/.
-- Les sept tables existantes ne sont pas modifiées. Une seule transaction : en
-- cas d'erreur, rien n'est installé.
--
-- Conception : ../k2/database.md. Écarts, tests et limites : README.md.
-- Vérification : verification.sql. Retour en arrière : retour-arriere.sql.
-- =============================================================================
begin;

-- Ne pas attendre indéfiniment : les clés étrangères verrouillent auth.users.
set local lock_timeout = '5s';

-- -----------------------------------------------------------------------------
-- Performances déclarées. Les bornes sont celles du format : les alertes et les
-- limites des performances impossibles appartiennent à js/ranking-engine.js.
-- -----------------------------------------------------------------------------
create table public.ranking_performances (
  user_id uuid not null references auth.users (id) on delete cascade,
  id uuid not null,
  discipline text not null,
  event text not null,
  category text not null check (category in ('homme', 'femme')),
  performed_on date not null check (performed_on >= date '1970-01-01'),
  age smallint not null check (age between 14 and 99),
  -- « numeric » sans précision : numeric(5, 1) arrondirait la saisie avant le
  -- contrôle (102,46 kg deviendrait 102,5 kg) au lieu de la refuser.
  body_weight_kg numeric check (
    body_weight_kg between 30 and 300 and body_weight_kg * 10 = trunc(body_weight_kg * 10)),
  load_kg numeric check (
    load_kg > 0 and load_kg <= 1000 and load_kg * 2 = trunc(load_kg * 2)),
  seconds integer check (seconds between 1 and 359999),
  context text check (context in ('isolated', 'competition')),
  division text check (division in ('open', 'pro')),
  conditions jsonb not null
    check (jsonb_typeof(conditions) = 'object' and char_length(conditions::text) <= 2000),
  proof text check (char_length(proof) between 1 and 500),
  -- Années à quatre chiffres : le moteur ne lit pas les autres, ni « infinity ».
  noted_at timestamptz not null check (
    noted_at >= timestamptz '1970-01-01 00:00:00+00'
    and noted_at < timestamptz '10000-01-01 00:00:00+00'),
  recorded_at timestamptz not null default clock_timestamp(),
  primary key (user_id, id),
  -- Un jour d'avance toléré : le serveur est en UTC, le membre non. Ne dépend que
  -- de la ligne : une restauration ne peut pas échouer parce que le temps a passé.
  constraint ranking_performances_not_future
    check (performed_on <= (recorded_at at time zone 'UTC')::date + 1),
  constraint ranking_performances_event check (
    (discipline = 'running' and event in ('fiveKm', 'tenKm', 'halfMarathon', 'marathon'))
    or (discipline = 'strength' and event in ('squat', 'bench', 'deadlift'))
    or (discipline = 'hyrox' and event in (
      'skiErg', 'sledPush', 'sledPull', 'burpees',
      'row', 'farmersCarry', 'sandbagLunges', 'wallBalls'))
  ),
  constraint ranking_performances_measure check (
    case discipline
      when 'strength' then load_kg is not null and body_weight_kg is not null and seconds is null
      else seconds is not null and load_kg is null and body_weight_kg is null
    end
  ),
  constraint ranking_performances_hyrox check (
    case discipline
      when 'hyrox' then context is not null and division is not null
      else context is null and division is null
    end
  )
);

-- -----------------------------------------------------------------------------
-- Choix du membre. Corriger ou retirer une performance = ajouter un choix.
-- -----------------------------------------------------------------------------
create table public.ranking_choices (
  user_id uuid not null references auth.users (id) on delete cascade,
  id uuid not null,
  kind text not null check (kind in
    ('category', 'distances', 'version', 'target', 'confirmation', 'withdrawal')),
  discipline text check (discipline in ('running', 'strength', 'hyrox')),
  performance_id uuid,
  value jsonb not null
    check (jsonb_typeof(value) = 'object' and char_length(value::text) <= 500),
  noted_at timestamptz not null check (
    noted_at >= timestamptz '1970-01-01 00:00:00+00'
    and noted_at < timestamptz '10000-01-01 00:00:00+00'),
  recorded_at timestamptz not null default clock_timestamp(),
  primary key (user_id, id),
  -- Le couple (membre, performance) interdit de désigner la ligne d'un autre.
  foreign key (user_id, performance_id)
    references public.ranking_performances (user_id, id) on delete cascade,
  constraint ranking_choices_discipline
    check ((discipline is not null) = (kind in ('version', 'target'))),
  constraint ranking_choices_performance
    check ((performance_id is not null) = (kind in ('confirmation', 'withdrawal')))
);

create index ranking_choices_performance_idx
  on public.ranking_choices (user_id, performance_id)
  where performance_id is not null;

-- -----------------------------------------------------------------------------
-- Résultats officiels : une ligne par étape d'une discipline. Aucune liste de
-- rangs ici : ajouter un rang au moteur ne demande pas de migration.
-- -----------------------------------------------------------------------------
create table public.ranking_results (
  user_id uuid not null references auth.users (id) on delete cascade,
  discipline text not null check (discipline in ('running', 'strength', 'hyrox')),
  position integer not null check (position > 0),
  cause text not null check (cause in (
    'performance', 'confirmation', 'withdrawal', 'correction', 'distances',
    'category', 'version', 'recalculation', 'batch')),
  covers uuid[] not null,
  reference_version text check (char_length(reference_version) between 1 and 40),
  reference_state text check (reference_state in ('candidate', 'official')),
  engine_version smallint not null check (engine_version > 0),
  assessments jsonb not null check (jsonb_typeof(assessments) = 'array'),
  standing jsonb not null check (jsonb_typeof(standing) = 'object'),
  computed_at timestamptz not null default clock_timestamp(),
  primary key (user_id, discipline, position),
  constraint ranking_results_covers
    check ((cardinality(covers) = 0) = (cause = 'recalculation')),
  constraint ranking_results_reference
    check ((reference_version is null) = (reference_state is null))
);

-- -----------------------------------------------------------------------------
-- RLS : chaque membre ne voit et n'ajoute que ses lignes. Aucune politique
-- d'ajout sur ranking_results : service_role n'est pas soumis au RLS.
-- -----------------------------------------------------------------------------
alter table public.ranking_performances enable row level security;
alter table public.ranking_choices enable row level security;
alter table public.ranking_results enable row level security;

create policy "Classements, performances : lecture par son propriétaire"
  on public.ranking_performances for select to authenticated
  using ((select auth.uid()) = user_id);
create policy "Classements, performances : ajout par son propriétaire"
  on public.ranking_performances for insert to authenticated
  with check ((select auth.uid()) = user_id);
create policy "Classements, choix : lecture par son propriétaire"
  on public.ranking_choices for select to authenticated
  using ((select auth.uid()) = user_id);
create policy "Classements, choix : ajout par son propriétaire"
  on public.ranking_choices for insert to authenticated
  with check ((select auth.uid()) = user_id);
create policy "Classements, résultats : lecture par son propriétaire"
  on public.ranking_results for select to authenticated
  using ((select auth.uid()) = user_id);

-- Tout retirer (y compris TRUNCATE, que le RLS ne filtre pas), puis accorder.
-- Ni UPDATE ni DELETE : personne ne modifie ni n'efface une ligne isolée.
revoke all on public.ranking_performances, public.ranking_choices, public.ranking_results
  from public, anon, authenticated, service_role;
grant select on public.ranking_performances, public.ranking_choices, public.ranking_results
  to authenticated, service_role;
-- recorded_at est absent : seul le serveur le remplit.
grant insert (user_id, id, discipline, event, category, performed_on, age,
  body_weight_kg, load_kg, seconds, context, division, conditions, proof, noted_at)
  on public.ranking_performances to authenticated;
grant insert (user_id, id, kind, discipline, performance_id, value, noted_at)
  on public.ranking_choices to authenticated;
grant insert on public.ranking_results to service_role;

-- -----------------------------------------------------------------------------
-- Au plus 2 000 performances et choix par membre : sans limite, un seul compte
-- pourrait remplir la base. C'est aussi le plus grand historique que la fonction
-- serveur accepte de calculer (MAX_FACTS, handler.js de ranking-validate).
--
-- Un contrôle par requête, après l'ajout : les lignes ignorées car déjà reçues ne
-- comptent pas, un renvoi reste donc possible à la limite. Sans verrou : des
-- requêtes simultanées peuvent la dépasser un peu, aucune ne passe ensuite.
-- « PT413 » : l'API répond 413 avec ce code (54000, prévu par PostgreSQL, donne 500).
-- -----------------------------------------------------------------------------
create function public.check_ranking_limit()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if exists (
    select 1
    from (select distinct user_id from added) as member
    where (select count(*) from public.ranking_performances as p where p.user_id = member.user_id)
      + (select count(*) from public.ranking_choices as c where c.user_id = member.user_id) > 2000
  ) then
    raise exception 'luxa-ranking-limit' using errcode = 'PT413';
  end if;
  return null;
end;
$$;
revoke all on function public.check_ranking_limit()
  from public, anon, authenticated, service_role;

create trigger ranking_performances_limit
  after insert on public.ranking_performances
  referencing new table as added
  for each statement execute function public.check_ranking_limit();
create trigger ranking_choices_limit
  after insert on public.ranking_choices
  referencing new table as added
  for each statement execute function public.check_ranking_limit();

-- -----------------------------------------------------------------------------
-- Enregistre les étapes calculées par la fonction serveur : toutes ou aucune.
-- Ne calcule rien.
-- -----------------------------------------------------------------------------
create function public.save_ranking_results(member uuid, steps jsonb)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  -- Un seul enregistrement ou effacement à la fois pour un membre.
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('luxa-ranking:' || member::text, 0));
  -- Données effacées depuis la lecture : rien n'est enregistré, sinon un
  -- résultat réapparaîtrait après l'effacement.
  if exists (
    -- Un fait couvert, ou une performance évaluée, n'existe plus. Une étape
    -- « recalculation » ne couvre aucun fait : ses performances sont évaluées.
    select 1
    from pg_catalog.jsonb_array_elements(steps) as step
    cross join lateral (
      select pg_catalog.jsonb_array_elements_text(step -> 'covers') as id
      union all
      select assessment ->> 'performance_id'
      from pg_catalog.jsonb_array_elements(step -> 'assessments') as assessment
    ) as fact
    where not exists (
      select 1 from public.ranking_performances p
      where p.user_id = member and p.id = fact.id::uuid)
    and not exists (
      select 1 from public.ranking_choices c
      where c.user_id = member and c.id = fact.id::uuid)
  ) or exists (
    -- L'étape précédente n'existe pas : l'historique aurait un trou.
    select 1
    from pg_catalog.jsonb_array_elements(steps) as step
    where (step ->> 'position')::integer > 1
    and not exists (
      select 1 from public.ranking_results r
      where r.user_id = member and r.discipline = step ->> 'discipline'
        and r.position = (step ->> 'position')::integer - 1)
    and not exists (
      select 1 from pg_catalog.jsonb_array_elements(steps) as other
      where other ->> 'discipline' = step ->> 'discipline'
        and (other ->> 'position')::integer = (step ->> 'position')::integer - 1)
  ) then
    raise exception 'luxa-ranking-stale' using errcode = 'P0001';
  end if;
  -- Position déjà prise par un autre calcul : la clé primaire refuse (23505).
  insert into public.ranking_results (
    user_id, discipline, position, cause, covers,
    reference_version, reference_state, engine_version, assessments, standing)
  select member, step ->> 'discipline', (step ->> 'position')::integer, step ->> 'cause',
    array(select pg_catalog.jsonb_array_elements_text(step -> 'covers')::uuid),
    step ->> 'reference_version', step ->> 'reference_state',
    (step ->> 'engine_version')::smallint, step -> 'assessments', step -> 'standing'
  from pg_catalog.jsonb_array_elements(steps) as step;
end;
$$;
revoke all on function public.save_ranking_results(uuid, jsonb)
  from public, anon, authenticated, service_role;
grant execute on function public.save_ranking_results(uuid, jsonb) to service_role;

-- -----------------------------------------------------------------------------
-- Effacement complet, demandé par le membre pour lui-même : seule façon
-- d'effacer. « security definer » car le membre n'a pas le droit DELETE ; sans
-- paramètre, il ne peut effacer que ses propres lignes.
-- -----------------------------------------------------------------------------
create function public.erase_my_rankings()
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
  delete from public.ranking_results where user_id = me;
  delete from public.ranking_choices where user_id = me;
  delete from public.ranking_performances where user_id = me;
end;
$$;
revoke all on function public.erase_my_rankings()
  from public, anon, authenticated, service_role;
grant execute on function public.erase_my_rankings() to authenticated;

commit;
