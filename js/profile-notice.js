// Encart « adapté à ton profil » des pages Course et HYROX (deux formules) :
// rappelle les précautions qui découlent du profil saisi dans le Dashboard.
(() => {
  const Profile = window.LuxaAthleteProfile;
  if (!Profile) throw new Error("L'encart de profil nécessite js/athlete-profile.js.");

  // Même conseil dans les deux formules HYROX.
  const ACHILLES_HYROX =
    "HYROX : tendon d'Achille sensible, remplace les burpees broad jumps par des burpees sans saut et pousse le sled moins lourd. S'il est plus raide le lendemain matin, la séance était trop dure : allège la suivante. Si la douleur dure, consulte.";

  const CONTEXTS = {
    running: (profile, flags) => {
      const tips = [];
      if (flags.heavy || profile.experience === "debutant")
        tips.push("Course : commence par une alternance marche et course, puis allonge les portions courues.");
      if (flags.lowImpact)
        tips.push("Course : augmente le volume de 10 % par semaine au maximum, privilégie les surfaces souples et remplace une sortie par du vélo si une articulation réagit.");
      if (flags.achilles)
        tips.push("Course : tendon d'Achille sensible, évite les côtes et les sprints. S'il est plus raide le lendemain matin, la séance était trop dure : raccourcis la suivante. Si la douleur dure, consulte.");
      if (flags.senior)
        tips.push("Course : garde au moins un jour de repos entre deux séances de qualité.");
      if (flags.cardio)
        tips.push("Course : pas de fractionné à intensité maximale sans avis médical ; reste sur des allures où tu peux parler.");
      return tips;
    },
    hyrox: (profile, flags) => {
      const tips = [];
      if (flags.knees)
        tips.push("HYROX : à l'entraînement, remplace les fentes avec sac par des montées sur marche et les burpees broad jumps par des burpees sans saut.");
      if (flags.lowerBack)
        tips.push("HYROX : réduis la charge du sled pull et du farmers carry et garde le dos neutre.");
      if (flags.shoulders)
        tips.push("HYROX : wall balls avec une balle plus légère ou une cible plus basse, SkiErg en amplitude confortable.");
      if (flags.achilles) tips.push(ACHILLES_HYROX);
      if (flags.senior || flags.heavy)
        tips.push("HYROX : vise la catégorie Open et allonge la préparation avant de chercher un chrono.");
      if (flags.cardio)
        tips.push("HYROX : la course est très intense ; obtiens un avis médical avant de t'y préparer.");
      return tips;
    },
    // Hybride : course chaque matin et salle chaque soir, jusqu'à une course HYROX.
    hybride: (profile, flags) => {
      const tips = [];
      if (flags.knees)
        tips.push("HYROX : remplace les fentes avec sac par des montées sur marche et les burpees broad jumps par des burpees sans saut ; garde les footings sur sol souple.");
      if (flags.lowerBack)
        tips.push("HYROX : réduis la charge du soulevé de terre, du sled pull et du farmers carry, et garde le dos neutre.");
      if (flags.shoulders)
        tips.push("HYROX : développé couché et wall balls en amplitude confortable, avec une balle plus légère si besoin.");
      if (flags.achilles) tips.push(ACHILLES_HYROX);
      if (flags.lowImpact || flags.heavy)
        tips.push("HYROX : deux séances par jour, c'est beaucoup d'impacts ; remplace un footing par du vélo si une articulation réagit.");
      if (flags.senior)
        tips.push("HYROX : ce volume demande une excellente récupération ; ajoute un jour de repos dès que la fatigue s'installe.");
      if (flags.cardio)
        tips.push("HYROX : ce programme est très intense ; obtiens un avis médical avant de commencer.");
      return tips;
    },
  };

  function renderAll() {
    document.querySelectorAll("[data-profile-notice][data-profile-context]").forEach((container) => {
      const extra = CONTEXTS[container.dataset.profileContext];
      Profile.renderNotice(container, { extra });
    });
  }

  renderAll();
  window.addEventListener("luxafit:profilechange", renderAll);
  window.addEventListener("storage", (event) => {
    if (event.key === Profile.STORAGE_KEY || event.key === null) renderAll();
  });
})();
