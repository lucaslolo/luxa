# K-6 : page « Mes classements », Force et Course

**État au 22 décembre 2026 : écrite et testée, pas encore en ligne.** Les tables et la fonction de calcul sont installées en production. La mise en ligne demande encore les étapes 2, 3, 6 et 7 de K-9 ([plan](../k2/implementation-plan.md)) et un accord distinct du propriétaire.

Conception : [K-2, interface](../k2/user-interface.md). Maquettes approuvées par le propriétaire le 22 décembre 2026.

## Fichiers

| Fichier                                                           | Rôle                                                                                    |
| ----------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| [classements.html](../../../../../classements.html)               | Page réservée aux membres, vitrine pour le visiteur, absente de `sitemap.xml`           |
| [ranking-view.js](../../../../../js/ranking-view.js)              | Lit la copie de l'appareil et appelle le moteur ; noms, textes, badges et barres        |
| [ranking-form.js](../../../../../js/ranking-form.js)              | Fenêtres : ajouter, corriger, relire, retirer, partir des records, catégorie, distances |
| [ranking-page.js](../../../../../js/ranking-page.js)              | Écrans, messages et annonces ; aucune globale                                           |
| [style.css](../../../../../css/style.css), « Mes classements »    | Styles `.ranking-*`                                                                     |
| [ranking-page.spec.js](../../../../../tests/ranking-page.spec.js) | 40 tests de la page                                                                     |

Un lien « Classements » est ajouté au menu du membre sur toutes les pages, entre « Dashboard » et « Historique ».

## Écrans

| Ancre                  | Écran                                                                                           |
| ---------------------- | ----------------------------------------------------------------------------------------------- |
| aucune, `#classements` | Première visite sans catégorie choisie, sinon vue d'ensemble                                    |
| `#force`, `#course`    | Détail : épreuves, prochain seuil, performances gardées et raison de celles qui ne comptent pas |
| `#hyrox`               | Explication : pas encore de seuils (la saisie arrive au lot K-7)                                |
| `#historique`          | Étapes calculées par le serveur, jamais l'aperçu                                                |
| `#seuils`              | Tableau des six seuils, modifiable pour comparer, conditions et sources                         |

## Règles à garder

- **Aucun calcul de rang dans la page.** Tout vient de `ranking-engine.js`, qui renvoie des clés ; leurs textes sont dans `ranking-view.js`.
- **Quatre présentations :** définitif, indicatif, tendance, en attente. Un badge plein exige une version officielle, des seuils confirmés et un calcul du serveur. Les seuils sont `candidate` : aucun badge plein aujourd'hui. Seuls les tests en déclarent d'officiels.
- **Le dernier rang vient de `RANKS`.** Rien n'est écrit pour « Chad » en particulier, sauf son nom et les textes « de Bronze à Chad » (page et vitrine). Un septième rang demande des seuils validés par le propriétaire dans une nouvelle version du référentiel.
- **Un geste, un enregistrement.** La performance, le suivi de la version et la confirmation partent ensemble par `LuxaRankingStore.add`.
- **Rien n'est coché ni deviné.** L'âge vient de la date de naissance, sinon du profil si la date est aujourd'hui. Le poids vient de la pesée du jour, sinon du profil si la date est aujourd'hui. Une valeur tapée n'est jamais remplacée.
- **Aucun écran de première visite avant la première lecture du compte** : un membre qui change d'appareil croirait ses classements perdus.
- **Même ordre partout :** Force SBD, Course, HYROX (choix du propriétaire, 22 décembre 2026). Il vient de `RANKED` et `DISCIPLINES` dans `ranking-view.js`. Les maquettes montrent encore la Course en premier.

## Écarts avec la conception et les maquettes

- **Répétitions.** Un champ est ajouté : la base et le moteur les gardent avec chaque charge.
- **Lieu de la course.** Quatre réponses (route, piste, tapis, autre) au lieu d'une question fermée. La question sur la descente disparaît sur piste et sur tapis.
- **Âge.** Calculé avec la date de naissance quand le profil en a une. K-2 est plus ancien que ce champ.
- **HYROX.** Ni onglets ni « temps gardés » : la saisie est le lot K-7.
- **Temps longs.** `data-duration-hours="24"` allonge la liste des heures de `duration-picker.js`. Les autres pages gardent 9 heures.

## Modifications des autres fichiers

- `account.js` : `getState().validationFailed` dit si la dernière demande de calcul a échoué, pour afficher « Validation impossible pour l'instant ».
- `ranking-store.js` : `discard(id)` retire aussi une ligne effacée depuis un autre appareil.
- `compte.html` et `account-page.js` : « tes classements » dans le texte de « Effacer mes données en ligne ».
- `ranking-portability.unit.mjs` : seuls `classements.html` et les trois scripts de la page peuvent utiliser le moteur.

## À faire dans les lots suivants

- **K-7 :** saisie des huit stations HYROX.
- **K-8 :** « Niveaux d'entraînement » à la place de « Mes rangs » sur les autres pages.
- **K-9 :** numéro de version du site, page de confidentialité, mise en ligne.

## Lancer les tests

```
npx playwright test tests/ranking-page.spec.js
```

## Non vérifié

- **Firefox et Safari :** les tests existent, mais n'ont tourné que dans Chromium et Chrome mobile.
- **Projet Supabase hébergé :** essayé dans Chromium seulement, le 22 décembre 2026, avec un compte de test supprimé ensuite : squat validé, même rang sur un ordinateur et un téléphone, effacement depuis la page Compte.
- **Lecteur d'écran réel :** seuls l'audit axe-core, le clavier et les annonces ont été contrôlés.
