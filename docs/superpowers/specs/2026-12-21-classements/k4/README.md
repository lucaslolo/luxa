# Classements LUXA FIT — base de données (lot K-4)

**État : écrit et testé sur des bases locales le 22 décembre 2026. Rien n'est installé en production.** L'installation (lot K-9) demande un accord distinct du propriétaire. Aucune page du site n'utilise ces tables.

Conception : [K-2, base de données](../k2/database.md). La troisième table, `ranking_results`, a été acceptée par le propriétaire le 22 décembre 2026.

## Fichiers

| Fichier                                  | Rôle                                                                                   |
| ---------------------------------------- | -------------------------------------------------------------------------------------- |
| [classements.sql](classements.sql)       | Crée les trois tables, leurs règles d'accès, la limite de lignes et les fonctions      |
| [verification.sql](verification.sql)     | Lecture seule : 8 lignes « ok » après l'installation                                   |
| [retour-arriere.sql](retour-arriere.sql) | Retire tout, mais **refuse d'agir si une seule ligne existe**                          |
| [test-base.mjs](test-base.mjs)           | 27 vérifications sur PostgreSQL 17 en mémoire, jouées avec et sans les protections     |
| [test-verrous.mjs](test-verrous.mjs)     | 8 vérifications avec plusieurs connexions sur une base PostgreSQL 16 locale et jetable |

`classements.sql` n'est volontairement pas dans `supabase/migrations/`. Il y entrera, avec une date, au moment de l'installation.

## Qui peut faire quoi

|                                 | Visiteur | Membre                | Fonction serveur |
| ------------------------------- | -------- | --------------------- | ---------------- |
| Performances et choix           | Rien     | Lire et ajouter       | Lire             |
| Résultats officiels             | Rien     | Lire                  | Lire et ajouter  |
| Modifier ou effacer une ligne   | Non      | Non                   | Non              |
| Effacer tous ses classements    | Non      | `erase_my_rankings()` | Non              |
| Enregistrer un résultat calculé | Non      | Non                   | Oui              |

Un membre ne voit et n'ajoute que ses propres lignes. Il ne peut donc pas s'attribuer un rang en modifiant son navigateur.

## Limite de lignes par membre

Un membre peut avoir au plus **2 000 performances et choix** réunis, soit environ une performance par jour pendant cinq ans. Sans limite, un seul compte pourrait remplir la base. C'est aussi le plus grand historique que la fonction serveur accepte de calculer (K-5a).

- Un envoi qui dépasse la limite est refusé en entier, avec le code `PT413` (réponse 413 de l'API). Renvoyer des lignes déjà reçues reste possible.
- Retirer une performance est aussi un choix, donc une ligne : à la limite, seul l'effacement de tous ses classements rend de la place.
- Des envois simultanés peuvent la dépasser un peu, car ils ne se voient pas. Un verrou l'éviterait, mais ferait attendre chaque ajout derrière un calcul en cours. Dès qu'ils sont enregistrés, plus rien ne passe.

## Corrections apportées à la conception

Les essais ont montré quatre défauts dans le SQL de K-2. Chacun a été reproduit avant d'être corrigé, et un test échoue si la correction est retirée.

1. **Un résultat pouvait réapparaître après un effacement.** Une étape « recalcul » ne couvre aucun fait : la fonction n'avait rien à contrôler et l'enregistrait, avec l'âge et le poids du membre. Elle vérifie maintenant aussi les performances évaluées et l'existence de l'étape précédente. L'historique ne peut plus avoir de trou.
2. **Une charge ou un poids mal saisi était arrondi en silence.** 102,46 kg devenait 102,5 kg. La base refuse désormais la ligne, comme le moteur.
3. **Une heure illisible pour le moteur était acceptée** (`infinity`, année 10000). Elle est refusée.
4. **La clé du serveur pouvait appeler `erase_my_rankings`.** Sans effet, car la fonction exige un membre connecté, mais ce droit était inutile.

## Lancer les tests

```
npm i --prefix <dossier temporaire> @electric-sql/pglite@0.3
node test-base.mjs <dossier temporaire>
node test-verrous.mjs /usr/lib/postgresql/16/bin
```

- Aucune dépendance n'est ajoutée au projet, et aucun des deux tests n'utilise le réseau.
- `test-base.mjs` accepte un second argument : un autre dossier de migrations.
- `test-verrous.mjs` crée sa base dans un dossier temporaire et la supprime. PostgreSQL refuse de démarrer avec le compte root.

Tous les cas de la [stratégie de tests](../k2/test-strategy.md), section 3, sont couverts. En plus : les faits lus en base sont donnés au vrai moteur K-3, ses étapes sont enregistrées, puis il ne trouve plus rien à ajouter.

## Ajouter un rang

Aucune table ne contient la liste des rangs : ils n'apparaissent que dans les données JSON écrites par le moteur. Un rang au-dessus de Chad ne demandera donc pas de migration.

## Non vérifié et à décider

<<<<<<< HEAD
- **Vraie instance Supabase.** L'API, les droits à travers elle et la fonction serveur sont essayés sur un Supabase local complet ([K-5a](../k5a/README.md)), pas sur un projet hébergé.
- **Nombre de lignes par membre.** Il n'est pas limité : un membre malveillant pourrait remplir la base avec ses propres lignes. À décider avant K-9, dans la fonction serveur ou par un déclencheur.
- **Même identifiant pour une performance et un choix.** La base l'accepte et le moteur ignore alors le choix. Seul un membre qui fabrique ses requêtes peut le faire, et cela ne change que son propre classement. La fonction serveur le refuse ([K-5a](../k5a/README.md)).
=======
- **Vraie instance Supabase.** L'API, les droits par colonne à travers elle et la fonction serveur n'ont pas été essayés. À faire sur un projet de test avant la production.
- **Même identifiant pour une performance et un choix.** La base l'accepte et le moteur ignore alors le choix. Seul un membre qui fabrique ses requêtes peut le faire, et cela ne change que son propre classement. À refuser dans la fonction serveur (K-5a).
>>>>>>> refonte/k-4-base
- **Vérification par une personne.** Une performance au-delà d'un record reste « à vérifier ». Ni le moteur ni la base ne prévoient encore où enregistrer cette vérification.
