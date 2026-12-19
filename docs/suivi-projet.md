# Suivi du projet LUXA FIT

Document de reprise : état réel, lots, décisions et blocages. Mis à jour à la fin de chaque lot. Les règles de travail restent celles de `CLAUDE.md`.

Dernière mise à jour : 19 décembre 2026, lot R-D1.

## État en production

- `main` = production (Cloudflare construit et publie chaque fusion).
- Version du site 2, journal au format 3 (R-A).
- En ligne : refonte R-A (états et piliers des programmes), R-B (menu membre, « Mes programmes », « Historique », nom « Musculation », Mentalité « Bientôt disponible »).

## Lots

Ordre validé par le propriétaire : PR #7 → R-A → R-B → R-H1 → P-1 → P-J → P-2 → P-3 → P-4, puis R-H2 (historique complet).

| Lot  | Contenu                                                                                | État                                                           |
| ---- | -------------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| #7   | Moteur de volume par muscle (`js/physique-engine.js`) et tests unitaires               | Fusionné                                                       |
| R-A  | Journal format 3 : piliers, un programme d'entraînement actif, clôtures, fusion        | Fusionné (PR #9)                                               |
| R-B  | Navigation membre, « Mes programmes », « Historique », « Musculation »                 | Fusionné (PR #10)                                              |
| R-H1 | Historique : courbes, records, séances des programmes passés                           | PR #11, CI verte, fusion par le propriétaire                   |
| P-1  | Moteur d'analyse Musculation V2 (période, note, rang général, priorités suggérées)     | PR #12, vérification locale complète verte                     |
| P-J  | Journal format 4 : historique des adaptations                                          | Branche `refonte/p-j-format-4`, empilée sur P-1                |
| P-E  | Écran « Mon évaluation physique » du Dashboard (sorti de P-2, sans valeur à valider)   | Branche `refonte/p-e-evaluation`, empilée sur P-J              |
| R-D1 | « Mes douleurs » du Dashboard, douleurs actives = limitations dans tous les programmes | Branche `refonte/r-d-douleurs`, empilée sur P-E                |
| P-2  | Nouveau générateur Musculation, questionnaire initial                                  | Bloqué : validation de P-J et des valeurs de `chiffrage-p2.md` |
| P-3  | Charges série par série, RIR, adaptations                                              | Après P-2 et P-J                                               |
| P-4  | Ordre des exercices modifiable                                                         | Après P-2                                                      |
| R-H2 | Historique complet (évaluations, chronos de circuits, adaptations)                     | Après P-J                                                      |

Références : conception Musculation V2 `docs/superpowers/specs/2026-12-17-physique-v2/conception.md` ; conception R-0 (format 3) sur la branche locale `refonte/r-0-conception`, pas encore envoyée sur GitHub.

## Décisions qui attendent le propriétaire

- **Sauvegarde vérifiée des 7 tables Supabase** : à faire avant toute intervention en écriture sur la base.
- **`require_current_client`** (déclencheur qui refuse les écritures d'une ancienne version du site) : préparé dans `docs/superpowers/specs/2026-12-16-sessions-anciennes/`, non installé, recommandé.
- **Valeurs à chiffrer** de la conception Musculation V2 (§ 17.3) : regroupées, avec leur justification, dans `docs/superpowers/specs/2026-12-17-physique-v2/chiffrage-p2.md` (V1 à V15, branche `refonte/p-2-chiffrage`). Bloquent P-2 et P-3.
- **Mise en ligne de P-J** (version 3 du site, journal format 4) : sauvegarde vérifiée des 7 tables avant la fusion ; `require_current_client` recommandé. Aucun SQL à écrire : le déclencheur `training_log_keep_format` accepte déjà le format 4.
- **Avant-bras** (exercices dédiés) et **corrections anatomiques** : reportés par le propriétaire.
- **Logo chromé et icônes des piliers** : modifications non commitées sur `fix/logo-chrome` dans le dépôt principal, en pause ; leur PR devra aussi couvrir `programmes.html` et `historique.html`.
- **Fusions** : toujours faites par le propriétaire ou avec son accord (une fusion publie en production).

## Bugs et limites connus

- Un très vieil onglet qui corrige une séance ne remet pas les séries notées une par une ni le marqueur `lift` (aucun code ne les écrit encore ; à traiter avec P-3).
- `normalizeAssessment` (R-A) accepte une évaluation sans aucun groupe venue d'ailleurs ; le moteur P-1 la traite comme invalide et `addAssessment` (P-E) refuse de l'écrire. Le rendre plus strict reste à décider (une telle entrée disparaîtrait à la prochaine écriture).
- Le validateur de dates commun du journal (`isISODate`) accepte une date impossible comme « 2027-02-30 » (le navigateur la reporte au mois suivant). Non corrigé : le resserrer pourrait faire disparaître des données déjà enregistrées ; à traiter dans un lot dédié, avec un relevé préalable des données.
- Échecs Playwright intermittents liés au réseau de la machine de développement (polices réelles, `ERR_NETWORK_IO_SUSPENDED`) : relancés isolément, jamais masqués.

## Journal des lots

### P-1 — Moteur d'analyse Musculation V2

- **Fait** : `analyzePeriod`, `scoreAssessment`, `latestComplete`, `generalRank`, `suggestPriorities`, constantes des 11 groupes ; `setsDone` lit `actual.series`. Aucune page ne charge encore ces fonctions.
- **Choix techniques** : parcours du journal partagé entre `loggedVolume` et `analyzePeriod` (même volume garanti par un test) ; note calculée en nombres entiers ; la priorité du profil ne comble que les places libres, jamais celles laissées au choix du membre en cas d'égalité (aucun départage inventé).
- **Tests** : 26 nouveaux tests unitaires (77 au total).

### P-J — Journal format 4

- **Fait** : liste `adaptations` (entrées immuables, identité = l'entrée entière), `answerAdaptation`, `adaptations`, `adaptationStatus` (réponse en vigueur indépendante de l'heure des appareils, conflit avec valeur la moins exigeante), `isOutdatedAdaptation` ; fusion et `restoreLog` par entrée entière dans `account.js` ; `FORMAT` / `LOG_FORMAT` 4, `APP_VERSION` / `version.json` 3. Aucune page ne propose encore d'adaptation.
- **Choix techniques** : pas de « base » pour cette liste dans la fusion (une réponse n'est jamais annulée) ; identité canonique indépendante de l'ordre des champs ; S8 signalé dans la console sans donnée personnelle.
- **Tests** : 14 tests unitaires (`training-log-format4`), 3 scénarios Playwright à deux appareils (`adaptations.spec.js`), scénario du très vieil onglet étendu à `adaptations`.

### Préparation de P-2

- `chiffrage-p2.md` : les 15 valeurs à valider, chacune avec ce sur quoi elle repose, ce qu'elle pilote et le risque d'une mauvaise valeur. Rien n'est validé par ce document.

### P-E — Évaluation physique (Dashboard)

- **Pourquoi maintenant** : l'écran d'évaluation était prévu dans P-2, mais il ne dépend d'aucune des 15 valeurs à valider ; le sortir de P-2 permet d'avancer pendant la validation. Le questionnaire initial reste dans P-2.
- **Fait** : section `#evaluation` du Dashboard (`js/physique-assessment.js`) : niveau de 1 (Bronze) à 6 (Chad) par groupe, silhouette de face et de dos aux couleurs des rangs, note et rang en direct (moteur P-1), rang général (Bronze provisoire), réévaluation conseillée après un mois, historique. `LuxaTrainingLog.addAssessment` / `assessments`. Aucun changement de format du journal (liste `assessments` du format 3, déjà synchronisée).
- **Choix techniques** : une liste par groupe (accessible au clavier) ; la silhouette est décorative et renvoie le focus à la liste ; pas de suppression d'évaluation (une nouvelle évaluation remplace la précédente pour le rang, l'historique est gardé) ; le Dashboard charge `exercise-library.js` et `physique-engine.js` pour réutiliser le calcul de P-1 plutôt que de le dupliquer.
- **Tests** : 4 tests unitaires (`training-log-assessments`), 5 scénarios Playwright (`physique-assessment`).

### R-D1 — Douleurs (Dashboard)

- **Pourquoi maintenant** : entièrement décidé (R-0 § 3.6, décisions 3, 4 et 6 du propriétaire), sans valeur à chiffrer.
- **Fait** : section `#douleurs` (`js/pains.js`), API du journal (`addPain`, `resolvePain`, `pains`, `activePains`, `acks`, `acknowledge`), douleurs actives réunies aux limitations dans `flags`, anciennes limitations présentées une fois. Aucun changement de format (listes `pains`, `painsResolved`, `acks` du format 3).
- **Choix techniques** : confirmer une ancienne limitation la fait passer du profil aux douleurs (sinon elle resterait active après « Je n'ai plus mal ») ; le formulaire du profil met à jour ses cases de limitations quand elles changent ailleurs sur la page ; aucun code des générateurs modifié.
- **Tests** : 4 tests unitaires (`training-log-pains`), 5 scénarios Playwright (`pains`), dont l'effet sur le programme Musculation.
