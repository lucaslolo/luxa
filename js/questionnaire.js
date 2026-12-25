// Questionnaire d'inscription (dashboard.html?questionnaire) : les formulaires du
// Dashboard, une étape à la fois, puis le choix des programmes. Chaque réponse
// est enregistrée par le module de son formulaire (profil, performances,
// nutrition…) : aucune donnée propre, aucun calcul copié. Ouvert par la page
// Compte après l'inscription (js/account-page.js) ; sans ?questionnaire, ce
// script ne fait rien et le Dashboard reste inchangé.
(() => {
  if (!document.documentElement.classList.contains("is-questionnaire")) return;
  const Profile = window.LuxaAthleteProfile;
  const Performance = window.luxaFitPerformance;
  const Nutrition = window.LuxaNutrition;
  const Science = window.LuxaNutritionScience;
  const Log = window.LuxaTrainingLog;
  if (!Profile || !Performance || !Nutrition || !Science || !Log || !window.LuxaWelcome) throw new Error("Le questionnaire nécessite les modules de Mes données.");

  const $ = (selector) => document.querySelector(selector);
  const title = $("[data-questionnaire-title]");
  const status = $("[data-questionnaire-status]");
  const back = $("[data-questionnaire-back]");
  const next = $("[data-questionnaire-next]");
  const programs = $("[data-questionnaire-programs]");
  const weightField = $("[data-questionnaire-weight]");
  const profileForm = $("[data-profile-form]");
  const performanceForm = $("[data-performance-form]");
  const kmForm = $("[data-weekly-km-form]");
  const vitalsForm = $("[data-vitals-form]");
  const categoryInput = $("[data-hyrox-category]");
  const raced = $("[data-hyrox-raced]");

  function setStatus(message, state = "error") {
    status.textContent = message;
    status.dataset.state = state;
  }

  // ---- Enregistrement d'une étape -------------------------------------------
  // Envoie le formulaire à son module, qui l'enregistre et annonce le résultat.
  let sending = false;
  function send(form, statusName) {
    const result = $(`[${statusName}]`);
    result.dataset.state = "";
    sending = true;
    form.requestSubmit();
    sending = false;
    return result.dataset.state === "success";
  }
  function checkIdentity() {
    const fields = [...profileForm.querySelectorAll('[data-question="identite"] :is(input, select)')];
    return fields.every((field) => field.reportValidity());
  }
  // Tout est facultatif : rien de saisi, rien à enregistrer.
  function savePerformance() {
    const names = Object.keys(Performance.getPerformance());
    const filled = names.some((name) => performanceForm.elements.namedItem(name)?.value);
    // Un nombre illisible a une valeur vide : il doit être signalé.
    const unreadable = names.some((name) => performanceForm.elements.namedItem(name)?.validity.badInput);
    return (!filled && !unreadable && !Performance.hasPerformance()) || send(performanceForm, "data-performance-status");
  }
  function saveRunning() {
    const input = kmForm.elements.namedItem("weeklyKm");
    const isSaved = input.valueAsNumber === Log.weeklyKm()?.km;
    const typed = (input.value || input.validity.badInput) && !isSaved;
    return savePerformance() && (!typed || send(kmForm, "data-weekly-km-status"));
  }
  // « Déjà fait un HYROX ? » : la catégorie et les temps ne sont demandés qu'à
  // ceux qui ont couru.
  const hasRaced = () => raced.querySelector("input:checked")?.value;
  const showRaceFields = () => {
    raced.parentElement.classList.toggle("is-not-raced", hasRaced() !== "oui");
    $("[data-hyrox-times]").open = hasRaced() === "oui";
  };
  raced.addEventListener("change", () => {
    setStatus("", "info");
    showRaceFields();
  });
  // Catégorie proposée d'après le sexe, enregistrée même sans y toucher : les
  // programmes HYROX en ont besoin pour les poids, aussi avant une première course.
  function saveHyrox() {
    if (!hasRaced()) {
      setStatus("Réponds par oui ou par non.");
      raced.querySelector("input").focus();
      return false;
    }
    if (categoryInput.value) categoryInput.dispatchEvent(new Event("change"));
    return !categoryInput.hasAttribute("aria-invalid") && savePerformance();
  }
  function saveVitals() {
    const typed = ["value", "pace"].some((name) => vitalsForm.elements.namedItem(name).value || vitalsForm.elements.namedItem(name).validity.badInput);
    return !typed || send(vitalsForm, "data-vitals-status");
  }

  const STEPS = [
    { key: "identite", title: "Faisons connaissance.", intro: "Quelques questions pour adapter tes programmes. Tu pourras les modifier ensuite dans Mes données, sauf homme ou femme.", save: checkIdentity },
    { key: "entrainement", title: "Ton entraînement.", intro: "Ce que tu veux, le temps que tu as, et ce qui te gêne.", save: () => send(profileForm, "data-profile-status") },
    { key: "force", title: "Tes charges.", intro: "Le maximum que tu soulèves une fois. Facultatif : laisse vide ce que tu ne connais pas.", save: savePerformance },
    { key: "course", title: "Tes temps de course.", intro: "Tes meilleurs chronos. Facultatif : laisse à zéro les distances que tu n'as pas courues.", save: saveRunning },
    { key: "hyrox", title: "Ton HYROX.", intro: "Tes temps aident à choisir les stations à travailler.", save: saveHyrox },
    { key: "seuils", title: "Tes seuils.", intro: "Facultatif : ils servent à te dire à combien de battements courir. Tu ne les connais pas ? Continue, ton programme ne change pas.", save: saveVitals },
    { key: "alimentation", title: "Ton alimentation.", intro: "Tes menus éviteront ce que tu ne peux pas ou ne veux pas manger.", save: () => send($("[data-nutrition-preferences]"), "data-nutrition-status") },
    { key: "programmes", title: "Tes programmes.", intro: "Un programme d'entraînement et un programme de nutrition à la fois. Tu pourras en changer.", save: finish },
  ];
  let current = 0;

  function show(index, { focus = true } = {}) {
    current = index;
    const step = STEPS[index];
    const last = index === STEPS.length - 1;
    document.querySelectorAll("[data-question]").forEach((block) => {
      block.hidden = block.dataset.question !== step.key;
    });
    const isEmpty = (box) => !box.matches("[data-question]:not([hidden])") && !box.querySelector("[data-question]:not([hidden])");
    [profileForm, performanceForm].forEach((form) => (form.hidden = isEmpty(form)));
    document.querySelectorAll("main .dashboard-section").forEach((section) => section.classList.toggle("is-tab-hidden", isEmpty(section)));
    $("[data-questionnaire-step]").textContent = `Étape ${index + 1} sur ${STEPS.length}`;
    $("[data-questionnaire-bar]").style.width = `${((index + 1) / STEPS.length) * 100}%`;
    title.textContent = step.title;
    $("[data-questionnaire-intro]").textContent = step.intro;
    back.hidden = index === 0;
    next.textContent = last ? "Terminer" : "Continuer";
    setStatus("", "info");
    if (last) renderPrograms();
    if (!focus) return;
    window.scrollTo({ top: 0, behavior: "instant" });
    title.focus({ preventScroll: true });
  }

  function advance() {
    if (STEPS[current].save() && current < STEPS.length - 1) show(current + 1);
  }
  next.addEventListener("click", advance);
  back.addEventListener("click", () => show(current - 1));
  // Entrée dans un champ : même effet que « Continuer ». Le formulaire des
  // seuils garde le sien (« Ajouter cette mesure »).
  document.addEventListener(
    "submit",
    (event) => {
      if (sending || event.target === vitalsForm) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      advance();
    },
    true,
  );

  // ---- Choix des programmes -------------------------------------------------
  const LATER = ["plus-tard", "Pas maintenant", "Tu le choisiras dans « Mes programmes »."];
  const CHOICES = {
    entrainement: [
      ["physique.html", "Musculation", "Prendre du muscle et de la force."],
      ["force.html", "Force SBD", "Squat, développé couché, soulevé de terre."],
      ["course.html", "Course à pied", "Du 5 km au marathon."],
      ["hyrox.html?formule=1", "HYROX, 1 séance par jour", "Course, force et stations."],
      ["hyrox.html?formule=2", "HYROX, 2 séances par jour", "Course le matin, salle le soir."],
      LATER,
    ],
    nutrition: [
      ["seche", "Sèche", "Perdre du gras en gardant ta force."],
      ["maintien", "Maintien", "Manger ce que tu dépenses."],
      ["masse", "Prise de masse", "Prendre du muscle avec un surplus maîtrisé."],
      LATER,
    ],
  };
  Object.entries(CHOICES).forEach(([pillar, choices]) => {
    const options = choices.map(([value, name, text]) => {
      const label = document.createElement("label");
      label.className = "rhythm-option";
      const input = document.createElement("input");
      input.type = "radio";
      input.name = pillar;
      input.value = value;
      const wrap = document.createElement("span");
      wrap.className = "rhythm-option-text";
      const strong = document.createElement("strong");
      strong.textContent = name;
      const small = document.createElement("small");
      small.textContent = text;
      wrap.append(strong, small);
      label.append(input, wrap);
      return label;
    });
    $(`[data-questionnaire-choices="${pillar}"]`).append(...options);
  });

  const today = () => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  };
  const currentWeight = () => Science.currentWeight(Profile.load().profile, Nutrition.load().weighIns, today());
  const chosen = (pillar) => programs.querySelector(`input[name="${pillar}"]:checked`)?.value;
  const needsWeight = () => ["seche", "masse"].includes(chosen("nutrition"));

  // Raison de ne pas proposer un pilier : programme déjà en cours, ou nutrition
  // sans calcul possible (mineur, poids et taille incohérents).
  function closedReason(pillar) {
    if (Log.activeOfPillar(pillar).length) return "Tu as déjà un programme en cours : il continue. Pour en changer, passe par « Mes programmes ».";
    if (pillar !== "nutrition") return "";
    const blocked = Science.blocked(Profile.load().profile, currentWeight());
    if (blocked === "mineur") return "Avant 18 ans, LUXA FIT ne calcule pas de programme de nutrition. La page Nutrition te donne des conseils généraux.";
    return blocked ? Science.CHECK_MEASURES : "";
  }
  function renderPrograms() {
    Object.keys(CHOICES).forEach((pillar) => {
      const reason = closedReason(pillar);
      const note = $(`[data-questionnaire-active="${pillar}"]`);
      note.textContent = reason;
      note.hidden = !reason;
      $(`[data-questionnaire-choices="${pillar}"]`).hidden = Boolean(reason);
    });
    weightField.hidden = Boolean(closedReason("nutrition")) || !needsWeight();
  }
  programs.addEventListener("change", () => {
    setStatus("", "info");
    renderPrograms();
  });

  // La nutrition est créée ici. Le programme d'entraînement se termine sur sa
  // page, qui demande le rythme, les jours de repos, l'objectif et la date.
  function finish() {
    const missing = Object.keys(CHOICES).find((pillar) => !closedReason(pillar) && !chosen(pillar));
    if (missing) {
      setStatus(missing === "nutrition" ? "Choisis un programme de nutrition, ou « Pas maintenant »." : "Choisis un programme d'entraînement, ou « Pas maintenant ».");
      programs.querySelector(`input[name="${missing}"]`).focus();
      return false;
    }
    const mode = chosen("nutrition");
    if (!closedReason("nutrition") && mode !== "plus-tard") {
      const input = programs.elements.namedItem("targetKg");
      const weight = currentWeight();
      // Champ vide : NaN, refusé avec un message.
      const targetKg = needsWeight() ? Math.round(input.valueAsNumber * 10) / 10 : weight;
      const refusal = Science.goalRefusal({ profile: Profile.load().profile, weight, mode, targetKg });
      if (refusal) {
        setStatus(refusal);
        input.focus();
        return false;
      }
      try {
        Log.activate("nutrition", { mode, targetKg });
      } catch (error) {
        console.warn("Programme Nutrition non créé.", error);
        setStatus("Impossible d'enregistrer ton programme de nutrition. Réessaie.");
        return false;
      }
    }
    const page = closedReason("entrainement") ? "plus-tard" : chosen("entrainement");
    leave(page === "plus-tard" ? "index.html" : `${page}#programme`);
    return true;
  }

  // La visite guidée (js/welcome.js), jouée une seule fois, avant de partir.
  const leave = (address) => window.LuxaWelcome.tour().then(() => window.location.assign(address));
  $("[data-questionnaire-later]").addEventListener("click", (event) => {
    event.preventDefault();
    leave("index.html");
  });

  // Sans profil enregistré, pas de poids ni de taille d'exemple : le membre
  // doit donner les siens.
  if (!Profile.load().saved) {
    ["weight", "height"].forEach((name) => (profileForm.elements.namedItem(name).value = ""));
  }
  // Temps ou chrono déjà enregistrés : la réponse est connue.
  const race = window.luxaHyroxRaceData.getSnapshot();
  if (Performance.getPerformance().hyrox || race.segments.some(({ seconds }) => seconds !== null)) {
    raced.querySelector('[value="oui"]').checked = true;
  }
  showRaceFields();
  show(0, { focus: false });
})();
