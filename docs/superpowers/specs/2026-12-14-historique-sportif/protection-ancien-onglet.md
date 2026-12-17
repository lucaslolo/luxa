# Protection du journal contre une ancienne version du site

**Statut : proposition, rien n'a été exécuté.** Fichiers de ce dossier :

| Fichier                                     | Rôle                               |
| ------------------------------------------- | ---------------------------------- |
| `protection-ancien-onglet.sql`              | SQL à exécuter                     |
| `protection-ancien-onglet-retour.sql`       | retour arrière                     |
| `protection-ancien-onglet-verification.sql` | vérification après installation    |
| `test-protection.mjs`                       | tests sur PostgreSQL 17 en mémoire |

## 1. Ce qui est protégé

Tout le journal d'un membre (séances, programmes, records datés, mesures) est **une seule ligne** de `public.training_log`, dans la colonne JSON `data`.

- **Écriture du site** : `js/account.js` (`PUSHES`) fait un upsert, c'est-à-dire une insertion qui devient une modification (UPDATE) si la ligne existe.
- **Ajouter, corriger ou supprimer une séance** réécrivent toute la ligne : ce sont trois **UPDATE**.
- **INSERT** n'existe qu'au premier envoi d'un compte, ou après « Effacer mes données en ligne ». Il n'y a alors rien à protéger.
- **DELETE** vient seulement de « Effacer mes données en ligne », demandé et confirmé par le membre.

Le déclencheur ne porte donc que sur les UPDATE de `training_log`. Les autres tables ne sont pas concernées : le lot 5 n'a pas changé leur format.

## 2. D'où vient la marque

| Code                                   | Ce qu'il fait                                                                           |
| -------------------------------------- | --------------------------------------------------------------------------------------- |
| `js/training-log.js`, `writeState`     | écrit toujours `format: 2` (`FORMAT`)                                                   |
| `js/account.js`, `mergeLog`            | garde la plus haute marque des deux côtés                                               |
| `js/account.js`, `restoreLog`          | marque un journal réparé                                                                |
| `js/account.js`, `syncKind`            | ne réécrit jamais un journal de marque supérieure                                       |
| Code d'avant le lot 5 (lot 4 et avant) | réécrit toujours `{ sessions, starts, programs }` : la marque est donc toujours absente |

Le site à jour peut encore envoyer un journal sans marque, mais seulement quand le compte n'en a pas non plus (données d'avant le lot 5). Le déclencheur l'accepte. Les 1 872 tests du site ont tourné avec la même règle : **aucun envoi légitime n'a été refusé**.

## 3. Le SQL, instruction par instruction

| Instruction                                               | Rôle                                                                                                                                                                                                                                                                                  |
| --------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `begin` … `commit`                                        | tout ou rien : en cas d'erreur, rien n'est installé                                                                                                                                                                                                                                   |
| `set local lock_timeout = '5s'`                           | abandonne si une écriture bloque la table plus de 5 s, au lieu d'attendre                                                                                                                                                                                                             |
| `create function … security invoker set search_path = ''` | la fonction tourne avec les droits du membre qui écrit : elle ne peut rien faire de plus que lui, ni lire un autre schéma                                                                                                                                                             |
| La condition                                              | si le journal du compte a une marque numérique, l'envoi doit avoir une marque numérique au moins égale ; sinon le journal n'est pas protégé (données d'avant le lot 5)                                                                                                                |
| `raise exception … errcode 'P0001'`                       | annule la requête entière avant toute écriture. Le message « Version du site trop ancienne : recharge la page » est affiché par l'ancien site, qui garde ses séances sur l'appareil. Il ne contient aucun mot que l'ancien code prendrait pour une table absente ou un droit manquant |
| `comment on function`                                     | documente la fonction dans Supabase                                                                                                                                                                                                                                                   |
| `revoke execute … from public, anon, authenticated`       | personne ne peut appeler la fonction directement ; le déclencheur, lui, fonctionne                                                                                                                                                                                                    |
| `create trigger … before update … for each row`           | vérifie chaque modification avant qu'elle ne soit écrite ; passe avant `training_log_set_updated_at` (ordre alphabétique)                                                                                                                                                             |

Aucune colonne, donnée, politique RLS ni aucun droit sur la table ne change.

## 4. Prérequis et ordre

1. **Où l'exécuter** : SQL Editor de Supabase, avec le rôle par défaut (`postgres`, propriétaire de la table).
2. **Quand** : avant de fusionner le lot 5. Installé avant, il ne change rien, car aucun journal n'est encore marqué (vérification 4). Il protège dès le premier envoi du lot 5.
3. **Historique des migrations** : il reste vide. Pour garder une trace, ajouter plus tard ce fichier à `supabase/migrations/` et le déclarer avec `supabase migration repair`.

## 5. Tests réalisés

`test-protection.mjs` tourne sur PostgreSQL 17.5 en mémoire, après les 8 migrations du projet, avec les rôles `anon` et `authenticated` et le RLS réels. **14 vérifications, toutes réussies.** S'y ajoutent les essais de l'audit : upsert écrit comme l'API Supabase, double installation, double retour arrière, requêtes de vérification.

| Cas                                                              | Résultat                                                                           |
| ---------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| 1. Ancien onglet qui modifie une séance                          | refusé ; données et `updated_at` inchangés                                         |
| 2. Ancien onglet qui ajoute une séance                           | refusé, idem                                                                       |
| 3. Ancien onglet qui supprime une séance                         | refusé, idem                                                                       |
| Marque absente, vide, textuelle, plus basse                      | refusée                                                                            |
| 4. Nouveau site : premier envoi puis enregistrements             | acceptés, `updated_at` avance                                                      |
| 5. Deux appareils à jour                                         | acceptés ; une version future (marque 3) reste possible, sans retour à 2           |
| 6. A sur les données de B                                        | lecture vide, modification sans effet, upsert refusé par le RLS, visiteur refusé   |
| Membre qui tente de désactiver, supprimer ou appeler la fonction | refusé                                                                             |
| Transaction contenant un envoi refusé                            | rien n'est écrit, aucune autre table, ni `updated_at`                              |
| 7. Journaux existants sans marque                                | modifiables comme avant ; protégés dès le premier envoi du lot 5                   |
| « Effacer mes données », puis nouvel envoi                       | permis                                                                             |
| Message reçu par l'ancien site                                   | ne passe ni pour une table absente ni pour un droit manquant                       |
| Journal de 5 000 séances (1 Mo)                                  | 57 ms accepté, 80 ms refusé                                                        |
| 8. Retour arrière                                                | données intactes, anciennes écritures de nouveau permises, réinstallation possible |

**Avec le vrai code du lot 4**, en navigateur (faux Supabase appliquant la même règle) :

1. Le site à jour enregistre une séance à 8/10, puis l'appareil est déconnecté.
2. Un appareil resté au lot 4 enregistre une séance : **refusée**. Le compte garde l'effort, et l'ancien site affiche « La synchronisation a échoué (Version du site trop ancienne : recharge la page). Tes données restent enregistrées sur cet appareil. »
3. Après rechargement, le site à jour réunit les deux séances, avec l'effort, sur l'appareil et dans le compte.

**Non testé** : l'API Supabase réelle (seulement la base, avec les mêmes rôles et le RLS), et deux connexions réellement simultanées.

## 6. Limites et risques résiduels

- **La marque n'est pas une preuve.** Elle vient du navigateur : quelqu'un qui écrit lui-même dans l'API avec son compte peut la mettre ou l'enlever. Ce n'est pas une barrière de sécurité, mais une protection contre le code honnête d'une ancienne version du site. Le seul risque est pour ses propres données : le RLS empêche toujours d'écrire chez un autre membre, et la fonction n'a aucun droit en plus.
- **Marque gonflée à la main** : un membre qui écrirait `format: 99` dans son journal bloquerait ses propres envois jusqu'à « Effacer mes données ». Le site ne le fait jamais.
- **« Effacer mes données en ligne »** reste possible depuis un ancien onglet. C'est une demande explicite et confirmée du membre ; la bloquer gênerait son droit à l'effacement.
- **Séances de l'ancien onglet** : elles attendent sur son appareil jusqu'au rechargement. Si le membre force la déconnexion depuis cet onglet malgré l'avertissement « Pas encore enregistré dans ton compte », elles sont perdues. C'est le comportement actuel pour toute donnée non envoyée.
- **Deux appareils à jour au même instant** : la dernière écriture gagne. Le déclencheur ne règle pas ce cas, qui existe déjà ; la migration en trois tables le règle.
- **Retour arrière** : il rouvre le risque d'écrasement par un ancien onglet.
- **Remettre le site au lot 4** après la mise en ligne du lot 5 : tout membre dont le journal est marqué ne pourrait plus synchroniser (ses séances restent sur l'appareil, rien n'est perdu). Toujours corriger en avant ; si un retour au lot 4 est vraiment nécessaire, désinstaller d'abord le déclencheur, en acceptant que le lot 4 efface alors les nouveaux champs. Pour la même raison, la marque ne doit jamais redescendre d'une version à l'autre.
- **Restaurer une sauvegarde** : une restauration complète (dump ou restauration à une date) remplace les tables avec leur état d'alors, déclencheur compris. Restaurer un seul journal plus ancien par UPDATE est refusé s'il est moins marqué : le supprimer puis l'insérer, ou désactiver le déclencheur le temps de l'opération (propriétaire seulement). Un journal restauré d'avant le lot 5 n'est plus protégé jusqu'au prochain envoi du site à jour, et les champs perdus ne reviennent que si un appareil à jour en garde une copie.
- **Journal non marqué** (membre qui n'a encore rien enregistré avec le lot 5) : non protégé. Il ne contient alors aucun champ que l'ancien code pourrait effacer.
- **Installation lancée deux fois** : la seconde échoue (« function … already exists ») et ne change rien.
- **Installation** : `create trigger` verrouille brièvement la table. Une écriture du site peut attendre au plus 5 s, sinon l'installation échoue sans rien changer et se relance.

## 7. Vérification après installation

`protection-ancien-onglet-verification.sql`, en lecture seule :

1. le déclencheur est actif et passe avant `updated_at` ;
2. la fonction a les droits de l'appelant, un chemin vide, et n'est pas appelable directement ;
3. le RLS et les 4 politiques de `training_log` sont inchangés ;
4. nombre de journaux protégés : 0 avant le lot 5, puis 1 par compte actif ;
5. facultatif : un essai sur ton propre compte, dans une transaction **toujours annulée**, qui doit afficher le message de refus.
