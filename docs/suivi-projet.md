# Suivi du projet LUXA FIT

Document de reprise : état réel, lots, décisions et blocages. Mis à jour à la fin de chaque lot. Les règles de travail restent celles de `CLAUDE.md`.

Dernière mise à jour : 19 décembre 2026, lot P-1.

## État en production

- `main` = production (Cloudflare construit et publie chaque fusion).
- Version du site 2, journal au format 3 (R-A).
- En ligne : refonte R-A (états et piliers des programmes), R-B (menu membre, « Mes programmes », « Historique », nom « Musculation », Mentalité « Bientôt disponible »).

## Lots

Ordre validé par le propriétaire : PR #7 → R-A → R-B → R-H1 → P-1 → P-J → P-2 → P-3 → P-4, puis R-H2 (historique complet).

| Lot  | Contenu                                                                            | État                                                      |
| ---- | ---------------------------------------------------------------------------------- | --------------------------------------------------------- |
| #7   | Moteur de volume par muscle (`js/physique-engine.js`) et tests unitaires           | Fusionné                                                  |
| R-A  | Journal format 3 : piliers, un programme d'entraînement actif, clôtures, fusion    | Fusionné (PR #9)                                          |
| R-B  | Navigation membre, « Mes programmes », « Historique », « Musculation »             | Fusionné (PR #10)                                         |
| R-H1 | Historique : courbes, records, séances des programmes passés                       | PR #11 ouverte, CI à vérifier, fusion par le propriétaire |
| P-1  | Moteur d'analyse Musculation V2 (période, note, rang général, priorités suggérées) | Branche `refonte/p-1-moteur-analyse`                      |
| P-J  | Journal format 4 : historique des adaptations                                      | À faire après P-1 (conception § 11)                       |
| P-2  | Nouveau générateur Musculation, écran d'évaluation, questionnaire initial          | Après validation complète de P-J ; valeurs à chiffrer     |
| P-3  | Charges série par série, RIR, adaptations                                          | Après P-2 et P-J                                          |
| P-4  | Ordre des exercices modifiable                                                     | Après P-2                                                 |
| R-H2 | Historique complet (évaluations, chronos de circuits, adaptations)                 | Après P-J                                                 |
| S-1  | Temps réels des stations et « Jour 8 » en semaine 2                                | Branche `feat/temps-stations-jours`                       |

Références : conception Musculation V2 `docs/superpowers/specs/2026-12-17-physique-v2/conception.md` ; conception R-0 (format 3) sur la branche locale `refonte/r-0-conception`, pas encore envoyée sur GitHub.

## Décisions qui attendent le propriétaire

- **Sauvegarde vérifiée des 7 tables Supabase** : à faire avant toute intervention en écriture sur la base.
- **`require_current_client`** (déclencheur qui refuse les écritures d'une ancienne version du site) : préparé dans `docs/superpowers/specs/2026-12-16-sessions-anciennes/`, non installé, recommandé.
- **Valeurs à chiffrer** de la conception Musculation V2 (§ 17.3) : fourchettes de volume, RIR, budget de séries, délais de récupération… Bloquent P-2 et la suite, pas P-1 ni P-J.
- **Avant-bras** (exercices dédiés) et **corrections anatomiques** : reportés par le propriétaire.
- **Logo chromé et icônes des piliers** : modifications non commitées sur `fix/logo-chrome` dans le dépôt principal, en pause ; leur PR devra aussi couvrir `programmes.html` et `historique.html`.
- **Fusions** : toujours faites par le propriétaire ou avec son accord (une fusion publie en production).

## Bugs et limites connus

- Un très vieil onglet qui corrige une séance ne remet pas les séries notées une par une ni le marqueur `lift` (aucun code ne les écrit encore ; à traiter avec P-3).
- `normalizeAssessment` (R-A) accepte une évaluation sans aucun groupe ; le moteur P-1 la traite comme invalide, l'écran d'évaluation (P-2) devra refuser de l'enregistrer.
- Échecs Playwright intermittents liés au réseau de la machine de développement (polices réelles, `ERR_NETWORK_IO_SUSPENDED`) : relancés isolément, jamais masqués.

## Journal des lots

### S-1 — Temps des stations et numéro des jours

- **Demande** : pouvoir noter le temps réel d'une station et voir le programme s'adapter en cas de gros écart ; « Jour 8 » au début de la semaine 2.
- **Fait** : temps réel possible même avec « Objectif atteint » et pour chaque station des tours hybrides et simulations ; écart de 10 % ou plus appliqué dès la séance suivante, dans les deux sens ; explication sur la ligne de la station ; jours numérotés en continu dans les cinq programmes.
- **Choix à confirmer** : seuil de 10 %, bornes 50 % à 150 %, jamais de raccourcissement après une douleur.
- **Données** : aucun nouveau champ dans le journal (format inchangé) ; les séances déjà enregistrées gardent leur titre.
- **Empreintes des plans** : valeurs d'origine inchangées, seuls les numéros de jour sont ramenés à la semaine avant le calcul.

### P-1 — Moteur d'analyse Musculation V2

- **Fait** : `analyzePeriod`, `scoreAssessment`, `latestComplete`, `generalRank`, `suggestPriorities`, constantes des 11 groupes ; `setsDone` lit `actual.series`. Aucune page ne charge encore ces fonctions.
- **Choix techniques** : parcours du journal partagé entre `loggedVolume` et `analyzePeriod` (même volume garanti par un test) ; note calculée en nombres entiers ; la priorité du profil ne comble que les places libres, jamais celles laissées au choix du membre en cas d'égalité (aucun départage inventé).
- **Tests** : 26 nouveaux tests unitaires (77 au total).
