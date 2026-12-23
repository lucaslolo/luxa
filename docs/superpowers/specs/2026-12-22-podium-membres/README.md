# Podium des membres

> **Remplacé en partie le 23 décembre 2026.** Le podium lit maintenant les records du
> Dashboard, avec une seule liste de compétences :
> `../2026-12-23-podium-dashboard/README.md`. Le pseudonyme, l'accord du membre et la
> table `podium_members` décrits ici s'appliquent toujours.

Demande du propriétaire (22 décembre 2026) : la page Classements doit classer les
utilisateurs de l'application entre eux, pour qu'ils voient leur podium. Les rangs
personnels (Bronze à Chad) restent en dessous, inchangés.

## Ce que voit un membre

- **Trois disciplines**, dans l'ordre du site : Force SBD, Course, HYROX.
- **Général** (Force SBD, Course) : tous les participants, hommes et femmes, classés
  par le niveau global que le serveur a calculé. Ce niveau tient déjà compte de l'âge,
  de la catégorie et, en force, du poids. La page montre le rang, pas le niveau exact.
- **Une épreuve** : la charge la plus lourde ou le meilleur temps, par catégorie.
- **HYROX** : le meilleur temps de chaque station en compétition, par catégorie et par
  division. Pas de Général, car HYROX n'a aucun rang. Les tests isolés n'y sont pas :
  le matériel et le sol changent trop le temps.
- Trois marches, puis la liste jusqu'à la 50e place. Un participant classé plus loin
  voit aussi sa propre ligne. À égalité, la place est la même.

Seules comptent les performances que le serveur a acceptées. Elles restent déclarées
par le membre : personne ne les vérifie, sauf preuve ajoutée par lui.

## Confidentialité

Personne n'apparaît sans l'avoir choisi. « Participer au podium » demande un
pseudonyme et montre d'abord ce que les autres verront.

| Les autres membres voient                     | Ils ne voient jamais                    |
| --------------------------------------------- | --------------------------------------- |
| pseudonyme, place, rang global                | âge, poids, e-mail, prénom, identifiant |
| meilleure charge ou meilleur temps, catégorie | date, conditions, preuve, historique    |
| pour HYROX, station et division               | niveau exact et pourcentage             |

Le niveau exact n'est pas renvoyé : avec les trois charges, il permettrait de
retrouver le poids. Le pseudonyme n'accepte que des lettres latines, des chiffres et
un séparateur simple : pas d'adresse, et pas de lettre d'un autre alphabet qui
imiterait le nom d'un autre.

« Quitter le podium » supprime la ligne : le membre disparaît à la lecture suivante.
« Effacer mes données » et « Supprimer mon compte » la suppriment aussi. La page
[Confidentialité](../../../../confidentialite.html) décrit tout cela.

## Base de données

Migration [20261222200000_member_podium.sql](../../../../supabase/migrations/20261222200000_member_podium.sql) :

- table `podium_members`, une ligne par participant, lue et écrite par lui seul ;
- fonction `member_podium`, seule lecture des lignes des autres. Le RLS des tables
  `ranking_*` ne change pas ;
- `erase_my_rankings`, la même qu'avant, avec le retrait du podium.

Elle n'ajoute rien aux données existantes et n'en modifie aucune.

1. Tester en local : `node docs/superpowers/specs/2026-12-22-podium-membres/test-base.mjs <dossier avec PGlite>`.
2. Installer la migration, **avec l'accord du propriétaire**, avant de publier la page.
3. Lancer [verification.sql](verification.sql) : sept lignes « ok ».
4. En cas de problème : [retour-arriere.sql](retour-arriere.sql). Il supprime les
   pseudonymes, jamais une performance.

Sans la migration, la page fonctionne et n'affiche pas la section du podium.

## Limites connues

- Avec peu de participants, un podium peut n'avoir qu'une ou deux lignes.
- Un pseudonyme peut choquer ou usurper un prénom. Il n'y a pas de signalement : le
  propriétaire supprime la ligne dans `podium_members`, depuis Supabase.
- Les moins de 18 ans n'ont pas de rang, donc pas de place au podium.
- Remettre un membre dans l'état d'une copie de sauvegarde remet aussi son choix de
  ce jour-là : s'il a quitté le podium depuis, il y revient. Lui demander.
- Une copie de sauvegarde remise en place échouerait si le pseudonyme a été repris
  entre-temps par un autre : en choisir un nouveau pour ce membre.

## Fichiers

- Page : [ranking-podium.js](../../../../js/ranking-podium.js), placé par
  [ranking-page.js](../../../../js/ranking-page.js) ; appels à Supabase dans
  `LuxaAccount.podium` ([account.js](../../../../js/account.js)).
- Tests : [ranking-podium.spec.js](../../../../tests/ranking-podium.spec.js) pour la
  page, [test-base.mjs](test-base.mjs) pour la base.
