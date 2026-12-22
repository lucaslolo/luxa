-- Inscriptions fermées : sans le code d'invitation, aucun compte ne se crée.
-- Le contrôle est dans la base : passer à côté du site ne le contourne pas.
--
-- Le dépôt est public : le code n'y figure jamais. La migration en tire un au
-- hasard ; il se lit et se change dans Supabase (Table Editor →
-- invitation_code → code). Les comptes existants ne sont pas concernés.
--
-- Installé inactif : passer `active` à true une fois le site publié avec son
-- champ « code d'invitation ». `active` à false rouvre les inscriptions.

create table public.invitation_code (
  -- Une seule ligne possible.
  id boolean primary key default true check (id),
  code text not null
    check (length(regexp_replace(code, '[^A-Za-z0-9]', '', 'g')) between 8 and 60),
  active boolean not null default false
);

-- Aucune politique et aucun droit : illisible depuis le site, même connecté.
alter table public.invitation_code enable row level security;
revoke all on public.invitation_code from public, anon, authenticated;

insert into public.invitation_code (code)
values ('LUXA-' || upper(encode(extensions.gen_random_bytes(5), 'hex')));

create function public.check_invitation_code()
returns trigger
language plpgsql
security definer
set search_path to ''
as $$
declare
  expected text;
  is_active boolean;
  given text := new.raw_user_meta_data ->> 'invitation_code';
begin
  -- Le code ne reste pas dans la fiche du membre.
  if jsonb_typeof(new.raw_user_meta_data) = 'object' then
    new.raw_user_meta_data := new.raw_user_meta_data - 'invitation_code';
  end if;

  select i.code, i.active into expected, is_active from public.invitation_code i;
  if is_active is false then
    return new;
  end if;

  -- Majuscules, espaces et tirets ne comptent pas. Ligne absente : refus.
  if upper(regexp_replace(given, '[^A-Za-z0-9]', '', 'g'))
     = upper(regexp_replace(expected, '[^A-Za-z0-9]', '', 'g')) then
    return new;
  end if;
  raise exception using
    errcode = 'P0001',
    message = 'luxa-invitation-refused : code d''invitation absent ou faux';
end;
$$;

revoke all on function public.check_invitation_code() from public, anon, authenticated;

create trigger check_invitation_code
  before insert on auth.users
  for each row execute function public.check_invitation_code();
