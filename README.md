# LUXA FIT — Refonte 2027 (maquette de l’interface)

Première base visuelle responsive construite autour du cahier des charges : trois piliers (Nutrition, Entraînement, Mentalité), récit personnel, préparation HYROX et espace formations.

## Lancer le prototype

Ouvrir `index.html` dans un navigateur. Aucun serveur ou package n'est nécessaire pour cette maquette.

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
- `404.html`, `robots.txt`, `sitemap.xml`, `site.webmanifest` : page d'erreur, référencement et installation mobile
- `netlify.toml` : publication, en-têtes de sécurité et cache
- `assets/founder-training.jpeg` : photo de sport transmise

## Comment les programmes sont construits

- **Physique** : split choisi selon le nombre de séances (full body, haut/bas, push/pull/legs), séries et répétitions selon l'objectif, +1 série pour le muscle prioritaire, double progression et bloc de 4 semaines avec semaine allégée.
- **SBD** : périodisation ondulée (jour lourd, jour de volume, variante technique), charges en % du 1RM et RPE cible, décharge en semaine 4.
- **Course** : allures calculées par le VDOT (Jack Daniels) à partir des chronos 5 km / 10 km, progression du volume avec semaine de récupération toutes les 3 ou 4 semaines.
- **HYROX** : course, force et stations combinées ; la séance de force reprend les 1RM SBD.
- **Adaptation au profil** : à 60 ans et plus, ou en cas de douleur, les mouvements à risque sont remplacés (ex. squat barre → presse à cuisses) et l'intensité est plafonnée. Ces programmes ne remplacent pas un avis médical.

## Base de données et comptes (Supabase)

Sans configuration, le site fonctionne comme avant : tout reste dans le navigateur. Pour activer les comptes :

1. Créer un projet sur [supabase.com](https://supabase.com).
2. Dans **SQL Editor**, coller et exécuter `supabase/migrations/20261205000000_luxa_fit_init.sql`. Cela crée les tables `profiles`, `performances`, `performance_history` et `hyrox_race_data`. Chaque utilisateur n'accède qu'à ses propres lignes (RLS).
3. Dans **Project Settings → API**, copier la *Project URL* et la clé *anon public* dans `js/supabase-config.js`. **Ne jamais y mettre la clé `service_role`.**
4. Dans **Authentication → URL Configuration** :
   - mettre le domaine Netlify en *Site URL* ;
   - ajouter `https://<ton-domaine>/compte.html` dans *Redirect URLs*, pour la confirmation d'e-mail et le mot de passe oublié.
5. Dans **Authentication → Providers → Email**, laisser « Confirm email » activé (recommandé).

Fonctionnement :

- À la connexion, les données du compte sont récupérées. Si l'appareil a des données plus récentes, ce sont elles qui sont envoyées.
- Ensuite, chaque modification est synchronisée automatiquement.
- Chaque changement de record est historisé côté serveur.

Limite : le bouton « Effacer mes données en ligne » vide les tables mais ne supprime pas l'utilisateur d'authentification. Pour cela, utiliser le tableau de bord Supabase ou une Edge Function avec la clé `service_role`.

## À valider avant publication

Les paiements, vidéos privées et la gestion des formations ne sont pas encore connectés. Les indicateurs affichés sont des objectifs éditoriaux et doivent être validés avant publication.
