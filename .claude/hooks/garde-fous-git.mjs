#!/usr/bin/env node
// Garde-fous Git de LUXA FIT (hook PreToolUse de Claude Code, outil Bash).
// Lit l'appel d'outil en JSON sur l'entrée standard et refuse les commandes
// Git destructrices ou interdites par CLAUDE.md (§ 9). Les poussées de
// branches de travail restent permises. Aucune dépendance, aucun réseau.
// Code de sortie 2 = refus (le message sur stderr est renvoyé à Claude).

const REGLES = [
  {
    motif: /\bgit\s+push\b[^;&|]*?(\s--force(-with-lease)?\b|\s-f\b|\s\+\S)/,
    raison: "poussée forcée (--force, -f, --force-with-lease ou +réf)",
  },
  {
    motif: /\bgit\s+push\b[^;&|]*?(\s|:)(refs\/heads\/)?main(\s|$|;|&|\|)/,
    raison: "poussée vers main (main se modifie uniquement par PR)",
  },
  { motif: /\bgit\s+reset\b[^;&|]*?\s--hard\b/, raison: "git reset --hard" },
  {
    motif: /\bgit\s+clean\b[^;&|]*?\s-[a-zA-Z]*f/,
    raison: "git clean -f (suppression de fichiers non suivis)",
  },
  {
    motif:
      /\bgit\s+branch\b[^;&|]*?\s(-D\b|--delete\s+--force|-d\s+-f|--force\s+--delete)/,
    raison: "suppression forcée de branche (git branch -D)",
  },
  { motif: /\bgit\s+stash\s+(drop|clear)\b/, raison: "git stash drop / clear" },
  {
    motif: /\bgit\s+checkout\b[^;&|]*?\s--\s+\.(\s|$|;|&|\|)/,
    raison: "git checkout -- . (abandon de toutes les modifications)",
  },
  {
    motif: /\bgit\s+checkout\s+\.(\s|$|;|&|\|)/,
    raison: "git checkout . (abandon de toutes les modifications)",
  },
  {
    motif: /\bgit\s+restore\b[^;&|]*?\s\.(\s|$|;|&|\|)/,
    // « git restore --staged . » retire seulement de l'index : permis.
    sauf: /\bgit\s+restore\b(?=[^;&|]*\s(--staged|-S)\b)(?![^;&|]*\s(--worktree|-W)\b)/,
    raison: "git restore . (abandon de toutes les modifications)",
  },
];

let entree = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (morceau) => {
  entree += morceau;
});
process.stdin.on("end", () => {
  let commande = "";
  try {
    commande = String(JSON.parse(entree)?.tool_input?.command ?? "");
  } catch {
    process.exit(0); // entrée illisible : on ne bloque pas
  }
  const refus = REGLES.find(
    (regle) =>
      regle.motif.test(commande) && !(regle.sauf && regle.sauf.test(commande)),
  );
  if (!refus) process.exit(0);
  process.stderr.write(
    `Bloqué par les garde-fous Git de LUXA FIT : ${refus.raison}. ` +
      "Cette opération demande l'accord explicite du propriétaire (CLAUDE.md, § 9). " +
      "S'il l'a donnée, il peut la lancer lui-même ou désactiver le hook dans /hooks.\n",
  );
  process.exit(2);
});
