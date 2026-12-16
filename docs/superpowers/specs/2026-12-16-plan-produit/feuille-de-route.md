# LUXA FIT — Grand plan d'amélioration : audit et feuille de route

Date : 16 décembre 2026. Branche lue : `lot-6-physique` (`d6accaf`, parent `main` à `4759b5a`).
Aucun fichier du site n'a été modifié pour ce rapport. Supabase n'a pas été consulté aujourd'hui.

Sources : lecture du code actuel, audit des six programmes (14 décembre), mission nocturne du lot B
(`../2026-12-16-physique-lot-b/rapport.md`), proposition Supabase
(`../2026-12-14-historique-sportif/proposition.md`). Les points marqués « à vérifier » n'ont pas été
relus dans le code aujourd'hui.

---

## 1. État actuel du produit

LUXA FIT est déjà plus avancé que ce que l'interface laisse voir. La base technique est saine :
site statique, journal unique synchronisé, RLS strict, protection contre les anciens onglets,
3 143 tests Playwright verts et des tests unitaires.

Ses faiblesses sont surtout **sportives et structurelles** :

- les programmes sont des générateurs indépendants (Physique, Force, Course, HYROX, Hybride font
  chacun leurs calculs, sans moteur commun) ;
- plusieurs séances HYROX et Hybride sont trop lourdes (constat de l'audit du 14 décembre) ;
- l'historique est conservé mais presque pas exploité ;
- aucune analyse « intelligente » au sens IA, mais déjà beaucoup de règles d'adaptation.

## 2. Fonctionnalités déjà présentes (à ne pas refaire)

| Demande du plan                                                                      | Déjà là                                    | Où                                       |
| ------------------------------------------------------------------------------------ | ------------------------------------------ | ---------------------------------------- |
| Accueil membre avec programmes, semaine, rangs, objectif                             | Oui, en partie                             | `member-home.js`, `#mon-espace`          |
| Prochaine séance en tête                                                             | Oui                                        | `program-focus.js`                       |
| Bilan de la semaine, semaine allégée, séances manquées                               | Oui (règles, sans IA)                      | `program-coach.js`                       |
| Détection « Ça devient trop dur »                                                    | Oui (Hybride, Course)                      | `LuxaTrainingLog.struggle`               |
| Effort sur 10, douleur, durée, distance, FC moy./max, temps par zone                 | Oui (lot 5)                                | `session-tracker.js`, `training-log.js`  |
| SV1, SV2, VMA, seuil lactique, FC max, FC repos, avec date, provenance et historique | Oui (lot 5)                                | `vitals`, Dashboard                      |
| Mesures distinguées des estimations                                                  | Oui                                        | `source: mesure / estimation`            |
| Records datés, proposés et jamais automatiques                                       | Oui (lot 5)                                | `session-records.js`                     |
| Splits HYROX par station, lacunes ciblées                                            | Oui                                        | `hyrox-race-data.js`, `hyrox-program.js` |
| Volume selon le rang, rythme, jours de repos                                         | Oui                                        | `RANK_VOLUME`, `program-rhythm.js`       |
| Courbes                                                                              | Oui (simples)                              | `training-charts.js`                     |
| Programmes terminés conservés                                                        | **Stockés, jamais affichés**               | `past` dans le journal                   |
| Moteur de volume musculaire                                                          | Oui (lot A, pas encore branché)            | `physique-engine.js`                     |
| Exclusivité                                                                          | Partielle : Hybride exclut Course et HYROX | checklist des pages                      |

## 3. Problèmes détectés

### 3.1 Contradiction de fond : « un seul programme d'entraînement »

Le site permet aujourd'hui **plusieurs programmes d'entraînement en même temps** (Physique +
Course, Force + Course…). C'est une fonctionnalité voulue et testée : `program-load.js` calcule la
fatigue cumulée, propose une répartition et ouvre « Ta semaine serait chargée » avant validation
(règles dans le README, « Plusieurs programmes en même temps », tests `program-load.spec.js`).

Ta nouvelle règle la supprime. Conséquences :

- un membre qui a aujourd'hui deux programmes actifs les garde (décision du § 14) ;
- `program-load.js` (561 lignes) ne sert plus qu'à ces paires historiques ; il est conservé ;
- le besoin réel « Physique + course à côté » doit être couvert par un programme : Hybride ou un
  futur mode « musculation + course » de Physique.

**Décision prise le 16 décembre** : voir § 14.

### 3.2 Appliquer la règle « côté backend »

Tout le journal d'un membre est **une seule ligne JSON** (`training_log.data`). Supabase ne voit
donc pas les programmes un par un. Deux façons d'imposer la règle côté serveur :

1. un contrôle dans un déclencheur sur `training_log` (compter les programmes actifs dans le
   JSON). Rapide, mais touche aux déclencheurs de `training_log`, que tu as demandé de ne pas
   modifier sans accord explicite ;
2. la migration en trois tables déjà proposée (séances, records, mesures), complétée d'une table
   `programs` avec un **index unique partiel** (`user_id`, `category`) `where status = 'active'`.
   Propre et durable, mais c'est un vrai chantier de base de données.

Décision : pas de déclencheur provisoire ; interface d'abord (lot 1), protection atomique en base
avec la migration (lot 2), après audit. Entre les deux, la règle n'est pas garantie : deux
appareils hors ligne peuvent chacun valider un programme, la fusion garde les deux, et l'interface
demande au membre lequel garder (§ 14.2).

### 3.3 IA et données de santé

`CLAUDE.md` interdit aujourd'hui d'envoyer des données de santé à un service tiers. Une analyse
par un modèle d'IA (Anthropic, OpenAI…) **est** un envoi à un tiers : effort, douleur, FC, poids.
En droit européen (RGPD, article 9), ce sont des données de santé : il faut un consentement
explicite, une information claire, un contrat de sous-traitance et des pages légales à jour.
Les pages légales sont déjà notées comme bloquantes avant toute commercialisation.

Ce n'est pas un problème technique, c'est une **décision de ta part**, puis une mise à jour de
`CLAUDE.md`.

### 3.4 Programmation (rappel de l'audit et constats d'aujourd'hui)

| Programme | Problème                                                                                                                                                                              | Gravité             |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------- |
| HYROX     | Séance « Force » : squat, développé couché **et** soulevé de terre dans la même séance, puis gainage, puis lacunes en fin de séance quand le membre a moins de 5 séances              | Élevée              |
| Hybride   | Séance « Moteur » : stations faibles d'abord, puis développé couché 5 répétitions et tractions « max − 2 » en fin de séance, après le travail d'endurance (cas proche de ton exemple) | Élevée              |
| Hybride   | Squat lourd le lundi soir, soulevé de terre le mercredi soir, tours hybrides le vendredi : budget jambes non contrôlé sur la semaine                                                  | Élevée              |
| Hybride   | 16 réglages utilisés sur 16 : tout réglage ajouté serait perdu sans message                                                                                                           | Moyenne (technique) |
| Physique  | Volume par muscle déséquilibré (mesuré au lot A) ; progression au calendrier                                                                                                          | Élevée              |
| Force     | Pas de blocs typés (accumulation, intensification, pic, décharge) explicites ; progression sans date limitée au +2,5 kg du lot 5                                                      | Moyenne             |
| Course    | Allures trop rapides au-dessus d'un VDOT de 45 ; pas de zones FC ; marathon proche jugé « déjà atteint »                                                                              | Élevée              |
| Tous      | « Mobilité » et « Gainage » en une ligne, sans consigne d'exécution                                                                                                                   | Moyenne             |
| Nutrition | Ancienne pesée prioritaire sur la plus récente                                                                                                                                        | Élevée              |

### 3.5 Pop-up « Objectif très ambitieux »

Aujourd'hui elle s'ouvre à la validation **puis une fois par session de navigation**
(`sessionStorage`, `hybrid-program.js`), donc à presque chaque visite. Ta règle : seulement à la
création, l'encadré rouge en tête du plan reste. Changement petit et sans risque.

### 3.6 Autres risques connus

- CI à 47 minutes pour une limite de 60 : chaque lot ajoute des tests.
- Anciens programmes (`past`) stockés mais aucune page pour les relire.
- Séries cochées d'une séance en cours perdues si l'onglet est fermé ; pesées limitées.
- Le lot 6 Physique est en cours (lot A fait, décisions D1 à D12 du lot B en attente).

## 4. Améliorations nécessaires (résumé par domaine)

- **Architecture** : un programme d'entraînement + un programme nutrition, avec créer,
  remplacer (avec confirmation), terminer, archiver, consulter. L'historique des séances ne
  bouge jamais.
- **Moteur commun de séance** : règles partagées d'ordre des exercices (le plus exigeant en
  premier, rien de lourd en fin de séance), budget de fatigue par jour et par semaine (jambes,
  haut du corps, système nerveux), plafond de séries à l'échec.
- **Course** : FC max / repos / seuil facultatives, zones 1 à 5 (sur SV1/SV2 si connus, sinon
  réserve de FC de Karvonen si FC max **mesurée**, sinon allures seules), jamais de FC max
  « 220 − âge » présentée comme une valeur.
- **HYROX** : saisie par station (temps, distance, charge, répétitions, effort, technique),
  adaptation qui combine chrono **et** effort, transitions et course suivies.
- **Hybride** : refonte de la semaine autour d'un budget jambes et de priorités de séance.
- **Physique / SBD** : lot 6 (B0 à B5), puis blocs Force typés avec pourcentages d'un 1RM réel
  ou estimé (marqué comme tel).
- **Mobilité / tendons** : catalogue d'exercices détaillés, isométrie et lent-lourd intégrés en
  petites doses dans les séances existantes, jamais présentés comme un soin.
- **Suivi** : tableau de bord qui change selon le programme actif.
- **Bilans** : hebdomadaire et de fin de programme, d'abord par règles, puis rédigés par l'IA.

## 5. Architecture recommandée

**Principe : un noyau de calcul commun, des programmes qui le paramètrent.**

```
Journal (séances réelles)  ─┐
Profil, records, vitals    ─┼─► Moteurs purs (sans affichage, testés en unitaire)
Programme actif + réglages ─┘     • physique-engine.js (existe)
                                  • session-rules.js : ordre, budget de fatigue, échec
                                  • analysis.js : constats chiffrés (progrès, stagnation,
                                    baisse, régularité) — base des bilans et de l'IA
                                         │
                ┌────────────────────────┼─────────────────────────┐
         Pages programmes          Accueil / Dashboard          Bilans (règles, puis IA)
```

- Mêmes règles que le lot A : scripts classiques, IIFE, globales gelées, aucune dépendance,
  aucune page ne casse si un moteur manque.
- `analysis.js` produit des **constats** structurés (`{ type, données, confiance }`). Les bilans
  par règles les mettent en phrases ; l'IA, plus tard, reçoit ces constats plutôt que le journal
  brut. Résultat : l'IA ne peut pas inventer de données et on envoie le minimum.

## 6. Modifications de base de données

Rien n'est à exécuter maintenant. Propositions, toutes soumises à ton accord :

| Besoin                                                 | Proposition                                                                                                                                                                                            | Lot |
| ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --- |
| Un programme actif par catégorie, garanti côté serveur | Table `programs` (`id`, `user_id`, `category` = training / nutrition, `discipline`, `status` = active / finished / archived, `settings jsonb`, dates) + index unique partiel `where status = 'active'` | 2   |
| Historique durable, analyses sur plusieurs années      | Tables `training_sessions`, `training_records`, `physiological_measures` (proposition du 14 décembre, testée en local)                                                                                 | 2   |
| Analyses IA conservées                                 | Table `ai_analyses` (`user_id`, `scope` = séance / semaine / programme, `ref`, `input_hash`, `text`, `model`, `created_at`), RLS propriétaire, insertion par la fonction serveur seulement             | 8   |
| Consentement IA                                        | Colonne `ai_consent_at` dans `profiles` (null = refus)                                                                                                                                                 | 8   |
| Limite d'usage IA                                      | Comptage par utilisateur et par jour dans la fonction serveur                                                                                                                                          | 8   |

Pour chaque table : RLS actif, politiques par opération pour `authenticated`, aucun droit `anon`,
`GRANT` explicites, fonctions avec `search_path = ''` (règles de `CLAUDE.md`). Rappel : l'historique
des migrations côté serveur est vide ; un `migration repair` est nécessaire avant tout `db push`.

## 7. Stratégie IA

**Phase A — analyses par règles (lot 9, sans IA, sans coût, sans tiers).**
Observation → interprétation → recommandation, à partir des constats de `analysis.js`.
Exemple : « Wall balls : 2 min 05, 12 s de mieux qu'il y a 3 semaines (observation). Effort 9/10 :
le progrès coûte encore cher (interprétation). Même dose la semaine prochaine (recommandation). »
Une grande partie de ce que tu demandes est atteignable ainsi, de façon fiable et testable.

**Phase B — rédaction par un modèle (lot 8), seulement après les pages légales et ton accord.**

- **Où** : une fonction serveur, de préférence une Supabase Edge Function. Elle vérifie le jeton
  de connexion, lit les données sous RLS, garde la clé d'API dans les secrets Supabase. La clé
  n'apparaît jamais dans le navigateur. Alternative : passer le Worker Cloudflare d'« assets
  seuls » à un Worker avec script, ce qui change l'architecture de déploiement.
- **Quoi envoyer** : les constats chiffrés et le contexte du programme, sans nom, e-mail,
  identifiant ni texte libre. Âge en tranche, pas de poids sauf si nécessaire.
- **Garde-fous** : pas d'analyse si les données sont insuffisantes (règle décidée côté serveur,
  pas par le modèle) ; sortie structurée (observation / interprétation / recommandation) ;
  le modèle ne modifie **jamais** le programme : il explique, les adaptations restent des règles
  acceptées ou refusées par le membre ; analyse gardée en base pour ne pas repayer.
- **Consentement** : case explicite, révocable, analyses supprimées sur demande.

## 8. Coûts potentiels de l'IA

Tarifs Anthropic relevés le 3 novembre 2026 (par million de jetons, entrée / sortie) :
Claude Haiku 5.5 0,10 $ / 0,50 $ ; Claude Sonnet 5.5 2 $ / 10 $ ; Claude Opus 5.5 4 $ / 20 $.
À revérifier avant tout lancement.

Hypothèses : analyse de séance ≈ 3 000 jetons en entrée et 500 en sortie ; bilan hebdomadaire
≈ 8 000 / 1 000 ; 16 séances et 4 bilans par membre et par mois.

| Modèle     | Par séance | Par bilan | Par membre et par mois | 1 000 membres par mois |
| ---------- | ---------- | --------- | ---------------------- | ---------------------- |
| Haiku 5.5  | 0,0006 $   | 0,0013 $  | ≈ 0,015 $              | ≈ 15 $                 |
| Sonnet 5.5 | 0,011 $    | 0,026 $   | ≈ 0,28 $               | ≈ 280 $                |
| Opus 5.5   | 0,022 $    | 0,052 $   | ≈ 0,56 $               | ≈ 560 $                |

Ce sont des estimations : la qualité réelle doit être mesurée sur des séances types avant de
choisir. La mise en cache du texte fixe (consignes, règles) réduit le coût d'entrée. Coût de
l'Edge Function : inclus dans les quotas Supabase à ce volume (à vérifier sur ton offre).

## 9. Découpage en lots

Chaque lot : branche `lot-*`, CI verte sur les cinq navigateurs, rapport, ton accord avant fusion.

| Lot                        | Objectif                                                                                                                    | Fichiers principaux                                                                | Tests                                                                                           | Risques                                  | Critères d'acceptation                                                                          | Taille |
| -------------------------- | --------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- | ---------------------------------------- | ----------------------------------------------------------------------------------------------- | ------ |
| **0. Garde-fous**          | Pop-up ambitieuse seulement à la création ; patch de robustesse du moteur ; ancienne pesée ; CI en parallèle par navigateur | `hybrid-program.js`, `physique-engine.js`, `nutrition-science.js`, workflow CI     | `hybrid.spec`, unitaires, `nutrition.spec`                                                      | Faible                                   | Pop-up une seule fois ; encadré conservé ; CI < 30 min                                          | S      |
| **S. Envoi conditionnel**  | Ne plus remplacer une ligne du compte modifiée depuis sa lecture ; relire, refusionner, réessayer                           | `account.js`, `tests/fixtures.js`                                                  | `sync.spec`, `old-tab.spec`, nouveaux scénarios concurrents                                     | Moyen : toute la synchronisation         | Voir § 16.8                                                                                     | S      |
| **1. Programmes**          | 1 entraînement + 1 nutrition ; remplacer, terminer, archiver ; page « Mes anciens programmes »                              | `program-lock.js`, `training-log.js`, `member-home.js`, `program-load.js`, 5 pages | `program-load.spec` à revoir (comportement changé à ta demande), nouveaux tests de remplacement | Élevé : membres avec 2 programmes actifs | Voir § 14.5 ; paires existantes conservées ; aucune séance perdue ; anciens programmes lisibles | M      |
| **2. Données durables**    | Migration 3 tables + `programs`, synchronisation par ligne                                                                  | migration SQL, `account.js`                                                        | Tests SQL locaux, `sync.spec`, `old-tab.spec`                                                   | Élevé : production                       | Copie complète vérifiée, retour arrière testé, aucun doublon                                    | L      |
| **3. Hybride**             | Semaine construite sur un budget jambes ; ordre des exercices ; plus de lourd en fin de séance                              | `hybrid-program.js`, nouveau `session-rules.js`                                    | unitaires des règles, `hybrid.spec`, `rank-volume.spec`                                         | Moyen : plans en cours                   | Aucun lourd après l'endurance ; jamais 2 grosses séances jambes à moins de 48 h                 | L      |
| **4. HYROX**               | Saisie par station, adaptation chrono + effort, transitions                                                                 | `hyrox-program.js`, `session-tracker.js`                                           | unitaires, `accuracy.spec`                                                                      | Moyen                                    | Excellent chrono à 9/10 ⇒ pas de hausse ; 5/10 ⇒ hausse proposée                                | L      |
| **5. Course**              | FC et zones, statistiques, allures au-dessus de VDOT 45, marathon proche                                                    | `running-program.js`, `athlete-profile.js`                                         | `running-limits.spec`, unitaires des zones                                                      | Moyen                                    | Aucune FC estimée affichée comme mesurée ; zones sur SV1/SV2 si connus                          | L      |
| **6. Physique et SBD**     | Lot 6 B0 à B5 (préférences dans `config`, D7 validée, § 15) ; blocs Force typés                                             | `physique-*.js`, `sbd-program.js`                                                  | voir rapport du lot B                                                                           | Moyen                                    | voir rapport du lot B                                                                           | XL     |
| **7. Mobilité et tendons** | Fiches d'exercice détaillées ; doses courtes intégrées                                                                      | `exercise-library.js` (sans changer `pick`), pages                                 | empreinte de `pick`, affichage mobile                                                           | Faible (code), contenu à faire relire    | Chaque ligne « Mobilité » ou « Gainage » remplacée par des exercices expliqués                  | M      |
| **8. Tableau de bord**     | Accueil selon le programme actif, chaque lot de programme y ajoute sa vignette                                              | `member-home.js`, `training-charts.js`                                             | `member-home.spec`, responsive                                                                  | Faible                                   | Lisible à 320 px ; seules les données du programme actif en avant                               | M      |
| **9. Bilans par règles**   | Analyse de séance, bilan hebdomadaire, bilan de fin                                                                         | nouveau `analysis.js`, `program-coach.js`                                          | unitaires (absence de données ≠ échec)                                                          | Faible                                   | Chaque phrase repose sur une donnée du journal                                                  | M      |
| **10. IA**                 | Rédaction des bilans par un modèle                                                                                          | Edge Function, `ai_analyses`                                                       | tests de la fonction, faux modèle en Playwright                                                 | Élevé : légal et coût                    | Consentement, aucune clé côté client, pas d'analyse sans données                                | L      |
| **11. Finition**           | UX, sécurité, tests globaux                                                                                                 | —                                                                                  | suite complète                                                                                  | —                                        | —                                                                                               | M      |

## 10. Ordre optimal de développement

1. **Lot 0** : petit, immédiat, libère la CI.
2. **Lot 6, sous-lot B0** en parallèle : déjà préparé, sans risque.
3. **Lot S Envoi conditionnel** (§ 16), validé avant le lot 1.
4. **Lot 1** après D7 (validée), les décisions du § 15.16 et le lot S.
5. **Lot 3 Hybride**, puis **lot 4 HYROX** : les séances trop lourdes sont le problème sportif le
   plus urgent.
6. **Lot 5 Course**.
7. **Lot 6 Physique et SBD** (suite de B1 à B5).
8. **Lot 7 Mobilité et tendons**.
9. **Lot 2 Données durables** : avant que le volume de séances ne grossisse, et au plus tard avant
   le lot 10. Il peut avancer plus tôt si tu le souhaites.
10. **Lot 9 Bilans par règles**, puis **lot 10 IA** après les pages légales.
11. **Lot 8 Tableau de bord** : chaque lot de programme livre sa propre vignette, ce lot les
    réunit et règle la mise en page.

## 11. Tests nécessaires

- **Unitaires** pour chaque moteur pur : ordre des exercices, budget de fatigue, zones FC,
  adaptation HYROX (tableau chrono × effort), analyses (absence de données, séance non faite).
- **Playwright** : créer / remplacer / terminer un programme ; anciens programmes lisibles ;
  plans en cours inchangés jusqu'à la fin du bloc ; tableau de bord selon le programme actif.
- **Non-régression** : empreinte de `pick` ; programmes déjà validés relus à l'identique ;
  anciens journaux (formats 0, 2 et 3) ; onglets anciens.
- **Base de données** : tests SQL sur PostgreSQL local (isolation, unicité, retour arrière),
  jamais sur la production.
- **IA** : faux modèle dans les tests ; aucun test ne contacte un service réel.
- **CI** : passer à une exécution parallèle par navigateur (5 tâches) ; sans suppression de test,
  la durée devrait tomber à environ 12 à 15 minutes (estimation à confirmer).

## 12. Risques de régression

| Risque                                                            | Parade                                                                                                    |
| ----------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| Changer la règle des programmes casse `program-load` et ses tests | Lot dédié ; tests mis à jour en le signalant, comportement validé par toi                                 |
| Plans en cours modifiés en pleine semaine                         | Nouvelles règles au bloc suivant (comme décidé pour Physique), sauf correction de sécurité que tu valides |
| Réglage ajouté à Hybride perdu (16 sur 16)                        | Relever la limite ou regrouper les réglages, au lot 3                                                     |
| Journal en format 3 puis retour arrière vers un code en format 2  | Tout retour arrière garde le format 3 (procédure du rapport du lot B)                                     |
| Données de santé envoyées à un tiers                              | Pas d'IA sans décision, consentement et pages légales                                                     |
| CI au-delà de 60 min                                              | Parallélisation au lot 0                                                                                  |

## 13. Priorités absolues

1. Ne perdre aucune séance, aucun record, aucune mesure, quel que soit le lot.
2. Corriger les séances trop lourdes (HYROX, Hybride) avant d'ajouter des fonctions.
3. Trancher la règle « un seul programme » avant d'y toucher.
4. Pages légales et consentement avant toute IA.
5. Garder la CI sous la limite sans retirer de test.

## 14. Décisions validées sur la gestion des programmes

Validées par le propriétaire le 16 décembre 2026, en deux temps (décision officielle, puis règles
de clôture). Ce chapitre fait foi ; en cas d'écart, les § 3.1, 3.2 et 9 sont à lire à sa lumière.

### 14.1 Décisions

**Limites**

1. Au plus **un programme d'entraînement actif** par membre : Physique, Force, Course, HYROX ou
   Hybride. Hybride reste le seul moyen de combiner plusieurs disciplines.
2. Au plus **un programme nutrition actif**, indépendamment du programme d'entraînement.
3. **Mentalité est hors de ces limites.**
4. `program-load.js` et son calcul de charge cumulée sont **conservés** pour les membres qui ont
   déjà plusieurs programmes actifs.

**Paires historiques** (membres ayant deux programmes d'entraînement actifs au moment de la
transition)

5. Ils gardent les deux et les suivent normalement. Aucun programme supprimé, interrompu, modifié
   ou converti automatiquement (en Hybride ou autrement).
6. Ils ne peuvent pas créer de troisième programme d'entraînement.
7. Quand l'un des deux est clôturé, l'autre continue sans changement.
8. La règle empêche toute nouvelle création qui ferait dépasser la limite applicable, sans
   invalider les paires historiques.

**Fin des programmes**

9. **Programme avec date cible** : la date le rend **éligible** à la clôture, sans le clôturer.
   Le membre réalise la séance de test finale prévue, puis **confirme explicitement** la fin.
   Atteindre la date ne veut pas dire que l'objectif est atteint.
10. **Programme sans date cible** : ne se termine jamais automatiquement ; le membre décide de le
    terminer ou de l'abandonner.

**Motifs de clôture**

11. Trois motifs : `completed` (terminé après validation de la fin), `abandoned` (abandonné
    volontairement), `replaced` (clôturé dans le cadre d'un remplacement).
12. Dans tous les cas : séances, résultats, réglages et dates conservés ; rien n'est supprimé du
    journal. Le statut (actif ou clôturé) est distinct du motif ; un programme clôturé n'est plus
    compté comme actif.

**Format du journal**

13. Une **seule** montée de format, partagée avec le sous-lot B1 de Physique. Préférences
    Physique, blocs existants, identifiants `bloc-…` et séances validées préservés. B1 ne commence
    pas avant la validation de ses décisions techniques. **D7 validée : option D, objet
    `config` propre à chaque programme (§ 15.8 et 15.9)** ; les autres questions du format 3 sont
    au § 15.13.

**Protection serveur**

14. La protection côté client ne suffit pas. Aucune contrainte, aucun déclencheur, aucune
    migration maintenant. La future protection en base devra être atomique, empêcher deux
    créations concurrentes de dépasser la limite, préserver les paires historiques, ne pas
    perturber `training_log_keep_format` ni les sauvegardes, et être testée avec des
    synchronisations concurrentes et des conflits hors connexion. Elle sera précédée d'un audit du
    modèle réel. **Tant qu'elle n'existe pas, la règle n'est pas garantie.**

**Autres**

15. IA facultative, seulement après consentement explicite, vérification RGPD, informations
    légales à jour, pseudonymisation, protection des données transmises et clés côté serveur.
    D'abord des analyses déterministes. `CLAUDE.md` reste inchangé d'ici là.
16. Ordre du § 10, sous réserve des dépendances ; Hybride et HYROX avant le tableau de bord avancé.
17. Lot 6 : décisions D1 à D12 toujours ouvertes.

**Décisions complémentaires (validées le 16 décembre, troisième temps)**

18. **Tests finaux.** HYROX et Hybride : le chrono de course **saisi par le membre** constitue le
    résultat final. Force « En douceur » : la dernière séance prévue constitue la validation de
    fin, présentée comme « dernière séance du programme » et **jamais comme un test de
    performance**. Dans les trois cas, la clôture demande une confirmation explicite. Ni la date
    cible ni la date de course ne prouvent à elles seules que le test a été réalisé. Aucun chrono
    ni résultat manquant n'est jamais inventé ou estimé à la place du membre.
19. **Remplacement pendant une paire historique.** Tant que deux programmes d'entraînement hérités
    d'avant la mise en ligne du lot 1 sont actifs, ni remplacement ni création. Le membre clôture
    d'abord volontairement l'un des deux ; l'autre continue normalement. Dès qu'il ne reste qu'un
    programme actif, les règles habituelles s'appliquent. Aucun programme historique n'est
    interrompu ou supprimé automatiquement.
20. **Rappel hebdomadaire.** Programme daté, date cible dépassée, test final non effectué : un
    rappel informatif sur l'accueil, au plus une fois par semaine. Il ne bloque pas l'accès, ne
    force pas la clôture et n'est pas une notification intrusive (pas de fenêtre, pas d'alerte du
    navigateur). Il disparaît quand le test est fait **et** la clôture confirmée, ou quand le
    programme est abandonné ; sinon il peut revenir la semaine suivante. Il ne doit **pas** être
    répété à chaque chargement de page ni sur chaque appareil : la semaine où il a été vu ou fermé
    est enregistrée dans le journal synchronisé (voir § 15.9, question 4), pas dans le seul
    navigateur.
21. **Ordre D7 / lot 1 / B1.** D7 est auditée et validée **avant** le début du lot 1. Ordre
    obligatoire : (1) auditer D7 ; (2) présenter les choix et leurs conséquences (§ 15) ;
    (3) validation explicite du propriétaire ; (4) définir le format final du journal ;
    (5) préparer le lot 1 et B1 sur cette structure commune ; (6) vérifier migrations, anciens
    journaux et anciens onglets avant toute mise en production. But : un seul changement de format.
    Le lot S (envoi conditionnel, question 8 du § 15.13) est réalisé et validé avant le lot 1.

### 14.2 Conséquences techniques

**Ce que le code fait aujourd'hui (lu le 16 décembre)**

- Les programmes validés sont rangés par discipline dans le journal (`programs.physique`,
  `programs.running`…) : il ne peut déjà y avoir qu'un programme par discipline. La règle porte
  donc sur le **nombre de disciplines d'entraînement** présentes dans `programs`.
- **Statut actif** = présent dans `programs`. **Clôturé** = déplacé dans `past`. C'est déjà la
  séparation demandée entre statut et motif : le motif ne s'ajoute qu'aux entrées de `past`.
- La seule sortie existante est `abandon` (`training-log.js`) : elle déplace le programme dans
  `past` avec `until`, ses réglages et son calendrier, et laisse toutes ses séances dans le
  journal. Un programme abandonné le jour même de sa validation voit ses séances rangées sous un
  autre identifiant (`…~N`) sans changer leurs résultats : ce mécanisme est conservé.
- Les blocs sans date (Physique, Force et HYROX sans objectif) se répètent sans fin
  (`Log.cycle`). Les programmes datés ne se clôturent pas d'eux-mêmes après la date.
- Séance de test finale existante : Course (dernière semaine) et Force avec date (semaine de test,
  sauf rythme « En douceur », qui n'en a pas). HYROX et Hybride finissent par le jour de course,
  sans séance de test identifiée dans le code (à confirmer).
- La fusion entre appareils (`account.js`, `mergeKeys`) réunit `programs` **clé par clé** : deux
  appareils qui valident hors ligne deux disciplines différentes produisent deux programmes actifs.
  `past` est réuni par identifiant (`LOG_LISTS`).

**Ce qui change**

| Sujet                                   | Proposition                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| --------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Création                                | Refusée dès qu'un programme d'entraînement est actif (un seul ou une paire historique) ; la checklist affiche « Un programme est déjà en cours » avec un lien. L'étape « Aucun programme incompatible » d'Hybride, Course et HYROX devient ce cas général. Nutrition et Mentalité ne comptent pas.                                                                                                                                                                                                                   |
| Paires historiques                      | Aucun traitement de leurs données : le contrôle ne joue qu'à la création. Une paire est historique si ses deux programmes ont été validés avant la mise en ligne de la règle (`since` antérieur à cette date).                                                                                                                                                                                                                                                                                                       |
| Remplacement                            | Confirmation, puis clôture `replaced` de l'ancien et validation du nouveau **dans une seule écriture**, après la vérification de charge actuelle. Refusé tant qu'une paire historique est active (décision 19).                                                                                                                                                                                                                                                                                                      |
| Clôture d'un programme daté             | À partir de la date cible : bouton « Terminer mon programme », actif seulement si le résultat final est enregistré (Course et Force : séance de test ; HYROX et Hybride : chrono de course saisi ; Force « En douceur » : dernière séance prévue) ; confirmation explicite ; motif `completed`. Le verdict de l'objectif est affiché à part et n'influe pas sur le motif. Avant la date, ou sans résultat final : seul « Abandonner » est proposé, et le rappel hebdomadaire (décision 20) s'applique après la date. |
| Clôture d'un programme sans date        | « Terminer mon programme » (`completed`) ou « Abandonner » (`abandoned`), toujours avec confirmation. Jamais automatique.                                                                                                                                                                                                                                                                                                                                                                                            |
| Motif dans `past`                       | Champ `reason` : `completed`, `abandoned` ou `replaced`. Les entrées antérieures, sans motif, restent affichées « Arrêté le … » : on ne devine jamais un motif.                                                                                                                                                                                                                                                                                                                                                      |
| Format du journal                       | `reason` est un nouveau champ : `FORMAT` et `LOG_FORMAT` augmentent ensemble, `restoreLog` reprend `reason` par identifiant d'entrée de `past`, `old-tab.spec.js` est complété. Une seule montée, de 2 à 3, qui porte aussi les préférences Physique de B1 et la semaine du rappel (décisions 20 et 21, § 15).                                                                                                                                                                                                       |
| Anciens onglets                         | Onglet du lot 5 (format 2) : refuse déjà d'écrire un journal de format supérieur et demande un rechargement. Onglet plus ancien (sans marque) : refusé par `training_log_keep_format` côté serveur et réparé sur l'appareil par `restoreLog`. Avant la première écriture en format 3, un onglet ancien peut encore valider un programme sans connaître la règle : ce cas est traité comme une création concurrente.                                                                                                  |
| Archivage et consultation               | `past` sert déjà d'archive. Nouvelle section « Mes anciens programmes » (Dashboard), en lecture seule : discipline, dates, motif, réglages, séances rattachées par leur identifiant de plan, bilan de fin quand il existera.                                                                                                                                                                                                                                                                                         |
| `program-load.js`                       | Conservé pour les paires historiques. La fenêtre « Ta semaine serait chargée » ne pourra plus s'ouvrir pour une nouvelle paire ; son éventuel retrait sera une décision séparée, quand plus aucune paire n'existera.                                                                                                                                                                                                                                                                                                 |
| Créations concurrentes (interface)      | Si, après synchronisation, deux programmes d'entraînement sont actifs et que l'un au moins a été validé après la mise en ligne de la règle, la page affiche « Deux programmes ont été validés sur deux appareils : choisis celui à garder ». L'autre est clôturé `abandoned` sur décision du membre seulement ; rien n'est supprimé.                                                                                                                                                                                 |
| Protection serveur (lot 2, à concevoir) | Piste à auditer : table `programs` avec `status`, `reason` et un marqueur `legacy`, index unique partiel sur (`user_id`, `category`) pour `status = 'active'` et `legacy = false`, paires existantes marquées `legacy` par la migration. Points à prouver avant toute proposition : quelle copie fait foi (JSON ou table), absence de double écriture incohérente, comportement face à `training_log_keep_format`, à la copie de sécurité et à la fusion, tests concurrents réels.                                   |

### 14.3 Points techniques encore ouverts

1. ~~Test final de HYROX, Hybride et Force « En douceur »~~ : **tranché** (décision 18). Reste à
   vérifier au lot 1 où le chrono de course HYROX et Hybride est saisi aujourd'hui (séance du jour
   de course, records ou objectif) et comment le relier au programme sans en créer un faux.
2. ~~Remplacement dans une paire historique~~ : **tranché**, refusé (décision 19).
3. ~~Ordre entre D7 et le lot 1~~ : **tranché**, D7 d'abord (décision 21) ; audit au § 15, en
   attente de validation.
4. ~~Rappel hebdomadaire~~ : **tranché** (décision 20). Conséquence : la semaine du rappel doit
   être synchronisée, donc entrer dans le format 3 (§ 15).
5. **Affichage après la date cible.** Ce que chaque programme montre après sa dernière semaine
   n'a pas été vérifié page par page ; à auditer au début du lot 1.
6. **Garantie serveur.** Seulement après le lot 2 et son audit.

### 14.4 Plan de transition des membres existants

1. **Avant la mise en ligne du lot 1** : compter en lecture seule les comptes concernés (au
   15 décembre : 2 comptes en production). Aucune écriture.
2. **Mise en ligne** : aucune donnée modifiée. La date de mise en ligne devient la référence qui
   sépare paires historiques et créations nouvelles. Un membre avec une paire voit une fois, sur
   l'accueil, une note qui se ferme : « Tu suis deux programmes. Tu peux les mener à leur terme ;
   ensuite, un seul programme d'entraînement à la fois. »
3. **Pendant** : les deux programmes fonctionnent comme aujourd'hui (séances, validation,
   adaptation, charge cumulée). Toute création ou tout remplacement est refusé avec une
   explication.
4. **Clôture de l'un des deux** : par le membre, selon les règles 9 à 11 (`completed` après test
   et confirmation pour un programme daté, `completed` ou `abandoned` pour un programme sans
   date). Il passe dans « Mes anciens programmes » avec toutes ses séances ; l'autre continue sans
   changement.
5. **Ensuite** : le membre a un seul programme ; une nouvelle création reste refusée ;
   « Remplacer mon programme » devient possible.
6. **Lot 2** : les paires encore actives sont marquées historiques par la migration et restent
   acceptées par la base jusqu'à leur clôture.

Corrections par rapport à la version précédente : étape 2 (date de référence explicite), étape 3
(remplacement refusé pendant la paire, qui n'était dit qu'au § 14.2), étape 4 (règles de clôture
et motifs), étape 5 (« création d'un troisième » remplacé par « nouvelle création », car après une
clôture il n'en reste qu'un).

### 14.5 Critères de validation du lot 1

Les critères 1 à 9 de la version précédente sont tous conservés ; certains sont précisés (marqués
« renforcé »), les critères 10 à 17 sont nouveaux.

**Limites et paires**

1. Un membre sans programme d'entraînement peut en valider un ; un membre qui en a un ne peut pas
   en valider un second, sur les cinq pages ; l'explication est visible et accessible au clavier.
2. Un membre avec une paire historique (journal de test reproduisant le cas) garde ses deux
   programmes, leurs séances, leurs blocs, leurs identifiants `bloc-…` et leurs dates, avant et
   après rechargement.
3. _Renforcé_ — Après la clôture de l'un des deux, l'autre est inchangé, et toute nouvelle
   création est refusée tant qu'il est actif ; le remplacement devient possible.
4. _Nouveau_ (10) — Tant qu'une paire historique est active, création et remplacement sont
   refusés, avec explication.

**Clôture**

5. _Nouveau_ (11) — Un programme daté n'est jamais clôturé automatiquement, ni à sa date ni
   après ; « Terminer » n'apparaît qu'à partir de la date et après l'enregistrement de la séance
   de test finale, et demande une confirmation explicite.
6. _Nouveau_ (12) — Le motif `completed` est enregistré même si l'objectif n'est pas atteint ;
   le verdict de l'objectif est affiché séparément.
7. _Nouveau_ (13) — Un programme sans date n'est jamais clôturé automatiquement ; « Terminer » et
   « Abandonner » sont proposés à tout moment, avec confirmation.
8. _Nouveau_ (14) — Les trois motifs sont enregistrés et affichés distinctement ; une entrée
   ancienne sans motif s'affiche « Arrêté le … » ; un programme clôturé n'est plus compté comme
   actif nulle part (création, accueil, charge cumulée).
9. _Renforcé_ — Le remplacement ne perd aucune séance, aucun record, aucun refus de record,
   aucune séance commencée ; l'ancien programme apparaît dans « Mes anciens programmes » avec le
   motif `replaced`.

Ajouts liés aux décisions 18 à 20 (numérotés à la suite pour ne pas décaler les références) :

18. HYROX et Hybride : « Terminer » reste inactif tant qu'aucun chrono de course n'a été saisi par
    le membre, même après la date de course ; aucun chrono n'est estimé ni prérempli à sa place.
19. Force « En douceur » : la dernière séance prévue débloque « Terminer » ; aucun texte ne la
    présente comme un test de performance.
20. Rappel hebdomadaire : affiché sur l'accueil seulement pour un programme daté dont la date est
    passée sans résultat final ; jamais de fenêtre ni d'alerte du navigateur ; au plus une fois
    par semaine **pour le compte** (vu sur un appareil, il ne réapparaît pas sur un autre la même
    semaine, ni au rechargement) ; disparaît après clôture confirmée ou abandon ; revient la
    semaine suivante sinon.
21. Paire historique : le bouton « Remplacer » n'est pas proposé (ou est désactivé avec son
    explication) tant que les deux programmes sont actifs.

**Historique**

10. _Nouveau_ (15) — Après chaque type de clôture, les séances, résultats, réglages, dates et
    calendrier du programme sont présents à l'identique dans le journal et lisibles dans « Mes
    anciens programmes ».

**Indépendance**

11. _Renforcé_ — Le programme nutrition peut être validé en plus d'un programme d'entraînement
    ou d'une paire historique ; Mentalité aussi ; ni l'un ni l'autre ne compte dans la limite.

**Synchronisation et compatibilité**

12. _Renforcé_ — Deux appareils qui valident chacun un programme hors ligne : après
    synchronisation, les deux sont conservés et le choix est demandé ; rien n'est supprimé
    automatiquement ; une paire historique n'est jamais présentée comme un conflit.
13. _Renforcé_ — Anciens journaux (formats 0, 2 et 3) : aucune perte. Un onglet du lot 5 ouvert
    sur un journal de format 3 refuse d'écrire et demande un rechargement ; un onglet plus ancien
    qui réécrit `past` sans `reason` voit le motif restauré par identifiant (`old-tab.spec.js`).
14. _Nouveau_ (16) — La montée de format préserve les préférences Physique, les blocs en cours et
    leurs identifiants, et les séances validées (test sur un journal de format 2 contenant un bloc
    Physique en cours).
15. _Nouveau_ (17) — Un programme abandonné ou remplacé le jour même de sa validation garde ses
    séances sous l'identifiant `…~N`, comme aujourd'hui.

**Tests et vérification**

16. Tests existants : `program-load.spec.js` adapté seulement là où le comportement change à la
    demande du propriétaire, ce que le rapport du lot signalera test par test.
17. Vérification complète : lint, format, tests unitaires et les cinq navigateurs.

Hors du lot 1 : la garantie serveur et ses tests concurrents réels relèvent du lot 2 ; le lot 1 ne
la revendique pas.

## 15. Audit de D7 : format du journal et préférences Physique

Audit documentaire du 16 décembre 2026. **D7 est validée : option D, objet `config` (§ 15.8).** Le reste du chapitre attend la décision du
propriétaire (décision 21). Repères : **[code]** lu dans le dépôt, **[SQL]** lu dans
`supabase/migrations/` ou dans les fichiers de proposition, **[non vérifiable]** impossible à
confirmer sans accès à Supabase ou aux données.

### 15.1 Formulation exacte de D7

La feuille de route ne fait que citer D7 (§ 14.3, décision 21). Sa formulation exacte figure dans
le rapport du lot B (`../2026-12-16-physique-lot-b/rapport.md`, § 15, tableau des décisions) :

> | D7 | Schéma `prefs` du format 3 (§ 9.3) et `exercise` par exercice | Oui |

(colonnes : numéro, décision, recommandation de l'époque). Le § 9.3 de ce rapport propose :

```text
programs.physique = {
  since, settings (inchangés, ≤ 16), agenda, light, reviewed, progress,   // existant
  prefs: { engine, from, approach, phase, priorities, prefer, avoid, recovery }
}
items[].exercise = "leg-press"   // facultatif, identifiant de la bibliothèque
```

**Ce que D7 signifie réellement** : décider (1) où et sous quelle forme le journal garde les
choix Physique qui ne tiennent pas dans les réglages actuels (approche, phase, priorités par
muscle, exercices préférés et exclus, récupération, version du générateur et bloc de départ) ;
(2) si chaque exercice d'une séance enregistrée garde l'identifiant de la bibliothèque qui l'a
produit, pour que le volume par muscle se calcule sans deviner d'après le libellé. Depuis la
décision 21, D7 fixe aussi **tout le contenu du format 3** : `reason` des programmes clôturés et
semaine du rappel hebdomadaire s'y ajoutent.

### 15.2 État actuel du fonctionnement

**Stockage local** **[code]**

- Clé `luxa-fit-training-log-v1`, un seul objet JSON. Marque `FORMAT = 2`
  (`js/training-log.js`, ligne 13). Copie de sécurité `luxa-fit-training-safe-v1` (ligne 15),
  écrite par `account.js` (`saveSafeLog`, vers la ligne 248).
- Lecture : `readState` (ligne 317) garde le journal en mémoire tant que son texte ne change pas,
  puis `parseState` (vers la ligne 330) **normalise tout** : séances (`normalizeSession`,
  `normalizeItem` ligne 70), départs de blocs, programmes (`normalizeActive`, ligne 241), listes
  `records`, `past`, `vitals` et dictionnaires `declined`, `open`. La marque lue est gardée dans
  `format`.
- Écriture : `writeState` (ligne 359) **refuse** d'écrire si le journal lu a une marque supérieure
  à `FORMAT` (erreur `outdated`, « recharge la page »), puis réécrit **tout** le journal avec
  `format: FORMAT`. Conséquence directe : **tout champ que `normalize…` ne connaît pas disparaît à
  la première écriture**, quelle que soit la page qui écrit (accueil, Dashboard, autre programme).
- Un programme validé ne garde que `since`, `settings`, `agenda`, `light`, `reviewed` et
  `progress` (`normalizeActive`, lignes 241 à 253). Un programme clôturé (`normalizePast`,
  ligne 268) réutilise `normalizeActive` et ajoute `id`, `program`, `until`.
- `settings` (`normalizeSettings`, ligne 204) : au plus **16** entrées, clés de 1 à 24 lettres,
  valeurs **texte de 40 caractères au plus ou nombre**. Pas de liste, pas d'objet. Les entrées
  au-delà de 16 sont ignorées sans message.
- `activate` (ligne 406) remplace le programme et démarre son bloc ; `updateSettings` (ligne 422)
  fusionne des réglages sans changer `since`.

**Synchronisation** **[code]** (`js/account.js`)

- `LOG_FORMAT = 2` (ligne 38), toujours égal à `FORMAT`.
- `syncKind` (vers la ligne 461) : lit la ligne du compte ; **refuse** un compte de format
  supérieur (ligne 476) ; répare l'un par l'autre avec `restoreLog` ; puis, si l'appareil et le
  compte ont changé tous les deux, fusionne avec `mergeLog` par rapport à la dernière version
  synchronisée (`base`).
- `mergeLog` (vers la ligne 269) : séances par identifiant (la plus récente, `rev` compris) ;
  `records`, `past`, `vitals` par identifiant (`mergeList`) ; `declined`, `open`, `starts` clé
  par clé ; **`programs` clé par clé avec `mergeKeys`** (ligne 181) : pour un programme modifié
  des deux côtés, **l'objet entier de l'appareil local gagne** (le calendrier `agenda` est mis à
  part). Exemple concret : préférences changées sur le téléphone pendant que l'ordinateur
  enregistre un bilan traité (`reviewed`) ou une semaine allégée (`light`) : l'une des deux
  modifications est perdue.
- `restoreLog` (lignes 224 à 245) : n'agit que si le journal cible n'a **pas** de marque (onglet
  très ancien) et la source en a une. Il reprend : `rpe`, `measures`, `startedAt` des séances ;
  `progress` d'un programme de même `since` ; les listes et dictionnaires. **Limites pour le
  format 3** : il ne reprend pas les champs d'objets imbriqués qu'il ne cite pas ; dans
  `mergeList([], cible, source)`, l'entrée de la **cible** gagne, donc un `past` réécrit sans
  `reason` garderait la version sans motif ; une séance corrigée par l'ancien onglet perdrait ses
  `items[].exercise`.
- Envoi : `upsert` simple (ligne 448), **sans condition sur `updated_at`**. Deux appareils qui
  envoient presque en même temps : le dernier arrivé remplace la ligne, y compris la fusion faite
  par l'autre. Risque préexistant, déjà noté au backlog.

**Physique aujourd'hui** **[code]** (`js/physique-program.js`)

- Réglages figés à la validation (ligne 693) : `goal`, `experience`, `days`, `duration`,
  `equipment`, `priority` (`PROGRAM_FIELDS`, ligne 36), plus les réponses du rythme
  (`rhythm`, `sessions`, `rest`) et `rank` ; plus tard `nextRank`, `rankFrom`, `rankKept`.
  Jusqu'à **13** réglages sur 16.
- `programProfile` (lignes 38 à 46) relit ces réglages par-dessus le profil : modifier le profil
  ne change pas un programme validé.
- `priority` est **un seul** groupe parmi 9 choix (`athlete-profile.js`, lignes 26 à 35 :
  pectoraux, dos, épaules, bras…), sans niveau. Les priorités à trois niveaux sur 12 muscles du
  lot 6 n'ont donc **aucun** emplacement aujourd'hui.
- Bloc en cours : `Log.cycle("physique", …)` (ligne 526), identifiant `bloc-<départ>-<index>`
  calculé depuis `starts.physique`.

**Autres lecteurs de `programs.physique`** **[code]** : `program-lock.js` (bandeau),
`program-rhythm.js` (`read`), `program-load.js` (charge), `program-coach.js` et `member-home.js`
(bilan, accueil). Tous passent par `LuxaTrainingLog` : aucun ne lit le JSON directement.

### 15.3 Structure actuelle des préférences Physique

```text
programs.physique = {
  since: "AAAA-MM-JJ",
  settings: {                 // ≤ 16, texte ≤ 40 ou nombre
    goal, experience, days, duration, equipment, priority,
    rhythm, sessions, rest, rank, [nextRank, rankFrom, rankKept]
  },
  agenda?, light?, reviewed?, progress?
}
starts.physique = "AAAA-MM-JJ"            // départ des blocs
sessions[].items[] = { key, label, kind, done, actual, target, setReps? }   // key = id de la bibliothèque
past[] = { id, program, until, since, settings, agenda?, … }               // sans motif
```

Il n'existe **aucune** préférence Physique hors de `settings`. Les clés `key` des séances
Physique sont déjà les identifiants de la bibliothèque ; c'est Force, HYROX et Hybride qui
utilisent d'autres clés (`squat`, `acc-…`, `…-variante`).

### 15.4 Architectures possibles

Toutes respectent : aucune migration Supabase, une seule montée de format 2 → 3, aucun journal
réécrit d'avance (la marque passe à 3 à la première écriture du site à jour), bloc en cours
inchangé jusqu'à sa fin (`from` = bloc suivant).

**A. Objet `prefs` propre à Physique (D7 telle que rédigée)**

- Structure : `programs.physique.prefs = { engine, from, approach, phase, priorities, prefer,
avoid, recovery }` ; `items[].exercise` facultatif ; `past[].reason` ; semaine du rappel dans
  `programs.<p>.reminded`.
- Stockage : dans le programme validé ; suit le programme dans `past` à sa clôture.
- Restauration : `normalizeActive` apprend `prefs` (code propre à Physique dans un module
  commun) ; `restoreLog` reprend `prefs` d'un programme de même `since`, `reason` par identifiant
  de `past`, `exercise` par clé d'item.
- Synchronisation : comme aujourd'hui, programme entier par programme entier.
- Avantages : petit, déjà conçu, figé avec le programme (cohérent avec « modifier le profil ne
  change pas le programme »), historique des préférences gardé dans `past`.
- Inconvénients : la perte d'une modification concurrente sur le même programme reste possible
  (§ 15.2) ; chaque futur programme qui voudra ses préférences ajoutera son propre objet et une
  nouvelle montée de format.
- Risque de perte : moyen (fusion par programme entier).
- Évolution : moyenne.
- Programmes existants : aucun effet ; Physique sans `prefs` garde l'ancien générateur.

**B. Tout dans `settings`, limite relevée**

- Structure : `settings` passe de 16 à, par exemple, 32 entrées ; listes encodées en texte
  (`prefer: "incline-db,cable-fly"`, `prio: "sideDelts:2,calves:1"`).
- Stockage, restauration, synchronisation : comme les réglages actuels ; pas de nouveau champ,
  mais la montée de format reste nécessaire, car un onglet ancien tronquerait à 16 et rejetterait
  les textes de plus de 40 caractères.
- Avantages : réutilise `updateSettings` et la lecture actuelle.
- Inconvénients : encodage fragile, plafond de 40 caractères (12 exercices préférés n'y tiennent
  pas), validation dispersée, troncature silencieuse déjà problématique pour Hybride.
- Risque de perte : élevé (troncature, encodage).
- Évolution : faible. **Déconseillée.**

**C. Préférences au niveau du membre, hors programme**

- Structure : nouvelle clé de premier niveau `prefs: { physique: {…} }` dans le journal,
  fusionnée clé par clé (ajoutée à `LOG_MAPS`).
- Stockage : indépendant de la vie du programme ; réutilisable au programme suivant.
- Restauration : `restoreLog` reprend la clé entière.
- Synchronisation : clé par clé, plus fine que A.
- Avantages : le membre ne ressaisit pas ses préférences ; fusion plus fine.
- Inconvénients : une préférence changée en cours de bloc modifierait le programme en cours, ce
  qui contredit « bloc en cours cohérent jusqu'à sa fin » ; pour savoir quelles préférences ont
  produit un bloc passé, il faudrait les copier dans le programme de toute façon.
- Risque de perte : faible pour les préférences, mais risque de **changement involontaire** du
  programme en cours.
- Évolution : bonne pour un profil sportif, mauvaise pour l'historique des programmes.

**D. Objet `config` versionné pour tout programme, avec fusion par champ (A généralisée)**

- Structure :
  ```text
  programs.<p> = {
    since, settings (≤ 16, inchangés), agenda?, light?, reviewed?, progress?,
    config?: { v: 1, … },        // contenu défini par programme, normalisé par un schéma
    reminded?: "AAAA-Www"        // semaine du dernier rappel vu ou fermé (décision 20)
  }
  programs.physique.config = { v: 1, engine, from, approach, phase, priorities, prefer, avoid, recovery }
  past[] = { …, reason: "completed" | "abandoned" | "replaced" }
  sessions[].items[].exercise?   // identifiant de la bibliothèque, quand il diffère de key ou pour les autres programmes plus tard
  ```
- Stockage : dans le programme validé, figé avec lui, archivé dans `past`.
- Restauration : `training-log.js` tient un registre `CONFIG` (`{ physique: normalizePhysiqueConfig }`)
  ; un programme sans schéma garde `config` absent ; `restoreLog` reprend `config` et `reminded`
  d'un programme de même `since`, `reason` par identifiant, `exercise` par clé d'item.
- Synchronisation : `mergeLog` fusionne chaque programme **champ par champ** (`settings`,
  `config`, `light`, `reviewed`, `progress`, `reminded`) par rapport à `base`, au lieu de
  l'objet entier. La perte décrite au § 15.2 disparaît, sauf si le **même** champ change des deux
  côtés (le local gagne, comme aujourd'hui).
- Avantages : un seul emplacement pour tous les programmes (Hybride pourra y loger ce qui dépasse
  ses 16 réglages, HYROX ses choix de stations) **sans nouvelle montée de format** tant que le
  contenu reste dans `config` versionné ; fusion plus sûre ; correspondance directe avec une future
  colonne `config jsonb` de la table `programs` du lot 2.
- Inconvénients : plus de travail maintenant ; la modification de `mergeLog` touche toute la
  synchronisation et exige des tests à deux appareils supplémentaires ; un onglet du format 3
  ignorera une `config` de version supérieure (il faut alors la garder telle quelle, sans
  l'interpréter).
- Risque de perte : faible, à condition que `normalizeActive` **conserve** une `config` de
  version inconnue au lieu de la supprimer.
- Évolution : la meilleure des quatre.
- Programmes existants : aucun effet tant qu'ils n'ont pas de `config`.

**E. Table Supabase dédiée (pour mémoire)**

Une table `program_preferences` ou une colonne de la future table `programs` : demande une
migration, que la décision 14 et le lot 2 réservent à plus tard. Ce n'est pas une option pour le
format 3, mais c'est la destination naturelle de D au lot 2.

### 15.5 Comparaison

| Critère                           | A        | B            | C               | D                  |
| --------------------------------- | -------- | ------------ | --------------- | ------------------ |
| Conservation des données          | Bonne    | Mauvaise     | Bonne           | Très bonne         |
| Modification concurrente perdue   | Possible | Possible     | Rare            | Rare (même champ)  |
| Bloc en cours inchangé            | Oui      | Oui          | **Non garanti** | Oui                |
| Historique (`past`)               | Oui      | Oui          | Non sans copie  | Oui                |
| Montées de format futures évitées | Non      | Non          | Partiellement   | Oui (`config.v`)   |
| Autres programmes                 | Rien     | Hybride gêné | Rien            | Peuvent l'utiliser |
| Travail pour le lot 1 et B1       | Faible   | Faible       | Moyen           | Moyen à élevé      |
| Passage au lot 2 (table)          | Moyen    | Difficile    | Moyen           | Direct             |

### 15.6 Conséquences sur Supabase et le journal

- **Table `training_log`** **[SQL]** (`20261207000000_goals_training_log.sql`) : `user_id` clé
  primaire liée à `auth.users` avec suppression en cascade ; `data jsonb not null` avec
  `check (jsonb_typeof(data) = 'object')` ; `updated_at` tenu par le déclencheur
  `training_log_set_updated_at` (avant mise à jour). RLS actif, quatre politiques
  « propriétaire uniquement » pour `authenticated`, aucun droit pour `anon`. **Aucune** des
  options A à D ne change la table, ses contraintes, ses politiques ou ses droits : le format 3
  reste un objet JSON.
- **Déclencheur `training_log_keep_format`** **[SQL, fichier de proposition]**
  (`../2026-12-14-historique-sportif/protection-ancien-onglet.sql`) : avant mise à jour, refuse
  une marque absente ou inférieure à celle déjà enregistrée ; 2 → 3 est accepté, 3 → 2 refusé.
  Il n'agit pas à l'insertion (premier envoi d'un compte). **[non vérifiable]** Son installation
  en production a été annoncée par le propriétaire, mais il **ne figure pas** dans
  `supabase/migrations/` : la source de vérité du dépôt et la base divergent. Proposition : l'y
  ajouter plus tard sous forme de migration documentaire (sans la rejouer), avec ton accord.
- **Migration** : aucune pour D7. Avant la mise en ligne du format 3 : export de `training_log`
  par le propriétaire (sauvegarde), puis contrôle en lecture seule du nombre de comptes et de la
  marque actuelle de leurs journaux. **[non vérifiable]** Au 15 décembre : 2 comptes, aucun
  programme Physique ; chiffres non relus depuis.
- **Concurrence entre deux appareils** : inchangée par le format 3 (envoi `upsert` sans
  condition, § 15.2). Avec D, la fusion locale devient plus fine, mais la fenêtre entre lecture et
  envoi demeure. Correctif possible sans SQL : envoyer en mise à jour conditionnelle sur
  `updated_at` et refusionner si la ligne a changé. Hors D7, à décider séparément.
- **Taille** : `config` Physique ≈ 300 à 600 octets par programme ; `exercise` ≈ 15 octets par
  item ; négligeable devant les séances.

### 15.7 Compatibilité avec les anciennes versions

| Situation                                                         | Comportement attendu avec le format 3                                                                                                                                                    | Vérifié ?                                                                                     |
| ----------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| Journal de format 0 ou 2 ouvert par le site à jour                | Lu tel quel ; aucun champ inventé ; marque 3 écrite à la première modification                                                                                                           | Mécanisme **[code]** ; tests à écrire                                                         |
| Onglet du lot 5 ou du lot A (format 2) sur un journal de format 3 | `writeState` refuse d'écrire (« recharge la page ») ; `account.js` refuse le compte de format 3 ; rien n'est perdu                                                                       | **[code]** du lot 5 ; à rejouer avec le vrai code de `4759b5a`                                |
| Onglet antérieur au lot 5 (sans marque)                           | Envoi refusé par le déclencheur côté serveur ; sur l'appareil, `restoreLog` répare depuis la copie de sécurité, à condition d'être étendu à `config`, `reminded`, `reason` et `exercise` | Déclencheur **[SQL]**, installation **[non vérifiable]** ; extension de `restoreLog` à écrire |
| Retour arrière du code après des écritures en format 3            | Ne jamais republier un code de format 2 : il bloquerait tous les membres. Republier une version qui lit le format 3 et **conserve** les champs qu'elle n'utilise pas                     | Procédure du rapport du lot B, § 9.4                                                          |
| Bloc Physique en cours au moment du passage                       | Identifiant `bloc-…` inchangé (`starts.physique`) ; nouveau générateur à partir de `from` = bloc suivant ; séances déjà validées corrigées d'après leurs propres exercices               | **[code]** pour l'identifiant et les séances ; `from` à écrire                                |

### 15.8 Décision validée : option D, objet `config`

**Validée par le propriétaire le 16 décembre 2026.**

- Architecture : **option D**. Un objet `config` par programme, commun dans sa forme à tous les
  programmes ; chaque programme a le sien.
- Nom officiel : **`config`**. Le nom `prefs` n'apparaît plus que dans les citations historiques
  (D7 d'origine, option A, rapport du lot B § 9.3), conservées pour comprendre la décision.
- Les réglages propres à Physique restent propres à Physique ; les autres programmes adopteront
  `config` progressivement, chacun dans son lot.
- Le rapport du lot B (`../2026-12-16-physique-lot-b/rapport.md`, § 9.3 et D7) n'est pas réécrit :
  il reste le document d'origine. **Ce chapitre le remplace** pour le format 3.

La recommandation qui précédait cette décision (option D, avec A en repli) est tenue pour acquise.

### 15.9 Exigences obligatoires pour `config` (validées)

**Isolation**

1. Chaque programme a sa propre `config`, rangée dans **son** entrée (`programs.<programme>`).
   Modifier celle de Physique ne touche jamais celles de Course, Force, HYROX ou Hybride.
2. Une `config` reste rattachée à l'instance du programme qui l'a produite : même `since`. À la
   clôture, elle part avec le programme dans `past`.

**Versionnement**

3. `config.v` est un numéro propre à chaque programme, indépendant de `format`.
4. Une stratégie de migration est prévue d'une version de `config` à la suivante ; une ancienne
   version est lue ou migrée sans perdre ses informations compatibles.

**Fusion entre appareils**

5. Fusion **champ par champ** ; une modification indépendante sur un autre appareil n'est jamais
   écrasée ; une fusion superficielle des objets ne suffit pas.
6. Même champ modifié des deux côtés : règle **déterministe, documentée et testée**.
7. Modifications hors connexion et synchronisations différées prises en compte.
8. Suppressions représentées **explicitement**, pour qu'une ancienne version ne les réintroduise
   pas.
9. Fusion impossible sans risque de perte : **conflit détecté**, pas de choix silencieux.

**Champs inconnus**

10. Les champs ajoutés par une version plus récente sont conservés à la lecture et à la réécriture
    par une version qui ne les connaît pas.
11. Aucun objet n'est reconstruit en supprimant silencieusement des champs inconnus.
12. Les limites de compatibilité sont documentées (§ 15.12) ; on ne prétend jamais qu'une
    ancienne version préserve un champ si son code ne le permet pas.

### 15.10 Conception proposée de la fusion

_Principes validés (questions 3, 9 et 10, § 15.13 et § 15.15). Le détail des règles ci-dessous
reste une **proposition technique**, à confirmer pendant la conception du format 3._

**Point de départ vérifié dans le code** : la synchronisation garde déjà, pour le journal, une
copie de la dernière version synchronisée (`base`, `logBase` dans `account.js`, vers la
ligne 211), qui contient **les programmes complets** (sans `agenda`). Une fusion à trois versions
(base, appareil, compte) est donc possible champ par champ, **sans horloge** : on ne compare jamais
des heures d'appareils, qui peuvent être décalées (cas déjà couvert par `sync.spec.js`).

**Règles proposées**

| Élément                                                | Règle                                                                                                                                                                                                                                                          |
| ------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Programme présent des deux côtés, même `since`         | Fusion champ par champ (lignes suivantes).                                                                                                                                                                                                                     |
| `since` différent (programme revalidé sur un appareil) | Ce sont deux instances. L'instance de `since` le plus récent est le programme actif ; l'autre n'est jamais fusionnée avec elle. Si l'ancienne instance a été modifiée ailleurs après la base, un conflit est enregistré (exemple 6).                           |
| Programme clôturé d'un côté, modifié de l'autre        | **La clôture l'emporte** : elle est volontaire et confirmée. Le programme n'est pas ressuscité dans `programs` ; les modifications de l'autre appareil sont reportées dans son entrée de `past` quand elles sont compatibles, sinon un conflit est enregistré. |
| Champ de `settings` ou de `config` (valeur simple)     | Changé d'un seul côté par rapport à la base : ce côté gagne. Changé des deux côtés vers la **même** valeur : aucune difficulté. Changé des deux côtés vers des valeurs **différentes** : **conflit** (voir dessous).                                           |
| Dictionnaire déclaré dans le schéma (`priorities`)     | Fusion par sous-clé (un muscle = un champ).                                                                                                                                                                                                                    |
| Liste (`prefer`, `avoid`)                              | Valeur **atomique** : la liste entière est un champ. Fusionner élément par élément réintroduirait un exercice retiré sur l'autre appareil.                                                                                                                     |
| Suppression d'une préférence                           | Écrite comme `null` (« effacé volontairement »), jamais comme une clé retirée. `null` est une valeur comme une autre pour la fusion, donc une suppression et une modification concurrentes donnent un conflit, pas une réintroduction.                         |
| `reminded` (semaine du rappel)                         | Ne fait qu'avancer : la semaine la plus récente gagne, sans conflit.                                                                                                                                                                                           |
| `light` (semaines allégées)                            | Union des deux listes (une semaine allégée ne se « désallège » pas).                                                                                                                                                                                           |
| `reviewed`, `progress`                                 | Changé d'un seul côté : ce côté gagne ; des deux côtés : la règle des valeurs simples s'applique.                                                                                                                                                              |
| Champ inconnu du code qui fusionne                     | Traité comme une valeur opaque : même règle à trois versions, contenu jamais interprété ni supprimé.                                                                                                                                                           |
| Base absente, corrompue ou incohérente                 | **Aucune fusion automatique destructive** (question 10) : ni l'appareil ni le compte n'est écrasé ; les deux versions sont gardées et une récupération est proposée au membre (§ 15.15). Valeurs identiques des deux côtés : rien à faire.                     |

**Conflit** (exigence 9, question 9 validée) : les **deux** valeurs sont gardées dans une liste
`conflicts` du programme, synchronisée. La valeur de l'appareil qui fait la fusion (l'appareil
utilisé) est affichée **provisoirement**, sans être tenue pour validée ; la page présente les deux
valeurs et le membre choisit. L'autre valeur n'est retirée qu'après ce choix. Un conflit non résolu
reste enregistré et est présenté de nouveau. Détail au § 15.15.

**Exemples** (P = Physique ; A = téléphone, B = ordinateur ; « base » = dernière version
synchronisée par les deux)

| #   | État initial (base)                                 | Appareil A                                                      | Appareil B                                   | Résultat après synchronisation                                                                                                                                                                                                     |
| --- | --------------------------------------------------- | --------------------------------------------------------------- | -------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | `phase: "masse"`, `reviewed: "bloc-…-0\|2"`         | `phase: "seche"`                                                | bilan traité : `reviewed: "bloc-…-0\|3"`     | `phase: "seche"` **et** `reviewed: "…\|3"`. Aujourd'hui, l'un des deux serait perdu.                                                                                                                                               |
| 2   | `phase: "masse"`                                    | `phase: "seche"`                                                | `phase: "maintien"`                          | Conflit. Les deux valeurs sont dans `conflicts` ; valeur provisoire : celle de l'appareil qui fait la fusion, non validée ; question posée au membre.                                                                              |
| 3   | `phase: "masse"`                                    | `phase: "seche"`                                                | `phase: "seche"`                             | `phase: "seche"`, aucun conflit.                                                                                                                                                                                                   |
| 4   | `priorities: { calves: 2 }`                         | `priorities.calves: null` (retirée)                             | `priorities.calves: 1`                       | Conflit sur `priorities.calves` (`null` contre 1). Sans `null`, B réintroduirait la priorité en croyant la créer.                                                                                                                  |
| 5   | `priorities: { calves: 2 }`                         | `priorities.sideDelts: 1`                                       | `priorities.calves: 1`                       | `{ calves: 1, sideDelts: 1 }`, aucun conflit (deux sous-clés différentes).                                                                                                                                                         |
| 6   | P `since: 01/03`, `prefer: [x]`                     | abandonne P puis valide un nouveau P `since: 10/03`             | hors ligne : `prefer: [x, y]` sur l'ancien P | Actif : le P du 10/03. L'ancien P est dans `past` (`abandoned`) ; la modification de B n'est pas appliquée au nouveau P ; conflit signalé : « une préférence modifiée sur un autre appareil concernait ton ancien programme ».     |
| 7   | P actif                                             | « Terminer » confirmé → `past` (`completed`)                    | hors ligne : `avoid: [z]`                    | P reste clôturé ; `avoid: [z]` est reporté dans son entrée de `past` (aucune incidence sur un programme actif). Aucun retour de P dans `programs`.                                                                                 |
| 8   | B hors ligne 5 jours ; base = état d'il y a 5 jours | 3 modifications de champs différents                            | 1 modification d'un 4ᵉ champ                 | Les 4 modifications sont gardées : la base de B est ancienne mais reste la référence commune. Les séances validées de part et d'autre sont réunies comme aujourd'hui.                                                              |
| 9   | Compte au format 3 avec `config`                    | appareil au format 2 (journal local sans `config`), site à jour | —                                            | Le site à jour lit le local (format 2) et le compte (format 3) ; la `config` du compte est présente d'un seul côté par rapport à une base qui ne l'a pas : elle est gardée. Marque finale : 3.                                     |
| 10  | Journal au format 3 avec `config`                   | ancien onglet du lot 5 rouvert                                  | —                                            | Il refuse d'écrire (« recharge la page ») : rien n'est perdu. Onglet antérieur au lot 5 : il réécrit sans `config` ; refusé par le serveur ; sur l'appareil, `restoreLog` remet `config` depuis le compte ou la copie de sécurité. |
| 11  | Journal abîmé sur l'appareil (texte illisible)      | —                                                               | —                                            | `parseState` ignore le journal illisible sans casser la page ; la synchronisation repart du compte ; la copie de sécurité sert si le compte n'a pas encore reçu la dernière écriture.                                              |
| 12  | Ligne du compte lue par A et B à la même version    | A fusionne et envoie                                            | B fusionne et envoie juste après             | Aujourd'hui : l'envoi de B **remplace** celui de A (`upsert` sans condition). Validé (question 8, lot S, § 16) : envoi conditionnel ; B voit que la ligne a changé, relit, refusionne avec la version de A, puis envoie.           |

### 15.11 Structure indicative du format 3

_Indicative : les questions 3 à 10 peuvent encore la modifier. Aucune valeur n'est définitive._

```text
{
  format: 3,
  sessions: [ { …champs actuels…,
                items: [ { key, label, kind, done, actual, target, setReps?,
                           exercise? } ] } ],          // identifiant de la bibliothèque (question 5)
  starts: { physique: "AAAA-MM-JJ", … },               // inchangé : identifiants bloc-… préservés
  programs: {
    physique: {
      since, settings: { …≤ 16, inchangés… },          // lus par rythme, rang, charge
      agenda?, light?, reviewed?, progress?,           // inchangés
      config?: {
        v: 1,                                          // version de la config Physique
        engine: 2, from: 3,                            // générateur et premier bloc concerné
        approach: "powerbuilding", phase: "masse",
        priorities: { sideDelts: 2, calves: 1 },       // fusion par muscle ; null = retirée
        prefer: ["incline-db"], avoid: null,           // listes atomiques ; null = vidée volontairement
        recovery: "normale",
        …champs inconnus conservés tels quels…
      },
      reminded?: "2027-W05",                           // semaine du rappel vu ou fermé (question 4)
      conflicts?: [ { id, field: "config.phase", base: "masse",
                      values: ["seche", "maintien"] } ]   // les deux valeurs, jusqu'au choix (question 9)
    },
    running: { since, settings, … }                    // sans config tant que son lot ne l'ajoute pas
  },
  past: [ { id, program, until, since, settings, config?, …,
            reason?: "completed" | "abandoned" | "replaced" } ],   // absent sur les entrées anciennes
  records, vitals, declined, open                      // inchangés
}
```

**Cohabitation**

- **Motifs de clôture** : `reason` vit dans `past`, jamais dans `programs` : actif = présent dans
  `programs`, motif = attribut d'une clôture (exigence 12 du § 14.1).
- **Rappel** : `reminded` dans le programme actif ; il part avec lui dans `past`, où il ne sert plus.
- **Identifiants d'exercice** : facultatifs ; une séance sans `exercise` reste lue par sa clé,
  comme aujourd'hui (Physique utilise déjà les identifiants de la bibliothèque comme clé).
- **Séances déjà validées** : jamais réécrites pour ajouter `exercise` ; elles restent valides.
- **Blocs Physique existants** : `starts.physique` et l'identifiant `bloc-…` ne changent pas ; un
  programme sans `config` garde l'ancien générateur ; `config.from` désigne le bloc suivant.
- **Conservation des champs inconnus** : `normalizeActive` validera les champs connus de `config`
  et recopiera les autres tels quels (avec une taille maximale, pour qu'un journal corrompu ne
  grossisse pas sans fin). Une `config` dont `v` dépasse la version connue est conservée entière
  et le programme concerné est affiché en lecture seule avec « recharge la page ».

**Migration entre versions de `config`** : à la lecture, une fonction par palier
(`v1 → v2`, `v2 → v3`…) transforme une ancienne `config` ; la version migrée n'est écrite qu'à la
prochaine modification du membre ; les champs sans équivalent sont gardés tels quels. On
n'augmente `v` que pour un changement **incompatible** ; un champ ajouté ne demande pas de
nouvelle version, puisque les anciennes versions le conservent.

### 15.12 Limites de compatibilité (exigence 12)

| Version du site                    | Peut-elle préserver `config`, `reason`, `reminded`, `exercise` ?                                                                                                                                                                                                                                                                                                                        |
| ---------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Format 3, même version de `config` | Oui.                                                                                                                                                                                                                                                                                                                                                                                    |
| Format 3, `config` plus récente    | Oui pour les champs inconnus (recopiés) ; une `config` de version supérieure est gardée entière mais pas interprétée.                                                                                                                                                                                                                                                                   |
| Lot 5 et lot A (format 2)          | **Non** : leur code supprime ces champs. Protection : ils **refusent d'écrire** un journal de format 3, donc ne peuvent rien effacer.                                                                                                                                                                                                                                                   |
| Antérieure au lot 5 (sans marque)  | **Non** : leur code supprime ces champs et ne connaît pas la marque. Protection : refus du serveur (déclencheur, installation non vérifiable ici) et réparation sur l'appareil par `restoreLog`, à étendre aux nouveaux champs. Si ni le compte ni la copie de sécurité n'ont la dernière écriture, cette écriture est perdue sur cet appareil : limite connue, déjà vraie aujourd'hui. |

### 15.13 Questions du § 15.9 d'origine : décisions

| #   | Question (résumé)                               | Statut                                                         |
| --- | ----------------------------------------------- | -------------------------------------------------------------- |
| 1   | Architecture A ou D                             | **Validée** : D (§ 15.8)                                       |
| 2   | Nom de l'objet                                  | **Validée** : `config` (§ 15.8)                                |
| 3   | Fusion champ par champ dans le format 3         | **Validée**                                                    |
| 4   | Semaine du rappel synchronisée                  | **Validée** par la décision 20 (§ 14.1)                        |
| 5   | `items[].exercise` commun à tous les programmes | **Validée**, avec précisions                                   |
| 6   | Contenu de la `config` Physique                 | **Validée** ; sens de `priorities` et `from` à figer (§ 15.16) |
| 7   | Déclencheur ajouté à `supabase/migrations/`     | **Ouverte**, non bloquante (recommandation : au lot 2)         |
| 8   | Envoi conditionnel vers Supabase                | **Validée** : lot S séparé, avant le lot 1 (§ 16)              |
| 9   | Même champ modifié sur deux appareils           | **Validée**, avec précisions (§ 15.15)                         |
| 10  | Appareil sans historique de synchronisation     | **Validée**, avec précisions (§ 15.15)                         |

**Question 3 — Fusion champ par champ. Validée.** Intégrée dès le format 3. Chaque appareil est
comparé à la dernière version partagée connue ; les modifications indépendantes sont gardées ; les
modifications concurrentes d'un même champ sont détectées ; aucune modification n'est écrasée en
silence ; suppressions explicites ; champs inconnus préservés ; les horodatages locaux ne sont pas
l'arbitre principal ; fusion déterministe et couverte par des tests.

**Question 5 — `items[].exercise`. Validée.** Champ facultatif, commun à tous les programmes.

- Physique est le premier et, à cette étape, le seul programme à le renseigner.
- Force, HYROX et Hybride gardent leur fonctionnement actuel.
- Aucune séance déjà validée ne reçoit d'identifiant après coup.
- Aucun identifiant n'est déduit d'un nom approximatif ; en cas de doute, le champ reste absent.
- `pick()`, `find()` et les autres utilisateurs de la bibliothèque ne changent pas sans audit et
  validation (l'empreinte de `pick` reste vérifiée par `exercise-library.unit.mjs`).
- Conséquence technique : `normalizeItem` (`training-log.js`, ligne 70) devra accepter `exercise`
  seulement s'il désigne un identifiant **connu** de la bibliothèque. Un identifiant inconnu d'une
  version plus récente est un cas à trancher à la conception : le conserver tel quel (exigence 10)
  sans l'utiliser dans les calculs.

**Question 6 — Contenu de la `config` Physique. Validée.** Liste du rapport du lot B : `engine`,
`from`, `approach`, `phase`, `priorities`, `prefer`, `avoid`, `recovery`. Un champ compatible
ajouté plus tard n'augmente pas `config.v` ; une modification incompatible l'augmente et exige une
migration explicite. Les champs inconnus ne sont jamais supprimés. Le sens de `priorities` et
`from` est examiné au § 15.16 avant d'être figé.

**Question 7 — Déclencheur dans le dépôt. Ouverte, non bloquante.** Recommandation inchangée :
l'ajouter à `supabase/migrations/` au lot 2, avec la resynchronisation de l'historique des
migrations. Rien à faire pour le lot S, le lot 1 ou B1.

**Question 8 — Envoi conditionnel. Validée.** Lot technique séparé (lot S), réalisé et validé
**avant** le lot 1. Plan au § 16 ; il ne commence pas avant ton accord.

**Question 9 — Même champ modifié sur deux appareils. Validée** (règles au § 15.15).

**Question 10 — Appareil sans historique fiable. Validée** (règles au § 15.15).

### 15.14 Risques techniques encore ouverts

1. **`mergeLog`** reste le point le plus sensible : tests à deux appareils pour chacun des
   12 exemples du § 15.10, plus les cas du § 15.15, et rejeu du vrai code du lot 5.
2. **Envoi non conditionnel** (exemple 12) : traité par le lot S, avant le lot 1.
3. **Déclencheur hors du dépôt** : installation en production non vérifiable ici (question 7).
4. **Champs inconnus recopiés** : une taille maximale est nécessaire sans tronquer une vraie
   `config` future.
5. **Interfaces de conflit et de récupération** : à concevoir (accessibles, en français, 320 px).
6. **Programme clôturé et modifié ailleurs** (exemple 7) : la règle de fusion de `past`, qui
   tient aujourd'hui ses entrées pour immuables, doit évoluer pour ces seuls cas.
7. **Profil, performances et temps HYROX** : ils ne sont pas fusionnés mais départagés par
   l'heure de l'appareil (`localIsNewer`, `account.js`, ligne 172). Les principes validés pour
   le journal (pas d'horloge locale comme arbitre, pas d'écrasement sans base fiable) ne s'y
   appliquent pas encore. Le lot S les protège contre l'écrasement concurrent, mais pas contre ce
   départage : à décider (§ 16.8).
8. **Données de production** : non relues depuis le 15 décembre ; contrôle en lecture seule
   prévu avant toute mise en ligne.

### 15.15 Exigences de synchronisation et de résolution des conflits (validées)

**Validé (questions 3, 9 et 10)**

1. Chaque appareil est comparé à la **dernière version partagée** connue (`base`).
2. Modifications indépendantes : toutes gardées.
3. Même champ modifié différemment des deux côtés : **conflit détecté** par comparaison à la base.
   - Les deux valeurs sont conservées.
   - La valeur de l'appareil utilisé est affichée provisoirement, sans être tenue pour validée.
   - Les deux valeurs sont présentées au membre, qui choisit explicitement.
   - L'autre valeur n'est retirée qu'après ce choix.
   - Un conflit non résolu reste enregistré et est présenté de nouveau.
4. Interdits : choisir en silence la dernière valeur reçue ; départager par l'heure locale ;
   perdre la valeur non retenue avant le choix ; créer une boucle de synchronisation.
5. Trois états d'appareil distingués :
   1. **base fiable** : fusion à trois versions normale ;
   2. **sans historique** de synchronisation ;
   3. **historique corrompu ou incohérent**.

   Dans les états 2 et 3 : la version locale n'est pas tenue pour la bonne, le compte n'est pas
   écrasé, aucune fusion à l'aveugle, données locales et distantes conservées, conflit ou
   récupération signalé, résolution sûre proposée. **Aucune fusion automatique destructive.**

**Proposition technique (à concevoir et valider)**

- **Pas de boucle** : un conflit a un identifiant stable (programme, instance `since`, champ).
  Deux appareils qui détectent le même conflit produisent la même entrée, réunie par identifiant :
  pas de doublon, pas de nouvel envoi. Un envoi n'a lieu que si la fusion diffère de la version du
  compte (aujourd'hui, l'envoi part dès que le type est marqué modifié).
- **Résolution** : le choix du membre écrit la valeur retenue et retire l'entrée de `conflicts` ;
  ce retrait est une modification ordinaire, fusionnée comme les autres (retiré d'un côté par
  rapport à la base = retiré).
- **Base fiable** : `meta.base.log` présent, lisible, de la forme attendue, écrit en même temps que
  `meta.synced.log` (c'est le cas aujourd'hui : `markSynced`, `account.js`, ligne 133), et
  appartenant au compte connecté (`owner`). Proposition : enregistrer avec la base la version du
  compte (`updated_at`) à laquelle elle correspond, et la tenir pour incohérente si les deux ne
  concordent pas.
- **États 2 et 3** : si l'appareil n'a rien en local, la version du compte est simplement adoptée
  (rien n'est perdu). Si le compte n'a pas de ligne, la version locale est envoyée par création
  (rien n'est écrasé). Si les deux existent et diffèrent : la synchronisation de ce type est
  suspendue ; la page Compte affiche « Récupération nécessaire » avec trois choix : garder la
  version du compte, garder celle de l'appareil, ou réunir les deux (ajouts des deux côtés gardés,
  chaque différence présentée comme un conflit). Tant que le membre n'a pas choisi, aucune des
  deux versions n'est modifiée.
- **Portée** : journal, objectifs et nutrition (les trois types fusionnés). Pour le profil, les
  performances et les temps HYROX, voir le risque 7 du § 15.14.

**Critères de validation du format 3 (fusion et conflits)**

1. Les 12 exemples du § 15.10 donnent le résultat attendu, chacun dans un test à deux appareils.
2. Même champ modifié des deux côtés : les deux valeurs sont dans le journal des deux appareils
   après synchronisation, la question est posée, et elle revient tant qu'elle n'est pas résolue.
3. Après résolution, l'autre valeur disparaît sur les deux appareils, sans nouveau conflit.
4. Deux synchronisations successives sans modification n'envoient rien (pas de boucle).
5. Aucun test ne dépend de l'heure des appareils (horloges décalées dans `sync.spec.js`).
6. Appareil sans base, avec des données locales différentes du compte : aucune donnée modifiée
   d'un côté ni de l'autre avant le choix du membre ; chacun des trois choix donne le résultat
   annoncé.
7. Base corrompue (texte illisible, forme invalide, compte différent) : traitée comme l'état 3.
8. Suppression explicite (`null`) contre modification : conflit, jamais réintroduction.
9. Champ inconnu dans `config` : conservé après lecture, fusion et réécriture.

### 15.16 `priorities` et `from` : définitions à figer

**Définitions d'origine** (rapport du lot B, § 9.3 et 9.4, recopiées) :

- `priorities: { sideDelts: 2, calves: 1 },   // 1 = élevée, 2 = très élevée ; absent = normale`
- `from: 3,                     // index du premier bloc généré par le moteur`
- « le moteur ne s'applique qu'à partir de `prefs.from` = index du **bloc suivant** » ; « un
  nouveau programme validé avec le lot B commence avec `from: 0` ».

**Cohérence avec le code actuel**

- Les blocs Physique durent 4 semaines (`WEEKS`, `physique-program.js`, ligne 310). L'index de
  bloc vient de `Log.cycle("physique", 4)` (ligne 526) : `index = floor(semaines écoulées / 4)`
  depuis `starts.physique`, et l'identifiant est `bloc-<départ>-<index>`
  (`training-log.js`, `cycle`, ligne 376).
- `activate` écrit `starts.physique = since` ; `abandon` retire les deux. Pour un programme
  validé, l'index est donc compté depuis sa date de validation.
- Les 12 clés de muscles existent : `LuxaPhysiqueEngine.MUSCLES` (`physique-engine.js`,
  ligne 9) : `chest`, `back`, `frontDelts`, `sideDelts`, `rearDelts`, `biceps`, `triceps`,
  `quads`, `hamstrings`, `glutes`, `calves`, `abs`.
- La priorité actuelle est `settings.priority`, **un groupe parmi 9** (`athlete-profile.js`,
  lignes 26 à 35), sans niveau, et certains groupes couvrent plusieurs muscles (« bras »,
  « épaules », « fessiers et ischio-jambiers »).
- Physique recalcule son programme à chaque affichage : une `config` modifiée change aussitôt
  les séances calculées, y compris celles du bloc en cours.

**Définitions proposées**

- `priorities` : dictionnaire dont les clés sont les 12 clés de `MUSCLES` ; valeur `1` (élevée),
  `2` (très élevée) ou `null` (retirée volontairement). Absent ou `null` = normale : même effet
  sur le programme, la différence ne sert qu'à la fusion. Toute autre valeur est ignorée par le
  calcul mais conservée telle quelle si la clé est inconnue (muscle ajouté par une version
  future).
- `from` : index de bloc, au sens de `Log.cycle("physique", 4)` compté depuis `starts.physique` de
  la **même instance** du programme (même `since`), à partir duquel le nouveau moteur génère les
  séances. Écrit une fois, à la première `config`, puis jamais modifié. `0` pour un programme
  validé avec le nouveau moteur ; index du bloc suivant pour un programme déjà en cours.

**Exemple** (programme validé le 4 janvier 2027, `config` ajoutée pendant le bloc 2, donc à
partir du bloc 3, le 1er mars 2027) :

```text
programs.physique = {
  since: "2027-01-04",
  settings: { goal: "masse", experience: "intermediaire", days: 4, duration: 60,
              equipment: "salle", priority: "epaules", rhythm: "equilibre",
              sessions: 4, rest: "37", rank: "silver" },          // inchangés
  config: {
    v: 1,
    engine: 2,
    from: 3,                                  // blocs 0 à 2 : ancien générateur ; 3 et suivants : moteur
    approach: "powerbuilding",
    phase: "masse",
    priorities: { sideDelts: 2, rearDelts: 1, calves: 1 },   // autres muscles : normale
    prefer: ["incline-db"],
    avoid: ["barbell-row"],
    recovery: "normale"
  }
}
```

(`incline-db` et `barbell-row` sont des identifiants réels de la bibliothèque.)

**Ambiguïtés restantes** (à trancher avant de figer)

1. **Quand une préférence modifiée prend effet.** `from` ne dit que le premier bloc du moteur.
   Comme le programme est recalculé à chaque affichage, changer `phase` ou `priorities` au milieu
   d'un bloc modifierait le bloc en cours, contrairement à la règle « bloc en cours inchangé ».
   Options : (a) une modification ne vaut qu'à partir du bloc suivant, enregistrée avec l'index
   de ce bloc (par exemple `pending: { block: 5, phase: "seche" }`, appliqué au calcul à partir du
   bloc 5, sans écriture au changement de bloc) ; (b) préférences modifiables seulement entre deux
   blocs ; (c) effet immédiat, accepté. Recommandation : **(a)**.
2. **Unité de `from`.** Un index dépend de la durée du bloc (4 semaines). Si cette durée change un
   jour, le même index désignerait une autre date. Options : (a) index, avec la durée du bloc
   figée dans la version 1 de `config` (la changer serait une modification incompatible) ;
   (b) date du premier jour du bloc. Recommandation : **(a)**, qui garde la définition du lot B,
   en l'écrivant explicitement.
3. **`engine`.** Le site ne gardera pas toutes les versions du générateur. `engine` ne peut donc
   distinguer que « ancien générateur » et « moteur » ; une amélioration ultérieure du moteur
   s'appliquerait aussi au bloc en cours, sauf règle de prise d'effet comme au point 1.
   Recommandation : `engine` = 2 signifie « moteur du lot B » ; une évolution du moteur prend
   effet au bloc suivant par le même mécanisme qu'au point 1.
4. **Ancienne priorité `settings.priority`.** Faut-il pré-remplir `priorities` à partir d'elle ?
   La correspondance d'un groupe vers plusieurs muscles est un choix, pas une certitude.
   Recommandation : ne rien convertir automatiquement ; le questionnaire peut proposer le groupe
   actuel comme suggestion, enregistrée seulement si le membre la confirme. `settings.priority`
   reste inchangé et n'est plus lu dès qu'une `config` existe.
5. **Nombre de priorités.** Rien ne limite le nombre de muscles en priorité « très élevée ».
   Recommandation : aucune limite dans les données ; une limite d'affichage et de calcul (par
   exemple 3 muscles « très élevée ») se décide avec les fourchettes de volume (D8).

## 16. Lot S : envoi conditionnel vers Supabase (plan, non commencé)

Validé dans son principe (question 8) ; **ne commence qu'avec ton accord explicite**. Il précède
le lot 1.

### 16.1 Objectif et périmètre

- Ne plus remplacer une ligne du compte sans vérifier qu'elle n'a pas changé depuis sa lecture.
- Détecter l'écriture concurrente, relire, refusionner (ou redécider pour les types non
  fusionnés), puis renvoyer, un nombre limité de fois.
- Périmètre : les **six** types synchronisés (`profiles`, `performances`, `hyrox_race_data`,
  `training_goals`, `training_log`, `nutrition`), tous envoyés aujourd'hui par le même `upsert`.
- Hors périmètre : format 3, fusion champ par champ, `config`, conflits affichés, récupération
  (lot 1 et B1) ; aucune migration SQL.

### 16.2 Fichiers et fonctions à auditer **[code]**

| Fichier                                                                                                                                                                                    | Éléments                                                                                                                                                                                                                                                                                                                                        |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `js/account.js`                                                                                                                                                                            | `upsert` (ligne 448) et `PUSHES` (450 à 457) ; `pushProfile` (537), `pushPerformance` et `sendPerformance` (549 et suivantes, avec leurs replis 23514, 23502, PGRST204) ; `syncKind` (vers 461) ; `markSynced` (133) ; `localIsNewer` (172) ; `runSync`, `syncAll` (588 à 630) ; `schedule` (632) ; `signOut` (727) et `deleteRemoteData` (775) |
| `tests/fixtures.js`                                                                                                                                                                        | faux Supabase (lignes 41 à 160) : `update` ne renvoie aujourd'hui aucune ligne, ne connaît ni `insert` ni l'erreur `23505`, et ne simule pas le déclencheur de format                                                                                                                                                                           |
| `tests/sync.spec.js`, `tests/old-tab.spec.js`, `tests/account.spec.js`, `tests/optional-performances.spec.js`, `tests/goal-performance.spec.js`, `tests/nutrition.spec.js` (table absente) | comportements à garder                                                                                                                                                                                                                                                                                                                          |
| Migrations                                                                                                                                                                                 | `set_updated_at` (`20261205000000_luxa_fit_init.sql`, ligne 13) et ses déclencheurs sur les six tables **[SQL vérifié]**                                                                                                                                                                                                                        |

### 16.3 Mécanisme retenu (proposition)

**Comparer puis écrire, en une seule instruction, sur `updated_at`.**

1. `syncKind` lit la ligne et garde son `updated_at` **exactement tel que reçu** (texte). Il ne
   doit jamais passer par un `Date` du navigateur, qui tronquerait les microsecondes et ferait
   échouer la comparaison.
2. Ligne existante : mise à jour filtrée sur l'utilisateur **et** sur cet `updated_at`, en
   demandant la ligne modifiée en retour.
   - Une ligne renvoyée : succès ; `markSynced` comme aujourd'hui.
   - Aucune ligne : la ligne a changé entre la lecture et l'écriture (ou a disparu). Relire : si
     elle existe avec une autre version, recommencer `syncKind` (fusion ou décision refaite) ; si
     elle a disparu, voir 16.6 ; si elle a la même version, c'est un refus de droits : erreur.
3. Ligne absente à la lecture : **création** (pas `upsert`). Erreur `23505` (clé déjà prise) : un
   autre appareil l'a créée entre-temps ; relire et recommencer.
4. Au plus **3 tentatives** par synchronisation ; ensuite, le type reste marqué « à envoyer », le
   message habituel s'affiche, et l'envoi est retenté à la prochaine modification ou au retour du
   réseau. Pas de boucle infinie : chaque tentative relit la dernière version.
5. Aucun envoi si le résultat de la fusion est identique à la version du compte (évite de changer
   `updated_at` pour rien et de relancer l'autre appareil).

**Pourquoi c'est atomique** **[SQL, comportement standard de PostgreSQL]** : une mise à jour
`… where user_id = … and updated_at = …` verrouille la ligne ; si une autre transaction l'a
modifiée entre-temps, PostgreSQL réévalue la condition sur la nouvelle version (niveau
d'isolement par défaut, lecture validée) et ne modifie rien. C'est une comparaison suivie d'une
écriture **indivisible**, au niveau de la ligne. **Limite** : la garantie repose sur un
`updated_at` différent à chaque écriture. Le déclencheur `set_updated_at` y écrit `now()`, l'heure
de début de la transaction, à la microseconde : deux écritures successives ne peuvent avoir la même
valeur que si l'horloge du serveur ne progresse pas entre elles. C'est en pratique exclu, mais ce
n'est pas une preuve formelle ; une colonne `version` incrémentée à chaque écriture le serait, au
prix d'une migration (§ 16.7).

**Ce qui reste à vérifier dans la documentation de `supabase-js` et sur un projet de test (jamais
en production)** : la réponse exacte d'une mise à jour qui ne touche aucune ligne quand on demande
la ligne en retour, la comparaison d'un `timestamptz` transmis en texte, et le code d'erreur d'une
création en double. Les tests automatiques n'utilisent que le faux Supabase : ils prouvent la
logique du site, pas le comportement exact de l'API réelle.

### 16.4 Compatibilité avec `training_log_keep_format`

- Une mise à jour conditionnelle déclenche les mêmes déclencheurs qu'aujourd'hui : le refus de
  format (`P0001`) reste levé avant toute modification et remonte comme une erreur, **sans**
  nouvelle tentative (ce n'est pas un conflit de version).
- Une mise à jour qui ne touche aucune ligne ne déclenche aucun déclencheur : ni refus de format,
  ni nouvelle ligne dans `performance_history`.
- La création (ligne absente) n'est pas vue par ce déclencheur, comme aujourd'hui avec `upsert`.

### 16.5 Scénarios de test

Le faux Supabase est étendu : mise à jour avec plusieurs filtres renvoyant les lignes modifiées,
création avec erreur `23505`, crochet de test qui modifie la ligne entre la lecture et l'écriture
(`window.__fakeSupabaseBeforeWrite`), simulation du refus de format.

1. Deux appareils, journal : B écrit entre la lecture et l'écriture de A ; A relit, refusionne,
   renvoie ; le compte contient les séances des deux.
2. Même chose pour objectifs et nutrition.
3. Profil, performances, temps HYROX : écriture concurrente détectée, décision refaite sur la
   nouvelle version ; jamais d'écrasement sans relecture.
4. Conflit répété 3 fois : type laissé « à envoyer », message affiché, aucune donnée perdue, envoi
   réussi à la tentative suivante (réseau revenu).
5. Création concurrente (`23505`) : relecture et fusion.
6. Refus de format simulé : erreur affichée, données locales gardées, aucune nouvelle tentative.
7. Ligne supprimée entre lecture et écriture : comportement du § 16.6.
8. Fusion identique au compte : aucun envoi.
9. Deux onglets du même appareil qui synchronisent en même temps.
10. Replis existants inchangés : table absente (`PGRST205`), colonnes absentes (`PGRST204`),
    objectif de profil refusé (`23514`), performances incomplètes (`23502`).
11. Déconnexion avec données en attente, horloges décalées, anciens onglets : suites
    `sync.spec.js`, `account.spec.js`, `old-tab.spec.js` vertes sans modification de leurs attentes.

### 16.6 Risques de régression

- Toute la synchronisation passe par ce code : une erreur toucherait les six types.
- **Ligne supprimée ailleurs** (« Effacer mes données en ligne » sur un autre appareil) : aujourd'hui,
  l'`upsert` la recrée avec les données de l'appareil. Garder ce comportement est le plus simple,
  mais il contredit l'intention de l'effacement. À décider (§ 16.8) ; proposition : la recréer comme
  aujourd'hui dans le lot S, et traiter l'effacement multi-appareils à part.
- **Précision de `updated_at`** : toute conversion en `Date` casserait la comparaison (16.3).
- **Faux Supabase** : s'il s'écarte de l'API réelle, les tests passeraient à tort (16.3).
- **Durée de la CI** : une dizaine de tests en plus par navigateur.

### 16.7 Limites qui demanderaient une migration SQL

- Garantie formelle de version (colonne `version` incrémentée par déclencheur) : facultative,
  seulement si la limite de 16.3 est jugée insuffisante ; au lot 2 au plus tôt, avec ton accord.
- Cohérence **entre** types (objectifs et journal écrits ensemble) : impossible sans transaction
  serveur ; non garantie aujourd'hui non plus. Hors lot S.
- Rien d'autre : RLS, droits et déclencheurs existants restent inchangés.

### 16.8 Critères d'acceptation et décisions

**Critères**

1. Aucune écriture ne remplace une ligne dont `updated_at` diffère de celui lu juste avant.
2. Écriture concurrente : détectée, relue, refusionnée ; aucune donnée d'un appareil ou de
   l'autre n'est perdue (scénarios 1 à 5).
3. Au plus 3 tentatives, puis données gardées et signalées ; aucune boucle.
4. Refus de format inchangé et non retenté.
5. Replis existants inchangés ; suites existantes vertes **sans changer leurs attentes**.
6. Aucune migration, aucune modification de RLS, de droit ou de déclencheur.
7. Vérification complète : lint, format, tests unitaires, cinq navigateurs un par un.
8. Documentation (`CLAUDE.md`, `README.md`, section Synchronisation) mise à jour.

**Décisions à prendre avant de commencer le lot S**

1. Ligne supprimée sur un autre appareil : recréer comme aujourd'hui (proposé) ou s'arrêter et
   signaler ?
2. Profil, performances et temps HYROX : garder le départage par l'heure de l'appareil dans le
   lot S (proposé, protection contre l'écrasement seulement), ou l'aligner sur les principes du
   journal dans un lot à part ?
3. Nombre de tentatives : 3 (proposé).

## Décisions encore ouvertes

1. Ambiguïtés de `priorities` et `from` (§ 15.16, points 1 à 5).
2. Lot S : accord pour commencer et décisions du § 16.8.
3. Question 7 (déclencheur dans le dépôt), non bloquante.
4. Lot 6 : décisions D1 à D6 et D8 à D12 du rapport du lot B.
5. Relecture professionnelle des règles sportives avant la commercialisation.
