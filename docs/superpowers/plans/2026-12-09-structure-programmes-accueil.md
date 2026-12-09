# Deux univers, structure commune des programmes et accueil membre — plan de mise en œuvre

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Séparer l'univers visiteur (expérience de l'auteur) de l'univers membre (ses seules données), donner la même structure aux cinq pages programmes et créer un accueil membre.

**Architecture:** Un attribut déclaratif `data-visitor-only` (l'inverse de `data-requires-account`) masqué par CSS sous `html.is-member` / `html[data-account="member"]`. Un indice posé dès le `<head>` évite l'éclair au chargement ; `account-gate.js` confirme ou retire l'état. L'accueil membre est une section `data-requires-account` rendue par un nouveau script `js/member-home.js` à partir des modules existants.

**Tech Stack:** HTML statique, CSS unique, scripts classiques (IIFE), Playwright.

**Spec:** `docs/superpowers/specs/2026-12-09-structure-programmes-accueil-design.md`

## Global Constraints

- Pas de framework, pas de build, pas de nouvelle dépendance ; scripts classiques en IIFE ; ESLint `sourceType: "script"`.
- **Pas de `prettier --write` sur `*.html`, `css/`, `js/`** (exclus par `.prettierignore`).
- DOM construit en `createElement` / `textContent` ; jamais `innerHTML` avec une donnée utilisateur ou distante.
- Interface en français, tutoiement du visiteur et du membre, sans promesse de résultat garantie.
- Surtitre `.eyebrow` en casse de phrase sans numéro ; `em` du `h2` en gris ; lime réservé au `h1` du hero, aux actions et aux données.
- Ne jamais afficher en chiffres sur une zone visiteur les chronos 5 km / 10 km ni le poids de l'auteur. Le temps HYROX de l'auteur peut l'être.
- Ids et attributs conservés : `data-performance-*`, `data-rank-*`, `data-requires-account`, `data-program-*`, `data-mobile-carousel*`, `#programme`, `#progression`, `#parcours`, `#programmes`, `#hyrox`, `#analyse-temps`.
- Ordre des scripts : modules de données → `supabase-config.js` → `account.js` → `account-gate.js` → `main.js` → scripts de la page.
- Faits autorisés pour les récits (et seulement ceux-là) : 4 ans de salle avant la course, très bon physique ; il y a un an il ne courait pas et détestait ça, aujourd'hui il y prend du plaisir ; 50 km courus (non officiel), en texte seulement ; 2 HYROX : duo mixte 1h34 puis solo open 1h32 ; s'entraîne déjà course le matin, salle le soir ; vise le niveau Elite 15 en HYROX. La formation va « du 5 km au marathon ».
- Tests : point de vue utilisateur (rôles, textes), `supabaseMode: "member"` pour l'univers membre ; `realFonts` pour toute mesure de mise en page ; projets chromium, firefox, webkit, mobile-chrome, mobile-safari.
- **Aucun commit ni push** : le propriétaire n'a pas donné son accord. Les étapes « Commit » de ce plan sont remplacées par : mettre les fichiers dans l'index (`git add`).
- Avant de rendre une tâche : `npm run lint` propre et les specs concernées vertes ; à la fin : `npm run check`.

## Review Focus

1. **Déconnexion sur une page programme ou l'accueil** : le contenu de l'auteur réapparaît, l'en-tête membre et l'accueil membre disparaissent, sans rechargement (`luxafit:accountchange`). → test Task 1.
2. **Appareil avec un `owner` mais session expirée** (indice `is-member` posé à tort) : dès que la session est connue comme absente, la classe est retirée et le visiteur voit l'univers de l'auteur, pas une page vide. → test Task 1.
3. **Membre arrivant sur une ancre visiteur** (`index.html#parcours`, `physique.html#progression`) : pas d'erreur, la page reste utilisable (haut de page). → test Task 4.
4. **Membre avec plusieurs programmes validés et aucun objectif / aucun record** : une carte par programme, « — » et lien vers le Dashboard pour ce qui manque, aucune exception. → test Task 3.
5. **Comptes non configurés (`supabaseMode: "local"`)** : tout le monde est visiteur, aucun contenu masqué à tort, même si `luxa-fit-sync-meta-v1` contient un `owner`. → test Task 1.

---

### Task 1: Mécanisme visiteur / membre, menus, pied de page, pages « auteur »

**Files:**

- Modify: les 12 pages `*.html` (script inline du `<head>`, `.nav`, menu mobile, `.footer`), `404.html` (chemins absolus)
- Modify: `js/account-gate.js`, `css/style.css` (près de la section « Espace membre », ~6844)
- Modify: `index.html`, `training.html`, `mentalite.html`, `nutrition.html` (ajout de `<script src="js/account-gate.js">` dans l'ordre global)
- Modify: `training.html`, `mentalite.html`, `nutrition.html` (`main` en `data-visitor-only` + encart membre)
- Modify: `CLAUDE.md` (section « Espace membre »), `README.md`
- Test: `tests/universes.spec.js` (nouveau), ajuster `tests/access.spec.js`, `tests/navigation.spec.js` si nécessaire

**Interfaces:**

- Produces:
  - Attribut `data-visitor-only` : élément visible seulement pour un visiteur.
  - Attribut `data-no-teaser` sur un élément `data-requires-account` : la vitrine n'est **pas** insérée devant lui. La vitrine se place devant le premier `[data-requires-account]:not([data-no-teaser])` ; s'il n'y en a aucun, aucune vitrine n'est construite.
  - Classe `is-member` sur `<html>` : indice précoce ; `html[data-account="member"]` (déjà posé par `apply`) : état confirmé.
  - `account-gate.js` ne fait plus `return` quand il n'y a aucun élément `data-requires-account` : il gère `is-member` sur toutes les pages qui le chargent.

- [ ] **Step 1: Écrire les tests (échouent)** dans `tests/universes.spec.js` :
  - `visiteur : la navigation montre l'univers de l'auteur` (mode `fake`, `/index.html`) : liens « Mon parcours », « Ce qui m'a aidé » visibles ; lien « Accueil » du menu membre caché.
  - `membre : aucun contenu de l'auteur` (mode `member`), pour chaque chemin de `PAGES` : `page.locator("[data-visitor-only]:visible")` a un compte de 0 une fois `html[data-account="member"]` présent.
  - `membre : menu membre` (mode `member`, `/dashboard.html`, desktop) : la navigation contient « Accueil », « Dashboard », « Physique », « Force », « Course », « HYROX », « Hybride » et ne contient ni « Mon parcours » ni « Mentalité ».
  - `membre : page auteur remplacée par un encart` (mode `member`, `/mentalite.html`, `/training.html`, `/nutrition.html`) : texte « Cette page présente l'univers de l'auteur » visible, liens « Mon accueil » (`index.html`) et « Mon Dashboard » (`dashboard.html`).
  - `déconnexion : l'univers de l'auteur revient` (Review Focus 1, mode `member`, `/physique.html`) : se déconnecter par le vrai flux (bouton de déconnexion de `compte.html`, comme dans `tests/access.spec.js`), puis ouvrir `/physique.html` : le hero visiteur, `#progression` et le pied de page visiteur sont visibles, le hero membre ne l'est pas. Ne pas simuler la déconnexion par un événement fabriqué.
  - `indice périmé` (Review Focus 2, mode `fake`, `seedStorage` avec `luxa-fit-sync-meta-v1` = `{ owner: "member-1" }`) : une fois la session connue, `html` n'a plus la classe `is-member` et le hero visiteur de l'accueil est visible.
  - `comptes non configurés` (Review Focus 5, mode `local`, même `owner` semé) : hero visiteur visible, `is-member` absent.
  - `pied de page` : visiteur → ligne réécrite (ne contient plus « Journal d'un athlète hybride ») ; membre → « Ton espace LUXA FIT ».
- [ ] **Step 2:** `npx playwright test tests/universes.spec.js --project=chromium` → FAIL.
- [ ] **Step 3: Script inline du `<head>`** (12 pages + 404) : en plus de `intro-seen`, ajouter `is-member` à `<html>` si `JSON.parse(localStorage.getItem("luxa-fit-sync-meta-v1"))?.owner` est une chaîne non vide (la configuration Supabase est inconnue à ce stade : `account-gate.js` corrige ensuite). Dans le `try/catch` existant.
- [ ] **Step 4: CSS** :
  - `html.is-member [data-visitor-only], html[data-account="member"] [data-visitor-only] { display: none !important; }`
  - `html.is-member .account-gate { display: none; }` (pas d'éclair de vitrine pour un membre pendant la vérification).
  - Le menu mobile et la navigation desktop ne doivent pas déborder avec 7 liens membres (même règle tablette 761–960 px que l'existant).
- [ ] **Step 5: `account-gate.js`** : supprimer le `return` précoce ; vitrine construite seulement s'il existe un `[data-requires-account]:not([data-no-teaser])`, et placée devant lui ; le contexte de la vitrine vient de cet élément. Dans `apply(state)` : si `signedIn` → ajouter `is-member` ; si `state.ready` (ou `!state.configured`) et pas de session → retirer `is-member`. Pendant `loading`, ne pas toucher à la classe.
- [ ] **Step 6: Menus** (12 pages + 404) : les liens « univers de l'auteur » existants reçoivent `data-visitor-only` ; ajouter les liens membres `Accueil` (`index.html`), `Dashboard`, `Physique`, `Force`, `Course`, `HYROX`, `Hybride`, chacun avec `data-requires-account="menu" data-no-teaser`, sans dupliquer un lien déjà présent pour les deux univers (Dashboard, Hybride, HYROX restent communs, sans attribut). Même traitement dans le plan du site du pied de page.
- [ ] **Step 7: Pied de page** : ligne visiteur réécrite (univers de l'auteur, de débutant à athlète hybride, méthode proposée en programmes), en `data-visitor-only` ; ligne membre « Ton espace LUXA FIT : tes objectifs, tes programmes, tes séances. » en `data-requires-account="menu" data-no-teaser`.
- [ ] **Step 8: Pages auteur** (`training`, `mentalite`, `nutrition`) : le contenu existant du `main` est enveloppé (ou chaque section marquée) `data-visitor-only` ; ajouter en tête du `main` une `section` `data-requires-account="menu" data-no-teaser` avec `h1` « Ton espace est ailleurs. », le paragraphe « Cette page présente l'univers de l'auteur. Tes objectifs, tes rangs et tes programmes t'attendent dans ton espace. » et deux liens « Mon accueil » → `index.html`, « Mon Dashboard » → `dashboard.html`. Charger `account-gate.js` sur ces pages et sur `index.html`.
- [ ] **Step 9:** tests Task 1 + `tests/access.spec.js tests/navigation.spec.js tests/responsive.spec.js` (tous projets) → PASS ; `npm run lint` propre.
- [ ] **Step 10: Docs** : CLAUDE.md (section Espace membre : `data-visitor-only`, `data-no-teaser`, `is-member`, pages auteur) et README.
- [ ] **Step 11:** `git add` des fichiers modifiés (pas de commit).

### Task 2: Accueil visiteur

**Files:**

- Modify: `index.html` (sections publiques, `<head>` : `meta description`, `og:description`, `twitter:description` s'il existe, JSON-LD `description`)
- Modify: `css/style.css` (section Transformation)
- Test: `tests/home.spec.js` (nouveau)

**Interfaces:**

- Consumes: `data-visitor-only` (Task 1).
- Produces: `#transformation` ; ordre des sections visiteur.

- [ ] **Step 1: Tests (échouent)**, mode `fake` :
  - `accueil visiteur : ordre` : les `h2` visibles des sections du `main` apparaissent dans cet ordre de section ids : `transformation`, `parcours`, `piliers`, `programmes`, `hyrox`, `youtube`.
  - `hero` : surtitre « De débutant à athlète hybride » ; lien « Découvrir mon parcours » → `#transformation` ; lien « Voir les programmes » → `#programmes` ; badge course contient « 5 → 42 » et « du 5 km au marathon ».
  - `transformation` : colonnes « Au départ » et « Aujourd'hui » ; contient « 4 ans de salle » et « 1h32 » ; ne contient aucun motif de chrono 5/10 km ni « kg » de poids (`not.toContainText(/\b\d{2}:\d{2}\b/)`, `not.toContainText(/56|70 ?kg/)`).
  - `programmes` : étapes « Crée ton compte », « Renseigne ton profil », « Suis ton programme » ; le mot « gratuit » visible ; les 5 cartes ont le même texte d'action « Commencer ».
  - `métadonnées` : `meta[name=description]` ne contient plus « Journal ».
- [ ] **Step 2:** lancer → FAIL.
- [ ] **Step 3: Implémenter** : toutes les sections publiques de l'accueil reçoivent `data-visitor-only` (hero compris). Hero : surtitre ci-dessus, `h1` « J'ÉTAIS DÉBUTANT.<br /><em>REGARDE OÙ J'EN SUIS.</em> », paragraphe (4 ans de salle, puis la course, puis l'HYROX ; méthode proposée en programmes), deux actions ci-dessus ; visuel inchangé (badge course déjà « 5 → 42 »). Nouvelle section `#transformation` (surtitre « Mon parcours », `h2` « De débutant<br /><em>à athlète hybride.</em> ») juste après le hero, deux listes « Au départ » / « Aujourd'hui » avec les faits autorisés ; réutiliser `detail-columns` / `milestone-list`, CSS minimal, une colonne sous 760 px. Ordre final : hero, transformation, parcours, piliers (ajouter un surtitre « Ce qui m'a aidé »), programmes (nouveau `h2` « Toi aussi.<br /><em>Avec ma méthode.</em> », étapes réécrites, cartes « Commencer », CTA mentionnant « gratuit »), hyrox, réseaux. Les contrôles et attributs des cartes de rangs (`#parcours`) et la démo `rank-levelup` restent intacts.
- [ ] **Step 4:** `tests/home.spec.js tests/levelup.spec.js tests/ranks.spec.js tests/responsive.spec.js tests/navigation.spec.js` (tous projets) → PASS.
- [ ] **Step 5:** `git add`.

### Task 3: Accueil membre

**Files:**

- Create: `js/member-home.js`
- Modify: `index.html` (section membre + scripts : `training-goals.js`, `training-log.js` si absents, puis `member-home.js` après `main.js`)
- Modify: `css/style.css`, `CLAUDE.md` (liste des globales/scripts), `README.md`
- Test: `tests/member-home.spec.js` (nouveau)

**Interfaces:**

- Consumes: `LuxaAccount.getState()` (`user.email`, `displayName`) ; `LuxaGoals.loadAll()` → `{ sbd, running, hyrox, hybrid }` (objets avec `date`) et `LuxaGoals.assess(...)` (lire la signature exacte dans `js/training-goals.js`) ; `LuxaTrainingLog.activeProgram(program)` → `{ since, settings } | null`, `LuxaTrainingLog.list(...)`, `LuxaTrainingLog.sessionVerdict(session)` → `"reussie" | "partielle" | "ratee"` ; `PROGRAMS = ["physique","sbd","running","hyrox","hybrid"]` ; `performance.js` rend `[data-member-ranks]` (même gabarit que `dashboard.html:255-262`).
- Produces: section `<section id="mon-espace" data-requires-account="accueil" data-no-teaser aria-labelledby="member-home-title">` ; aucune globale.

Correspondances :

| programme | nom       | page          | objectif |
| --------- | --------- | ------------- | -------- |
| physique  | Physique  | physique.html | —        |
| sbd       | Force SBD | force.html    | sbd      |
| running   | Course    | course.html   | running  |
| hyrox     | HYROX     | hyrox.html    | hyrox    |
| hybrid    | Hybride   | hybride.html  | hybrid   |

- [ ] **Step 1: Tests (échouent)**, mode `member`, `/index.html` :
  - `bonjour` : `h1` « Bonjour, membre. » (préfixe de l'e-mail `membre@luxa.test` quand il n'y a pas de nom d'affichage).
  - `sans programme` : « Choisis ton programme » et 5 liens vers les pages programmes.
  - `programme en cours` : `seedStorage` d'un journal avec `programs.physique = { since: inDays(-8), settings: {} }` et une séance validée cette semaine → carte « Physique », « Semaine 2 », « 1 séance validée cette semaine », verdict de la dernière séance (« Séance réussie »), lien « Voir ma prochaine séance » → `physique.html#programme`.
  - `objectif daté` : goal `running` avec `date: inDays(30)` et programme `running` validé → la carte objectif affiche « J-30 » et le verdict de faisabilité ; la carte Course affiche « J-30 » aussi.
  - `plusieurs programmes, aucun record` (Review Focus 4) : `physique` + `hybrid` validés, aucun objectif ni performance → deux cartes, carte objectif « Aucun objectif daté » avec lien « Fixer un objectif » → `dashboard.html#ameliorer`, aucune exception.
  - `mes rangs` : avec des performances semées, le bloc « Mes rangs » de l'accueil liste les mêmes rangs que le Dashboard.
  - `mise à jour` : enregistrer une séance dans un autre onglet n'est pas requis ; émettre `luxafit:trainingchange` après avoir modifié le journal via `LuxaTrainingLog.record` dans `page.evaluate` → le compteur de séances change sans rechargement.
  - `visiteur` (mode `fake`) : la section `#mon-espace` n'est pas visible et aucune vitrine d'inscription n'est insérée sur l'accueil.
- [ ] **Step 2:** lancer → FAIL.
- [ ] **Step 3: Section HTML** dans `index.html`, première du `main` : `h1#member-home-title` (rempli par le script), blocs « Mon objectif », « Mes rangs » (balisage `data-member-ranks` repris du Dashboard), « Mon programme » (`[data-member-programs]`), raccourcis « Mon Dashboard » / « Mon compte » ; un `p role="status" aria-live="polite"`.
- [ ] **Step 4: `js/member-home.js`** (IIFE, `textContent`/`createElement`) : `render()` reconstruit les blocs objectif et programmes ; appelé au chargement et sur `luxafit:accountchange`, `luxafit:goalchange`, `luxafit:trainingchange`, `luxafit:performancechange`, `storage`. Règles :
  - Semaine N = `floor(jours écoulés depuis since / 7) + 1`.
  - Séances de la semaine = séances du programme dont la date est ≥ lundi de la semaine en cours ; libellé « N séance(s) validée(s) cette semaine ».
  - Dernier verdict = `sessionVerdict` de la séance la plus récente du programme (libellés « Séance réussie / partielle / ratée », mêmes classes `is-reussie` / `is-partielle` / `is-ratee` que le suivi).
  - Objectif affiché = l'objectif daté non passé le plus proche ; « J-x » ; libellé du verdict de `LuxaGoals.assess`.
  - Données absentes → « — » et lien vers le Dashboard.
- [ ] **Step 5: CSS** : grille de cartes réutilisant les styles du Dashboard ; une colonne sous 760 px ; pas de débordement à 320 px.
- [ ] **Step 6:** `tests/member-home.spec.js tests/dashboard.spec.js tests/levelup.spec.js tests/responsive.spec.js` (tous projets) → PASS ; lint propre.
- [ ] **Step 7: Docs** CLAUDE.md (script `member-home.js`, accueil membre) et README ; `git add`.

### Task 4: Gabarit commun — Physique, Force, Course

**Files:**

- Modify: `physique.html`, `force.html`, `course.html`, `css/style.css` (si nécessaire)
- Test: `tests/structure.spec.js` (nouveau), ajuster `tests/programs.spec.js`, `tests/access.spec.js`

**Interfaces:**

- Consumes: `data-visitor-only`, `data-no-teaser` (Task 1).
- Produces: gabarit réutilisé par Task 5. Pour chaque page :
  1. Hero visiteur `.detail-page-hero[data-visitor-only]` : surtitre « <Nom> · <promesse> », `h1`, paragraphe au visiteur, actions « Commencer mon programme » → `#programme` et « Mon parcours » → `#progression` (aucune autre action).
  2. Hero membre `.detail-page-hero[data-requires-account="<page>"][data-no-teaser]` : `h1` « Ton programme <Nom>. », une phrase, lien « Mon Dashboard ».
  3. Section publique `[data-visitor-only]` surtitre « Le programme » : `lesson-grid` (carrousel mobile) de 3 cartes **Pour qui**, **Ce que tu reçois**, **Comment il s'adapte**.
  4. `#programme` (inchangé à l'intérieur) : surtitre « Ton programme ».
  5. Parcours `[data-visitor-only]`, première section `id="progression"` : surtitres internes « Mon parcours » (départ), « Mes rangs » (si la page en a), « Ma méthode » ; contenu existant regroupé dans cet ordre, resserré sans perte d'information.
  6. `.detail-cta` : version visiteur (`data-visitor-only`) surtitre « Passer à l'action », `h2` « À ton tour.<br /><em>…</em> », bouton « Commencer mon programme » → `#programme`, lien vers le programme voisin (Physique → Force, Force → Course, Course → HYROX) ; version membre (`data-requires-account="<page>" data-no-teaser`) avec « Mon Dashboard ».

- [ ] **Step 1: Tests (échouent)** dans `tests/structure.spec.js`, paramétrés sur `["physique","force","course"]` :
  - `visiteur : surtitres dans l'ordre` (mode `fake`) : la liste des `.eyebrow` visibles du `main`, filtrée sur `["Le programme","Mon parcours","Mes rangs","Ma méthode","Passer à l'action"]`, est une sous-suite ordonnée de cette liste et contient au moins « Le programme », « Mon parcours », « Ma méthode », « Passer à l'action ».
  - `visiteur : actions du hero` : exactement deux liens dans `.detail-page-hero:visible .hero-actions`, « Commencer mon programme » et « Mon parcours ».
  - `membre : univers membre` (mode `member`) : `h1` visible « Ton programme <Nom>. » ; un seul `h1` visible ; aucun `.eyebrow` « Mon parcours » visible ; surtitre « Ton programme » visible.
  - `membre : ancre visiteur` (Review Focus 3, mode `member`) : `goto("/physique.html#progression")` → aucune erreur, `h1` « Ton programme Physique. » visible.
- [ ] **Step 2:** lancer → FAIL.
- [ ] **Step 3:** restructurer les trois pages selon le gabarit. Contenu existant déplacé, pas supprimé (sauf actions de hero en trop) ; textes réécrits au tutoiement là où ils s'adressent au visiteur ; aucun chiffre interdit.
- [ ] **Step 4:** `tests/structure.spec.js tests/programs.spec.js tests/coaching.spec.js tests/access.spec.js tests/ranks.spec.js tests/responsive.spec.js` (tous projets) → PASS.
- [ ] **Step 5:** `git add`.

### Task 5: Gabarit commun — HYROX et Hybride (récits neufs)

**Files:**

- Modify: `hyrox.html`, `hybride.html`
- Test: étendre `tests/structure.spec.js` à `["hyrox","hybride"]`, ajuster `tests/hybrid.spec.js` si un sélecteur dépend de l'ancien ordre

**Interfaces:**

- Consumes: gabarit de Task 4.

- [ ] **Step 1: Tests (échouent)** : paramétrage de Task 4 étendu aux 5 pages ; en plus :
  - `hyrox : parcours` (mode `fake`) : `#progression` contient « 1h34 » (duo mixte), « 1h32 » (solo open) et « Elite 15 ».
  - `hybride : parcours` : `#progression` contient « 4 ans de salle », « le matin », « le soir » et « Elite 15 » ; ne contient aucun chrono `mm:ss` ni poids.
  - `hyrox : analyse des temps toujours après le programme` (mode `member`) : `#analyse-temps` suit `#programme` dans le DOM.
- [ ] **Step 2:** lancer → FAIL.
- [ ] **Step 3:** appliquer le gabarit ; récits neufs uniquement avec les faits autorisés (HYROX : départ en duo mixte 1h34, solo open 1h32, cap Elite 15 et SUB 1H, rang actuel via `data-performance-*` existants ; Hybride : 4 ans de salle, découverte de la course il y a un an, plaisir aujourd'hui, 50 km en texte, course le matin et salle le soir déjà pratiqués, pourquoi : Elite 15). CTA voisin : HYROX → Hybride, Hybride → HYROX. `#analyse-temps` reste juste après `#programme`.
- [ ] **Step 4:** `tests/structure.spec.js tests/hybrid.spec.js tests/programs.spec.js tests/access.spec.js tests/responsive.spec.js` (tous projets) → PASS, puis `npm run check` complet → PASS.
- [ ] **Step 5:** `git add`.
