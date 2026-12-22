# Classements LUXA FIT — spécifications (lot K-0)

Document de référence des classements Course, SBD et HYROX, pour le propriétaire et pour le développement des lots K-1 et suivants. Il ne modifie aucun code, aucune table et aucun programme. Base de lecture : `main` à `f159699` (version 7 du site).

Les tableaux complets sont dans [annexe-seuils.md](annexe-seuils.md).

| Marque       | Sens                                                             |
| ------------ | ---------------------------------------------------------------- |
| **[validé]** | Décision du propriétaire                                         |
| **[retenu]** | Précision ajoutée ici pour rendre la règle applicable, révocable |

Les six décisions prises le 21 décembre 2026 sont à la section 11.

## 1. Les six rangs [validé]

| Niveau | Rang     | Sens            |
| -----: | -------- | --------------- |
|      1 | Bronze   | Débutant        |
|      2 | Argent   | Novice confirmé |
|      3 | Or       | Intermédiaire   |
|      4 | Elite    | Avancé          |
|      5 | Champion | Expert          |
|      6 | Chad     | Exceptionnel    |

- Bronze est accessible à une personne qui débute réellement.
- Sous Bronze, le site affiche « En route vers Bronze » avec la progression, jamais un échec.
- Les seuils sont des choix LUXA FIT contrôlés sur des données réelles. Le site ne les présente jamais comme des normes officielles.

## 2. Règles communes

### 2.1 Du résultat au niveau

Chaque performance donne un **pourcentage** `p` d'une référence (sections 3 et 4), puis un **niveau** `N`. Avec `s1` à `s6` les seuils de Bronze à Chad :

```
p < s1            N = p ÷ s1                          (entre 0 et 1, sous Bronze)
sk ≤ p < s(k+1)   N = k + (p − sk) ÷ (s(k+1) − sk)    (k de 1 à 5)
p ≥ s6            N = 6                               (plafond)
```

- Le **rang** est le plus haut seuil atteint. Un seuil atteint exactement est obtenu.
- Aucun arrondi avant la comparaison. À l'affichage, `p` et `N` sont arrondis **vers le bas**, pour ne jamais montrer 5,0 à quelqu'un qui n'est pas Champion.
- Un seuil de temps est affiché à la seconde inférieure et un seuil de charge au demi-kilo supérieur. Comme les saisies sont en secondes entières et par demi-kilo, le seuil affiché donne toujours le rang. [retenu]

### 2.2 Rang global [validé]

```
global = moyenne des niveaux N des épreuves requises et évaluées
rang global = partie entière de global
```

- Les décimales sont conservées pendant tout le calcul.
- Le niveau est plafonné à 6 : un Chad global exige Chad dans **toutes** les épreuves requises.
- Une épreuve inactive ne compte jamais. Une épreuve active sans performance ne vaut ni 0 ni Bronze : elle est absente de la moyenne et rend le global **provisoire**.

| Discipline | Épreuves requises                                                    |
| ---------- | -------------------------------------------------------------------- |
| Course     | Les distances que le membre a activées (au moins une)                |
| SBD        | Squat, bench et deadlift, tous les trois, non désactivables [retenu] |
| HYROX      | Les huit stations, dans un même contexte et une même division        |

### 2.3 Une épreuve manquante ne doit rien rapporter

La moyenne partielle **surestime** souvent le niveau, surtout si le membre commence par ce qu'il fait le mieux. Contrôle sur les compétiteurs de 20 à 34 ans, à leur première compétition :

| Mouvements saisis  | Rang supérieur au vrai global, hommes | Femmes |
| ------------------ | ------------------------------------: | -----: |
| Le meilleur seul   |                                  41 % |   45 % |
| Les deux meilleurs |                                  20 % |   22 % |

Un global provisoire n'est donc **pas un rang obtenu** [retenu] :

- affichage « Provisoire · 1 mouvement sur 3 · tendance Champion », sans badge plein ni animation ;
- jamais inscrit dans l'historique comme rang global atteint ;
- aucun Chad global provisoire : la tendance affichée s'arrête à Champion ;
- le rang de l'épreuve elle-même reste, lui, pleinement obtenu.

Désactiver une distance de course faible peut aussi faire monter le global. C'est permis, car le membre choisit ses objectifs. L'historique garde la liste des distances actives et indique « changement d'objectifs », sans animation. Le global affiche toujours ses distances (« Or sur 5 km et 10 km »). [retenu]

### 2.4 Deux statuts à ne pas confondre

« Provisoire » pouvait désigner un classement incomplet ou un seuil mal établi. Ce sont désormais deux statuts distincts. [retenu]

| Statut du **classement** du membre | Condition                                  |
| ---------------------------------- | ------------------------------------------ |
| Non évalué                         | Aucune performance valide                  |
| Provisoire                         | Il manque au moins une épreuve requise     |
| Définitif                          | Toutes les épreuves requises sont évaluées |

| Statut du **référentiel**  | Condition                                             |
| -------------------------- | ----------------------------------------------------- |
| Publié                     | Seuil contrôlé                                        |
| Seuil à confirmer          | Seuil calculé, mais données insuffisantes (section 9) |
| Référentiel en préparation | Aucun rang ; la performance est conservée             |

Si une épreuve requise est « en préparation », aucun rang global n'est calculé.

### 2.5 Performances [validé, détails retenus]

| Information               | Course      | SBD         | HYROX       |
| ------------------------- | ----------- | ----------- | ----------- |
| Date de la performance    | obligatoire | obligatoire | obligatoire |
| Catégorie de référence    | obligatoire | obligatoire | obligatoire |
| Âge ce jour-là            | obligatoire | obligatoire | obligatoire |
| Poids de corps ce jour-là | non demandé | obligatoire | non demandé |
| Conditions déclarées      | obligatoire | obligatoire | obligatoire |
| Preuve (lien ou note)     | facultative | facultative | facultative |

- **Meilleure performance :** celle qui donne le `p` le plus haut, et non le plus de kilos ou le chrono le plus court. Exemple, homme de 25 ans : un squat de 140 kg à 75 kg de poids de corps (76,6 %) devance 150 kg à 90 kg (72,6 %).
- **Mauvaise séance :** elle n'abaisse jamais un rang. Une performance n'expire pas ; sa date est affichée.
- **Âge et poids :** ceux du jour de la performance fixent le rang. L'objectif « prochain seuil » utilise l'âge et le poids actuels.
- **Baisse possible dans trois cas seulement :** suppression ou correction de la performance, activation d'une distance plus faible, nouvelle version des seuils. L'historique en donne la raison.
- **Historique :** date, rang avant et après, `N`, épreuves prises en compte, version des seuils, raison.
- **Versions :** des seuils publiés ne sont jamais modifiés ; on publie une nouvelle version.

## 3. Course à pied

### 3.1 Formule

```
p = temps de référence (catégorie, âge, distance) ÷ temps réalisé × 100
temps à atteindre pour un rang = temps de référence × 100 ÷ seuil
```

| Bronze | Argent |   Or | Elite | Champion | Chad |
| -----: | -----: | ---: | ----: | -------: | ---: |
|   30 % |   40 % | 50 % |  60 % |     70 % | 80 % |

Ces six valeurs sont validées. Distances : 5 km, 10 km, semi-marathon (21,0975 km), marathon (42,195 km). Référence par année d'âge : annexe, section 4.

### 3.2 Seuils à 30 ans

| Homme    |  Bronze |  Argent |      Or |   Elite | Champion |    Chad |
| -------- | ------: | ------: | ------: | ------: | -------: | ------: |
| 5 km     |   42:43 |   32:02 |   25:38 |   21:21 |    18:18 |   16:01 |
| 10 km    | 1:28:00 | 1:06:00 |   52:48 |   44:00 |    37:42 |   33:00 |
| Semi     | 3:11:43 | 2:23:47 | 1:55:02 | 1:35:51 |  1:22:10 | 1:11:53 |
| Marathon | 6:41:56 | 5:01:27 | 4:01:10 | 3:20:58 |  2:52:15 | 2:30:43 |

| Femme    |  Bronze |  Argent |      Or |   Elite | Champion |    Chad |
| -------- | ------: | ------: | ------: | ------: | -------: | ------: |
| 5 km     |   46:30 |   34:52 |   27:54 |   23:15 |    19:55 |   17:26 |
| 10 km    | 1:36:03 | 1:12:02 |   57:38 |   48:01 |    41:10 |   36:01 |
| Semi     | 3:30:00 | 2:37:30 | 2:06:00 | 1:45:00 |  1:30:00 | 1:18:45 |
| Marathon | 7:13:50 | 5:25:22 | 4:20:18 | 3:36:55 |  3:05:55 | 2:42:41 |

### 3.3 Contrôles

| Contrôle                     | Résultat                                                                                                                                                     |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Quatre distances entre elles | **Cohérent.** À 30 ans, un même rang correspond à un niveau de course (VDOT) proche sur les quatre distances : Or homme 37,2 à 38,3 ; Chad homme 64,5 à 66,1 |
| Âges et catégories           | **Cohérent.** Aucune rupture anormale de 18 à 99 ans, dans les deux catégories                                                                               |
| Progression                  | **Régulière.** Temps à gagner d'un rang au suivant : 25 %, 20 %, 16,7 %, 14,3 %, 12,5 %                                                                      |
| Accessibilité du Bronze      | **Oui.** Environ 7 km/h (homme) et 6,5 km/h (femme) sur 5 km à 30 ans : alterner course et marche suffit                                                     |
| Résultats réels              | **Compatible.** La grande majorité des arrivants atteint Bronze, une minorité Or et presque personne Chad                                                    |
| Équilibre femmes / hommes    | **Imparfait.** À partir d'Argent, un même rang est atteint par une part plus faible des arrivantes que des arrivants, surtout sur 5 km                       |

Les deux derniers contrôles viennent d'une source sans licence connue : comme le dépôt est public, ses chiffres ne sont pas reproduits ici. Ils mélangent tous les âges. L'écart entre femmes et hommes peut venir de la référence ou de publics différents : les données ne permettent pas de trancher, donc aucune correction n'est inventée.

### 3.4 Conditions [retenu]

- Course sur route ou piste, seul ou en compétition. La marche est permise.
- Temps **écoulé** du départ à l'arrivée, pauses comprises, arrondi à la seconde supérieure.
- Distance au moins égale à celle du classement. Une sortie plus longue compte avec son temps total ; aucune conversion ni estimation.
- Exclus : tapis, vélo, parcours très descendant, chrono extrapolé d'une autre distance.

### 3.5 Âges élevés

Avec l'âge, le seuil Bronze devient très lent. Il dépasse 12 min/km (5 km/h, une marche soutenue) à partir de :

| Catégorie |   5 km |  10 km |   Semi | Marathon |
| --------- | -----: | -----: | -----: | -------: |
| Homme     | 73 ans | 71 ans | 67 ans |   63 ans |
| Femme     | 59 ans | 59 ans | 55 ans |   55 ans |

Bronze reste utile (terminer la distance est un vrai début), avec la mention « seuil à confirmer » à partir de ces âges.

Le seuil dépasse même 15 min/km chez les femmes dès 71 à 75 ans et chez les hommes dès 80 à 84 ans, selon la distance. Or `performance.js` refuse déjà ces allures sur semi et marathon : la saisie des classements devra avoir ses propres limites, sans toucher à ce fichier.

Certaines courses ferment avant le temps Bronze du marathon. L'interface ne doit pas laisser croire qu'un temps Bronze permet de terminer toute course officielle.

## 4. SBD

### 4.1 Formule

```
x = min( ln( min(poids, poids_max) ÷ 80 ), −b ÷ (2 × c) )
R = exp( a + b × x + c × x² ) × facteur d'âge
p = charge réussie ÷ R × 100
```

- `R` estime la **performance médiane d'un compétiteur raw** de même catégorie, même poids et même âge.
- `a`, `b`, `c` et les facteurs d'âge : annexe, section 3.
- `poids_max` : 130 kg (homme), 100 kg (femme). Au-delà, la référence reste constante.
- Le second terme du `min` empêche la courbe de redescendre pour un poids plus élevé.

| Mouvement | Bronze | Argent |   Or | Elite | Champion | Chad homme | Chad femme |
| --------- | -----: | -----: | ---: | ----: | -------: | ---------: | ---------: |
| Squat     |   35 % |   55 % | 70 % |  85 % |    100 % |      129 % |      137 % |
| Bench     |   35 % |   55 % | 70 % |  85 % |    100 % |      130 % |      146 % |
| Deadlift  |   35 % |   55 % | 70 % |  85 % |    100 % |      125 % |      132 % |

Chad est le P95 mesuré chez les compétiteurs de 20 à 34 ans du domaine de poids : 95 % d'entre eux sont en dessous.

> **Correction.** Le rapport précédent donnait 139 / 147 / 132 % pour les femmes. Ce calcul incluait des athlètes de plus de 100 kg, hors du domaine. Le seuil Chad baisse donc de 3 kg au plus au squat, de 1 kg au plus au bench, et ne change pas au deadlift.

### 4.2 Exemples de seuils, 20 à 34 ans (kg)

| Homme           | Bronze | Argent |    Or | Elite | Champion |  Chad |
| --------------- | -----: | -----: | ----: | ----: | -------: | ----: |
| Squat, 70 kg    |     61 |   95,5 | 121,5 | 147,5 |    173,5 |   224 |
| Squat, 80 kg    |     67 |  105,5 |   134 |   163 |    191,5 |   247 |
| Squat, 90 kg    |   72,5 |    114 |   145 |   176 |      207 |   267 |
| Bench, 70 kg    |     40 |     63 |    80 |    97 |      114 |   148 |
| Bench, 80 kg    |     44 |     69 |    88 | 106,5 |    125,5 |   163 |
| Bench, 90 kg    |   47,5 |   74,5 |  94,5 |   115 |      135 | 175,5 |
| Deadlift, 70 kg |   72,5 |    114 |   145 |   176 |      207 |   259 |
| Deadlift, 80 kg |   78,5 |    123 | 156,5 | 189,5 |      223 |   279 |
| Deadlift, 90 kg |     83 |    130 | 165,5 | 200,5 |      236 |   295 |

| Femme           | Bronze | Argent |    Or | Elite | Champion |  Chad |
| --------------- | -----: | -----: | ----: | ----: | -------: | ----: |
| Squat, 50 kg    |   33,5 |   52,5 |  66,5 |    81 |       95 |   130 |
| Squat, 60 kg    |     39 |     61 |  77,5 |    94 |    110,5 |   151 |
| Squat, 70 kg    |   42,5 |     67 |    85 |   103 |    121,5 |   166 |
| Bench, 50 kg    |   18,5 |     29 |    37 |    45 |       53 |    77 |
| Bench, 60 kg    |   21,5 |   33,5 |  42,5 |  51,5 |       61 |  88,5 |
| Bench, 70 kg    |     23 |   36,5 |    46 |    56 |       66 |    96 |
| Deadlift, 50 kg |   41,5 |   65,5 |    83 |   101 |    118,5 | 156,5 |
| Deadlift, 60 kg |     47 |   73,5 |  93,5 | 113,5 |    133,5 |   176 |
| Deadlift, 70 kg |   50,5 |     79 | 100,5 | 121,5 |      143 |   189 |

### 4.3 Contrôle de l'interpolation

- **Dans le domaine :** la médiane observée vaut 95 à 103 % de la courbe. Le moins bon ajustement concerne les hommes de 60 à 65 kg et de 75 à 80 kg, avec une référence environ 4 à 5 % trop haute.
- **Stabilité :** sur 40 rééchantillonnages, la référence varie de moins de 1,5 kg pour un homme de 80 kg et une femme de 60 kg.
- **Problème corrigé :** la courbe femmes redescendait après 92,6 kg au bench et 96,8 kg au deadlift. Elle reste désormais à son maximum.
- **Au-dessus du domaine :** bloquer la référence est légèrement favorable au membre (médiane observée jusqu'à 10 % plus haute chez les hommes jusqu'à 170 kg, 15 % chez les femmes jusqu'à 140 kg).
- **En dessous du domaine** (moins de 55 kg homme, moins de 43 kg femme) : effectifs trop faibles et référence trop exigeante d'environ 10 %. Statut « Référentiel en préparation ».

### 4.4 Développé couché féminin

Quatre groupes de femmes peu ou pas entraînées, issus de trois études :

| Étude                               | Poids moyen | 1RM bench moyen | Niveau |
| ----------------------------------- | ----------: | --------------: | -----: |
| PMC9107721, groupe 1                |     66,5 kg |         36,1 kg |   56 % |
| PMC9107721, groupe 2                |     70,9 kg |         34,5 kg |   52 % |
| PMC7739250 (10 femmes)              |     71,4 kg |         33,8 kg |   51 % |
| Kim, Mayhew et Peterson (21 femmes) |     61,6 kg |         31,9 kg |   52 % |

**Conclusion :** le seuil Bronze est accessible. Une débutante moyenne se situe en haut du Bronze, tout près d'Argent, et peut donc atteindre Argent assez vite. La base 35 / 55 % tient, mais Argent n'est pas exigeant sur ce mouvement.

Les pourcentages utilisent la référence 20–34 ans et le poids moyen du groupe : ce sont des ordres de grandeur.

### 4.5 Deadlift débutant

**Aucune mesure directe vérifiée n'a été trouvée.** Seul contrôle possible, indirect : à la première compétition, on cherche le pourcentage dépassé par la même part d'athlètes qu'au squat.

| Seuil au squat | Bench équivalent (H / F) | Deadlift équivalent (H / F) |
| -------------: | -----------------------: | --------------------------: |
|           55 % |                58 / 58 % |                   61 / 61 % |
|           70 % |                71 / 70 % |                   74 / 74 % |
|           85 % |                86 / 84 % |                   87 / 87 % |
|          100 % |              102 / 101 % |                 101 / 100 % |

Argent et Or au deadlift sont donc **un peu plus faciles** qu'au squat, pour les deux sexes. L'écart devient faible à partir d'Elite. Comme ce contrôle porte sur des compétiteurs et non sur des débutants, les seuils validés ne sont pas changés : Bronze, Argent et Or au deadlift portent « seuil à confirmer ».

### 4.6 Âge

- Moins de 18 ans : aucun classement SBD. [validé]
- 18 à 59 ans : corrections utilisables. Chad y concerne 5 à 10 % des compétiteurs.
- 60 à 74 ans : Chad devient trop facile. Au squat, il est atteint par 13 à 15 % des compétiteurs et 11 à 17 % des compétitrices. Chad porte « seuil à confirmer ».
- 75 ans et plus : « Référentiel en préparation ». Il n'y a que 103 femmes, et chez les hommes (315) Chad serait atteint par 17 à 23 %. [retenu]
- La correction change par tranche. Passer de 59 à 60 ans baisse par exemple le seuil de squat homme de 9 % d'un coup. Une correction continue est à étudier en K-1.
- Ces facteurs comparent des personnes différentes, pas l'évolution des mêmes athlètes.

### 4.7 Conditions [les deux premières validées, les autres retenues]

- Une charge **réellement soulevée** compte pour sa valeur, sans test maximal : 60 kg × 5 valide 60 kg.
- Un 1RM estimé ne donne jamais de rang.
- Raw : ceinture, genouillères souples et protège-poignets autorisés. Exclus : bandes de genoux, combinaison, maillot de bench, sangles au deadlift.
- Squat sous la parallèle, bench avec arrêt sur la poitrine, deadlift verrouillé (conventionnel ou sumo). Exclus : trap bar, Smith machine, aide d'un partenaire.
- La barre fait partie de la charge. Charge et poids de corps sont ceux du même jour.
- L'interface ne pousse jamais à faire un test maximal.

## 5. HYROX

**Aucun seuil n'est défini. Les huit stations et le global affichent « Référentiel en préparation ».** [validé]

| Station            |          Mesure |
| ------------------ | --------------: |
| SkiErg             |         1 000 m |
| Sled Push          |            50 m |
| Sled Pull          |            50 m |
| Burpee Broad Jumps |            80 m |
| Rowing             |         1 000 m |
| Farmers Carry      |           200 m |
| Sandbag Lunges     |           100 m |
| Wall Balls         | 100 répétitions |

- **Contextes séparés :** un test isolé n'est jamais comparé à un temps de compétition. Il y a donc deux séries de huit classements et deux globaux. [validé]
- **Divisions séparées :** Femmes Open, Femmes Pro, Hommes Open, Hommes Pro. Les charges sont enregistrées avec le résultat, car elles peuvent changer d'une saison à l'autre.
- **Sleds isolés :** surface, modèle, poids total et longueur des passages obligatoires. Seules des configurations identiques seront comparées.
- **Ce qui est enregistré :** le temps, sa date et ses conditions, sans rang. Le membre voit sa propre évolution.
- **Jamais utilisé :** une fraction de station convertie en temps complet.

Pour publier une station, il faut : le droit écrit d'utiliser les données, au moins 200 athlètes par groupe, la saison et la division connues, et un contrôle du Bronze sur de vraies premières participations. [retenu]

Le futur global suivra la section 2.2 (moyenne des huit niveaux). Le temps total de course n'est pas une station et n'y entre pas.

## 6. Exemples chiffrés

Membres et résultats fictifs. Pourcentages et niveaux sont arrondis vers le bas.

### 6.1 Course

| Membre                                 | Résultats : %, niveau, rang (prochain seuil)                                                                                                                                                                      | Global                                                                      |
| -------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| Homme 30 ans, 5 km et 10 km actifs     | 5 km 21:02 : 60,9 %, 4,09, Elite (Champion à 18:18)<br>10 km 50:00 : 52,8 %, 3,28, Or (Elite à 44:00)                                                                                                             | **3,68, Or, définitif**                                                     |
| Le même, 5 km non saisi                | 10 km 50:00 : 52,8 %, 3,28, Or (Elite à 44:00)                                                                                                                                                                    | Provisoire, 1 distance sur 2, tendance Or                                   |
| Le même, 10 km non saisi               | 5 km 21:02 : 60,9 %, 4,09, Elite (Champion à 18:18)                                                                                                                                                               | Provisoire, 1 distance sur 2, tendance Elite : ce n'est pas un Elite obtenu |
| Femme 45 ans, quatre distances actives | 5 km 29:30 : 51,9 %, 3,19, Or (Elite à 25:31)<br>10 km 1:02:00 : 50,0 %, 3,00, Or (Elite à 51:40)<br>Semi 2:22:00 : 47,9 %, 2,79, Argent (Or à 2:16:10)<br>Marathon 5:10:00 : 44,6 %, 2,46, Argent (Or à 4:36:52) | **2,86, Argent, définitif**                                                 |
| Femme 30 ans, 5 km actif, débutante    | 5 km 52:00 : 26,8 %, 0,89, en route vers Bronze (Bronze à 46:30)                                                                                                                                                  | 0,89, « En route vers Bronze »                                              |
| Homme 30 ans, 5 km et 10 km actifs     | 5 km 16:01 : 80,0 %, 6,00, Chad<br>10 km 33:01 : 79,9 %, 5,99, Champion (Chad à 33:00)                                                                                                                            | **5,99, Champion, définitif** : une seconde de trop pour Chad               |
| Homme 45 ans, 5 km actif               | 5 km 21:02 : 66,7 %, 4,67, Elite (Champion à 20:04)                                                                                                                                                               | **4,67, Elite, définitif** : même chrono qu'à 30 ans, niveau plus haut      |

### 6.2 SBD

| Membre                                            | Résultats : %, niveau, rang (prochain seuil)                                                                                                                                                            | Global                                                                   |
| ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| Homme 28 ans, 70 kg                               | Squat 170 kg : 98,0 %, 4,87, Elite (Champion à 173,5 kg)<br>Bench 135 kg : 118,7 %, 5,62, Champion (Chad à 148 kg)<br>Deadlift 215 kg : 103,9 %, 5,15, Champion (Chad à 259 kg)                         | **5,21, Champion, définitif**                                            |
| Le même, bench seul                               | Bench 135 kg : 118,7 %, 5,62, Champion (Chad à 148 kg)                                                                                                                                                  | Provisoire, 1 mouvement sur 3, tendance Champion                         |
| Femme 30 ans, 66,5 kg, débutante                  | Squat 40 kg : 33,9 %, 0,97, en route vers Bronze (Bronze à 41,5 kg)<br>Bench 35 kg : 54,6 %, 1,98, Bronze (Argent à 35,5 kg)<br>Deadlift 60 kg : 42,8 %, 1,39, Bronze (Argent à 77,5 kg)                | **1,44, Bronze, définitif**                                              |
| Homme 52 ans, 84 kg                               | Squat 120 kg : 72,1 %, 3,14, Or (Elite à 141,5 kg)<br>Bench 95 kg : 81,1 %, 3,74, Or (Elite à 99,5 kg)<br>Deadlift 160 kg : 80,9 %, 3,73, Or (Elite à 168 kg)                                           | **3,54, Or, définitif**                                                  |
| Femme 26 ans, 60 kg                               | Squat 152 kg : 137,9 %, 6,00, Chad<br>Bench 89 kg : 147,0 %, 6,00, Chad<br>Deadlift 170 kg : 127,5 %, 5,86, Champion (Chad à 176 kg)                                                                    | **5,95, Champion, définitif** : pas de Chad global sans Chad au deadlift |
| Homme 25 ans, 80 kg, aux limites                  | Squat 67 kg : 35,0 %, 1,00, Bronze (Argent à 105,5 kg)<br>Bench 43,5 kg : 34,7 %, 0,99, en route vers Bronze (Bronze à 44 kg)<br>Deadlift 78 kg : 34,9 %, 0,99, en route vers Bronze (Bronze à 78,5 kg) | 0,99, « En route vers Bronze »                                           |
| Homme 25 ans, 140 kg (référence bloquée à 130 kg) | Squat 200 kg : 80,8 %, 3,72, Or (Elite à 210,5 kg)<br>Bench 140 kg : 86,5 %, 4,10, Elite (Champion à 162 kg)<br>Deadlift 230 kg : 86,7 %, 4,11, Elite (Champion à 265,5 kg)                             | **3,98, Or, définitif**, seuils à confirmer                              |

### 6.3 HYROX

| Saisie                                      | Affichage                                                         |
| ------------------------------------------- | ----------------------------------------------------------------- |
| Hommes Open, test isolé, SkiErg 4:21        | Temps enregistré · Référentiel en préparation · aucun rang        |
| Même membre, compétition, SkiErg 4:35       | Conservé à part du test isolé · aucun rang                        |
| Huit stations saisies dans le même contexte | 8 stations sur 8 · Référentiel en préparation · aucun rang global |

## 7. Cas particuliers

| Cas                                 | Règle                                                                                                                                                    |
| ----------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Sexe « Non précisé »                | Demander la catégorie de référence (homme ou femme) pour les classements, sans modifier le profil [validé]. Aucun rang avant la réponse [retenu]         |
| Performance ancienne                | Le profil contient un âge, pas une date de naissance : l'âge du jour de la performance est **demandé**, et prérempli seulement pour aujourd'hui [retenu] |
| Date future                         | Refusée [retenu]                                                                                                                                         |
| Aucune distance de course active    | « Choisis tes distances », aucun global [retenu]                                                                                                         |
| Même performance saisie deux fois   | Une seule compte ; aucun nouveau changement de rang [retenu]                                                                                             |
| Égalité entre deux performances     | La plus ancienne reste la référence [retenu]                                                                                                             |
| Global entier exact (3,00)          | Le rang est obtenu ; le calcul utilise des décimales exactes [retenu]                                                                                    |
| Record déjà présent dans LUXA FIT   | Proposé à l'import, jamais importé seul : il manque souvent la date, le poids ou les conditions [retenu]                                                 |
| Déconnexion, effacement des données | Mêmes règles que les autres données personnelles [retenu]                                                                                                |

## 8. Architecture et protection [validé]

- Les rangs de `js/performance.js` gardent leurs seuils, leur calcul et leurs lecteurs. Ils s'affichent « Niveaux d'entraînement ».
- Les classements sont indépendants. Aucun programme ne les lit, et ils n'influencent ni volume, ni difficulté, ni progression.
- Un test devra prouver que les plans générés et `getMemberRanks()` sont identiques avant et après. [retenu]
- Le schéma technique (tables, RLS, fonctions) relève de K-2.

## 9. Ce qui est figé et ce qui reste à confirmer [validé]

« Figé » signifie qu'aucun changement n'est prévu sans nouvelle version, pas que le seuil est une norme officielle.

| Élément                                                                       | État                                           |
| ----------------------------------------------------------------------------- | ---------------------------------------------- |
| Course, 18 ans et plus, sauf la ligne suivante                                | **Figé**                                       |
| Course, Bronze aux âges de la section 3.5                                     | Seuil à confirmer                              |
| SBD, squat et bench, 18 à 59 ans, dans le domaine de poids                    | **Figé**                                       |
| SBD, deadlift, Elite, Champion et Chad, 18 à 59 ans, même domaine             | **Figé**                                       |
| SBD, deadlift, Bronze, Argent et Or                                           | Seuil à confirmer : aucune mesure de débutants |
| SBD, 60 à 74 ans : Chad                                                       | Seuil à confirmer                              |
| SBD, 60 à 74 ans : squat et bench, autres rangs ; deadlift, Elite et Champion | **Figé**                                       |
| SBD, au-dessus de 130 kg (homme) ou 100 kg (femme)                            | Seuil à confirmer                              |
| SBD, 75 ans et plus, ou sous 55 kg (homme) / 43 kg (femme)                    | Référentiel en préparation                     |
| HYROX, tout                                                                   | Référentiel en préparation                     |

## 10. Sources, licences et limites

### 10.1 Données utilisées pour calculer

| Source                                                                                                             | Licence                          | Usage permis                                                                                          |
| ------------------------------------------------------------------------------------------------------------------ | -------------------------------- | ----------------------------------------------------------------------------------------------------- |
| Tables « Age Grade Road 2025 », Alan Jones ([dépôt](https://github.com/AlanLyttonJones/Age-Grade-Tables))          | CC0 1.0, `LICENSE.md` lu         | Publication libre. Approuvées par l'USATF MLDR le 10 janvier 2025, **pas** par World Athletics ni WMA |
| OpenPowerlifting, export du 19 décembre 2026 ([données](https://openpowerlifting.gitlab.io/opl-csv/bulk-csv.html)) | Domaine public, `LICENSE.txt` lu | Publication libre, mention de la source encouragée. Aucun nom d'athlète n'est repris                  |

Traçabilité :

- Course : commit `4aac6737cb9f216c90a0a610355667cd3d921c61`. SHA-256 du fichier hommes `f9fc6cdc202194dccf730c352d49c025f7466e50049a54224535ece3b956099e`, femmes `3dd4fc6ccba593019066dece02ddda3a8b264c76f338476a6cf6c40917560c99`.
- SBD : SHA-256 de l'archive `1e158f9ba6c2840cc7ac432c6d28d603c32d5a775e12da625681651409d526f2`. Filtres : squat, bench et deadlift, raw, fédération testée, compétition homologuée, depuis 2015, 14 ans et plus, une seule meilleure performance par athlète. 274 816 athlètes retenus ; courbe ajustée sur 103 082 hommes et 48 879 femmes de 20 à 34 ans.

### 10.2 Sources de contrôle

| Source                                                          | Droits                                | Conséquence                                  |
| --------------------------------------------------------------- | ------------------------------------- | -------------------------------------------- |
| RunRepeat, percentiles de coureurs (section 3.3)                | Aucune licence trouvée                | Contrôle interne ; chiffres à ne pas publier |
| [PMC9107721](https://pmc.ncbi.nlm.nih.gov/articles/PMC9107721/) | CC BY 4.0                             | Citation et réutilisation avec attribution   |
| [PMC7739250](https://pmc.ncbi.nlm.nih.gov/articles/PMC7739250/) | Creative Commons, version non relevée | Citation seulement                           |
| Kim, Mayhew et Peterson, test YMCA modifié                      | Licence non vérifiée                  | Citation seulement                           |

### 10.3 Sources écartées

| Source                  | Raison                                                                             |
| ----------------------- | ---------------------------------------------------------------------------------- |
| Tables World Athletics  | Reproduction soumise à autorisation, et aucun point pour les débutants             |
| Résultats du site HYROX | Extraction interdite par ses conditions                                            |
| Classements Concept2    | Usage commercial soumis à accord écrit                                             |
| Études HYROX de 2026    | Percentiles signalés mais texte complet non lu, ou athlètes Pro et Elite seulement |

La vérification porte sur les textes publiés par les sources. Ce n'est pas un avis juridique.

### 10.4 Limites connues

1. Les compétiteurs de force ne représentent pas tous les pratiquants. « 100 % » veut dire « médian parmi les compétiteurs », et le site doit le dire.
2. « Fédération testée » ne prouve pas que chaque athlète a été contrôlé.
3. En SBD, 98 à plus de 99 % des compétiteurs dépassent déjà Argent. Bronze et Argent reposent donc sur un choix proportionnel et sur peu d'études de débutants.
4. Aucune distribution propre aux débutants n'a été trouvée en course.
5. Les performances sont déclarées. Sans vérification, aucun classement public entre membres ne serait crédible.
6. L'export OpenPowerlifting change régulièrement. Une copie durable de l'archive utilisée est donc conservée hors du dépôt (décision 5).
7. Le dépôt GitHub est public : ce document le devient dès qu'il y est envoyé.

## 11. Décisions approuvées [validé]

Approuvées par le propriétaire le 21 décembre 2026.

|  N° | Sujet                   | Décision                                                                                                                                                     |
| --: | ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
|   1 | Seuils « à confirmer »  | Le rang est affiché avec cette mention                                                                                                                       |
|   2 | Course avant 18 ans     | Aucun classement au lancement                                                                                                                                |
|   3 | Global provisoire       | Une tendance uniquement, jamais un rang obtenu. Un seul mouvement n'est jamais présenté comme un classement global                                           |
|   4 | Deadlift, Bronze à Or   | Argent reste à 55 %. Les trois seuils restent « à confirmer » faute de données fiables de débutants, et ne sont pas présentés comme scientifiquement validés |
|   5 | Export OpenPowerlifting | Copie durable hors du dépôt public, avec provenance, version, date et empreinte SHA-256                                                                      |
|   6 | HYROX                   | Rechercher les autorisations et étudier l'achat de l'étude de percentiles, sans bloquer Course et SBD                                                        |

Chaque lot suivant demande une validation distincte.

## 12. Suite, après validation explicite

- **K-1, calibration reproductible, hors du site :** script versionné qui recalcule courbe, facteurs d'âge et seuils depuis les sources archivées ; correction d'âge continue ; Chad après 60 ans ; recherche de mesures de deadlift débutant ; rapport de calibration version 1.
- **K-2, moteur et base, en local seulement :** calcul côté serveur, tables, RLS, historique et retour arrière, testés sur un PostgreSQL en mémoire. Les exemples de la section 6 servent de premiers tests. Aucune exécution sur Supabase.
- **Ensuite :** installation en base avec sauvegarde et accord explicite, puis saisie, interface Course et SBD, et enfin HYROX.
