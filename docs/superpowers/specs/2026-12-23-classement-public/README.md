# Classement public, sans pseudonyme à saisir

Demande du propriétaire (23 décembre 2026) : « le pseudo ne doit pas être rentré par la
personne, il faut être connecté et accepter ou non d'être sur le classement. Une personne
non connectée a accès au classement pour uniquement voir qui est dedans. »

Le calcul des places ne change pas : `../2026-12-23-podium-dashboard/README.md`.

## Ce qui change

| Avant (version 56)                          | Maintenant (version 60)                                     |
| ------------------------------------------- | ----------------------------------------------------------- |
| Pseudonyme saisi, unique, 3 à 20 caractères | « Prénom ou pseudo » du compte, relu à chaque affichage     |
| Podium réservé aux membres connectés        | Podium public ; tout le reste de la page demande un compte  |
| « Participer », « Changer de nom »          | « J'accepte » ou « Je refuse », puis « Ne plus apparaître » |
| « Classements » dans le menu des membres    | Dans le menu et le bas de page de tout le monde             |

## Accord

- Personne n'apparaît sans avoir accepté. Un refus n'écrit rien dans la base.
- La fenêtre montre le nom exact qui sera public, ce que tout le monde verra et ce que
  personne ne verra, avant le bouton « J'accepte ». Tant que le nom du compte n'est pas
  lu, le bouton qui ouvre cette fenêtre n'est pas affiché.
- Une ligne de `podium_members` est cet accord : le membre et la date, rien d'autre.
- Les accords donnés avant valaient pour « les autres membres » : la migration les
  efface, et chacun peut accepter de nouveau.
- Accord retiré, données effacées ou compte supprimé : le membre disparaît aussitôt.

## Ce qu'un visiteur peut lire

`member_board` est la seule fonction ouverte au rôle `anon`. Elle donne la place, le nom
et la charge ou le temps des 50 premiers, à partir de 18 ans, pour ceux qui ont accepté.
Ni âge, ni poids, ni date, ni identifiant. Aucune table ne s'ouvre et aucune règle RLS ne
s'élargit. La page reste en `noindex` : les noms n'ont pas à sortir dans un moteur de
recherche.

## Nom affiché

- La colonne de la réponse s'appelle toujours `pseudonym` : les pages ouvertes avant la
  mise à jour lisent encore le classement.
- Les caractères invisibles, ou qui inversent le sens de lecture, sont retirés. Un nom
  vide devient « Athlète », dans la base comme dans `js/ranking-podium.js`.
- Un nom peut faire 60 caractères : la page en montre trois lignes.
- **Limite** : deux comptes peuvent porter le même nom. Chacun reconnaît le sien à
  l'étiquette « Toi ».

## Fichiers

| Fichier                                               | Rôle                                                       |
| ----------------------------------------------------- | ---------------------------------------------------------- |
| `supabase/migrations/20261223170000_public_board.sql` | Accord sans pseudonyme, lecture ouverte à tous             |
| `verification.sql`                                    | Six contrôles après l'installation, en lecture seule       |
| `retour-arriere.sql`                                  | Referme l'accès, ou remet tout comme avant                 |
| `test-base.mjs`                                       | Essai sur une base en mémoire, comme pour le lot précédent |
| `tests/ranking-podium.spec.js`                        | Podium d'un membre et d'un visiteur dans la page           |

## Installation

À installer juste avant la publication de la version 60. Entre les deux, la page en ligne
lit encore le classement, mais ne peut plus y inscrire personne.
