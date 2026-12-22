-- Arrête la sauvegarde quotidienne et SUPPRIME TOUTES LES COPIES.
-- À exécuter par le propriétaire, dans le SQL Editor de Supabase.
begin;

select cron.unschedule('luxa-daily-backup');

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
  delete from auth.users where id = me;
end;
$$;

drop schema backups cascade;

commit;
