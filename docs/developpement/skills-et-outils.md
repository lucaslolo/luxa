# Skills et outils de développement

État au 20/12/2026. Ce document liste les skills Claude Code et les outils de vérification utilisés pour développer LUXA FIT : à quoi ils servent, d'où ils viennent, comment les utiliser, les mettre à jour ou les retirer. Aucun ne change le site publié.

## 1. Plugins et skills intégrés

`CLAUDE.md` prime sur tous les skills. En particulier, `brainstorming`, `writing-plans`, `executing-plans` et `finishing-a-development-branch` prévoient des commits, des fusions ou des suppressions de branche : ils attendent l'accord du propriétaire (CLAUDE.md, § 9).

| Skill                                                               | Origine                              | Usage                                             |
| ------------------------------------------------------------------- | ------------------------------------ | ------------------------------------------------- |
| `superpowers:brainstorming`, `writing-plans`, `executing-plans`     | plugin superpowers 7.1.0             | cadrer et planifier un lot                        |
| `superpowers:test-driven-development`                               | plugin superpowers                   | écrire le test avant le code                      |
| `superpowers:systematic-debugging`                                  | plugin superpowers                   | chercher la cause d'un bug avant de corriger      |
| `superpowers:verification-before-completion`                        | plugin superpowers                   | aucune annonce de réussite sans preuve            |
| `superpowers:requesting-code-review`, `receiving-code-review`       | plugin superpowers                   | relecture d'un lot                                |
| `superpowers:using-git-worktrees`, `finishing-a-development-branch` | plugin superpowers                   | un worktree par lot, fin de branche               |
| `superpowers:writing-skills`, `anthropic-skills:skill-creator`      | plugin superpowers, skills Anthropic | créer un skill propre au projet                   |
| `frontend-design:frontend-design`                                   | plugin officiel frontend-design      | direction visuelle d'une nouvelle interface       |
| `/code-review`, `/security-review`, `/simplify`                     | intégrés à Claude Code               | relecture de bugs, de sécurité, de simplification |
| `context7`                                                          | serveur MCP Context7                 | documentation à jour des bibliothèques            |

## 2. Skills ajoutés

Installés au niveau **utilisateur** (`C:\Users\lucas\.claude\skills\`), car ils ne sont pas propres au site et servent à tous les projets. Chaque source est figée sur un commit, noté dans `C:\Users\lucas\.claude\skills\SOURCES-LUXA.txt`. Fichiers relus avant installation : uniquement du texte (Markdown), aucun script exécuté, aucun accès réseau à l'usage (sauf le rapport HTML de `improve-codebase-architecture`, qui charge Tailwind et Mermaid depuis un CDN quand on l'ouvre dans un navigateur).

| Skill                           | Source (licence MIT)                                                            | Rôle                                                                                                | Appel                                                                       |
| ------------------------------- | ------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| `web-design-guidelines`         | `vercel-labs/agent-skills` @ `18e8440f`, dossier `skills/web-design-guidelines` | relecture d'interface : accessibilité, formulaires, focus, mouvement, typographie                   | « relis l'interface de `physique.html` selon les Web Interface Guidelines » |
| `improve-codebase-architecture` | `mattpocock/skills` @ `6634aff3`                                                | repérer les modules à approfondir et les simplifications d'architecture                             | `/improve-codebase-architecture` (appel manuel uniquement)                  |
| `codebase-design`               | `mattpocock/skills` @ `6634aff3`                                                | vocabulaire « modules profonds » ; appelé par `improve-codebase-architecture`                       | automatique, ou « aide-moi à concevoir l'interface de ce module »           |
| `domain-modeling`               | `mattpocock/skills` @ `6634aff3`                                                | glossaire du domaine et décisions d'architecture (ADR) ; appelé par `improve-codebase-architecture` | « mets à jour le glossaire » / « rédige un ADR »                            |
| `grilling`                      | `mattpocock/skills` @ `6634aff3`                                                | questionner un plan point par point avant de coder ; appelé par `improve-codebase-architecture`     | « challenge ce plan » / « grill me »                                        |

`improve-codebase-architecture` appelle `codebase-design`, `grilling` et `domain-modeling` : retirer l'un de ces trois skills le rendrait incomplet.

`web-design-guidelines` contient ses règles en local (`references/command.md`, empreinte SHA-256 `d246b026…0234`, identique à celle notée dans son `SKILL.md`) : il ne télécharge rien.

**Vérifier la détection** : les skills apparaissent dans la liste des skills d'une nouvelle session (`/skills` ou le menu `/`). `improve-codebase-architecture` est volontairement absent de la liste automatique (`disable-model-invocation: true`) : on le lance avec `/improve-codebase-architecture`.

**Mettre à jour** (depuis Git Bash) : récupérer le dépôt au nouveau commit, relire le diff, puis recopier le dossier du skill et changer la ligne de `SOURCES-LUXA.txt`.

```bash
git clone https://github.com/mattpocock/skills /tmp/mp && cd /tmp/mp && git log --oneline -5
git diff 6634aff3416b6cd9cc6ac825ab68349096ff35eb HEAD -- skills/   # relire avant de copier
```

**Désinstaller** : supprimer le dossier du skill, par exemple `C:\Users\lucas\.claude\skills\web-design-guidelines\`, et sa ligne dans `SOURCES-LUXA.txt`.

## 3. Skills écartés

| Demandé                                                | Décision      | Raison                                                                                                                                                                                              |
| ------------------------------------------------------ | ------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| UI UX Pro Max                                          | non installé  | son moteur demande Python, absent de la machine ; il génère des systèmes de design génériques qui s'écarteraient de l'identité sombre / lime ; recouvre `frontend-design` + `web-design-guidelines` |
| security-guidance (officiel)                           | non installé  | demande Python ; `/security-review` couvre le besoin                                                                                                                                                |
| Design Critique                                        | non installé  | aucune source fiable et maintenue trouvée                                                                                                                                                           |
| TDD, Code Review (mattpocock)                          | non installé  | doublons de `superpowers:test-driven-development` et `/code-review`                                                                                                                                 |
| feature-dev, pr-review-toolkit                         | non installé  | doublons des skills superpowers déjà présents                                                                                                                                                       |
| git-guardrails (mattpocock)                            | remplacé      | il bloque tout `git push`, même celui d'une branche de travail que le propriétaire a autorisé (CLAUDE.md, § 9) : remplacé par le hook du projet (§ 4)                                               |
| Accessibility Audit                                    | remplacé      | remplacé par un vrai test automatique (axe-core, § 5) et `web-design-guidelines`                                                                                                                    |
| Planification, découpage, vérification avant livraison | déjà couverts | `superpowers:writing-plans`, `brainstorming`, `verification-before-completion`, `finishing-a-development-branch`                                                                                    |

## 4. Garde-fous Git (hook du projet)

Fichiers : `.claude/settings.json` (hook `PreToolUse` sur les outils Bash et PowerShell) et `.claude/hooks/garde-fous-git.mjs` (Node, sans dépendance). Avant chaque commande lancée par Claude Code dans ce dépôt, le script refuse :

- une poussée vers `main` (`git push origin main`, `HEAD:main`, `refs/heads/main`) ;
- une poussée forcée (`--force`, `-f`, `--force-with-lease`, `+réf`) ;
- `git reset --hard`, `git clean -f…`, `git branch -D` ;
- `git stash drop`, `git stash clear` ;
- `git checkout -- .`, `git checkout .`, `git restore .` (sauf `git restore --staged .`, qui ne touche pas aux fichiers).

Le hook ne bloque pas : pousser une branche de travail (l'accord du propriétaire reste nécessaire, CLAUDE.md, § 9), `git reset --soft`, `git clean -n`, `git branch -d`, restaurer un fichier précis. Le refus renvoie un message à Claude (code de sortie 2) ; la commande n'est pas lancée. Le hook ne protège que les commandes de Claude Code, pas celles tapées à la main, et ne remplace pas la protection de `main` sur GitHub.

- Testé à sa création avec 36 commandes (19 refusées, 17 permises, entrée illisible laissée passer). Ce script de test n'est pas dans le dépôt : le refaire si les règles du hook changent.
- Actif dans toute session Claude Code ouverte dans ce dépôt (le hook est lu au démarrage ; dans une session déjà ouverte, ouvrir `/hooks` une fois).
- Désactiver : `/hooks`, ou retirer le bloc `PreToolUse` de `.claude/settings.json`.

## 5. Outils de vérification

### axe-core (accessibilité) — ajouté

- Dépendance de développement : `@axe-core/playwright` ^4.14.1 (licence MPL-2.0, éditée par Deque, le mainteneur d'axe). Aucune dépendance d'exécution : rien n'est chargé par le site.
- Test : `tests/accessibility.spec.js`, 13 pages × visiteur et membre, règles WCAG 2.0 à 2.2 A et AA, sur `chromium` et `mobile-safari` (les autres projets sautent ce test : les règles d'axe ne dépendent pas du moteur).
- Les défauts déjà présents sont listés dans `CONNUS`, règle par règle et élément par élément ; tout nouveau défaut fait échouer le test. Au 21/12/2026, il en reste un : `label-content-name-mismatch`, les liens Instagram / TikTok / YouTube de l'accueil (correction prévue avec la PR #25).
- Lancer : `npx playwright test tests/accessibility.spec.js --project=chromium --project=mobile-safari --workers=2`.
- axe ne trouve qu'une partie des problèmes : la navigation au clavier et le lecteur d'écran restent à vérifier à la main.

### Lighthouse (performance) — commande documentée, pas de dépendance

Lancé à la demande avec le Chromium de Playwright, sans installation dans le projet :

```bash
npm run serve   # dans un autre terminal
CHROME_PATH="$LOCALAPPDATA/ms-playwright/chromium-1255/chrome-win64/chrome.exe" \
  npx --yes lighthouse@13.9.1 http://localhost:4173/ --output=html --output-path=./lighthouse.html \
  --chrome-flags="--headless=new" --only-categories=performance,accessibility,best-practices,seo
```

Le numéro `chromium-…` dépend de la version de Playwright installée (`npx playwright --version`). Ne pas committer le rapport.

Relevé local de l'accueil (20/12/2026, serveur de développement, sans compression ni cache de Cloudflare, donc plus lent que la production) : performance 66, accessibilité 97, bonnes pratiques 100, SEO 100. Pistes signalées : CSS et JavaScript inutilisés (environ 140 Kio chacun), JavaScript et CSS non minifiés, temps de blocage élevé. À mesurer de nouveau sur l'URL de production avant toute optimisation.

### Hooks Git (pre-commit) — écartés

Un hook `pre-commit` lançant la vérification complète prendrait plus de 30 minutes et ajouterait une dépendance (husky) : la CI GitHub et la règle de CLAUDE.md (§ 7) couvrent déjà ce besoin.

### Cloudflare Web Analytics — non activé

Mesure d'audience sans cookie proposée par Cloudflare. L'activer demande une décision du propriétaire (script de mesure tiers sur toutes les pages, à déclarer dans la politique de confidentialité) et un jeton du tableau de bord Cloudflare. Rien n'a été modifié en production. Pour l'activer plus tard : tableau de bord Cloudflare → Web Analytics → ajouter le site, puis ajouter dans chaque page la balise de mesure fournie (vérifier aussi les en-têtes de sécurité de `_headers`).
