# Classements LUXA FIT — limites des performances impossibles (lot K-3)

Valeurs du jeu `limits-1` de `js/ranking-reference.js`. Un test compare ce document au fichier.

**Décision du propriétaire, 22 décembre 2026 :** une performance physiquement impossible ne donne jamais de rang, même confirmée. Entre le repère (course) ou le record enregistré (SBD) et la limite, une vérification par une personne est exigée.

## 1. Les quatre niveaux

| Niveau           | Quand                                                     | Compte ?                                      |
| ---------------- | --------------------------------------------------------- | --------------------------------------------- |
| **Normale**      | Aucune alerte                                             | Oui                                           |
| **Inhabituelle** | Au moins une alerte (`alerts-1`), sans dépasser le repère | Après confirmation du membre                  |
| **À vérifier**   | Meilleure que le repère, jusqu'à la limite comprise       | Non, tant qu'une personne ne l'a pas vérifiée |
| **Impossible**   | Au-delà de la limite                                      | Jamais                                        |

Dans tous les cas, la performance peut être enregistrée. **La procédure de vérification par une personne n'existe pas encore :** jusqu'à sa création, une performance « à vérifier » reste sans rang.

Aucun pourcentage ni percentile ne sert à refuser. Une performance réelle peut dépasser 100 % de la référence : le marathon de Sabastian Sawe (1:59:30, Londres, 26 avril 2026) vaut 100,9 % de `running-1`.

## 2. Course

**Source unique :** les temps de référence de `running-1`, donc les tables « Age Grade Road 2025 » d'Alan Jones (CC0 1.0), déjà utilisées pour les seuils. Aucune statistique de World Athletics.

**Repère :** temps de référence le plus rapide de la distance, tous âges confondus. Il vaut pour la route et pour la piste, car ces tables n'ont pas de temps sur piste.

**Limite :** l'allure moyenne ne peut pas dépasser l'allure de référence de la distance plus courte. Il faudrait sinon courir plus longtemps à cette allure. Aucune distance de `running-1` n'est plus courte que 5 km : on prend l'allure de référence du 5 km, accélérée dans le même rapport qu'entre 10 km et 5 km. Le temps limite est arrondi à la seconde inférieure, au bénéfice du membre.

| Distance      | Calcul de la limite (`R` : repère en secondes) |
| ------------- | ---------------------------------------------- |
| 5 km          | `R(5 km) × [R(5 km) ÷ 5] ÷ [R(10 km) ÷ 10]`    |
| 10 km         | `R(5 km) × 10 ÷ 5`                             |
| Semi-marathon | `R(10 km) × 21,0975 ÷ 10`                      |
| Marathon      | `R(semi-marathon) × 42,195 ÷ 21,0975`          |

### Course, hommes

| Distance   | Limite  | Repère  |
| ---------- | ------- | ------- |
| 5 km       | 12:26   | 12:49   |
| 10 km      | 25:38   | 26:24   |
| 21,0975 km | 55:41   | 57:31   |
| 42,195 km  | 1:55:02 | 2:00:35 |

### Course, femmes

| Distance   | Limite  | Repère  |
| ---------- | ------- | ------- |
| 5 km       | 13:25   | 13:54   |
| 10 km      | 27:48   | 28:46   |
| 21,0975 km | 1:00:41 | 1:02:52 |
| 42,195 km  | 2:05:44 | 2:09:56 |

**Conséquence :** un temps de niveau record du monde peut être plus rapide que le repère. Il est alors « à vérifier », jamais refusé d'office.

## 3. SBD

**Record enregistré :** charge raw la plus lourde jamais réussie, toutes fédérations confondues, par une personne du même sexe et de ce poids ou plus légère. **Limite :** même recherche, jusqu'à 10 kg de poids de corps en plus.

- Source : OpenPowerlifting, archive du 19 décembre 2026, domaine public (empreinte dans `calibration/commun.mjs`). Aucun filtre d'âge, de fédération, de contrôle antidopage ou de classement.
- Calcul : `node limites.mjs <archive>`, dans ce dossier. Charges en kg, arrondies au demi-kilo supérieur.
- Par construction, aucune charge raw de cette archive ne dépasse la limite.
- Un plafond unique par mouvement laisserait passer 450 kg au squat à 55 kg de poids de corps. D'où les tranches.

### Squat, hommes

| Poids de corps jusqu'à | Record enregistré | Limite |
| ---------------------: | ----------------: | -----: |
|                     50 |               250 |  292,5 |
|                     60 |             292,5 |  347,5 |
|                     70 |             347,5 |    355 |
|                     80 |               355 |  365,5 |
|                     90 |             365,5 |  387,5 |
|                    100 |             387,5 |  408,5 |
|                    110 |             408,5 |    411 |
|                    120 |               411 |    455 |
|                    130 |               455 |    468 |
|                    160 |               468 |    468 |
|                    170 |               468 |    470 |
|                    180 |               470 |    491 |
|                    300 |               491 |    491 |

### Squat, femmes

| Poids de corps jusqu'à | Record enregistré | Limite |
| ---------------------: | ----------------: | -----: |
|                     40 |               165 |  172,5 |
|                     50 |             172,5 |  230,5 |
|                     60 |             230,5 |  230,5 |
|                     70 |             230,5 |    290 |
|                    110 |               290 |    290 |
|                    120 |               290 |    311 |
|                    130 |               311 |  318,5 |
|                    140 |             318,5 |  330,5 |
|                    300 |             330,5 |  330,5 |

### Bench, hommes

| Poids de corps jusqu'à | Record enregistré | Limite |
| ---------------------: | ----------------: | -----: |
|                     50 |               189 |  210,5 |
|                     60 |             210,5 |  237,5 |
|                     70 |             237,5 |  250,5 |
|                     80 |             250,5 |    280 |
|                     90 |               280 |  287,5 |
|                    100 |             287,5 |    305 |
|                    110 |               305 |    305 |
|                    120 |               305 |  306,5 |
|                    130 |             306,5 |    320 |
|                    140 |               320 |  327,5 |
|                    160 |             327,5 |  327,5 |
|                    170 |             327,5 |    335 |
|                    190 |               335 |    335 |
|                    200 |               335 |    355 |
|                    300 |               355 |    355 |

### Bench, femmes

| Poids de corps jusqu'à | Record enregistré | Limite |
| ---------------------: | ----------------: | -----: |
|                     40 |               106 |    135 |
|                     50 |               135 |    145 |
|                     60 |               145 |    158 |
|                     70 |               158 |  170,5 |
|                     80 |             170,5 |    183 |
|                     90 |               183 |    184 |
|                    100 |               184 |    184 |
|                    110 |               184 |  202,5 |
|                    120 |             202,5 |  207,5 |
|                    300 |             207,5 |  207,5 |

### Deadlift, hommes

| Poids de corps jusqu'à | Record enregistré | Limite |
| ---------------------: | ----------------: | -----: |
|                     50 |               257 |    303 |
|                     60 |               303 |    350 |
|                     70 |               350 |    365 |
|                     80 |               365 |    413 |
|                     90 |               413 |  433,5 |
|                    100 |             433,5 |  472,5 |
|                    110 |             472,5 |  472,5 |
|                    120 |             472,5 |  492,5 |
|                    300 |             492,5 |  492,5 |

### Deadlift, femmes

| Poids de corps jusqu'à | Record enregistré | Limite |
| ---------------------: | ----------------: | -----: |
|                     40 |               130 |  212,5 |
|                     50 |             212,5 |  238,5 |
|                     60 |             238,5 |    260 |
|                     70 |               260 |    280 |
|                     80 |               280 |  297,5 |
|                    120 |             297,5 |  297,5 |
|                    130 |             297,5 |  298,5 |
|                    300 |             298,5 |  298,5 |

## 4. Conséquences et limites connues

1. **Une vraie performance au-delà de la limite** reste sans rang jusqu'à un nouveau jeu (`limits-2`). Revoir les limites à chaque nouvelle édition des tables ou de l'archive.
2. **Une fausse performance sous le repère** reste possible : le membre la confirme. Aucune limite ne remplace une preuve.
3. **L'âge et le poids de corps sont déclarés.** Le moteur ne peut pas détecter une fausse déclaration.
4. **La limite ne dépend pas de l'âge.** Un temps de champion du monde déclaré à 70 ans est une alerte, pas un refus.
5. **HYROX n'a aucune limite**, car il n'a aucun rang.
6. **Droits :** les deux sources sont libres (CC0 1.0 et domaine public). Une première rédaction de `limits-1`, jamais mise en ligne, utilisait 20 temps de World Athletics : elle a été remplacée avant tout usage, donc sans changer `ENGINE`.

## 5. Changer une limite

Ajouter un jeu, le désigner dans `CURRENT_LIMITS`, mettre à jour ce document et **augmenter `ENGINE`**. Une limite est une règle objective, relue à chaque calcul : le nouveau numéro de moteur ajoute une étape `recalculation` si un classement change. Les étapes passées ne sont jamais réécrites.
