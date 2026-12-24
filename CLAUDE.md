# CLAUDE.md — LUXA FIT

Site personnel de coaching sportif (musculation, force SBD, course, HYROX), en français, hébergé sur **Cloudflare Workers** (static assets) : `https://luxa.lucaslolo1312.workers.dev`.

Ce fichier contient ce qui vaut pour toute demande. Le détail technique est dans `.claude/rules/` :

| Fichier                      | Contenu                                                                           | Zone                              |
| ---------------------------- | --------------------------------------------------------------------------------- | --------------------------------- |
| `javascript.md`              | modules, globales, événements, règles communes des programmes, versions des plans | `js/`, pages HTML                 |
| `donnees-synchronisation.md` | localStorage, tables Supabase, synchronisation, version du site                   | modules de données, `supabase/`   |
| `espace-membre.md`           | univers visiteur et membre, accueil membre, gabarits des pages                    | pages HTML, menus, accueil membre |
| `html-css.md`                | en-tête, balises, carrousels, couleurs, identité visuelle                         | pages HTML, `css/`                |
| `tests.md`                   | faux Supabase, projets, rôle de chaque fichier de test, tests unitaires           | `tests/`, `playwright.config.js`  |

Claude Code charge un fichier de règles quand il ouvre un fichier de sa zone. **Le lire soi-même avant de concevoir un changement dans cette zone, ou de modifier un fichier par une commande shell** (`sed`, script), car il n'est alors pas chargé.

Autres documents : `README.md` (règles de calcul et règles métier), `docs/suivi-projet.md` (état réel, lots, décisions en attente), `docs/developpement/skills-et-outils.md` (skills et outils). `docs/superpowers/` contient des conceptions datées, vraies au jour de leur rédaction.

## 1. Comprendre avant de coder

- Reformuler brièvement le besoin et le résultat attendu.
- Vérifier l'ordre de chargement des scripts et les autres pages et programmes touchés : les modules partagent des globales et des événements.
- Consulter les tests existants et les règles métier du `README.md` lorsqu'ils sont concernés.
- Signaler explicitement les hypothèses et les incertitudes.
- Si plusieurs interprétations sont possibles et changent sensiblement le résultat, demander une clarification avant de coder (exemples : changer la durée d'un plan déjà validé, le contenu des séances d'un programme ou une règle de calcul décrite dans le `README.md`).
- Si une solution plus simple existe, la privilégier et expliquer pourquoi.

Ne jamais inventer une architecture, une fonction, une globale ou un comportement sans avoir vérifié leur existence.

## 2. Simplicité

Écrire le minimum de code nécessaire pour répondre au besoin.

- Ne développer aucune fonctionnalité supplémentaire non demandée.
- Réutiliser les fonctions et modules déjà présents ; pas d'abstraction, d'option ni de fichier pour un seul usage sans justification.
- Respecter les conventions et le style du projet.

## 3. Modifications chirurgicales

Chaque modification doit pouvoir être directement justifiée par la demande.

- Conserver l'organisation et les conventions du fichier ; ne pas le reformater intégralement pour une petite modification.
- Ne pas refactoriser les parties qui fonctionnent déjà, ni modifier les commentaires, textes ou fonctionnalités sans rapport avec la demande.
- Ne pas supprimer du code existant simplement parce qu'il semble inutilisé : supprimer uniquement ce que la modification a rendu inutile.
- Ne pas écraser une fonctionnalité existante pour en développer une nouvelle.
- Un problème indépendant découvert en chemin est signalé, pas corrigé automatiquement.

## 4. Plan et critères de réussite

Avant une tâche comportant plusieurs modifications, présenter un plan court avec les critères de vérification, puis continuer sans attendre de réponse, sauf si le plan touche un point qui demande l'accord du propriétaire (§ 8).

- « Corriger un bug » : reproduire le problème, corriger et vérifier le comportement.
- « Ajouter une fonctionnalité » : vérifier le nouveau comportement et les fonctionnalités existantes.
- « Modifier le Dashboard » : vérifier les affichages membre, les données et le responsive.
- « Modifier un programme » : vérifier la génération, les séances, la validation et l'adaptation.
- « Modifier Supabase » : vérifier la migration, les droits et les politiques RLS sans toucher à la production sans autorisation.

Ne jamais déclarer une fonctionnalité terminée sans avoir effectué les vérifications possibles.

## 5. Architecture et règles métier à ne pas casser

Ne jamais contourner une contrainte technique pour obtenir un résultat plus rapidement.

- **Site statique** : pas de framework, pas de build, pas de nouvelle dépendance, d'exécution ou de développement, ni de nouvel outil sans accord. Les dépendances npm servent uniquement aux outils de développement (lint, format, tests).
- **JavaScript navigateur en scripts classiques**, sans `import`/`export`. Pour en ajouter un : créer une IIFE, exposer au besoin une globale `window.Luxa…` gelée, l'ajouter à `globals` dans `eslint.config.js`, et respecter strictement l'ordre des `<script>`. Les modules communiquent par les globales et événements existants.
- Les fichiers Node (`*.config.js`, `scripts/`, `tests/`) sont en **ESM** (`"type": "module"` dans `package.json`).
- **Une seule feuille CSS** (`css/style.css`) : pas de nouvelle feuille sans raison forte.
- **Données** : toute donnée d'entraînement vit dans localStorage, est synchronisée par `account.js` (nouvelle table = nouvelle migration) et effacée à la déconnexion (ajouter sa clé à `KEYS`). Tout nouveau champ du journal exige d'augmenter `FORMAT` et `LOG_FORMAT` et d'étendre la fusion.
- **Univers visiteur et membre séparés** : le visiteur ne voit que l'univers de l'auteur, le membre que le sien. Une zone qui affiche des données personnelles porte `data-requires-account`.
- **Plans** : tout changement de contenu d'un plan passe par une nouvelle version du calcul, jamais par une modification de l'ancienne. Les empreintes de `tests/plan-fingerprints.spec.js` ne se remplacent pas sans l'accord du propriétaire.
- **Un seul programme d'entraînement actif à la fois**, plus Nutrition et Mentalité à côté. Les clés de programme (`physique`, `hyrox`, `hybrid`…) ne sont jamais renommées.
- **Interface et textes en français**, accessibles : labels, `aria-live` pour les statuts, navigation au clavier, respect de `prefers-reduced-motion`.
- **Responsive** : vérifier mobile (320 px au minimum, iPhone SE) et desktop.

## 6. Sécurité et protection des données

La sécurité et l'intégrité des données sont prioritaires sur la rapidité de développement.

- **Jamais** de clé `service_role`, de jeton d'accès, de mot de passe ou de `.env` dans le dépôt, ni dans le code client, ni exposés ailleurs.
- **Jamais** désactiver ni assouplir le RLS. On n'ajoute jamais de politique `using (true)` sur des données utilisateur.
- **Jamais** de migration, d'écriture ou de suppression sur la base de production sans demande explicite. Le MCP Supabase est configuré en `read_only=true` : il faut le laisser ainsi.
- Ne jamais modifier les permissions Supabase (rôles, `GRANT`, politiques) sans accord explicite du propriétaire, et après en avoir vérifié les conséquences.
- Toute donnée affichée dans le DOM passe par `textContent` ou `createElement`. **Jamais d'`innerHTML` avec une donnée utilisateur ou distante.**
- Les données personnelles, dont les données de santé du profil (poids, date de naissance, limitations physiques), ne vont qu'à Supabase, jamais à un service tiers ni dans des journaux.
- Ne jamais supprimer des données locales ou distantes dans le cadre d'un nettoyage non demandé.
- Les tests ne contactent jamais la véritable base Supabase.

## 7. Tests et vérifications

Après chaque modification, choisir les vérifications adaptées à son impact, dans cet ordre :

1. Test Playwright ciblé.
2. Vérification des pages et comportements concernés.
3. Vérification mobile et desktop si l'interface est touchée.
4. `npm run lint` si du JavaScript est modifié.
5. `npm run format:check` si le formatage est concerné.

Pendant le développement, ne pas lancer toute la suite de tests pour une modification triviale. En revanche, **tout commit**, même pour un changement trivial, exige la **vérification complète** : `npm run lint`, `npm run format:check`, `npm run test:unit`, puis les tests des 5 projets, **un projet à la fois** (`npx playwright test --project=<projet> --workers=2`). `npm run check` lance les 5 projets en même temps et peut saturer la mémoire de la machine de développement : il est équivalent mais à éviter ici.

Si un test échoue :

- Identifier si l'échec est lié à la modification, et corriger les régressions introduites.
- Ne pas modifier ou supprimer un test uniquement pour faire disparaître son échec.
- Un test peut être mis à jour lorsque le comportement attendu change à la demande du propriétaire : le bilan le signale et explique pourquoi.
- Signaler clairement tout problème préexistant ou toute vérification impossible.

Ne jamais annoncer que tous les tests passent si certains n'ont pas été exécutés.

## 8. Accord du propriétaire et bilan

Travailler de manière autonome sur les étapes techniques clairement définies, sans demander de validation pour une petite décision sans conséquence. En revanche, demander l'accord avant :

- Une modification importante de l'architecture.
- L'ajout d'une dépendance.
- Une modification du schéma de données impliquant une décision métier (tables Supabase, mais aussi clés et formats du localStorage).
- Une migration ou une intervention sur la production.
- Une suppression de données.
- Une modification des règles de sécurité.
- Un déploiement.
- Un commit ou un push Git.

À la fin de chaque tâche, fournir un bilan : ce qui a été modifié, les fichiers concernés, les choix techniques importants, les tests réellement exécutés et leurs résultats, les problèmes restants, et les actions qui nécessitent encore l'accord du propriétaire.

## 9. Git et livraison

Le propriétaire garde le contrôle des livraisons.

- **Ne jamais committer, pousser sur GitHub ni déployer sur Cloudflare** sans son accord explicite.
- Vérifier `git status` avant toute opération Git, et ne jamais écraser des modifications locales non liées à la demande.
- `main` est la branche de référence stable, identique à la production : aucune modification ni aucun commit directement sur `main`.
- Une branche dédiée par lot, créée depuis le `main` à jour (`refonte/r-a-…`, `chore/…`, `fix/…`) ; on n'y mélange pas deux lots.
- Une PR par lot vers `main`. Avant de proposer la fusion : vérification complète (§ 7) réussie sur la branche, et CI verte.
- La fusion d'une PR est faite par le propriétaire, ou avec son accord explicite : elle publie le site.
- Ne pas effectuer de reset, rebase destructif ou suppression de fichiers sans autorisation.
- Ces règles priment sur les skills : un skill qui prévoit un commit, un push, une fusion ou une suppression de branche attend le même accord.

## Commandes

| Commande               | Rôle                                                                                                |
| ---------------------- | --------------------------------------------------------------------------------------------------- |
| `npm run serve`        | Serveur statique local sur `http://localhost:4173` (`scripts/serve.mjs`, sans dépendance)           |
| `npm test`             | Tests Playwright (lance le serveur tout seul)                                                       |
| `npm run test:unit`    | Tests unitaires des calculs (`node:test`, `tests/unit/*.unit.mjs`, sans navigateur ni serveur)      |
| `npm run test:ui`      | Tests en mode interactif                                                                            |
| `npm run lint`         | ESLint sur tout le JavaScript                                                                       |
| `npm run lint:fix`     | ESLint avec corrections automatiques sûres                                                          |
| `npm run format`       | Prettier : réécrit les fichiers formatables                                                         |
| `npm run format:check` | Prettier : vérifie sans rien modifier                                                               |
| `npm run check`        | `lint` + `format:check` + `test:unit` + `test` (5 projets en même temps ; voir § 7 avant un commit) |

Un test isolé : `npx playwright test tests/dashboard.spec.js --project=chromium`.

## Structure

```
*.html                  17 pages (confidentialite, installer, index, training, physique, force, course, hyrox, dashboard, compte, nutrition, mentalite, programmes, classements, membre, historique, 404) et hybride.html, simple redirection vers hyrox.html
css/style.css           feuille unique (thème sombre / lime, responsive)
js/*.js                 scripts navigateur classiques (pas de modules ES)
assets/                 images optimisées (webp) et icônes
supabase/migrations/    schéma SQL versionné
supabase/functions/     fonctions serveur Supabase (garmin : courses de la montre, installée ; proof-alert : e-mail à l'administrateur)
scripts/serve.mjs       serveur de développement (Node, ESM)
tests/                  tests Playwright de bout en bout, et tests/unit/ (node:test)
docs/                   suivi du projet (suivi-projet.md), outils, conceptions
version.json            numéro de version du site
.claude/                règles par zone (rules/) et garde-fous Git (hooks/)
```

## Migrations

- La **source de vérité** des tables, des droits et du RLS est `supabase/migrations/AAAAMMJJHHMMSS_nom.sql`. On ne modifie **jamais** une migration déjà appliquée : on en ajoute une nouvelle.
- Toutes les migrations du dépôt sont en production (contrôle des protections : `docs/superpowers/specs/2026-12-22-protections-base/README.md`). `20261222100000_protection_triggers.sql` décrit deux déclencheurs installés avant lui depuis le SQL Editor (`training_log_keep_format`, `require_current_client`) : y relancer ce fichier ne change rien.
- ⚠️ Aujourd'hui, l'historique des migrations côté serveur ne contient que `birth_date`, `data_size_limits` et `least_privileges`, avec des horodatages différents de ceux des fichiers : les autres fichiers ont été exécutés dans le SQL Editor. Avant tout `supabase db push`, il faut d'abord resynchroniser avec `supabase migration repair --status applied <version>`, avec l'accord du propriétaire.
- Chaque nouvelle table doit avoir : RLS activé, des politiques par opération pour `authenticated`, des `GRANT` explicites, aucun droit pour `anon`, des fonctions avec `set search_path = ''`.

## Déploiement (Cloudflare Workers)

- `wrangler.jsonc` : Worker `luxa`, assets servis depuis la racine du dépôt, `404.html` pour les adresses inconnues, redirection de `/page.html` vers `/page`.
- `.assetsignore` est une **liste blanche** : tout est exclu, sauf `*.html`, `css/`, `js/`, `assets/`, `site.webmanifest`, `robots.txt`, `sitemap.xml` et `version.json` (jamais en cache, `_headers`). Un **nouveau fichier public à la racine** doit y être ajouté, sinon il renverra 404 en production. Inversement, rien d'autre ne doit être publié : README, migrations SQL, configuration, tests.
- `_headers` : en-têtes de sécurité (`Content-Security-Policy`, `nosniff`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`, HSTS) et cache. Cloudflare le lit sans le publier. `scripts/serve.mjs` envoie les mêmes en-têtes en local et pendant les tests. La politique de sécurité du contenu n'autorise que le site, le SDK Supabase à sa version exacte, le projet Supabase et Google Fonts : un script de page modifié, une nouvelle version du SDK ou un nouveau service extérieur demande de mettre à jour cette ligne (`tests/unit/site-headers.unit.mjs` donne la valeur attendue). Ne jamais l'élargir pour faire passer un test.
- Vérification locale avec le vrai runtime : `npx wrangler dev`, puis `/README.md` doit renvoyer 404 et les en-têtes doivent être présents.
- `account.js` redirige les liens d'e-mail Supabase vers `compte.html`. Dans Supabase (Authentication → URL Configuration), _Site URL_ et _Redirect URLs_ doivent pointer vers le domaine Cloudflare.

## Outils de Claude Code

- `.claude/settings.json` + `.claude/hooks/garde-fous-git.mjs` : hook qui refuse les commandes Git destructrices ou interdites (`push` vers `main`, poussée forcée, `reset --hard`, `clean -f`, `branch -D`, `stash drop/clear`, `checkout -- .`, `restore .`). Skills, outils (axe-core, Lighthouse) et leur mode d'emploi : `docs/developpement/skills-et-outils.md`.

## Formatage

- `.prettierignore` exclut **temporairement** `*.html`, `css/` et `js/`, qui n'ont jamais été formatés. Le premier passage changerait environ 1 100 lignes et doit se faire dans un commit dédié. Il suffira ensuite de retirer ces trois lignes.
- Ne pas lancer `prettier --write` sur ces fichiers en même temps qu'une modification fonctionnelle : le diff deviendrait illisible.
