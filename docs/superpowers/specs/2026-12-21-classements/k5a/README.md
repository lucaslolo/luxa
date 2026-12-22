# K-5a : validation des classements par le serveur

**État au 22 décembre 2026 : fonction installée en production**, avec l'accord du propriétaire. Seule la synchronisation des classements l'appelle ([K-5b](../k5b/README.md)).

Conception : [K-2, architecture](../k2/architecture.md), section 4, et [base de données](../k2/database.md), section 8.

## Fichiers

| Fichier                                                                          | Rôle                                                           |
| -------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| [index.ts](../../../../../supabase/functions/ranking-validate/index.ts)          | Entrée : charge le moteur du site et lit les clés              |
| [handler.js](../../../../../supabase/functions/ranking-validate/handler.js)      | Tout le comportement                                           |
| [ranking-validate.unit.mjs](../../../../../tests/unit/ranking-validate.unit.mjs) | 19 tests avec un faux Supabase, lancés par `npm run test:unit` |
| [test-supabase.mjs](test-supabase.mjs)                                           | 10 vérifications sur un Supabase local complet                 |

Aucune dépendance n'est ajoutée : la fonction utilise `fetch`. Le paquet `@supabase/server` n'est pas nécessaire.

## Le moteur est bien celui du site

L'import de `js/` depuis une fonction était la principale inconnue. Il fonctionne, sans copie :

- `supabase functions deploy --use-api`, lancé contre un faux serveur local, envoie quatre fichiers : `index.ts`, `handler.js` et les deux scripts du moteur, identiques octet par octet à ceux du dépôt.
- Ces fichiers reçus, assemblés par le programme de Supabase (`edge-runtime` 1.82), réussissent les 10 vérifications avec la limite de 2 s de calcul par exécution.
- Les 5 000 performances et 60 membres du jeu de cas commun y donnent la même empreinte que dans Node et les navigateurs.

## Appel et réponses

`POST`, avec le jeton du membre dans `Authorization`. Le corps n'est jamais lu.

| Réponse              | Sens                                                                                     |
| -------------------- | ---------------------------------------------------------------------------------------- |
| 200                  | `{ engine, versions, results, pending, more }`                                           |
| 401 `unauthorized`   | Aucun membre connecté, jeton expiré ou falsifié                                          |
| 409 `busy`           | Trois essais en conflit avec d'autres appels : réessayer plus tard                       |
| 413 `too-many-facts` | Trop de lignes pour le temps de calcul (voir Limites)                                    |
| 422 `duplicate-id`   | Même identifiant pour une performance et un choix : seulement avec une requête fabriquée |
| 500 `engine-error`   | Erreur du moteur, rien n'est écrit                                                       |
| 503 `unavailable`    | Authentification ou base injoignable : réessayer plus tard                               |

- `results` : étapes ajoutées par cet appel, telles que la base les garde.
- `pending` : disciplines en attente et leur raison (`no-category`, `no-version`, `unknown-version`, `newer-engine`).
- `more` : il reste des faits à calculer, rappeler la fonction.

Après une erreur 503, une étape peut avoir été enregistrée sans être renvoyée. La table `ranking_results` fait foi.

## Sécurité

- L'identité est demandée à Supabase Auth avec le jeton reçu. Un compte supprimé ou déconnecté est refusé, même si son jeton n'a pas expiré. Ce contrôle ne dépend pas du réglage `verify_jwt`.
- Les faits sont lus avec les droits du membre, donc filtrés par le RLS. La clé privilégiée ne sert qu'à `save_ranking_results`.
- Les journaux ne contiennent que des codes d'erreur : ni jeton, ni identifiant, ni âge, poids ou résultat.
- Une étape lue juste avant un effacement n'est jamais mélangée aux nouveaux faits.

## Limites

Supabase accorde 2 secondes de calcul. Le moteur relit tout l'historique à chaque appel, d'où trois limites, mesurées sur cette machine :

| Limite                                                                          | Au-delà                                                     |
| ------------------------------------------------------------------------------- | ----------------------------------------------------------- |
| Environ 100 000 / nombre de performances gestes nouveaux par appel              | `more` : 1 200 performances d'un coup demandent 15 appels   |
| 2 000 performances et choix en tout, ou 2 000 étapes                            | 413 ; la base refuse déjà les performances et choix au-delà |
| 600 performances d'une discipline enregistrées avant sa catégorie ou sa version | 413 pour ce membre, tant qu'il n'efface pas ses classements |

Ce lot corrige aussi une lenteur du moteur K-3 : tant qu'une discipline n'était pas prête, il recontrôlait toutes ses performances à chaque geste, soit 3,4 s pour 160. Il les contrôle maintenant une fois et ne lit chaque date qu'une fois. Aucun résultat ne change : même empreinte, donc même numéro `ENGINE`.

## À respecter dans les lots suivants

- **K-5b et K-6 :** enregistrer la catégorie et la version avant les performances, surtout pour un import. Rappeler la fonction tant que `more` est vrai. Traiter 409 et 503 comme une attente, jamais comme une perte.
- **K-5b :** sans précision, Supabase exécute la fonction dans la région la plus proche du membre. Pour garder l'âge et le poids dans l'Union européenne, l'appel doit la fixer avec l'option `region` du SDK. Celle du projet (`eu-north-1`) n'est pas proposée pour les fonctions : [K-5b](../k5b/README.md) demande Francfort.
- **K-9 :** installer la base, puis la fonction, puis le site, depuis le même commit.

## Installation en production

La fonction installée n'a qu'une ligne utile : elle importe `index.ts` depuis le dépôt public, à un commit fixe.

```
import "https://raw.githubusercontent.com/lucaslolo/luxa/<commit>/supabase/functions/ranking-validate/index.ts";
```

- Un commit ne change jamais : le code exécuté est exactement celui du dépôt, moteur compris, sans copie à la main. Supabase l'intègre au moment de l'installation.
- Version 1, installée depuis le commit `43eb2801f2d88b3b40693b729686748baf029dbf` (branche `essai/classements`), avec `verify_jwt`.
- **Si `js/ranking-engine.js`, `js/ranking-reference.js` ou `handler.js` change, réinstaller la fonction** avec le nouveau commit, une fois envoyé sur GitHub, avant de publier le site. Sinon, l'aperçu et le résultat officiel seraient calculés par deux moteurs différents.
- Avec la commande `supabase functions deploy`, les fichiers du dépôt s'installent directement, sans cette ligne.

Essai du 22 décembre 2026, avec un seul compte de test supprimé ensuite :

- 13 vérifications réussies : identité, attente, Force, Course, rang envoyé par le navigateur, appels simultanés, effacement pendant un calcul, déconnexion.
- Région demandée et utilisée : `eu-central-1` (Francfort). Sans demande, Supabase choisit la plus proche de l'appelant.
- 1 998 performances et 2 choix, le maximum : 40 appels, aucune erreur, le plus long a duré 3,7 s, soit environ une minute en tout. Un membre n'a cette attente que s'il enregistre tout d'un coup.
- Les journaux ne contiennent que des codes.

## Lancer les tests

Tests rapides, sans réseau : `npm run test:unit`. Les mêmes fichiers passent aussi dans Deno :

```
deno test --no-check -A tests/unit/ranking-validate.unit.mjs tests/unit/ranking-portability.unit.mjs
```

Tests complets, avec Docker, dans un dossier temporaire **hors du dépôt** :

```
npm i supabase@3
npx supabase init
mkdir -p js supabase/functions supabase/migrations
cp <dépôt>/js/ranking-*.js js/
cp -r <dépôt>/supabase/functions/ranking-validate supabase/functions/
cp <dépôt>/supabase/migrations/*.sql supabase/migrations/
npx supabase start
npx supabase functions serve          # dans un autre terminal
npx supabase status --output-format json > etat.json
node <dépôt>/docs/superpowers/specs/2026-12-21-classements/k5a/test-supabase.mjs etat.json
```

`test-supabase.mjs` refuse toute adresse autre que cet ordinateur. Ne jamais lancer `supabase link` dans ce dossier.

Tous les cas de la [stratégie de tests](../k2/test-strategy.md), section 4, sont couverts, sauf l'affichage d'une copie locale modifiée à la main : il dépend de la page (K-6). La fonction ne reçoit de toute façon aucun résultat du navigateur.

## Non vérifié

- **Nombre d'appels par membre :** non limité. La base limite les lignes (K-4), donc le travail de chaque appel, mais pas leur nombre.
- **Performances au-delà d'un record :** la procédure de vérification par une personne reste à concevoir.
