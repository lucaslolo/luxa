# Programme Nutrition — conception

Date : 2026-12-09. Statut : à valider par le propriétaire.

## Intention

Un membre connecté doit pouvoir recevoir un **plan alimentaire personnel** sur la page `nutrition.html`, comme il reçoit déjà un programme d'entraînement. Il choisit son objectif (prise de masse, sèche ou maintien) et son poids cible. Le site calcule ses calories et ses macros, puis lui propose chaque jour **un menu de 4 repas** sous forme de cartes : photo du plat, ingrédients en grammes ajustés à sa cible, protéines / glucides / lipides et kcal. Les plats proposés respectent ses **allergies, intolérances et son régime**, déclarés dans le Dashboard. Ses **pesées** permettent d'ajuster les calories s'il ne progresse pas vers son objectif.

Pourquoi : la nutrition est l'un des piliers du parcours de l'auteur. Le membre doit l'avoir dans son propre univers, avec le même fonctionnement que les cinq autres programmes : valider, suivre, s'adapter.

## Objectifs

- Mise en route identique aux autres programmes : questionnaire, puis « Valider mon programme Nutrition », bandeau « Abandonner le programme » et checklist tant que rien n'est validé.
- Calories et macros calculées depuis le profil, sans aucune valeur par défaut.
- Menu du jour de 4 repas, qui tourne d'un jour à l'autre, avec un bouton « Changer ce plat ».
- Filtrage strict des plats selon les allergènes et le régime.
- Pesées datées sur la page Nutrition, avec un historique et une courbe, puis un ajustement automatique des calories.
- Données synchronisées avec le compte et effacées de l'appareil à la déconnexion.
- Carte « Nutrition » sur l'accueil membre.

## Non-objectifs

- Pas de suivi de ce que le membre a réellement mangé (aucun journal alimentaire).
- Pas de liste de courses, pas de recettes pas à pas (les ingrédients et les grammes suffisent).
- Pas de base d'aliments externe ni d'API : les plats sont écrits à la main dans le site.
- Les photos ne sont pas fournies par le développement : **le propriétaire les ajoute lui-même**.
- La page reste privée : un visiteur ne voit jamais de plan, seulement l'univers de l'auteur.

## Anti-objectifs (échec même si « ça marche »)

- Proposer un plat qui contient un allergène coché, ou de la viande à un végétarien. Mieux vaut un repas vide avec une explication.
- Descendre sous un seuil calorique dangereux en sèche.
- Afficher la moindre donnée de l'auteur à un membre, ou une donnée du membre à un visiteur.
- Envoyer le poids ou les allergies ailleurs que dans Supabase (ce sont des données de santé).

## Contraintes

Elles viennent de `CLAUDE.md` et restent toutes en vigueur :

- Site statique, scripts classiques en IIFE, globales gelées, sans dépendance d'exécution.
- `textContent` / `createElement` uniquement.
- Lectures dans un `try/catch` et passage par une fonction `normalize…`.
- Nouvelle clé localStorage = sync dans `account.js` + ajout à `KEYS` (effacement à la déconnexion) + nouvelle migration (RLS propriétaire, `GRANT` explicites, rien pour `anon`).
- Aucune migration exécutée par le développement : le **propriétaire** l'exécute. Tant qu'elle ne l'est pas, tout marche sur l'appareil et un `console.warn` le signale (même mécanisme que `training_goals`).
- Interface en français, accessible (labels, `aria-live`), vérifiée en mobile (≈ 375 px) et desktop.
- Pas de `prettier --write` sur `*.html`, `css/`, `js/`.

## Approches envisagées

1. **Tout dans l'existant.** Pesées dans le journal d'entraînement, allergies en nouvelles colonnes de `profiles`. Il faut tout de même une migration, et les pesées se mélangent aux séances.
2. **Un espace « nutrition » à part (retenu par le propriétaire).** Nouvelle clé `luxa-fit-nutrition-v1` et nouvelle table JSON `nutrition` pour les allergies, le régime, les pesées et les plats changés. La validation du programme réutilise `LuxaTrainingLog.activate("nutrition", …)` et donc le bandeau, la checklist et la carte de l'accueil membre. Coût : une migration.
3. **Aucune migration.** Tout dans le bloc « objectifs ». Rejeté : des données de santé rangées au mauvais endroit, source de bugs.

## Ce que le propriétaire a décidé

- Objectif au choix : prise de masse, sèche ou maintien, avec un poids cible.
- Menu **de la journée** (4 repas), et non un catalogue libre.
- Cartes : photo, ingrédients, protéines / glucides / lipides, kcal.
- Photos ajoutées par le propriétaire.
- Allergies et intolérances déclarées **dans le Dashboard**. Le programme ne propose que les plats autorisés.
- Pesées dans un bloc « Ma pesée de la semaine » sur la page Nutrition, avec historique et courbe.
- Stockage : approche 2.

## Conception

### Données

**`luxa-fit-nutrition-v1`** (module `js/nutrition-data.js`, globale `window.LuxaNutrition`, gelée) :

```json
{
  "allergens": ["lait", "fruits-a-coque"],
  "diet": "aucun | sans-porc | vegetarien",
  "allergiesConfirmed": "2026-12-09",
  "weighIns": [{ "date": "2026-12-09", "kg": 72.4 }],
  "swaps": { "2026-12-10:dejeuner": "bowl-saumon-riz" }
}
```

- `allergens` : sous-ensemble des 14 allergènes réglementaires : `gluten`, `crustaces`, `oeufs`, `poisson`, `arachides`, `soja`, `lait`, `fruits-a-coque`, `celeri`, `moutarde`, `sesame`, `sulfites`, `lupin`, `mollusques`. Libellés en français.
- `allergiesConfirmed` : date à laquelle le membre a enregistré ce bloc, même vide (« Aucune allergie »). Cela distingue « aucune allergie » de « pas encore répondu ».
- `weighIns` : une pesée par date au plus (une nouvelle pesée le même jour remplace l'ancienne). Poids entre 30 et 300 kg, au dixième. Triées par date et limitées aux 104 dernières.
- `swaps` : plats changés par date et par repas. Les entrées de plus de 14 jours sont purgées à l'écriture.
- `normalize` écarte toute valeur invalide (allergène inconnu, date mal formée, plat inexistant…).
- Événement `luxafit:nutritionchange` à chaque écriture.

**Réglages du programme validé** : `LuxaTrainingLog.activate("nutrition", { mode, targetKg })`, avec `mode` ∈ `masse | seche | maintien`. `"nutrition"` rejoint `PROGRAMS` dans `training-log.js`. Aucune séance n'est jamais enregistrée pour ce programme ; `struggle` et `sessionVerdict` ne s'y appliquent pas.

**Supabase** : migration `supabase/migrations/20261209000000_nutrition.sql`, table `public.nutrition (user_id uuid primary key references auth.users on delete cascade, data jsonb not null check object, updated_at timestamptz)`. Elle reçoit le trigger `set_updated_at`, le RLS, 4 politiques « propriétaire uniquement » pour `authenticated` et des `GRANT` explicites, sur le modèle de `20261207000000_goals_training_log.sql`. Dans `account.js` : `KEYS.nutrition`, `EXTRA_TABLES.nutrition = "nutrition"`, et pull / push / événement comme `goals` et `log`. Une table absente ne doit couper que la sync nutrition : son indicateur de disponibilité est **propre à cette table** (aujourd'hui `extrasAvailable` est commun aux deux tables), avec un `console.warn` qui nomme la migration.

### Dashboard : bloc « Mon alimentation »

Il se place dans la section `#profil`, sous le profil d'entraînement, avec `data-requires-account="dashboard"`. Il contient :

- un `fieldset` « Allergies et intolérances » avec les 14 cases ;
- un choix « Régime » (Aucun / Sans porc / Végétarien) ;
- un bouton « Enregistrer » et un statut `aria-live`.

Une phrase rappelle que le site filtre selon ces réponses, mais qu'il faut toujours vérifier les étiquettes de ses ingrédients.

### Page Nutrition

**Visiteur** : le contenu actuel de l'auteur reste tel quel. On y ajoute la structure commune des pages programmes : une section « Le programme » avec 3 cartes (Pour qui / Ce que tu reçois / Comment il s'adapte), puis `#programme` avec la vitrine d'inscription.

**Membre** : l'encart « Ton espace est ailleurs » disparaît de cette page, qui devient un vrai programme. Elle affiche :

- un hero membre « Ton programme Nutrition. » avec le lien « Mon Dashboard » ;
- `#programme`, qui contient :
  1. **Checklist** (`[data-program-checklist]`) tant que rien n'est validé : profil complet (sexe, âge, taille, poids, séances par semaine), « Mon alimentation » enregistrée (`allergiesConfirmed`), avec un lien vers le Dashboard.
  2. **Questionnaire** (`[data-program-questionnaire]`) : objectif (radio), poids cible (kg, au dixième). Cohérence imposée : en prise de masse, la cible doit dépasser le poids actuel ; en sèche, elle doit lui être inférieure ; en maintien, la cible est le poids actuel (champ prérempli, non modifiable). Bouton « Valider mon programme Nutrition ».
  3. Après validation, **bandeau** `[data-program-lock]` (« Abandonner le programme »), puis :
     - **Ma cible du jour** : kcal, protéines, glucides et lipides en grammes, avec le poids pris en compte et la date estimée d'atteinte de la cible.
     - **Menu du jour** : un sélecteur de jour (aujourd'hui et les 6 jours suivants) puis 4 cartes (Petit-déjeuner, Déjeuner, Collation, Dîner). Chaque carte montre la photo, le nom, les ingrédients en grammes, P / G / L, les kcal et le bouton « Changer ce plat ». En bas : le total du jour face à la cible.
     - **Ma pesée de la semaine** : un champ poids (kg), « Enregistrer ma pesée », l'historique (les 8 dernières) et une courbe SVG du poids face à la cible.
     - **Ajustement** : un statut `aria-live` qui annonce un ajustement (« Tes calories passent à 2 350 kcal : ta perte de poids a ralenti. ») ou l'atteinte de la cible.
- le récit visiteur reste `data-visitor-only`, et « Ton suivi » reste visible côté membre.

**Menu** : le lien « Nutrition » est ajouté au menu membre (`data-requires-account="menu" data-no-teaser`), entre Hybride et Dashboard, ainsi qu'à la colonne « Mes programmes » du pied de page.

**Accueil membre** : une carte « Nutrition » affiche « Semaine N », les kcal du jour et la dernière pesée (ou « — »), avec le lien « Voir mon menu du jour » → `nutrition.html#programme`. « Nutrition » s'ajoute aussi à « Choisis ton programme ».

### Calculs (`js/nutrition-program.js`, fonctions pures testables)

- **Poids pris en compte** : la dernière pesée s'il y en a une, sinon le poids du profil.
- **Métabolisme de base** (Mifflin-St Jeor) :
  - homme : 10 × kg + 6,25 × cm − 5 × âge + 5 ;
  - femme : même formule, avec − 161 au lieu de + 5 ;
  - « Non précisé » : moyenne des deux.
- **Dépense** : métabolisme × facteur selon les séances par semaine du profil (2 → 1,375 ; 3 → 1,45 ; 4 → 1,55 ; 5 → 1,65 ; 6 → 1,725).
- **Cible de base** : maintien × 1,00 ; prise de masse × 1,10 ; sèche × 0,80.
- **Plancher** : jamais sous le métabolisme de base, ni sous 1 500 kcal (homme) / 1 200 kcal (femme) / 1 350 kcal (non précisé).
- **Protéines** : 2,0 g/kg en prise de masse, 2,2 g/kg en sèche, 1,8 g/kg en maintien.
- **Lipides** : 25 % des kcal, avec au moins 0,8 g/kg.
- **Glucides** : le reste (4 kcal/g pour protéines et glucides, 9 kcal/g pour les lipides).
- Arrondi : kcal à la dizaine, grammes à l'unité.
- **Date estimée** : prise de masse +0,35 %/semaine ; sèche −0,7 %/semaine ; maintien sans date.
- **Ajustement** : calculé depuis les pesées seules, sans état stocké. On compare la moyenne des pesées des 7 derniers jours à celle de la fenêtre de 7 jours qui finit 14 jours plus tôt. Il n'y a rien à évaluer tant qu'il n'existe pas de pesée dans chacune des deux fenêtres.
  - En sèche : moins de 0,25 %/semaine → −150 kcal ; plus de 1 %/semaine → +100 kcal.
  - En prise de masse : moins de 0,1 %/semaine → +150 kcal ; plus de 0,5 %/semaine → −100 kcal.
  - L'ajustement se cumule par pas de 14 jours depuis la validation, borné à ±20 % de la cible de base. Le plancher s'applique toujours.
  - En maintien : écart de plus de 1 kg à la cible → ±100 kcal.
- **Algorithme exact de l'ajustement** (choix du développeur, à appliquer tel quel) :
  - Les points de contrôle sont `B_k = date de validation + 14 × k jours` (k ≥ 1, `B_k` ≤ aujourd'hui).
  - À chaque point, on compare la moyenne des pesées de `[B_k − 6, B_k]` à celle de `[B_k − 20, B_k − 14]`, et on en tire une évolution en %/semaine (écart divisé par 2 semaines).
  - Si l'une des deux fenêtres est vide, le pas vaut 0.
  - Les pas s'additionnent dans l'ordre. Après chaque pas, le cumul est borné à ±20 % de la cible de base.
  - Résultat : une fonction pure (pesées, réglages, date de validation, aujourd'hui) → cumul. Il est stable au cours d'une même période de 14 jours.
  - Le plancher s'applique toujours en dernier, y compris après un « +100 / −150 ». **Le plancher gagne toujours.**
  - Exemple pour les tests (sèche, validation le 1er janvier, pesées de 80,0 kg les 1er, 8, 15, 22 et 29 janvier, sans aucune baisse) : au 15 janvier, cumul −150 ; au 29 janvier, −300.
- **Date estimée** : « — » en maintien ou si la cible est déjà atteinte ; dans ce dernier cas, le message « Cible atteinte » s'affiche.
- **Repas mis à l'échelle hors bornes** (facteur limité à 0,5 ou 2,5) : aucun autre repas ne compense. Le total du jour montre l'écart. Les tests vérifient le total à ±10 % de la cible, sauf dans un cas construit exprès.
- **Abandon du programme** : seule l'entrée `programs.nutrition` du journal disparaît. Les allergies, le régime, les pesées et les plats changés restent. Une nouvelle validation repart de sa propre date pour les points de contrôle (les anciennes pesées peuvent nourrir la première fenêtre).
- **Données « Mon alimentation »** : indépendantes de la validation, puisque la checklist en a besoin avant. Un plat changé (`swaps`) devenu incompatible après un changement d'allergies est ignoré à l'affichage.
- **Synchronisation** : le bloc entier suit la règle « le plus récent gagne », comme `goals` et `log`, sans fusion des pesées. C'est assumé : un membre pèse rarement sur deux appareils le même jour.
- **« Semaine N »** sur l'accueil membre : calculée depuis `since`, comme les autres programmes.
- **Cible atteinte** (dernière pesée au niveau de la cible, ou au-delà, dans le sens de l'objectif) : un message propose de passer en maintien. Le site ne bascule jamais tout seul.

### Bibliothèque de plats (`js/meal-library.js`, `window.LuxaMeals`)

- `FOODS` : aliments avec leurs macros pour 100 g (P, G, L, kcal), ou pour 1 unité (œuf…), d'après des valeurs de référence type table Ciqual.
- `DISHES` : chaque plat a :
  - `id` (slug), `name` et `meal` (`petit-dejeuner | dejeuner | collation | diner`) ;
  - `ingredients` `[{ food, grams | units, role: "proteine" | "glucide" | "fixe" }]` ;
  - `allergens` (liste explicite, relue à la main) ;
  - `diet` (`vegetarien` si sans viande ni poisson ; `porc: true` s'il en contient) ;
  - `photo` : `assets/plats/<id>.webp`.
- Les macros d'un plat sont toujours **calculées** depuis `FOODS`, jamais recopiées à la main.
- Volume (choix du développeur) : au moins **8 plats par repas**, dont au moins 3 végétariens et 3 sans lait ni gluten. Il y en a donc au moins 32. Le propriétaire pourra en ajouter.
- Une vérification automatique (test) contrôle que chaque plat référence des aliments existants et que ses allergènes couvrent ceux de ses aliments : chaque aliment de `FOODS` porte aussi ses allergènes, et le plat doit au minimum les reprendre.

### Menu du jour

- **Répartition des kcal** : petit-déjeuner 25 %, déjeuner 35 %, collation 10 %, dîner 30 %. Même répartition pour les protéines.
- **Plats candidats** : pour un repas donné, les plats compatibles (aucun allergène coché, régime respecté), triés par `id`.
- **Plat du jour** : `candidats[(numéroDuJour + décalageDuRepas) % n]`, où `numéroDuJour` compte les jours depuis la date de validation. Un plat changé (`swaps`) remplace ce choix.
- **« Changer ce plat »** passe au candidat suivant pour cette date et ce repas, et l'enregistre dans `swaps`.
- **Mise à l'échelle** : les ingrédients `fixe` (légumes, épices, huile de cuisson) gardent leur grammage. Les ingrédients `proteine` sont multipliés par un même facteur pour atteindre la part de protéines du repas, puis les ingrédients `glucide` le sont pour atteindre la part de kcal. Chaque facteur reste entre 0,5 et 2,5. Les grammes sont arrondis à 5 g et les unités à l'entier (minimum 1). Les macros affichées sont recalculées après arrondi.
- **Aucun candidat** : la carte l'explique (« Aucun plat compatible avec tes allergies pour ce repas ») avec un lien vers « Mon alimentation » au Dashboard. Le total du jour l'indique aussi.

### Photos

- Chemin fixe : `assets/plats/<id>.webp`, déjà publié par la liste blanche `.assetsignore` (`assets/`).
- Le dossier est créé avec un `README` non publié qui liste les fichiers attendus. Ce n'est pas nécessaire si `.assetsignore` couvre déjà le cas ; à vérifier par le développeur.
- Tant que la photo manque, un emplacement neutre (fond sombre et nom du plat) la remplace. Le `<img>` est masqué sur `error`, sans erreur console (une 404 d'image n'émet pas de `console.error` JS, mais les tests doivent le confirmer).
- `alt` = nom du plat.

## Laissé au développeur

- Le découpage exact des fonctions dans `nutrition-program.js`.
- Le style des cartes, dans la lignée des cartes de séances.
- Le dessin de la courbe (SVG à la main, sans bibliothèque).
- Le contenu exact des 32 plats, à relire par le propriétaire.
- Les textes secondaires, dans le ton du site.

## Tests attendus (Playwright, `tests/nutrition.spec.js`, `supabaseMode: "member"`)

- Checklist tant que le profil ou « Mon alimentation » manque. Validation impossible avec une cible incohérente.
- Valeurs calculées connues pour un profil donné (kcal et macros), y compris le plancher en sèche.
- Un allergène coché fait disparaître tous les plats qui le contiennent. En végétarien, aucun plat avec viande ou poisson.
- « Changer ce plat » change le plat, et le choix survit au rechargement.
- Une pesée enregistrée apparaît dans l'historique. Une série de pesées qui stagne en sèche baisse les kcal et l'annonce.
- La déconnexion efface `luxa-fit-nutrition-v1`. La sync (faux SDK) envoie bien les données vers la table `nutrition`.
- Un visiteur ne voit aucun plan. Un membre ne voit plus l'encart « Ton espace est ailleurs » sur cette page.
- Mise en page mobile sans débordement (`realFonts`).

## Documentation

- `CLAUDE.md` : nouvelle clé, nouvelle table, `LuxaNutrition`, `LuxaMeals`, `nutrition.spec.js`, et passage de 5 à 6 programmes là où c'est pertinent.
- `README.md` : règles de calcul.
- `eslint.config.js` : nouvelles globales.
