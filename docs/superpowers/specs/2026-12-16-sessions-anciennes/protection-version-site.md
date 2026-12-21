# Protection côté base contre les anciennes versions du site

**État : installé et vérifié en production le 20 décembre 2026 (13:00:35 UTC).** Testé avant cela sur PostgreSQL local (PGlite). Le reste de ce document date de la préparation.

## Problème

Un onglet ouvert garde le code qu'il a chargé. Une ancienne version du site peut donc continuer à écrire dans le compte après une mise en ligne :

- avant le lot S : `upsert` sans condition, qui écrase une ligne plus récente ou recrée une ligne effacée ;
- toute future version dépassée : elle ne connaît pas les nouveaux champs ou les nouvelles règles.

Un bandeau côté site (`version.json`) ne protège que les versions qui contiennent ce bandeau. Seule la base peut arrêter un code déjà chargé.

## Solution

- Le site envoie `x-luxa-client: <APP_VERSION>` avec chaque requête (`js/account.js`, `global.headers`).
- PostgREST copie les en-têtes dans `request.headers`.
- Le déclencheur `require_current_client` (BEFORE INSERT OR UPDATE sur `profiles`, `performances`, `hyrox_race_data`, `training_goals`, `training_log`, `nutrition`) refuse une écriture de l'API sans en-tête ou avec une version < 1 : `P0001`, message `luxa-client-outdated : …`, avant toute écriture.
- Restent permis : les effacements, le changement du seul nom affiché, et toute écriture hors API (inscription, SQL Editor, migrations).

## Fichiers

| Fichier                                    | Rôle                                                                  |
| ------------------------------------------ | --------------------------------------------------------------------- |
| `protection-version-site.sql`              | installation (une transaction, attente de verrou limitée à 5 s)       |
| `protection-version-site-retour.sql`       | retour arrière, relançable                                            |
| `protection-version-site-verification.sql` | vérification stricte, lecture seule : 7 contrôles « ok » ou « échec » |
| `test-protection-console.js`               | test depuis la console du navigateur, par PostgREST, sans rien écrire |
| `test-protection-version.mjs`              | 21 vérifications sur PostgreSQL 17 en mémoire                         |

## Ordre obligatoire

1. Mettre en ligne le site qui envoie l'en-tête (branche `fix/legacy-session-protection`).
2. Recharger le site sur tous les appareils (procédure pour les membres).
3. Avec l'accord du propriétaire : exécuter `protection-version-site.sql` dans le SQL Editor.
4. Exécuter `protection-version-site-verification.sql` (7 lignes « ok »), puis `test-protection-console.js` depuis un navigateur à jour. Aucune séance ni aucune donnée n'est écrite : voir [`procedure-installation.md`](procedure-installation.md).

Installer le SQL **avant** l'étape 1 bloquerait toutes les écritures du site actuel (aucune perte : elles resteraient sur les appareils, signalées « à envoyer »).

## Retour arrière

`protection-version-site-retour.sql` retire les six déclencheurs et la fonction. Il ne touche à aucune donnée, table, règle d'accès, droit, ni aux déclencheurs existants. Le site à jour continue de fonctionner : l'en-tête est simplement ignoré.

## Ce que les tests locaux vérifient

Installation sans modification des données ; site à jour (création, modification conditionnelle, upsert) ; lot S et code d'avant le lot S refusés sans rien changer ; en-têtes invalides ; données effacées jamais recréées par une ancienne version ; nom affiché et effacement permis ; isolation entre membres (RLS) ; inscription et écritures hors API ; coexistence avec `training_log_keep_format` ; envoi conditionnel intact ; annulation de toute la transaction ; un membre ne peut ni désactiver ni supprimer la protection ; retour arrière (données et autres déclencheurs intacts, relançable) ; réinstallation ; attente de verrou locale à la transaction et installation interrompue sans trace ; vérification stricte (avant installation, après installation, chaque anomalie nommée par son contrôle, 8 déclencheurs d'avant intacts après le retour arrière) ; requêtes du test console toujours refusées, sans écriture, avec des codes distincts selon l'en-tête.

Pour lancer les tests :

```
npm i --prefix <dossier temporaire> @electric-sql/pglite@0.3
node test-protection-version.mjs <dossier temporaire>
```

## Limites

- **L'en-tête est fourni par le navigateur, donc falsifiable.** Un membre ne peut de toute façon écrire que ses propres lignes (RLS). C'est une protection contre un ancien code, pas contre un attaquant.
- **Tests automatiques sur PGlite seulement.** La production n'a été contrôlée qu'à l'installation (vérification stricte et test console). PGlite reproduit PostgreSQL, pas PostgREST : le passage de l'en-tête jusqu'à `request.headers` vient de la documentation de PostgREST (en-têtes en JSON, noms en minuscules). `test-protection-console.js` le vérifie en production, juste après l'installation, sans rien écrire. Le navigateur est autorisé à l'envoyer : vérifié sur le serveur de production par une requête préalable `OPTIONS`, sans données.
- **Relever la version minimale** demande une nouvelle migration (`create or replace function`). À réserver aux changements qui rendent une ancienne version dangereuse.
- **Une session du lot S** (sans en-tête) sera refusée elle aussi après l'installation. Ses données restent sur l'appareil jusqu'au rechargement. Le lot S n'a pas de bandeau : il affiche seulement l'erreur sur la page Compte.
