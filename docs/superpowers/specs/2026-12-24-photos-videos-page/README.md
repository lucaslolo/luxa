# Photos et vidéos sur la page d'un membre

Demande du propriétaire (24 décembre 2026) : « il faudrait sur la page profil pouvoir
mettre des photos de soi. en gros les performances qu'on a validé et aussi les vidéos ».

## Ce qui est montré

| Contenu                                    | Quand                              |
| ------------------------------------------ | ---------------------------------- |
| Photo ou vidéo « Moi »                     | Dès que le membre l'ajoute         |
| Photo ou vidéo rattachée à une performance | Une fois cette performance validée |

- La page est publique, comme le classement. Hors du classement ou avant 18 ans, rien ne
  s'ajoute et rien n'est lisible.
- La charge ou le temps est lu par la base au moment de l'ajout. La performance validée
  doit valoir au moins autant ; en HYROX, dans la même division.
- « Performance validée » porte sur la performance. Une vidéo ajoutée dans « Mon compte »
  n'a pas été regardée par l'administrateur.
- Les preuves restent privées et effacées dès la décision. À l'envoi d'une preuve, une case,
  décochée au départ, en ajoute une copie à la page. Les preuves déjà jugées n'existent
  plus : il faut renvoyer la photo ou la vidéo.

## Choix techniques

- `page_media` : une ligne par fichier, lisible et effaçable par son propriétaire seul. Elle
  se remplit par `add_page_media`, qui réserve le nom, tiré au hasard, avant l'envoi.
- Espace privé `pages` de Storage. La règle de lecture suit `shown_page_media()` : un fichier
  caché ou retiré n'est plus lisible aussitôt, même avec son nom. Ce nom ne contient pas
  l'identifiant du compte.
- Le fichier est effacé avant sa ligne : sans elle, plus personne n'y a accès.
- Photo : redessinée en JPEG, 1 600 px au plus. Vidéo : MP4 ou MOV, 20 Mo au plus. Le lieu
  noté par le téléphone est vidé dans le navigateur avant l'envoi (`js/page-media.js`) ; une
  vidéo illisible, ou avec un parcours GPS de caméra d'action, est refusée. La date peut
  rester.
- Lecture par le SDK, puis `<canvas>` ou adresse `blob:` : la politique de sécurité du site
  n'est pas élargie.
- Offre gratuite de Supabase (le propriétaire ne veut pas payer pour l'instant), 1 Go et
  5 Go de lecture par mois : 12 photos et 3 vidéos par membre, 600 Mo pour les pages,
  900 Mo avec les preuves.

## Limites

- Aucun signalement ni validation des photos « Moi ». Pour en retirer une : effacer le fichier
  dans Storage, espace `pages`. Elle disparaît aussitôt de la page.
- Une vidéo n'est chargée qu'au clic, mais chaque lecture compte dans le trafic mensuel de
  l'offre gratuite.
- Une vidéo HEVC d'iPhone peut ne pas être lisible sur certains appareils : un message le dit.
- Les fichiers n'entrent pas dans les sauvegardes.

## Installation

`20261224213000_page_media.sql`, à installer avant la version 126. Le site en ligne ignore ces
ajouts. Test : `node test-base.mjs <dossier de PGlite>`. Retour : `retour-arriere.sql`.
