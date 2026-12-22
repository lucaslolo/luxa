# Classements LUXA FIT — utiliser le moteur (lot K-3)

Pour la personne qui branchera le moteur (lots K-4 et suivants). Conception : [K-2](../k2/calculation-engine.md). Contrôles effectués : [rapport de validation](rapport-validation.md).

**État actuel :** aucune page ne charge le moteur, aucun résultat n'est enregistré, aucun rang n'est définitif. Les deux référentiels sont candidats.

## 1. Fichiers

| Fichier                                   | Contenu                                                                                             |
| ----------------------------------------- | --------------------------------------------------------------------------------------------------- |
| `js/ranking-reference.js`                 | `LuxaRankingReference` : seuils `running-1` et `strength-1`, statuts, états datés, alertes, limites |
| `js/ranking-engine.js`                    | `LuxaRankingEngine` : tous les calculs. Un seul moteur, pour le navigateur et le serveur            |
| `tests/unit/ranking-reference.unit.mjs`   | Référentiels comparés aux documents K-0 et K-1, empreintes                                          |
| `tests/unit/ranking-engine.unit.mjs`      | Seuils, niveaux, statuts, contrôle, alertes                                                         |
| `tests/unit/ranking-standing.unit.mjs`    | Global, catégories, versions, étapes, HYROX                                                         |
| `tests/unit/ranking-portability.unit.mjs` | Résultats identiques partout, aucun accès à la page, au réseau ou à l'heure                         |
| `limites.md`, `limites.mjs` (ce dossier)  | Records et limites des performances impossibles : valeurs, sources, calcul                          |
| `tests/ranking-engine.spec.js`            | Même empreinte dans chaque navigateur                                                               |
| `tests/unit/legacy-ranks.unit.mjs`        | Anciens niveaux d'entraînement inchangés                                                            |

Le référentiel se charge **avant** le moteur.

## 2. Charger le moteur

Navigateur, scripts classiques :

```html
<script src="js/ranking-reference.js"></script>
<script src="js/ranking-engine.js"></script>
```

Le premier lot qui lira ces globales dans une page devra les ajouter à `globals` dans `eslint.config.js`.

Serveur (Deno, Edge Function) ou Node : importer pour l'effet, puis lire `globalThis`.

```js
import "../../../js/ranking-reference.js";
import "../../../js/ranking-engine.js";

const Engine = globalThis.LuxaRankingEngine;
```

Le moteur ne lit ni l'heure, ni le stockage, ni le réseau, ni la page. Il ne modifie jamais les objets reçus. Il renvoie des clés (`too-young`), jamais de texte à afficher.

## 3. Format des faits

Les faits ont la forme des lignes prévues en base ([K-2](../k2/database.md)) : `{ performances, choices }`.

```js
const facts = {
  performances: [
    {
      id: "p1",
      discipline: "strength",
      event: "squat",
      category: "homme",
      performed_on: "2026-12-01",
      age: 28,
      body_weight_kg: 70,
      load_kg: 170,
      seconds: null,
      context: null,
      division: null,
      conditions: {
        rules: 1,
        reps: 1,
        bar: "straight",
        gear: "raw",
        fullRange: true,
        assisted: false,
      },
      noted_at: "2026-12-01T18:00:00.000Z",
      recorded_at: "2026-12-01T18:00:01.000000+00:00",
    },
  ],
  choices: [
    {
      id: "c1",
      kind: "category",
      discipline: null,
      performance_id: null,
      value: { category: "homme" },
      noted_at: "2026-12-01T18:00:00.000Z",
      recorded_at: "2026-12-01T18:00:01.000000+00:00",
    },
    {
      id: "c2",
      kind: "version",
      discipline: "strength",
      performance_id: null,
      value: { version: "strength-1", state: "candidate" },
      noted_at: "2026-12-01T18:00:00.000Z",
      recorded_at: "2026-12-01T18:00:01.000000+00:00",
    },
  ],
};
```

- **Épreuves :** `fiveKm`, `tenKm`, `halfMarathon`, `marathon` ; `squat`, `bench`, `deadlift` ; les huit stations de `EVENTS.hyrox`.
- **Conditions de course :** `rules`, `surface`, `fullDistance`, `elapsedTime`, `downhill`.
- **Conditions HYROX :** `rules`, `season`, `fullStation`, la charge, et pour un sled isolé la surface, le modèle, la charge totale et la longueur.
- **Choix :** `category`, `distances` (`{ events: [...] }`), `version`, `confirmation`, `withdrawal`. Un objectif (`target`) est ignoré.
- **`noted_at`** identifie le geste du membre : les lignes qui le partagent forment une seule étape.
- **`recorded_at`** est l'heure du serveur, à la microseconde. Elle donne l'ordre des étapes. Ne pas la convertir en `Date`.
- **Avant l'envoi au serveur**, `noted_at` suffit. Sans aucune heure lisible, avec fuseau, la performance est refusée (`invalid-timestamp`).

## 4. Fonctions

| Appel                                                            | Résultat                                                                             |
| ---------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| `check(performance, { version, previous, alerts, today })`       | `{ control, recordable, reasons, alerts }`                                           |
| `assess(performance, version)`                                   | `{ version, engine, p, level, rank, thresholdStatus, reasons }`                      |
| `thresholds(épreuve, { category, age, bodyWeight }, version)`    | Six seuils `{ rank, percent, seconds` ou `loadKg, status }`, ou `{ reason }`         |
| `standing(faits, { discipline, steps })`                         | Classement complet d'une discipline                                                  |
| `steps(faits, étapesOfficielles)`                                | `{ steps, pending }` : lignes à ajouter, et disciplines en attente                   |
| `compareVersions(faits, discipline, version, étapesOfficielles)` | `{ before, after }`, sans rien enregistrer                                           |
| `next(classement, { age, bodyWeight })`                          | Prochain seuil de chaque épreuve requise ; `alreadyDone` si la marque l'atteint déjà |
| `highest(faits, étapesOfficielles, discipline)`                  | Meilleur rang global définitif conservé, ou `null`                                   |
| `withReference(référentiel)`                                     | Même moteur, autre référentiel : tests et comparaisons seulement                     |

```js
const { indicative } = Engine.standing(facts, { discipline: "strength" }).events
  .squat;
indicative.rank; // "elite"
indicative.thresholdStatus; // "confirmed"
```

### Erreurs d'appel

Une faute du code appelant lève une `TypeError` qui commence par « LuxaRankingEngine : ». Exemples : `check` sans la version de la discipline, discipline inconnue, jeu d'alertes inconnu, `today` mal écrit, version remplacée dans `compareVersions`. Pour HYROX, `check` ne demande aucune version. Une donnée fausse du membre ne lève jamais d'erreur : elle renvoie une raison.

### Lire un contrôle

| `control`   | Sens                                                                | Compte ?                                      |
| ----------- | ------------------------------------------------------------------- | --------------------------------------------- |
| `normal`    | Aucune alerte                                                       | Oui                                           |
| `unusual`   | Au moins une alerte                                                 | Après confirmation                            |
| `confirmed` | Inhabituelle, confirmée par le membre                               | Oui                                           |
| `to-verify` | Au-delà du record du monde (`above-record`)                         | Non, tant qu'une personne ne l'a pas vérifiée |
| `rejected`  | Règle objective non respectée (`reasons`), dont `impossible-result` | Non                                           |

`recordable: false` : donnée impossible ou illisible, la saisie elle-même est refusée. Dans les autres cas, la performance peut être enregistrée. `check` ne renvoie jamais `confirmed` : cet état vient d'un choix `confirmation`, sans effet sur `to-verify` et `rejected`. **La procédure de vérification par une personne n'existe pas encore :** le moteur n'a aucune entrée pour l'enregistrer.

`assess` donne le niveau d'une performance, sans dire si elle compte : toujours lire aussi `check` ou `standing`.

### Lire un classement

| `status`      | Sens                                                                                            |
| ------------- | ----------------------------------------------------------------------------------------------- |
| `none`        | Rien d'évalué (`reasons` dit pourquoi)                                                          |
| `unavailable` | Pas de référentiel pour ce cas (HYROX, moins de 18 ans, poids hors limites…)                    |
| `partial`     | Il manque une épreuve : `tendency` donne une tendance, **jamais un rang obtenu**                |
| `indicative`  | Toutes les épreuves sont évaluées, mais la version est candidate ou un seuil n'est pas confirmé |
| `definitive`  | Version officielle et seuils confirmés                                                          |

- `events[épreuve]` et `global` séparent `definitive` et `indicative`. Un rang indicatif meilleur ne cache jamais un rang définitif.
- `rank: null` avec un niveau : performance évaluée, sous Bronze.
- Les niveaux sont arrondis vers le bas à l'affichage. Ne jamais recalculer un rang depuis un niveau affiché.

## 5. Règles à respecter

1. **Le navigateur n'envoie jamais un rang.** Il envoie des faits ; son calcul est un aperçu. Le serveur recalcule avec le même moteur.
2. **Une étape enregistrée ne change jamais.** Le serveur ajoute seulement ce que `steps` renvoie.
3. **`pending` n'est pas une erreur.** `no-category` ou `no-version` : un choix manque. `unknown-version` : la version en vigueur est inconnue de ce moteur ; il faut un moteur plus récent ou un nouveau choix valide. `newer-engine` : les étapes viennent d'un moteur plus récent ; il faut actualiser. Dans tous ces cas, rien n'est à enregistrer.
4. **Ne pas utiliser ces rangs dans un programme.** Les niveaux d'entraînement restent ceux de `performance.js`.

## 6. Faire évoluer le système

### Changer une alerte

Ajouter un jeu (`alerts-2`) dans `ALERTS`, puis le désigner dans `CURRENT_ALERTS`. Aucun rang calculé ne change, et une performance déjà comptée le reste.

### Changer une limite

Voir [limites](limites.md), section 5. Contrairement aux alertes, il faut augmenter `ENGINE`.

### Publier une version officielle

Demande l'accord du propriétaire. Dans `STATES`, sans toucher au contenu : `{ state: "official", officialFrom: "2027-01-10T08:00:00Z" }`. L'heure ne doit pas précéder la mise en ligne. Un choix `official` enregistré avant elle ne compte jamais. Chaque membre garde ses rangs indicatifs jusqu'à ce qu'il confirme (nouveau choix `version`).

### Changer un seuil

Ne jamais modifier une version publiée : ajouter `running-2` ou `strength-2` dans `VERSIONS`, avec son état, son empreinte et ses tests. L'ancienne reste dans le fichier et devient `{ state: "superseded", officialFrom, supersededAt }` : ses membres gardent leurs rangs, personne ne peut plus la choisir.

Tant qu'une version est candidate et qu'aucun résultat officiel n'existe, elle peut encore être corrigée. Le test d'empreinte échoue alors : il ne se met à jour qu'avec une justification écrite.

### Changer un calcul

Augmenter `ENGINE`. Si un résultat change, `steps` ajoute une étape `recalculation` ; les anciennes étapes restent. L'empreinte commune (`CASES_SHA`, `tests/unit/ranking-cases.mjs`) doit alors être relevée de nouveau et l'écart expliqué.

## 7. Lancer les tests

```
node --test tests/unit/ranking-*.unit.mjs
npx playwright test tests/ranking-engine.spec.js --project=chromium
```

## 8. Supabase Edge Functions

Ces fonctions s'exécutent avec Deno. Le moteur n'utilise que du JavaScript standard. Il a été exécuté avec Deno en local, y compris importé depuis un dossier imitant `supabase/functions/<nom>/`.

Reste à vérifier au lot K-5a, avec accord : que l'outil de déploiement de Supabase embarque bien des fichiers situés hors de `supabase/functions/`. S'il refuse, une copie **générée** des deux fichiers, comparée par un test, évite d'avoir deux moteurs.

Les fichiers de `js/` sont publiés par Cloudflare. Après une mise en ligne, le moteur sera donc lisible publiquement, comme tout le code du site. Il ne contient aucun secret ni aucune donnée de membre.
