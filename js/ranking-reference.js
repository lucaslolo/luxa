// Référentiels des classements LUXA FIT (données seulement, aucun calcul).
//
// Le même fichier sert au navigateur (<script src>) et au serveur (import). Il
// n'utilise ni page, ni stockage, ni réseau. Lecture : LuxaRankingReference.
//
// RÈGLES
// - Une version officielle ne change plus jamais : on en ajoute une autre. Une
//   candidate utilisée par des membres change aussi d'identifiant. L'empreinte
//   de chaque version est contrôlée par tests/unit/ranking-reference.unit.mjs.
// - Une zone sans statut est indisponible. Une valeur rejetée en K-0 ou K-1 n'a
//   pas sa place ici.
// - HYROX n'a aucune version, donc aucun rang.
//
// Sources, méthode et conditions de publication :
// docs/superpowers/specs/2026-12-21-classements/ (K-0, K-1, k2/ et k3/).
(() => {
  const RANKS = ["bronze", "argent", "or", "elite", "champion", "chad"];
  const EVENTS = {
    running: ["fiveKm", "tenKm", "halfMarathon", "marathon"],
    strength: ["squat", "bench", "deadlift"],
    hyrox: [
      "skiErg",
      "sledPush",
      "sledPull",
      "burpees",
      "row",
      "farmersCarry",
      "sandbagLunges",
      "wallBalls",
    ],
  };

  // Une règle de statut s'applique à tout ce qu'elle ne limite pas. ages :
  // bornes comprises. weights : au-dessus de la première, jusqu'à la seconde
  // comprise. Si plusieurs règles s'appliquent, la plus prudente gagne.
  const VERSIONS = {
    // Valeurs K-0 (annexe, section 4), non recalibrées en K-1.
    // Tables « Age Grade Road 2025 » d'Alan Jones, CC0 1.0.
    "running-1": {
      id: "running-1",
      discipline: "running",
      formula: "road-time-1",
      ages: [18, 99],
      percents: [30, 40, 50, 60, 70, 80],
      // Secondes de référence, une valeur par âge de 18 à 99 ans.
      events: {
        fiveKm: {
          homme: [
            769, 769, 769, 769, 769, 769, 769, 769, 769, 769, 769, 769, 769,
            770, 772, 774, 778, 783, 788, 794, 800, 806, 812, 818, 824, 830,
            836, 843, 849, 856, 863, 869, 876, 883, 891, 898, 905, 913, 920,
            928, 936, 944, 952, 961, 969, 978, 987, 995, 1005, 1014, 1023, 1034,
            1046, 1059, 1073, 1088, 1105, 1123, 1143, 1165, 1188, 1214, 1242,
            1273, 1306, 1343, 1384, 1428, 1477, 1532, 1592, 1660, 1736, 1822,
            1920, 2032, 2163, 2314, 2494, 2709, 2971, 3300,
          ],
          femme: [
            838, 834, 834, 834, 834, 834, 834, 834, 834, 834, 835, 836, 837,
            839, 842, 845, 848, 852, 856, 861, 866, 872, 878, 885, 892, 900,
            909, 919, 929, 939, 949, 960, 971, 982, 993, 1005, 1017, 1029, 1041,
            1054, 1067, 1081, 1094, 1108, 1123, 1138, 1153, 1169, 1185, 1202,
            1219, 1236, 1254, 1273, 1292, 1312, 1332, 1353, 1375, 1397, 1421,
            1448, 1479, 1512, 1550, 1591, 1637, 1689, 1747, 1811, 1884, 1967,
            2061, 2169, 2294, 2439, 2610, 2814, 3061, 3366, 3752, 4253,
          ],
        },
        tenKm: {
          homme: [
            1613, 1600, 1589, 1584, 1584, 1584, 1584, 1584, 1584, 1584, 1584,
            1584, 1584, 1585, 1586, 1589, 1593, 1599, 1605, 1613, 1622, 1632,
            1644, 1657, 1670, 1683, 1697, 1710, 1724, 1739, 1753, 1768, 1783,
            1798, 1813, 1829, 1845, 1861, 1878, 1895, 1912, 1929, 1947, 1965,
            1983, 2002, 2021, 2041, 2061, 2081, 2102, 2123, 2145, 2167, 2193,
            2221, 2252, 2286, 2324, 2365, 2410, 2460, 2514, 2573, 2638, 2710,
            2789, 2876, 2972, 3080, 3199, 3333, 3484, 3655, 3849, 4073, 4331,
            4634, 4994, 5427, 5955, 6617,
          ],
          femme: [
            1758, 1740, 1729, 1726, 1726, 1726, 1726, 1726, 1726, 1726, 1726,
            1728, 1729, 1732, 1736, 1740, 1745, 1751, 1758, 1765, 1774, 1783,
            1794, 1805, 1817, 1831, 1845, 1860, 1877, 1895, 1914, 1935, 1956,
            1979, 2002, 2025, 2049, 2073, 2098, 2124, 2150, 2177, 2205, 2233,
            2262, 2292, 2323, 2354, 2387, 2420, 2454, 2489, 2526, 2563, 2601,
            2641, 2681, 2724, 2769, 2819, 2874, 2936, 3004, 3080, 3164, 3257,
            3361, 3478, 3608, 3755, 3920, 4109, 4325, 4573, 4863, 5203, 5609,
            6101, 6706, 7469, 8457, 9790,
          ],
        },
        halfMarathon: {
          homme: [
            3504, 3468, 3451, 3451, 3451, 3451, 3451, 3451, 3451, 3451, 3451,
            3451, 3451, 3451, 3452, 3457, 3465, 3476, 3490, 3507, 3528, 3553,
            3581, 3610, 3639, 3669, 3700, 3731, 3763, 3795, 3828, 3861, 3895,
            3930, 3964, 4000, 4037, 4074, 4112, 4150, 4189, 4229, 4270, 4312,
            4353, 4397, 4441, 4486, 4532, 4578, 4626, 4675, 4725, 4778, 4837,
            4902, 4974, 5053, 5139, 5234, 5339, 5454, 5580, 5717, 5869, 6036,
            6221, 6426, 6654, 6908, 7191, 7510, 7872, 8282, 8754, 9299, 9937,
            10691, 11596, 12697, 14074, 15830,
          ],
          femme: [
            3897, 3841, 3802, 3780, 3772, 3772, 3772, 3772, 3772, 3772, 3773,
            3775, 3780, 3786, 3794, 3804, 3816, 3830, 3845, 3863, 3883, 3905,
            3929, 3955, 3984, 4015, 4049, 4085, 4124, 4166, 4211, 4259, 4309,
            4361, 4414, 4468, 4523, 4580, 4638, 4699, 4760, 4823, 4887, 4954,
            5022, 5092, 5164, 5239, 5315, 5394, 5475, 5559, 5644, 5733, 5825,
            5920, 6017, 6118, 6225, 6345, 6479, 6627, 6792, 6976, 7181, 7409,
            7665, 7954, 8279, 8647, 9069, 9552, 10110, 10765, 11535, 12457,
            13578, 14974, 16742, 19060, 22241, 26828,
          ],
        },
        marathon: {
          homme: [
            7474, 7368, 7293, 7249, 7235, 7235, 7235, 7235, 7235, 7235, 7235,
            7235, 7235, 7235, 7235, 7235, 7235, 7235, 7236, 7250, 7283, 7334,
            7395, 7458, 7522, 7586, 7652, 7719, 7787, 7856, 7927, 7999, 8072,
            8147, 8223, 8300, 8379, 8459, 8541, 8624, 8710, 8796, 8885, 8975,
            9068, 9162, 9258, 9356, 9456, 9559, 9663, 9770, 9880, 9992, 10112,
            10244, 10391, 10551, 10730, 10924, 11139, 11374, 11634, 11917,
            12232, 12576, 12959, 13381, 13852, 14375, 14964, 15623, 16372,
            17222, 18201, 19329, 20654, 22214, 24093, 26376, 29232, 32871,
          ],
          femme: [
            8458, 8302, 8161, 8046, 7954, 7884, 7835, 7805, 7796, 7796, 7798,
            7802, 7809, 7819, 7833, 7849, 7869, 7891, 7917, 7946, 7979, 8015,
            8054, 8096, 8143, 8193, 8247, 8306, 8368, 8435, 8506, 8583, 8664,
            8751, 8843, 8940, 9045, 9156, 9273, 9396, 9524, 9653, 9788, 9926,
            10067, 10214, 10363, 10518, 10678, 10841, 11011, 11185, 11366,
            11553, 11745, 11944, 12157, 12394, 12658, 12948, 13272, 13629,
            14029, 14475, 14969, 15527, 16151, 16860, 17666, 18584, 19647,
            20878, 22332, 24062, 26144, 28715, 31938, 36126, 41757, 49688,
            61775, 82236,
          ],
        },
      },
      statuses: [
        { status: "confirmed", reason: "K-0, section 9" },
        // Bronze plus lent que 12 min/km : K-0, section 3.5.
        ...[
          ["homme", "fiveKm", 73],
          ["homme", "tenKm", 71],
          ["homme", "halfMarathon", 67],
          ["homme", "marathon", 63],
          ["femme", "fiveKm", 59],
          ["femme", "tenKm", 59],
          ["femme", "halfMarathon", 55],
          ["femme", "marathon", 55],
        ].map(([category, event, from]) => ({
          category,
          events: [event],
          ranks: ["bronze"],
          ages: [from, 99],
          status: "to-confirm",
          reason: "K-0, section 3.5",
        })),
      ],
      source:
        "Age Grade Road 2025, commit 4aac6737cb9f216c90a0a610355667cd3d921c61",
    },

    // Version 1 de K-1, candidate (resultats.json, clé « v1 »).
    // Données OpenPowerlifting du 19 décembre 2026, domaine public.
    "strength-1": {
      id: "strength-1",
      discipline: "strength",
      formula: "lift-cubic-1",
      ages: [18, 74],
      weights: { homme: [55, 170], femme: [45, 140] },
      // Bronze à Champion ; Chad dépend de l'âge (chad, ci-dessous).
      percents: [35, 55, 70, 85, 100],
      // curve : a, b, c, d. ageFactor et chad : [âge, valeur], interpolés.
      events: {
        squat: {
          homme: {
            curve: [5.25175, 0.69431, -0.25963, -0.10429],
            ageFactor: [
              [18, 0.933],
              [19, 0.968],
              [20, 0.985],
              [22, 1],
              [29, 1],
              [32, 0.982],
              [37, 0.947],
              [42, 0.917],
              [47, 0.878],
              [52, 0.841],
              [57, 0.802],
              [62, 0.726],
              [67, 0.674],
              [72, 0.596],
            ],
            chad: [
              [57, 130],
              [62, 139],
              [67, 144],
              [72, 144],
            ],
          },
          femme: {
            curve: [4.84803, 0.36064, -0.23798, 0.67102],
            ageFactor: [
              [18, 0.921],
              [19, 0.959],
              [20, 0.978],
              [22, 1],
              [29, 1],
              [32, 0.969],
              [37, 0.937],
              [42, 0.901],
              [47, 0.856],
              [52, 0.809],
              [57, 0.758],
              [62, 0.692],
              [67, 0.626],
              [72, 0.565],
            ],
            chad: [
              [57, 139],
              [62, 150],
              [67, 154],
            ],
          },
        },
        bench: {
          homme: {
            curve: [4.82562, 0.70328, -0.299, -0.05564],
            ageFactor: [
              [18, 0.906],
              [19, 0.943],
              [20, 0.962],
              [22, 1],
              [29, 1],
              [32, 1],
              [37, 0.984],
              [42, 0.968],
              [47, 0.94],
              [52, 0.906],
              [57, 0.864],
              [62, 0.799],
              [67, 0.739],
              [72, 0.682],
            ],
            chad: [
              [57, 131],
              [62, 137],
              [67, 137],
              [72, 140],
            ],
          },
          femme: {
            curve: [4.21931, 0.27453, -0.2662, 0.67152],
            ageFactor: [
              [18, 0.911],
              [19, 0.952],
              [20, 0.976],
              [22, 1],
              [29, 1],
              [32, 0.981],
              [37, 0.97],
              [42, 0.94],
              [47, 0.916],
              [52, 0.878],
              [57, 0.835],
              [62, 0.779],
              [67, 0.71],
              [72, 0.662],
            ],
            chad: [
              [57, 147],
              [62, 147],
              [67, 147],
            ],
          },
        },
        deadlift: {
          homme: {
            curve: [5.40468, 0.53907, -0.28594, -0.22187],
            ageFactor: [
              [18, 0.931],
              [19, 0.963],
              [20, 0.978],
              [22, 1],
              [29, 1],
              [32, 0.99],
              [37, 0.961],
              [42, 0.932],
              [47, 0.898],
              [52, 0.864],
              [57, 0.832],
              [62, 0.775],
              [67, 0.74],
              [72, 0.669],
            ],
            chad: [
              [57, 126],
              [62, 131],
              [67, 132],
              [72, 135],
            ],
          },
          femme: {
            curve: [4.99866, 0.23812, -0.32047, 0.38153],
            ageFactor: [
              [18, 0.911],
              [19, 0.95],
              [20, 0.969],
              [22, 1],
              [29, 1],
              [32, 0.985],
              [37, 0.967],
              [42, 0.946],
              [47, 0.911],
              [52, 0.879],
              [57, 0.845],
              [62, 0.806],
              [67, 0.768],
              [72, 0.734],
            ],
            chad: [
              [57, 132],
              [62, 136],
              [67, 137],
            ],
          },
        },
      },
      statuses: [
        // Zones contrôlées en K-1, section 8.
        ...[
          ["homme", 130],
          ["femme", 100],
        ].flatMap(([category, max]) => [
          {
            category,
            events: ["squat", "bench"],
            ages: [20, 59],
            weights: [0, max],
            status: "confirmed",
            reason: "K-1, section 8",
          },
          {
            category,
            events: ["deadlift"],
            ranks: ["elite", "champion", "chad"],
            ages: [20, 59],
            weights: [0, max],
            status: "confirmed",
            reason: "K-1, section 8",
          },
        ]),
        { ages: [60, 74], status: "provisional", reason: "K-1, section 8" },
        {
          category: "homme",
          weights: [150, 170],
          status: "provisional",
          reason: "K-1, section 8",
        },
        {
          category: "femme",
          weights: [120, 140],
          status: "provisional",
          reason: "K-1, section 8",
        },
        {
          events: ["deadlift"],
          ranks: ["bronze", "argent", "or"],
          status: "to-confirm",
          reason: "K-1, section 7",
        },
        {
          category: "femme",
          ranks: ["chad"],
          ages: [70, 74],
          status: "to-confirm",
          reason: "K-1, décision 3",
        },
        // Zones non tranchées en K-1, gardées « à confirmer » par décision du
        // propriétaire (autorisation du lot K-3).
        { ages: [18, 19], status: "to-confirm", reason: "K-3, décision" },
        {
          category: "homme",
          weights: [130, 150],
          status: "to-confirm",
          reason: "K-3, décision",
        },
        {
          category: "femme",
          weights: [100, 120],
          status: "to-confirm",
          reason: "K-3, décision",
        },
      ],
      source: "openpowerlifting-2026-12-19-ff7206c5, calibration K-1",
    },
  };

  // État de chaque version, à part : il évolue sans que le contenu change.
  //   { state: "candidate" }                                   rangs indicatifs
  //   { state: "official", officialFrom }                      publiée
  //   { state: "superseded", officialFrom, supersededAt }      puis remplacée
  // Aucun autre état n'existe : le moteur refuse de démarrer. Les dates sont des
  // horodatages complets, avec fuseau. Le moteur les compare à l'heure du choix
  // du membre : un choix fait trop tôt ou trop tard ne compte jamais.
  const STATES = {
    "running-1": { state: "candidate" },
    "strength-1": { state: "candidate" },
  };

  // Alertes « performance inhabituelle » : paramètres de contrôle provisoires,
  // pas des seuils scientifiques. Elles demandent une confirmation et ne
  // rejettent jamais rien. Pour les changer : ajouter un jeu, puis le désigner
  // dans CURRENT_ALERTS.
  const ALERTS = {
    "alerts-1": {
      id: "alerts-1",
      // Alerte à partir de ce pourcentage de la référence.
      reference: {
        running: 100,
        strength: {
          homme: { squat: 160, bench: 160, deadlift: 150 },
          femme: { squat: 170, bench: 170, deadlift: 160 },
        },
      },
      // Alerte si le gain dépasse percent % en days jours ou moins.
      progress: { percent: 20, days: 90 },
    },
  };
  const CURRENT_ALERTS = "alerts-1";

  // Limites des performances impossibles : règle objective, séparée des seuils
  // et des alertes. Sources, dates et calcul : k3/limites.md.
  // Au-delà du record : pas de rang sans vérification par une personne.
  // Au-delà de la limite : jamais de rang, même confirmée.
  // Pour les changer (nouveau record) : ajouter un jeu, le désigner dans
  // CURRENT_LIMITS et augmenter ENGINE, pour que l'historique soit recalculé.
  const LIMITS = {
    "limits-1": {
      id: "limits-1",
      // Secondes. limit : allure du record du monde de la distance de référence
      // plus courte. road, track : record du monde de la distance.
      running: {
        fiveKm: {
          homme: { limit: 729, road: 769, track: 756 },
          femme: { limit: 810, road: 834, track: 839 },
        },
        tenKm: {
          homme: { limit: 1510, road: 1591, track: 1571 },
          femme: { limit: 1676, road: 1726, track: 1735 },
        },
        halfMarathon: {
          homme: { limit: 3314, road: 3411 },
          femme: { limit: 3658, road: 3772 },
        },
        marathon: {
          homme: { limit: 6822, road: 7170 },
          femme: { limit: 7544, road: 7796 },
        },
      },
      // [poids de corps maximal, record, limite] en kg : charge raw la plus
      // lourde enregistrée jusqu'à ce poids, puis jusqu'à 10 kg de plus.
      strength: {
        squat: {
          homme: [
            [50, 250, 292.5],
            [60, 292.5, 347.5],
            [70, 347.5, 355],
            [80, 355, 365.5],
            [90, 365.5, 387.5],
            [100, 387.5, 408.5],
            [110, 408.5, 411],
            [120, 411, 455],
            [130, 455, 468],
            [160, 468, 468],
            [170, 468, 470],
            [180, 470, 491],
            [300, 491, 491],
          ],
          femme: [
            [40, 165, 172.5],
            [50, 172.5, 230.5],
            [60, 230.5, 230.5],
            [70, 230.5, 290],
            [110, 290, 290],
            [120, 290, 311],
            [130, 311, 318.5],
            [140, 318.5, 330.5],
            [300, 330.5, 330.5],
          ],
        },
        bench: {
          homme: [
            [50, 189, 210.5],
            [60, 210.5, 237.5],
            [70, 237.5, 250.5],
            [80, 250.5, 280],
            [90, 280, 287.5],
            [100, 287.5, 305],
            [110, 305, 305],
            [120, 305, 306.5],
            [130, 306.5, 320],
            [140, 320, 327.5],
            [160, 327.5, 327.5],
            [170, 327.5, 335],
            [190, 335, 335],
            [200, 335, 355],
            [300, 355, 355],
          ],
          femme: [
            [40, 106, 135],
            [50, 135, 145],
            [60, 145, 158],
            [70, 158, 170.5],
            [80, 170.5, 183],
            [90, 183, 184],
            [100, 184, 184],
            [110, 184, 202.5],
            [120, 202.5, 207.5],
            [300, 207.5, 207.5],
          ],
        },
        deadlift: {
          homme: [
            [50, 257, 303],
            [60, 303, 350],
            [70, 350, 365],
            [80, 365, 413],
            [90, 413, 433.5],
            [100, 433.5, 472.5],
            [110, 472.5, 472.5],
            [120, 472.5, 492.5],
            [300, 492.5, 492.5],
          ],
          femme: [
            [40, 130, 212.5],
            [50, 212.5, 238.5],
            [60, 238.5, 260],
            [70, 260, 280],
            [80, 280, 297.5],
            [120, 297.5, 297.5],
            [130, 297.5, 298.5],
            [300, 298.5, 298.5],
          ],
        },
      },
      source:
        "World Athletics, 2026-12-22 ; openpowerlifting-2026-12-19-ff7206c5",
    },
  };
  const CURRENT_LIMITS = "limits-1";

  const deepFreeze = (value) => {
    if (value && typeof value === "object") {
      Object.values(value).forEach(deepFreeze);
      Object.freeze(value);
    }
    return value;
  };

  globalThis.LuxaRankingReference = deepFreeze({
    RANKS,
    EVENTS,
    VERSIONS,
    STATES,
    ALERTS,
    CURRENT_ALERTS,
    LIMITS,
    CURRENT_LIMITS,
  });
})();
