# Classement : performances validées sur preuve

Demande du propriétaire (23 décembre 2026) : « pour apparaître dans le classement il faut
que tshoney, qui est l'admin, valide les performances de la personne. La personne doit
envoyer les preuves photo ou vidéo, de préférence vidéo », puis « une section uniquement
pour tshoney avec validation des performances ».

## Preuves demandées selon le sport (24 décembre 2026)

Demande du propriétaire : « musculation des photos de la personne, sbd vidéo, course à pied
strava, ou photo de sa montre, ou photo de sa compétition, et hyrox uniquement le temps
officiel, il faut indiquer l'endroit, la catégorie et nom et prénom, et la date ».

| Sport         | Preuve                                                                              |
| ------------- | ----------------------------------------------------------------------------------- |
| Musculation   | 1 à 4 photos de la personne                                                         |
| SBD           | 1 vidéo par mouvement (squat, bench, deadlift) ; le membre peut n'en envoyer qu'une |
| Course à pied | un lien Strava, ou 1 à 4 photos (montre, compétition, capture Strava)               |
| HYROX         | aucun fichier : prénom, nom, lieu, date ; la catégorie vient de Mes données         |

- Un envoi ne concerne qu'un sport. `submit_proof` refuse tout autre type de fichier ou de lien.
- La Musculation entre au classement par son rang (`member_board`, colonne `level`, de 1 à 7),
  jamais par les notes ni leur moyenne. Celui de l'administrateur n'y est que s'il a choisi de
  le montrer sur sa page (`show_muscle_rank`).
- HYROX : l'administrateur cherche le nom dans les résultats officiels (`results.hyrox.com`).
- Le nom, le lieu, la date et le lien sont effacés de la base dès la décision.
- Il faut un record à prouver, donc 18 ans, pour déposer un fichier. 12 fichiers par membre.

Migration : `20261224140000_proofs_by_sport.sql`, installée et vérifiée en production le 24 décembre 2026. Une page
déjà ouverte peut encore envoyer une vidéo de SBD ou une photo de course ; le reste demande de
recharger. Test : `test-sports.mjs`. Retour en arrière : `retour-preuves-par-sport.sql`.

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
  fichier et 1 Go en tout. D'où 12 fichiers par membre, 900 Mo en tout, et l'effacement dès
  la décision. Storage refuse l'effacement par SQL : le site le fait avec la liste de
  `unused_proofs()`, et la page de l'administrateur rattrape les oublis.
- Une photo est réenregistrée en JPEG par le navigateur, sans le lieu de la prise de vue.
  Une vidéo part telle quelle.
- Le fichier s'ouvre dans un nouvel onglet : la politique de sécurité du site
  (`_headers`) n'est pas élargie.

## E-mail à l'administrateur (25 décembre 2026)

Demande du propriétaire : « pour les vérifications des records on pourrait les envoyer sur
mon mail ». Lecture retenue : un e-mail prévient qu'une preuve attend ; la preuve reste
dans l'espace privé et se juge sur le site.

- Après un envoi, le site appelle la fonction `proof-alert`. Elle vérifie, avec les droits
  du membre, qu'une preuve à lui attend, puis envoie l'e-mail par [Resend](https://resend.com).
- L'e-mail ne contient ni nom, ni performance, ni fichier. Au plus un par membre et par heure.
- Si l'e-mail ne part pas, la preuve est enregistrée quand même et attend sur Classements.
- Sans nom de domaine, Resend n'écrit qu'à l'adresse du compte Resend
  ([limite](https://resend.com/docs/knowledge-base/403-error-resend-dev-domain)). Offre
  gratuite : [100 e-mails par jour](https://resend.com/docs/knowledge-base/account-quotas-and-limits).

Installation, avec l'accord du propriétaire, **avant** de publier le site :

1. Par le propriétaire : créer un compte Resend avec l'adresse qui doit recevoir les
   e-mails, puis une clé limitée à l'envoi (« Sending access »).
2. Par le propriétaire, dans Supabase > Edge Functions > Secrets : `RESEND_API_KEY`, la
   clé, et `ALERT_EMAIL`, cette même adresse. Jamais dans le dépôt ni dans un message.
3. Déployer `supabase/functions/proof-alert/index.js`, « Verify JWT » activé.
4. Vérifier avec un compte de test. Retirer : supprimer la fonction, les secrets et la clé.

## Limites

- Le membre n'est pas prévenu par e-mail : il ouvre Classements pour lire la décision.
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
