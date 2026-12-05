// Encart « adapté à ton profil » des pages Course et HYROX :
// rappelle les précautions qui découlent du profil saisi dans le Dashboard.
(() => {
  const Profile = window.LuxaAthleteProfile;
  if (!Profile) throw new Error("L'encart de profil nécessite js/athlete-profile.js.");

  const CONTEXTS = {
    running: (profile, flags) => {
      const tips = [];
      if (flags.heavy || profile.experience === "debutant")
        tips.push("Course : commence par une alternance marche et course, puis allonge les portions courues.");
      if (flags.lowImpact)
        tips.push("Course : augmente le volume de 10 % par semaine au maximum, privilégie les surfaces souples et remplace une sortie par du vélo si une articulation réagit.");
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
      if (flags.senior || flags.heavy)
        tips.push("HYROX : vise la catégorie Open et allonge la préparation avant de chercher un chrono.");
      if (flags.cardio)
        tips.push("HYROX : la course est très intense ; obtiens un avis médical avant de t'y préparer.");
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
