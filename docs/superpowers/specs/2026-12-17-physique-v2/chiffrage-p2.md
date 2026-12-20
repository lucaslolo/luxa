# Musculation V2 — valeurs à valider avant P-2 et P-3

Dossier de décision pour le propriétaire. La conception (`conception.md`, même dossier) est validée, sauf les valeurs de sa section 17.3, qu'aucun code ne doit utiliser avant accord. Ce dossier les reprend une par une : valeur proposée, ce sur quoi elle repose, ce qu'elle pilote et ce qui se passe si elle est mal choisie.

## Décisions définitives du propriétaire (20 décembre 2026)

Ces décisions remplacent les valeurs proposées plus bas, qui restent pour mémoire (justifications et sources). En cas d'écart, **cette section fait foi**.

- **V1 — Plages de répétitions** (validée avec modification)
  - Powerbuilding : 1 mouvement SBD lourd par séance, 3–5 séries de 3–6 répétitions ; autres exercices 6–12.
  - Hypertrophie : mouvements de base 6–12, autres exercices 6–15. Aucun SBD imposé.
  - Force : tables existantes ; assistance 2–3 séries de 5–10.
- **V2 — Profil prudent** (validée avec modification) : SBD en **8–12** répétitions ; RIR 3 au minimum ; aucun test de 1RM ; aucun échec prescrit.
- **V3 — Portions d'épaule** (validée avec modification) : si épaules prioritaires ou à partir de 4 séances par semaine, au moins **2 séries directes par semaine** pour la portion latérale et pour la postérieure ; aucune série ajoutée si ce volume direct est déjà atteint.
- **V4 — Priorité** : validée telle quelle.
- **V5 — Volume** : validée telle quelle. Départ au bas de la fourchette ; hausse seulement si récupération et performances le permettent ; plafonds = limites, pas objectifs.
- **V6 — Hausse du volume** : validée telle quelle.
- **V7 — Organisation** : validée telle quelle. Aucun grand groupe absent de la semaine.
- **V8 — Séries par muscle et par séance** (validée avec modification) : cible habituelle **6–8** séries effectives ; maximum indicatif 10 ; au-delà, répartir sur une autre séance lorsque c'est possible.
- **V9 — Budget de durée** (validée avec modification)
  - Série : 45 s pour le calcul prévisionnel.
  - Repos : 2–3 min sur les mouvements de base, **60–120 s** en isolation.
  - Échauffement général : 5–10 min.
  - Séries de montée en charge comptées à part.
  - Transitions et installation du matériel ajoutées au calcul.
- **V10 — Récupération** (validée avec modification) : 48 h entre deux sollicitations principales du même grand groupe ; 72 h entre deux séances lourdes de squat ou de soulevé de terre ; 24 h pour les compléments. **Délais indicatifs**, adaptables selon la récupération réelle. Semaine allégée : semaine 4, 60 % des séries, +2 RIR.
- **V11 — Fatigue** (validée avec modification)
  - Une séance à effort 9–10 sans douleur : aucune modification immédiate, pas de hausse de charge à la séance suivante du groupe concerné.
  - Deux séances consécutives à 9–10 : proposer une adaptation ou une semaine allégée.
  - Bilan « trop dur » : proposer une adaptation.
  - Douleur signalée : adapter immédiatement l'exercice concerné.
- **V12 — RIR** : validée telle quelle. Quand plusieurs ajustements de prudence s'appliquent, seul le plus grand compte ; semaine allégée +2 ; plafond 3 ; profil prudent 3 au minimum ; échec jamais imposé.
- **V13 — Progression des charges** (validée avec modification)
  - Mouvements de base du haut du corps : +1 à 2,5 kg. Du bas du corps : +2,5 kg. Isolation : +1 à 2 kg.
  - Hausse seulement si toutes les séries atteignent le haut de la plage au RIR demandé, technique correcte et sans douleur.
  - Proposée au membre ; répétitions ramenées ensuite au bas de la plage.
- **V14 — Échecs répétés** (validée avec modification)
  - Deux séances consécutives échouées sur le même exercice : proposer une adaptation.
  - Dans l'ordre : charge −7,5 %, puis une série en moins, puis un exercice moins exigeant. Une seule modification principale à la fois.
  - Une séance non réalisée ne compte pas comme un échec.
  - Douleur : traitement distinct, adaptation dès le premier signalement.
- **V15 — Tables expert** (validée avec modification) : Bronze et Argent → tables débutant ; Or, Elite, Champion et Chad → tables expert, après vérification de l'expérience et des performances.

### Points à préciser avant leur implémentation

| Point                                                                                                                 | Question                                                                                                                                             | Lot |
| --------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- | --- |
| V9                                                                                                                    | Durée retenue pour une transition ou une installation de matériel, et pour une série de montée en charge.                                            | P-2 |
| V15                                                                                                                   | « Vérifier l'expérience » contredit la décision P-1 de ne pas utiliser l'ancienneté déclarée dans la logique V2. Quelles vérifications exactes ?     | P-2 |
| V10                                                                                                                   | Quels signes de récupération réelle raccourcissent ou allongent un délai (proposition : ceux de V11 seulement) ?                                     | P-2 |
| V13                                                                                                                   | Haut du corps : la proposition par défaut est-elle +2,5 kg, ou le membre choisit-il entre 1 et 2,5 kg ?                                              | P-3 |
| V14                                                                                                                   | Signes de l'« exercice impossible » : seulement « 0 répétition à la charge prévue », les séances non réalisées et la douleur étant traitées à part ? | P-3 |
| Pour chacune, trois réponses possibles : « validée », « validée avec modification » (donner la valeur), « à revoir ». |

Les deux sujets reportés par le propriétaire (exercices d'avant-bras, corrections anatomiques) ne sont pas repris ici.

## Ce qui bloque quoi

| Lot | Valeurs nécessaires                    |
| --- | -------------------------------------- |
| P-2 | V1 à V10, V15                          |
| P-3 | V11 à V14 (charges, RIR, fatigue, pas) |

Les valeurs marquées **existant** reprennent un comportement déjà en production : les valider ne change rien pour les programmes actuels.

## Valeurs

### V1 — Plages de répétitions et de séries des trois approches (conception § 2.3)

| Approche      | Travail SBD                                                                      | Reste de la séance             |
| ------------- | -------------------------------------------------------------------------------- | ------------------------------ |
| Powerbuilding | Un mouvement SBD par séance, rôle « lourd » des tables Force, 3 à 5 séries × 3–6 | 6–12 répétitions               |
| Hypertrophie  | Aucun SBD imposé ; mouvements de base en 6–12                                    | 6–15 répétitions               |
| Force         | Tables du programme Force (**existant**)                                         | Assistance : 2–3 séries × 5–10 |

- **Repose sur** : des résultats d'hypertrophie comparables entre charges lourdes et légères tant que les séries sont menées près de l'échec (Schoenfeld 2017b), et une force qui progresse mieux avec des charges lourdes. Les plages 6–12 / 6–15 sont des conventions courantes, pas des valeurs démontrées au chiffre près.
- **Pilote** : les objectifs de répétitions affichés et la double progression (V13).
- **Si mal choisie** : une plage trop basse en Hypertrophie fatigue davantage pour le même gain ; trop haute, les séances s'allongent.

### V2 — SBD pour un profil prudent (§ 2.4)

Séries de **6 à 8 répétitions**, sans semaine de test du 1RM, RIR 3 au minimum (**existant** pour le RIR).

- **Repose sur** : la règle actuelle « pas de séries courtes et lourdes » pour un profil prudent (60 ans et plus, douleurs, limitations).
- **Si mal choisie** : trop bas, la règle de prudence n'est plus respectée.

### V3 — Seuil de la règle des portions d'épaule (§ 4.5)

Au moins une série directe de portion latérale et une de portion postérieure par semaine, dès que les épaules sont prioritaires **ou** que la semaine compte **4 séances ou plus**.

- **Repose sur** : à 2 ou 3 séances, les développés et tirages couvrent déjà les portions ; au-delà, il reste la place d'ajouter une isolation sans retirer un grand groupe.
- **Si mal choisie** : trop bas, des séances courtes perdent un exercice utile ailleurs.

### V4 — Volume et fréquence d'une priorité (§ 5.3)

- Volume au **haut de la fourchette** du rang (V5).
- Au moins **2 séances par semaine** pour un groupe prioritaire dès **3 séances** par semaine.
- **Repose sur** : un avantage d'une fréquence de 2 fois par semaine sur 1 fois à volume égal pour l'hypertrophie (Schoenfeld 2016 ; Schoenfeld 2019 nuance : l'effet tient surtout au volume).
- **Si mal choisie** : la priorité prend trop de place sur les autres groupes.

### V5 — Fourchettes de volume par rang et plafonds (§ 6.2)

Séries effectives par groupe et par semaine (une série principale = 1, secondaire = 0,5) :

| Rang général | Non prioritaire | Prioritaire | Plafond |
| ------------ | --------------- | ----------- | ------- |
| Bronze       | 6 – 10          | 10 – 12     | 12      |
| Argent       | 8 – 12          | 12 – 14     | 14      |
| Or           | 10 – 14         | 14 – 16     | 16      |
| Elite        | 10 – 16         | 16 – 18     | 18      |
| Champion     | 12 – 18         | 18 – 20     | 20      |
| Chad         | 12 – 18         | 18 – 20     | 20      |

- **Repose sur** : 10 séries ou plus par semaine font mieux que moins de 5 (Schoenfeld 2017a) ; zone efficace d'environ 12 à 20 séries chez des personnes entraînées (Baz-Valle 2022) ; rendements décroissants au-delà (Pelland 2024).
- **Rappels validés** : ce sont des repères, pas des objectifs obligatoires ; départ au bas de la fourchette ; petits groupes au bas sauf priorité.
- **Si mal choisie** : trop haut, la récupération ne suit pas (le plafond protège) ; trop bas, la progression ralentit chez les plus avancés.

### V6 — Ampleur d'une hausse de volume (§ 6.3)

**+1 à 2 séries** par groupe et par semaine, au début d'un bloc, seulement si performances stables ou en progrès et récupération bonne, jamais au-delà du plafond. Toujours proposée au membre.

- **Repose sur** : des hausses progressives de l'ordre de 10 à 20 % du volume hebdomadaire, courantes en programmation.

### V7 — Grands groupes et compléments par séance (§ 7.2)

| Rang général   | Grands groupes | Compléments |
| -------------- | -------------- | ----------- |
| Bronze, Argent | 2 – 3          | 1 – 2       |
| Or, Elite      | 2              | 1 – 2       |
| Champion, Chad | 1 – 2          | 1 – 2       |

- **Repose sur** : la règle du propriétaire (Bronze 2 à 3 muscles, Champion 1 à 2) ; les compléments ne comptent pas dans la limite, sinon 11 groupes demanderaient 6 séances.
- **Règle validée** : aucun grand groupe absent de la semaine (passage à 3 si besoin, expliqué).

### V8 — Séries par groupe et par séance (§ 7.2)

Au plus **environ 10 séries effectives** par groupe et par séance.

- **Repose sur** : au-delà, la qualité des séries baisse dans une même séance ; mieux vaut répartir sur deux séances.

### V9 — Durées du budget de séries (§ 7.5)

- Une série : **45 s** d'effort + repos prescrit.
- Repos : **2 à 3 min** sur les mouvements de base (Schoenfeld 2016b), **60 à 90 s** en isolation (**existant**).
- Échauffement : **5 à 10 min** déduites (**existant**).
- **Pilote** : ce qui tient dans la durée choisie, et l'ordre de réduction validé (jamais une priorité, un mouvement de base ou le SBD).

### V10 — Délais de récupération (§ 8.1)

- Même grand groupe en principal : **48 h** entre deux séances.
- Squat et soulevé de terre lourds : **72 h** entre deux séances lourdes.
- Compléments : **24 h**.
- Semaine allégée : semaine 4 du bloc, 60 % des séries, +2 RIR (**existant**).
- **Si mal choisie** : trop long, certaines répartitions deviennent impossibles à 3 séances ; trop court, la fatigue s'accumule.

### V11 — Seuils de fatigue (§ 8.2)

- **Une** séance à effort **9 ou 10** sans douleur : rien ne change, pas de hausse de charge à la prochaine séance de ces groupes.
- **Deux séances de suite** à 9 ou 10, ou bilan « trop dur » : proposition de report ou de semaine allégée.
- **Repose sur** : l'effort sur 10 déjà demandé après chaque séance ; la décision validée qu'une seule mauvaise séance ne déclenche rien d'excessif.

### V12 — RIR hors tables Force (§ 8.3)

| Exercice                  | Powerbuilding | Hypertrophie | Force        |
| ------------------------- | ------------- | ------------ | ------------ |
| SBD lourd                 | 2 – 3         | 1 – 2        | Tables Force |
| Autres mouvements de base | 1 – 2         | 1 – 2        | 2 – 3        |
| Isolation                 | 0 – 2         | 0 – 1        | 1 – 2        |

Avec : +1 RIR en Bronze et Argent ; +1 en semaine 1 du bloc ; +2 en semaine allégée (**existant**) ; plafond 3 hors profil prudent ; profil prudent 3 au minimum (**existant**). Échec jamais prescrit.

**Règle retenue après la réponse du propriétaire (pas d'addition aveugle)** : quand plusieurs ajustements s'appliquent, seul le plus grand compte (Bronze en semaine 1 : +1, pas +2 ; semaine allégée : +2, quel que soit le rang). Le résultat reste plafonné à 3, et le profil prudent garde 3 au minimum.

- **Repose sur** : un RIR plus fiable près de l'échec et chez les entraînés (Zourdos 2016, Helms 2016) ; la proximité de l'échec compte beaucoup pour l'hypertrophie, peu pour la force (Robinson 2024, Refalo 2023).

### V13 — Pas de charge de la double progression (§ 9.2)

**+2,5 kg** sur un mouvement de base, **+1 à 2 kg** en isolation (**existant**), quand toutes les séries atteignent le haut de la plage au RIR visé ; répétitions ramenées au bas de la plage. Hausse proposée au membre.

- **Repose sur** : la plage de 2 à 10 % de l'ACSM (2009).

### V14 — Fatigue, échecs répétés, exercice impossible (§ 9.6)

| Cas                 | Signes proposés                                                                          |
| ------------------- | ---------------------------------------------------------------------------------------- |
| Fatigue             | Une séance manquée ou à effort 9–10, sans douleur : rien ne change                       |
| Échecs répétés      | 2 séances manquées de suite sur le même exercice, sans douleur                           |
| Exercice impossible | 0 répétition à la charge prévue, 3 séances manquées de suite, ou douleur notée deux fois |

Réponse aux échecs répétés, chacune proposée au membre : charge **−7,5 %** (**existant** dans l'ancien Physique, qui l'applique d'office), puis une série de moins, puis un exercice moins exigeant. Deux baisses ne se cumulent jamais.

### V15 — Tables « expert » de l'approche Force (§ 12.1)

Tables « expert » à partir du rang de force **Or** ; « débutant » en Bronze et Argent.

- **Repose sur** : c'est déjà le choix par défaut du programme Force en production (`js/sbd-program.js`, niveau proposé d'après le rang du membre). **Existant.**

## Recommandation

- **V2, V9, V10, V13, V15** reprennent des règles existantes ou très établies : validation simple.
- **V5, V7, V12** sont les plus structurantes : elles fixent le volume et l'intensité de chaque membre. À relire avec attention.
- **V1, V3, V4, V6, V8, V11, V14** sont des conventions raisonnables, faciles à ajuster plus tard (chaque changement passera par une nouvelle version du générateur, sans toucher aux programmes déjà validés).
- Les sources ont été citées de mémoire dans la conception : à relire avant de publier un texte destiné aux membres.
