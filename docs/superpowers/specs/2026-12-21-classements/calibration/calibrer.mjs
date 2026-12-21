// K-1, étape 2 : recalcul de K-0 depuis les sources, contrôles, version 1 candidate.
// Usage : node calibrer.mjs <extrait.csv> <hommes.xlsx> <femmes.xlsx>
// Écrit resultats.json et tracabilite-seuils-k0.csv à côté de ce fichier.
import fs from "node:fs";
import * as c from "./commun.mjs";

const [extract, menXlsx, womenXlsx] = process.argv.slice(2);
const here = new URL("./", import.meta.url);
const annex = fs.readFileSync(new URL("../annexe-seuils.md", here), "utf8");
const RANKS = ["Bronze", "Argent", "Or", "Elite", "Champion", "Chad"];
const NAMES = { M: ["Homme", "hommes"], F: ["Femme", "femmes"] };
const MOVES = ["Squat", "Bench", "Deadlift"];
const RUNS = ["5 km", "10 km", "Semi", "Marathon"];
const ADULT = [20, 34];
const map3 = (fn) => [0, 1, 2].map(fn);

const all = c.readMeets(extract);
const scope = all.filter(c.inScope);
const best = c.perAthlete(scope);
const first = c.perAthlete(scope, "first");
const result = {
  compte: { performances: scope.length, athletes: best.length },
};

// ---------- 1. K-0 depuis les sources ----------
const k0 = {};
for (const sex of c.SEXES) {
  const inside = best.filter((m) => m.sex === sex && c.inDomain(m));
  const adults = inside
    .filter((m) => c.isAge(m, ADULT))
    .sort((a, b) => a.bw - b.bw);
  const curves = map3((j) => c.fitCurve(adults, j));
  const pct = (m, j) => (100 * m.lifts[j]) / c.reference(curves[j], sex, m.bw);
  const ages = c.BANDS.slice(0, -1).map((band) => {
    const group = inside.filter((m) => c.isAge(m, band));
    const raw = map3((j) => c.median(group.map((m) => pct(m, j))) / 100);
    return {
      band,
      n: group.length,
      factors: band[0] === 20 ? [1, 1, 1] : raw.map((v) => c.round(v, 3)),
    };
  });
  k0[sex] = {
    n: adults.length,
    curves: curves.map((k) => k.map((v) => c.round(v, 5))),
    chad: map3((j) =>
      Math.round(c.quantile(c.asc(adults.map((m) => pct(m, j))), 95)),
    ),
    ages,
  };
}
result.k0 = k0;
const factorK0 = (sex, j, age) =>
  k0[sex].ages.find(({ band }) => age >= band[0] && age < band[1] + 1).factors[
    j
  ];
const pctK0 = (m, j) =>
  (100 * m.lifts[j]) /
  (c.reference(k0[m.sex].curves[j], m.sex, m.bw) * factorK0(m.sex, j, m.age));

// ---------- 2. Comparaison avec l'annexe K-0 et traçabilité ----------
const num = (s) => +s.replace(",", ".").replace(/\s/g, "");
const rows = (title) => {
  const from = annex.indexOf(`${title}\n`);
  if (from < 0) throw new Error(`Section absente : ${title}`);
  const body = annex.slice(from + title.length);
  const stop = body.search(/\n#{2,3} |\n\*\*/);
  return body
    .slice(0, stop < 0 ? undefined : stop)
    .split("\n")
    .filter((l) => l.startsWith("| "))
    .map((l) =>
      l
        .split("|")
        .slice(1, -1)
        .map((x) => x.trim()),
    )
    .filter((r, i) => i > 0 && !r[0].startsWith("-"));
};
const road = {
  M: c.readRoadStandards(menXlsx, c.SHA.courseHommes),
  F: c.readRoadStandards(womenXlsx, c.SHA.courseFemmes),
};
const clock = (x) => {
  const s = Math.floor(x + 1e-9);
  const tail = String(s % 60).padStart(2, "0");
  const min = Math.floor((s % 3600) / 60);
  return s >= 3600
    ? `${Math.floor(s / 3600)}:${String(min).padStart(2, "0")}:${tail}`
    : `${min}:${tail}`;
};
const load = (x) => Math.ceil(x * 2 - 1e-9) / 2;
const trace = [
  "discipline;epreuve;categorie;age;poids_kg;rang;seuil_pct;reference;formule;source;athletes_voisins;publie_k0;recalcule;identique",
];
const check = {
  course: [0, 0],
  sbd: [0, 0],
  parametres: [0, 0],
  references: [0, 0],
};
const tally = (key, ok) => {
  check[key][0]++;
  if (!ok) check[key][1]++;
};
RUNS.forEach((name, k) => {
  for (const row of rows(`### ${name}`)) {
    const sex = row[0].startsWith("Homme") ? "M" : "F";
    const age = +row[0].match(/\d+/)[0];
    [30, 40, 50, 60, 70, 80].forEach((level, i) => {
      const ref = road[sex][age][k];
      const value = clock((ref * 100) / level);
      tally("course", value === row[i + 1]);
      trace.push(
        [
          "course",
          name,
          NAMES[sex][0],
          age,
          "",
          RANKS[i],
          level,
          ref,
          "reference*100/seuil",
          sex === "M" ? "age-grade-2025-hommes" : "age-grade-2025-femmes",
          "",
          row[i + 1],
          value,
          value === row[i + 1] ? "oui" : "non",
        ].join(";"),
      );
    });
  }
});
for (const sex of c.SEXES) {
  const adults = best.filter(
    (m) => m.sex === sex && c.isAge(m, ADULT) && c.inDomain(m),
  );
  MOVES.forEach((name, j) => {
    for (const row of rows(`### ${name}, ${NAMES[sex][1]}`)) {
      const bw = parseFloat(row[0]);
      const near = adults.filter(
        (m) => Math.abs(m.bw - bw) <= bw * 0.05,
      ).length;
      const ref = c.reference(k0[sex].curves[j], sex, bw);
      [...c.LEVELS, k0[sex].chad[j]].forEach((level, i) => {
        const value = load((ref * level) / 100);
        tally("sbd", value === num(row[i + 1]));
        trace.push(
          [
            "sbd",
            name,
            NAMES[sex][0],
            "20-34",
            bw,
            RANKS[i],
            level,
            ref.toFixed(3),
            "exp(a+b*x+c*x^2)*seuil/100",
            "openpowerlifting-2026-12-19",
            near,
            num(row[i + 1]),
            value,
            value === num(row[i + 1]) ? "oui" : "non",
          ].join(";"),
        );
      });
    }
    const published = rows("### Courbe de référence, 20 à 34 ans").find(
      (r) => r[0] === `${NAMES[sex][0]}, ${name.toLowerCase()}`,
    );
    [...k0[sex].curves[j], k0[sex].chad[j]].forEach((v, i) =>
      tally("parametres", v === num(published[i + 1])),
    );
  });
  rows(sex === "M" ? "**Hommes**" : "**Femmes**").forEach((row, i) =>
    map3((j) =>
      tally("parametres", k0[sex].ages[i].factors[j] === num(row[j + 1])),
    ),
  );
}
for (const row of rows("## 4. Course : temps de référence complets"))
  row
    .slice(1)
    .forEach((v, i) =>
      tally("references", num(v) === road[i < 4 ? "M" : "F"][row[0]][i % 4]),
    );
result.verification = Object.fromEntries(
  Object.entries(check).map(([k, [n, bad]]) => [
    k,
    { controles: n, ecarts: bad },
  ]),
);
fs.writeFileSync(
  new URL("tracabilite-seuils-k0.csv", here),
  trace.join("\n") + "\n",
);

// ---------- 3. Version 1 candidate ----------
// Courbe de degré 3 sur un domaine élargi ; correction d'âge continue ; Chad par âge après 60 ans.
const WIDE = { M: [55, 170], F: [45, 140] };
const KNOTS = [
  [18, 18, 18],
  [19, 19, 19],
  [20, 20, 20],
  [22, 0, 0],
  [29, 0, 0],
  [32, 31, 33],
  [37, 35, 39],
  [42, 40, 44],
  [47, 45, 49],
  [52, 50, 54],
  [57, 55, 59],
  [62, 60, 64],
  [67, 65, 69],
  [72, 70, 74],
];
const between = (points, age, j) => {
  if (age <= points[0][0]) return points[0][1][j];
  for (let i = 1; i < points.length; i++)
    if (age <= points[i][0]) {
      const [x0, y0] = points[i - 1];
      const [x1, y1] = points[i];
      return y0[j] + ((y1[j] - y0[j]) * (age - x0)) / (x1 - x0);
    }
  return points.at(-1)[1][j];
};
const wide = (m) => m.bw >= WIDE[m.sex][0] && m.bw <= WIDE[m.sex][1];
// Au-delà de son maximum, la courbe reste constante (deadlift hommes, vers 141 kg).
const cubic = (k, bw) => {
  let x = Math.log(bw / 80);
  const disc = k[2] ** 2 - 3 * k[1] * k[3];
  if (k[3] < 0 && disc > 0)
    x = Math.min(x, (-k[2] - Math.sqrt(disc)) / (3 * k[3]));
  return Math.exp(k[0] + k[1] * x + k[2] * x * x + k[3] * x ** 3);
};
const random = c.randomizer();
const v1 = {};
for (const sex of c.SEXES) {
  const inside = best.filter((m) => m.sex === sex && wide(m));
  const adults = inside
    .filter((m) => c.isAge(m, ADULT))
    .sort((a, b) => a.bw - b.bw);
  const curves = map3((j) =>
    c.fitCurve(adults, j, 40, 3).map((v) => c.round(v, 5)),
  );
  const pct = (m, j) => (100 * m.lifts[j]) / cubic(curves[j], m.bw);
  const knots = KNOTS.map(([x, from, to]) => {
    if (!from) return [x, [1, 1, 1]];
    const group = inside.filter((m) => c.isAge(m, [from, to]));
    return [
      x,
      map3((j) =>
        c.round(Math.min(1, c.median(group.map((m) => pct(m, j))) / 100), 3),
      ),
    ];
  });
  const graded = (m, j) => pct(m, j) / between(knots, m.age, j);
  const chad = [ADULT, [35, 44], [45, 59], [60, 64], [65, 69], [70, 74]].map(
    (band) => {
      const group = inside.filter((m) => c.isAge(m, band));
      return {
        band,
        n: group.length,
        p95: map3((j) => {
          const values = group.map((m) => graded(m, j));
          // Au-delà de 20 000 athlètes l'intervalle est inférieur à 1 point : non calculé.
          const ci =
            values.length > 20000 ? null : c.interval(values, 95, 200, random);
          return {
            valeur: c.round(c.quantile(c.asc(values), 95), 1),
            ic95: ci && ci.map((v) => c.round(v, 1)),
          };
        }),
      };
    },
  );
  // Seuil Chad : P95 des 20-34 ans jusqu'à 57 ans, puis P95 mesuré à 62, 67 et 72 ans, jamais
  // décroissant. Un P95 dont l'intervalle dépasse 15 points n'est pas retenu.
  const chadKnots = [[57, chad[0].p95.map((p) => Math.round(p.valeur))]];
  [62, 67, 72].forEach((x, i) => {
    const { p95 } = chad[i + 3];
    const usable = p95.every((p) => p.ic95[1] - p.ic95[0] <= 15);
    const old = chadKnots.at(-1)[1];
    if (usable)
      chadKnots.push([
        x,
        map3((j) => Math.max(old[j], Math.round(p95[j].valeur))),
      ]);
  });
  const partChad = [...c.BANDS.slice(0, -1), [60, 74]].map((band) => {
    const group = inside.filter((m) => c.isAge(m, band));
    const over = (m, j) => graded(m, j) >= between(chadKnots, m.age, j);
    return {
      band,
      n: group.length,
      part: map3((j) =>
        c.round(
          (100 * group.filter((m) => over(m, j)).length) / group.length,
          1,
        ),
      ),
    };
  });
  // Charge Chad en % de la référence 20-34 ans : ne doit pas remonter avec l'âge après 30 ans.
  const chadLoad = Array.from({ length: 45 }, (_, i) =>
    map3((j) => between(knots, 30 + i, j) * between(chadKnots, 30 + i, j)),
  );
  const hausseMaxChad = map3((j) =>
    c.round(
      Math.max(...chadLoad.slice(1).map((v, i) => v[j] - chadLoad[i][j])),
      2,
    ),
  );
  v1[sex] = {
    domaine: WIDE[sex],
    n: adults.length,
    curves,
    knots,
    chad,
    chadKnots,
    partChad,
    hausseMaxChad,
  };
  // Croissance avec le poids, et écart avec K-0.
  const weights = Array.from(
    { length: WIDE[sex][1] - WIDE[sex][0] + 1 },
    (_, i) => WIDE[sex][0] + i,
  );
  v1[sex].premierPoidsDecroissant = map3(
    (j) =>
      weights.find(
        (w, i) => i && cubic(curves[j], w) < cubic(curves[j], w - 1),
      ) ?? null,
  );
  v1[sex].ecartK0Pct = Object.fromEntries(
    weights
      .filter((w) => w % 10 === 0 || w === WIDE[sex][0])
      .map((w) => [
        w,
        map3((j) =>
          c.round(
            (100 * cubic(curves[j], w)) /
              c.reference(k0[sex].curves[j], sex, w) -
              100,
            1,
          ),
        ),
      ]),
  );
}
result.v1 = v1;

// ---------- 4. Contrôles ----------
const summary = (values) => {
  const s = c.asc(values);
  return {
    mediane: c.round(c.quantile(s, 50), 1),
    p95: c.round(c.quantile(s, 95), 1),
  };
};
const slices = {
  M: [
    45, 50, 55, 60, 67.5, 75, 82.5, 90, 100, 110, 120, 130, 140, 150, 170, 400,
  ],
  F: [30, 40, 43, 45, 50, 55, 60, 67.5, 75, 82.5, 90, 100, 110, 120, 140, 400],
};
result.poids = Object.fromEntries(
  c.SEXES.map((sex) => [
    sex,
    slices[sex].slice(0, -1).map((from, i) => {
      const to = slices[sex][i + 1];
      const g = best.filter(
        (m) => m.sex === sex && c.isAge(m, ADULT) && m.bw >= from && m.bw < to,
      );
      return {
        de: from,
        a: to,
        n: g.length,
        k0: map3((j) => summary(g.map((m) => pctK0(m, j)))),
        v1: map3((j) =>
          summary(
            g.map((m) => (100 * m.lifts[j]) / cubic(v1[sex].curves[j], m.bw)),
          ),
        ),
      };
    }),
  ]),
);
result.ageAnnuel = Object.fromEntries(
  c.SEXES.map((sex) => {
    const zones = [
      [18, 29],
      [30, 44],
      [45, 59],
      [60, 74],
    ].map(([from, to]) => {
      const gaps = { k0: [[], [], []], v1: [[], [], []] };
      for (let age = from; age <= to; age++) {
        const g = best.filter(
          (m) => m.sex === sex && c.inDomain(m) && Math.floor(m.age) === age,
        );
        if (g.length < 60) continue;
        map3((j) => {
          gaps.k0[j].push(Math.abs(c.median(g.map((m) => pctK0(m, j))) - 100));
          gaps.v1[j].push(
            Math.abs(
              c.median(
                g.map(
                  (m) =>
                    (100 * m.lifts[j]) /
                    (cubic(v1[sex].curves[j], m.bw) *
                      between(v1[sex].knots, m.age, j)),
                ),
              ) - 100,
            ),
          );
        });
      }
      const stats = (lists) =>
        lists.map((l) => ({
          moyen: c.round(l.reduce((a, b) => a + b, 0) / l.length, 1),
          max: c.round(Math.max(...l), 1),
        }));
      return {
        ages: `${from}-${to}`,
        annees: gaps.k0[0].length,
        k0: stats(gaps.k0),
        v1: stats(gaps.v1),
      };
    });
    return [sex, zones];
  }),
);
result.partChad = Object.fromEntries(
  c.SEXES.map((sex) => [
    sex,
    [...c.BANDS.slice(0, -1), [60, 74]].map((band) => {
      const g = best.filter(
        (m) => m.sex === sex && c.isAge(m, band) && c.inDomain(m),
      );
      return {
        band,
        n: g.length,
        k0: map3((j) =>
          c.round(
            c.share(
              g.map((m) => pctK0(m, j)),
              k0[sex].chad[j],
            ),
            1,
          ),
        ),
      };
    }),
  ]),
);
// Âge et poids indépendants ? Médiane de chaque tiers de poids, en % de celle de la tranche d'âge.
result.ageEtPoids = Object.fromEntries(
  c.SEXES.map((sex) => [
    sex,
    c.BANDS.slice(0, -1).map((band) => {
      const g = best
        .filter((m) => m.sex === sex && c.isAge(m, band) && c.inDomain(m))
        .sort((a, b) => a.bw - b.bw);
      const third = Math.floor(g.length / 3);
      const middle = map3((j) => c.median(g.map((m) => pctK0(m, j))));
      const tiers = [
        g.slice(0, third),
        g.slice(third, 2 * third),
        g.slice(2 * third),
      ];
      return {
        band,
        n: g.length,
        tiers: tiers.map((part) =>
          map3((j) =>
            c.round(
              (100 * c.median(part.map((m) => pctK0(m, j)))) / middle[j],
              1,
            ),
          ),
        ),
      };
    }),
  ]),
);
const seventyFive = (sex) =>
  best.filter((m) => m.sex === sex && c.isAge(m, [75, 89]) && c.inDomain(m))
    .length;
result.plusDe75 = { M: seventyFive("M"), F: seventyFive("F") };
// Sensibilité au choix de la population (référence recalculée / K-0, en %).
const wide34 = (list, sex) =>
  list
    .filter((m) => m.sex === sex && c.isAge(m, ADULT) && c.inDomain(m))
    .sort((a, b) => a.bw - b.bw);
const populations = {
  "Première compétition": first,
  "Âge exact connu": c.perAthlete(scope.filter((m) => Number.isInteger(m.age))),
  "Compétitions 2015 à 2019": c.perAthlete(
    scope.filter((m) => m.date < "2020"),
  ),
  "Compétitions depuis 2022": c.perAthlete(
    scope.filter((m) => m.date >= "2022"),
  ),
  "Fédérations non testées": c.perAthlete(
    all.filter(
      (m) => !m.tested && m.sanctioned && m.date >= "2015-01-01" && m.age >= 14,
    ),
  ),
};
result.sensibilite = Object.entries(populations).flatMap(([nom, list]) =>
  c.SEXES.map((sex) => {
    const g = wide34(list, sex);
    const bw = sex === "M" ? 80 : 60;
    const ratio = map3((j) =>
      c.round(
        (100 * c.reference(c.fitCurve(g, j), sex, bw)) /
          c.reference(k0[sex].curves[j], sex, bw),
        1,
      ),
    );
    return { nom, sex, n: g.length, poids: bw, ratio };
  }),
);
result.agesApproches = c.round(
  100 -
    c.share(
      best.map((m) => (m.age % 1 ? 0 : 1)),
      1,
    ),
  1,
);
// Débutants en compétition : première performance connue, toutes compétitions.
const firstEver = new Set(c.perAthlete(all, "first"));
const beginners = all.filter(
  (m) =>
    firstEver.has(m) &&
    m.date >= "2015-01-01" &&
    c.isAge(m, ADULT) &&
    c.inDomain(m),
);
const groups = {
  "Division novice": beginners.filter((m) => m.novice),
  "Compétition non homologuée": beginners.filter((m) => !m.sanctioned),
  "Première compétition homologuée": first.filter(
    (m) => c.isAge(m, ADULT) && c.inDomain(m),
  ),
};
result.debutantsCompetition = Object.entries(groups).flatMap(([nom, list]) =>
  c.SEXES.map((sex) => {
    const g = list.filter((m) => m.sex === sex);
    return {
      nom,
      sex,
      n: g.length,
      mouvements: map3((j) => {
        const s = c.asc(g.map((m) => pctK0(m, j)));
        return {
          p5: c.round(c.quantile(s, 5), 0),
          mediane: c.round(c.quantile(s, 50), 0),
          sousArgent: c.round(100 - c.share([...s], 55), 1),
        };
      }),
    };
  }),
);
// Études publiées (moyennes de groupe) situées sur l'échelle K-0, référence 20-34 ans.
const STUDIES = [
  ["PMC12721101, groupe TRT, départ", "M", 74.6, [113.18, 64.55, 119.18]],
  ["PMC12721101, groupe CSRT, départ", "M", 78.64, [111.36, 64.55, 111.55]],
  ["PMC12721101, groupe TRT, 12 semaines", "M", 72.9, [154.32, 80.68, 145]],
  ["PMC12721101, groupe CSRT, 12 semaines", "M", 75.99, [158.64, 81.36, 148]],
  ["PMC9107721, groupe 1, départ", "F", 66.5, [null, 36.1, null]],
  ["PMC9107721, groupe 2, départ", "F", 70.9, [null, 34.5, null]],
  ["PMC7739250, départ", "F", 71.4, [null, 33.79, null]],
  ["Kim, Mayhew et Peterson", "F", 61.6, [null, 31.9, null]],
];
result.etudes = STUDIES.map(([nom, sex, bw, kg]) => ({
  nom,
  sex,
  bw,
  kg,
  pct: kg.map(
    (v, j) =>
      v && c.round((100 * v) / c.reference(k0[sex].curves[j], sex, bw), 1),
  ),
}));
fs.writeFileSync(
  new URL("resultats.json", here),
  JSON.stringify(result, null, 1) + "\n",
);
console.log(JSON.stringify(result.verification));
