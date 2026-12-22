-- =============================================================================
-- LUXA FIT : copies de sauvegarde des données des membres
--
-- Une copie contient les lignes de chaque table de « public » reliée à
-- auth.users, membre par membre. Une future table reliée à auth.users est donc
-- copiée sans rien changer ici. L'adresse e-mail et la date de création du
-- compte sont copiées aussi, jamais le mot de passe.
--
-- Les copies restent 14 jours. Elles sont dans le schéma « backups », fermé aux
-- membres, à la clé publique et à la clé de service : seul le propriétaire de la
-- base les lit. Supprimer son compte efface aussi ses copies, tout de suite.
--
-- Ne protège pas de la perte du projet Supabase entier : les copies sont dans la
-- même base. Restauration et vérification :
-- docs/superpowers/specs/2026-12-22-sauvegardes/README.md
-- =============================================================================

create schema backups;
revoke all on schema backups from public;

create table backups.copies (
  id bigint generated always as identity primary key,
  taken_at timestamptz not null default now(),
  tables text[] not null
);

create table backups.member_rows (
  copy_id bigint not null references backups.copies (id) on delete cascade,
  table_name text not null,
  user_id uuid not null,
  rows jsonb not null,
  primary key (copy_id, table_name, user_id)
);

alter table backups.copies enable row level security;
alter table backups.member_rows enable row level security;
revoke all on all tables in schema backups from public;

-- Tables à copier, avec la colonne qui désigne le membre. Celles qui dépendent
-- d'une autre table de « public » viennent après, pour la restauration.
create function backups.member_tables()
returns table (table_name text, user_column text, place bigint)
language sql
stable
set search_path = ''
as $$
  select c.relname::text, a.attname::text,
    row_number() over (order by exists (
      select 1 from pg_catalog.pg_constraint as other
      where other.conrelid = c.oid and other.contype = 'f' and other.confrelid <> c.oid
        and other.confrelid <> 'auth.users'::regclass
    ), c.relname)
  from pg_catalog.pg_constraint as k
  join pg_catalog.pg_class as c on c.oid = k.conrelid
  join pg_catalog.pg_attribute as a on a.attrelid = c.oid and a.attnum = k.conkey[1]
  where k.contype = 'f' and k.confrelid = 'auth.users'::regclass
    and c.relnamespace = 'public'::regnamespace
$$;

-- Fait une copie et renvoie son numéro. Une seule requête lit toutes les tables :
-- elles sont donc copiées dans leur état au même instant.
create function backups.take_copy()
returns bigint
language plpgsql
set search_path = ''
as $$
declare
  copy bigint;
  source text;
begin
  insert into backups.copies (tables)
  select array_agg(t.table_name order by t.place) from backups.member_tables() as t
  returning id into copy;

  select string_agg(format(
    'select %L::text, r.%I, jsonb_agg(to_jsonb(r)) from public.%I as r group by r.%I',
    t.table_name, t.user_column, t.table_name, t.user_column), ' union all ')
  into source from backups.member_tables() as t;

  execute 'insert into backups.member_rows (copy_id, table_name, user_id, rows) '
    || 'select $1, s.* from (' || source
    || ' union all select ''auth.users'', u.id, jsonb_build_array(jsonb_build_object('
    || '''email'', u.email, ''created_at'', u.created_at)) from auth.users as u'
    || ') as s' using copy;
  return copy;
end;
$$;

-- Travail quotidien : une copie, puis l'effacement de celles de plus de 14 jours.
-- Au-delà de 200 Mo (le forfait gratuit bloque la base à 500 Mo), les plus
-- anciennes partent plus tôt, mais il en reste toujours trois.
create function backups.run_daily()
returns void
language plpgsql
set search_path = ''
as $$
begin
  perform backups.take_copy();
  delete from backups.copies where taken_at < now() - interval '14 days';
  while (select sum(pg_column_size(m.rows)) from backups.member_rows as m) > 200 * 1024 * 1024
    and (select count(*) from backups.copies) > 3
  loop
    delete from backups.copies where id = (select min(id) from backups.copies);
  end loop;
end;
$$;

-- Remet toutes les données d'un membre dans l'état d'une copie, et renvoie le
-- numéro de la copie faite juste avant, qui permet de revenir en arrière.
-- « target » sert quand le membre a dû recréer son compte : c'est son nouvel
-- identifiant.
create function backups.restore_member(copy bigint, member uuid, target uuid default null)
returns bigint
language plpgsql
set search_path = ''
as $$
declare
  owner uuid := coalesce(target, member);
  before_restore bigint;
  item record;
  saved jsonb;
  columns text;
begin
  if not exists (select 1 from backups.member_rows as m
    where m.copy_id = copy and m.user_id = member) then
    raise exception 'La copie % ne contient pas ce membre', copy;
  end if;
  if not exists (select 1 from auth.users as u where u.id = owner) then
    raise exception 'Le compte % n''existe plus : le membre doit d''abord le recréer', owner;
  end if;
  before_restore := backups.take_copy();

  for item in
    select t.* from backups.member_tables() as t
    where t.table_name = any (
      (select c.tables from backups.copies as c where c.id = copy)::text[])
    order by t.place
  loop
    -- Sans cela, les déclencheurs changeraient les dates et ajouteraient des
    -- lignes à l'historique. Les clés étrangères restent vérifiées.
    execute format('alter table public.%I disable trigger user', item.table_name);
    execute format('delete from public.%I where %I = $1', item.table_name, item.user_column)
      using owner;
    select m.rows into saved from backups.member_rows as m
    where m.copy_id = copy and m.table_name = item.table_name and m.user_id = member;
    if saved is not null then
      -- Une colonne ajoutée depuis la copie garde sa valeur par défaut.
      select string_agg(quote_ident(a.attname), ', ' order by a.attnum) into columns
      from pg_catalog.pg_attribute as a
      where a.attrelid = format('public.%I', item.table_name)::regclass
        and a.attnum > 0 and not a.attisdropped and a.attgenerated = ''
        and saved -> 0 ? a.attname;
      execute format(
        'insert into public.%1$I (%2$s) overriding system value select %2$s '
        || 'from jsonb_populate_recordset(null::public.%1$I, '
        || '(select jsonb_agg(line || jsonb_build_object(%3$L, $2)) '
        || 'from jsonb_array_elements($1) as line))',
        item.table_name, columns, item.user_column) using saved, owner;
    end if;
    execute format('alter table public.%I enable trigger user', item.table_name);
  end loop;
  return before_restore;
end;
$$;

revoke execute on all functions in schema backups from public;

-- Supprimer son compte efface aussi ses copies de sauvegarde.
create or replace function public.delete_my_account()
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
  delete from backups.member_rows where user_id = me;
  delete from auth.users where id = me;
end;
$$;
