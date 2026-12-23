# Classement : performances validées sur preuve

Demande du propriétaire (23 décembre 2026) : « pour apparaître dans le classement il faut
que tshoney, qui est l'admin, valide les performances de la personne. La personne doit
envoyer les preuves photo ou vidéo, de préférence vidéo », puis « une section uniquement
pour tshoney avec validation des performances ».

## Parcours

1. Le membre accepte d'apparaître (comme avant), puis ouvre « Mes preuves » dans
   Classements, coche une ou plusieurs performances et choisit un fichier.
2. L'administrateur voit « Performances à valider » en tête de la même page : nom, charge
   ou temps, lien vers le fichier, « Accepter » ou « Refuser » avec un motif facultatif.
3. Acceptée, la performance entre dans le classement et sur la page du membre. Refusée, le
   membre lit le motif et peut renvoyer une preuve.

## Règles

- La charge ou le temps est lu par la base dans « Mes données » au moment de l'envoi.
  Changer « Mes données » ensuite ne change pas le classement : un nouveau record demande
  une nouvelle preuve, et l'ancien reste classé en attendant.
- Un temps HYROX vaut pour la division de l'envoi : validé en Open, il ne compte ni en Pro
  ni en duo.
- Le total SBD demande les trois mouvements validés.
- Les records de l'administrateur entrent sans preuve (choix du
  propriétaire, le 23 décembre 2026).
- À l'installation, plus aucune performance n'apparaît sans validation. Le seul membre
  classé ce jour-là était l'administrateur.

## Choix techniques

- **Administrateur** : une ligne dans `admins`, par identifiant de compte. Le nom ne sert
  jamais, car deux comptes peuvent porter le même. Le site n'a aucun droit sur la table.
- `ranking_proofs` : le membre lit et supprime ses lignes, rien de plus. Tout ajout passe
  par `submit_proof`, toute décision par `decide_proof`, qui vérifie l'administrateur.
- `podium_records()` ne donne que ce qui est validé ; elle alimente `member_board` et
  `member_page`. L'ancien contenu s'appelle `declared_records()`. Aucune n'est ouverte.
- **Fichiers** : espace privé `preuves` de Supabase Storage. Offre gratuite : 50 Mo par
  fichier et 1 Go en tout. D'où 8 fichiers par membre, 900 Mo en tout, et l'effacement dès
  la décision. Storage refuse l'effacement par SQL : le site le fait avec la liste de
  `unused_proofs()`, et la page de l'administrateur rattrape les oublis.
- Une photo est réenregistrée en JPEG par le navigateur, sans le lieu de la prise de vue.
  Une vidéo part telle quelle.
- Le fichier s'ouvre dans un nouvel onglet : la politique de sécurité du site
  (`_headers`) n'est pas élargie.

## Limites

- Personne n'est prévenu par e-mail : l'administrateur ouvre Classements pour voir ce qui
  attend, et le membre pour lire la décision.
- Une vidéo HEVC d'iPhone peut ne pas se lire dans certains navigateurs d'ordinateur : le
  fichier se télécharge alors.
- Après effacement du fichier, il ne reste que la décision : une preuve ne se relit pas.

## Installation

Faite et vérifiée en production le 23 décembre 2026, étapes 1 à 3.

1. Exécuter `supabase/migrations/20261223230000_ranking_proofs.sql`.
2. Ajouter l'administrateur, avec l'identifiant de son compte (Authentication → Users),
   jamais trouvé par son nom : `insert into public.admins values ('<identifiant>');`
3. Vérifier : `select count(*) from public.admins` donne 1, l'espace `preuves` est privé,
   et le classement ne montre que l'administrateur.
4. Publier le site ensuite.

Tests : `test-base.mjs`. Retour en arrière : `retour-arriere.sql`.
