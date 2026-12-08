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
- `physique.html` : construire du muscle (principes en texte, sans chiffres de poids)
- `nutrition.html` : approche personnelle de la nutrition
- `mentalite.html` : repères personnels autour de la discipline, des habitudes et de l'organisation
- `hybride.html` : programme Hybride (course le matin, salle le soir)
- `force.html` et `course.html` : parcours détaillés en force et en course
- `training.html` : hub des programmes Physique, Force SBD, Course, HYROX et Hybride, avec des générateurs adaptés aux repères et un détail semaine par semaine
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
- **Course** : objectif 5 km, 10 km, semi-marathon ou marathon. Allures calculées par le VDOT (Jack Daniels) à partir du record de la distance, ou à défaut estimées depuis les autres chronos (+3 % au-delà du double de la distance connue, +6 % au-delà du quadruple). Progression du volume avec semaine de récupération toutes les 3 ou 4 semaines. Semi et marathon : fractions de 1 km et tempo une semaine sur deux, sortie longue allongée jusqu'à 20 km (semi) ou 32 km (marathon), au plus 55 % du volume, et terminée à allure course en fin de préparation ; le marathon a deux semaines d'affûtage. Un marathon préparé en moins de 12 semaines, ou avec moins de 25 km par semaine, est au mieux « ambitieux » (semi : 8 semaines, 15 km).
- **HYROX** : part des splits (course, 8 stations, roxzone) et du rang visé (par défaut le rang suivant). Le chrono du rang est réparti en temps cibles par segment, en gardant les segments déjà assez rapides ; les 3 plus gros écarts deviennent les lacunes travaillées chaque semaine. Le niveau du rang fixe le volume (4 à 6 séances, intervalles, tours hybrides, simulation). Squat et développé couché sont comparés au poids de corps pour choisir entre traîneaux lourds ou au poids de course, et ajouter du renforcement du haut du corps ; les allures viennent des chronos 5 km et 10 km. Au-delà de 8 % à gagner, le bloc vise une étape intermédiaire (−6 %).
- **Hybride** : course le matin, salle le soir, six jours sur sept (dimanche repos), jusqu'à une course HYROX datée (3 à 24 semaines). Point de départ : chronos 5 km et 10 km, 1RM des trois mouvements et chrono HYROX, tous obligatoires. Semaine type : lundi VMA (5 à 8 × 1000 m) + squat et traîneaux lourds ; mardi footing 45 à 65 min + moteur (SkiErg, rameur, wall balls, développé couché, tractions) ; mercredi seuil (3 à 5 × 2 km) + soulevé de terre, farmers, sandbag lunges ; jeudi footing 40 à 55 min + deux stations les plus faibles et gainage ; vendredi allure HYROX (5 à 8 × 1 km) + tours hybrides (5 à 8 × 1 km + station) ; samedi sortie longue 70 à 100 min (15 dernières minutes à allure 10 km en semaine de charge) + mobilité. Les séances dures sont groupées (lundi, mercredi, vendredi) : jamais deux jours durs de suite. Vagues de 3 semaines de charge + 1 allégée (volume −40 %, pas de VMA, charges −10 points de %) ; avant-dernière semaine = simulation (8 × 1 km + station) ; dernière = affûtage (volume −50 %, activation le vendredi, course le samedi, ou la date réelle si ce n'est pas un samedi). Charges : % du 1RM arrondis à 2,5 kg (squat 72,5 → 85 %, développé couché 70 → 80 %, soulevé de terre 70 → 82,5 %), 2 répétitions en réserve, plafonnées à 70 % si le profil demande de la prudence ; traîneaux au poids de course + 15 % les semaines de charge (sans surcharge en simulation ni avec un profil prudent). Allures : VDOT du chrono de la distance visée, +1 point toutes les 3 semaines sans dépasser celui de l'objectif ; allure HYROX = temps du plan × 0,5 / 8, jamais plus rapide que le seuil. Temps de station répartis comme en HYROX ; lacunes tirées des splits, sinon wall balls et sled push. Adaptation par les séances validées (allures, charges, temps de station, tours hybrides) dans les mêmes bornes que les autres programmes. Un programme Hybride ne se cumule pas avec Course ni HYROX : la validation est refusée tant que l'un des deux est actif, et inversement.

### Objectifs et suivi intelligent

- **Objectifs** (Dashboard → « Améliorer mes performances », ou directement sur chaque page) : barre visée en SBD, distance et chrono en course, temps final en HYROX, double objectif HYROX + course en Hybride, chacun avec une date (entre 7 jours et 24 semaines). Un seul enregistrement est partagé par le Dashboard et les pages.
- **Faisabilité** : le gain réaliste dépend du niveau, de l'âge et des séances récentes. Pour le SBD : environ 3,5 % par mois pour un débutant, 1,5 % pour un intermédiaire et 0,75 % pour un avancé, avec un ralentissement au-dessus du rang Elite. Pour la course, on suit la progression du VDOT. Pour HYROX, un pourcentage par bloc de 4 semaines selon le chrono. Verdict : déjà atteint, réaliste, ambitieux ou peu réaliste. Un objectif peu réaliste reçoit une date conseillée, et le programme vise la valeur atteignable.
- **Validation des séances** : on coche chaque objectif atteint. Sinon, on saisit les répétitions et la charge, les tours ou le temps. Pour la course, on saisit la vitesse en km/h.
- **Adaptation** (à partir de la semaine en cours) : charges SBD et HYROX recalculées sur le 1RM estimé (Epley) des 3 dernières séances, entre −10 % et +5 %. Répétitions Physique calées sur la dernière séance manquée. Allures de course et de HYROX corrigées selon la vitesse réelle, entre −8 % et +5 %. Temps de station et tours hybrides plafonnés selon les résultats.

### Rangs (js/performance.js)

Source unique pour toutes les pages et le programme HYROX. Une échelle pour tout le monde : Bronze se valide dans les premiers mois d'entraînement, Chad correspond au top 1 %, les autres rangs sont répartis entre les deux. Chaque rang affiche à qui il correspond. Seuils homme (femme entre parenthèses) :

- **Force**, en multiple du poids de corps (développé couché / squat / soulevé de terre) : Bronze 0,5 / 0,75 / 1 · Argent 0,75 / 1 / 1,25 · Or 1 / 1,35 / 1,6 · Elite 1,25 / 1,65 / 2 · Champion 1,5 / 2 / 2,4 · Chad 1,75 / 2,4 / 2,9 (femme : Bronze 0,35 / 0,6 / 0,8 … Chad 1,15 / 1,9 / 2,3). Sans profil enregistré, le calcul utilise 70 kg.
- **Course** (5 km / 10 km / semi / marathon, même VDOT pour un rang) : Bronze 35:00 / 1:13:00 / 2:41:00 / 5:30:00 · Argent 30:00 / 1:02:30 / 2:18:00 / 4:45:00 · Or 26:00 / 54:00 / 2:00:00 / 4:08:00 · Elite 22:30 / 46:45 / 1:43:30 / 3:35:00 · Champion 19:30 / 40:30 / 1:29:30 / 3:07:00 · Chad 17:00 / 35:15 / 1:18:00 / 2:43:00 (femme : un rang plus lent, Bronze 40:00 … Chad 19:45 / 41:00 / 1:30:45 / 3:09:00). Semi et marathon sont facultatifs ; chaque distance renseignée doit atteindre le seuil.
- **HYROX** : Bronze = course terminée · Argent 1:55 · Or 1:40 · Elite 1:25 · Champion 1:12 · Chad 1:02 (femme 2:10 · 1:52 · 1:36 · 1:22 · 1:10).
- **Adaptation au profil** : à 60 ans et plus, ou en cas de douleur, les mouvements à risque sont remplacés (ex. squat barre → presse à cuisses) et l'intensité est plafonnée. Ces programmes ne remplacent pas un avis médical.

## Base de données et comptes (Supabase)

Le Dashboard et les programmes sont réservés aux membres connectés ; les pages publiques affichent toujours les records de l'auteur. Sans configuration, l'espace membre reste fermé. Pour activer les comptes :

1. Créer un projet sur [supabase.com](https://supabase.com).
2. Dans **SQL Editor**, coller et exécuter `supabase/migrations/20261205000000_luxa_fit_init.sql`. Cela crée les tables `profiles`, `performances`, `performance_history` et `hyrox_race_data`. Chaque utilisateur n'accède qu'à ses propres lignes (RLS). Si le projet a été créé avec une version précédente de ce fichier, exécuter aussi `supabase/migrations/20261206000000_grant_authenticated.sql` (droits des utilisateurs connectés). Exécuter ensuite `supabase/migrations/20261207000000_goals_training_log.sql` : il crée `training_goals` et `training_log`, pour synchroniser les objectifs et les séances validées (sans lui, ils restent sur l'appareil). Puis `supabase/migrations/20261207010000_half_marathon_marathon.sql` : il ajoute les records semi-marathon et marathon (facultatifs) aux performances et à leur historique.
3. Dans **Project Settings → API**, copier la _Project URL_ et la clé _anon public_ dans `js/supabase-config.js`. **Ne jamais y mettre la clé `service_role`.**
4. Dans **Authentication → URL Configuration** :
   - mettre `https://luxa.lucaslolo1312.workers.dev` en _Site URL_ ;
   - ajouter `https://luxa.lucaslolo1312.workers.dev/compte.html` et `https://luxa.lucaslolo1312.workers.dev/compte` dans _Redirect URLs_, pour la confirmation d'e-mail et le mot de passe oublié.
5. Dans **Authentication → Providers → Email**, laisser « Confirm email » activé (recommandé).

Fonctionnement :

- À la connexion, les données du compte sont récupérées. Si l'appareil a des données plus récentes, ce sont elles qui sont envoyées.
- Ensuite, chaque modification est synchronisée automatiquement.
- Chaque changement de record est historisé côté serveur.
- À la déconnexion, toutes les données d'entraînement sont effacées de l'appareil ; elles reviennent à la connexion suivante.

Limite : le bouton « Effacer mes données en ligne » vide les tables mais ne supprime pas l'utilisateur d'authentification. Pour cela, utiliser le tableau de bord Supabase ou une Edge Function avec la clé `service_role`.

## Hébergement (Cloudflare Workers)

Le site est publié sur `https://luxa.lucaslolo1312.workers.dev`. Seuls les fichiers autorisés dans `.assetsignore` sont mis en ligne. Pour vérifier en local avec le runtime Cloudflare : `npx wrangler dev`.

## À valider avant publication

Les paiements, vidéos privées et la gestion des formations ne sont pas encore connectés. Les indicateurs affichés sont des objectifs éditoriaux et doivent être validés avant publication.
