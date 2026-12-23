---
paths:
  - "*.html"
  - "css/**"
---

# Pages HTML et feuille de style

Complète `CLAUDE.md`, dont les règles strictes s'appliquent toujours.

## HTML

- Chaque page charge ses scripts en fin de `<body>`, avec des `<script src>` classiques. **L'ordre compte** : les modules de données (`performance.js`, `athlete-profile.js`, `hyrox-race-data.js`) passent avant `supabase-config.js` → `account.js` → `account-gate.js` (toutes les pages) → `main.js`, puis viennent les scripts propres à la page.
- Dans le `<head>`, un petit script inline ajoute la classe `intro-seen` si l'intro a déjà été vue (clé `luxa-intro-seen` dans **sessionStorage**), et la classe `is-member` si l'appareil connaît un compte (`owner` dans `luxa-fit-sync-meta-v1`).
- Les balises `canonical`, `og:url`, `og:image`, le JSON-LD d'`index.html`, `robots.txt` et `sitemap.xml` utilisent l'URL de production, **sans `.html`** (`/compte`), car Cloudflare redirige `/compte.html` vers `/compte`. Si le domaine change, il faut les remplacer partout.
- `404.html` utilise des chemins absolus (`/css/…`, `/js/…`), car Cloudflare la sert pour n'importe quelle URL inconnue (`not_found_handling: "404-page"`). Toutes les autres pages utilisent des chemins relatifs.
- En-tête commun à toutes les pages : `.header`, `.nav`, `.header-account` (`[data-account-link]`), `.menu-toggle` (menu mobile). Deux menus dans `.nav` (refonte R-B) : celui du visiteur (`data-visitor-only` : Accueil, Entraînement, Nutrition, Mentalité ; « Entraînement » a une liste déroulante `.nav-group` de quatre pages (Musculation, Force SBD, Course à pied, HYROX), ouverte au survol ou par son bouton, et toujours visible dans le menu mobile) et celui du membre (`data-requires-account="menu" data-no-teaser` : Programmes → `programmes.html`, Progression → `historique.html`, Classements → `classements.html`, Mes données → `dashboard.html` ; les adresses n'ont pas changé avec les noms ; le profil et le compte n'ont qu'un accès, le bouton de compte à droite), « Accueil » étant commun. La page courante est marquée par `main.js` (`aria-current="page"` ; sur une page de programme d'entraînement, « Entraînement » reçoit `aria-current="true"`, et « Programmes » sur une page de programme, Nutrition, Mentalité ou `training.html`).

## CSS

- Une seule feuille : `css/style.css`, sans préprocesseur. Polices Google Fonts (Barlow Condensed, DM Sans).
- Accueil visiteur, semaines types (`[data-week-board]`, `js/week-board.js`, IIFE sans globale) : quatre tableaux superposés, un seul visible (`is-active`) ; la barre CSS de 7 secondes sous le programme affiché sert d'horloge (`animationend`). En pause au survol, hors de l'écran et après un choix du visiteur ; aucun défilement avec `prefers-reduced-motion`. Les séances viennent de vraies semaines générées par les programmes : les mettre à jour si un programme change.
- Pas de transition entre les pages (`@view-transition`) : elle fait planter WebKit (11 navigations sur 50 vers la même page, 0 sur 96 sans elle).
- Les animations d'apparition (`[data-reveal]`) sont désactivées si `prefers-reduced-motion` est actif.
- Carrousels mobiles (≤ 760 px) : attribut `data-mobile-carousel` (`mobile-carousels.js`, initialisé aussi sur le contenu ajouté plus tard). Options : `data-mobile-carousel-start` (élément de départ) et `data-mobile-carousel-chips` (pastilles nommées par `data-carousel-short`, `data-carousel-label` et `data-carousel-done` sur chaque élément). Une piste doit rester en `position: relative` pour contenir les éléments en position absolue, sinon la page déborde en mobile. Une piste `<ul>`/`<ol>` garde son rôle de liste (pas de `role="region"`). Si la piste a déjà un `display: grid` plus loin dans la feuille (`.rank-ladder`, `.lesson-grid`…), forcer `display: flex` dans la règle mobile.
- Mobile (iPhone) : `color-scheme: dark` sur `html` (sinon une liste déroulante claire affiche un texte blanc invisible), les `<button>` héritent de la police du site, et sur écran tactile les champs font au moins 16 px (en dessous, Safari zoome la page au toucher). Les tableaux de séances passent en lignes « libellé / valeur » sous 480 px.
- Gris de texte : `--text-soft` (texte) et `--muted` (aide, unités), jamais une nouvelle couleur en dur ; texte de 12 px au minimum.
- Pages du membre (lot D-1) : en-tête court, sans surtitre ni décor (`.detail-page-hero` avec `data-requires-account`, `.member-home-hero`, `.dashboard-hero`, `.programs-hero`, `.history-hero`, `.account-hero`). Le grand héros est réservé aux pages du visiteur.
- Titres de section : surtitre (`.eyebrow`) en casse de phrase, sans numéro « 0N — » ; seconde ligne du `h2` (`em`) en gris, le lime étant réservé au `h1` du hero, aux actions et aux données. Pas de marqueurs numérotés hors vraie séquence (les 3 étapes de `training.html`).
- **Identité « la semaine »** (lot D-3) : la course en bleu (`--run`), la salle en lime (`--gym`), le repos en gris (`--rest`) ; fonds `--bg`, `--panel`, `--panel-high`, arrondis `--radius` et `--radius-small`. `.week-board` (accueil visiteur : semaines types de quatre programmes, voir « Accueil visiteur » plus haut), `.week-glyph` (pictogramme décoratif de 7 jours, `aria-hidden`) et `.week-strip` (vue de la semaine, construite par `LuxaProgramWeekPicker.enhance` entre le sélecteur et la grille, un bouton par jour ; masquée sous 761 px et à l'impression). Dans `.program-today`, fond lime : tout texte y est noir. Sur mobile, le carrousel `program-days` prend la hauteur du jour affiché.
