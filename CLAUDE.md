# CLAUDE.md — LUXA FIT

Site personnel de coaching sportif (musculation, force SBD, course, HYROX), en français, hébergé sur **Cloudflare Workers** (static assets) : `https://luxa.lucaslolo1312.workers.dev`. Ce fichier décrit l'architecture réelle et les règles à respecter pour travailler dessus.

## Commandes

| Commande               | Rôle                                                                                      |
| ---------------------- | ----------------------------------------------------------------------------------------- |
| `npm run serve`        | Serveur statique local sur `http://localhost:4173` (`scripts/serve.mjs`, sans dépendance) |
| `npm test`             | Tests Playwright (lance le serveur tout seul)                                             |
| `npm run test:ui`      | Tests en mode interactif                                                                  |
| `npm run lint`         | ESLint sur tout le JavaScript                                                             |
| `npm run lint:fix`     | ESLint avec corrections automatiques sûres                                                |
| `npm run format`       | Prettier : réécrit les fichiers formatables                                               |
| `npm run format:check` | Prettier : vérifie sans rien modifier                                                     |
| `npm run check`        | `lint` + `format:check` + `test` : à lancer avant de proposer un commit                   |

Un test isolé : `npx playwright test tests/dashboard.spec.js --project=chromium`.

## Architecture

**Site 100 % statique, sans build ni framework.** Il n'y a ni bundler ni transpilation : chaque fichier est servi tel quel.

```
*.html                  12 pages (index, training, physique, force, course, hyrox, hybride, dashboard, compte, nutrition, mentalite, 404)
css/style.css           feuille unique (thème sombre / lime, responsive)
js/*.js                 scripts navigateur classiques (pas de modules ES)
assets/                 images optimisées (webp) et icônes
supabase/migrations/    schéma SQL versionné (source de vérité de la base)
scripts/serve.mjs       serveur de développement (Node, ESM)
tests/                  tests Playwright de bout en bout
```

### HTML

- Chaque page charge ses scripts en fin de `<body>`, avec des `<script src>` classiques. **L'ordre compte** : les modules de données (`performance.js`, `athlete-profile.js`, `hyrox-race-data.js`) passent avant `supabase-config.js` → `account.js` → `account-gate.js` (pages avec espace membre) → `main.js`, puis viennent les scripts propres à la page.
- Dans le `<head>`, un petit script inline ajoute la classe `intro-seen` si l'intro a déjà été vue (clé `luxa-intro-seen` dans **sessionStorage**).
- Les balises `canonical`, `og:url`, `og:image`, le JSON-LD d'`index.html`, `robots.txt` et `sitemap.xml` utilisent l'URL de production, **sans `.html`** (`/compte`), car Cloudflare redirige `/compte.html` vers `/compte`. Si le domaine change, il faut les remplacer partout.
- `404.html` utilise des chemins absolus (`/css/…`, `/js/…`), car Cloudflare la sert pour n'importe quelle URL inconnue (`not_found_handling: "404-page"`). Toutes les autres pages utilisent des chemins relatifs.
- En-tête commun à toutes les pages : `.header`, `.nav`, `.menu-toggle` (menu mobile), lien `[data-account-link]`.

### CSS

- Une seule feuille : `css/style.css`. Polices Google Fonts (Barlow Condensed, DM Sans).
- Les animations d'apparition (`[data-reveal]`) sont désactivées si `prefers-reduced-motion` est actif.
- Pas de préprocesseur. On ne crée pas de nouvelle feuille sans raison forte.
- Carrousels mobiles (≤ 760 px) : attribut `data-mobile-carousel` (`mobile-carousels.js`, initialisé aussi sur le contenu ajouté plus tard). Options : `data-mobile-carousel-start` (élément de départ) et `data-mobile-carousel-chips` (pastilles nommées par `data-carousel-short`, `data-carousel-label` et `data-carousel-done` sur chaque élément). Une piste doit rester en `position: relative` pour contenir les éléments en position absolue, sinon la page déborde en mobile. Une piste `<ul>`/`<ol>` garde son rôle de liste (pas de `role="region"`). Si la piste a déjà un `display: grid` plus loin dans la feuille (`.rank-ladder`, `.lesson-grid`…), forcer `display: flex` dans la règle mobile.
- Mobile (iPhone) : `color-scheme: dark` sur `html` (sinon une liste déroulante claire affiche un texte blanc invisible), les `<button>` héritent de la police du site, et sur écran tactile les champs font au moins 16 px (en dessous, Safari zoome la page au toucher). Les tableaux de séances passent en lignes « libellé / valeur » sous 480 px.
- Titres de section : surtitre (`.eyebrow`) en casse de phrase, sans numéro « 0N — » ; seconde ligne du `h2` (`em`) en gris, le lime étant réservé au `h1` du hero, aux actions et aux données. Pas de marqueurs numérotés hors vraie séquence (les 3 étapes de `training.html`).

### JavaScript

- Chaque fichier `js/*.js` est un **script classique**, le plus souvent dans une IIFE `(() => { … })()`. Pas d'`import`/`export` : ESLint les analyse en `sourceType: "script"`.
- Les modules communiquent par des **globales gelées** (`Object.freeze`) :
  - `window.luxaFitPerformance` (`performance.js`) : rangs et performances, source unique des seuils
  - `window.LuxaAthleteProfile` (`athlete-profile.js`) : profil d'entraînement
  - `window.luxaHyroxRaceData` (`hyrox-race-data.js`) : splits HYROX
  - `window.LuxaExercises` (`exercise-library.js`), `window.LuxaTrainingScience` (`training-science.js`), `window.LuxaProgramWeekPicker`
  - `window.LuxaTrainingLog` (`training-log.js`) : journal des séances validées et calculs d'adaptation
  - `window.LuxaGoals` (`training-goals.js`) : objectifs datés et analyse de faisabilité
  - `window.LuxaSessionTracker` (`session-tracker.js`) : bloc « Valider ma séance », commun aux cinq programmes
  - `window.LuxaProgramLock` (`program-lock.js`) : programme validé. Le bouton « Valider mon … » du questionnaire (`[data-program-questionnaire]`) appelle `LuxaTrainingLog.activate(programme, réglages)` ; le questionnaire est alors masqué (même après rechargement) et le bandeau `[data-program-lock]` propose « Abandonner le programme » (avec confirmation), seul moyen d'en recréer un. Un programme n'est affiché que s'il est validé. L'objectif daté du Dashboard est verrouillé tant que son programme est validé. Tant qu'aucun programme n'est validé, `[data-program-checklist]` liste ce qui est prêt et ce qui manque (profil, records, chronos) avec un lien vers le Dashboard ; après validation, la page défile jusqu'au bandeau (`lock.reveal()`).
  - `window.LuxaRankLevelUp` (`rank-levelup.js`, accueil et Dashboard) : animation « Niveau supérieur » d'un badge de rang. Sur l'accueil, un visiteur voit une démo (barres qui se remplissent, rang qui monte jusqu'à celui de l'auteur) ; un membre ne la voit pas. Au Dashboard, le bloc « Mes rangs » (`[data-member-ranks]`, rendu par `performance.js` avec le gabarit du membre) ne s'anime qu'à l'enregistrement d'une performance qui fait monter de rang, jamais au chargement ni à la synchronisation.
  - `window.LuxaAccount` (`account.js`) : compte et synchronisation
  - `window.LUXA_SUPABASE_CONFIG` (`supabase-config.js`)
- Ils échangent aussi des **événements** sur `window` :
  - `luxafit:profilechange`, `luxafit:performancechange`, `luxafit:hyroxchange` : une donnée locale vient d'être enregistrée
  - `luxafit:goalchange`, `luxafit:trainingchange` : un objectif ou une séance validée vient d'être enregistré
  - `luxafit:accountchange` : l'état du compte a changé
  - `storage` : réémis par `account.js` quand des données distantes arrivent, ce qui permet à chaque page de se recharger comme si un autre onglet avait écrit. `key: null` signifie « tout a changé » (déconnexion, changement de compte) : chaque module relit toutes ses données.
- Durées (chronos, splits) : jamais saisies au clavier (pas de « : » sur un clavier numérique de téléphone). Un `<input type="text" data-duration="ms|hms|auto">` est remplacé à l'écran par des listes heures / minutes / secondes (`duration-picker.js`, aussi pour les champs créés plus tard) ; le champ masqué garde le même format et reçoit `input`/`change`. `data-duration-parts="ms"` retire la liste des heures. En test : `selectDuration` / `durationOf` de `tests/fixtures.js`.
- Générateurs de programmes : `physique-program.js`, `sbd-program.js`, `running-program.js` (VDOT), `hyrox-program.js`, `hybrid-program.js` (course le matin, salle le soir, jusqu'à une course HYROX datée). Les règles métier sont décrites dans `README.md`.
- Les cinq programmes ont la même structure (celle de Physique) : une carte par semaine, des séances « Jour N » avec leur tableau, puis « Valider ma séance ». Ils s'ouvrent sur la semaine en cours et se recalculent à chaque `luxafit:trainingchange`. Hybride a **deux séances par jour** (« Matin · … » et « Soir · … », chacune avec son tableau et son « Valider ma séance ») ; l'identité d'une séance est `day = 2 × indexDuJour + (0 matin | 1 soir)`. Dans le carrousel mobile, une pastille est cochée quand **toutes** les séances à valider du jour sont enregistrées (`LuxaSessionTracker.carousel`).
- **Exclusivité** : Hybride remplace Course et HYROX (sinon trois séances par jour). La checklist des pages Hybride, Course et HYROX contient l'étape « Aucun programme … en cours » (lien vers la page concernée) et la validation est refusée tant qu'un programme incompatible est actif.
- Suivi intelligent : le Dashboard (section `#ameliorer`, `goals-dashboard.js`) et les pages lisent les **mêmes** objectifs et le **même** journal. Aucune donnée de programme n'est dupliquée.

### Espace membre et records de l'auteur

- Le Dashboard et les programmes sont **réservés aux comptes connectés**. Les zones privées portent `data-requires-account="dashboard|physique|force|course|hyrox|hybride"` ; la feuille de style les masque tant que `account-gate.js` ne les a pas ouvertes (`data-account-open`). À leur place, une vitrine (`[data-account-gate]`, construite en `createElement`) présente LUXA FIT et renvoie vers `compte.html#inscription`.
- Les pages publiques racontent le parcours de l'auteur : hors de `[data-requires-account]`, `performance.js` affiche **toujours** `AUTHOR_RECORDS` et des seuils calculés pour 70 kg (homme). Les chronos de course de l'auteur (5 km, 10 km) et son poids (56 → 70 kg) ne sont plus affichés en chiffres sur les pages publiques : le récit les raconte en texte. Les données d'un visiteur n'apparaissent que dans les zones privées, et valent « — » / vide tant qu'il n'a rien saisi. Aucun programme ne retombe sur des valeurs par défaut.

## Données

### localStorage : copie de travail du compte

Chaque module lit et écrit dans le navigateur ; `account.js` synchronise avec le compte. **À la déconnexion, toutes ces clés sont effacées de l'appareil** (elles restent dans le compte) :

| Clé                        | Contenu                                                                                                                     | Écrite par           |
| -------------------------- | --------------------------------------------------------------------------------------------------------------------------- | -------------------- |
| `luxa-fit-profile-v1`      | profil (sexe, âge, poids, objectif, limitations…)                                                                           | `athlete-profile.js` |
| `luxa-fit-performance-v1`  | bench / squat / deadlift (kg), 5 km / 10 km (`mm:ss`), semi / marathon facultatifs (`h:mm:ss` ou `""`), HYROX (`h:mm:ss`)   | `performance.js`     |
| `luxa-fit-hyrox-race-v1`   | splits HYROX (objet JSON)                                                                                                   | `hyrox-race-data.js` |
| `luxa-fit-hyrox-target-v1` | rang HYROX visé                                                                                                             | `hyrox-program.js`   |
| `luxa-fit-sync-meta-v1`    | horodatage des modifications locales par type, et `owner` (dernier compte)                                                  | `account.js`         |
| `luxa-fit-goals-v1`        | objectifs datés SBD / course / HYROX / hybride (+ réglages du plan de course)                                               | `training-goals.js`  |
| `luxa-fit-training-log-v1` | séances validées (prévu / réalisé, programmes dont `hybrid`), départ des blocs sans date et programmes validés (`programs`) | `training-log.js`    |

Règles :

- Toute lecture se fait dans un `try/catch`, et toute valeur lue passe par la fonction `normalize…` du module. Une donnée invalide ne doit jamais casser une page.
- Si un format change, on **incrémente le suffixe `-vN`** de la clé et on migre l'ancienne valeur. On ne réinterprète jamais silencieusement une ancienne clé.

### Supabase (optionnel)

- `js/supabase-config.js` contient l'URL du projet et la **clé publishable/anon**. Cette clé est publique par conception : la sécurité repose entièrement sur le RLS.
- `account.js` charge le SDK `@supabase/supabase-js@2` depuis jsDelivr **uniquement si** la configuration est remplie. Sans configuration, l'espace membre reste fermé (la vitrine annonce l'ouverture des comptes).
- Tables (`public`) : `profiles`, `performances`, `performance_history`, `hyrox_race_data`, et `training_goals` / `training_log` (migration `20261207000000_goals_training_log.sql`, **à exécuter par le propriétaire**). `performances` reçoit aussi `half_marathon_seconds` / `marathon_seconds` (facultatifs, migration `20261207010000_half_marathon_marathon.sql`, à exécuter aussi ; sans elle, `account.js` les garde sur l'appareil et émet un `console.warn`). Chacune est liée à `auth.users(id)` avec `ON DELETE CASCADE`.
  - Le RLS est actif partout, avec des politiques « propriétaire uniquement » (`(select auth.uid()) = user_id`).
  - `performance_history` n'est remplie que par le trigger `log_performance_history` (SECURITY DEFINER). Le client peut la lire et la supprimer, jamais y insérer ni la modifier.
  - Le trigger `on_auth_user_created` → `handle_new_user()` crée la ligne `profiles` à l'inscription.
  - `anon` n'a aucun droit sur les tables.

### Synchronisation (`account.js`)

1. **À la connexion** (`pull`) : si l'appareil appartenait à un autre compte (`owner`), il est d'abord vidé. Puis, pour chaque type (profil, performances, HYROX, objectifs, journal), on compare `updated_at` côté serveur avec `luxa-fit-sync-meta-v1` côté local. Le plus récent gagne. Le serveur écrit dans localStorage (`writeLocal`, qui émet `storage`), le local fait un `upsert`.
2. **Ensuite** : chaque événement `luxafit:*change` horodate la modification locale et planifie un envoi, regroupé par une temporisation de 800 ms.
3. `performances` exige les 6 valeurs (colonnes NOT NULL). Si une seule manque, `performanceToRow` renvoie `null` et rien n'est envoyé.
4. Tant que `training_goals` / `training_log` n'existent pas, l'erreur est détectée (`PGRST205`, `42P01`), un `console.warn` le signale et objectifs et séances restent sur l'appareil.
5. **À la déconnexion** (bouton, session expirée), `wipeLocal` efface toutes les clés ci-dessus et émet `storage` avec `key: null`.
6. « Effacer mes données en ligne » vide les tables (et l'appareil, via la déconnexion) mais ne supprime pas l'utilisateur d'authentification.

### Migrations

- La **source de vérité** est `supabase/migrations/AAAAMMJJHHMMSS_nom.sql`. On ne modifie **jamais** une migration déjà appliquée : on en ajoute une nouvelle.
- ⚠️ Aujourd'hui, l'historique des migrations côté serveur est **vide**, car les fichiers ont été exécutés dans le SQL Editor. Avant tout `supabase db push`, il faut d'abord resynchroniser avec `supabase migration repair --status applied <version>`, avec l'accord du propriétaire.
- Chaque nouvelle table doit avoir : RLS activé, des politiques par opération pour `authenticated`, des `GRANT` explicites, aucun droit pour `anon`, des fonctions avec `set search_path = ''`.

## Déploiement (Cloudflare Workers)

- `wrangler.jsonc` : Worker `luxa`, assets servis depuis la racine du dépôt, `404.html` pour les adresses inconnues, redirection de `/page.html` vers `/page`.
- `.assetsignore` est une **liste blanche** : tout est exclu, sauf `*.html`, `css/`, `js/`, `assets/`, `site.webmanifest`, `robots.txt` et `sitemap.xml`. Un **nouveau fichier public à la racine** doit y être ajouté, sinon il renverra 404 en production. Inversement, rien d'autre ne doit être publié : README, migrations SQL, configuration, tests.
- `_headers` : en-têtes de sécurité (`nosniff`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`, HSTS) et cache. Cloudflare le lit sans le publier.
- Vérification locale avec le vrai runtime : `npx wrangler dev`, puis `/README.md` doit renvoyer 404 et les en-têtes doivent être présents.
- `account.js` redirige les liens d'e-mail Supabase vers `compte.html`. Dans Supabase (Authentication → URL Configuration), _Site URL_ et _Redirect URLs_ doivent pointer vers le domaine Cloudflare.

## Règles strictes

### Sécurité

- **Jamais** de clé `service_role`, de jeton d'accès, de mot de passe ou de `.env` dans le dépôt, ni dans le code client.
- **Jamais** désactiver ni assouplir le RLS. On n'ajoute jamais de politique `using (true)` sur des données utilisateur.
- **Jamais** de migration, d'écriture ou de suppression sur la base de production sans demande explicite. Le MCP Supabase est configuré en `read_only=true` : il faut le laisser ainsi.
- Toute donnée affichée dans le DOM passe par `textContent` ou `createElement`. **Pas d'`innerHTML` avec une donnée utilisateur ou distante.**
- Les données de profil (poids, âge, limitations physiques) sont des données de santé : on ne les envoie qu'à Supabase, jamais à un service tiers ou dans des journaux.

### Développement

- **Pas de framework, pas de build, pas de nouvelle dépendance d'exécution** sans accord. Les dépendances npm servent uniquement aux outils de développement (lint, format, tests).
- Le JavaScript navigateur reste en **scripts classiques**. Pour en ajouter un : créer une IIFE, exposer au besoin une globale `window.Luxa…` gelée, l'ajouter à `globals` dans `eslint.config.js`, et respecter l'ordre des `<script>`.
- Les fichiers Node (`*.config.js`, `scripts/`, `tests/`) sont en **ESM** (`"type": "module"` dans `package.json`).
- Toute donnée d'entraînement vit dans localStorage et doit être synchronisée par `account.js` (nouvelle table = nouvelle migration) et effacée à la déconnexion (ajouter sa clé à `KEYS`). Une zone qui affiche des données personnelles porte `data-requires-account`.
- Interface et textes en **français**, accessibles : labels, `aria-live` pour les statuts, navigation au clavier, respect de `prefers-reduced-motion`.
- Responsive : vérifier mobile (≈ 375 px) et desktop. Les tests Playwright couvrent les deux.
- Avant de proposer un commit : `npm run check` doit passer.
- **Ne jamais committer ni pousser** sans l'accord explicite du propriétaire.

### Tests

- Les tests Playwright **n'atteignent jamais Supabase**. `tests/fixtures.js` remplace `supabase-config.js` par une configuration vide, et bloque `*.supabase.co` et le CDN du SDK. Option `supabaseMode` : `"local"` (comptes non configurés), `"fake"` (faux SDK, visiteur déconnecté), `"member"` (faux SDK connecté, tables en mémoire dans `window.__fakeSupabaseTables`). Les tests du Dashboard et des programmes utilisent `"member"`.
- On teste depuis le point de vue de l'utilisateur : rôles, labels et textes visibles, pas de sélecteurs CSS fragiles quand on peut l'éviter.
- La fixture fait échouer un test à la moindre exception JavaScript ou au moindre `console.error`. On ne filtre une erreur que de façon étroite et commentée, comme aujourd'hui pour l'interruption de `@view-transition` lors des navigations rapides.
- Les polices Google sont remplacées par une feuille vide, sauf avec `test.use({ realFonts: true })`. Cette option est **obligatoire pour toute mesure de mise en page** : une police de secours est plus large et produit de faux débordements.
- Projets : `chromium`, `firefox`, `webkit` (desktop 1280 px), `mobile-chrome` (Pixel 7, 412 px), `mobile-safari` (iPhone SE, 320 px). En mobile, les liens du menu ont une flèche décorative (« → HYROX ») et le menu fermé est masqué.
- Les fichiers de test se trouvent dans `tests/` : `navigation`, `dashboard`, `programs`, `coaching` (objectifs et suivi des séances), `hybrid` (programme Hybride), `ranks` (rangs, semi et marathon), `levelup` (démo visiteur, passage de rang d'un membre), `access` (espace membre, vitrine, déconnexion), `account`, `responsive`.

### Formatage

- `.prettierignore` exclut **temporairement** `*.html`, `css/` et `js/`, qui n'ont jamais été formatés. Le premier passage changerait environ 1 100 lignes et doit se faire dans un commit dédié. Il suffira ensuite de retirer ces trois lignes.
- Ne lancez pas `prettier --write` sur ces fichiers en même temps qu'une modification fonctionnelle : le diff deviendrait illisible.
