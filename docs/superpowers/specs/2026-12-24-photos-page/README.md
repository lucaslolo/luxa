# Photos de son physique sur la page d'un membre

Demande du propriétaire (24 décembre 2026) : « il faudrait sur la page profil pouvoir
mettre des photos de soi », puis : « on affiche que des photos de son physique et quand
j'ai validé la performance avec la vidéo elle est supprimée de la bdd. et si la limite va
être dépassée alors il est plus possible de m'envoyer la vidéo », et : « il y a 3 photos max
une de face une de dos et une autre de cote et dans le cadre on voit la silhouette qui
représente comment on doit être ».

## Règles

- Trois photos au plus, une par pose. Le cadre vide montre la silhouette à imiter
  (`assets/pose-*.webp`, corps MakeHuman, licence CC0) ; après le choix d'une photo, elle reste par-dessus pour s'aligner
  (glisser, deux doigts, molette ou clavier), puis disparaît une fois la photo enregistrée.
  Rien ne vérifie la pose.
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
- Remplacer une photo : la nouvelle est envoyée avant que l'ancienne soit effacée. La page
  montre la dernière dont le fichier est arrivé.
- Redessinée en JPEG dans le navigateur, en 900 × 1 200 px, sans le lieu de la prise de vue.
  Affichée dans un `<canvas>` : la politique de sécurité du site n'est pas élargie.
- Offre gratuite de Supabase, 1 Go : 300 Mo pour toutes les pages.

## Limites

- Aucun signalement ni validation des photos. Pour en retirer une : l'effacer dans Storage,
  espace `pages`. Elle disparaît aussitôt de la page.
- Les fichiers n'entrent pas dans les sauvegardes.

## Installation

`20261224213000_page_photos.sql` puis `20261224223000_page_photo_poses.sql`, installées le 24
décembre 2026, avant la version 127. Le site
en ligne ignore ces ajouts. Test : `node test-base.mjs <dossier de PGlite>`. Retour :
`retour-arriere.sql`.
