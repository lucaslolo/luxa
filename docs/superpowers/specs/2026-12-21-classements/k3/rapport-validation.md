# Classements LUXA FIT — rapport de validation du moteur (lot K-3)

**Révision du 22 décembre 2026**, après un audit indépendant : corrections décrites en section 8.

Pour le propriétaire du projet. Mode d'emploi technique : [utilisation](utilisation.md).

## 1. Conclusion

- Le moteur retrouve **toutes** les valeurs documentées de Course (K-0) et de SBD (version 1 de K-1).
- Les résultats sont identiques dans Node, Chromium, Firefox et WebKit. Deno avait été testé en local avant la révision ; il ne l'a pas été depuis.
- Une performance impossible ne donne jamais de rang, même confirmée.
- Les anciens niveaux d'entraînement et les programmes testés ne changent pas.
- Les seules différences avec K-0 sont en SBD. Elles étaient attendues : K-1 a corrigé ces courbes (section 4).
- **Aucun rang n'est définitif** : `running-1` et `strength-1` restent candidates. HYROX n'a aucun rang.

Ces contrôles prouvent que le moteur applique les documents. Ils ne prouvent pas que les seuils sont justes pour chaque population : c'est le rôle des statuts.

## 2. Valeurs comparées aux documents

| Contrôle                                   | Quantité | Écart |
| ------------------------------------------ | -------: | ----: |
| Temps de référence de course, annexe K-0   |      656 |     0 |
| Seuils de course publiés en K-0            |      336 |     0 |
| Seuils SBD « version 1 » de l'annexe K-1   |      342 |     0 |
| Paramètres SBD comparés à `resultats.json` |     tous |     0 |
| Exemples de course de K-0, section 6.1     |     tous |     0 |
| Exemples SBD de K-2, section 10            |     tous |     0 |

Les valeurs attendues sont lues dans les documents, pas produites par le moteur.

## 3. Autres contrôles

| Sujet                 | Vérification                                                                                                                                                                                                                       |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Limites de course     | Tous les seuils de 18 à 99 ans : le temps exact donne le rang, une seconde de plus non                                                                                                                                             |
| Limites SBD           | Tous les seuils de 18 à 74 ans, poids tous les 2,5 kg : la charge exacte donne le rang, un demi-kilo de moins non                                                                                                                  |
| Âges et poids limites | Avant 18 ans, après 74 ans en SBD, hors des poids couverts : aucun rang, et la raison                                                                                                                                              |
| Global                | Épreuve manquante : tendance seulement. Chad global seulement si tout est Chad. Moyennes exactement entières                                                                                                                       |
| Conditions            | Sangles, amplitude incomplète, aide, tapis, distance incomplète, 1RM estimé : jamais classé                                                                                                                                        |
| Alertes               | Chaque limite testée. Un pourcentage élevé est signalé, jamais rejeté                                                                                                                                                              |
| Limites               | Record et limite de `limits-1` : juste avant, juste à, juste après. Marathon en 1 s et 1 000 kg, confirmés : aucun rang                                                                                                            |
| Historique            | Catégorie, correction, retrait, distances, version, fait arrivé en retard : une étape s'ajoute, aucune n'est réécrite                                                                                                              |
| Arrondis              | 359 442 références SBD avec une erreur de 16 unités sur la dernière décimale de l'exponentielle : aucune ne change                                                                                                                 |
| Historiques au hasard | 6 000 membres fictifs, 21 940 étapes, après la révision : même résultat quel que soit l'ordre des lignes, en une fois ou petit à petit. Aucune performance retirée, rejetée, d'une autre catégorie ou d'avant 18 ans n'est comptée |
| Rapidité              | 1 000 performances rejouées en environ 0,8 s de processeur, 500 en 0,25 s, sur la machine de développement. Le temps croît plus vite que le nombre : à revoir avant K-5a                                                           |

**Qualité des tests.** Première version : 20 erreurs ont été introduites une par une dans une copie du moteur. Au premier essai, 5 passaient inaperçues : égalité exacte d'une charge, arrondi d'une moyenne, statut du seuil suivant, ordre à la microseconde, conservation des alertes. Quatre tests ont été ajoutés et un corrigé. Les 20 sont maintenant détectées. Le moteur n'a pas eu à changer. Après la révision, 27 autres erreurs ont été introduites dans les règles ajoutées ou corrigées. Deux passaient inaperçues au premier essai ; un test a été ajouté et les 27 sont détectées.

## 4. Écarts avec K-0 et K-1

### Course

Aucun.

### SBD

K-0 utilisait des courbes et des seuils Chad que K-1 a corrigés ou rejetés. Le moteur applique la version 1 de K-1. Les exemples de K-0, section 6.2, changent donc un peu. Niveau global :

| Membre                | K-0            | Moteur (`strength-1`) | Ce qui change                                                                  |
| --------------------- | -------------- | --------------------- | ------------------------------------------------------------------------------ |
| Homme 28 ans, 70 kg   | 5,21, Champion | 5,22, Champion        | Aucun rang                                                                     |
| Femme 30 ans, 66,5 kg | 1,44, Bronze   | 1,46, Bronze          | Bench 35 kg : Bronze (1,98) devient Argent (2,01)                              |
| Homme 52 ans, 84 kg   | 3,54, Or       | 3,55, Or              | Aucun rang                                                                     |
| Femme 26 ans, 60 kg   | 5,95, Champion | 5,93, Champion        | Squat 152 kg : Chad devient Champion (5,95)                                    |
| Homme 25 ans, 80 kg   | 0,99           | 1,00, voir ci-dessous | Deadlift 78 kg : sous Bronze (0,99) devient Bronze (1,00)                      |
| Homme 25 ans, 140 kg  | 3,98, Or       | 3,87, Or              | Bench 140 kg : Elite (4,10) devient Or (3,93). Référence plus bloquée à 130 kg |

K-0 annonçait ces globaux « définitifs ». Ils sont maintenant **indicatifs**, car la version est candidate.

L'homme de 80 kg, aux charges choisies juste à la limite, passe Bronze au global : squat 1,00, bench 0,99 et deadlift 1,00 donnent une moyenne de 1,0017. Le global est une moyenne de niveaux : un bench très légèrement sous Bronze ne l'empêche pas.

### Précisions apportées à K-2

La conception laissait ces points ouverts ou les décrivait autrement :

1. **Première étape.** Les choix faits avant la première performance (catégorie, distances, version) rejoignent sa première étape. Sans catégorie ou sans version, rien n'est enregistré.
2. **`steps` renvoie aussi `pending`**, qui nomme les disciplines en attente. Une version inconnue bloque sa discipline au lieu de donner un résultat faux, jusqu'à un choix valide.
3. **Une version ne se déclare pas officielle.** Si un appareil l'annonce alors que le référentiel la dit candidate, ce choix est ignoré.
4. **Alerte de progression.** Gain de plus de 20 % sur la meilleure performance comparable, si au moins une performance comparable date de 90 jours ou moins.
5. **1RM ou temps estimé** : refusé comme règle objective.
6. **Limites de poids.** 130 kg pile (homme) et 100 kg pile (femme) restent confirmés. L'incertitude commence juste au-dessus.
7. **Fonctions ajoutées** : `highest` (meilleur rang conservé) et `withReference` (tests). `alreadyLifted` devient `alreadyDone`, valable aussi en course.

## 5. Statuts retenus

| Zone                                                                | Statut                   |
| ------------------------------------------------------------------- | ------------------------ |
| Course, hors cas suivant                                            | Confirmé                 |
| Course, Bronze aux âges élevés (K-0, section 3.5)                   | À confirmer              |
| Squat et bench, 20 à 59 ans, poids courants                         | Confirmé                 |
| Deadlift Elite, Champion, Chad, mêmes limites                       | Confirmé                 |
| Deadlift Bronze, Argent, Or                                         | À confirmer              |
| SBD, 18 et 19 ans                                                   | À confirmer              |
| SBD, hommes de plus de 130 à 150 kg, femmes de plus de 100 à 120 kg | À confirmer              |
| SBD, 60 à 74 ans                                                    | Provisoire               |
| SBD, hommes de plus de 150 à 170 kg, femmes de plus de 120 à 140 kg | Provisoire               |
| Chad SBD, femmes de 70 à 74 ans                                     | À confirmer              |
| HYROX ; moins de 18 ans ; hors des âges et poids couverts           | Référentiel indisponible |

Si plusieurs lignes s'appliquent, la plus prudente l'emporte.

## 6. Non-régression

| Contrôle                                                                                    | Résultat         |
| ------------------------------------------------------------------------------------------- | ---------------- |
| Anciens niveaux : 420 combinaisons de profils et de records, relevées sur le code d'origine | Identique        |
| Plans Hybride et HYROX : empreintes existantes, valeurs attendues non modifiées             | Identique        |
| Plans Musculation, Force et Course : empreintes relevées avant l'écriture du moteur         | Identique        |
| `performance.js`, programmes, pages, feuille de style, SQL                                  | Aucun changement |

Vérification complète du dépôt : `npm run lint`, `npm run format:check`, `npm run test:unit` (192 tests, dont 104 pour les classements), puis les 5 projets Playwright l’un après l’autre, sans aucun échec :

| Projet        | Réussis | Ignorés |
| ------------- | ------: | ------: |
| chromium      |     808 |       8 |
| firefox       |     782 |      34 |
| webkit        |     782 |      34 |
| mobile-chrome |     779 |      37 |
| mobile-safari |     804 |      12 |

Les tests ignorés le sont par le dépôt lui-même (tests propres à un type d’écran), pas par ce lot.

## 7. Limites et points ouverts

1. **Global SBD souvent indicatif.** Même une fois la version officielle, un seul deadlift Bronze, Argent ou Or suffit à rendre le global indicatif. Il manque des mesures fiables de débutants (K-1, section 7).
2. **Alertes provisoires.** Les limites de course (100 %) et de progression (20 % en 90 jours) ne sont pas calibrées.
3. **HYROX sans rang**, jusqu'à ce qu'un référentiel comparable existe.
4. **Supabase non testé.** La première version du moteur fonctionnait avec Deno en local, ce qui ne prouve rien sur Supabase. Le déploiement réel d'une fonction reste à vérifier au lot K-5a.
5. **Déclarations du membre.** Le moteur vérifie la cohérence, pas la vérité : il ne sait pas si une charge a vraiment été soulevée.
6. **Vérification par une personne.** La règle bloque le rang, mais aucune procédure ne permet encore de le débloquer. À concevoir avant K-5a.
7. **Reportés :** doublons HYROX selon le contexte, vitesse du recalcul complet, meilleur rang comparé entre deux versions.

## 8. Révision après l'audit indépendant

| Point                               | Avant                                               | Maintenant                                                                                   |
| ----------------------------------- | --------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| Performance impossible confirmée    | Rang Chad possible                                  | Jamais de rang. Au-delà du record : vérification par une personne ([limites](limites.md))    |
| États des versions                  | Tout état autre que `candidate` valait « officiel » | Liste fermée et datée ; déclaration trop tôt sans effet ; version remplacée non choisissable |
| Appels incorrects                   | Ignorés en silence                                  | Erreur explicite                                                                             |
| Horodatage illisible                | Date future acceptée                                | Saisie refusée                                                                               |
| Moteur plus ancien que l'historique | Ancienne règle remise                               | Rien n'est écrit                                                                             |
| Version inconnue choisie une fois   | Discipline bloquée pour toujours                    | Débloquée par un choix valide                                                                |
| Rang global                         | Tolérance de 0,000000001                            | Moyenne exacte, sans tolérance                                                               |
| Niveau affiché                      | 70 cas trop hauts de 0,000001                       | 0                                                                                            |
| Alertes et limites                  | Une valeur modifiable sans qu'un test échoue        | Valeurs exactes et empreintes testées                                                        |

**Calcul indépendant refait** (60 chiffres, paramètres lus dans K-0 et K-1) : 15 744 contrôles en course et 2 234 802 en SBD, sur les seuils, statuts, rangs et niveaux affichés. Aucun écart.

**Empreintes.** `CASES_SHA` a été relevée de nouveau : les limites, la moyenne exacte, l'arrondi affiché et le champ `limitSettings` changent les résultats. `ENGINE` reste à 1, car aucun résultat n'a jamais été enregistré avec ce moteur. Les empreintes de `running-1` et `strength-1` n'ont pas changé.

## 9. Limites de course sans statistiques de World Athletics

Les 20 temps repris de World Athletics sont remplacés par des repères et des limites calculés depuis `running-1` ([limites](limites.md), section 2). Les seuils, les rangs et les niveaux ne changent pas : seul le contrôle des temps de niveau mondial change.

`CASES_SHA` et l'empreinte de `limits-1` ont été relevées de nouveau. Sur les 5 060 cas communs, 2 changent, deux temps plus rapides que le nouveau repère ou la nouvelle limite. `ENGINE` reste à 1 et le jeu garde son nom, car aucun résultat n'a jamais été enregistré.
