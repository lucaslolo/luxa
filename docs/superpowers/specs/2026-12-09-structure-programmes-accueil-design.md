# Deux univers (visiteur / membre), structure commune des programmes et accueil membre — conception

Date : 2026-12-09 · Approche choisie : **A** (réorganiser et réécrire, avec le style actuel)

## Intention

Le site a deux publics, qui ne doivent jamais se mélanger :

- **Le visiteur (non connecté)** découvre l'**univers de l'auteur** : il est parti de débutant pour devenir un très bon athlète, et la méthode qui l'y a mené est proposée sous forme de programmes (gratuits avec un compte pour l'instant). Le visiteur ne voit **que** l'expérience de l'auteur.
- **Le membre (connecté)** entre dans **son propre univers** : ses objectifs, ses rangs, ses programmes, ses séances. Il ne voit **plus rien** qui concerne l'auteur (récit, records, rangs, avant / après, appels « Mon parcours »).

Dans chaque univers, les cinq pages programmes (Physique, Force, Course, HYROX, Hybride) suivent **la même structure**.

## Objectifs

1. Un mécanisme unique pour masquer le contenu de l'auteur aux membres (l'inverse de `data-requires-account`).
2. Accueil visiteur réécrit pour présenter l'univers de l'auteur et inviter à s'inscrire.
3. Accueil membre (même URL `index.html`) : objectif, rangs, programme en cours, accès direct à la prochaine séance.
4. Gabarit commun des pages programmes, avec une version visiteur et une version membre.
5. Menu et pied de page différents selon l'univers.

## Non-objectifs

- Pas de refonte visuelle (couleurs, polices, thème de `css/style.css`).
- Pas de paiement.
- Pas de changement de la logique des générateurs, du questionnaire, du verrou, du suivi des séances.
- **Programme alimentation** (page Nutrition membre) : projet suivant, conçu séparément. Ici, Nutrition est seulement traitée comme page « univers de l'auteur ».
- Pas d'affichage du contenu détaillé de la prochaine séance sur l'accueil membre (les générateurs ne calculent que sur leur page ; les réécrire est hors périmètre).

## Anti-objectifs

- Un membre qui voit, même brièvement au chargement, le récit ou les chiffres de l'auteur alors qu'il est connecté (au-delà d'un éclair inévitable au tout premier chargement d'un nouvel appareil).
- Un visiteur qui voit des données personnelles (règle existante inchangée).
- Afficher en chiffres sur une page publique les chronos 5 km / 10 km ou le poids de l'auteur.
- Une promesse de résultat garantie.

## Contraintes

- Site statique sans build ; scripts classiques ; une seule feuille CSS ; pas de nouvelle dépendance ; pas de `prettier --write` sur `*.html`, `css/`, `js/`.
- DOM construit en `createElement` / `textContent`, jamais `innerHTML` avec une donnée utilisateur.
- Règles de titres de CLAUDE.md (surtitre en casse de phrase sans numéro, `em` gris, lime réservé).
- Attributs et ids dont dépend le JavaScript ou les tests conservés : `data-performance-*`, `data-rank-*`, `data-requires-account`, `data-program-*`, `data-mobile-carousel*`, `#programme`, `#progression`, `#parcours`, `#programmes`, `#hyrox`.
- Démo « Niveau supérieur » de l'accueil conservée pour le visiteur ; jamais montrée au membre (déjà le cas).
- Accessibilité : un `h1` par univers visible, sections nommées, contenu masqué avec `hidden` (retiré de l'arbre d'accessibilité), focus et `aria-live` cohérents.
- Responsive 320 / 375 / 412 px et desktop ; `npm run check` doit passer.

## Approches envisagées

- **A — Réorganiser et réécrire avec le style actuel (choisie par le propriétaire).**
- B — A + refonte visuelle complète. Écartée : longue, casse la mise en page, le look ne gêne pas.
- C — Textes seuls. Écartée : pas de structure commune.

## Mécanisme visiteur / membre (choix de Claude)

- Nouvel attribut **`data-visitor-only`** : tout élément qui parle de l'auteur. Masqué (`hidden` + règle CSS) dès que le compte est connecté ; réaffiché à la déconnexion.
- `account-gate.js` gère les deux sens : il ouvre `data-requires-account` et ferme `data-visitor-only` quand `LuxaAccount` annonce une session, et l'inverse à la déconnexion (`luxafit:accountchange`).
- **Pas d'éclair au chargement** : le petit script inline du `<head>` (celui de `intro-seen`) ajoute aussi la classe `is-member` sur `<html>` si l'appareil a un compte connu (`owner` dans `luxa-fit-sync-meta-v1`, effacé à la déconnexion). La feuille masque `data-visitor-only` sous `html.is-member` et la vitrine visiteur. `account-gate.js` confirme ou retire la classe quand la session est connue.
- Sans configuration Supabase (comptes fermés) : tout le monde est visiteur.
- Pages entièrement « univers de l'auteur » (`training.html`, `mentalite.html`, `nutrition.html` en attendant le programme alimentation) : pour un membre, le `main` est remplacé par un court encart « Cette page présente l'univers de l'auteur. Ton espace est ici » avec liens vers son accueil et son Dashboard. _(Choix de Claude : un encart plutôt qu'une redirection, pour ne pas casser le bouton retour.)_

## Menu et pied de page

- **Visiteur** : menu actuel (parcours, piliers, HYROX, Hybride, Programmes, Dashboard) ; pied de page « univers de l'auteur ».
- **Membre** : menu « Accueil · Dashboard · Physique · Force · Course · HYROX · Hybride » + compte. Les liens Mentalité, Entraînement, Nutrition, « Mon parcours », « Ce qui m'a aidé » sont `data-visitor-only`.
- Ligne de pied de page « Journal d'un athlète hybride… » : version visiteur réécrite (univers de l'auteur, méthode proposée), version membre neutre (« Ton espace LUXA FIT »). Métadonnées (`meta description`, `og:description`, JSON-LD de l'accueil) réécrites dans l'esprit visiteur.

## Accueil visiteur (`index.html`, `data-visitor-only`)

1. **Hero** — surtitre « De débutant à athlète hybride ». `h1` orienté transformation (proposition : « J'ÉTAIS DÉBUTANT. <em>REGARDE OÙ J'EN SUIS.</em> »). Paragraphe : 4 ans de salle, puis la course, puis l'HYROX ; la méthode est proposée sous forme de programmes. Actions : « Découvrir mon parcours » → `#transformation`, « Voir les programmes » → `#programmes`. Visuel à badges conservé, badge course **« 5 → 42 · du 5 km au marathon »** inchangé (la formation va jusqu'au marathon).
2. **Transformation** (`#transformation`, nouveau) — « Au départ » / « Aujourd'hui », en mots et avec les faits confirmés (voir plus bas).
3. **Parcours** (`#parcours`) — cartes de rangs existantes.
4. **Piliers**, 5. **Programmes** (offre, étapes « Crée ton compte → Renseigne ton profil → Suis ton programme », mention « gratuit »), 6. **HYROX**, 7. **Réseaux** — contenus existants, textes ajustés.

## Accueil membre (`index.html`, nouvelle section `data-requires-account="accueil"`)

Rendu par un nouveau script `js/member-home.js` (IIFE, aucune globale nécessaire), à partir des modules existants, sans dupliquer de données :

```
Bonjour, <nom d'affichage>.
[ Mon objectif ]   objectif daté le plus proche (LuxaGoals) : quoi, date, J-x, verdict de faisabilité
[ Mes rangs ]      même rendu que « Mes rangs » du Dashboard (performance.js, gabarit du membre)
[ Mon programme ]  programme validé (LuxaTrainingLog.programs) : nom, « Semaine N sur M »,
                   séances validées cette semaine, verdict de la dernière séance,
                   bouton « Voir ma prochaine séance » → <page>.html#programme
                   (la page s'ouvre déjà sur la semaine en cours)
                   Sans programme : « Choisis ton programme » + 5 cartes
[ Raccourcis ]     Dashboard · Mon compte
```

- Plusieurs programmes validés (ex. Physique + Hybride) : une carte par programme.
- Valeurs absentes : « — » et un lien vers l'endroit où les saisir (comme le Dashboard).
- Se recalcule sur `luxafit:*change` et `storage` (y compris `key: null`).
- « Semaine N sur M » : si le journal ne donne pas le nombre total de semaines, afficher seulement « Semaine N » _(laissé au constructeur après lecture de `training-log.js`)_.

## Gabarit commun des pages programmes

```
                      VISITEUR (data-visitor-only)          MEMBRE
1. Hero               promesse + parcours de l'auteur         en-tête neutre « Ton programme <X> »
2. Le programme       Pour qui · Ce que tu reçois ·            (masqué)
                      Comment il s'adapte (3 cartes)
3. #programme         vitrine d'inscription (existante)       programme (inchangé)
4. Mon parcours       #progression : départ → rangs → méthode  (masqué)
5. Passer à l'action  « Commencer mon programme »              lien « Mon Dashboard »
```

- Surtitres identiques sur les cinq pages : « Le programme », « Ton programme », « Mon parcours » (internes : « Au départ », « Mes rangs », « Ma méthode »), « Passer à l'action ».
- Hero visiteur : actions « Commencer mon programme » → `#programme`, « Mon parcours » → `#progression`.
- Hero membre : un second hero court, `data-requires-account`, `h1` « Ton programme <X>. » ; un seul `h1` visible à la fois.
- « Mon parcours » regroupe le contenu existant de la page (point de départ, charges/repères, rangs, leçons), resserré sans perte. HYROX et Hybride reçoivent un récit neuf à partir des faits confirmés. `#progression` reste sur la première section du parcours.
- HYROX : `#analyse-temps` reste juste après `#programme` (outil membre).

## Décidé par le propriétaire

- Approche A ; programmes gratuits avec compte ; message débutant → très bon athlète → programmes.
- Visiteur : uniquement l'expérience de l'auteur. Membre : uniquement ses données, plus rien sur l'auteur.
- Accueil membre riche (rangs, programme en cours, prochaine séance).
- La formation va jusqu'au marathon (badge « du 5 km au marathon » conservé).
- Programme alimentation : projet suivant.
- **Faits confirmés, utilisables dans les récits** :
  - 4 ans de salle avant la course, très bon physique.
  - Il y a un an il ne courait pas, il détestait ça ; aujourd'hui il y prend du plaisir.
  - A déjà couru 50 km (course non officielle) — en texte, pas comme promesse de la formation.
  - 2 HYROX : duo mixte en 1h34, puis solo open en 1h32.
  - S'entraîne déjà course le matin, salle le soir.
  - Objectif : niveau Elite 15 en HYROX, d'où le travail en course et sur les stations.

## Laissé au constructeur

- Formulation exacte des textes (français, tutoiement, sobre, sans promesse garantie).
- Classes CSS minimes pour Transformation, « Le programme », accueil membre, encart des pages auteur.
- Tests : univers visiteur sans données perso (existant) ; univers membre sans contenu `data-visitor-only` visible sur toutes les pages ; bascule à la connexion / déconnexion ; accueil membre (avec et sans programme, objectif, rangs) ; ordre des surtitres identique sur les cinq pages programmes ; pages auteur → encart pour un membre ; aucun débordement mobile.
