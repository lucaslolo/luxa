// Programme Mentalité : contenu des 6 semaines (un thème par semaine).
// Chaque semaine : une courte leçon, 3 actions à cocher et, plus tard, une
// vidéo facultative. Pour ajouter une vidéo, déposer le fichier dans
// assets/videos/ (hébergé sur le site, aucun service tiers) et renseigner
// `video` avec son chemin, par exemple "assets/videos/mentalite-sommeil.mp4".
// Tant que `video` vaut null, aucun emplacement n'est affiché.
(() => {
  const deepFreeze = (value) => {
    Object.values(value).forEach((child) => {
      if (child && typeof child === "object") deepFreeze(child);
    });
    return Object.freeze(value);
  };

  const MODULES = deepFreeze({
    objectifs: {
      title: "Fixer ton cap",
      short: "Ton cap",
      lesson: [
        "Un objectif qui tient est précis, daté et relié à une raison qui compte pour toi. « Reprendre le sport » reste flou ; « courir 10 km en moins d'une heure le 15 juin » te dit quoi faire.",
        "Le résultat ne se contrôle pas toujours ; tes actions, oui. Découpe ton objectif en gestes simples de la semaine, et juge-toi sur ces gestes.",
      ],
      actions: [
        "Écrire mon objectif principal, avec une date",
        "Noter en une phrase pourquoi il compte pour moi",
        "Choisir 3 actions concrètes pour cette semaine",
      ],
      video: null,
    },
    sommeil: {
      title: "Mieux dormir",
      short: "Sommeil",
      lesson: [
        "Le sommeil est ton premier outil de récupération : la plupart des adultes ont besoin de 7 à 9 heures. Des horaires réguliers comptent autant que la durée.",
        "La lumière du jour le matin aide à t'endormir le soir. À l'inverse, la caféine tardive et les écrans juste avant de dormir retardent l'endormissement.",
      ],
      actions: [
        "Me coucher et me lever à heure fixe (à 30 min près) 5 jours sur 7",
        "Pas de caféine après 14 h",
        "Couper les écrans 30 min avant de dormir",
      ],
      video: null,
    },
    habitudes: {
      title: "Construire tes habitudes",
      short: "Habitudes",
      lesson: [
        "Une habitude s'installe par la répétition, pas par l'intensité. Rends l'action facile et accroche-la à un moment qui existe déjà : « après le café, je prépare mon sac ».",
        "Rater une fois n'efface rien. La règle qui protège la régularité : ne jamais rater deux fois de suite.",
      ],
      actions: [
        "Associer ma séance à un déclencheur fixe (heure, lieu)",
        "Préparer mes affaires la veille",
        "Ne jamais rater deux fois de suite",
      ],
      video: null,
    },
    motivation: {
      title: "Les jours sans",
      short: "Jours sans",
      lesson: [
        "La motivation monte et descend : ton plan doit fonctionner sans elle. Prévois une version minimale de ta séance pour les jours difficiles.",
        "La règle des 10 minutes : commence, et décide seulement après 10 minutes si tu continues. Une séance moyenne vaut mieux qu'aucune séance.",
      ],
      actions: [
        "Définir ma séance minimale (20 min au plus)",
        "Appliquer la règle des 10 minutes au moins une fois",
        "Noter une victoire de la semaine, même petite",
      ],
      video: null,
    },
    stress: {
      title: "Stress et récupération",
      short: "Stress",
      lesson: [
        "Entraînement, travail, sommeil : tout puise dans la même récupération. Quand le stress monte, baisse le volume plutôt que de tout arrêter.",
        "Quelques minutes de respiration lente, avec une expiration plus longue que l'inspiration, aident à redescendre après une journée chargée.",
      ],
      actions: [
        "5 minutes de respiration lente, 3 jours cette semaine",
        "Prendre une vraie journée de repos, sans culpabilité",
        "Repérer un signal de fatigue et alléger une séance si besoin",
      ],
      video: null,
    },
    duree: {
      title: "Tenir sur la durée",
      short: "Durée",
      lesson: [
        "Le progrès se voit sur des mois, pas sur des jours. Fais le bilan de ces semaines : ce qui a marché, ce qui coince encore.",
        "Garde ce qui fonctionne, simplifie le reste, puis fixe ton prochain cap. La régularité devient alors ta façon de faire, plus un effort.",
      ],
      actions: [
        "Faire le bilan de mes 5 dernières semaines (3 points positifs)",
        "Garder les 2 habitudes qui marchent le mieux",
        "Fixer mon prochain objectif daté",
      ],
      video: null,
    },
  });

  // Priorité choisie au questionnaire : son thème passe en semaine 1.
  const PRIORITIES = deepFreeze({
    objectifs: "Tenir mes objectifs",
    sommeil: "Mieux dormir",
    stress: "Gérer le stress",
  });
  const DEFAULT_ORDER = Object.freeze(["objectifs", "sommeil", "habitudes", "motivation", "stress", "duree"]);

  // Ordre des 6 thèmes : la priorité d'abord, « Tenir sur la durée » toujours en dernier.
  function order(priority) {
    const first = Object.hasOwn(PRIORITIES, priority) ? priority : "objectifs";
    return [first, ...DEFAULT_ORDER.filter((key) => key !== first)];
  }

  window.LuxaMindset = Object.freeze({ MODULES, PRIORITIES, WEEKS: DEFAULT_ORDER.length, order });
})();
