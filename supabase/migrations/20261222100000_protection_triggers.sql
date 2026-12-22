-- =============================================================================
-- LUXA FIT : déclencheurs de protection, jusqu'ici absents des migrations
--
-- Deux protections ont été installées en production depuis le SQL Editor, sans
-- migration. Une base recréée depuis ce dossier ne les avait donc pas :
--   - training_log_keep_format : une ancienne version du site ne peut pas
--     réécrire un journal marqué « format » ;
--   - <table>_require_current_client : une écriture de l'API sans l'en-tête
--     x-luxa-client, ou avec une version < 1, est refusée.
--
-- INUTILE EN PRODUCTION : elles y sont déjà. Relancer ce fichier n'y changerait
-- rien (mêmes fonctions, mêmes déclencheurs). À exécuter sur une base neuve,
-- après les migrations précédentes.
--
-- Origine et explications :
--   docs/superpowers/specs/2026-12-14-historique-sportif/protection-ancien-onglet.sql
--   docs/superpowers/specs/2026-12-16-sessions-anciennes/protection-version-site.md
-- Aucune table, donnée, règle RLS ni aucun droit sur les tables ne change.
-- =============================================================================
begin;

-- Ne pas attendre indéfiniment si une écriture du site est en cours.
set local lock_timeout = '5s';

-- -----------------------------------------------------------------------------
-- Journal : la marque « format » ne recule jamais.
-- -----------------------------------------------------------------------------
create or replace function public.keep_training_log_format()
returns trigger
language plpgsql
-- Droits de l'utilisateur qui écrit (pas de security definer), et aucun schéma
-- implicite : la fonction ne peut rien lire ni écrire d'autre.
security invoker
set search_path = ''
as $$
begin
  -- Journal déjà marqué : l'envoi doit porter une marque au moins égale.
  if jsonb_typeof(old.data -> 'format') = 'number'
    and (
      jsonb_typeof(new.data -> 'format') is distinct from 'number'
      or (new.data ->> 'format')::numeric < (old.data ->> 'format')::numeric
    )
  then
    raise exception 'Version du site trop ancienne : recharge la page'
      using errcode = 'P0001',
        hint = 'Recharge la page pour retrouver la dernière version du site.';
  end if;
  return new;
end;
$$;

comment on function public.keep_training_log_format() is
  'Refuse qu''une ancienne version du site réécrive un journal marqué « format » (voir js/account.js, restoreLog).';

-- Personne n'a besoin d'appeler la fonction directement : seul le
-- déclencheur l'utilise.
revoke execute on function public.keep_training_log_format() from public, anon, authenticated;

-- Avant la modification : un refus annule la requête entière. Les insertions et
-- les suppressions ne sont pas concernées.
create or replace trigger training_log_keep_format
  before update on public.training_log
  for each row execute function public.keep_training_log_format();

-- -----------------------------------------------------------------------------
-- Version du site exigée pour écrire par l'API. L'en-tête vient du navigateur et
-- peut être falsifié : protection contre un ancien code, pas contre un attaquant
-- (le RLS reste la sécurité). Pour relever la version minimale : nouvelle
-- migration avec « create or replace function ».
-- -----------------------------------------------------------------------------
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

-- Avant set_updated_at (ordre alphabétique : « require » < « set »), pour INSERT
-- et UPDATE seulement : les effacements restent permis.
create or replace trigger profiles_require_current_client
  before insert or update on public.profiles
  for each row execute function public.require_current_client();
create or replace trigger performances_require_current_client
  before insert or update on public.performances
  for each row execute function public.require_current_client();
create or replace trigger hyrox_race_data_require_current_client
  before insert or update on public.hyrox_race_data
  for each row execute function public.require_current_client();
create or replace trigger training_goals_require_current_client
  before insert or update on public.training_goals
  for each row execute function public.require_current_client();
create or replace trigger training_log_require_current_client
  before insert or update on public.training_log
  for each row execute function public.require_current_client();
create or replace trigger nutrition_require_current_client
  before insert or update on public.nutrition
  for each row execute function public.require_current_client();

commit;
