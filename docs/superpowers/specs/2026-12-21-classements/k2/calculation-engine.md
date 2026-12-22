# Classements LUXA FIT — moteur de calcul (lot K-2)

Pour les lots K-3 et K-5a. Règles du futur `js/ranking-engine.js`, exécuté tel quel dans le navigateur (aperçu) et sur le serveur (résultat officiel). Voir [architecture.md](architecture.md), sections 3 et 4. Décisions modifiées ou rejetées : [architecture.md](architecture.md), section 9.

**Amendement du 22 décembre 2026**, décidé par le propriétaire après l'audit de K-3 : performances impossibles (3.1, 3.2, 3.5), états datés (4.1, 9), moyenne exacte (5.3, 7.3), erreurs d'appel (2), moteur plus ancien et version inconnue (8).

Règles d'origine : [K-0](../conception.md). Valeurs : [K-1](../calibration/annexe-calibration.md).

## 1. Du fait au rang

| Étape                  | Question                                                 | Exemple d'arrêt                 |
| ---------------------- | -------------------------------------------------------- | ------------------------------- |
| 1. **Enregistrée**     | La ligne existe-t-elle ?                                 | —                               |
| 2. **Valide**          | Non retirée et conforme aux règles objectives ?          | Deadlift avec sangles           |
| 3. **Contrôlée**       | Normale, ou inhabituelle et confirmée ?                  | Alerte pas encore confirmée     |
| 4. **Évaluable**       | Bonne catégorie, et référentiel disponible pour ce cas ? | Moins de 18 ans ; station HYROX |
| 5. **Rang individuel** | Quel est le meilleur niveau de l'épreuve ?               | Aucune performance évaluable    |
| 6. **Tendance**        | Une partie seulement des épreuves requises est évaluée   | Jamais un rang                  |
| 7. **Rang global**     | Toutes les épreuves requises sont évaluées               | —                               |

Une performance arrêtée à une étape garde sa ligne et affiche la raison.

## 2. Interface

Contraintes : aucune lecture de l'heure, du stockage, du réseau ou de la page ; les objets reçus ne sont jamais modifiés ; mêmes entrées, même résultat. Tout ce qui varie est un paramètre.

```
Engine.ENGINE                                  → numéro du moteur
Engine.check(performance, { version, previous, alerts, today })
                                               → { control, recordable, reasons, alerts }
Engine.assess(performance, version)            → { p, level, rank, thresholdStatus, reasons }
Engine.thresholds(épreuve, { category, age, bodyWeight }, version)
                                               → [{ rank, percent, seconds | loadKg, status }] ou { reason }
Engine.standing(faits, { discipline })         → classement (section 7)
Engine.next(classement, { age, bodyWeight })   → prochain objectif
Engine.steps(faits, étapesOfficielles)         → nouvelles étapes à enregistrer (section 8)
Engine.compareVersions(faits, discipline, id)  → classement avant et après
```

Le résultat contient des clés (`too-young`, `straps`…), jamais de texte affiché.

**Une faute du code appelant lève une erreur** : version absente, inconnue ou d'une autre discipline dans `check`, discipline ou jeu d'alertes inconnu, `today` illisible, état de version non prévu. **Une donnée fausse du membre renvoie une raison**, sans jamais bloquer les autres.

## 3. Contrôle des performances

### 3.1 Quatre niveaux

| Niveau            | Quand                                                                       | Effet                                                                                                  |
| ----------------- | --------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| **1. Normal**     | Règles respectées, aucune alerte                                            | Compte                                                                                                 |
| **2. Inhabituel** | Règles respectées, au moins une alerte                                      | Enregistré. Compte **après confirmation** du membre ; en attendant, aperçu seulement                   |
| **3. À vérifier** | Meilleure que le repère ou le record, sans dépasser la limite (section 3.5) | Enregistré. Ne compte pas sans vérification par une personne ; la confirmation du membre ne suffit pas |
| **4. Rejeté**     | Une règle objective est violée, dont la limite de la section 3.5            | Ne compte pas, avec la règle en cause                                                                  |

**Une statistique ne rejette jamais une performance.** Dans les données de K-1, 100 résultats réels de compétition dépassent 220 % de la référence, presque tous au bench féminin : l'ancienne limite les aurait refusés. La limite de la section 3.5 n'est pas une statistique : elle vient de temps de référence et de charges réelles, jamais d'un pourcentage.

### 3.2 Règles objectives

| Moment                                       | Règle                                                                                                                                                                                                                                           |
| -------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **À la saisie** : enregistrement impossible  | Champ obligatoire absent ou illisible, horodatage compris ; date future ; temps ou charge nul ou négatif ; charge hors demi-kilo ; âge hors de 14 à 99 ans ; poids de corps hors de 30 à 300 kg ; format technique dépassé (99:59:59, 1 000 kg) |
| **Course** : enregistrée, non classée        | Tapis ou autre surface ; distance incomplète ; pauses retirées du temps ; parcours très descendant                                                                                                                                              |
| **SBD** : enregistrée, non classée           | Barre autre que droite ; sangles, bandes ou combinaison ; amplitude incomplète ; aide d'un partenaire                                                                                                                                           |
| **Course et SBD** : enregistrée, non classée | Résultat au-delà de la limite (section 3.5) : `impossible-result`                                                                                                                                                                               |
| **HYROX** : enregistrée, non classée         | Station incomplète ; saison ou charge absente ; sled isolé sans surface, modèle, charge totale ou longueur                                                                                                                                      |

- 60 kg × 5 vaut 60 kg. Aucune estimation de 1RM n'existe dans le moteur.
- Aucune conversion entre distances, ni depuis une fraction de station.
- Les bornes de temps, de charge, d'âge et de poids à la saisie sont celles du format, pas un jugement sur la performance.

### 3.3 Alertes

Réglages versionnés dans `ranking-reference.js`, séparés des seuils : les changer ne modifie aucun rang calculé.

| Alerte      | Condition                                                                        | Valeurs de départ proposées           |
| ----------- | -------------------------------------------------------------------------------- | ------------------------------------- |
| `reference` | `p` égal ou supérieur à une limite par épreuve et par catégorie                  | Course : 100 %. SBD : tableau suivant |
| `progress`  | Gain important sur la meilleure performance comparable du membre en peu de temps | Plus de 20 % en 90 jours ou moins     |

| SBD, limite d'alerte | Squat                  | Bench          | Deadlift       |
| -------------------- | ---------------------- | -------------- | -------------- |
| Hommes               | 160 % (0,14 % des cas) | 160 % (0,21 %) | 150 % (0,20 %) |
| Femmes               | 170 % (0,47 %)         | 170 % (1,72 %) | 160 % (0,38 %) |

Entre parenthèses : part des résultats de compétition concernés, sur 430 986 résultats d'hommes et 236 027 de femmes (données K-1, 18 à 74 ans, plusieurs résultats possibles par athlète). Les valeurs de course et de progression n'ont **pas** été calibrées. Toutes restent à approuver.

- Sans référentiel, comme en HYROX, seule l'alerte `progress` s'applique.
- « Comparable » : même épreuve, même catégorie et, en HYROX, même contexte, même division et mêmes conditions. Un écart de charge ou de temps est compté en pourcentage de l'ancienne valeur.

### 3.4 Confirmation

- Le membre relit épreuve, valeur, date, âge, poids et conditions, puis « Confirmer cette performance ». Une ligne `confirmation` est ajoutée : le geste est daté et conservé.
- Il peut aussi corriger ou retirer la performance.
- Un changement ultérieur des réglages ne retire pas une performance déjà comptée : une étape officielle passée ne change pas, et une performance déjà validée garde son contrôle d'origine.
- États : `normal`, `unusual` (à confirmer), `confirmed` (confirmé par le membre), `to-verify` (à vérifier par une personne), `rejected`.

### 3.5 Records et limites

Jeu versionné `limits-1`, séparé des seuils et des alertes. Valeurs, sources et calcul : [limites](../k3/limites.md).

| Discipline | Record                                                                                  | Limite                                                                  |
| ---------- | --------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| Course     | Temps de référence le plus rapide de `running-1`, tous âges, route ou piste             | Allure de référence de la distance plus courte                          |
| SBD        | Charge raw la plus lourde enregistrée, même sexe, jusqu'à la tranche de poids du membre | Même recherche, jusqu'à la tranche de 10 kg de poids de corps au-dessus |

- Le record et la limite eux-mêmes sont acceptés : seul un résultat strictement meilleur passe au niveau suivant.
- La limite est une règle objective, relue à chaque calcul. Changer de jeu demande un nouveau numéro `ENGINE`, donc une étape `recalculation` si un classement change.
- **La vérification par une personne n'a encore aucune procédure.** Jusqu'à sa création, une performance `to-verify` reste sans rang (raison `needs-verification`). Qui vérifie, sur quelle preuve et où l'accord est enregistré : à décider avant K-5a. Le membre ne doit jamais pouvoir écrire cet accord.

## 4. Référentiels

### 4.1 Format

```js
{
  id: "strength-1",
  discipline: "strength",
  formula: "lift-cubic-1",        // ou "road-time-1"
  ages: [18, 74],
  weights: { homme: [55, 170], femme: [45, 140] },
  events: { squat: { homme: { curve: [a, b, c, d], ageFactor: [[18, 0.933], …],
                              percents: [35, 55, 70, 85, 100], chad: [[57, 130], [62, 139], …] }, … }, … },
  statuses: [ { event?, category?, ranks?, ages?, weights?, status, reason } ],
  sources: "calibration K-1, resultats.json"
}
```

- `formula` désigne une fonction du moteur. Une formule utilisée par une version officielle ne change plus.
- L'état (`candidate`, `official`, `superseded`) est dans une table à part : il évolue sans que le contenu change. `officialFrom` et `supersededAt` le datent. Tout autre état, ou une date manquante, empêche le moteur de démarrer.
- L'empreinte SHA-256 du contenu est vérifiée par un test. Conditions de publication : [architecture.md](architecture.md), section 5.3.

### 4.2 Statut d'un seuil

| Statut affiché               | Clé           | Sens                                               | Résultat possible                       |
| ---------------------------- | ------------- | -------------------------------------------------- | --------------------------------------- |
| **Confirmé**                 | `confirmed`   | Contrôlé sur assez de données                      | Définitif, si la version est officielle |
| **Provisoire**               | `provisional` | Calculé sur des données réelles, mais moins précis | Indicatif seulement                     |
| **À confirmer**              | `to-confirm`  | Données insuffisantes ou question non tranchée     | Indicatif seulement                     |
| **Référentiel indisponible** | `unavailable` | Aucune valeur utilisable                           | Aucun rang                              |

- Si plusieurs règles s'appliquent, la plus prudente gagne, dans l'ordre : `unavailable`, `to-confirm`, `provisional`, `confirmed`.
- Une zone sans statut est `unavailable`.
- Une valeur **rejetée** n'est pas un statut : elle est absente du fichier, et un test le vérifie.

### 4.3 `running-1` (valeurs K-0, inchangées en K-1) — candidate

- Temps de référence : [annexe K-0, section 4](../annexe-seuils.md), par âge entier de 18 à 99 ans.
- Pourcentages : 30, 40, 50, 60, 70, 80.
- Bronze `to-confirm` à partir de : hommes 73 / 71 / 67 / 63 ans et femmes 59 / 59 / 55 / 55 ans (5 km / 10 km / semi / marathon). Le reste est `confirmed`.

### 4.4 `strength-1` (version 1 de K-1) — candidate

Paramètres : [annexe de calibration, section 1](../calibration/annexe-calibration.md). Pourcentages 35, 55, 70, 85, 100, puis Chad selon l'âge.

| Cas                                                                 | Statut proposé | Origine                                                               |
| ------------------------------------------------------------------- | -------------- | --------------------------------------------------------------------- |
| Squat et bench, 20 à 59 ans, hommes 55 à 130 kg, femmes 45 à 100 kg | `confirmed`    | K-1, section 8                                                        |
| Deadlift, Elite, Champion et Chad, mêmes limites                    | `confirmed`    | K-1, section 8                                                        |
| 60 à 74 ans, tous les seuils                                        | `provisional`  | K-1, « Provisoires » ; plus prudent que K-0                           |
| Hommes de plus de 150 à 170 kg, femmes de plus de 120 à 140 kg      | `provisional`  | K-1, « Provisoires »                                                  |
| Deadlift, Bronze, Argent et Or, partout                             | `to-confirm`   | K-1, section 7 : aucune mesure fiable de débutants                    |
| Chad, femmes de 70 à 74 ans                                         | `to-confirm`   | Décision K-1 n° 3                                                     |
| 18 et 19 ans                                                        | `to-confirm`   | **Non tranché en K-1** pour la version 1 : choix prudent              |
| Hommes de plus de 130 à 150 kg, femmes de plus de 100 à 120 kg      | `to-confirm`   | **Non tranché en K-1** : bon ajustement, absent de la liste confirmée |
| Hors de 55 à 170 kg (hommes) ou 45 à 140 kg (femmes)                | `unavailable`  | Décisions K-1 n° 1 et 4                                               |
| Moins de 18 ans, 75 ans et plus                                     | `unavailable`  | K-0 et K-1                                                            |

`confirmed` décrit les contrôles de K-1. La version entière restant candidate, **aucun rang SBD n'est définitif aujourd'hui**.

### 4.5 HYROX

Aucune version. Une future version devra porter la division, le contexte, la saison et, pour les sleds isolés, la configuration exacte.

## 5. Calcul du niveau

### 5.1 Course

`R` et le temps `t` sont des secondes entières.

```
p = R × 100 ÷ t
seuil atteint  ⇔  R × 100 ≥ pourcentage × t
temps à atteindre = partie entière de (R × 100 ÷ pourcentage)
```

### 5.2 SBD

```
x = min( ln(poids ÷ 80), position du maximum de la courbe )
R = exp(a + b·x + c·x² + d·x³) × facteur d'âge interpolé
```

- Maximum : si `d < 0` et `c² − 3·b·d > 0`, alors `x_max = (−c − √(c² − 3·b·d)) ÷ (3·d)`. Il vaut 141,13 kg au deadlift masculin ; les autres maximums sont hors du domaine.
- **`R` est arrondi au milligramme**, puis tout se compare en entiers. Sans cela, un navigateur et le serveur dont `Math.exp` diffère à la dernière décimale pourraient donner deux rangs.

```
Rm = arrondi(R × 1 000 000)            milligrammes, entier
Sm = arrondi(pourcentage × 1 000)      entier
seuil atteint  ⇔  charge × 1 000 000 × 100 000 ≥ Rm × Sm
charge à atteindre = demi-kilo supérieur de Rm × Sm ÷ 100 000 ÷ 1 000 000
```

La charge est un multiple de 0,5 : tous les produits sont des entiers inférieurs à 10¹⁵, donc exacts en JavaScript.

### 5.3 Niveau

Formule de K-0, section 2.1 : `N = p ÷ s1` sous Bronze, puis interpolation entre deux seuils, plafond à 6. Le rang vient de la comparaison en entiers ; `N` est une fraction exacte d'entiers (`BigInt`), sans aucune tolérance. Dans le résultat enregistré, `p` et `N` sont arrondis vers le bas à six décimales, pour être identiques dans tous les environnements.

## 6. Comparaison et meilleure performance

### 6.1 Ce qui est comparable

Même membre, même épreuve, même catégorie, même version des seuils et, en HYROX, mêmes contexte et division. Deux niveaux calculés avec deux versions ne sont **jamais** comparés directement : on recalcule toutes les performances avec la même version.

### 6.2 Ordre

1. niveau `N` le plus haut ;
2. à égalité, `p` le plus haut ;
3. puis la date de réalisation la plus ancienne ;
4. puis l'identifiant, pour un ordre toujours identique.

Âge, poids et date ne sont pas des critères directs : ils sont déjà dans `N`. L'ancienne règle de K-0, le pourcentage le plus haut, échoue quand Chad augmente avec l'âge. Exemple calculé, homme de 80 kg au squat :

| Performance     |       p | Seuil Chad à cet âge | Niveau | Rang     |
| --------------- | ------: | -------------------: | -----: | -------- |
| 200 kg à 57 ans | 130,6 % |                130 % |   6,00 | **Chad** |
| 190 kg à 62 ans | 137,0 % |                139 % |   5,95 | Champion |

La performance de 57 ans reste la meilleure : la seconde s'ajoute sans rien faire perdre. Une performance ajoutée ne peut donc jamais faire baisser un niveau individuel. Une performance ne s'use pas avec le temps ou l'âge.

Deux lignes de mêmes épreuve, date, résultat, poids, âge, catégorie et contexte comptent pour une.

### 6.3 Ce qui est conservé

Pour chaque performance évaluée, le résultat officiel garde : `p`, niveau, rang, date de réalisation, âge et poids du jour, catégorie, version du référentiel, statut du seuil, contrôle (`normal`, `unusual`, `confirmed`, `rejected`), raisons et numéro du moteur.

### 6.4 Catégorie de référence

- Demandée une fois, enregistrée comme choix, jamais recopiée dans le profil. Profil « Homme » ou « Femme » : valeur proposée, à confirmer. « Non précisé » : rien n'est présélectionné.
- Chaque performance garde **pour toujours** la catégorie de sa saisie.
- Après un changement, une performance d'une autre catégorie reste consultable avec son ancien résultat, mais ne contribue plus au classement courant (raison `other-category`).
- Revenir à la première catégorie fait de nouveau compter ses performances. Rien n'est effacé, et l'historique garde chaque changement.

## 7. Classement d'une discipline

### 7.1 Trois informations séparées

| Information    | Valeurs                       | Question                                              |
| -------------- | ----------------------------- | ----------------------------------------------------- |
| **Validation** | `pending`, `validated`        | Le serveur a-t-il recalculé ce résultat ?             |
| **Étendue**    | `none`, `partial`, `complete` | Toutes les épreuves requises sont-elles évaluées ?    |
| **Solidité**   | `indicative`, `definitive`    | Les seuils utilisés sont-ils confirmés et officiels ? |

Un résultat est `definitive` seulement si le membre a confirmé une version officielle **et** si les seuils utilisés sont confirmés :

- rang individuel : seuil **obtenu** (Bronze si on est en dessous) ;
- global : seuils obtenu **et suivant** de chaque épreuve, car les deux servent à calculer `N`.

| Affichage                            | Conditions                                                                       |
| ------------------------------------ | -------------------------------------------------------------------------------- |
| **Non évalué**                       | Étendue `none`                                                                   |
| **Référentiel indisponible**         | Aucune version, ou une épreuve requise n'a que des performances hors référentiel |
| **Provisoire**, avec une tendance    | Étendue `partial`                                                                |
| **Rang indicatif**                   | Étendue `complete`, solidité `indicative`                                        |
| **Rang définitif**                   | Étendue `complete`, solidité `definitive`, validé par le serveur                 |
| « En attente de validation » en plus | Résultat du navigateur, pas encore recalculé                                     |

Le mot « provisoire » garde ici le sens de K-0 : classement incomplet. Pour un **seuil** provisoire, l'interface dit « Rang indicatif ».

### 7.2 Un rang définitif ne se perd pas derrière un indicatif

Le calcul est fait deux fois, avec la même fonction :

1. avec toutes les performances comptées ;
2. avec les seules performances dont le résultat est définitif.

Exemple : Champion définitif à 59 ans, puis Chad avec un seuil provisoire à 60 ans. L'écran montre « Champion » et « Chad, indicatif ». Si les deux donnent le même rang, seul le définitif est montré.

### 7.3 Global

```
global = moyenne des niveaux des épreuves requises
rang global = partie entière de global
Chad global seulement si toutes les épreuves requises sont Chad
```

La moyenne est calculée en fractions exactes. L'ancienne tolérance de 0,000000001 est supprimée : elle pouvait donner le rang supérieur à une moyenne juste en dessous. Exemple : homme de 87,5 kg, 30 ans, 107,5 / 108,5 / 172,5 kg, moyenne 2,999999999995 : Argent.

| Discipline | Épreuves requises                                                 |
| ---------- | ----------------------------------------------------------------- |
| Course     | Distances activées                                                |
| SBD        | Les trois mouvements                                              |
| HYROX      | Les huit stations, par contexte et par division : jamais mélangés |

- Course sans distance activée : « Choisis tes distances ».
- Étendue `partial` : tendance = partie entière de la moyenne, **plafonnée à Champion**, jamais un rang obtenu.
- Un global peut baisser quand une épreuve manquante est ajoutée : la tendance n'était pas un rang.

### 7.4 Prochain objectif

Calculé avec l'âge et le poids **actuels** du profil, alors que le rang utilise ceux du jour de la performance. À un poids plus léger, une charge déjà soulevée peut donc suffire : le moteur renvoie `alreadyLifted: true` et la page propose de la refaire. Sans profil, les valeurs de la meilleure performance sont utilisées, et c'est signalé. L'objectif porte le statut de son seuil.

## 8. Historique officiel

`Engine.steps` reçoit les faits et les étapes déjà enregistrées. Il renvoie les étapes manquantes ; seul le serveur les enregistre.

1. Prendre les faits qui concernent la discipline et qu'aucune étape ne couvre encore, si elle a au moins une performance. La catégorie concerne les trois ; les distances, la course seulement ; un objectif, aucune.
2. Les trier par `recorded_at`, puis `noted_at`, puis `id`, et regrouper ceux de même `noted_at` : un seul geste, une seule étape.
3. Pour chaque groupe, calculer le classement avec tous les faits couverts jusque-là.
4. Créer une étape avec le classement, les performances évaluées et la cause. Le choix de version ajouté avec une première performance ne change pas la cause `performance`.

Une étape enregistrée ne change jamais. Un fait arrivé tard (appareil longtemps hors ligne) crée une étape à la suite, sans réécrire les précédentes. Le classement courant est celui de la dernière étape ; il ne dépend pas de l'ordre d'arrivée des performances.

Deux cas où rien n'est écrit :

- **Moteur plus ancien que les étapes** (retour arrière, vieil onglet) : `newer-engine`. Recalculer remettrait l'ancienne règle.
- **Version en vigueur inconnue** : `unknown-version`. Un choix valide fait ensuite débloque la discipline ; le choix inconnu est couvert par l'étape suivante et reste sans effet.

| Cause           | Baisse possible ?                         |
| --------------- | ----------------------------------------- |
| `performance`   | Non pour un niveau individuel             |
| `confirmation`  | Non pour un niveau individuel             |
| `withdrawal`    | Oui                                       |
| `correction`    | Oui                                       |
| `distances`     | Oui                                       |
| `category`      | Oui                                       |
| `version`       | Oui                                       |
| `recalculation` | Oui : correction d'une erreur du moteur   |
| `batch`         | Oui : plusieurs causes dans un même geste |

- **Choix en vigueur :** le dernier de chaque type, selon l'ordre du point 2.
- **Meilleur niveau atteint :** le plus haut niveau global définitif des étapes, avec sa date et sa version, sauf s'il reposait sur une performance retirée depuis.
- **Recalcul :** si un nouveau numéro de moteur change un résultat, une étape `recalculation` est ajoutée et expliquée. Cette correction demande l'accord du propriétaire ; aucune étape n'est réécrite.

## 9. Changement de version

1. Une nouvelle version devient `official` ; l'ancienne devient `superseded`. Les deux dates sont écrites dans le référentiel.
2. Les classements existants gardent la version de leur dernier choix `version`.
3. `compareVersions` montre les deux résultats.
4. Le membre applique : une ligne `version` est ajoutée et le serveur crée l'étape correspondante.

La première performance d'une discipline ajoute aussi ce choix. S'il n'existe aucune version, comme pour HYROX, il est ajouté quand le membre ouvre ses premiers rangs. Passer de `candidate` à `official` sans changer les valeurs suit la même règle : les rangs deviennent définitifs après confirmation, par une nouvelle ligne `version`. Chaque étape garde l'état confirmé par le membre. Une version officielle remplacée plus tard garde donc ses rangs définitifs.

Un choix de version compte selon l'heure du serveur (`recorded_at`) :

- `official` : seulement à partir de `officialFrom`. Une déclaration faite trop tôt reste sans effet, même après la publication ;
- version remplacée : plus aucun choix à partir de `supersededAt`. Les choix antérieurs restent valables.

## 10. Exemples de référence

Calculés avec `strength-1` par un essai hors du dépôt. Pourcentages et niveaux arrondis vers le bas. Tous ces rangs sont **indicatifs**. Les exemples de Course de K-0, section 6.1, gardent leurs valeurs.

| Membre                | Squat                             | Bench                            | Deadlift                         | Global             |
| --------------------- | --------------------------------- | -------------------------------- | -------------------------------- | ------------------ |
| Homme 28 ans, 70 kg   | 170 kg : 98,1 %, 4,87, Elite      | 135 kg : 119,5 %, 5,63, Champion | 215 kg : 104,3 %, 5,16, Champion | **5,22, Champion** |
| Femme 30 ans, 66,5 kg | 40 kg : 34,3 %, 0,98, sous Bronze | 35 kg : 55,2 %, 2,01, Argent     | 60 kg : 43,0 %, 1,40, Bronze     | **1,46, Bronze**   |
| Homme 52 ans, 84 kg   | 120 kg : 72,3 %, 3,15, Or         | 95 kg : 81,3 %, 3,75, Or         | 160 kg : 81,1 %, 3,74, Or        | **3,55, Or**       |
| Femme 26 ans, 60 kg   | 152 kg : 137,0 %, 5,95, Champion  | 89 kg : 147,1 %, 6,00, Chad      | 170 kg : 127,2 %, 5,85, Champion | **5,93, Champion** |
| Homme 25 ans, 140 kg  | 200 kg : 78,4 %, 3,56, Or         | 140 kg : 84,0 %, 3,93, Or        | 230 kg : 86,9 %, 4,12, Elite     | **3,87, Or**       |

Même essai :

- les 342 seuils « version 1 » de l'annexe K-1 sont retrouvés, sans écart ;
- 432 972 seuils (tous les âges, poids par demi-kilo) donnent exactement leur rang, et un demi-kilo de moins ne suffit jamais ;
- à poids égal, aucun seuil ne remonte avec l'âge à partir de 30 ans ;
- une erreur de 4 unités sur la dernière décimale de `exp` ne change aucune référence arrondie, sur tout le domaine au dixième de kilo.
