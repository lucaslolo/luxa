# Préparation du lot B — rapport de la mission de nuit (16 décembre 2026)

Écrit pour : le propriétaire de LUXA FIT, avant de décider du lancement du lot B.

**Ce qui a été fait cette nuit :** lecture du code, sondage du moteur avec des données limites, un patch du moteur et ses tests préparés dans une copie à part, et ce rapport. **Rien n'a été commité, poussé, appliqué ni déployé, et Supabase n'a pas été consulté.**

Fichiers de ce dossier (non suivis par Git) :

- `rapport.md` : ce rapport.
- [`audit-anatomique.md`](audit-anatomique.md) : les 73 exercices, un par un.
- [`patch-moteur-robustesse.patch`](patch-moteur-robustesse.patch) : correctif du moteur et 14 nouveaux tests, **non appliqué**.

Convention : **[vérifié]** = constaté dans le code ou par un test exécuté cette nuit ; **[hypothèse]** = raisonnement non vérifié ; **[repère]** = règle de programmation, pas une donnée mesurée.

---

## 1. État réel du dépôt

- **Branche locale :** `lot-6-physique`, identique à `origin/lot-6-physique` (`d6accaf`). **[vérifié]**
- **Commits du lot A :**
  - `81f0ee2` : fondations du moteur ;
  - `d6accaf` : CI sur les branches `lot-*`.
- **`main` :** `4759b5a`, inchangée. **[vérifié]**
- **Fichiers non suivis :**
  - `docs/superpowers/specs/2026-12-14-historique-sportif/` (proposition Supabase du lot 5) ;
  - `docs/superpowers/specs/2026-12-16-physique-lot-b/` (ce dossier).
- **Code du dépôt :** aucun fichier modifié cette nuit. `npm run lint` et `npm run test:unit` (25 sur 25) passent sur la branche telle quelle. **[vérifié]**
- **Tests :** aucune suite Playwright relancée, puisque rien n'a changé. Le dernier résultat reste celui de la CI `49668655530` : 3 143 réussis, 37 ignorés, 0 échec.

## 2. État de la branche

**Lot A : validé techniquement, sous une réserve.** Le moteur a une anomalie réelle de faible gravité et plusieurs entrées invalides qu'il compte au lieu de les signaler (§ 5). Rien de cela ne touche les membres aujourd'hui : aucune page ne charge le moteur. Le correctif est prêt (§ 5.3).

## 3 et 4. Audit anatomique et corrections

Détail : [`audit-anatomique.md`](audit-anatomique.md).

| Avis                                     | Nombre |
| ---------------------------------------- | ------ |
| Correct                                  | 50     |
| À revoir (choix défendables, à trancher) | 10     |
| Correction recommandée                   | 5      |
| Variante nécessitant une distinction     | 8      |

**Corrections recommandées :**

1. Hip thrust : retirer les ischio-jambiers.
2. Pont fessier : retirer les ischio-jambiers.
3. Pull-over : pectoraux et dos en principal, triceps en secondaire.
4. Squeeze press : ajouter les deltoïdes antérieurs en secondaire.
5. Bird dog : abdominaux en secondaire seulement. Cela demande de changer la règle « au moins un muscle principal ».

**Les trois choix « à revoir » les plus lourds :**

- les fessiers en principal dans les squats ;
- les ischio-jambiers en secondaire dans le soulevé de terre ;
- la façon de compter les isométries (chaise, planche) et les abductions.

**Limite structurelle :** adducteurs, lombaires, trapèzes, avant-bras et fléchisseurs de hanche ne sont pas suivis. Les lombaires comptent pour la fatigue (soulevé de terre, rowing barre, squat) : le lot B doit en tenir compte par une règle de fatigue, pas par le volume.

**Pas de patch pour l'anatomie :** chaque correction change les volumes calculés. C'est une décision de programmation, pas une correction technique.

## 5 et 6. Audit du moteur (`js/physique-engine.js`) et problèmes des calculs

### 5.1 Ce qui est juste **[vérifié]**

- **Comptage :** 1 par série pour un muscle principal, 0,5 pour un secondaire. Il est centralisé et vérifié par les 25 tests.
- **Rattachement des clés :** le volume prévu et le volume réalisé passent par la même fonction (`resolve`).
- **Propriétés :** déterministe, sans mutation, résultats gelés, insensible à l'ordre des propriétés et des séances.
- **Accessoires de Force :** les 80 noms de la bibliothèque donnent 80 clés `acc-<nom>` distinctes, et les 13 accessoires de Force sont tous reconnus.
- **Performance :** 22 ms pour 5 000 séances de 8 exercices, ce qui est négligeable.

### 5.2 Problèmes trouvés (sonde : `nuit/probe.mjs`, 31 cas)

| #   | Gravité       | Problème                                                                                  | Exemple constaté                                                                                                                                                                                                                       |
| --- | ------------- | ----------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| M1  | Moyenne       | Les noms hérités d'`Object` passent pour des exercices connus                             | `resolve("constructor")` renvoie une fonction ; une clé `constructor` est comptée « sans muscle » au lieu d'être signalée comme inconnue                                                                                               |
| M2  | Moyenne       | Un volume prévu invalide est compté comme s'il était juste                                | séries `-3` → 0 silencieux ; `2.5` → 2,5 ; `"3"` → 3 ; `true` → 1 ; `1e9` → un milliard                                                                                                                                                |
| M3  | Moyenne       | Même défaut sur les données du journal                                                    | `target.sets: "3"` → 3 ; `2.5` → 2,5 ; `actual.reps: "5"` → séance comptée                                                                                                                                                             |
| M4  | Moyenne       | Une date impossible est acceptée                                                          | `from: "2026-02-31"` est lu comme le 3 mars                                                                                                                                                                                            |
| M5  | Moyenne       | Une période invalide élargit le calcul sans prévenir                                      | `from: "n'importe quoi"` → tout le journal est compté ; `from` après `to` → résultat vide sans erreur                                                                                                                                  |
| M6  | Faible        | Une séance présente deux fois est comptée deux fois                                       | possible seulement si le journal est abîmé : la synchronisation les réunit par identifiant                                                                                                                                             |
| M7  | Faible        | Les séances écartées ne sont pas signalées                                                | une date invalide ou une séance sans exercices disparaît du calcul sans trace                                                                                                                                                          |
| M8  | **À décider** | Volume prévu et volume réalisé ne mesurent pas la même chose pour le gainage et la chaise | Physique enregistre la planche, le dead bug et la chaise contre le mur en **cases à cocher, sans séries**. Le volume réalisé des abdominaux reste donc toujours à 0, alors que le volume prévu compte 6 séries (référence de l'audit). |
| M9  | À décider     | Unilatéral : « 3 × 8 / jambe » compte 3 séries                                            | convention la plus répandue ; à confirmer et documenter                                                                                                                                                                                |

M1 à M7 sont corrigés par le patch. M8 et M9 sont des décisions (§ 15).

Comportements **déjà corrects**, fixés par des tests du patch :

- plusieurs séances le même jour ;
- plusieurs programmes dans un même journal ;
- ordre des propriétés sans effet ;
- volume réalisé égal au volume prévu quand tout est réussi.

### 5.3 Patch préparé, non appliqué

[`patch-moteur-robustesse.patch`](patch-moteur-robustesse.patch) :

- **`resolve`** : `Object.hasOwn` pour les alias et la table des muscles (M1).
- **Séries** : un nombre de séries valide est un **entier de 0 à 50**, comme les bornes du journal. Sinon l'exercice n'est pas compté et apparaît dans `invalid: [{ key, reason }]` (M2, M3).
- **`setsDone`** : renvoie `null` pour une donnée mal formée (réussite non booléenne, répétitions ou séries cochées invalides).
- **Dates** : une date impossible est refusée. `from` ou `to` invalide, ou `from` après `to`, lève une `RangeError` : c'est une erreur du code appelant, pas une donnée de membre (M4, M5).
- **Doublons** : une séance déjà vue (même `id`) est comptée une fois. Les séances écartées sont comptées dans `ignored` (M6, M7).
- **Robustesse** : les dates sont reconnues même si elles viennent d'un autre contexte JavaScript.

**Vérifications sur la copie :**

- 39 tests sur 39 réussis : les 25 actuels, sans modification, et 14 nouveaux.
- **Contre le moteur actuel, 8 des 14 nouveaux tests échouent**, ce qui prouve qu'ils détectent les anomalies.
- ESLint et Prettier réussis.
- `git apply --check` réussi.

**Effet sur l'API :** deux champs s'ajoutent aux résultats (`invalid`, et `ignored` pour le journal), et une période invalide lève maintenant une erreur. Aucune page ne l'utilise encore : sans risque.

Application, après ton accord : `git apply docs/superpowers/specs/2026-12-16-physique-lot-b/patch-moteur-robustesse.patch`.

## 7. Correspondances Force, HYROX et Hybride

### 7.1 Clés réellement enregistrées dans le journal **[vérifié dans le code]**

| Programme      | Clé                                                                                                    | Exercice                                                                                   | Reconnue aujourd'hui           |
| -------------- | ------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------ | ------------------------------ |
| Physique       | identifiant de la bibliothèque (`bench`, `db-row`…)                                                    | lui-même                                                                                   | oui                            |
| Force          | `squat`, `bench`, `deadlift` (aussi sans 1RM et avec les variantes pause ou tempo du même mouvement)   | back-squat, bench, deadlift                                                                | oui                            |
| Force          | `acc-<nom de l'exercice>`, y compris le nom d'un remplaçant choisi par `pick`                          | par le nom exact                                                                           | oui (13 sur 13)                |
| Force          | `<mouvement>-variante` : mouvement remplacé (genoux, dos, matériel), et aussi le test de 5 répétitions | **remplaçant inconnu par la clé** ; son nom exact est le début du libellé                  | non : signalée                 |
| HYROX          | `squat`, `bench`, `deadlift`                                                                           | idem Force                                                                                 | oui                            |
| HYROX          | `<mouvement>-variante`                                                                                 | même cas que Force ; sans remplaçant, le libellé vaut « Squat », qui n'est pas un exercice | non : signalée                 |
| HYROX          | `bulgarian`                                                                                            | fente bulgare                                                                              | oui                            |
| HYROX          | `step-ups` (« Step-ups lestés »)                                                                       | **pas** la « Montée sur marche basse » de la bibliothèque : marche plus haute et chargée   | non : signalée, volontairement |
| HYROX, Hybride | `station-*`, `hyrox-*`, `hybrid-*`, courses                                                            | stations, tours, cases à cocher                                                            | ignorées (pas des séries)      |

### 7.2 Risques réels

- **Deux noms pour un même exercice :** `squat` (Force, HYROX, Hybride) et `back-squat` (Physique) mènent bien au même exercice, comme `bench` et `deadlift`. Pas de double comptage. **[vérifié]**
- **Renommer un exercice casse l'historique de Force :** la clé `acc-<nom>` est recalculée à partir du nom actuel. Un exercice renommé ferait perdre le rattachement des anciennes séances. Aucun nom n'a changé depuis la création de la bibliothèque (`git log`). **[vérifié]**
- **Variantes :** elles ne sont jamais comptées aujourd'hui, et ne sont pas devinées.

### 7.3 Architecture proposée : une table de correspondance centrale et figée

Dans `js/physique-engine.js`, une seule table `ALIASES`, écrite en clair et gelée :

1. **Identifiants de la bibliothèque :** reconnaissance exacte.
2. **Alias explicites :** `squat` → `back-squat`, plus les 80 clés `acc-<nom>` **écrites en toutes lettres**, et non recalculées. Un renommage ajoute une ligne sans retirer l'ancienne.
   - Un test vérifie que chaque nom actuel a son alias.
   - Un autre vérifie qu'aucun alias ne pointe vers un exercice disparu.
3. **Libellé, en lecture seule, pour l'historique des `-variante` :** le texte avant le premier « · » doit être **exactement** le nom d'un exercice de la bibliothèque, sans approximation. Le résultat indique la source (`libellé`), pour rester traçable.
   - Recommandé, mais à valider : c'est une lecture du texte affiché.
4. **Tout le reste est inconnu et signalé.** Aucun muscle n'est inventé.

**À plus long terme (format 3) :** enregistrer l'identifiant de l'exercice (`exercise: "leg-press"`) dans chaque exercice du journal. Physique le ferait dès le lot B ; Force, HYROX et Hybride plus tard, dans un lot séparé, puisque ce lot ne doit pas les modifier.

**Exercices personnalisés :** aucun programme ne permet aujourd'hui de saisir un exercice libre. **[vérifié : aucun champ de ce type dans `session-tracker.js`]**. Le cas viendra avec le choix des exercices préférés du lot B, qui restera dans la bibliothèque.

## 8. Variantes libres

**Comportement voulu et état actuel :**

| Étape                           | État                                                         |
| ------------------------------- | ------------------------------------------------------------ |
| 1. Reconnaissance exacte        | fait                                                         |
| 2. Alias explicites             | fait pour `squat` ; les `acc-` sont recalculés (§ 7.3)       |
| 3. Variantes inconnues ignorées | fait                                                         |
| 4. Signalement                  | fait dans `unknown` ; le patch ajoute `invalid` et `ignored` |
| 5. Aucun muscle inventé         | fait                                                         |
| 6. Correction manuelle future   | à concevoir                                                  |

**Conserver les avertissements sans toucher au journal :** les avertissements sont **recalculés** à chaque lecture, sans être stockés. Le journal reste la seule source.

**Corrections manuelles (lot D, pas avant) :** une petite table `exerciseMap` dans les réglages du membre, par exemple `{ "squat-variante|<plan>": "leg-press" }`. Elle ne serait jamais écrite automatiquement, et toujours affichée comme « attribué par toi ». Elle demande un champ du journal, donc le format 3 ou suivant.

## 9. Format 3 et persistance

### 9.1 Comment le journal est protégé aujourd'hui **[vérifié dans le code]**

| Acteur                                           | Lit un journal de format 3                                                                     | Écrit                                                                                                        |
| ------------------------------------------------ | ---------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| Onglet resté sur le lot 5 (format 2)             | `writeState` refuse (« recharge la page ») ; `account.js` refuse un compte au format supérieur | **rien**                                                                                                     |
| Onglet resté sur le lot 4 ou avant (sans marque) | réécrit le journal sans marque et sans les champs inconnus                                     | refusé par le déclencheur côté serveur ; sur l'appareil, réparé par `restoreLog` depuis la copie de sécurité |
| Déclencheur `training_log_keep_format`           | accepte une marque égale ou supérieure : 2 → 3 accepté, 3 → 2 refusé                           | —                                                                                                            |
| RLS                                              | une ligne par membre, politiques « propriétaire uniquement » ; inchangé                        | —                                                                                                            |

### 9.2 Les pièges trouvés

1. **`normalizeActive` supprime tout champ inconnu d'un programme validé.** Les préférences Physique doivent donc être normalisées **dans `training-log.js`**, chargé par toutes les pages, et non dans le moteur. Sinon le Dashboard ou l'accueil, en réécrivant le journal, les effaceraient. **[vérifié]**
2. **Limite de 16 réglages, appliquée sans prévenir** (`normalizeSettings` garde les 16 premiers dans l'ordre d'insertion). **[vérifié]**
   - Physique en utilise jusqu'à 13 : 6 du profil, 3 du rythme, `rank`, puis `nextRank`, `rankFrom` et `rankKept`.
   - **Hybride en utilise déjà 16** (division, gender, rank, perDay, rhythm, sessions, rest, mode, adaptedFrom, adaptedHyrox, adaptedVdot, adaptedOn, keptAt, nextRank, rankFrom, rankKept). Tout réglage ajouté à Hybride serait perdu sans message.
   - Ce problème existait avant le lot 6 (§ 13, R7).
   - Conséquence pour Physique : approche, phase, priorités et exercices préférés ou exclus doivent aller dans un **objet séparé** (`prefs`), pas dans les réglages.
3. **`restoreLog` ne reprend aujourd'hui que `progress`, `rpe`, `measures` et `startedAt`.** Il faut l'étendre à `prefs` et au futur `exercise` des exercices.
4. **Retour arrière du code :** si l'on redéployait le lot A (format 2) après que des membres ont écrit en format 3, leur site refuserait toute écriture (« recharge la page »), en boucle. Un retour arrière après le format 3 doit donc publier une version qui **connaît** le format 3 : marque à 3 et `prefs` conservé tel quel. **Point critique de la procédure.**
5. **Deux appareils modifient les préférences en même temps :** `mergeLog` fusionne les programmes un par un (`mergeKeys`), donc la dernière écriture gagne pour tout le programme Physique. C'est acceptable pour des préférences, mais à documenter. **[hypothèse : à confirmer par un test de `sync.spec.js`]**

### 9.3 Schéma proposé (journal, aucune migration Supabase)

```text
programs.physique = {
  since, settings (inchangés, ≤ 16), agenda, light, reviewed, progress,   // existant
  prefs: {                       // nouveau, normalisé par training-log.js
    engine: 2,                   // version du générateur
    from: 3,                     // index du premier bloc généré par le moteur
    approach: "powerbuilding" | "bodybuilding" | "maintien",
    phase: "masse" | "seche" | "maintien",
    priorities: { sideDelts: 2, calves: 1 },   // 1 = élevée, 2 = très élevée ; absent = normale
    prefer: ["incline-db"],      // identifiants de la bibliothèque, ≤ 12
    avoid: ["barbell-row"],      // ≤ 12
    recovery: "faible" | "normale" | "bonne"
  }
}
items[].exercise = "leg-press"   // facultatif, identifiant de la bibliothèque (Physique d'abord)
```

### 9.4 Plan de migration, réversible

1. **Aucune réécriture des données existantes.** Un journal de format 2 est lu tel quel. La marque passe à 3 à la première écriture du site à jour, comme 0 → 2 au lot 5.
2. **Bloc en cours intact :**
   - l'identifiant `bloc-<départ>-<index>` vient de `starts.physique`, qui ne change pas ;
   - le moteur ne s'applique qu'à partir de `prefs.from` = index du **bloc suivant** ;
   - un nouveau programme validé avec le lot B commence avec `from: 0`.
3. **Séances validées intactes :** une séance enregistrée est corrigée à partir de ses propres exercices, jamais de ceux du programme actuel. C'est déjà le cas. **[vérifié dans le code du lot 5]**
4. **Avant la mise en ligne :** export des lignes `training_log` par le propriétaire (Table Editor → Export, ou `select` dans le SQL Editor).
   - Au 15 décembre : 2 comptes, aucune séance ni aucun programme Physique. Valeurs lues ce jour-là, **non relues cette nuit**.
5. **Retour arrière :**
   - publier le lot A avec `FORMAT = 3` et une lecture de `prefs` qui le conserve, sans l'utiliser ;
   - ne jamais publier un code de format 2 ;
   - le déclencheur continue d'empêcher toute rétrogradation côté serveur.
6. **Tests obligatoires :**
   - `old-tab.spec.js` : journal format 3 avec `prefs` et `exercise`, réécrit par un onglet sans marque, puis restauré ;
   - **le vrai code du lot 5**, servi depuis `git show 4759b5a:js/…`, refuse d'écrire un journal de format 3 ;
   - deux appareils.

## 10. Architecture du lot B

### 10.1 Principes

- `js/physique-engine.js` garde tous les calculs, sans affichage ni écriture. `physique-program.js` affiche et enregistre.
- **`pick` n'est pas modifié**, puisque Force, HYROX et Hybride en dépendent. Le moteur fait sa propre sélection à partir de `LIBRARY`, `blockedBy` et des préférences.
- **Déterminisme :** même profil, mêmes préférences et même bloc donnent la même semaine, condition pour que les séances validées restent cohérentes.

### 10.2 Profil musculaire (calculé, jamais stocké)

- **Calculé avec le journal :**
  - volume prévu et réalisé par muscle et par semaine ;
  - séries directes et indirectes ;
  - fréquence, c'est-à-dire le nombre de jours où le muscle reçoit au moins 2 séries.
- **Venant des préférences :** priorités déclarées.
- **Ce qui n'existe pas :** un « muscle faible mesuré ». Le système ne mesure qu'un **muscle peu travaillé**, par le volume, et, au lot C, un **exercice qui stagne**, par les charges. Il ne doit jamais présenter l'un comme une faiblesse. Une priorité déclarée reste prioritaire même si son volume est déjà élevé : le volume monte alors moins, mais le muscle passe en tête de séance.

### 10.3 Cibles de volume **[repère]**

Les seuils ci-dessous sont des **repères de programmation tirés de la littérature**. Je ne les ai pas revérifiés cette nuit, faute de recherche en ligne. Ils sont à relire avant publication :

- Plus de séries donne plus d'hypertrophie, avec des gains décroissants (méta-analyse de Schoenfeld et al., 2017 ; Pelland et al., 2024, qui trouve aussi qu'un comptage à 0,5 pour le travail indirect prédit bien les résultats).
- Le maintien demande beaucoup moins de volume si l'intensité est gardée (Bickel et al., 2011).
- À volume égal, travailler un muscle deux fois par semaine ou plus donne au moins autant que le faire une fois.

Proposition de départ, en séries totales (direct + 0,5 × indirect) par muscle et par semaine :

| Niveau        | Bodybuilding | Powerbuilding | Maintien |
| ------------- | ------------ | ------------- | -------- |
| Débutant      | 8–12         | 6–10          | 4–6      |
| Intermédiaire | 10–16        | 8–14          | 4–8      |
| Avancé        | 12–20        | 10–16         | 6–10     |

Corrections proposées, toutes des heuristiques :

- **Priorité élevée :** +2 séries directes. **Très élevée :** +4. Plafond : haut de la fourchette.
- **Sèche :** même volume, effort maintenu.
- **Récupération faible :** −20 %.
- Les mollets, les abdominaux et les deltoïdes latéraux ont des fourchettes réduites hors priorité.

### 10.4 Génération des séances

1. **Répartition** selon l'approche et le nombre de séances (2 à 6) :
   - Maintien : corps entier, 2 à 3 séances ;
   - Bodybuilding : haut/bas, ou poussée/tirage/jambes ;
   - Powerbuilding : une séance par grand mouvement, plus des rappels.
2. **Grands mouvements d'abord en Powerbuilding.** Ton exemple (lundi soulevé de terre, mardi squat) met deux séances très lourdes pour le bas du dos **deux jours de suite**. Je propose de les séparer d'au moins 48 h quand les jours le permettent, et de le signaler sinon. Ce n'est pas une interdiction : décision § 15.
3. **Choix des exercices :**
   - exclus et restrictions d'abord ;
   - puis préférés ;
   - puis l'ordre de la bibliothèque.

   Sans hasard.

4. **Équilibrage du volume :**
   - ajouter des séries aux muscles sous leur fourchette, priorités d'abord, en comptant l'indirect ;
   - ne jamais dépasser une fourchette par effet indirect sans le signaler ;
   - rappels du vendredi et du samedi réservés aux priorités.
5. **Explications** générées en même temps, pour chaque écart à la répartition par défaut.

### 10.5 Adaptation du volume (lot C, à prévoir dès maintenant)

- **Hausse :** au plus +1 à +2 séries par muscle et par bloc, seulement si les séances sont réussies, l'effort est sous la cible et il n'y a pas de douleur.
- **Baisse :** si 2 séances ratées sur les 3 dernières ou un effort de 9 ou plus, on garde le volume ou on propose un allègement.
- **Toujours une proposition, jamais automatique**, comme au lot 5 pour Force.
- **Absence de données :** jamais une pénalité.

### 10.6 Interface (proposition, rien n'est construit)

- **Sur la page Physique :**
  - « Mes muscles cette semaine » : une barre horizontale par muscle, volume prévu et fait sur la fourchette cible, en gris et en lime ;
  - les priorités, marquées d'un point ;
  - au plus 3 alertes compréhensibles, par exemple « Deltoïdes latéraux : 4 séries sur 10 à 14 visées » ;
  - un lien « Pourquoi ? » pour chaque changement.
- **Au Dashboard (lot D) :** historique hebdomadaire, sur 8 semaines, des muscles prioritaires seulement.
- **Sobriété :** pas de radar ni de graphique décoratif. Mobile d'abord : 12 lignes lisibles à 320 px.

## 11. Base de données

**Le lot B n'a besoin d'aucune nouvelle table ni colonne.** Les préférences vivent dans le journal (`training_log.data`, une ligne par membre, RLS « propriétaire uniquement », déclencheur de format), et le volume se calcule.

| Besoin                                                  | Où                                                                                             | Migration                       |
| ------------------------------------------------------- | ---------------------------------------------------------------------------------------------- | ------------------------------- |
| Préférences Physique                                    | `training_log.data.programs.physique.prefs`                                                    | aucune                          |
| Identifiant d'exercice par série                        | `training_log.data.sessions[].items[].exercise`                                                | aucune                          |
| Volume, profil musculaire                               | calculé à la lecture                                                                           | aucune                          |
| Historique sur plusieurs années, analyses entre membres | proposition en trois tables du lot 5 (`docs/superpowers/specs/2026-12-14-historique-sportif/`) | à décider plus tard, séparément |

**Taille du journal [hypothèse] :** environ 600 octets par séance, soit environ 160 ko par an à 5 séances par semaine. Une ligne JSON reste raisonnable pendant plusieurs années, mais toute la ligne est réenvoyée à chaque modification. C'est un argument pour la proposition en trois tables, pas un blocage du lot B.

**Sauvegarde :** export de `training_log` avant la mise en ligne du format 3, par le propriétaire.

**Aucune politique, droit ni déclencheur à modifier.**

**Supabase :** non consulté cette nuit. Les chiffres de production datent de la lecture du 15 décembre.

## 12. Stratégie de tests

**Tests unitaires (`node:test`, quelques secondes, l'essentiel du lot B) :**

- attribution musculaire :
  - les corrections décidées ;
  - toutes les clés `acc-` figées ;
  - un alias vers un exercice disparu, refusé ;
- volume : patch de robustesse ; cohérence entre prévu et réalisé ;
- correspondances :
  - libellé exact accepté ;
  - libellé approché refusé (« Squat » seul, majuscules, espaces) ;
- cibles : chaque combinaison de niveau, approche, phase, récupération et priorité reste dans ses bornes ;
- générateur :
  - 2 à 6 séances × 3 approches × 3 matériels × restrictions ;
  - déterminisme ;
  - exclusions respectées ;
  - aucun muscle au-dessus du plafond sans avertissement ;
  - comparaison avec la référence de l'audit ;
- `normalizePrefs` : valeurs abîmées, inconnues, trop longues ; `restoreLog` avec `prefs`.

**Intégration et régression (Playwright, peu de tests et bien ciblés) :**

- **Physique :**
  - questionnaire ;
  - validation ;
  - bloc en cours inchangé jusqu'à sa fin ;
  - bloc suivant généré par le moteur ;
  - séance validée inchangée après un changement de préférences.
- **Force, HYROX et Hybride :** séances identiques avant et après, comparées au code de `main` sur les mêmes données.
- **Journal :**
  - ancien onglet (format 0) ;
  - vrai code du lot 5 face à un journal de format 3 ;
  - deux appareils qui modifient `prefs`.
- **Supabase :** faux SDK uniquement, en mode `member` et avec une table absente. **Jamais la vraie base.**

**Durée de la CI :** 3 143 tests en 45,9 min sur un seul worker, soit environ 0,9 s par test. Chaque test Playwright ajouté coûte environ 4,4 s, parce qu'il tourne dans les 5 projets. 100 nouveaux cas ajouteraient environ 7 min, soit 54 min sur une limite de 60. Ce serait trop juste.

- **Recommandé :** une **matrice GitHub d'un job par projet**, lancés en parallèle, environ 10 à 12 min chacun. Aucun test supprimé, résultats plus lisibles par navigateur. Cela modifie `.github/workflows/playwright.yml` : il faut ton accord.
- **Alternative :** 2 workers en CI. La limite de mémoire concerne ta machine, pas les serveurs GitHub. **[hypothèse : à mesurer]**
- **Dans tous les cas :** tester les calculs en unitaire, et réserver Playwright à ce que voit le membre.

## 13. Risques techniques

| #   | Risque                                                                       | Gravité               | Parade                                                                                                |
| --- | ---------------------------------------------------------------------------- | --------------------- | ----------------------------------------------------------------------------------------------------- |
| R1  | Préférences effacées par une page qui ne les connaît pas                     | Élevée                | Normaliser `prefs` dans `training-log.js` ; test sur chaque page qui écrit le journal                 |
| R2  | Retour arrière vers un code de format 2 qui bloque tous les membres          | Élevée                | Procédure § 9.4 : tout retour arrière garde `FORMAT = 3`                                              |
| R3  | Séances d'un bloc en cours qui changent                                      | Élevée                | `prefs.from` = bloc suivant ; test Playwright dédié                                                   |
| R4  | Force, HYROX ou Hybride modifiés par un changement de bibliothèque           | Élevée                | Empreinte de `pick` (existante) ; aucun exercice ajouté à la bibliothèque sans décision               |
| R5  | Volume qui dépasse une fourchette par effet indirect                         | Moyenne               | Avertissement, plafond et test de toutes les combinaisons                                             |
| R6  | CI au-delà de 60 min                                                         | Moyenne               | Matrice par projet (§ 12)                                                                             |
| R7  | **Hybride à 16 réglages sur 16** : un réglage de plus est perdu sans message | Moyenne (préexistant) | Signalé, non corrigé. Ajouter un test, ou passer ces réglages dans un objet séparé, dans un lot dédié |
| R8  | Deux appareils modifient les préférences en même temps                       | Faible                | La dernière écriture gagne ; documenté et testé                                                       |
| R9  | Présenter une estimation comme une mesure                                    | Moyenne               | Libellés « repère » et « estimé » obligatoires ; jamais « tu es faible en… »                          |
| R10 | Données de santé (douleurs, limitations) dans les explications               | Faible                | Les explications restent dans la page, rien n'est envoyé ailleurs ; `textContent` uniquement          |

## 14. Découpage du lot B et 16. Complexité

| Sous-lot                      | Objectif                                                                                                                              | Fichiers                                                                                | Dépend de         | Tests                                                                       | Critère d'acceptation                                                                                      | Complexité                                                 |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- | ----------------- | --------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| **B0** Robustesse et anatomie | Appliquer le patch et les corrections anatomiques validées ; alias `acc-` figés ; reconnaissance exacte des libellés (si validée)     | `physique-engine.js`, `exercise-library.js` (table des muscles seulement), `tests/unit` | décisions D1 à D4 | unitaires                                                                   | 39 tests et plus ; empreinte de `pick` inchangée ; référence de l'audit recalculée et expliquée            | Faible (½ journée)                                         |
| **B1** Format 3               | `FORMAT` et `LOG_FORMAT` à 3 ; `prefs` normalisé et conservé ; `restoreLog` étendu ; `exercise` facultatif                            | `training-log.js`, `account.js`, `old-tab.spec.js`, `sync.spec.js`                      | B0                | unitaires et Playwright (ancien onglet, vrai code du lot 5, deux appareils) | aucune préférence perdue dans aucun scénario ; journal de format 2 lu sans réécriture                      | **Élevée (1,5 jour)** : touche la conservation des données |
| **B2** Cibles de volume       | `targets(profil, prefs)`                                                                                                              | `physique-engine.js`                                                                    | B0                | unitaires (toutes les combinaisons)                                         | fourchettes bornées, explicables, documentées dans le README                                               | Moyenne (½ à 1 jour)                                       |
| **B3** Générateur             | répartitions de 2 à 6 séances ; sélection ; équilibrage ; explications                                                                | `physique-engine.js`                                                                    | B2                | unitaires (déterminisme, exclusions, plafonds, comparaison avec l'audit)    | déséquilibre de l'audit corrigé (deltoïdes latéraux et mollets dans leur fourchette) ; aucune page touchée | **Élevée (2 jours)**                                       |
| **B4** Intégration Physique   | questionnaire (approche, phase, priorités, préférés et exclus, récupération) ; moteur au bloc suivant ; « Mes muscles cette semaine » | `physique-program.js`, `physique.html`, `css/style.css`, specs                          | B1, B3            | Playwright (5 navigateurs), mobile 320 px                                   | bloc en cours inchangé ; nouveau bloc conforme ; séances validées intactes ; accessible                    | **Élevée (2 jours)**                                       |
| **B5** Explications           | « Pourquoi ? » pour chaque changement                                                                                                 | `physique-program.js`                                                                   | B4                | Playwright                                                                  | chaque écart a une phrase avec ses données                                                                 | Faible (½ journée)                                         |

**Ordre recommandé :** B0, puis B1, puis B2, puis B3, puis B4, puis B5. B1 peut avancer en parallèle de B2 et B3, qui ne touchent pas aux données.

**Validation :** chaque sous-lot fait l'objet d'un commit, d'une CI verte sur `lot-6-physique` et de ton accord avant le suivant. Les lots C (progression et effort par exercice) et D (suivi et Dashboard) viennent ensuite, comme prévu.

## 15. Décisions qui te reviennent

| #   | Décision                                                                                                                       | Ma recommandation                                                                              |
| --- | ------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------- |
| D1  | Appliquer le patch de robustesse du moteur                                                                                     | Oui                                                                                            |
| D2  | Les 5 corrections anatomiques recommandées                                                                                     | Oui pour les 4 premières ; bird dog plus tard, avec la règle de test                           |
| D3  | Les 10 points « à revoir », surtout les fessiers dans les squats et les ischio-jambiers dans le soulevé de terre               | Fessiers en principal dans les squats ; ischio-jambiers en secondaire dans le soulevé de terre |
| D4  | Gainage et chaise contre le mur : les compter en séries (Physique les enregistrerait alors en séries), ou les sortir du volume | Les sortir du volume musculaire et les montrer à part (« gainage : fait ou non »)              |
| D5  | Unilatéral : une série par jambe compte une série                                                                              | Oui                                                                                            |
| D6  | Reconnaître les `-variante` par le nom exact du libellé                                                                        | Oui, marqué « d'après le libellé »                                                             |
| D7  | Schéma `prefs` du format 3 (§ 9.3) et `exercise` par exercice                                                                  | Oui                                                                                            |
| D8  | Fourchettes de volume du § 10.3 comme point de départ                                                                          | Oui, avec mention « repère » à l'écran                                                         |
| D9  | Soulevé de terre et squat lourds pas deux jours de suite en Powerbuilding                                                      | Proposer, signaler, ne pas imposer                                                             |
| D10 | Matrice CI par navigateur                                                                                                      | Oui, avant B4                                                                                  |
| D11 | Hybride à 16 réglages : lot correctif séparé                                                                                   | Oui, hors du lot B                                                                             |
| D12 | Relecture des repères par un entraîneur diplômé avant la vente                                                                 | Oui                                                                                            |

## Tableau de priorités

| Priorité | Problème                                                 | Risque                                         | Solution                                              | Lot        |
| -------- | -------------------------------------------------------- | ---------------------------------------------- | ----------------------------------------------------- | ---------- |
| P0       | Préférences effacées par une page qui ne les connaît pas | perte de données                               | `prefs` normalisé dans `training-log.js` et tests     | B1         |
| P0       | Retour arrière vers le format 2 après le format 3        | site bloqué pour tous les membres              | procédure de retour arrière avec `FORMAT = 3`         | B1         |
| P0       | Bloc en cours modifié par le nouveau moteur              | séances incohérentes                           | `prefs.from` = bloc suivant                           | B1, B4     |
| P1       | `resolve` accepte les noms hérités d'`Object` (M1)       | exercice inconnu non signalé                   | `Object.hasOwn` (patch)                               | B0         |
| P1       | Données invalides comptées (M2 à M5)                     | volumes faux mais plausibles                   | validation stricte, `invalid` et `RangeError` (patch) | B0         |
| P1       | Prévu et réalisé incohérents pour le gainage (M8)        | abdominaux toujours « en retard »              | décision D4                                           | B0         |
| P1       | 5 annotations anatomiques contestables                   | cibles faussées                                | décisions D2 et D3                                    | B0         |
| P1       | Clés `acc-` recalculées à partir des noms                | historique perdu en cas de renommage           | alias figés et testés                                 | B0         |
| P1       | CI proche de 60 min                                      | CI coupée                                      | matrice par navigateur                                | avant B4   |
| P2       | Hybride à 16 réglages sur 16                             | réglage perdu sans message                     | lot correctif séparé                                  | hors lot B |
| P2       | Doublons et séances écartées non signalés (M6, M7)       | comptes faussés si le journal est abîmé        | `ignored` (patch)                                     | B0         |
| P2       | Variantes jamais comptées                                | volume sous-estimé pour les profils restreints | libellé exact, puis `exercise`                        | B0, B1     |
| P3       | Groupes non suivis (lombaires, adducteurs)               | fatigue sous-estimée                           | règle de fatigue au lot C                             | C          |

## Recommandation

- **Lot A :** validé, avec une **correction recommandée avant de bâtir dessus** : le patch de robustesse. Il est petit, testé, et n'affecte aucun membre, puisque le moteur n'est chargé nulle part.
- **Lot B :** **pas encore prêt à démarrer.** L'architecture et le plan sont prêts. Il manque tes décisions D1 à D8, dont dépendent les cibles et le format 3.
- **Points bloquants :**
  1. corrections anatomiques (D2, D3) ;
  2. gainage et isométries (D4) ;
  3. schéma `prefs` du format 3 (D7).
- **Première étape recommandée :** le sous-lot **B0**, dès tes réponses à D1 à D6. Il est sans risque pour les données et rend le moteur fiable avant le générateur. Le format 3 (B1) vient juste après, avec ses tests d'anciens onglets, avant toute interface.
