# Classements LUXA FIT — interface (lot K-2)

Pour le propriétaire et pour le lot K-6. Description des parcours et des écrans. Force, Course et HYROX sont développés en local : [écrans, règles et écarts](../k6/README.md), [saisie HYROX](../k7/README.md). Les schémas montrent le contenu et l'ordre, pas l'aspect final.

Vue d'ensemble et historique des décisions : [architecture.md](architecture.md). États et raisons : [calculation-engine.md](calculation-engine.md).

## 1. Place dans le site

- Nouvelle page `classements.html`, réservée aux membres. Un visiteur voit la vitrine habituelle, avec un texte propre aux classements.
- Quatrième lien réservé au membre, après « Accueil » : Mes programmes, Dashboard, **Classements**, Historique. Largeur à contrôler entre 761 et 960 px.
- Page absente de `sitemap.xml`, comme les autres pages membre.
- « Historique » garde les programmes et les records. L'historique des classements reste sur la nouvelle page, avec un lien entre les deux.

Identité : fond sombre, titres Barlow Condensed, badges de rang existants (`.rank-logo`, `.rank-bronze`…), barres de progression existantes. Le lime reste réservé aux actions et aux données.

### Quatre présentations, jamais confondues

| Résultat                    | Badge                             | Texte obligatoire            |
| --------------------------- | --------------------------------- | ---------------------------- |
| **Rang définitif**          | Plein                             | « Rang définitif »           |
| **Rang indicatif**          | Contour continu, sans remplissage | « Rang indicatif »           |
| **Tendance**                | Contour en pointillés             | « Tendance »                 |
| **Aperçu avant validation** | Même contour, sans remplissage    | « En attente de validation » |

Un badge plein exige toutes ces conditions : épreuves requises complètes (pour un global), version officielle, seuils confirmés et calcul validé par le serveur. Tant que les versions sont candidates, **aucun badge plein n'apparaît**.

## 2. Parcours

| Situation                | Parcours                                                                                                                      |
| ------------------------ | ----------------------------------------------------------------------------------------------------------------------------- |
| Première visite          | Présentation courte → catégorie de référence → distances de course → « Ajouter une performance » ou « Partir de mes records » |
| Membre avec des records  | Choisir un record → compléter âge, poids et conditions → aperçu du rang → enregistrer                                         |
| Nouvelle performance     | Ajouter → aperçu → enregistrer → « En attente de validation » → résultat validé                                               |
| Performance inhabituelle | Aperçu → « Vérifie ta saisie » → corriger ou confirmer → enregistrer                                                          |
| Rang provisoire          | « Pourquoi provisoire ? » → épreuves manquantes → ajouter                                                                     |
| Erreur de saisie         | Performance → Corriger → ancienne ligne retirée, raison dans l'historique                                                     |
| Autre catégorie          | Page → « Changer de catégorie » → effet expliqué → confirmer                                                                  |
| Nouveaux seuils          | Encadré → comparaison avant et après → appliquer                                                                              |

## 3. Écrans

### 3.1 Vue d'ensemble

```
Mes classements                                   [ Ajouter une performance ]
Compare tes performances à des repères de ton âge et de ta catégorie.
Ces classements ne changent pas tes programmes.

┌ FORCE SBD ────────┐ ┌ COURSE ───────────┐ ┌ HYROX ────────────┐
│ (Tendance Elite)  │ │ [Or]              │ │ Référentiel       │
│ Provisoire        │ │ sur 5 km et 10 km │ │ indisponible      │
│ 2 mouvements / 3  │ │ Rang définitif    │ │ 3 temps gardés    │
│ Il manque :       │ │ ▓▓▓▓▓▓░░░ 68 %    │ │                   │
│ Deadlift          │ │ vers Elite        │ │                   │
│ Voir le détail    │ │ Voir le détail    │ │ Voir mes temps    │
└───────────────────┘ └───────────────────┘ └───────────────────┘
Mon historique · Seuils et conditions
```

Les disciplines suivent partout le même ordre : Force SBD, Course, HYROX. La carte Course suppose une version officielle. Le pourcentage est la partie décimale du niveau : 3,68 donne 68 % vers Elite. Sur mobile, les cartes s'empilent ; les trois restent visibles sans carrousel.

Si le résultat indicatif est meilleur que le définitif, la carte montre les deux : « Champion, rang définitif » puis « Chad, indicatif ».

### 3.2 Détail d'une discipline

```
FORCE SBD          Provisoire · 2 mouvements sur 3 · Tendance Elite
Catégorie : Homme  · Seuils version 1, candidate

Squat      (Elite)     170 kg à 70 kg · 12 déc. 2026 · Rang indicatif
           ▓▓▓▓▓▓▓▓░ 87 % vers Champion · 173,5 kg à ton poids actuel
           Voir les seuils · Mes performances (3)
Bench      (Champion)  135 kg à 70 kg · 12 déc. 2026 · Rang indicatif
Deadlift   Non évalué                     [ Ajouter mon deadlift ]
```

- **Course :** quatre lignes. Une distance inactive est grisée, avec « Ne compte pas », et un bouton « Choisir mes distances ».
- **HYROX :** deux onglets, « Tests isolés » et « Compétition », puis la division. Chaque station montre ses temps et leur évolution, sans rang ni comparaison entre onglets.
- **Mes performances :** toutes, y compris celles à confirmer, non classées, d'une autre catégorie ou retirées, avec leur raison. Chaque ligne ouvre le détail gardé : date, âge, poids, catégorie, pourcentage, version des seuils et état de validation.

### 3.3 Ajouter une performance

Une fenêtre `<dialog>`, sur une seule page qui défile, dans cet ordre :

1. discipline et épreuve ;
2. résultat (listes heures / minutes / secondes pour un temps, demi-kilos pour une charge) et date, jamais future ;
3. âge ce jour-là, et poids en SBD ;
4. conditions, sous forme de choix courts ;
5. preuve facultative ;
6. aperçu : « Aperçu : **Elite** » ou « Elle sera enregistrée sans rang : … » ;
7. « Enregistrer ».

| Champ     | Préremplissage                                                                           |
| --------- | ---------------------------------------------------------------------------------------- |
| Âge       | Profil, seulement si la date est aujourd'hui. Sinon : « Quel âge avais-tu ce jour-là ? » |
| Poids     | Pesée du même jour ; à défaut profil si la date est aujourd'hui ; sinon vide             |
| Catégorie | Dernier choix, modifiable depuis la page et non depuis la fenêtre                        |

Règles : aucune condition cochée d'avance ; message d'erreur sous le champ concerné ; saisie conservée après une erreur ; texte « Une charge réellement soulevée compte, même sur plusieurs répétitions. Inutile de tester ton maximum. » La liste des heures actuelle s'arrête à 9 ; un marathon peut durer plus longtemps, la nouvelle page doit donc permettre davantage.

### 3.4 Performance inhabituelle

```
Vérifie ta saisie
Squat · 280 kg · 12 déc. 2026 · 28 ans · 70 kg
Cette performance est très élevée. Elle est peut-être exacte.
[ Corriger ]   [ Confirmer cette performance ]   Décider plus tard
```

- « Décider plus tard » l'enregistre avec « À confirmer » : elle ne compte pas encore et la page le rappelle.
- « Confirmer » enregistre la décision et sa date. La performance compte, avec la mention « Confirmée par toi ».
- Le texte n'accuse jamais le membre et ne bloque jamais un résultat réel.
- « Confirmer » n'est pas sélectionné d'avance.

### 3.5 Partir de mes records

**Remplacé le 23 décembre 2026** par la reprise automatique (`../../2026-12-23-podium-dashboard/README.md`). Conception d'origine :

Liste des records datés du journal, à défaut des records du Dashboard sans date. Chaque ligne indique ce qui manque (« poids du jour, conditions »). Rien n'est importé sans passer par la fenêtre d'ajout, et aucun record estimé n'est proposé.

### 3.6 Changer de catégorie

La fenêtre explique l'effet avant la confirmation : « Tes 6 performances enregistrées dans l'autre catégorie restent visibles, mais ne comptent plus dans ton classement actuel. Tu pourras revenir en arrière. Rien n'est effacé. »

### 3.7 Seuils et conditions

- Tableau des six rangs pour l'épreuve choisie, calculé pour l'âge et le poids du membre ; valeurs modifiables pour comparer, sans rien enregistrer.
- Statut de chaque seuil, écrit en toutes lettres : Confirmé, Provisoire, À confirmer, Référentiel indisponible. Avec la raison pour les trois derniers.
- État de la version : « candidate », « officielle » ou « remplacée ».
- Conditions de validation, et origine des seuils : « Seuils LUXA FIT, calculés à partir de résultats de compétition. Ce ne sont pas des normes officielles. » En SBD, préciser que 100 % correspond au milieu des **compétiteurs**, pas de tous les pratiquants.
- « Un résultat validé a été recalculé par LUXA FIT à partir de ce que tu as déclaré. Ta performance n'est pas vérifiée par une personne. »
- Crédit à OpenPowerlifting et aux tables d'âge d'Alan Jones.

### 3.8 Historique

```
12 déc. 2026   Squat : Or → Elite            170 kg, réalisé le 10 déc.
03 déc. 2026   Course : Provisoire → Or       10 km ajouté
01 déc. 2026   Catégorie de référence changée 4 performances ne comptent plus
28 nov. 2026   Squat : Elite → Or             Performance corrigée
Meilleur rang définitif atteint en Course : Or · seuils version 1
```

Il lit les résultats officiels du serveur, jamais l'aperçu. Une baisse indique toujours sa raison. Performance corrigée ou retirée : texte et mention « Retirée », pas seulement une couleur.

### 3.9 Nouvelle version des seuils

```
De nouveaux seuils SBD sont disponibles (version 2)
                 Actuel      Nouveau
Squat            Elite       Elite
Global           Champion    Elite
Pourquoi ce changement ?
[ Appliquer les nouveaux seuils ]      [ Plus tard ]
```

## 4. Messages

| Situation                 | Texte affiché                                                                        |
| ------------------------- | ------------------------------------------------------------------------------------ |
| En attente du serveur     | En attente de validation. Ton résultat sera recalculé dès que possible.              |
| Serveur injoignable       | Validation impossible pour l'instant. Ta performance est gardée.                     |
| Aperçu différent          | Résultat recalculé : ton rang validé est Or.                                         |
| À confirmer par le membre | À confirmer : relis cette performance pour qu'elle compte.                           |
| À vérifier                | Performance exceptionnelle : enregistrée, sans rang tant qu'elle n'est pas vérifiée. |
| Résultat impossible       | Enregistré sans rang : ce résultat dépasse la limite possible. Vérifie ta saisie.    |
| Version candidate         | Rang indicatif : ces seuils sont encore en cours de vérification.                    |
| Seuil provisoire          | Rang indicatif : ce seuil est provisoire.                                            |
| Seuil à confirmer         | Rang indicatif : nous manquons de données fiables pour ce seuil.                     |
| Référentiel absent        | Référentiel indisponible. Ton résultat est gardé, sans rang pour l'instant.          |
| Sous Bronze               | En route vers Bronze · 89 %                                                          |
| Aucune performance        | Non évalué. Ajoute une performance pour obtenir ton rang.                            |
| Global provisoire         | Provisoire : il manque ton deadlift. La tendance peut changer.                       |
| Moins de 18 ans           | Les classements commencent à 18 ans. Ton résultat est gardé.                         |
| Poids hors limites        | Pas encore de référentiel fiable pour ce poids de corps.                             |
| 75 ans et plus, SBD       | Pas encore de référentiel fiable pour cet âge.                                       |
| Conditions non respectées | Enregistré sans rang : le deadlift avec sangles n'est pas classé.                    |
| Autre catégorie           | Ne compte pas : enregistrée dans l'autre catégorie de référence.                     |
| Charge déjà soulevée      | Tu as déjà soulevé cette charge. Refais-la à ton poids actuel pour passer Elite.     |
| Non synchronisé           | Gardé sur cet appareil, pas encore dans ton compte.                                  |
| Ancienne version du site  | Actualise la page pour voir ton classement validé.                                   |

Ne jamais écrire « échec », « norme officielle », « scientifiquement validé » ou « performance certifiée ».

## 5. Accessibilité et mobile

- Rangs et statuts toujours écrits ; la couleur ou le contour ne porte jamais seul une information.
- Barres avec `role="progressbar"` et texte équivalent ; résultat d'un enregistrement et de la validation annoncé par `aria-live`.
- Fenêtre : focus à l'ouverture, retour au bouton à la fermeture, touche Échap, confirmation si une saisie serait perdue.
- Champs de 16 px au moins sur écran tactile ; page utilisable à 320 px sans défilement horizontal ; tableaux de seuils en lignes « libellé / valeur » sous 480 px.
- Montée de rang : animation seulement après la validation par le serveur, pour un rang définitif obtenu depuis cet appareil. Aucune si `prefers-reduced-motion`.
- Textes créés avec `textContent`. Une preuve n'est un lien que si elle commence par `https://`, ouvert dans un nouvel onglet avec `rel="noopener noreferrer"`.

## 6. Éviter la confusion entre les rangs

| Aujourd'hui                               | Prévu (lot K-8)                                                              |
| ----------------------------------------- | ---------------------------------------------------------------------------- |
| « Mes rangs » (accueil, Dashboard)        | « Niveaux d'entraînement », avec « Ils règlent le volume de tes programmes » |
| « ton rang Force Or » dans les programmes | « ton niveau Force Or »                                                      |
| « Rangs Bronze → Chad » dans la vitrine   | Texte revu avec les deux systèmes                                            |
| Récit public de l'auteur                  | Inchangé                                                                     |

- Ce lot ne change que des textes et les tests qui les lisent ; ni calcul, ni attribut, ni `performance.js`. Quelques textes, comme « Niveau supérieur ! … rang Or », sont écrits dans `performance.js` et resteront donc tels quels, sauf accord distinct.
- La nouvelle page dit « classement » et « rang ». Les programmes disent « niveau d'entraînement ».
- Phrase présente sur la page : « Tes classements comparent tes performances. Tes niveaux d'entraînement règlent tes programmes. Ils peuvent être différents. »
