# Calibration SBD — rapport du lot K-1

Rapport pour le propriétaire et pour le futur lot K-2. Il recalcule les seuils de la conception K-0 depuis les fichiers sources, les met à l'épreuve et propose une **version 1 candidate**. Rien n'est installé sur le site. Aucun seuil de K-0 n'est modifié par ce document.

- Conception : [../conception.md](../conception.md) et [../annexe-seuils.md](../annexe-seuils.md)
- Tableaux complets : [annexe-calibration.md](annexe-calibration.md)
- Tous les chiffres : `resultats.json`
- Origine de chacun des 804 seuils : `tracabilite-seuils-k0.csv`

## Quelle valeur lire ?

| Catégorie                        | Où                                                                                                          | Statut                                       |
| -------------------------------- | ----------------------------------------------------------------------------------------------------------- | -------------------------------------------- |
| Valeurs K-0 historiques          | `../conception.md` et `../annexe-seuils.md`, commit `aa0b5c9` ; colonnes « K-0 » de l'annexe de calibration | Inchangées, conservées comme référence       |
| Valeurs recalibrées en K-1       | Annexe de calibration, sections 1 et 2, « version 1 »                                                       | **Candidates** : elles ne remplacent pas K-0 |
| Valeurs confirmées               | Section 8, « Confirmés »                                                                                    | Contrôlées sur les données                   |
| Valeurs provisoires              | Section 8, « Provisoires »                                                                                  | Affichage avec « seuil à confirmer »         |
| Valeurs rejetées                 | Section 8, « Rejetés »                                                                                      | À ne plus utiliser                           |
| Valeurs sans données suffisantes | Section 8, « Données nécessaires »                                                                          | Aucun rang, ou seuil à confirmer             |

## 1. Conclusions

1. **Les 804 seuils de K-0 sont reproduits à l'identique** depuis les fichiers bruts : 1 544 contrôles, 0 écart.
2. **Chad de K-0 est rejeté de 60 à 74 ans** pour les trois mouvements chez les hommes et pour le squat chez les femmes : trop facile. Une règle corrigée est proposée.
3. **La courbe de K-0 est trop basse pour les femmes de plus de 100 kg** et pour les hommes de plus de 140 kg. Une courbe étendue corrige l'essentiel.
4. **La correction d'âge par tranches crée des sauts injustifiés.** Une correction continue suit mieux les données de 18 à 59 ans.
5. **Le deadlift débutant reste sans mesure fiable.** Bronze, Argent et Or restent « à confirmer ».

## 2. Données sources

| Élément           | OpenPowerlifting                                                             | Tables d'âge route 2025                                                                                                                              |
| ----------------- | ---------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| Provenance        | [Export public](https://openpowerlifting.gitlab.io/opl-csv/bulk-csv.html)    | [Dépôt d'Alan Jones](https://github.com/AlanLyttonJones/Age-Grade-Tables)                                                                            |
| Version           | `openpowerlifting-2026-12-19-ff7206c5.csv`                                   | Commit `4aac6737cb9f216c90a0a610355667cd3d921c61`                                                                                                    |
| Date              | 19 décembre 2026                                                             | 27 juillet 2025                                                                                                                                      |
| Licence           | Domaine public (`LICENSE.txt` dans l'archive)                                | CC0 1.0                                                                                                                                              |
| Empreinte SHA-256 | `1e158f9ba6c2840cc7ac432c6d28d603c32d5a775e12da625681651409d526f2` (archive) | Hommes `f9fc6cdc202194dccf730c352d49c025f7466e50049a54224535ece3b956099e`, femmes `3dd4fc6ccba593019066dece02ddda3a8b264c76f338476a6cf6c40917560c99` |

- Les fichiers sont conservés **hors du dépôt**, dans un dossier local `luxa-sources`. Ils ne sont pas publiés.
- Un extrait **sans nom d'athlète** en est tiré, au même endroit. SHA-256 : `5174081bbcafeeea004b3d870e506d864285047e659b3ae3f22bbc0e0267c6e3`.
- La licence autorise la publication. Les données restent pourtant hors du dépôt : elles portent des noms de personnes et pèsent 172 Mo.
- Ce projet utilise des données d'OpenPowerlifting, <https://www.openpowerlifting.org>. Copie disponible sur <https://gitlab.com/openpowerlifting/opl-data>.

### De l'archive à la population de référence

| Étape                                                                  |    Lignes |
| ---------------------------------------------------------------------- | --------: |
| Lignes de l'export                                                     | 4 100 791 |
| Squat, bench et deadlift, raw, homme ou femme                          | 1 225 442 |
| Avec une place valide, les trois charges, le poids et l'âge            | 1 011 546 |
| Fédération testée, compétition homologuée, depuis 2015, 14 ans et plus |   770 247 |
| Une ligne par athlète (meilleur **total**)                             |   274 816 |
| 20 à 34 ans, domaine de poids de K-0                                   |   151 961 |

## 3. Reproduire les calculs

Node 20 ou plus récent, aucune dépendance. Chaque script vérifie l'empreinte de ses fichiers et s'arrête si elle diffère.

```
node extraire.mjs <archive OpenPowerlifting> <extrait.csv>
node calibrer.mjs <extrait.csv> <tables hommes.xlsx> <tables femmes.xlsx>
node annexe.mjs
```

`resultats.json` et `annexe-calibration.md` sont ensuite mis en forme par Prettier. Les tirages aléatoires utilisent une graine fixe : deux exécutions donnent les mêmes résultats.

### Vérification de K-0

| Contrôle                                               | Nombre | Écarts |
| ------------------------------------------------------ | -----: | -----: |
| Seuils Course (336) recalculés depuis les tables d'âge |    336 |      0 |
| Seuils SBD (468) recalculés depuis l'export            |    468 |      0 |
| Paramètres : courbes, facteurs d'âge, Chad             |     84 |      0 |
| Temps de référence course, 18 à 99 ans                 |    656 |      0 |

Chaque ligne de `tracabilite-seuils-k0.csv` donne la source, la référence, la formule, la valeur publiée et la valeur recalculée. Pour le SBD, `athletes_voisins` compte les athlètes de 20 à 34 ans dont le poids est à moins de 5 % de celui du seuil.

## 4. Correction d'âge

**Problème.** K-0 applique un facteur par tranche. Il traite de la même façon 18 et 19 ans, alors que les athlètes de 18 ans soulèvent 3 à 4 % de moins, et il change d'un coup à chaque anniversaire de tranche.

**Proposition.** Un facteur mesuré à 18, 19, 20, 32, 37, 42, 47, 52, 57, 62, 67 et 72 ans, égal à 1 de 22 à 29 ans, interpolé entre ces âges. Pour un âge `t` compris entre deux âges mesurés `t1` et `t2`, de facteurs `f1` et `f2` :

```
f(t) = f1 + (f2 − f1) × (t − t1) ÷ (t2 − t1)
```

Cette fonction est continue : elle vaut `f1` en `t1` et `f2` en `t2`. De 72 à 74 ans, elle garde la valeur de 72 ans. Le seuil Chad après 57 ans utilise la même formule. Comme le profil contient un âge entier, le seuil change encore un peu à chaque anniversaire, mais sans saut de tranche.

| Âges    | Écart moyen K-0, hommes | Continu, hommes | Écart moyen K-0, femmes | Continu, femmes |
| ------- | ----------------------: | --------------: | ----------------------: | --------------: |
| 18 à 29 |         0,9 / 1,5 / 1,0 | 0,6 / 0,9 / 0,7 |         1,5 / 1,2 / 1,4 | 1,2 / 0,9 / 0,9 |
| 30 à 44 |         1,1 / 0,8 / 0,9 | 0,5 / 0,8 / 0,4 |         2,0 / 1,2 / 1,1 | 0,7 / 0,5 / 0,4 |
| 45 à 59 |         1,0 / 1,0 / 1,0 | 0,6 / 0,6 / 0,7 |         1,8 / 1,0 / 1,1 | 1,1 / 1,2 / 1,1 |
| 60 à 74 |         3,1 / 2,5 / 2,2 | 2,0 / 1,8 / 1,7 |         3,0 / 2,1 / 2,0 | 3,7 / 1,0 / 1,4 |

Valeurs en points, squat / bench / deadlift.

- **Fiable de 18 à 59 ans.** L'écart moyen baisse partout ou reste équivalent. Seule exception : le bench féminin de 45 à 59 ans (1,2 au lieu de 1,0 point).
- **Fragile de 60 à 74 ans.** L'écart atteint encore 9 points au squat féminin, faute d'effectif par année.
- **57 % des âges sont approximatifs** dans l'export : seule l'année de naissance est connue. Avec les seuls âges exacts, la référence change de 0 à 1,2 % : l'effet est faible.
- L'âge et le poids agissent presque indépendamment : jusqu'à 59 ans, l'écart entre tiers de poids reste sous 3 % chez les hommes et sous 4 % chez les femmes. Il atteint 9 % au squat des femmes légères de 60 à 64 ans.
- Ces facteurs comparent des personnes différentes. Ils ne décrivent pas le vieillissement d'un même athlète.

## 5. Chad de 60 à 74 ans

Les écarts entre compétiteurs grandissent avec l'âge. Un seuil fixe en pourcentage devient donc trop facile.

| Part au niveau Chad, 60 à 74 ans | Hommes              | Femmes             |
| -------------------------------- | ------------------- | ------------------ |
| K-0                              | 13,6 / 9,8 / 11,0 % | 12,6 / 5,9 / 7,1 % |
| Version 1 candidate              | 5,5 / 4,7 / 5,3 %   | 5,2 / 5,2 / 5,0 %  |

**Proposition.** Le pourcentage Chad augmente avec l'âge, d'après le P95 mesuré :

| Âge     | Hommes (%)      | Femmes (%)                         |
| ------- | --------------- | ---------------------------------- |
| 18 à 57 | 130 / 131 / 126 | 139 / 147 / 132                    |
| 62      | 139 / 137 / 131 | 150 / 147 / 136                    |
| 67      | 144 / 137 / 132 | 154 / 147 / 137                    |
| 72      | 144 / 140 / 135 | Pas de valeur propre : celle de 67 |

- Les valeurs intermédiaires sont interpolées. La **charge** Chad ne remonte jamais avec l'âge : un anniversaire ne rend donc jamais Chad plus difficile après 30 ans.
- Les seuils de 18 à 57 ans gagnent 0 à 2 points par rapport à K-0, car le domaine de poids est plus large.
- **Femmes de 70 à 74 ans : à confirmer.** Il n'y a que 236 athlètes et l'intervalle du P95 au squat va de 145 à 170 %. Aucune valeur propre n'est proposée.

## 6. Courbes et limites de poids

### Femmes, poids élevés

K-0 bloque la référence après 100 kg. La médiane observée la dépasse ensuite nettement :

| Poids        | Athlètes | Médiane observée, K-0 (%) | Version 1 (%)   |
| ------------ | -------: | ------------------------- | --------------- |
| 90 à 100 kg  |    2 220 | 100 / 101 / 99            | 99 / 98 / 99    |
| 100 à 110 kg |    1 269 | 104 / 104 / 102           | 100 / 99 / 100  |
| 110 à 120 kg |      755 | 106 / 108 / 102           | 99 / 99 / 99    |
| 120 à 140 kg |      715 | 114 / 115 / 107           | 100 / 102 / 102 |

Entre 45 et 90 kg, la version 1 change la référence de moins de 1,5 %. À 100 kg, elle l'augmente de 2 à 4 %, et à 140 kg de 8 à 21 %. **Les seuils des femmes lourdes deviennent donc plus exigeants.**

Le blocage de la courbe introduit en K-0 n'est plus nécessaire chez les femmes : la nouvelle courbe ne redescend pas.

### Hommes, poids élevés

De 55 à 130 kg, la référence change de moins de 1,5 %. À 170 kg, elle monte de 7 à 8 % au squat et au bench. Au deadlift, elle atteint son maximum vers 141 kg, puis reste constante.

Entre 150 et 170 kg, la nouvelle référence reste environ 2 à 4 % trop basse, donc un peu favorable au membre.

### Où afficher un référentiel

Minimum de 200 athlètes, et médiane observée à moins de 5 % de la courbe environ.

| Poids                  | Constat                                                       | Proposition                |
| ---------------------- | ------------------------------------------------------------- | -------------------------- |
| Hommes, moins de 55 kg | 314 athlètes de 50 à 55 kg ; référence 7 à 9 % trop exigeante | Référentiel en préparation |
| Hommes, 55 à 170 kg    | Ajustement correct                                            | Rang affiché               |
| Hommes, plus de 170 kg | 280 athlètes très dispersés, P95 jusqu'à 150 % au squat       | Référentiel en préparation |
| Femmes, moins de 43 kg | 152 athlètes                                                  | Référentiel en préparation |
| Femmes, 43 à 45 kg     | **173 athlètes** ; référence 3 à 5 % trop exigeante           | Référentiel en préparation |
| Femmes, 45 à 140 kg    | Ajustement correct                                            | Rang affiché               |
| Femmes, plus de 140 kg | 194 athlètes                                                  | Référentiel en préparation |

K-0 acceptait les femmes à partir de 43 kg. L'effectif de 43 à 45 kg est inférieur au minimum fixé : la limite proposée passe à 45 kg.

Aucun rang non plus avant 18 ans (décision du propriétaire) ni à partir de 75 ans (307 hommes et 102 femmes dans le domaine de K-0).

## 7. Deadlift débutant

### Ce qui a été trouvé

| Source                                                                                                     | Mesure                                                               | Utilisable ?                                                                             |
| ---------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| [PMC12721101](https://pmc.ncbi.nlm.nih.gov/articles/PMC12721101/), 22 hommes non entraînés, environ 22 ans | 1RM testé : 119 kg à 74,6 kg et 112 kg à 78,6 kg, soit **50 à 56 %** | **Indicatif seulement** : type de deadlift non précisé, un seul petit groupe d'étudiants |
| [PMC10190845](https://pmc.ncbi.nlm.nih.gov/articles/PMC10190845/), 34 femmes non entraînées                | 60 kg à 68 kg de poids de corps                                      | **Non** : trap bar et 1RM estimé depuis 3 répétitions                                    |
| [PMC12832968](https://pmc.ncbi.nlm.nih.gov/articles/PMC12832968/), femmes non entraînées, environ 46 ans   | 49 à 52 kg pour environ 67 kg                                        | **Non** : trap bar et 1RM calculé                                                        |
| OpenPowerlifting, division « novice », première compétition                                                | Médiane 90 % ; moins de 2 % sous Argent                              | **Non** : ces novices sont déjà entraînés                                                |

Trois autres raisons de prudence avec PMC12721101 : l'écart entre participants est grand (22 à 30 kg), le squat moyen passe de 113 à 154 kg en douze semaines, et la profondeur du squat n'est pas indiquée. Ce niveau de progression ne ressemble pas à celui des autres études.

### Conclusion par seuil

| Seuil        | Constat                                                                                                                      | Statut      |
| ------------ | ---------------------------------------------------------------------------------------------------------------------------- | ----------- |
| Bronze, 35 % | Compatible avec le seul groupe d'hommes. Aucune donnée valable pour les femmes                                               | À confirmer |
| Argent, 55 % | Le groupe d'hommes est déjà à 50 à 56 % **avant** entraînement : Argent semble facile. Aucune donnée valable pour les femmes | À confirmer |
| Or, 70 %     | Le même groupe atteint 68 % après douze semaines : Or semble accessible assez vite. Une seule étude                          | À confirmer |

La même tendance apparaît au bench : des groupes non entraînés partent de 51 à 56 %. Ce n'est donc pas propre au deadlift. **Aucun seuil n'est modifié** : une seule étude indicative ne suffit pas.

### Données manquantes

1. Un 1RM testé au deadlift à la barre droite, départ au sol, chez des **femmes** débutantes, avec leur poids.
2. La même mesure chez des **hommes** débutants, dans au moins une autre étude indépendante.
3. L'évolution sur 3, 6 et 12 mois, pour situer Argent et Or.

Une collecte auprès des membres LUXA FIT pourrait aider plus tard. Elle demanderait leur consentement et une décision distincte.

## 8. État des seuils

### Confirmés

- Reproduction complète de K-0, Course comprise (la Course n'a pas été recalibrée dans ce lot).
- Squat et bench, Bronze à Champion, 20 à 59 ans, 55 à 130 kg (hommes) et 45 à 100 kg (femmes).
- Deadlift, Elite et Champion, mêmes limites.
- Chad de 20 à 59 ans : 5 à 10 % des compétiteurs avec K-0, légèrement trop accessible après 35 ans.
- Chad bench et deadlift, femmes de 60 à 69 ans : 5 à 8 %.

« Confirmé » signifie cohérent avec les compétiteurs. Pour Bronze et Argent, les données de vrais débutants restent rares.

### Provisoires

- Deadlift, Bronze, Argent et Or.
- 18 et 19 ans avec le facteur unique de K-0 : à 18 ans, les seuils sont environ 2 % trop exigeants.
- Tous les seuils de 60 à 74 ans, car la correction d'âge y est moins précise.
- Chad des femmes de 70 à 74 ans, même avec la version 1.
- Hommes de 150 à 170 kg, avec la version 1 : 813 athlètes, référence encore 2 à 4 % trop basse.
- Femmes de 120 à 140 kg, avec la version 1 : 715 athlètes, et c'est là que les seuils changent le plus par rapport à K-0.
- Toutes les valeurs de la version 1 : le principe est approuvé, les valeurs restent candidates.

### Rejetés

- Chad de K-0, hommes de 60 à 74 ans, trois mouvements.
- Chad de K-0, femmes de 60 à 74 ans, squat.
- Référence constante de K-0 après 100 kg (femmes) et après 140 kg (hommes, squat et bench).
- Classement SBD des femmes de 43 à 45 kg.
- Trois mesures de deadlift jugées inutilisables (section 7).

### Données nécessaires

- Deadlift, Bronze à Or : mesures de débutants (section 7).
- Chad des femmes de 70 à 74 ans : davantage d'athlètes.
- Aucun rang, faute de données : hommes de moins de 55 kg ou de plus de 170 kg, femmes de moins de 45 kg ou de plus de 140 kg, 75 ans et plus.
- HYROX, toutes les stations (section 10).

## 9. Hypothèses et limites

1. Une seule performance par athlète : celle du meilleur total. Un meilleur squat réalisé un autre jour n'est pas pris en compte.
2. La référence dépend de ce choix. Avec la **première** compétition, elle baisserait de 4 à 8 %.
3. **Le niveau augmente avec le temps.** Pour une femme de 60 kg, la référence calculée sur 2015-2019 est 4 à 5 % plus basse que K-0 ; depuis 2022, elle est 2 à 5 % plus haute. Une révision périodique, par une nouvelle version, sera nécessaire.
4. Les fédérations non testées donnent une référence proche (95 à 100 %). Le filtre « testé » ne change donc pas la conclusion.
5. « Fédération testée » ne prouve pas que chaque athlète a été contrôlé.
6. Les écarts d'une catégorie de poids à l'autre viennent en partie des limites officielles : juste au-dessus d'une limite, les athlètes sont plus rares et moins forts à poids égal.
7. Les compétiteurs ne représentent pas tous les pratiquants.
8. La copie durable est sur un seul ordinateur. Une seconde copie est conseillée.

## 10. HYROX

Recherche rapide, sans effet sur ce lot :

- L'étude de percentiles est de Fernández-Navarrete et coll., _J Sports Med Phys Fitness_, 2026, [doi 10.23736/S0022-4707.26.17926-2](https://doi.org/10.23736/S0022-4707.26.17926-2). D'après un résumé secondaire, elle porte sur 186 411 résultats, percentiles 10 à 90, jusqu'à la saison 2023/2024.
- Acheter l'article permet de le lire, **pas** de republier ses tableaux. Il faut une autorisation de l'éditeur ou des auteurs. Le prix n'a pas été vérifié.
- Les [conditions de HYROX](https://hyrox.com/terms-of-use/) réservent l'exploitation des données. Aucune procédure publique d'accès aux données n'a été trouvée : il faudrait écrire à HYROX. Aucun message n'a été envoyé.

## 11. Décisions approuvées

Approuvées par le propriétaire le 21 décembre 2026. Elles portent sur les principes ; les valeurs de la version 1 restent candidates.

|  N° | Décision                                                                                                                  |
| --: | ------------------------------------------------------------------------------------------------------------------------- |
|   1 | Courbes étendues : hommes de 55 à 170 kg, femmes de 45 à 140 kg. Les extrêmes gardent un statut adapté à leur échantillon |
|   2 | Correction d'âge continue à la place des tranches                                                                         |
|   3 | Seuil Chad croissant après 57 ans, pour viser environ 5 % des compétiteurs. Femmes de 70 à 74 ans : « à confirmer »       |
|   4 | Limite basse des femmes à 45 kg. Aucun classement en dessous                                                              |

## 12. Historique des versions

| Version         | Date             | Contenu                                                       | Statut                |
| --------------- | ---------------- | ------------------------------------------------------------- | --------------------- |
| K-0             | 21 décembre 2026 | Seuils de la conception, commit `aa0b5c9`                     | Historique, inchangée |
| Version 1 (K-1) | 21 décembre 2026 | Courbe étendue, âge continu, Chad selon l'âge, limite à 45 kg | Candidate             |

Une mise à jour des documents K-0 sera une nouvelle proposition versionnée, dans un nouveau commit. Elle demande une validation distincte, comme K-2.
