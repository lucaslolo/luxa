(() => {
  function createControl(weekLabels, onChange) {
    if (!weekLabels.length) {
      throw new Error("Le sélecteur de programme nécessite au moins une semaine.");
    }
    const picker = document.createElement("div");
    picker.className = "program-week-picker";
    picker.setAttribute("role", "group");
    picker.setAttribute("aria-label", "Choisir la semaine du programme");

    const previous = document.createElement("button");
    previous.className = "program-week-arrow";
    previous.type = "button";
    previous.textContent = "←";
    previous.setAttribute("aria-label", "Afficher la semaine précédente");

    const weekLabel = document.createElement("label");
    weekLabel.className = "program-week-control";
    const weekHint = document.createElement("span");
    weekHint.textContent = "AFFICHER LE PROGRAMME DE";

    const select = document.createElement("select");
    select.className = "program-week-select";
    select.setAttribute("aria-label", "Sélectionner une semaine");

    weekLabels.forEach((labelText, index) => {
      const option = document.createElement("option");
      option.value = String(index);
      option.textContent = labelText;
      select.append(option);
    });
    weekLabel.append(weekHint, select);

    const progress = document.createElement("span");
    progress.className = "program-week-progress";
    progress.setAttribute("aria-live", "polite");

    const next = document.createElement("button");
    next.className = "program-week-arrow";
    next.type = "button";
    next.textContent = "→";
    next.setAttribute("aria-label", "Afficher la semaine suivante");

    picker.append(previous, weekLabel, progress, next);

    function showWeek(index, notify = true) {
      const selectedIndex = Math.max(
        0,
        Math.min(index, weekLabels.length - 1),
      );
      select.value = String(selectedIndex);
      progress.textContent = `Semaine ${selectedIndex + 1} sur ${weekLabels.length}`;
      previous.disabled = selectedIndex === 0;
      next.disabled = selectedIndex === weekLabels.length - 1;
      if (notify) onChange(selectedIndex);
    }

    select.addEventListener("change", () => {
      showWeek(Number(select.value));
    });
    previous.addEventListener("click", () => {
      showWeek(Number(select.value) - 1);
    });
    next.addEventListener("click", () => {
      showWeek(Number(select.value) + 1);
    });

    showWeek(0, false);
    return { element: picker, showWeek };
  }

  // ---- Vue de la semaine (ordinateur) -------------------------------------------
  // Une colonne par jour, une ligne par séance : la course en bleu, la salle en
  // vert. Chaque jour mène à sa séance. Sur mobile, les pastilles du carrousel
  // (js/mobile-carousels.js) jouent ce rôle : la feuille de style masque la vue.
  const RUN = /VMA|Seuil|Footing|Sortie longue|Activation|Course|Endurance|Intervalles|Fraction|Tempo|Allure|Rappel d'allure|Test final|Marche|HYROX/i;
  const REST = /Mobilité|Repos/i;
  const GYM = /Force|Moteur|Chaîne|Lacunes|Tours|Simulation|lacunes/;
  function disciplineOf(title) {
    if (REST.test(title)) return "rest";
    if (/jour de course|HYROX · |Tours hybrides|Simulation/i.test(title)) return "both";
    if (GYM.test(title)) return "gym";
    return RUN.test(title) ? "run" : "gym";
  }
  const cap = (text) => text.charAt(0).toUpperCase() + text.slice(1);

  function weekOverview(card) {
    const days = Array.from(card.querySelectorAll(".custom-session"));
    if (days.length < 2) return null;
    const nav = document.createElement("nav");
    nav.className = "week-strip";
    nav.setAttribute("aria-label", "Vue de la semaine");
    const now = new Date();
    const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
    days.forEach((day) => {
      // La même couleur dans la séance détaillée que dans la vue.
      day.querySelectorAll(".hybrid-moment").forEach((slot) => {
        slot.dataset.discipline = disciplineOf(slot.querySelector("h6")?.textContent ?? "");
      });
      const heading = day.querySelector("h5")?.textContent.trim() ?? "";
      const [name, ...rest] = heading.split(" · ");
      const titles = Array.from(day.querySelectorAll("h6"), (title) => title.textContent.trim());
      if (!titles.length) titles.push(rest.join(" · ") || name);
      const button = document.createElement("button");
      button.type = "button";
      button.className = "week-strip-day";
      const date = day.dataset.sessionDate;
      if (date === today) button.setAttribute("aria-current", "date");
      const trackers = Array.from(day.querySelectorAll(".session-tracker"));
      const done = trackers.length > 0 && trackers.every((tracker) => tracker.matches(".is-logged:not(.is-absent)"));
      if (done) button.classList.add("is-done");
      const label = document.createElement("span");
      label.className = "week-strip-name";
      label.textContent = date ? cap(new Date(`${date}T12:00:00`).toLocaleDateString("fr-FR", { weekday: "short", day: "numeric" })) : name;
      button.append(label);
      titles.forEach((title) => {
        const session = document.createElement("span");
        session.className = "week-strip-session";
        session.dataset.discipline = disciplineOf(title);
        session.textContent = title.replace(/^(Matin|Soir) · /, "");
        button.append(session);
      });
      button.setAttribute("aria-label", `${name}${date === today ? " (aujourd'hui)" : ""} : ${titles.join(", ")}${done ? ", validé" : ""}. Aller à ce jour`);
      button.addEventListener("click", () => {
        const smooth = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        day.tabIndex = -1;
        day.focus({ preventScroll: true });
        day.scrollIntoView({ block: "start", behavior: smooth ? "smooth" : "auto" });
      });
      nav.append(button);
    });
    return nav;
  }

  // options.initial : semaine affichée au départ (la semaine en cours du plan) ;
  // options.onChange : appelé à chaque changement de semaine.
  function enhance(weekGrid, options = {}) {
    const cards = Array.from(weekGrid.children).filter(
      (child) => child instanceof HTMLElement,
    );
    if (cards.length < 2) return;

    const weekLabels = cards.map((card, index) => {
      const phase = card.querySelector("h4");
      const phaseName = phase ? phase.textContent.trim() : "";
      return `Semaine ${index + 1}${phaseName ? ` · ${phaseName}` : ""}`;
    });
    let overview = null;
    const control = createControl(weekLabels, (selectedIndex) => {
      cards.forEach((card, cardIndex) => {
        card.hidden = cardIndex !== selectedIndex;
      });
      overview?.remove();
      overview = weekOverview(cards[selectedIndex]);
      if (overview) control.element.after(overview);
      if (typeof options.onChange === "function") options.onChange(selectedIndex);
    });

    weekGrid.before(control.element);
    weekGrid.classList.add("program-week-grid");
    weekGrid.setAttribute("aria-label", "Programme de la semaine sélectionnée");
    const initial = Number.isInteger(options.initial) ? options.initial : 0;
    control.showWeek(Math.max(0, Math.min(initial, cards.length - 1)));
  }

  window.LuxaProgramWeekPicker = { createControl, enhance };
})();
