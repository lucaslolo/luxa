# K-7 : temps des stations HYROX

**État au 22 décembre 2026 : écrit et testé en local seulement.** Même condition que [K-6](../k6/README.md) : ne pas mettre la page en ligne avant l'installation des tables et de la fonction chez Supabase (K-9).

Le membre garde ses temps des huit stations et suit leur évolution. **Aucun rang :** il n'existe pas encore de données assez fiables et autorisées ([conception](../conception.md), section 5).

## Fichiers

| Fichier                                                                    | Rôle                                                                                    |
| -------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| [ranking-hyrox.js](../../../../../js/ranking-hyrox.js)                     | Tout ce qui est propre à HYROX : mesures, charges, saisons, séries, course du Dashboard |
| [ranking-form.js](../../../../../js/ranking-form.js)                       | Fenêtre d'ajout : contexte, division, saison, compétition, matériel, station suivante   |
| [ranking-page.js](../../../../../js/ranking-page.js)                       | Carte de la vue d'ensemble, onglets, divisions, une fiche par station                   |
| [ranking-hyrox.spec.js](../../../../../tests/ranking-hyrox.spec.js)        | 22 tests de l'écran et de la saisie                                                     |
| [ranking-hyrox.unit.mjs](../../../../../tests/unit/ranking-hyrox.unit.mjs) | Charges, saisons et noms de matériel                                                    |

Le moteur, la base et la fonction de calcul ne changent pas : ils connaissaient déjà ces temps et leurs conditions.

## Règles à garder

- **Jamais un rang.** Le moteur répond toujours « aucun référentiel » (`no-reference`). La page l'explique une fois et ne le répète pas sur chaque temps.
- **Rien de mélangé.** Un temps n'est comparé qu'avec la même station, la même catégorie, le même contexte, la même division et le même matériel. La liste des conditions (`SETUP`) est celle de `comparisonKey` dans le moteur : si l'une change, l'autre aussi.
- **Un temps qui ne compte pas reste visible, avec sa raison :** station incomplète, à confirmer, autre catégorie, retiré.
- **Aucune charge remplie d'avance.** Les charges du règlement sont un repère à côté du champ. Le bouton « Comme le … » reprend le matériel du dernier temps, par un geste du membre.

## Ce qui est demandé

| Champ                                    | Test isolé | Compétition | Stations concernées                                                |
| ---------------------------------------- | ---------- | ----------- | ------------------------------------------------------------------ |
| Temps, date, âge, saison                 | oui        | oui         | toutes                                                             |
| Nom de la compétition                    | non        | oui         | toutes                                                             |
| Station complète ?                       | oui        | non         | toutes : en compétition, le temps officiel est celui de la station |
| Charge                                   | oui        | oui         | Sled Push, Sled Pull, Farmers Carry, Sandbag Lunges, Wall Balls    |
| Sol, modèle du sled, longueur du passage | oui        | non         | Sled Push et Sled Pull                                             |

## Décisions

- **Charge d'un sled : une seule question, « sled compris ».** Le règlement donne ce poids. `loadKg` et `totalLoadKg` reçoivent la même valeur pour un sled isolé.
- **Farmers Carry : le poids d'une kettlebell**, affiché « 2 × 24 kg ».
- **Saison : de juillet à juin**, car elle finit avec les championnats du monde de juin. Elle est calculée avec la date et reste modifiable. Avant 2017/18, rien n'est proposé.
- **Même matériel, deux écritures :** « rogue dog sled » et « Rogue Dog Sled » donnent la même série, avec le nom déjà connu.
- **Station suivante.** Après un temps de compétition, la fenêtre propose la station suivante de la même course, avec la date, l'âge, la saison, le nom et la division.
- **Course du Dashboard.** « Partir de mes records » propose aussi les temps de station de cette course, si elle est en solo. La date et la compétition restent à compléter.

## Charges affichées

Règlement solo 2025/26, sleds compris. Mêmes valeurs que `RACE_WEIGHTS` dans `js/hyrox-program.js`, ce qu'un test vérifie.

| Station        | Femme Open | Femme Pro | Homme Open | Homme Pro |
| -------------- | ---------- | --------- | ---------- | --------- |
| Sled Push      | 102 kg     | 152 kg    | 152 kg     | 202 kg    |
| Sled Pull      | 78 kg      | 103 kg    | 103 kg     | 153 kg    |
| Farmers Carry  | 2 × 16 kg  | 2 × 24 kg | 2 × 24 kg  | 2 × 32 kg |
| Sandbag Lunges | 10 kg      | 20 kg     | 20 kg      | 30 kg     |
| Wall Balls     | 4 kg       | 6 kg      | 6 kg       | 9 kg      |

Sources lues le 22 décembre 2026 : [règlement solo 2025/26](https://hyrox.co.in/wp-content/uploads/2026/03/HYROX_RulebookSingles_EN.pdf) et [charges publiées par Red Bull](https://www.redbull.com/us-en/hyrox-weights-overview), mises à jour le 30 octobre 2026. Le règlement 2026/27 n'a pas été trouvé : la page nomme donc la saison 2025/26 à côté de chaque charge.

## Lancer les tests

```
npx playwright test tests/ranking-hyrox.spec.js
```

## Non vérifié

- **Firefox, Safari, lecteur d'écran réel et projet Supabase hébergé**, comme pour K-6.
- **Saison des compétitions de juillet et d'août :** la limite du 1er juillet est un choix, pas une règle publiée par HYROX.
