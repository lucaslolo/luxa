# Classements remplis par le Dashboard

Demande du propriétaire (23 décembre 2026) : les classements doivent se faire tout
seuls avec les données du Dashboard, sans rien demander au membre, et une liste
déroulante doit permettre de choisir la compétence : 8 stations, squat, bench,
deadlift, 5 à 42 km, chrono HYROX et total SBD. Pas de Musculation pour l'instant.

Ce document remplace deux règles plus anciennes : « jamais importé seul »
(`2026-12-21-classements/conception.md`, section 7) et le podium par discipline avec un
« Général » (`2026-12-22-podium-membres/README.md`). Le reste de ces deux documents
s'applique toujours, dont l'accord du membre avant d'apparaître sur le podium.

**Remplacé en partie le même jour** par `2026-12-23-classement-public/README.md` : le nom
est celui du compte, le podium se lit sans compte, et `member_podium` est retirée. Le
calcul des places décrit ici ne change pas.

## Ce qui change pour un membre

| Avant                                               | Maintenant                                                    |
| --------------------------------------------------- | ------------------------------------------------------------- |
| Ajouter chaque performance dans la page Classements | Les records du Dashboard suffisent                            |
| Podium vide tant que rien n'est ajouté              | Un clic pour participer, puis la place se met à jour seule    |
| Discipline, puis épreuve, puis catégorie            | Une seule liste, « Compétence »                               |
| « Général » par niveau global                       | « Total SBD » et « Chrono HYROX », des valeurs que l'on relit |

Le propriétaire a choisi « Un clic pour apparaître » : personne n'est montré aux
autres sans avoir pris un pseudonyme.

## Podium des membres

`js/ranking-podium.js` appelle `member_board(of_skill, of_category, of_division)`, qui
lit directement les données que chaque membre a déjà dans son compte :

| Compétence                           | Source                                                                                              |
| ------------------------------------ | --------------------------------------------------------------------------------------------------- |
| Total SBD, Squat, Bench, Deadlift    | `performances` ; le total demande les trois mouvements                                              |
| 5 km, 10 km, Semi-marathon, Marathon | `performances`                                                                                      |
| Chrono HYROX                         | `performances`, dans la division de la course du Dashboard (Open par défaut), sauf course en double |
| 8 stations                           | `hyrox_race_data`, course en solo seulement, par division                                           |

- **Catégorie** : le sexe du profil. « Tous » montre aussi un membre qui ne l'a pas
  précisé.
- **18 ans au moins** : un membre plus jeune, ou sans âge, n'apparaît pas, même s'il a
  pris un pseudonyme.
- **Valeurs impossibles** : une charge ou un temps au-delà des limites écrites dans la
  fonction est écarté. Ce sont des garde-fous, pas des preuves : la page dit que les
  records ne sont pas vérifiés.
- **Rang personnel et podium** peuvent différer : le rang tient compte de l'âge et du
  poids, le podium compare des kilos et des secondes.
- La place change après l'envoi du record au compte ; la page relit alors le podium.

### Protections

`member_board` est `SECURITY DEFINER`, avec un `search_path` vide, et n'est ouverte
qu'aux comptes connectés. C'est la seule lecture des lignes des autres : le RLS des
tables ne change pas. Elle ne renvoie que la place, le pseudonyme, la charge ou le
temps, et « c'est moi ». Ni âge, ni poids, ni date, ni identifiant.

`member_podium` (podium de la version 49) reste installée : une page ouverte avant la
mise à jour l'utilise encore. Elle pourra être retirée plus tard, dans une migration à
part.

## Rangs Force SBD et Course

`js/ranking-dashboard.js` crée les performances du membre à sa place. `fill()` tourne à
l'ouverture de la page et à chaque changement, une fois le compte lu sans erreur :
sinon, un appareil pas encore à jour ajouterait ce qui existe déjà.

- **Catégorie** : celle déjà choisie, sinon le sexe du profil. Sexe non précisé : la page
  demande la catégorie, une seule fois.
- **Âge et poids** : ceux du jour du record s'ils sont connus, sinon ceux du profil.
- **Date** : celle du journal des records pour la même valeur, sinon le jour de la
  reprise. Le détail le dit.
- **Conditions** supposées : une répétition, mouvement complet, barre droite, sans
  matériel d'assistance. Le détail le dit, et le membre peut retirer la performance.
- **Charges** : au demi-kilo inférieur, comme dans la saisie.
- `conditions.origin = "dashboard"` reconnaît une performance reprise. Le moteur ignore
  cette clé : aucun seuil ni calcul ne change.

### Ce qui n'est jamais fait

| Cas                                                 | Règle                                                            |
| --------------------------------------------------- | ---------------------------------------------------------------- |
| Performance ajoutée à la main                       | Jamais modifiée, retirée ni doublée                              |
| Record retiré par le membre dans les classements    | Pas repris de nouveau                                            |
| Record corrigé vers le bas, ou effacé, au Dashboard | Les reprises meilleures sont retirées, avec le motif `dashboard` |
| Valeur retirée ainsi, puis atteinte plus tard       | Reprise de nouveau                                               |
| Distance écartée par le membre                      | Reste écartée                                                    |
| Record très inhabituel                              | Gardé « À confirmer » : pas de rang avant un clic du membre      |
| Classements effacés depuis un autre appareil        | Rien n'est repris tant que le membre n'a pas choisi quoi faire   |
| Deux appareils en même temps                        | Même identifiant pour la même reprise : une seule ligne en base  |

### HYROX

Les temps de la course du Dashboard s'affichent sur la page et entrent dans le podium.
Ils n'entrent pas seuls dans l'évolution par station : le Dashboard ne garde pas la date
de la course, et rien n'est inventé. « Dater ma course » les ajoute.

## Fichiers

| Fichier                                                   | Rôle                                         |
| --------------------------------------------------------- | -------------------------------------------- |
| `supabase/migrations/20261223140000_dashboard_podium.sql` | Fonction `member_board`                      |
| `verification.sql`                                        | Quatre contrôles après installation          |
| `retour-arriere.sql`                                      | Retire la fonction ; aucune donnée concernée |
| `test-base.mjs`                                           | Essai de la fonction sur une base en mémoire |
| `tests/ranking-podium.spec.js`                            | Podium dans la page                          |
| `tests/ranking-dashboard.spec.js`                         | Reprise des records                          |

`test-base.mjs` demande un dossier où `@electric-sql/pglite` est installé, hors du
dépôt : `node docs/superpowers/specs/2026-12-23-podium-dashboard/test-base.mjs <dossier>`.

## Installation

**Installée en production le 23 décembre 2026**, avec l'accord du propriétaire, avant la
publication de la page. Nombre de lignes, règles RLS et autres fonctions identiques
avant et après ; quatre contrôles « ok ». La base existante n'est pas modifiée : la page
de la version précédente continue de fonctionner.
