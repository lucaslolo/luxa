# Musculation V2 (ex-Physique) — conception (lot P-0)

Document de référence pour les lots P-1, P-J, P-2, P-3 et P-4. Il ne modifie aucun code. Il s'appuie sur :

- le code de `main` (`0e6f9c0`) : `js/physique-program.js`, `js/sbd-program.js`, `js/physique-engine.js`, `js/exercise-library.js`, `js/training-log.js`, `js/training-goals.js`, `js/performance.js` ;
- la conception R-0 (`docs/superpowers/specs/2026-12-17-r0-journal-format-3/conception.md`, branche `refonte/r-0-conception`) et le lot R-A (worktree `refonte/r-a-etats-piliers`, non intégré) ;
- l'audit anatomique `docs/superpowers/specs/2026-12-16-physique-lot-b/audit-anatomique.md` ;
- le déclencheur `training_log_keep_format` (`docs/superpowers/specs/2026-12-14-historique-sportif/protection-ancien-onglet.sql`, installé en production).

**Statut : conception validée par le propriétaire, plan P-1 compris (sections 3.2, 5.1.1 et 6.5).** Seules restent les valeurs à chiffrer (17.3), à valider avant les lots qui en ont besoin (P-2 et suivants). P-1 (moteur d'analyse) est développé sur la branche `refonte/p-1-moteur-analyse`.

## Conventions

| Marque           | Sens                                                                                                                                                                                                                   |
| ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **[validé]**     | Décision du propriétaire.                                                                                                                                                                                              |
| **[retenu]**     | Décision technique prise dans le cadre de la délégation du propriétaire (« tu peux prendre les décisions techniques lorsque la solution est suffisamment évidente »). Révocable. Ne contient aucun chiffre arbitraire. |
| **[à chiffrer]** | Valeur proposée (séries, répétitions, seuils, pourcentages, délais). **Jamais validée** tant que le propriétaire ne l'a pas approuvée ; codée seulement après accord.                                                  |
| **[existant]**   | Comportement actuel du code, conservé.                                                                                                                                                                                 |
| **[source]**     | Chiffre ou règle tirés d'une publication de la section 16.                                                                                                                                                             |

Pour la technique : **existe** (dans `main` ou R-A), **conçu** (décrit ici), **à développer** (lot indiqué).

Les références sont citées de mémoire : leurs conclusions générales sont établies, mais **les références exactes doivent être relues avant publication** de toute règle ou texte destiné aux membres.

---

## 1. Architecture et principes

### 1.1 Pilier Entraînement [validé]

Trois catégories : **Musculation**, **Course à pied**, **HYROX**. La Musculation propose trois approches : **Powerbuilding**, **Hypertrophie**, **Force**, disponibles pour tous les objectifs. Une seule approche par programme ; en changer exige un nouveau programme.

### 1.2 Fusion de l'ancien programme Force (SBD) [validé]

L'ancien programme Force (SBD) **devient l'approche Force** de la Musculation. Il n'existe plus deux programmes concurrents pour la même finalité. Les identifiants historiques, les anciennes données et les journaux sont conservés ; aucune table ni donnée n'est supprimée. La transition est décrite en section 12.

### 1.3 Nom affiché et clés techniques [validé pour le nom ; retenu pour les clés]

| Ce que voit le membre                             | Clé technique conservée                                                                                                 | Pourquoi                                                                                                              |
| ------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| Musculation                                       | `physique` (programme, `PILLARS`, `data-requires-account`, séances `physique\|…`, moteurs `physique-1` et `physique-2`) | Renommer casserait le journal, les identifiants de séances, la fusion entre appareils et `config.engine` **[retenu]** |
| Musculation, approche Force (nouveaux programmes) | `physique` + `config.approach: "force"`                                                                                 | Un seul programme pour la Musculation                                                                                 |
| Ancien programme Force (SBD), en cours ou terminé | `sbd` (programme, objectif daté `sbd` de `luxa-fit-goals-v1`, séances `sbd\|…`)                                         | Données historiques, jamais renommées **[retenu]**                                                                    |
| Page Musculation                                  | `physique.html`, inchangée                                                                                              | Aucune redirection à gérer **[retenu]**                                                                               |

### 1.4 Principes du moteur

1. **Adaptation individuelle** : les six dimensions de la section 2 sont lues séparément.
2. **Progression mesurable** : la progression repose sur les performances, le RIR et la récupération **[validé]**.
3. **Sécurité et récupération** : temps de repos et fatigue réelle **[validé]** ; règles de prudence de la section 2.4.
4. **Le membre décide** : toute modification est **proposée, expliquée**, acceptée ou refusée, et **historisée** **[validé]** (section 10).
5. **Prudence** : une mauvaise séance isolée ne déclenche pas de modification excessive **[validé]**.
6. **Assez, mais pas plus** : jamais de volume élevé pour tous **[validé]**, jamais de série ajoutée pour remplir une fourchette **[validé]**.
7. **Le réel commande** : une charge proposée vient toujours de données réelles, et le membre la confirme **[validé]**.
8. **Compatibilité** : un programme validé garde son moteur (`physique-1` ou `sbd`) jusqu'à sa fin **[validé]**.

## 2. Les six dimensions

### 2.1 Responsabilités [validé]

| Dimension           | Responsabilité                                | Source de la donnée                               | Existe ?                                         |
| ------------------- | --------------------------------------------- | ------------------------------------------------- | ------------------------------------------------ |
| **Rang général**    | Développement physique global                 | Évaluations des groupes musculaires (section 3.2) | Données : `assessments` (R-A) ; calcul : conçu   |
| **Niveau de force** | Performances sur les mouvements de force      | Records squat, développé couché, soulevé de terre | Existe : rang Force, `getMemberRanks().strength` |
| **Approche**        | Organisation et caractéristiques du programme | Choix du membre                                   | Conçu : `config.approach`                        |
| **Récupération**    | Ajustement de la charge de travail            | Délais, effort (`rpe`), douleur, bilan de semaine | Données existantes ; règles conçues (section 8)  |
| **Objectif**        | Orientation générale de la programmation      | Profil (`profile.goal`)                           | Existe                                           |
| **Priorités**       | Répartition du travail musculaire             | Choix du membre                                   | Conçu : `config.priorities`                      |

Règles **[validé]** : le rang général n'est **jamais** une mesure de force (un membre peut être très musclé et peu fort) ; l'expérience n'est **jamais** comptée deux fois.

### 2.2 Objectif : orientation générale [retenu]

L'approche décide de la **structure** (ce qui ouvre la séance, plages de répétitions, part du SBD). L'objectif ne la change pas : il **oriente** dans les limites fixées par l'approche.

| Objectif      | Effet sur la programmation                                                                       |
| ------------- | ------------------------------------------------------------------------------------------------ |
| `muscle`      | Aucun ajustement : l'approche s'applique telle quelle                                            |
| `force`       | Aucun ajustement                                                                                 |
| `performance` | Volume au bas de la fourchette (un sport à côté demande de la récupération)                      |
| `perte-gras`  | Volume au bas de la fourchette (le déficit réduit la récupération) ; cardio léger **[existant]** |
| `forme`       | Volume au bas de la fourchette ; règles de prudence (2.4)                                        |
| `sante`       | Volume au bas de la fourchette ; règles de prudence (2.4) ; mobilité **[existant]**              |

Combinaison apparemment contradictoire (par exemple « Prise de muscle » avec l'approche Force) : permise **[validé : approches pour tous les objectifs]** ; le questionnaire explique en une phrase ce que fera l'approche.

Libellés : l'objectif `force` s'affiche « Gagner en force » **[existant]** et l'approche « Force » ; les deux champs sont distincts (`settings.goal`, `config.approach`).

### 2.3 Approches [validé pour la définition ; à chiffrer pour les valeurs]

| Approche          | Définition **[validé]**                                                      | Ouverture de séance           | Après                                                     |
| ----------------- | ---------------------------------------------------------------------------- | ----------------------------- | --------------------------------------------------------- |
| **Powerbuilding** | Exercices SBD en début de séance, puis travail d'hypertrophie complémentaire | Un mouvement SBD              | Priorités musculaires, puis autres groupes (hypertrophie) |
| **Hypertrophie**  | Priorité aux muscles choisis ; exercices adaptés à ces muscles               | Le premier muscle prioritaire | Second prioritaire, puis autres groupes                   |
| **Force**         | Priorité aux performances au squat, au développé couché, au soulevé de terre | Un ou deux mouvements SBD     | Assistance du SBD, orientée par les priorités musculaires |

Valeurs **[à chiffrer]** :

| Approche      | Travail SBD                                                                                                  | Reste de la séance                        |
| ------------- | ------------------------------------------------------------------------------------------------------------ | ----------------------------------------- |
| Powerbuilding | Un mouvement SBD par séance, rôle « lourd » des tables du programme Force **[existant]**, 3 à 5 séries × 3–6 | 6–12 répétitions                          |
| Hypertrophie  | Aucun travail SBD imposé ; les mouvements de base sont faits en 6–12                                         | 6–15 répétitions                          |
| Force         | Tables du programme Force (rôles lourd, volume, technique ; % du 1RM ; vagues de 4 semaines) **[existant]**  | Assistance : 5–10 répétitions, 2–3 séries |

Choix **[retenu]** : l'approche Force **reprend les tables du programme Force** (`levels`, `SPLITS`, `RANK_VOLUME`, `VARIANTS` de `js/sbd-program.js`), déjà en production, au lieu d'en inventer de nouvelles. Le Powerbuilding en reprend le rôle « lourd ». Seules les plages de l'Hypertrophie et du reste de la séance sont de nouvelles valeurs à chiffrer. Le RIR est traité en section 8.3.

### 2.4 Sécurité des profils prudents et débutants [retenu]

Règles existantes conservées, qui l'emportent sur l'approche choisie :

1. **Profil prudent** (`flags.conservative` : 60 ans et plus, douleurs, limitations) : pas de séries courtes et lourdes ; RIR 3 au minimum **[existant]**. En Powerbuilding ou en Force, le SBD est fait en séries de 6 à 8 **[à chiffrer]**, sans semaine de test du 1RM, et le moteur l'explique.
2. **Débutant** (section 3.3) : le SBD suit le niveau « débutant » des tables du programme Force **[existant]** ; pas de semaine de test du 1RM tant qu'aucun record n'est enregistré.
3. **Technique non maîtrisée** (réponse du questionnaire, section 3.3) : le mouvement SBD concerné passe en rôle « technique » (variante pause ou tempo **[existant : `VARIANTS`]**), RIR 3.
4. **Sans 1RM enregistré** : charges libres réglées à l'effort, sans pourcentage **[existant : `SUBSTITUTE_WEEKS`]**.

## 3. Niveau : rang général et niveau de force

### 3.1 Niveau de force [validé ; calcul existant]

- Source : les records de squat, de développé couché et de soulevé de terre (`luxaFitPerformance`), jamais l'ancienneté **[validé]**.
- Calcul : le rang Force existant (`getMemberRanks().strength`), seuils `STRENGTH_RATIOS` de `js/performance.js` (rapport au poids de corps, par sexe) **[existant]**. Aucun nouveau seuil.
- Sans record : niveau de force **inconnu** (`null`), jamais deviné.

### 3.2 Rang général et note générale [validé]

Source : `assessments` (R-A, **existe**) : un niveau de 1 (Bronze) à 6 (Chad) par groupe évalué ; un groupe absent n'est pas évalué.

Règle **[validé]** : aucun groupe non évalué ne reçoit de note.

Méthode **[validé, décisions du plan P-1]** :

1. **Groupes pris en compte** : **tous les groupes évalués**, grands groupes et compléments (avant-bras compris s'ils sont évalués).
2. **Évaluation complète** : les **6 grands groupes** (pectoraux, dos, épaules, quadriceps, ischio-jambiers, fessiers) sont **tous** évalués. Les compléments ne remplacent jamais un grand groupe manquant.
3. **Note générale** = `(moyenne − 1) × 2`, où la moyenne porte sur les groupes du point 1. Le niveau 1 vaut 0, le niveau 6 vaut 10. **Arrondi au demi-point le plus proche ; une égalité exacte (un quart de point) va au demi-point inférieur** : 4,25 donne 4,0 ; 4,75 donne 4,5 ; 4,3 donne 4,5. Le calcul se fait en nombres entiers (somme des niveaux et nombre de groupes), pour qu'aucune erreur d'arrondi des nombres décimaux ne change le résultat **[retenu]**.
4. **Rang général** = moyenne des niveaux **arrondie à l'entier inférieur** (3,7 donne Or), indépendamment de l'arrondi de la note. Chad seulement si la moyenne vaut 6, c'est-à-dire si tous les groupes évalués sont au niveau 6. Aucun autre seuil.
5. **Évaluation incomplète** (au moins un groupe, mais pas les 6 grands) : une note est calculée sur les groupes renseignés et conservée dans `overall` ; elle est marquée « incomplète ». **Aucun rang général, aucune suggestion de priorité.**
6. **Évaluation sans aucun groupe** : refusée ; ce n'est pas une évaluation valide (voir « Compatibilité R-A »).
7. **Couverture** affichée : « Note calculée sur N groupes sur 11 ».

Méthodes écartées : la moyenne pondérée (poids sans source) et la médiane (moins fine).

**Évaluation utilisée [validé]** : pour le rang général et les suggestions, **la dernière évaluation complète**. Une évaluation incomplète plus récente ne la remplace pas. Sans évaluation complète : rang général provisoire Bronze (3.4).

- Ordre des évaluations : date (`on`), puis ordre d'enregistrement disponible (`at`), puis identifiant (`id`) comme dernier départage, déterministe.
- `at` est écrit par l'appareil : il ne départage que deux évaluations du même jour. L'identifiant ne dépend d'aucune horloge.
- Aucune limite d'ancienneté.

Compatibilité R-A : `normalizeAssessment` exige `overall` (0 à 10, au demi-point). La note calculée est enregistrée dans `overall` au moment de l'évaluation, avec les niveaux par groupe. R-A accepte aujourd'hui une évaluation sans aucun groupe, et il n'a pas de fonction d'écriture d'évaluation.

- **P-1** traite une évaluation sans groupe comme invalide : ni note, ni rang, ni suggestion, et elle n'est jamais « la dernière évaluation complète ».
- **P-2** (écran d'évaluation) refuse de l'enregistrer.
- Rendre `normalizeAssessment` plus strict ferait disparaître une telle entrée à la prochaine écriture du journal : ce changement, s'il est voulu, se décide dans P-2, après avoir vérifié qu'aucune n'existe.

### 3.3 Débutant et questionnaire initial [retenu]

- **Débutant** = membre **sans évaluation suffisante** (3.2) **et sans record SBD**. La définition repose sur les données, pas sur l'expérience déclarée : pas de double comptage.
- Le **questionnaire initial** ne crée **aucune formule** : il recueille des données réelles qui alimentent les calculs existants.
  1. Évaluation rapide des groupes musculaires, au moins ceux de la couverture minimale. Le résultat est une évaluation normale (`assessments`).
  2. Records SBD connus, facultatifs, enregistrés comme dans le Dashboard (`saveRecord`) **[existant]**.
  3. Pour chaque mouvement SBD : « Je maîtrise la technique : oui / non ». Sert seulement à la sécurité (2.4), jamais au niveau.
  4. Matériel, jours, durée **[existant]**.
- **Ancienneté** (`profile.experience`) : affichée dans le profil, **lue par aucune règle de V2**.
- Où vont les réponses : l'évaluation dans `assessments`, les records dans `luxa-fit-performance-v1`, la maîtrise technique dans `config.technique` (liste des mouvements non maîtrisés) **[retenu]**. Aucun nouveau champ du journal.

### 3.4 Rang provisoire [retenu]

- Valeur : **Bronze**, le rang le plus prudent (le volume le plus bas). Aucun seuil n'est nécessaire.
- Il s'applique à l'indicateur manquant seulement : rang général sans évaluation suffisante, niveau de force sans record.
- Il est marqué (`config.generalSource`, `config.forceSource`, section 11.3) et affiché « provisoire ».
- Il est remplacé au **début du bloc suivant** une évaluation suffisante ou un premier record, par une adaptation proposée (section 10). Un rang ne change jamais en cours de bloc.

### 3.5 Quel indicateur dose quoi [retenu]

| Ce qui est dosé                                                      | Indicateur      |
| -------------------------------------------------------------------- | --------------- |
| Volume d'hypertrophie par groupe (section 6)                         | Rang général    |
| Nombre de grands groupes par séance (section 7)                      | Rang général    |
| Travail SBD : volume (`RANK_VOLUME` du programme Force) et intensité | Niveau de force |
| RIR des exercices SBD                                                | Niveau de force |
| RIR des autres exercices                                             | Rang général    |

Le rang général ne dose jamais le travail de force, et le niveau de force ne dose jamais le volume d'hypertrophie **[validé : dimensions indépendantes]**.

## 4. Groupes musculaires

### 4.1 Les 11 groupes [validé]

Clés de R-A (`ASSESSED_MUSCLES`, **existe**) : `chest`, `back`, `shoulders`, `biceps`, `triceps`, `forearms`, `abs`, `quads`, `hamstrings`, `glutes`, `calves`.

- **Grands groupes** : pectoraux, dos, épaules, quadriceps, ischio-jambiers, fessiers.
- **Compléments** : biceps, triceps, avant-bras, mollets, abdominaux.

Correspondance avec le moteur actuel : `shoulders` = `frontDelts` + `sideDelts` + `rearDelts` ; `forearms` absent aujourd'hui ; les autres clés sont identiques **[existant]**.

### 4.2 Priorités du profil [retenu]

| Priorité du profil | Groupes V2             |
| ------------------ | ---------------------- |
| `pectoraux`        | `chest`                |
| `dos`              | `back`                 |
| `epaules`          | `shoulders`            |
| `bras`             | `biceps`, `triceps`    |
| `quadriceps`       | `quads`                |
| `fessiers-ischios` | `glutes`, `hamstrings` |
| `abdos`            | `abs`                  |
| `mollets`          | `calves`               |
| `aucun`            | aucune                 |

Correspondance directe des libellés existants (`js/athlete-profile.js`). Les deux priorités doubles (`bras`, `fessiers-ischios`) remplissent exactement le maximum de deux.

### 4.3 Avant-bras [validé ; liste à valider]

- Ajoutés comme **travail complémentaire** **[validé]**, à partir d'**exercices dédiés** seulement, sans volume venant d'autres exercices **[validé]**.
- La liste est validée exercice par exercice, après vérification de leur utilité **[exigence du propriétaire]**. Candidats : curl poignets, curl inversé, marche du fermier, suspension à la barre, chacun avec son matériel, ses contre-indications (`elbows` au minimum) et son niveau.
- Ajout **en fin de bibliothèque**, avec un nouveau mouvement (`pattern`) : `pick` ne change pas pour les mouvements existants, et son test d'empreinte le prouve. La nouvelle empreinte de la bibliothèque demande l'accord du propriétaire **[retenu]**.
- Tant que la liste n'est pas validée, les avant-bras ne sont ni programmés ni proposés comme priorité.

### 4.4 Portions musculaires [validé pour le principe ; retenu pour la liste]

- Principe : distinguer les portions **lorsque c'est pertinent** **[validé]**.
- Retenu : **seules les épaules** ont des portions dans V2 **[retenu]**. C'est le seul cas où des exercices courants travaillent une portion et pas les autres d'une façon que le moteur doit compenser (4.5). Pectoraux haut et bas, dos largeur et épaisseur, chefs du triceps : non suivis, faute de règle de programmation qui en dépende. À réexaminer si une telle règle est demandée.
- Corrections anatomiques de l'audit : section 17.3.

### 4.5 Épaules : un groupe, trois portions [validé]

Un seul groupe « Épaules » affiché ; trois portions suivies en interne : antérieure (développés), latérale (élévations latérales), postérieure (oiseau, face pull, une partie des tirages).

Règles :

1. Volume « Épaules » : une série compte **au plus 1** pour le groupe, même si elle sollicite plusieurs portions ; 1 si au moins une portion est en principal, sinon 0,5 si au moins une est en secondaire. Un développé militaire compte donc 1 série d'épaules, pas 1,5. Les trois portions restent suivies à part (V3, priorités) **[validé le 2026-12-20, remplace « somme des trois portions »]**.
2. Au moins **une série directe de portion latérale et une de portion postérieure** par semaine, dès que les épaules sont prioritaires ou que la semaine compte 4 séances ou plus **[à chiffrer : seuil de 4 séances]**.
3. Pas d'isolation antérieure ajoutée d'office (elle reçoit déjà beaucoup de volume indirect) **[retenu]**.

## 5. Priorités musculaires

### 5.1 Proposition et choix [validé]

- Le programme **propose** au plus **deux** priorités, tirées des **objectifs et préférences** du membre et de son **évaluation physique** (Q-B5).
- La priorité du profil est une **suggestion à confirmer**, jamais appliquée seule.
- Le membre accepte, modifie, supprime ou choisit librement ses priorités.
- **Deux priorités au maximum**.
- L'**ordre** du membre est gardé dans `config.priorities`.

Sources des suggestions **[retenu]** :

1. **Préférence** : la priorité du profil (4.2).
2. **Objectifs** : aucun des six objectifs ne désigne un muscle. Ils ne produisent donc **aucune** suggestion de muscle ; le moteur ne l'invente pas.
3. **Évaluation physique** **[validé : Q-B5]** : le moteur propose les deux groupes les moins développés d'après l'évaluation (5.1.1).

#### 5.1.1 Suggestions tirées de l'évaluation [validé pour le principe ; retenu pour les règles]

Décision **[validé]** : jusqu'à deux groupes, les moins développés, pris parmi les groupes suffisamment évalués ; un groupe non évalué n'est jamais considéré comme faible ; le membre accepte, refuse ou modifie ; aucune priorité n'est imposée ; une faiblesse sur un exercice n'est pas une faiblesse musculaire.

Règles **[retenu]** :

1. **Évaluation utilisée** **[validé]** : la dernière évaluation complète (3.2). Sa date est affichée avec la suggestion. Une évaluation incomplète ne produit aucune suggestion.
2. **Groupes candidats** : ceux qui ont un niveau dans cette évaluation. Un groupe absent n'est ni faible ni fort : il n'est pas candidat.
3. **Avant-bras** : non candidats tant que leur liste d'exercices n'est pas validée (4.3). Ils restent pris dans la note et le rang s'ils sont évalués.
4. **Choix** **[validé]** (niveaux des seuls candidats) :
   - **Deux groupes exactement** au niveau le plus bas : tous deux proposés.
   - **Plus de deux** au niveau le plus bas : le moteur ne tranche pas ; il les présente « à égalité » et le membre en choisit deux au plus.
   - **Un seul** au niveau le plus bas : il est proposé en première priorité. Pour la seconde, le niveau immédiatement supérieur : un seul groupe, il est proposé ; plusieurs, ils sont tous présentés comme candidats « à égalité » pour la seconde place, sans départage.
   - **Tous au même niveau** : aucune suggestion (« Aucun groupe ne ressort de ton évaluation. »). Un seul candidat : il est proposé seul.
   - Aucun critère de départage n'est inventé.
5. **Faiblesse sur un exercice** : un record faible (par exemple au développé couché) ne rend **jamais** un groupe candidat. Les records servent au niveau de force (3.1), pas aux priorités.
6. **Avec la priorité du profil** : les suggestions de l'évaluation passent d'abord (donnée mesurée), puis la priorité du profil s'il reste une place. Chaque suggestion indique sa source (« d'après ton évaluation du … », « d'après ton profil »).
7. **Confirmation** : rien n'est enregistré sans action du membre. Aucune suggestion n'est présélectionnée comme choix validé ; le membre confirme, retire, remplace ou choisit d'autres groupes.
8. **Règles de validation inchangées** : deux au plus, ordre du membre gardé dans `config.priorities`, changement seulement au début d'un bloc (5.4).
9. **Selon l'approche** (5.2) : en Hypertrophie, les groupes retenus ouvrent la séance ; en Powerbuilding, ils suivent le mouvement SBD ; en Force, ils orientent les exercices d'assistance sans changer le travail SBD. La suggestion est la même dans les trois approches ; seule sa place change, et le questionnaire le dit.
10. **Au début d'un bloc** : si une nouvelle évaluation suffisante change les groupes les plus faibles, le moteur propose le changement comme une adaptation `priorities` (section 10), que le membre accepte ou refuse.

Technique : calcul pur, à développer dans P-1 (moteur d'analyse) ; affichage et confirmation dans P-2.

### 5.2 Rôle des priorités selon l'approche [retenu]

| Approche      | Place des priorités                                                                                                  |
| ------------- | -------------------------------------------------------------------------------------------------------------------- |
| Hypertrophie  | Ouvrent la séance ; plus d'exercices et de volume pour ces groupes (5.3)                                             |
| Powerbuilding | Juste après le mouvement SBD, avant les autres groupes                                                               |
| Force         | Après le SBD : orientent le choix des exercices d'assistance, comme le fait déjà `PRIORITY_ACCESSORY` **[existant]** |

Le principe « la priorité au début de la séance » **[validé]** s'applique ainsi : la priorité de l'approche (SBD) d'abord, la priorité musculaire juste après.

### 5.3 Effets d'une priorité

1. **Placement** : section 5.2.
2. **Exercices** (Hypertrophie) **[validé]** : un exercice de plus pour le groupe dans la semaine, avec un angle différent (par exemple position étirée et position raccourcie) **[retenu]**.
3. **Volume** : haut de la fourchette **[à chiffrer, section 6.2]**.
4. **Fréquence** : au moins 2 séances par semaine dès 3 séances **[à chiffrer]** **[source : Schoenfeld 2016]**.
5. Plus de série ajoutée d'office (`weekValues`, `sets += 1` de V1) **[validé]**.

### 5.4 Changement de priorités [validé : au début d'un bloc ; retenu : enregistrement]

- Les priorités ne changent **qu'au début d'un nouveau bloc** **[validé]**. Un bloc de Musculation dure 4 semaines (`Log.cycle("physique", 4)`) **[existant]**.
- **Enregistrement [retenu]** : `config.priorities` garde le choix **initial** et ne change jamais. Chaque changement est une **adaptation** de type `priorities`, acceptée, avec effet au début du bloc suivant (section 10). Les priorités en vigueur sont celles de la dernière adaptation `priorities` acceptée dont le bloc a commencé, à défaut `config.priorities`.
- Avantages : aucune fonction de modification de `config` à ajouter à R-A ; chaque changement est daté, expliqué et historisé comme les autres adaptations.
- Conséquence : le changement de priorités demande le format 4 (section 11). Avant le format 4, les priorités sont fixées à la création du programme.

## 6. Volume

### 6.1 Décisions [validé]

- Le volume dépend du **rang, des performances, de la récupération et du nombre de séances**.
- Il peut augmenter avec le rang, dans la limite de la récupération.
- Jamais de volume élevé appliqué à tous.
- Les fourchettes ne sont pas des objectifs obligatoires.

### 6.2 Fourchettes par rang général [à chiffrer]

Séries **effectives** par groupe et par semaine (6.4).

| Rang général | Groupe non prioritaire | Groupe prioritaire | Plafond |
| ------------ | ---------------------- | ------------------ | ------- |
| Bronze       | 6 – 10                 | 10 – 12            | 12      |
| Argent       | 8 – 12                 | 12 – 14            | 14      |
| Or           | 10 – 14                | 14 – 16            | 16      |
| Elite        | 10 – 16                | 16 – 18            | 18      |
| Champion     | 12 – 18                | 18 – 20            | 20      |
| Chad         | 12 – 18                | 18 – 20            | 20      |

Ce que disent les sources : 10 séries ou plus par semaine font mieux que moins de 5 **[source : Schoenfeld 2017a]** ; zone efficace autour de 12 à 20 séries chez des personnes entraînées **[source : Baz-Valle 2022]** ; relation dose-réponse au-delà, avec des rendements décroissants **[source : Pelland 2024]** ; le volume de maintien est bien plus faible **[source : Bickel 2011]**. Bronze plus bas : un débutant progresse avec peu de volume. Petits groupes au bas de la fourchette, sauf priorité.

### 6.3 Évolution du volume [retenu pour la règle ; à chiffrer pour l'ampleur]

1. Départ au **bas** de la fourchette pour tous.
2. Hausse possible au **début d'un bloc** seulement, si, sur le bloc précédent, les performances progressent ou restent stables **et** la récupération est bonne (aucun signal de fatigue répété, section 8.2).
3. Hausse **proposée** et expliquée ; le membre accepte ou refuse ; historisée (section 10).
4. Ampleur : 1 à 2 séries par groupe et par semaine **[à chiffrer]**, jamais au-delà du plafond.
5. Approche : en Force, l'hypertrophie des groupes hors SBD reste au bas ; en Powerbuilding, au bas hors priorités (le SBD prend du temps et de la récupération) **[retenu]**.
6. Objectif : section 2.2.

### 6.4 Volume direct et indirect [existant, complété]

- Une série compte **1** pour chaque muscle principal, **0,5** pour chaque muscle secondaire **[existant ; source : Pelland 2024]**.
- Équilibre, cardio, mobilité, échauffement : 0.
- Séance enregistrée : objectif atteint = séries prévues ; mode séance = séries cochées ; « Non fait » = 0 **[existant]**.
- Ajouts **[retenu]** : avec `actual.series` (R-A), seules les séries dont `reps > 0` comptent ; `shoulders` : une série compte au plus 1 pour le groupe (section 4.5, règle 1, validée le 2026-12-20), les portions restant détaillées ; `forearms` seulement depuis les exercices dédiés.

### 6.5 Fréquence et période analysée [validé]

- **Fréquence** : un groupe est travaillé dans une séance dès qu'il y reçoit **au moins une série où il est muscle principal**. Une série où il n'est que secondaire ne compte pas. Plusieurs exercices du même groupe dans une séance comptent pour **une** séance. Pour `shoulders`, une série principale d'une des trois portions suffit.
- **Période** : le moteur reçoit le **début et la fin** de la période à analyser ; il ne choisit pas le calendrier. L'appelant (P-2) décide : semaine du programme, semaine du lundi au dimanche, ou autre.

## 7. Organisation des séances

### 7.1 Règles du propriétaire [validé]

- Bronze : environ 2 à 3 muscles par séance ; Champion : environ 1 à 2 ; progression cohérente entre les deux.
- Chaque exercice a un muscle principal ; les exercices d'un même groupe s'enchaînent.
- La priorité en premier (5.2).
- La répartition dépend du nombre de séances disponibles.
- Le membre peut changer l'ordre ; l'ordre conseillé reste identifiable (P-4).

### 7.2 Grands groupes par séance [retenu pour le principe ; à chiffrer pour le tableau]

La limite porte sur les grands groupes ; les compléments viennent en fin de séance et ne comptent pas dans la limite, sauf s'ils sont prioritaires **[retenu]**. Sans cette distinction, 11 groupes à 2 par séance demanderaient 6 séances par semaine.

| Rang général | Grands groupes par séance | Compléments par séance |
| ------------ | ------------------------- | ---------------------- |
| Bronze       | 2 – 3                     | 1 – 2                  |
| Argent       | 2 – 3                     | 1 – 2                  |
| Or           | 2                         | 1 – 2                  |
| Elite        | 2                         | 1 – 2                  |
| Champion     | 1 – 2                     | 1 – 2                  |
| Chad         | 1 – 2                     | 1 – 2                  |

En Powerbuilding et en Force, le mouvement SBD compte comme travail de son groupe principal (squat : quadriceps et fessiers ; développé couché : pectoraux ; soulevé de terre : ischio-jambiers, fessiers, dos) **[retenu]**.

Règles :

1. **Aucun grand groupe absent de la semaine** : si les places manquent, le moteur passe à 3 grands groupes par séance pour ce membre et l'explique **[retenu]**.
2. Au plus environ **10 séries effectives** par groupe et par séance **[à chiffrer]**.
3. En Powerbuilding et en Force, chaque mouvement SBD a au moins une séance par semaine **[retenu]** **[source : Grgic 2018]**.

### 7.3 Nombre de séances recommandé [validé pour le principe ; retenu pour le calcul]

- Le moteur **recommande** ; le membre garde le **choix final** **[validé]**.
- Calcul **[retenu]** : le plus petit nombre de séances qui, avec le nombre de grands groupes par séance du rang (7.2), place chaque grand groupe au moins une fois et chaque priorité deux fois, en respectant les délais de récupération (8.1). En Force, au moins les séances nécessaires aux trois mouvements SBD (`SPLITS` du programme Force, 2 à 5 séances) **[existant]**.
- Le calcul ne contient aucune valeur nouvelle : il dépend des tableaux 7.2 et 8.1, encore à chiffrer.
- Affichage : « Conseillé : N séances », avec la raison. Si le membre en choisit moins, le programme s'adapte (7.5) et dit ce que cela change.
- À développer : la recommandation s'affiche dans le formulaire de rythme (`LuxaProgramRhythm.form`), **pour la Musculation seulement** ; Course, HYROX et l'ancien programme Force ne changent pas.

### 7.4 Ordre dans une séance [retenu]

1. Priorité de l'approche (5.2).
2. Autres grands groupes, chacun en bloc : mouvement de base, puis isolation du même groupe.
3. Compléments, chacun en bloc.
4. Gainage, cardio, équilibre **[existant]**.

Les grands groupes qui se fatiguent mutuellement sont séparés quand c'est possible (pas de soulevé de terre juste après un squat lourd).

### 7.5 Durée et manque de temps [validé pour le principe ; à chiffrer pour le budget]

- La durée dépend du temps disponible ; en cas de manque de temps, la séance est réorganisée en **protégeant les priorités** **[validé]**, sans sacrifier systématiquement les muscles secondaires **[exigence du propriétaire]**.
- V1 fixe un nombre d'exercices par durée et coupe les derniers de la liste, ce qui supprime souvent bras, mollets et abdominaux de toute la semaine **[existant, vérifié pour 3 séances de 45 min]**.
- V2 : **budget de séries** **[retenu]**. Durée d'une série = environ 45 s d'effort plus le repos prescrit (2 à 3 min sur les mouvements de base **[source : Schoenfeld 2016b]**, 60 à 90 s en isolation **[existant]**) ; échauffement de 5 à 10 min déduit **[existant]**. Ces durées sont **[à chiffrer]**.
- Ordre de réduction quand le temps manque **[retenu]** :
  1. séries au-delà du bas de fourchette des groupes non prioritaires ;
  2. une série de moins sur **chaque** complément, plutôt qu'un complément supprimé entier ;
  3. déplacement d'un complément vers une autre séance de la semaine qui a du temps ;
  4. en dernier, retrait d'un complément pour la semaine, avec un message.

  Jamais : une priorité, le mouvement de base d'un grand groupe, le SBD de l'approche.

- Séance longue : rien n'est ajouté au-delà du plafond ; la durée estimée réelle est affichée.
- Volume insuffisant : message clair (« Mollets : 4 séries cette semaine, en dessous des 6 conseillées. Ajoute une séance ou 15 minutes pour les travailler davantage. »).

## 8. Récupération et intensité

### 8.1 Temps de repos [validé pour le principe ; à chiffrer pour les délais]

1. Même grand groupe en principal : au moins **48 h** entre deux séances.
2. Squat et soulevé de terre lourds : au moins **72 h** entre deux séances lourdes.
3. Compléments : 24 h.
4. Semaine allégée : semaine 4 de chaque bloc, 60 % des séries, 2 RIR de plus **[existant]** **[source : Bell 2023]** ; semaines allégées à la demande **[existant]**.

Les délais se calculent sur les dates réelles (`LuxaProgramRhythm.dates`) **[existant]**.

### 8.2 Fatigue réelle [validé pour le principe ; retenu pour les règles ; à chiffrer pour les seuils]

Données déclarées **[existant]** : effort sur 10 (`rpe`), douleur (`pain`), mesures facultatives, bilan de la semaine (`LuxaProgramCoach`), séances manquées.

| Signal                                                                | Réponse                                                                                                                            |
| --------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| **Une** séance à effort 9 ou 10, sans douleur                         | Rien ne change ; pas de hausse de charge à la prochaine séance de ces groupes                                                      |
| **Deux** séances de suite à 9 ou 10, ou bilan de semaine « trop dur » | Proposition : reporter la séance lourde suivante, ou semaine allégée (section 10)                                                  |
| **Douleur**                                                           | Aucune hausse sur l'exercice ; si elle revient, proposition de remplacement et conseil d'avis médical ; jamais de diagnostic (R-D) |

Seuils **[à chiffrer]** : « 9 ou 10 », « deux de suite ».

### 8.3 RIR [validé pour le principe ; à chiffrer pour les valeurs]

Décisions **[validé]** : RIR selon **l'approche, le rang et l'exercice** ; RIR noté facultatif ; **échec jamais obligatoire, facultatif**.

| Exercice                  | Powerbuilding | Hypertrophie | Force                                    |
| ------------------------- | ------------- | ------------ | ---------------------------------------- |
| SBD lourd                 | 2 – 3         | 1 – 2        | Tables du programme Force **[existant]** |
| Autres mouvements de base | 1 – 2         | 1 – 2        | 2 – 3                                    |
| Isolation                 | 0 – 2         | 0 – 1        | 1 – 2                                    |
| Gainage, équilibre        | au temps      | au temps     | au temps                                 |

Valeurs hors tables du programme Force : **[à chiffrer]**. Base : le RIR est plus fiable près de l'échec et chez les pratiquants entraînés **[source : Zourdos 2016, Helms 2016]** ; la proximité de l'échec favorise l'hypertrophie bien plus que la force **[source : Robinson 2024, Refalo 2023]**.

Ajustements **[retenu]** :

- Rang **Bronze ou Argent** (indicateur de 3.5) : +1 RIR, l'estimation du RIR étant moins précise chez les moins entraînés **[source : Zourdos 2016]**. Jamais d'après l'ancienneté.
- Semaine 1 du bloc : +1 ; semaine allégée : +2 **[existant]**.
- Plafond : RIR 3 hors profil prudent (V1 pouvait atteindre 4).
- Profil prudent : RIR 3 au minimum **[existant]**.

### 8.4 Échec musculaire [retenu]

- **Jamais prescrit**, pour aucun exercice.
- Isolation : le membre peut aller à l'échec sur la dernière série ; c'est indiqué comme facultatif.
- **SBD lourd** : l'échec est **déconseillé** dans l'interface (« Garde au moins 2 répétitions en réserve ») mais n'est ni interdit ni bloqué : le site ne peut pas l'empêcher, et le RIR noté reste facultatif. Un RIR 0 noté sur le SBD compte comme un signal de fatigue (8.2), jamais comme une faute.

## 9. Progression et charges

### 9.1 Principes [validé]

La progression utilise les performances, le RIR et la récupération. Toute modification est proposée, expliquée, historisée (section 10).

### 9.2 Double progression, hors SBD [retenu pour la règle ; à chiffrer pour les pas]

1. Tant que **toutes** les séries n'atteignent pas le haut de la fourchette au RIR visé : même charge, plus de répétitions.
2. Quand toutes l'atteignent, avec une récupération correcte (8.2) : **hausse proposée** pour la séance suivante (9.4), répétitions ramenées au bas de la fourchette.
3. Pas de hausse : +2,5 kg sur un mouvement de base, +1 à 2 kg en isolation **[existant]**, dans la plage de 2 à 10 % de l'ACSM **[source : ACSM 2009]**.

V1 monte les répétitions semaine après semaine quelle que soit la performance. V2 suit la performance réelle.

### 9.3 Progression du SBD (Powerbuilding et Force) [existant, repris]

- Charges en **% du 1RM enregistré**, selon les tables du programme Force **[existant]**.
- **Fin de bloc** : hausse du 1RM de travail de +2,5 kg, ou +1,25 kg si le bloc a été jugé dur, seulement si le bloc est réussi sans douleur ni effort 9 ou plus (`progressStep`) ; proposée au membre, qui accepte ou refuse **[existant]**.
- Séries notées une par une pour le squat, le développé couché et le soulevé de terre classiques (`actual.series`, R-A) **[validé antérieurement]** ; « charge résumée » = la plus lourde des séries réussies **[décision R-0]**.
- Les variantes (squat avant, développé incliné…) ne sont pas comptées comme SBD **[validé antérieurement]**.

### 9.4 Hausses de charge [retenu]

Une hausse est une modification du programme : elle est **proposée** **[validé : décision H]**.

- Pour ne pas multiplier les questions : **une seule question au début de la séance**, qui liste les hausses du jour (« 3 hausses proposées : tout accepter / choisir »).
- Refuser garde la charge précédente.
- Chaque réponse est historisée (section 10).
- Le SBD garde sa question de fin de bloc **[existant]**.

### 9.5 Charge de départ [validé pour le principe ; retenu pour les sources]

- Charge **proposée** à partir des données disponibles, puis **confirmée** par le membre **[validé]**.
- Jamais inventée **[exigence du propriétaire]** ; jamais de 1RM estimé à partir des répétitions **[existant]**.

Sources, dans l'ordre **[retenu]** :

1. Dernière charge réussie notée pour **le même exercice**, dans n'importe quel programme et version du journal.
2. **SBD** : pourcentage du **1RM enregistré**, selon les tables du programme Force **[existant]**. Ce n'est pas une estimation : le record est une charge réellement déclarée, et le pourcentage vient d'une table déjà en production.
3. Aucune donnée : **aucune charge proposée**. Le membre choisit une charge qui laisse le RIR visé **[existant]**, ou une charge libre réglée à l'effort pour le SBD sans 1RM **[existant : `SUBSTITUTE_WEEKS`]**.

Aucun record n'est utilisé pour un exercice autre que le SBD (pas de pourcentage d'un record de squat pour une presse, par exemple).

### 9.6 Fatigue, échecs répétés, exercice impossible [validé pour les réponses ; à chiffrer pour les seuils]

| Cas                     | Décision **[validé]**                                                                                                     | Signes **[à chiffrer]**                                                                  |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| **Fatigue**             | Analyser les informations déclarées, adapter si nécessaire, pas de modification excessive après une seule mauvaise séance | Une séance manquée ou à effort 9–10, sans douleur : rien ne change (8.2)                 |
| **Échecs répétés**      | Réévaluer la charge, examiner le volume, la technique et la difficulté, proposer un remplacement si nécessaire            | 2 séances manquées de suite sur le même exercice, sans douleur                           |
| **Exercice impossible** | Proposer une variante plus facile                                                                                         | 0 répétition à la charge prévue, 3 séances manquées de suite, ou douleur notée deux fois |

Réponses aux échecs répétés, dans l'ordre, chacune proposée **[retenu]** :

1. **Charge** : baisse de 7,5 % **[existant dans `physique-1` ; à chiffrer pour V2]**.
2. **Volume** : une série de moins si le groupe est au-dessus du bas de sa fourchette.
3. **Technique et difficulté** : exercice moins exigeant du même mouvement (`FALLBACK` de `pick`) **[existant]**.

Prudence **[retenu]** :

- Séance « Non faite » ou passée : ni réussite ni échec **[existant]**.
- Les signes sont lus depuis la dernière adaptation acceptée sur l'exercice : deux baisses ne se cumulent pas sur les mêmes séances.
- Une adaptation refusée n'est pas reproposée pour les mêmes séances ; elle peut revenir si de nouveaux signes s'ajoutent.

Différence avec `physique-1` : V1 baisse la charge d'office ; V2 propose. `physique-1` ne change pas **[validé]**.

### 9.7 Circuits chronométrés [validé antérieurement]

Hors Musculation (HYROX surtout) : adaptation sur le temps réalisé ; temps prévu seulement s'il est calculable à partir des données du membre ; ajustement plafonné à 5 % par séance.

## 10. Adaptations et historique

### 10.1 Décisions [validé]

Toute modification du programme est **proposée**, le membre **accepte ou refuse**, elle est **expliquée**, et **toutes** les adaptations sont conservées, acceptées comme refusées.

### 10.2 Types d'adaptations [retenu]

| Type (`kind`) | Exemple                                  | Effet                   |
| ------------- | ---------------------------------------- | ----------------------- |
| `load`        | Hausse de 80 à 82,5 kg ; baisse de 7,5 % | Prochaine séance        |
| `sets`        | Une série de moins                       | Prochaine séance        |
| `exercise`    | Remplacement, variante plus facile       | Prochaine séance        |
| `volume`      | +1 série par semaine pour les pectoraux  | Début du bloc suivant   |
| `priorities`  | Priorités changées                       | Début du bloc suivant   |
| `rank`        | Rang provisoire remplacé                 | Début du bloc suivant   |
| `schedule`    | Séance lourde reportée, semaine allégée  | Séance ou semaine visée |

Ce qui **n'est pas** une adaptation : une séance enregistrée, une réponse « Non fait », la progression des répétitions à charge égale (9.2, point 1), qui suit la règle connue de la séance.

### 10.3 Proposition et réponse [retenu]

- Une proposition est **calculée** à partir du journal (séances, réponses précédentes). Elle n'est **pas enregistrée** tant que le membre n'a pas répondu : pas de données inutiles, et deux appareils calculent la même proposition.
- La **réponse** est enregistrée, avec tout ce qu'il faut pour la relire plus tard sans recalcul (section 11.2).
- Un membre qui ne répond pas garde le programme inchangé.

### 10.4 Historique

L'historique (R-H1, R-H2) affiche les adaptations par programme et par date, avec leur raison. Les hausses de fin de bloc de l'ancien programme Force (`progress`) et les semaines allégées (`light`) y sont lues telles qu'elles sont **[existant]**, sans conversion.

## 11. Journal : format 3 et format 4

### 11.1 Ce que permet le format 3 [existe dans R-A]

| Besoin                                                               | Format 3                                                                                                                                      |
| -------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| Approche, priorités initiales, sources des rangs, maîtrise technique | `config` : clés de 1 à 24 lettres ; texte ≤ 80, nombre, booléen, ou liste de 20 textes ≤ 40 (`normalizeConfig`) ; hors limite des 16 réglages |
| Évaluations                                                          | `assessments` (note `overall` obligatoire, niveaux par groupe)                                                                                |
| Douleurs                                                             | `pains`, `painsResolved`                                                                                                                      |
| Séries SBD                                                           | `actual.series`, `lift`                                                                                                                       |
| Hausses de fin de bloc (Force)                                       | `programs[].progress` : `{ answered, lifts: { squat, bench, deadlift: { kg, at } } }`                                                         |
| Semaines allégées                                                    | `programs[].light`                                                                                                                            |
| Records refusés                                                      | `declined`                                                                                                                                    |

**Conclusion** : le format 3 ne permet pas de conserver une adaptation générale. `progress` ne garde que les hausses acceptées de trois mouvements, sans valeur de départ, sans raison ni refus ; `light` ne garde que l'identifiant de la semaine ; `config` ne peut pas contenir de liste d'objets. **Un format 4 est nécessaire** **[retenu]**.

### 11.2 Format 4 : structure [conçu]

Une nouvelle liste à la racine du journal, `adaptations`, sur le modèle de `records` et `past` :

| Champ        | Type                                                                   | Contenu                                                                                                                                                        |
| ------------ | ---------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`         | texte ≤ 160                                                            | Identité **déterministe de la proposition** : `programme\|plan\|type\|cible\|séance qui l'a déclenchée` ; plusieurs entrées peuvent porter le même `id` (11.6) |
| `resolves`   | texte ≤ 160, facultatif                                                | `id` d'une proposition dont cette entrée tranche un conflit (11.6)                                                                                             |
| `program`    | clé de `PROGRAMS`                                                      | `physique` (ou autre programme plus tard)                                                                                                                      |
| `plan`       | texte ≤ 80                                                             | Bloc ou plan concerné                                                                                                                                          |
| `kind`       | `load`, `sets`, `exercise`, `volume`, `priorities`, `rank`, `schedule` | Type (10.2)                                                                                                                                                    |
| `target`     | texte ≤ 40                                                             | Exercice (clé de la bibliothèque), groupe (clé de 4.1) ou `program`                                                                                            |
| `from`, `to` | nombre, texte ≤ 80 ou liste de textes ≤ 40                             | Ancienne et nouvelle valeur (kg, séries, clé d'exercice, liste de priorités, rang)                                                                             |
| `reason`     | texte ≤ 240                                                            | Explication montrée au membre, telle qu'affichée                                                                                                               |
| `on`         | date ISO                                                               | Date de la proposition                                                                                                                                         |
| `effective`  | texte ≤ 80                                                             | Séance ou bloc à partir duquel elle s'applique                                                                                                                 |
| `answer`     | `accepted` ou `declined`                                               | Réponse du membre                                                                                                                                              |
| `at`         | date-heure ISO                                                         | Moment de la réponse                                                                                                                                           |

Règles :

- Une entrée est **immuable** une fois écrite. Une correction est une nouvelle adaptation.
- **Identité d'une entrée** = l'entrée entière (tous ses champs). Deux entrées identiques sont une seule entrée ; deux entrées qui diffèrent d'un seul champ sont deux entrées, toutes deux gardées.
- Aucune limite de nombre (l'historique garde tout) ; chaque champ a une longueur maximale. Une entrée invalide est ignorée à la lecture, comme les autres listes (`normalize…`).

### 11.3 Données dans `config` (format 3, sans changement) [retenu]

- `config.engine` : `physique-2` pour V2 ; `physique-1` (ou absent) pour les anciens programmes **[existe dans R-A]**.
- `config.approach` : `powerbuilding`, `hypertrophie` ou `force`.
- `config.priorities` : 0 à 2 clés de 4.1, dans l'ordre du membre, **valeur initiale** (5.4).
- `config.generalRank` : rang général figé à la validation ; le niveau de force figé reste dans `settings.rank`, comme pour les programmes actuels **[existant]**.
- `config.generalSource` et `config.forceSource` : `evaluation`, `record` ou `provisoire`. Les anciens programmes gardent `config.rankSource: "force-provisoire"` **[existe dans R-A]**, lu tel quel.
- `config.technique` : mouvements SBD non maîtrisés (3.3).

Toutes ces clés respectent `normalizeConfig` (lettres seulement, 24 au plus ; valeurs courtes). Elles sont fusionnées champ par champ entre appareils, comme le reste de `config` (R-A) **[existe]**.

### 11.4 Migration du format 3 vers le format 4 [conçu]

- **Aucune transformation de données** : un journal de format 3 se lit tel quel en format 4 ; `adaptations` absent = liste vide.
- Le site en format 4 écrit `format: 4` à sa prochaine écriture.
- `progress` et `light` ne sont **pas** convertis en adaptations : ils restent lus tels quels (10.4).
- **Idempotence** : lire, normaliser, fusionner ou restaurer un journal deux fois donne le même résultat qu'une fois (`normalize(normalize(x)) = normalize(x)`, `fusion(a, fusion(a, b)) = fusion(a, b)`). La marque `format: 4` est écrite une fois ; la réécrire ne change rien. Un journal déjà en format 4 n'est jamais « remigré ».
- **Anciens programmes** : `physique-1`, `sbd`, Course, HYROX, Hybride, Nutrition et Mentalité n'écrivent aucune adaptation ; leurs données ne changent pas.

### 11.5 Rétrocompatibilité et anciens onglets [conçu, sur les protections existantes]

- `FORMAT` (`training-log.js`) et `LOG_FORMAT` (`account.js`) passent à 4 **ensemble** ; `APP_VERSION` et `/version.json` augmentent ensemble **[règle existante]**.
- Un onglet resté en format 3 voit un journal de format 4 : il **ne le réécrit pas** et demande un rechargement **[existant]**.
- Côté base, le déclencheur `training_log_keep_format`, **installé**, refuse toute écriture dont `format` est inférieur à celui du compte (`P0001`) ; il accepte 4 sans modification. **Aucun SQL à écrire ni à exécuter.**
- `restoreLog` est étendu à `adaptations` (reprise depuis l'autre côté ou la copie de sécurité `luxa-fit-training-safe-v1`), et `tests/old-tab.spec.js` est complété **[règle existante]**.

### 11.6 Synchronisation entre appareils et conflits [conçu]

**Fusion [retenu]** : `adaptations` est ajoutée aux listes fusionnées par `account.js`. Contrairement à `records`, `past` et `vitals` (réunion par `id`), elle est réunie par **entrée entière** (11.2) : la fusion ne garde qu'un exemplaire des entrées identiques et **garde toutes les autres**. Aucune entrée n'est jamais remplacée ni supprimée par la fusion. La fonction de fusion par `id` existante ne suffit donc pas : elle est complétée pour cette liste (à développer dans P-J).

**Pourquoi pas « la première réponse gagne »** (règle de la version précédente, abandonnée) :

- elle dépend de l'horloge des appareils, qui peut être décalée (cas déjà testé par `tests/sync.spec.js`) ;
- elle efface en silence la décision la plus récente du membre, qui est souvent une correction volontaire ;
- « la dernière réponse gagne » a les mêmes défauts dans l'autre sens.

Aucune règle automatique ne peut savoir laquelle des deux réponses le membre voulait : le conflit lui est donc **montré**, et c'est lui qui tranche.

**Réponse en vigueur d'une proposition** (calculée à la lecture, identique sur tous les appareils) **[retenu]** :

1. S'il existe des entrées `resolves` pour cette proposition et qu'elles donnent toutes la même réponse : cette réponse.
2. Sinon, si toutes les réponses de la proposition sont identiques : cette réponse.
3. Sinon, **conflit** :
   - le programme applique **provisoirement la valeur la moins exigeante** : la charge, les séries ou le volume le plus bas, l'allègement ou le report pour `schedule` ; pour `exercise`, `priorities` et `rank`, le programme reste inchangé (`from`) ;
   - le membre voit les deux réponses, avec leurs dates : « Tu as répondu différemment sur deux appareils. Que veux-tu garder ? » ;
   - sa réponse est une nouvelle entrée, `resolves` = l'`id` de la proposition, `id` = `<id>|choix` ;
   - si deux appareils tranchent aussi différemment, le même cas se répète : le conflit est de nouveau montré, jamais tranché en silence.

**Scénarios analysés** :

| Scénario                                                                                       | Résultat                                                                                                                                                                                                                                                                                                                  |
| ---------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1. Même réponse sur deux appareils                                                            | Deux entrées (heures différentes), réponse en vigueur identique ; l'historique l'affiche une fois (« répondu sur deux appareils »)                                                                                                                                                                                        |
| S2. Réponses différentes, hors ligne                                                           | Conflit : valeur la moins exigeante en attendant, question au membre                                                                                                                                                                                                                                                      |
| S3. La proposition existe sur A, pas encore sur B (B n'a pas reçu les séances)                 | Après synchronisation, B calcule la même proposition (même `id`), voit la réponse et ne repose pas la question                                                                                                                                                                                                            |
| S4. Deux propositions différentes sur la même cible (déclenchées par deux séances différentes) | Deux `id` distincts. Elles s'appliquent dans l'ordre de `effective`, puis de `on`. Une adaptation acceptée dont le `from` ne correspond plus à la valeur en cours est **dépassée** : gardée, affichée, non appliquée ; le moteur recalcule une proposition. Deux baisses ne se cumulent donc jamais sur les mêmes séances |
| S5. Séance enregistrée pendant un conflit                                                      | La séance garde ses propres objectifs **[règle existante]** : rien n'est réécrit après coup, quelle que soit la réponse finale                                                                                                                                                                                            |
| S6. Horloges décalées                                                                          | Aucune décision ne dépend de `at` : il sert à l'affichage seulement                                                                                                                                                                                                                                                       |
| S7. Onglet de format 3                                                                         | Ne connaît pas les propositions et ne réécrit pas un journal de format 4 (11.5)                                                                                                                                                                                                                                           |
| S8. Même `id`, contenu différent (deux versions du moteur ont calculé autrement)               | Deux entrées gardées ; si les réponses diffèrent, conflit comme en S2 ; le cas est signalé dans la console de développement, sans données personnelles                                                                                                                                                                    |

Une adaptation n'est jamais supprimée par la fusion, ni par la résolution d'un conflit.

### 11.7 Retour arrière [conçu, selon la décision R-0]

- Le retour arrière se fait par une **nouvelle version corrective**, jamais en republiant le code du format 3, qui ne pourrait plus écrire un journal de format 4 et bloquerait les membres sur « recharge la page » **[décision R-0]**.
- Les données de format 4 restent lisibles par toute version corrective ; la copie de sécurité locale protège contre une écriture défectueuse **[existant]**.
- Supabase : aucune table, colonne ou politique ne change ; `training_log.data` reste un JSON **[existant]**.
- **Désactivation sans perte** : si une version corrective doit arrêter les propositions, elle continue de lire, normaliser, fusionner et restaurer `adaptations`. Elle ne fait que cesser d'en proposer. Une version qui ignorerait la liste la perdrait à la prochaine écriture : c'est interdit.
- **Récupération** : la copie de sécurité `luxa-fit-training-safe-v1` contient `adaptations` ; `restoreLog` la reprend. Avant la mise en ligne de P-J, la sauvegarde vérifiée des 7 tables par le propriétaire est exigée **[décision du propriétaire]**.

### 11.8 Lot P-J [validé : Q-L1]

- R-A est publié en format 3, **tel quel** : il n'est pas rouvert.
- Le passage au format 4 fait l'objet d'un lot dédié, **P-J**, placé entre P-1 et P-2 **[validé]**. **P-2 ne commence pas avant la validation complète de P-J** **[validé]**.
- Avant le format 4, V2 ne propose aucune adaptation enregistrable.

Contenu de P-J :

1. Structure du format 4 (11.2) et normalisation de `adaptations`.
2. Historique des adaptations : enregistrement des réponses, lecture de la réponse en vigueur, conflits (11.6), sans écrasement silencieux.
3. Migration depuis le format 3, sans transformation, idempotente (11.4).
4. Conservation des anciennes données : `progress`, `light`, programmes `physique-1` et `sbd`, autres programmes.
5. Synchronisation : fusion par entrée entière, `restoreLog`, copie de sécurité.
6. Retour arrière et récupération (11.7).
7. Les quatre constantes de version ensemble (11.5).
8. Tests automatisés (15.2).

P-J **ne propose aucune adaptation au membre** : il fournit le stockage, la fusion et la lecture. Les premières propositions arrivent avec P-2.

Dépendances de P-J :

- **avant** : R-A intégré (format 3, fusion champ par champ de `config`, `restoreLog`, garde des anciens onglets) ; P-1 terminé (ordre validé) ;
- **pour sa mise en ligne** : sauvegarde vérifiée des 7 tables ; installation de `require_current_client` recommandée, soumise à l'accord du propriétaire ;
- **après** : P-2, puis P-3 (adaptations de charge) et R-H2 (affichage complet de l'historique) en dépendent.

## 12. Transition Force (SBD) → approche Force

### 12.1 Correspondance [retenu]

| Ancien programme Force (`sbd`, **existe**)                                                  | Approche Force de la Musculation (**conçu**)                                                                                                                     |
| ------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Programme `sbd`, page `force.html`                                                          | Programme `physique`, `config.approach: "force"`, page `physique.html`                                                                                           |
| Niveau déclaré « débutant / expert » (`#sbd-level`)                                         | Niveau de force (3.1) : tables « débutant » ou « expert » choisies par le niveau de force **[à chiffrer : rang à partir duquel on passe aux tables « expert »]** |
| Charges en % du 1RM enregistré, rôles lourd / volume / technique                            | Identique **[existant, repris]**                                                                                                                                 |
| Sans 1RM : charges libres à l'effort (`SUBSTITUTE_WEEKS`)                                   | Identique                                                                                                                                                        |
| `RANK_VOLUME` selon le rang Force                                                           | Identique, selon le niveau de force (3.5)                                                                                                                        |
| Accessoires selon la priorité du profil (`PRIORITY_ACCESSORY`)                              | Selon les priorités musculaires du programme (5.2)                                                                                                               |
| Objectif daté SBD (`luxa-fit-goals-v1`, clé `sbd`), analyse de faisabilité, semaine de test | Identique, rattaché à l'approche Force ; clé `sbd` conservée **[retenu]**                                                                                        |
| Hausse de fin de bloc proposée (`progress`)                                                 | Identique pour le SBD (9.3) ; historisée dans `adaptations` en format 4                                                                                          |
| Rythme, jours de repos, semaine allégée                                                     | Identique **[existant, commun]**                                                                                                                                 |

### 12.2 Programmes existants [retenu]

- Un programme `sbd` **validé** continue sur `sbd-program.js` et `force.html`, sans aucun changement, jusqu'à sa fin ou son abandon. Il n'est jamais converti.
- Ses données (`sbd|…`, `progress`, objectif daté `sbd`) restent lues partout : historique, accueil membre, bilans, courbes.
- Après sa clôture, le membre crée une Musculation, approche Force, s'il veut continuer.

### 12.3 Nouveaux programmes [retenu ; à développer]

- Plus de nouveau programme `sbd` : le questionnaire de `force.html` n'est plus proposé. La page reste accessible pour un programme `sbd` en cours ou terminé ; la navigation (R-B) mène à la Musculation.
- `PILLARS` (R-A) garde `sbd` dans le pilier Entraînement, pour les programmes existants **[existe]**.
- La règle « un seul programme d'entraînement » (R-A) empêche déjà un `sbd` et une Musculation en même temps **[existe]**.
- L'objectif daté SBD du Dashboard est rattaché au programme `physique` d'approche Force : le verrou « objectif verrouillé tant que son programme est validé » doit suivre ce rattachement (`program-lock.js`, `goals-dashboard.js`) **[à développer]**.
- Le Powerbuilding n'a pas d'objectif daté ni de semaine de test **[retenu]** : sa finalité est mixte.

### 12.4 Risques de la transition

- Vingt fichiers lisent `sbd` : `account-page.js`, `account.js`, `goals-dashboard.js`, `hybrid-program.js`, `hyrox-program.js`, `main.js`, `member-home.js`, `mindset-program.js`, `physique-program.js`, `program-coach.js`, `program-focus.js`, `program-load.js`, `program-lock.js`, `program-rhythm.js`, `running-program.js`, `sbd-program.js`, `session-tracker.js`, `training-charts.js`, `training-goals.js`, `training-log.js`. Chacun doit continuer à lire les programmes `sbd` existants.
- Les tests actuels du programme Force (`records`, `rank-volume`, `coaching`…) restent valables pour les programmes `sbd` existants ; de nouveaux tests couvrent l'approche Force.

## 13. Matériel et limitations

### 13.1 Matériel [existant, complété]

`profile.equipment` (`salle`, `halteres`, `maison`) filtre la bibliothèque dans `pick` ; remplacements (`FALLBACK`) et raisons affichées conservés **[existant]**. Ajouts **[retenu]** :

- chaque groupe doit avoir au moins un exercice possible, sinon le moteur le dit ;
- Powerbuilding et Force demandent une barre : sans ce matériel, le moteur le dit au moment du choix de l'approche, et le SBD passe à ses remplacements existants.

### 13.2 Limitations et douleurs [existant ; R-D]

| Zone de douleur (`pains`) | Exclusion (`avoid`)                             |
| ------------------------- | ----------------------------------------------- |
| `genoux`                  | `knees`                                         |
| `lombaires`               | `lowerBack`                                     |
| `epaules`                 | `shoulders`                                     |
| `coudes-poignets`         | `elbows`                                        |
| `hanches`                 | `hips`                                          |
| `autre`                   | aucune exclusion automatique **[décision R-0]** |

- Le cardio reste une déclaration de santé à part **[validé antérieurement]**.
- Les anciennes limitations ne sont ni supprimées ni converties : le membre les confirme, les modifie ou les retire **[validé antérieurement]**.
- Une douleur change les exercices, la charge ou le volume : ces changements sont des adaptations proposées (section 10). Jamais de diagnostic.

## 14. Compatibilité

1. **Moteurs** : `physique-1` (ou `config.engine` absent) : ancien générateur, **sans aucun changement** ; `physique-2` : V2. Un programme ne change jamais de moteur tout seul **[validé]**.
2. **Empreintes** : avant P-2, relever l'empreinte de plans `physique-1` (objectifs, rangs, durées, matériels) et de plans `sbd` (niveaux, séances, avec et sans objectif daté), sur le code d'avant le changement. Elles ne doivent jamais changer **[retenu]** (modèle : `tests/plan-fingerprints.spec.js`).
3. **Identifiants** : `physique` et `sbd` conservés partout (1.3).
4. **Historique** : les anciennes séances (V1, `sbd`) restent lues par V2 pour les charges (9.5).
5. **Un seul programme d'entraînement** (R-A) **[existe]**.
6. **Supabase** : aucune table, colonne, politique ni migration **[retenu]**.

## 15. Lots et tests

### 15.1 Ordre [validé]

PR #7, R-A, R-B (navigation, y compris le nom « Musculation » et l'accès à la page Force existante), R-H1 (historique), puis :

1. **P-1** : moteur d'analyse (volume, note générale, suggestions de priorités) ;
2. **P-J** : format 4 du journal (11.8) ;
3. **P-2** : nouveau générateur ; ne commence pas avant la validation complète de P-J ;
4. **P-3** : charges, RIR, adaptations de charge ;
5. **P-4** : ordre modifiable.

| Lot | Dépend de                   | Pourquoi                                                                             |
| --- | --------------------------- | ------------------------------------------------------------------------------------ |
| P-1 | R-A (évaluations, `config`) | Lit `assessments` et `actual.series`                                                 |
| P-J | R-A, P-1                    | Étend le format 3 de R-A ; ordre validé                                              |
| P-2 | P-1, P-J validé             | Utilise l'analyse de P-1 et propose des adaptations (`priorities`, `rank`, `volume`) |
| P-3 | P-2, P-J                    | Adaptations de charge et de séries                                                   |
| P-4 | P-2                         | Ordre des exercices générés                                                          |

### 15.2 Tests

- **P-1 (moteur d'analyse)** :
  - 11 groupes, somme des portions d'épaule, `actual.series`, pas de volume d'avant-bras hors exercices dédiés ; bibliothèque et associations musculaires inchangées ; les 39 tests existants passent sans modification ;
  - analyse d'une période donnée par l'appelant (volume direct, indirect, total, fréquence, séries par séance), sans comparaison à des fourchettes ; empreinte de `pick` inchangée ;
  - fréquence (6.5) : série principale seulement, une fois par séance, portions d'épaule réunies ;
  - note générale (3.2) : tous les groupes évalués, arrondi au demi-point avec égalité vers le bas (4,25 → 4,0 ; 4,75 → 4,5), calcul exact en nombres entiers, valeur acceptée par `normalizeAssessment` ;
  - rang général : moyenne arrondie à l'entier inférieur, Chad seulement à 6 ; complète seulement avec les 6 grands groupes (5 grands + 5 compléments = incomplète) ; incomplète = note sans rang ; aucun groupe = invalide ;
  - évaluation utilisée : la dernière complète, même si une incomplète est plus récente ; ordre `on`, `at`, `id` ; aucune complète = rang provisoire Bronze ;
  - indicateurs indépendants : le rang général ne change jamais le niveau de force, et inversement ; `profile.experience` lu par aucune règle ;
  - suggestions de priorités (5.1.1) : seulement depuis la dernière évaluation complète ; groupe non évalué jamais suggéré ; cas des égalités (deux au plus bas, plus de deux au plus bas, un seul au plus bas puis égalité au niveau suivant, tous égaux) ; avant-bras exclus sans exercice validé ; un record faible ne rend aucun groupe candidat ; ordre évaluation puis profil, source indiquée ;
  - aucune fonction ne modifie les objets reçus.
- **P-J (format 4)** :
  - journal de format 3 lu sans perte ; `adaptations` absente = vide ; aucune donnée transformée ; `progress` et `light` intacts ;
  - idempotence : normaliser, fusionner, restaurer et migrer deux fois = une fois ;
  - entrée invalide ignorée ; entrée immuable ; entrées identiques réunies, entrées différentes toutes gardées ;
  - réponse en vigueur : scénarios S1 à S8 de 11.6, chacun avec deux appareils simulés et un résultat identique sur les deux ; aucun résultat ne dépend de l'heure des appareils (horloge décalée) ;
  - conflit : valeur la moins exigeante en attendant, question affichée, résolution enregistrée par `resolves`, nouveau conflit sur la résolution de nouveau montré ;
  - adaptation dépassée (S4) gardée et non appliquée ; deux baisses jamais cumulées ;
  - ancien onglet de format 3 : ne réécrit pas, demande un rechargement ; `restoreLog` reprend `adaptations` (`tests/old-tab.spec.js`) ;
  - copie de sécurité : `adaptations` restaurée après une écriture défectueuse ;
  - faux serveur : `__fakeSupabaseKeepFormat` accepte 4, refuse 3 après 4 ; envoi conditionnel et 3 tentatives inchangés (`tests/sync-conflicts.spec.js`) ;
  - anciens programmes (`physique-1`, `sbd`, Course, HYROX, Hybride) : empreintes inchangées, aucune adaptation écrite ;
  - `FORMAT`, `LOG_FORMAT`, `APP_VERSION` et `version.json` augmentés ensemble.
- **P-2 (générateur)** :
  - empreintes `physique-1` et `sbd` relevées avant, jamais changées ;
  - trois approches : ouverture de séance (5.2), approche figée (changement refusé sans nouveau programme), tables du programme Force reprises à l'identique pour l'approche Force ;
  - priorités : 0, 1 ou 2, suggestions de l'évaluation et du profil jamais enregistrées sans confirmation, acceptées, retirées ou remplacées par le membre, même suggestion dans les trois approches avec une place différente (5.2), ordre respecté, changement accepté seulement au début d'un bloc, avant-bras non proposés sans exercice validé ;
  - rangs : rang provisoire Bronze marqué et affiché, remplacé au début du bloc suivant par une adaptation acceptée ;
  - organisation : aucun grand groupe absent, plafonds jamais dépassés, réduction selon la durée dans l'ordre de 7.5, délais de récupération, nombre de séances conseillé affiché et choix du membre respecté ;
  - formulaire de rythme : recommandation pour la Musculation seulement ;
  - sécurité : profil prudent sans séries courtes et lourdes, même en Force ; débutant sans semaine de test ;
  - transition : programme `sbd` existant inchangé et affiché ; plus de création de `sbd` ; objectif daté SBD rattaché à l'approche Force ;
  - `config` relu après rechargement et fusionné entre deux appareils ;
  - Playwright : questionnaire, validation, affichage, mobile 320 px.
- **P-3 (charges, RIR, adaptations)** :
  - trois cas de 9.6 ; réponses dans l'ordre ; une adaptation refusée n'est pas reproposée pour les mêmes séances ;
  - hausses : une seule question en début de séance, refus qui garde la charge ;
  - charge de départ : jamais sans donnée réelle, % du 1RM enregistré pour le SBD seulement, toujours confirmée ;
  - échec jamais prescrit ; RIR 0 sur le SBD compté comme signal de fatigue ;
  - mode séance pour la Musculation (trois approches), l'ancien Force, HYROX et Hybride ; séries une par une pour les trois mouvements classiques seulement ; anciennes séances relues sans perte.
- **P-4 (ordre)** : clavier et toucher, ordre conseillé visible.
- **Chaque lot** : vérification complète (lint, Prettier, unitaires, 5 projets Playwright un par un).

## 16. Sources

Citées de mémoire, à relire avant publication.

- **ACSM 2009** — American College of Sports Medicine. Position stand : Progression models in resistance training for healthy adults. _Medicine & Science in Sports & Exercise_, 2009.
- **Baz-Valle 2022** — Baz-Valle E, Balsalobre-Fernández C, Alix-Fages C, Santos-Concejero J. A systematic review of the effects of different resistance training volumes on muscle hypertrophy. _Journal of Human Kinetics_, 2022.
- **Bell 2023** — Bell L, Nolan D, Immonen V, et al. Integrating deloading into strength and physique sports training programmes: an international Delphi consensus approach. _Sports Medicine – Open_, 2023.
- **Bickel 2011** — Bickel CS, Cross JM, Bamman MM. Exercise dosing to retain resistance training adaptations in young and older adults. _Medicine & Science in Sports & Exercise_, 2011.
- **Grgic 2018** — Grgic J, Schoenfeld BJ, Davies TB, et al. Effect of resistance training frequency on gains in muscular strength: a systematic review and meta-analysis. _Sports Medicine_, 2018.
- **Helms 2016** — Helms ER, Cronin J, Storey A, Zourdos MC. Application of the repetitions in reserve-based rating of perceived exertion scale for resistance training. _Strength and Conditioning Journal_, 2016.
- **Pelland 2024** — Pelland JC, Remmert JF, Robinson ZP, et al. The resistance training dose response: meta-regressions exploring the effects of weekly volume and frequency on muscle hypertrophy and strength gain. Prépublication (SportRxiv), 2024 ; publication définitive à vérifier.
- **Refalo 2023** — Refalo MC, Helms ER, Trexler ET, et al. Influence of resistance training proximity-to-failure on skeletal muscle hypertrophy: a systematic review with meta-analysis. _Sports Medicine_, 2023.
- **Robinson 2024** — Robinson ZP, Pelland JC, Remmert JF, et al. Exploring the dose–response relationship between estimated resistance training proximity to failure, strength gain, and muscle hypertrophy: a series of meta-regressions. _Sports Medicine_, 2024.
- **Schoenfeld 2016** — Schoenfeld BJ, Ogborn D, Krieger JW. Effects of resistance training frequency on measures of muscle hypertrophy: a systematic review and meta-analysis. _Sports Medicine_, 2016.
- **Schoenfeld 2016b** — Schoenfeld BJ, Pope ZK, Benik FM, et al. Longer interset rest periods enhance muscle strength and hypertrophy in resistance-trained men. _Journal of Strength and Conditioning Research_, 2016.
- **Schoenfeld 2017a** — Schoenfeld BJ, Ogborn D, Krieger JW. Dose-response relationship between weekly resistance training volume and increases in muscle mass: a systematic review and meta-analysis. _Journal of Sports Sciences_, 2017.
- **Schoenfeld 2017b** — Schoenfeld BJ, Grgic J, Ogborn D, Krieger JW. Strength and hypertrophic adaptations between low- vs. high-load resistance training: a systematic review and meta-analysis. _Journal of Strength and Conditioning Research_, 2017.
- **Schoenfeld 2019** — Schoenfeld BJ, Grgic J, Krieger J. How many times per week should a muscle be trained to maximize muscle hypertrophy? A systematic review and meta-analysis of studies examining the effects of resistance training frequency. _Journal of Sports Sciences_, 2019.
- **Zourdos 2016** — Zourdos MC, Klemp A, Dolan C, et al. Novel resistance training–specific rating of perceived exertion scale measuring repetitions in reserve. _Journal of Strength and Conditioning Research_, 2016.

## 17. Décisions

### 17.1 Décisions validées par le propriétaire

| Code | Décision                                                                                                                                                                                                                       | Section          |
| ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------- |
| P1   | Powerbuilding disponible sans supprimer les objectifs existants                                                                                                                                                                | 2.3              |
| P2   | Liste cohérente de groupes : les 11 groupes conservés                                                                                                                                                                          | 4.1              |
| P3   | Épaules : un groupe affiché, trois portions suivies                                                                                                                                                                            | 4.5              |
| P4   | Deux priorités au maximum                                                                                                                                                                                                      | 5.1              |
| P5   | La priorité en début de séance                                                                                                                                                                                                 | 5.2              |
| P6   | Plus de séries ajoutées artificiellement                                                                                                                                                                                       | 5.3              |
| P7   | Progression fondée sur les performances réelles                                                                                                                                                                                | 9                |
| P8   | Anciens programmes conservés sur `physique-1`                                                                                                                                                                                  | 14               |
| P9   | Aucun changement Supabase pour P-0                                                                                                                                                                                             | 14               |
| P10  | Ordre des lots : PR #7, R-A, R-B, R-H1, P-1, P-J, P-2, P-3, P-4                                                                                                                                                                | 15.1             |
| M    | Pilier Entraînement : Musculation, Course à pied, HYROX ; « Physique » devient « Musculation »                                                                                                                                 | 1.1              |
| F    | L'ancien programme Force (SBD) devient l'approche Force ; identifiants et données historiques conservés                                                                                                                        | 1.2, 12          |
| A    | Trois approches (Powerbuilding, Hypertrophie, Force) pour tous les objectifs ; une seule ; changement = nouveau programme                                                                                                      | 2.3              |
| D    | Six dimensions indépendantes ; rang général jamais utilisé comme mesure de force ; expérience jamais comptée deux fois                                                                                                         | 2.1              |
| B    | Priorités proposées d'après objectifs et préférences, choisies par le membre ; deux au plus ; changées au début d'un bloc ; priorité du profil = suggestion à confirmer ; ordre dans `config.priorities`                       | 5                |
| C    | Six rangs ; niveau de force fondé sur les performances ; rang général fondé sur les évaluations ; questionnaire initial du débutant ; rang provisoire ; aucun seuil ni formule inventé ; aucune note pour un groupe non évalué | 3                |
| V    | Volume selon rang, performances, récupération et séances ; hausse dans la limite de la récupération ; jamais élevé pour tous                                                                                                   | 6                |
| R    | Récupération = temps et fatigue réelle ; RIR selon approche, rang et exercice ; échec facultatif, jamais obligatoire                                                                                                           | 8                |
| G    | Progression par performances, RIR et récupération ; réponses aux échecs répétés et à l'exercice impossible                                                                                                                     | 9                |
| O    | Durée selon le temps disponible ; priorités protégées ; nombre de séances recommandé, choix final au membre                                                                                                                    | 7.3, 7.5         |
| X    | Avant-bras ajoutés en complément ; portions distinguées quand c'est pertinent ; charge de départ proposée puis confirmée                                                                                                       | 4.3, 4.4, 9.5    |
| H    | Adaptations proposées, acceptées ou refusées, expliquées, toutes historisées ; format 4 si le format 3 ne suffit pas                                                                                                           | 10, 11           |
| Q-B5 | L'évaluation propose jusqu'à deux groupes les moins développés, parmi les seuls groupes suffisamment évalués ; jamais imposé ; faiblesse musculaire distincte d'une faiblesse sur un exercice ; règles de priorités inchangées | 5.1.1            |
| Q-L1 | Lot P-J dédié au format 4, entre P-1 et P-2 ; P-2 attend sa validation complète ; aucun écrasement silencieux ; règle de conflit analysée par scénarios                                                                        | 11.6, 11.8, 15.1 |
| P-1a | P-1 = moteur d'analyse seulement (volume, fréquence, analyse d'une période, note, rang général, suggestions) ; génération en P-2, progression en P-3                                                                           | 15.1             |
| P-1b | Évaluation complète = les 6 grands groupes évalués ; tous les groupes évalués comptent dans la moyenne                                                                                                                         | 3.2              |
| P-1c | Note arrondie au demi-point le plus proche, égalité vers le bas ; rang arrondi à l'entier inférieur ; Chad seulement à 6                                                                                                       | 3.2              |
| P-1d | Évaluation incomplète : note conservée et marquée, sans rang ni suggestion ; évaluation sans groupe refusée                                                                                                                    | 3.2              |
| P-1e | Dernière évaluation complète pour le rang et les suggestions ; sinon Bronze provisoire ; ordre d'enregistrement puis identifiant                                                                                               | 3.2              |
| P-1f | Égalités des suggestions : option B                                                                                                                                                                                            | 5.1.1            |
| P-1g | Période fournie par l'appelant ; fréquence = au moins une série principale, une fois par séance                                                                                                                                | 6.5              |
| P-1h | Avant-bras et corrections anatomiques reportés : bibliothèque et associations inchangées ; P-1 construit sur `main` après l'intégration de R-A ; écran d'évaluation et questionnaire initial dans P-2                          | 4.3, 4.4, 15.1   |

Remplacé par ces décisions : les noms « Hypertrophie pure » et « Force et esthétique équilibrées » ; « rang Physique = rang Force provisoire » ; « le rang combine expérience et performances » ; « Force (SBD) reste un programme distinct ».

### 17.2 Décisions techniques retenues (délégation du propriétaire)

| N°  | Décision                                                                                                                                                                     | Section    | Pourquoi                                                                      |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- | ----------------------------------------------------------------------------- |
| T1  | Clés `physique` et `sbd` conservées ; page `physique.html` inchangée                                                                                                         | 1.3        | Aucun risque pour le journal et la synchronisation (ancienne Q-M2)            |
| T2  | L'objectif oriente (volume, cardio, prudence), l'approche structure                                                                                                          | 2.2        | Toutes les combinaisons permises (ancienne Q-A4)                              |
| T3  | L'approche Force reprend les tables du programme Force ; le Powerbuilding en reprend le rôle « lourd »                                                                       | 2.3        | Valeurs déjà en production, aucune invention                                  |
| T4  | Règles de sécurité existantes prioritaires sur l'approche                                                                                                                    | 2.4        | Garde-fous existants (ancienne Q-A5)                                          |
| T5  | Note générale = moyenne des seuls groupes évalués, sur 10 ; rang général = moyenne arrondie à l'inférieur (méthode depuis validée : P-1b à P-1e)                             | 3.2        | Aucun seuil nouveau ; ne surestime jamais (ancienne Q-C1)                     |
| T6  | Note calculée enregistrée dans `overall` : R-A inchangé                                                                                                                      | 3.2        | Compatibilité                                                                 |
| T7  | Débutant = ni évaluation suffisante ni record ; questionnaire initial = données réelles (évaluation, records, maîtrise technique)                                            | 3.3        | Pas de formule, pas de double comptage (anciennes Q-C2, Q-C5)                 |
| T8  | Rang provisoire = Bronze, remplacé au début du bloc suivant                                                                                                                  | 3.4        | Le plus prudent (ancienne Q-C3)                                               |
| T9  | Rang général → volume, groupes par séance, RIR hors SBD ; niveau de force → SBD                                                                                              | 3.5        | Dimensions indépendantes (ancienne Q-C4)                                      |
| T10 | Correspondance des 8 priorités du profil                                                                                                                                     | 4.2        | Libellés identiques (ancienne D1)                                             |
| T11 | Portions suivies : épaules seulement                                                                                                                                         | 4.4        | Seul cas où une règle en dépend (ancienne Q-X1)                               |
| T12 | Les objectifs ne suggèrent aucun muscle                                                                                                                                      | 5.1        | Aucun objectif ne nomme de muscle (ancienne Q-B4)                             |
| T13 | Place des priorités selon l'approche                                                                                                                                         | 5.2        | Ancienne Q-B6                                                                 |
| T14 | Changement de priorités = adaptation `priorities` ; `config.priorities` garde le choix initial                                                                               | 5.4        | Pas de modification de `config` dans R-A (ancienne Q-B2)                      |
| T15 | Grands groupes et compléments ; aucun grand groupe absent                                                                                                                    | 7.2        | Règle du propriétaire tenable                                                 |
| T16 | Calcul du nombre de séances conseillé                                                                                                                                        | 7.3        | Aucune valeur nouvelle (ancienne Q-O1)                                        |
| T17 | Budget de séries et ordre de réduction                                                                                                                                       | 7.5        | Protège priorités et compléments                                              |
| T18 | Échec jamais prescrit ; déconseillé sur le SBD lourd ; RIR 0 = signal de fatigue                                                                                             | 8.4        | Ancienne Q-I1                                                                 |
| T19 | Hausses proposées en une question de début de séance                                                                                                                         | 9.4        | Décision H sans multiplier les questions (ancienne Q-H1)                      |
| T20 | Charge de départ : historique du même exercice, % du 1RM enregistré pour le SBD, sinon rien                                                                                  | 9.5        | Données réelles, tables existantes (anciennes Q-P1, D14)                      |
| T21 | Propositions calculées, réponses seules enregistrées                                                                                                                         | 10.3       | Pas de données inutiles, calcul identique sur deux appareils                  |
| T22 | Format 4 : liste `adaptations` immuable, fusion par entrée entière, conflit montré au membre avec valeur la moins exigeante en attendant ; adaptation dépassée non appliquée | 11.2, 11.6 | Le format 3 ne suffit pas (ancienne Q-H2) ; aucune réponse effacée en silence |
| T26 | Suggestions de l'évaluation : dernière évaluation suffisante, égalités non départagées, avant-bras exclus sans exercice, évaluation avant profil                             | 5.1.1      | Application de Q-B5 sans critère inventé                                      |
| T27 | Migration, fusion et restauration idempotentes ; version corrective qui garde toujours `adaptations`                                                                         | 11.4, 11.7 | Retour arrière sans perte                                                     |
| T23 | R-A publié en format 3 sans le rouvrir ; format 4 dans un lot dédié                                                                                                          | 11.8       | R-A reste figé                                                                |
| T24 | Programmes `sbd` existants inchangés jusqu'à leur fin ; plus de nouveau `sbd` ; objectif daté `sbd` rattaché à l'approche Force                                              | 12         | Fusion sans casser l'existant (ancienne Q-M1, décision F)                     |
| T25 | Pas d'objectif daté ni de semaine de test en Powerbuilding                                                                                                                   | 12.3       | Finalité mixte                                                                |

### 17.3 Propositions restant à chiffrer

Aucune n'est validée.

| Valeur                                                                                         | Section | Ancienne décision |
| ---------------------------------------------------------------------------------------------- | ------- | ----------------- |
| Plages de répétitions et de séries des trois approches (hors tables Force)                     | 2.3     | Q-A2              |
| Séries du SBD pour un profil prudent (6 à 8 proposées)                                         | 2.4     | —                 |
| Liste des exercices d'avant-bras et nouvelle empreinte de la bibliothèque (reportée après P-1) | 4.3     | D2                |
| Corrections anatomiques de l'audit, à examiner une par une (reportées après P-1)               | 4.4     | D3                |
| Seuil de 4 séances pour la règle des portions latérale et postérieure                          | 4.5     | D4                |
| Volume et fréquence d'une priorité (haut de fourchette, 2 séances dès 3)                       | 5.3     | D5                |
| Fourchettes de volume par rang et plafonds                                                     | 6.2     | D6                |
| Ampleur d'une hausse de volume (1 à 2 séries)                                                  | 6.3     | D6                |
| Grands groupes et compléments par séance selon le rang                                         | 7.2     | D7                |
| Environ 10 séries effectives au plus par groupe et par séance                                  | 7.2     | D8                |
| Durées d'une série et de l'échauffement (budget de séries)                                     | 7.5     | D13               |
| Délais de récupération (48 h, 72 h, 24 h)                                                      | 8.1     | D9                |
| Seuils de fatigue (effort 9 ou 10, deux séances de suite)                                      | 8.2     | D9                |
| Table de RIR hors tables Force                                                                 | 8.3     | D10               |
| Pas de charge de la double progression                                                         | 9.2     | D11               |
| Seuils des cas de fatigue, d'échecs répétés et d'exercice impossible ; baisse de 7,5 % pour V2 | 9.6     | D12               |
| Rang de force à partir duquel l'approche Force passe aux tables « expert »                     | 12.1    | —                 |

La couverture minimale de l'évaluation est validée (décision P-1b) : il reste 17 valeurs, toutes pour des lots postérieurs à P-1. Aucune n'est nécessaire à P-1.

À traiter dans P-2 (dossier P-2) : écran d'évaluation et questionnaire initial ; refus d'enregistrer une évaluation sans groupe, et décision sur un `normalizeAssessment` plus strict ; choix des exercices de V2 sans `profile.experience` (aujourd'hui lu par `pick` pour son filtre de niveau), sans changer le comportement de `physique-1`.

Sort des quatorze anciennes décisions : D1 résolue (T10) ; D14 résolue (décision X et T20) ; D2 à D13 restent ci-dessus, avec leurs exigences intégrées dans leur section (fourchettes non obligatoires, fatigue réelle, RIR selon approche et rang, compléments protégés, utilité des avant-bras vérifiée, une mauvaise séance n'est pas une régression).

### 17.4 Questions ouvertes

**Aucune question fonctionnelle ouverte.** Q-B5 et Q-L1 sont validées (17.1). Restent seulement les valeurs à chiffrer de 17.3, qui ne sont pas des questions de conception.

Questions résolues : Q-M1 (décision F, T24), Q-M2 (T1), Q-A2 (T3 et 17.3), Q-A4 (T2), Q-A5 (T4), Q-B2 (T14), Q-B4 (T12), Q-B6 (T13), Q-C1 (T5), Q-C2 (T7), Q-C3 (T8), Q-C4 (T9), Q-C5 (T7), Q-O1 (T16), Q-I1 (T18), Q-H1 (T19), Q-H2 (T22, T23), Q-P1 (T20), Q-X1 (T11).

### 17.5 Contradictions résolues

| Contradiction                                                      | Résolution                                                          |
| ------------------------------------------------------------------ | ------------------------------------------------------------------- |
| Programme Force (SBD) et approche Force en concurrence             | Décision F ; transition en section 12 (T24)                         |
| Nom « Musculation » et clé `physique`                              | Nom affiché seulement ; clé conservée (T1)                          |
| Historique des adaptations absent du format 3                      | Format 4 (T22, T23)                                                 |
| Note générale obligatoire dans R-A, alors qu'elle devient calculée | Note calculée enregistrée dans `overall` (T6)                       |
| Priorités modifiables sans modification de `config` dans R-A       | Adaptation `priorities` (T14)                                       |
| `physique-1` baisse la charge d'office, V2 doit la proposer        | Les deux coexistent selon `config.engine` ; `physique-1` inchangé   |
| Expérience comptée deux fois                                       | V2 ne lit pas `profile.experience` (T7, T9)                         |
| Niveau déclaré « débutant / expert » du programme Force            | Remplacé par le niveau de force pour les nouveaux programmes (12.1) |
| Recommandation du nombre de séances dans un formulaire partagé     | Musculation seulement (7.3)                                         |
| Avant-bras en priorité sans exercice                               | Non proposés avant la validation de leur liste (4.3)                |
| « La première réponse gagne » efface une décision en silence       | Conflit montré au membre (11.6, T22)                                |
| Fusion par `id` des listes existantes perdrait une réponse         | Fusion par entrée entière pour `adaptations` (11.6)                 |

### 17.6 Risques techniques

| Risque                                                          | Mesure                                                                                            |
| --------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| Un programme `sbd` ou `physique-1` change de plan sans raison   | Empreintes relevées avant P-2 (14.2)                                                              |
| Un ancien onglet efface la liste `adaptations`                  | Format 4, refus de réécriture côté site et côté base, `restoreLog` (11.5)                         |
| Deux appareils répondent différemment à la même proposition     | Les deux réponses gardées, valeur la moins exigeante en attendant, choix demandé au membre (11.6) |
| Un conflit reste sans réponse longtemps                         | Programme maintenu sur la valeur la moins exigeante ; question reposée à chaque ouverture         |
| Deux baisses appliquées sur les mêmes séances                   | Adaptation dépassée non appliquée (S4)                                                            |
| Une version corrective ignore `adaptations` et la perd          | Interdit : toute version continue de lire et fusionner la liste (11.7)                            |
| Suggestion tirée d'une évaluation ancienne ou partielle         | Dernière évaluation suffisante seulement, date affichée, confirmation exigée (5.1.1)              |
| Le journal grossit avec les adaptations                         | Entrées courtes, proposition non enregistrée sans réponse ; à surveiller                          |
| Retour arrière impossible après le format 4                     | Version corrective seulement (11.7)                                                               |
| Vingt fichiers lisent `sbd`                                     | Les programmes `sbd` existants restent lus ; tests existants conservés (12.4)                     |
| Le formulaire de rythme partagé change pour d'autres programmes | Recommandation limitée à la Musculation, avec tests (7.3)                                         |
| Trop de questions au membre                                     | Une seule question de hausses par séance ; propositions regroupées au début d'un bloc (9.4, 6.3)  |
| Note générale calculée sur peu de groupes                       | Couverture affichée et minimale (3.2)                                                             |
| Sources citées de mémoire                                       | Relecture avant tout texte destiné aux membres                                                    |
