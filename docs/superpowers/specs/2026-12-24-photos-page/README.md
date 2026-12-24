# Photos de son physique sur la page d'un membre

Demande du propriétaire (24 décembre 2026) : « il faudrait sur la page profil pouvoir
mettre des photos de soi », puis : « on affiche que des photos de son physique et quand
j'ai validé la performance avec la vidéo elle est supprimée de la bdd. et si la limite va
être dépassée alors il est plus possible de m'envoyer la vidéo ».

## Règles

- Des photos seulement, jamais de vidéo : l'espace de fichiers n'accepte que le JPEG.
- La page est publique, comme le classement. Hors du classement ou avant 18 ans, rien ne
  s'ajoute et rien n'est lisible.
- Les vidéos de preuve ne changent pas : privées, effacées dès la décision, validée ou
  refusée. Au-delà de 900 Mo en tout, photos comprises, aucun envoi n'est accepté.

## Choix techniques

- `page_photos` : une ligne par photo, lisible et effaçable par son propriétaire seul. Elle
  se remplit par `add_page_photo`, qui réserve le nom, tiré au hasard, avant l'envoi.
- Espace privé `pages` de Storage. Une photo retirée ou cachée n'est plus lisible, même avec
  son nom, qui ne contient pas l'identifiant du compte.
- Le fichier est effacé avant sa ligne : sans elle, plus personne n'y a accès.
- Redessinée en JPEG dans le navigateur, 1 600 px au plus, sans le lieu de la prise de vue.
  Affichée dans un `<canvas>` : la politique de sécurité du site n'est pas élargie.
- Offre gratuite de Supabase, 1 Go : 12 photos par membre, 300 Mo pour toutes les pages.

## Limites

- Aucun signalement ni validation des photos. Pour en retirer une : l'effacer dans Storage,
  espace `pages`. Elle disparaît aussitôt de la page.
- Les fichiers n'entrent pas dans les sauvegardes.

## Installation

`20261224213000_page_photos.sql`, installée le 24 décembre 2026, avant la version 126. Le site
en ligne ignore ces ajouts. Test : `node test-base.mjs <dossier de PGlite>`. Retour :
`retour-arriere.sql`.
