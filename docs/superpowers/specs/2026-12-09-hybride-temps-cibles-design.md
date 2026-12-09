# Programme Hybride calé sur les temps cibles — design court

Date : 2026-12-09 · Statut : à valider par le propriétaire

## Intention

Le programme Hybride doit viser **les temps cibles de l'athlète** (chrono HYROX
et chrono course de l'objectif), même quand l'analyse de faisabilité les juge
peu réalistes. Aujourd'hui, il se cale sur le niveau actuel (+1 point de VDOT
toutes les 3 semaines) et, pour HYROX, remplace un objectif « peu réaliste »
par la projection. Quand l'ambition dépasse la prédiction, le programme
l'annonce clairement par un avertissement.

## Approches

| Approche                                                 | Choix                                                           |
| -------------------------------------------------------- | --------------------------------------------------------------- |
| **A. Montée linéaire du niveau actuel jusqu'à la cible** | **Choisie** par le propriétaire                                 |
| B. Tout à la cible dès la semaine 1                      | Écartée : séances ratées au début, l'adaptation annule le choix |

## Comportement

- **Progression** `p(w)` pour la semaine d'index `w` : `0` en semaine 1,
  `1` à la **dernière semaine de charge** (dernière semaine qui n'est ni
  simulation ni affûtage), linéaire entre les deux (`p = min(1, w / dernièreCharge)`,
  `p = 1` si `dernièreCharge = 0`). Simulation et affûtage : `p = 1`.
  Les semaines allégées gardent la valeur `p` de leur rang (volumes réduits,
  allures non ralenties au-delà des règles existantes).
- **Course** : VDOT de la semaine = `vdotNow + (vdotGoal − vdotNow) × p(w)`
  (jamais en dessous de `vdotNow` : si la cible est déjà atteinte, on garde
  le niveau actuel). Remplace la règle « +1 point toutes les 3 semaines ».
- **HYROX** : temps de la semaine = `actuel − (actuel − objectif) × p(w)`
  (`actuel` = chrono HYROX du Dashboard ; si l'objectif est déjà plus lent
  que l'actuel, on garde l'objectif). Il pilote l'allure HYROX
  (toujours bornée par le seuil de la semaine) et les temps de station
  (répartition `targetSplits`) **semaine par semaine**. Simulation et jour
  de course : temps de l'objectif. La projection réaliste
  (`assessment.hyrox.planTarget`) n'est plus utilisée pour le plan ; la
  mention « plan h:mm:ss » disparaît.
- **Adaptation** inchangée : les facteurs des séances validées
  (`speedAdjustment`, `timeAdjustment`, `roundsCap`) s'appliquent toujours
  à partir de la semaine en cours.
- **Avertissement** : si le verdict HYROX **ou** course est « Peu réaliste »
  (`irrealiste`), un encadré s'affiche en tête du plan (avant les semaines),
  style existant `goal-feasibility is-irrealiste`, titre « Objectif très
  ambitieux ». Texte : les premières semaines partent de ton niveau actuel et
  paraîtront accessibles ; ensuite la marche est forte chaque semaine
  (chiffres : gain d'allure course en s/km par semaine, gain HYROX en
  secondes par semaine) et les dernières semaines de charge demandent des
  allures jamais tenues ; si plusieurs séances sont ratées, les allures
  suivantes ralentissent automatiquement ; date réaliste proposée par
  l'analyse si elle existe. Le message de statut à la validation le rappelle
  en une phrase. Pas d'avertissement si le verdict est « Réaliste »,
  « Ambitieux mais possible » ou « Déjà atteint ».
- **Présentation (demande du propriétaire) : pop-up rouge animée.**
  - Un `<dialog>` modal (`showModal()`), thème rouge (bordure, halo et icône
    « ! » rouges sur fond sombre, cohérent avec le site), titre « Objectif
    très ambitieux » (`aria-labelledby`), texte ci-dessus, bouton
    « J'ai compris » qui reçoit le focus ; Échap ferme aussi.
  - Animation d'ouverture : fond qui s'assombrit en fondu, carte qui
    apparaît en montant légèrement avec un léger rebond, halo rouge qui
    pulse 2 fois autour de l'icône. Avec `prefers-reduced-motion` : simple
    apparition, sans mouvement ni pulsation.
  - Quand : à la validation du programme si le verdict est « Peu
    réaliste », puis une fois par session de navigation à l'ouverture de la
    page (clé `sessionStorage` par plan), pas à chaque recalcul.
  - Le même texte reste visible dans un encadré rouge en tête du plan
    (sans animation), pour le relire après fermeture.
  - Styles dans `css/style.css` (règles nouvelles, pas de nouvelle feuille).
- Le bandeau de faisabilité existant reste affiché tel quel.

## Verdict de chaque séance

- Après « Enregistrer la séance », chaque séance Hybride affiche un verdict
  clair, dans son résumé et dans l'annonce `aria-live` :
  **« Séance réussie »** (tous les objectifs atteints), **« Séance
  partielle »** (au moins la moitié) ou **« Séance ratée »** (moins de la
  moitié). Ce verdict est calculé depuis les cases « objectif atteint »
  existantes : rien de plus à saisir.

## Écart trop grand : demander à l'athlète

- Petit écart : l'adaptation automatique existante continue (allures et
  charges ajustées de quelques %).
- **Écart trop grand** = sur les 3 dernières séances Hybride validées (hors
  footings faciles et mobilité), au moins 2 « ratées », **ou** vitesse réelle
  moyenne des 3 dernières séances de course à moins de 95 % de la vitesse
  prévue. Calcul dans `training-log.js` (fonction réutilisable).
- Dans ce cas, un encadré s'affiche en tête du plan (et le statut l'annonce) :
  « Ça devient trop dur : tes dernières séances sont à X % de ce qui était
  prévu. Veux-tu adapter le programme ? » avec deux boutons :
  - **« Adapter le programme »** : à partir de la semaine en cours, la
    progression vise la **projection réaliste** de l'analyse (temps HYROX
    `planTarget`, VDOT projeté) au lieu des temps cibles ; les semaines
    passées ne changent pas. L'objectif du Dashboard n'est pas modifié. Un
    bandeau rappelle « Programme adapté le … : il vise h:mm:ss au lieu de
    h:mm:ss » avec un bouton « Revenir à mes temps cibles ».
  - **« Garder mes temps cibles »** : l'encadré disparaît ; il ne revient
    qu'après de **nouvelles** séances ratées (au moins 2 nouvelles séances
    validées depuis le refus).
- Le choix est enregistré dans les réglages du programme validé (journal,
  donc synchronisé avec le compte) : nouvelle fonction
  `LuxaTrainingLog.updateSettings(program, settings)` qui modifie les
  réglages sans changer la date de validation.

## Hors périmètre

Programmes Course et HYROX inchangés. Dashboard inchangé.

## Tests

- Objectif irréaliste (10 km 47:15 → 38:00, HYROX 1:25:00 → 1:10:00, 10 semaines) :
  avertissement visible ; allure VMA de la semaine 1 = allure intervalles du
  VDOT actuel (± 1 s) ; allure VMA de la dernière semaine de charge = allure
  du VDOT cible (± 1 s) ; temps HYROX de la simulation = objectif ; pas de
  mention « plan ».
- Objectif réaliste : aucun avertissement.
- Progression monotone : l'allure VMA ne ralentit jamais d'une semaine de
  charge à la suivante.
- Les tests existants restent verts (le test de bornage par le seuil est à
  ajuster si ses hypothèses changent).
