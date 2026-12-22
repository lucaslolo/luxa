// K-1, étape 3 : resultats.json -> annexe-calibration.md (tableaux seulement, aucun calcul statistique).
// Usage : node annexe.mjs
import fs from "node:fs";

const here = new URL("./", import.meta.url);
const r = JSON.parse(fs.readFileSync(new URL("resultats.json", here), "utf8"));
const MOVES = ["Squat", "Bench", "Deadlift"];
const RANKS = ["Bronze", "Argent", "Or", "Elite", "Champion", "Chad"];
const PEOPLE = { M: "Hommes", F: "Femmes" };
const fr = (v, d) =>
  (d === undefined ? String(v) : v.toFixed(d)).replace(".", ",");
const int = (v) => String(v).replace(/\B(?=(\d{3})+$)/g, " ");
const three = (list, fn) => list.map(fn).join(" / ");
const out = [];
const add = (...lines) => out.push(...lines.flatMap((l) => [l, ""]));
const table = (head, rows) =>
  [
    `| ${head.join(" | ")} |`,
    `|${head.map((_, i) => (i ? " ---: " : " --- ")).join("|")}|`,
    ...rows.map((row) => `| ${row.join(" | ")} |`),
  ].join("\n");
const both = (fn) =>
  ["M", "F"].forEach((sex) => add(`**${PEOPLE[sex]}**`, fn(sex)));

const top = ([, b, c, d]) => {
  const disc = c * c - 3 * b * d;
  return d < 0 && disc > 0 ? (-c - Math.sqrt(disc)) / (3 * d) : Infinity;
};
const refV1 = (k, bw) => {
  const x = Math.min(Math.log(bw / 80), top(k));
  return Math.exp(k[0] + k[1] * x + k[2] * x * x + k[3] * x ** 3);
};
const refK0 = ([a, b, c], sex, bw) => {
  const x = Math.min(
    Math.log(Math.min(bw, sex === "M" ? 130 : 100) / 80),
    -b / (2 * c),
  );
  return Math.exp(a + b * x + c * x * x);
};
const load = (x) => {
  const v = Math.ceil(x * 2 - 1e-9) / 2;
  return fr(v);
};

add(
  "# Annexe de calibration SBD (lot K-1)",
  "Tableaux générés par `annexe.mjs` depuis `resultats.json`. Ne pas modifier à la main. Trois valeurs séparées par « / » désignent squat, bench et deadlift. La version 1 est **candidate** : elle n'est pas validée.",
  "## 1. Version 1 candidate : paramètres",
  "### Courbe de référence, 20 à 34 ans",
  "`R = exp(a + b·x + c·x² + d·x³)`, avec `x = ln(poids ÷ 80)`. Après son maximum, la courbe reste constante.",
  table(
    ["Mouvement", "a", "b", "c", "d"],
    ["M", "F"].flatMap((sex) =>
      MOVES.map((m, j) => [
        `${m}, ${PEOPLE[sex].toLowerCase()}`,
        ...r.v1[sex].curves[j].map((v) => fr(v, 5)),
      ]),
    ),
  ),
  "### Facteur d'âge continu",
  "Interpolation linéaire entre deux âges du tableau ; valeur constante de 72 à 74 ans.",
);
both((sex) =>
  table(
    ["Âge", ...MOVES],
    r.v1[sex].knots.map(([age, f]) => [age, ...f.map((v) => fr(v, 3))]),
  ),
);
add(
  "### Seuil Chad selon l'âge (%)",
  "Constant jusqu'à 57 ans, interpolé ensuite, puis constant après le dernier âge du tableau.",
);
both((sex) =>
  table(
    ["Âge", ...MOVES],
    r.v1[sex].chadKnots.map(([age, f]) => [age === 57 ? "18 à 57" : age, ...f]),
  ),
);

add(
  "## 2. Seuils de 20 à 34 ans : K-0 et version 1 candidate (kg)",
  "Chaque case indique « K-0 → version 1 ».",
);
for (const sex of ["M", "F"])
  MOVES.forEach((move, j) => {
    const weights =
      sex === "M"
        ? [55, 60, 70, 80, 90, 100, 120, 130, 150, 170]
        : [45, 50, 60, 70, 80, 90, 100, 120, 140];
    const chad = [r.k0[sex].chad[j], r.v1[sex].chadKnots[0][1][j]];
    add(
      `### ${move}, ${PEOPLE[sex].toLowerCase()}`,
      table(
        ["Poids", ...RANKS],
        weights.map((bw) => [
          `${bw} kg`,
          ...[35, 55, 70, 85, 100, null].map(
            (s) =>
              `${load((refK0(r.k0[sex].curves[j], sex, bw) * (s ?? chad[0])) / 100)} → ${load((refV1(r.v1[sex].curves[j], bw) * (s ?? chad[1])) / 100)}`,
          ),
        ]),
      ),
    );
  });

add(
  "## 3. Contrôle selon le poids, 20 à 34 ans",
  "Médiane observée en % de la référence (idéal : 100), puis P95 entre parenthèses.",
);
both((sex) =>
  table(
    ["Poids (kg)", "Athlètes", "K-0", "Version 1"],
    r.poids[sex]
      .filter((p) => p.n >= 100)
      .map((p) => [
        p.a === 400 ? `${fr(p.de)} et plus` : `${fr(p.de)} à ${fr(p.a)}`,
        int(p.n),
        ...["k0", "v1"].map((k) =>
          three(p[k], (v) => `${fr(v.mediane, 0)} (${fr(v.p95, 0)})`),
        ),
      ]),
  ),
);

add(
  "## 4. Contrôle de l'âge, année par année",
  "Écart entre la médiane observée à chaque âge et la référence corrigée, en points : moyenne, puis maximum entre parenthèses. Les âges avec moins de 60 athlètes sont exclus.",
);
both((sex) =>
  table(
    ["Âges", "Années contrôlées", "K-0, par tranche", "Version 1, continue"],
    r.ageAnnuel[sex].map((z) => [
      z.ages.replace("-", " à "),
      z.annees,
      ...["k0", "v1"].map((k) =>
        three(z[k], (v) => `${fr(v.moyen, 1)} (${fr(v.max, 1)})`),
      ),
    ]),
  ),
);

add(
  "## 5. Part des compétiteurs au niveau Chad (%)",
  "Valeur attendue : environ 5 %. Les effectifs diffèrent car les domaines de poids diffèrent.",
);
both((sex) =>
  table(
    ["Âge", "n K-0", "K-0", "n version 1", "Version 1"],
    r.partChad[sex].map((p, i) => {
      const v = r.v1[sex].partChad[i];
      return [
        p.band.join(" à "),
        int(p.n),
        three(p.k0, (x) => fr(x, 1)),
        int(v.n),
        three(v.part, (x) => fr(x, 1)),
      ];
    }),
  ),
);
add(
  "### P95 mesuré après 60 ans, avec intervalle à 95 %",
  "En % de la référence de même âge et de même poids (version 1).",
);
both((sex) =>
  table(
    ["Âge", "Athlètes", ...MOVES],
    r.v1[sex].chad
      .slice(3)
      .map((p) => [
        p.band.join(" à "),
        int(p.n),
        ...p.p95.map(
          (v) =>
            `${fr(v.valeur, 1)} (${fr(v.ic95[0], 1)} à ${fr(v.ic95[1], 1)})`,
        ),
      ]),
  ),
);

add(
  "## 6. Sensibilité au choix de la population",
  "Référence recalculée en % de celle de K-0, pour un homme de 80 kg et une femme de 60 kg.",
  table(
    ["Population de 20 à 34 ans", "Catégorie", "Athlètes", "Référence"],
    r.sensibilite.map((s) => [
      s.nom,
      PEOPLE[s.sex],
      int(s.n),
      three(s.ratio, (v) => fr(v, 1)),
    ]),
  ),
  "## 7. Débutants en compétition",
  "Pourcentages de l'échelle K-0 à la première performance connue, 20 à 34 ans : P5, médiane, puis part d'athlètes sous Argent (55 %).",
  table(
    ["Groupe", "Catégorie", "Athlètes", ...MOVES],
    r.debutantsCompetition.map((g) => [
      g.nom,
      PEOPLE[g.sex],
      int(g.n),
      ...g.mouvements.map(
        (m) => `${m.p5} ; ${m.mediane} ; ${fr(m.sousArgent, 1)} %`,
      ),
    ]),
  ),
);
fs.writeFileSync(new URL("annexe-calibration.md", here), out.join("\n"));
