(() => {
  const weekPicker = window.LuxaProgramWeekPicker;
  const programs = Array.from(
    document.querySelectorAll(".physique-program-list .sport-program"),
  );
  const weeks = [
    {
      label: "Semaine 1 · Base",
      title: "SEMAINE 1 · BASE",
      guidance:
        "Garde environ 3 répétitions en réserve. Concentre-toi sur la technique et note tes performances.",
    },
    {
      label: "Semaine 2 · Progression",
      title: "SEMAINE 2 · PROGRESSION",
      guidance:
        "Ajoute 1 répétition par série sur les exercices chiffrés. Garde une exécution propre et 2 à 3 répétitions en réserve.",
    },
    {
      label: "Semaine 3 · Intensification",
      title: "SEMAINE 3 · INTENSIFICATION",
      guidance:
        "Reviens aux répétitions de base. Si la semaine 2 est maîtrisée, augmente légèrement la charge sans aller à l'échec.",
    },
    {
      label: "Semaine 4 · Allégée",
      title: "SEMAINE 4 · ALLÉGÉE",
      guidance:
        "Le nombre de séries est réduit sur les exercices chiffrés. Allège aussi la charge et garde 3 à 4 répétitions en réserve.",
    },
  ];

  if (!weekPicker || programs.length === 0) {
    throw new Error(
      "Le programme Physique nécessite ses rangs et le sélecteur de semaine.",
    );
  }

  programs.forEach((program) => {
    const body = program.querySelector(".sport-program-body");
    const sessionGrid = program.querySelector(".training-session-grid");
    if (!(body instanceof HTMLElement) || !(sessionGrid instanceof HTMLElement)) {
      throw new Error("Un programme par rang ne contient pas ses séances.");
    }

    const exerciseItems = Array.from(sessionGrid.querySelectorAll("li"));
    exerciseItems.forEach((item) => {
      item.dataset.baseText = item.textContent.trim();
    });

    const guidance = document.createElement("div");
    guidance.className = "physique-week-guidance";
    guidance.setAttribute("role", "status");
    guidance.setAttribute("aria-live", "polite");
    const phase = document.createElement("span");
    phase.className = "eyebrow";
    const explanation = document.createElement("p");
    guidance.append(phase, explanation);

    const weekPlan = document.createElement("div");
    weekPlan.className = "physique-week-plan";
    const control = weekPicker.createControl(
      weeks.map((week) => week.label),
      (weekIndex) => {
        const selectedWeek = weeks[weekIndex];
        phase.textContent = selectedWeek.title;
        explanation.textContent = selectedWeek.guidance;

        exerciseItems.forEach((item) => {
          const baseText = item.dataset.baseText;
          const prescription = baseText.match(
            /^(.*?:\s*)(\d+)(\s*[–-]\s*\d+)?\s*×\s*(\d+)(.*)$/,
          );
          if (!prescription) {
            item.textContent = baseText;
            return;
          }

          let sets = `${prescription[2]}${prescription[3] || ""}`;
          let reps = Number(prescription[4]);
          if (weekIndex === 1) reps += 1;
          if (weekIndex === 3) {
            sets = String(
              Math.max(1, Math.floor(Number(prescription[2]) * 0.6)),
            );
          }

          item.textContent = `${prescription[1]}${sets} × ${reps}${prescription[5]}`;
        });
      },
    );

    weekPlan.append(control.element, guidance);
    body.insertBefore(weekPlan, sessionGrid);
    control.showWeek(0);
  });
})();
