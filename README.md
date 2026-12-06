# LUXA FIT — Refonte 2027 (maquette de l’interface)

Première base visuelle responsive construite autour du cahier des charges : trois piliers (Nutrition, Entraînement, Mentalité), récit personnel, préparation HYROX et espace formations.

## Lancer le prototype

Ouvrir `index.html` dans un navigateur. Aucun serveur ni package n'est nécessaire pour consulter la maquette.

Pour développer (Node.js requis) :

```sh
npm install           # outils de développement uniquement
npm run serve         # http://localhost:4173
npm run check         # ESLint + Prettier + tests Playwright
```

Les règles du projet (architecture, données, sécurité) sont dans `CLAUDE.md`.

## Fichiers

- `index.html` : structure et sections de la page d'accueil
- `physique.html` : récit de progression de 56 à 70 kg
- `nutrition.html` : approche personnelle de la nutrition
- `mentalite.html` : repères personnels autour de la discipline, des habitudes et de l'organisation
- `force.html` et `course.html` : parcours détaillés en force et en course
- `training.html` : hub des programmes Physique, Force SBD, Course et HYROX, avec des générateurs adaptés aux repères et un détail semaine par semaine
- `dashboard.html` : saisie des performances, suivi des rangs et des progressions
- `css/style.css` : identité visuelle sombre / lime et responsive
- `js/main.js` : écran de chargement, menu mobile et sélecteurs de rang sur l'accueil
- `js/performance.js` : stockage local des performances et mise à jour des rangs/progressions
- `assets/luxa-logo.png` : logo transmis (source) ; `luxa-logo.webp` et `luxa-logo-sm.webp` sont les versions optimisées utilisées par le site
- `assets/og-image.jpg`, `favicon-32.png`, `apple-touch-icon.png`, `icon-192.png` : image de partage et icônes
- `404.html`, `site.webmanifest`, `robots.txt`, `sitemap.xml` : page d'erreur, installation mobile et référencement
- `wrangler.jsonc`, `.assetsignore`, `_headers` : hébergement Cloudflare Workers (fichiers publiés, page 404, en-têtes de sécurité et cache)
- `assets/founder-training.jpeg` : photo de sport transmise

## Comment les programmes sont construits

- **Physique** : split choisi selon le nombre de séances (full body, haut/bas, push/pull/legs), séries et répétitions selon l'objectif, +1 série pour le muscle prioritaire, double progression et bloc de 4 semaines avec semaine allégée.
- **SBD** : périodisation ondulée (jour lourd, jour de volume, variante technique), charges en % du 1RM et RPE cible, décharge en semaine 4.
- **Course** : allures calculées par le VDOT (Jack Daniels) à partir des chronos 5 km / 10 km, progression du volume avec semaine de récupération toutes les 3 ou 4 semaines.
- **HYROX** : part des splits (course, 8 stations, roxzone) et du rang visé (par défaut le rang suivant). Le chrono du rang est réparti en temps cibles par segment, en gardant les segments déjà assez rapides ; les 3 plus gros écarts deviennent les lacunes travaillées chaque semaine. Le niveau du rang fixe le volume (4 à 6 séances, intervalles, tours hybrides, simulation). Squat et développé couché sont comparés au poids de corps pour choisir entre traîneaux lourds ou au poids de course, et ajouter du renforcement du haut du corps ; les allures viennent des chronos 5 km et 10 km. Au-delà de 8 % à gagner, le bloc vise une étape intermédiaire (−6 %).

### Objectifs et suivi intelligent

- **Objectifs** (Dashboard → « Améliorer mes performances », ou directement sur chaque page) : barre visée en SBD, distance et chrono en course, temps final en HYROX, chacun avec une date (entre 7 jours et 24 semaines). Un seul enregistrement est partagé par le Dashboard et les pages.
- **Faisabilité** : le gain réaliste dépend du niveau, de l'âge et des séances récentes. Pour le SBD : environ 3,5 % par mois pour un débutant, 1,5 % pour un intermédiaire et 0,75 % pour un avancé, avec un ralentissement au-dessus du rang Elite. Pour la course, on suit la progression du VDOT. Pour HYROX, un pourcentage par bloc de 4 semaines selon le chrono. Verdict : déjà atteint, réaliste, ambitieux ou peu réaliste. Un objectif peu réaliste reçoit une date conseillée, et le programme vise la valeur atteignable.
- **Validation des séances** : on coche chaque objectif atteint. Sinon, on saisit les répétitions et la charge, les tours ou le temps. Pour la course, on saisit la vitesse en km/h.
- **Adaptation** (à partir de la semaine en cours) : charges SBD et HYROX recalculées sur le 1RM estimé (Epley) des 3 dernières séances, entre −10 % et +5 %. Répétitions Physique calées sur la dernière séance manquée. Allures de course et de HYROX corrigées selon la vitesse réelle, entre −8 % et +5 %. Temps de station et tours hybrides plafonnés selon les résultats.

### Rangs (js/performance.js)

Source unique pour toutes les pages et le programme HYROX. Chad correspond au top 1 %, les autres rangs sont échelonnés jusqu'à lui. Seuils homme (femme entre parenthèses) :

- **Force**, en multiple du poids de corps (développé couché / squat / soulevé de terre) : Bronze 0,75 / 1 / 1,25 · Argent 0,9 / 1,25 / 1,5 · Or 1,1 / 1,5 / 1,85 · Elite 1,25 / 1,75 / 2,15 · Champion 1,5 / 2,1 / 2,5 · Chad 1,75 / 2,5 / 3 (Chad femme 1,15 / 1,95 / 2,4). Sans profil enregistré, le calcul utilise 70 kg.
- **Course** (5 km / 10 km) : Bronze 30:00 / 60:00 · Argent 26:00 / 54:00 · Or 23:00 / 48:00 · Elite 20:30 / 42:30 · Champion 18:00 / 37:30 · Chad 16:00 / 33:00 (Chad femme 18:25 / 38:00).
- **HYROX** : Or 1:45 · Elite 1:20 · Champion 1:08 · Chad 0:58 (femme 2:00 · 1:32 · 1:18 · 1:06).
- **Adaptation au profil** : à 60 ans et plus, ou en cas de douleur, les mouvements à risque sont remplacés (ex. squat barre → presse à cuisses) et l'intensité est plafonnée. Ces programmes ne remplacent pas un avis médical.

## Base de données et comptes (Supabase)

Sans configuration, le site fonctionne comme avant : tout reste dans le navigateur. Pour activer les comptes :

1. Créer un projet sur [supabase.com](https://supabase.com).
2. Dans **SQL Editor**, coller et exécuter `supabase/migrations/20261205000000_luxa_fit_init.sql`. Cela crée les tables `profiles`, `performances`, `performance_history` et `hyrox_race_data`. Chaque utilisateur n'accède qu'à ses propres lignes (RLS). Si le projet a été créé avec une version précédente de ce fichier, exécuter aussi `supabase/migrations/20261206000000_grant_authenticated.sql` (droits des utilisateurs connectés).
3. Dans **Project Settings → API**, copier la _Project URL_ et la clé _anon public_ dans `js/supabase-config.js`. **Ne jamais y mettre la clé `service_role`.**
4. Dans **Authentication → URL Configuration** :
   - mettre `https://luxa.lucaslolo1312.workers.dev` en _Site URL_ ;
   - ajouter `https://luxa.lucaslolo1312.workers.dev/compte.html` et `https://luxa.lucaslolo1312.workers.dev/compte` dans _Redirect URLs_, pour la confirmation d'e-mail et le mot de passe oublié.
5. Dans **Authentication → Providers → Email**, laisser « Confirm email » activé (recommandé).

Fonctionnement :

- À la connexion, les données du compte sont récupérées. Si l'appareil a des données plus récentes, ce sont elles qui sont envoyées.
- Ensuite, chaque modification est synchronisée automatiquement.
- Chaque changement de record est historisé côté serveur.

Limite : le bouton « Effacer mes données en ligne » vide les tables mais ne supprime pas l'utilisateur d'authentification. Pour cela, utiliser le tableau de bord Supabase ou une Edge Function avec la clé `service_role`.

## Hébergement (Cloudflare Workers)

Le site est publié sur `https://luxa.lucaslolo1312.workers.dev`. Seuls les fichiers autorisés dans `.assetsignore` sont mis en ligne. Pour vérifier en local avec le runtime Cloudflare : `npx wrangler dev`.

## À valider avant publication

Les paiements, vidéos privées et la gestion des formations ne sont pas encore connectés. Les indicateurs affichés sont des objectifs éditoriaux et doivent être validés avant publication.
