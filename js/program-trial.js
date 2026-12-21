// Accueil visiteur : « Essaie sans compte ». Trois questions, puis la première
// semaine calculée par le générateur Musculation V2 (js/musculation-v2.js),
// comme pour un membre sans évaluation ni record. Rien n'est lu, enregistré ni
// envoyé : le programme suivi, lui, demande un compte.
(() => {
  const form = document.querySelector("[data-trial-form]");
  const results = document.querySelector("[data-trial-results]");
  if (!form || !results) return;
  const Generator = window.LuxaMusculationV2;
  const Engine = window.LuxaPhysiqueEngine;
  if (!Generator || !Engine) throw new Error("L'essai sans compte nécessite js/physique-engine.js et js/musculation-v2.js.");

  const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  };

  function sessionCard({ groups, items, minutes }, index) {
    const card = el("article", "trial-session");
    const list = el("ul");
    items.forEach((item) => {
      const row = el("li");
      row.append(el("span", "", item.name), el("strong", "", item.role === "core" ? `${item.sets} × 30 s` : `${item.sets} × ${item.reps.replace("–", " à ")}`));
      list.append(row);
    });
    card.append(el("h4", "", `Jour ${index + 1} · ${groups.map((group) => Engine.GROUP_LABELS[group]).join(", ")}`), el("p", "field-hint", `Environ ${minutes} min`), list);
    return card;
  }

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const { approach, sessions, equipment } = Object.fromEntries(new FormData(form));
    const week = Generator.buildWeek({ approach, sessions: Number(sessions), equipment, minutes: 60, generalRank: "bronze", beginner: true, technique: ["squat", "bench", "deadlift"], weekInBlock: 0 });
    const title = el("h3", "", "Ta première semaine");
    title.tabIndex = -1;
    const grid = el("div", "trial-grid");
    grid.append(...week.sessions.map(sessionCard));
    const signup = el("a", "btn btn-primary", "Créer mon compte gratuit");
    signup.href = "compte.html#inscription";
    results.replaceChildren(
      title,
      el("p", "", "Un exemple pour débuter : charges libres, en gardant 3 répétitions en réserve. Il ne tient pas compte de ton âge ni de tes douleurs. Avec un compte, ton programme s'y adapte et suit tes résultats."),
      grid,
      signup,
    );
    results.hidden = false;
    title.focus({ preventScroll: true });
    window.LuxaScroll.to(results, { smooth: true });
  });
})();
