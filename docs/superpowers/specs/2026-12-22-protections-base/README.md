# Protections de la base : migrations manquantes, limites de taille, droits

**État : en production depuis le 22 décembre 2026, avec l'accord du propriétaire.** Avant l'exécution, les contrôles 1 et 2 de `verification.sql` étaient « ok ». Après, les cinq le sont, le nombre de lignes des sept tables et les politiques RLS sont inchangés. Supabase a enregistré les deux migrations sous ses propres horodatages, différents de ceux des fichiers.

## Ce que contient le lot

| Migration                                | Rôle                                                                                                                                       | En production           |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------- |
| `20261222100000_protection_triggers.sql` | Reprend `training_log_keep_format` et `require_current_client`, installés depuis le SQL Editor. Une base neuve les reçoit avec les autres. | Inutile : déjà en place |
| `20261222110000_data_size_limits.sql`    | Limite le journal à 8 Mo, les objectifs, la nutrition et les temps HYROX à 1 Mo, et les limitations du profil à 6 valeurs                  | Exécutée le 22/12/2026  |
| `20261222120000_least_privileges.sql`    | Retire aux membres connectés les droits que le site n'utilise pas (`TRUNCATE`, `REFERENCES`, `TRIGGER`, `MAINTAIN`)                        | Exécutée le 22/12/2026  |

Le site ne change pas : aucune page, aucun script, aucun numéro de version. Les deux dernières migrations sont indépendantes l'une de l'autre et des autres PR.

## Pourquoi ces limites

- **Journal, 8 Mo.** Le site le garde dans le localStorage, que les navigateurs limitent à environ 5 millions de caractères. Dans le test, un journal de cette taille pèse 6 Mo dans la base : un membre ne peut pas atteindre la limite avec le site.
- **Autres données, 1 Mo.** Elles sont bornées par le site (104 pesées, 14 jours de plats, quatre objectifs) et restent très en dessous.
- **Refus.** Au-delà, la base refuse l'écriture (`23514`) et ne change rien. Le site garde alors les données sur l'appareil et la page Compte signale l'échec, comme pour tout autre refus.

Reste sans limite : le nombre de lignes de `performance_history` (une par performance modifiée).

## Exécution en production

Fait le 22 décembre 2026. Procédure à suivre pour une autre base, dans le SQL Editor de Supabase :

1. Exécuter [`verification.sql`](verification.sql). Attendu avant : contrôles 1 et 2 « ok ». Sinon, ne pas continuer.
2. Coller tout `supabase/migrations/20261222110000_data_size_limits.sql`, puis exécuter.
3. Coller tout `supabase/migrations/20261222120000_least_privileges.sql`, puis exécuter.
4. Relancer `verification.sql`. Attendu : **5 lignes « ok »**.
5. Sur le site, connecté, vérifier que la page Compte n'affiche aucune erreur de synchronisation.

Chaque fichier est une seule transaction. En cas d'erreur, rien n'est modifié :

- « lock timeout » : une écriture du site était en cours. Relancer une minute plus tard.
- « violated by some row » : une ligne existante dépasse une limite. Ne pas insister, et regarder cette ligne avant de choisir une autre limite.
- « already exists » : le fichier a déjà été exécuté.

Retour en arrière : les commandes sont en tête de chaque fichier.

## Tests

```
npm i --prefix <dossier temporaire> @electric-sql/pglite@0.3
node test-protections.mjs <dossier temporaire>
```

13 vérifications sur PostgreSQL 17 en mémoire : protections identiques à celles de la production sur une base neuve, relance sans effet, données intactes, opérations du site permises, droits inutiles refusés, isolation entre membres, inscription, tailles exactes à la limite et un octet au-dessus, annulation complète, suppression du compte.

**Limite de ces tests** : PGlite ne reproduit ni PostgREST ni Supabase Auth. L'état de la production est contrôlé par `verification.sql`.
