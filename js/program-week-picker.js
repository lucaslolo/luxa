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
    const control = createControl(weekLabels, (selectedIndex) => {
      cards.forEach((card, cardIndex) => {
        card.hidden = cardIndex !== selectedIndex;
      });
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
