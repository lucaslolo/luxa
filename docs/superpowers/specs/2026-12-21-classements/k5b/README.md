# K-5b : enregistrement et synchronisation des classements

**État au 22 décembre 2026 : tables et fonction installées en production ; ce code n'est pas encore en ligne.** Seule la page du [lot K-6](../k6/README.md) charge `ranking-store.js`, et elle n'est pas en ligne : les membres ne voient rien et leurs navigateurs ne lisent pas les trois tables.

Conception : [K-2, base de données](../k2/database.md), sections 9 et 10.

## Fichiers

| Fichier                                                           | Rôle                                                                  |
| ----------------------------------------------------------------- | --------------------------------------------------------------------- |
| [ranking-store.js](../../../../../js/ranking-store.js)            | Copie de l'appareil : lire, ajouter, retirer une ligne refusée        |
| [account.js](../../../../../js/account.js), « Classements »       | Envoi, lecture, demande de calcul, effacement                         |
| [ranking-sync.spec.js](../../../../../tests/ranking-sync.spec.js) | 32 tests avec un faux Supabase                                        |
| [fixtures.js](../../../../../tests/fixtures.js)                   | Faux Supabase complété, et `useRankings(page)` pour les lots suivants |
| [test-supabase.mjs](test-supabase.mjs)                            | 10 vérifications, vrai SDK et deux appareils, sur un Supabase local   |

## Utiliser la copie de l'appareil (lot K-6)

Charger `ranking-reference.js`, `ranking-engine.js` et `ranking-store.js` avant `account.js`.

| Appel                            | Résultat                                                                                    |
| -------------------------------- | ------------------------------------------------------------------------------------------- |
| `load()`                         | `{ outdated, performances, choices, results }` du membre connecté                           |
| `facts()`                        | Performances et choix à donner au moteur, sans les lignes refusées ou effacées              |
| `add({ performances, choices })` | Enregistre un geste et renvoie ses lignes. Lève une erreur si rien n'a pu être enregistré   |
| `discard(id)`                    | Retire de l'appareil une ligne refusée ou effacée ailleurs, avec les choix qui la désignent |

- Les lignes ajoutées ensemble partagent `noted_at` : elles forment une seule étape. Pour confirmer ou remplacer une performance dans le même geste, donner son `id` soi-même (`crypto.randomUUID()`).
- Repères d'une ligne : sans `recorded_at`, elle attend l'envoi ; `refused` porte le code du refus ; `erased` signale une ligne effacée depuis un autre appareil.
- Un fait absent de `covers` dans tous les résultats est « En attente de validation ».
- `add` émet `luxafit:rankingchange`. L'arrivée de données du compte émet `storage`, comme pour les autres types.

## Fonctionnement

1. À l'ouverture d'une page qui charge `ranking-store.js`, ou après un ajout, les trois tables sont lues et chaque ligne locale est remplacée par celle du serveur.
2. Les lignes en attente partent dans cet ordre : catégorie, version et autres réglages, puis performances, puis confirmations et retraits. En cas de refus, l'envoi est repris ligne par ligne.
3. `ranking-validate` est appelée en dehors de la file des envois : lente ou en panne, elle ne retarde rien. Sans réponse, la demande est refaite à la synchronisation suivante.
4. Les résultats sont relus dans la base, même après une erreur.

Les autres pages n'envoient aucune requête, sauf s'il reste une ligne à envoyer.

## Écarts avec la conception

- **Quand demander un calcul.** K-2 prévoyait un appel dès qu'un fait n'est couvert par aucun résultat. Un choix en attente aurait alors relancé la fonction à chaque page. `meta.validated` retient ce qui a déjà été calculé, avec la version du site : un appel par nouveauté, puis un par mise en ligne, ce qui déclenche aussi un recalcul après un changement de moteur.
- **Ordre d'envoi.** K-2 prévoyait les performances, puis tous les choix. La catégorie et la version partent maintenant en premier, comme K-5a le demande : le moteur peut alors calculer chaque performance à son arrivée.
- **Région.** K-5a demandait celle du projet. La base est en Suède (`eu-north-1`) et [Supabase n'y exécute pas de fonctions](https://supabase.com/docs/guides/functions/regional-invocation). L'appel demande donc Francfort (`eu-central-1`), dans l'Union européenne. Si Francfort est en panne, la fonction ne part pas ailleurs : les résultats attendent.
- **Ligne effacée ailleurs.** Seule une ligne que le compte avait confirmée **avant** la lecture peut passer pour effacée. Sans cela, une ligne envoyée par un autre onglet au même moment était signalée à tort.
- **Suite `account`.** Un test de coupure du réseau énumère les requêtes à faire échouer : la nouvelle requête d'effacement y est ajoutée. Ses vérifications ne changent pas.

## Limites

- **Réponse perdue, puis effacement ailleurs.** Si l'envoi a réussi sans que l'appareil le sache, et que le membre efface ensuite ses données depuis un autre appareil, la ligne est renvoyée. L'appareil ne peut pas distinguer ce cas d'un envoi jamais arrivé.
- **2 000 performances et choix par membre** (limite de la base, K-4). Au-delà, le membre voit un message, ses nouvelles lignes restent sur l'appareil et les autres données continuent de se synchroniser. Seul l'effacement de ses données en ligne rend de la place.
- **Place sur l'appareil.** Une étape occupe environ 2 Ko et un navigateur accorde environ 5 Mo au site. Un historique de plus de 1 500 étapes pourrait ne plus tenir : la synchronisation échouerait avec un message, sans perte dans le compte.
- **Ancien onglet.** « Effacer mes données en ligne » depuis un onglet ouvert avant la mise en ligne n'efface pas les classements (prévu par K-2).

## À faire dans les lots suivants

- **K-6 (fait) :** « tes classements » dans le texte de confirmation de « Effacer mes données en ligne », et les globales dans `eslint.config.js`.
- **K-9 :** augmenter `APP_VERSION` et `version.json`, et citer l'âge et le poids datés dans la page de confidentialité.

## Lancer les tests

```
npx playwright test tests/ranking-sync.spec.js
```

Essai complet : préparer le Supabase local comme dans [K-5a](../k5a/README.md), puis :

```
node docs/superpowers/specs/2026-12-21-classements/k5b/test-supabase.mjs etat.json
```

Il crée deux appareils et un membre d'essai, et refuse toute adresse autre que cet ordinateur.

## Non vérifié

- **Coupures réelles du réseau** face au projet hébergé. Le reste y a été essayé le 22 décembre 2026 avec un compte de test sur deux appareils : envoi, rang identique, effacement signalé à l'autre appareil, région `eu-central-1` ([K-5a](../k5a/README.md)).
- **Firefox et Safari :** les tests existent, mais n'ont tourné que dans Chromium et Chrome mobile.
