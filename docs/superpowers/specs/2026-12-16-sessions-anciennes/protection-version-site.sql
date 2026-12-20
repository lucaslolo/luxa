-- LUXA FIT — Refus des écritures d'une version trop ancienne du site.
-- PRÉPARÉ, NON EXÉCUTÉ. À n'installer qu'avec l'accord du propriétaire,
-- APRÈS la mise en ligne du site qui envoie l'en-tête x-luxa-client
-- (js/account.js, APP_VERSION = 1) et le rechargement des appareils.
--
-- Principe : le site envoie sa version dans l'en-tête x-luxa-client de chaque
-- requête. PostgREST copie les en-têtes dans request.headers, que ce
-- déclencheur lit. Une création ou modification envoyée par l'API sans
-- en-tête, ou avec une version < 1, est refusée (P0001, message commençant par
-- « luxa-client-outdated ») avant toute écriture. La transaction est annulée.
--
-- Restent permis :
--   - les effacements (« Effacer mes données en ligne ») : aucun déclencheur
--     sur DELETE ;
--   - le changement du seul nom affiché (profiles.display_name) ;
--   - toute écriture hors API (inscription par handle_new_user, SQL Editor,
--     migrations) : request.headers n'y existe pas.
--
-- Ne change ni les tables, ni les données, ni les règles d'accès (RLS), ni
-- les droits. SECURITY INVOKER : la fonction ne lit aucune table.
-- Limite : l'en-tête est fourni par le navigateur et peut être falsifié ; un
-- membre ne peut de toute façon écrire que ses propres lignes (RLS). C'est une
-- protection contre un ancien code, pas contre un attaquant.
-- Pour relever la version minimale plus tard : remplacer 1 par la nouvelle
-- valeur (create or replace function), dans une nouvelle migration.

begin;

-- Ne pas attendre indéfiniment si une écriture du site est en cours : au-delà
-- de 5 secondes, erreur « lock timeout » et rien n'est installé.
set local lock_timeout = '5s';

create or replace function public.require_current_client()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  headers text := current_setting('request.headers', true);
  version text;
begin
  -- Écriture hors API : rien à vérifier.
  if headers is null or headers = '' then
    return new;
  end if;
  -- Changement du seul nom affiché : sans risque, permis à toute version.
  if tg_table_name = 'profiles' and tg_op = 'UPDATE'
     and (to_jsonb(new) - 'display_name' - 'updated_at')
       = (to_jsonb(old) - 'display_name' - 'updated_at') then
    return new;
  end if;
  version := headers::json ->> 'x-luxa-client';
  if version is null or version !~ '^[0-9]{1,9}$' or version::int < 1 then
    raise exception using
      errcode = 'P0001',
      message = 'luxa-client-outdated : version du site trop ancienne, recharge la page',
      hint = 'Actualise la page : tes données restent sur ton appareil.';
  end if;
  return new;
end;
$$;

-- Une fonction de déclencheur ne s'appelle pas directement ; droits retirés
-- par prudence, comme pour les autres fonctions du projet.
revoke all on function public.require_current_client() from public, anon, authenticated;

-- Avant set_updated_at (ordre alphabétique des noms : « require » < « set »),
-- sur les six tables synchronisées, pour INSERT et UPDATE seulement.
create trigger profiles_require_current_client
  before insert or update on public.profiles
  for each row execute function public.require_current_client();
create trigger performances_require_current_client
  before insert or update on public.performances
  for each row execute function public.require_current_client();
create trigger hyrox_race_data_require_current_client
  before insert or update on public.hyrox_race_data
  for each row execute function public.require_current_client();
create trigger training_goals_require_current_client
  before insert or update on public.training_goals
  for each row execute function public.require_current_client();
create trigger training_log_require_current_client
  before insert or update on public.training_log
  for each row execute function public.require_current_client();
create trigger nutrition_require_current_client
  before insert or update on public.nutrition
  for each row execute function public.require_current_client();

commit;
