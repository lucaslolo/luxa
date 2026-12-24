# Page d'un membre

Demande du propriétaire (23 décembre 2026) : « quand on va dans classement ça serait cool
de pouvoir cliquer sur le pseudo et voir la page de la personne avec ses badges, ses
perfs, âge, taille, poids et sa photo de profil, à quoi il ressemble, et une bio où il
explique son parcours ».

## Ce qui est montré

| Contenu                                 | Quand                                                        |
| --------------------------------------- | ------------------------------------------------------------ |
| Nom, catégorie, division HYROX, records | Déjà publics : le membre a accepté d'être dans le classement |
| Badges de course et HYROX               | Toujours : ils se déduisent de ces records                   |
| Photo, parcours                         | S'il les ajoute dans « Mon compte », « Ma page »             |
| Âge, taille, poids                      | S'il coche la case, une par une ; décochées au départ        |
| Badges de force                         | Avec le poids : leur rang permettrait de le deviner          |
| Badge Musculation                       | S'il coche la case ; décochée au départ                      |

La page est publique, comme le classement, en `noindex`. Un sport, un mouvement, une
distance ou une station sans badge y est verrouillé ; sans le poids, une charge n'a ni
badge ni cadenas. Le badge Musculation y est verrouillé tant que le membre
n'a pas choisi de montrer son rang (« oui » du propriétaire, 23 décembre 2026). La base
renvoie ce rang seul, jamais les notes ni leur moyenne. Moins de 18 ans, accord retiré, données ou compte effacés : la page n'existe plus.

## Choix techniques

- `member_pages` (photo, texte, trois choix) n'est lisible que par son propriétaire.
  `member_page(adresse)` est la seule lecture de la page d'un autre.
- L'adresse est `podium_members.page_id`, tirée au hasard, jamais l'identifiant du compte.
  Quitter le classement puis y revenir en donne une nouvelle.
- `podium_records()` lit et filtre les records pour `member_board` et `member_page`. Elle
  n'est ouverte à personne. Les places ne changent pas (`test-base.mjs` compare 162
  classements avant et après).
- Photo : carré de 400 px en JPEG, 120 000 caractères au plus en base64, dans la table.
  Le membre la déplace et la zoome dans le rond (doigts, souris, molette ou clavier) avant d'enregistrer.
  Le navigateur la redessine avant l'envoi, ce qui retire le lieu de la prise de vue. Elle
  s'affiche dans un `<canvas>` : la politique de sécurité du site n'est pas élargie.

## Limites

- Aucun filtre ni signalement des photos et des textes. Pour en retirer un : vider `photo`
  ou `bio` dans `member_pages`, depuis le Table Editor de Supabase.
- Une photo entre dans les sauvegardes quotidiennes, gardées 14 jours.

## Installation

`20261223210000_member_pages.sql`, installée le 23 décembre 2026, avant la version 72. Le site en ligne
ignore la nouvelle colonne de `member_board`. Retour : `retour-arriere.sql`.

`20261223231000_muscle_rank.sql` (rang Musculation), installée le 23 décembre 2026, avant
la version 86 : sans la colonne `show_muscle_rank`, la carte « Ma page » reste masquée.
Test : `test-rang-musculation.mjs`. Retour : `retour-rang-musculation.sql`.
