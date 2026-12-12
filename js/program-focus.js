// Programme validé : l'essentiel d'abord. La prochaine séance à faire passe en
// tête de page ; les explications, les cibles et les repères sont rangés dans
// deux blocs repliables. Commun aux cinq programmes d'entraînement.
(() => {
  const Log = window.LuxaTrainingLog;
  const section = document.querySelector("#programme");
  if (!Log || !section) throw new Error("La mise en page du programme nécessite js/training-log.js et la section #programme.");

  const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  };
  const button = (className, text, onClick) => {
    const node = el("button", className, text);
    node.type = "button";
    node.addEventListener("click", onClick);
    return node;
  };
  function foldable(title, nodes) {
    const details = el("details", "program-more");
    details.append(el("summary", "program-more-summary", title), ...nodes);
    return details;
  }

  // ---- Éléments fixes de la page ---------------------------------------------
  // Tant qu'aucun programme n'est validé, la page garde son ordre d'origine.
  const original = [...section.children];
  let settings = null;
  function layout(active) {
    if (active === Boolean(settings)) return;
    section.classList.toggle("is-program-active", active);
    if (!active) {
      section.append(...original);
      settings.remove();
      settings = null;
      return;
    }
    const find = (selector) => section.querySelector(`:scope > ${selector}`);
    const results = find(".sbd-program-results");
    settings = foldable("Mon profil et mes repères", [find(".detail-body"), find("[data-profile-notice]"), find(".sbd-generator-grid")].filter(Boolean));
    results.after(settings);
    settings.after(...[find(".program-print-bar"), find("[data-program-lock]")].filter(Boolean));
  }

  // ---- Prochaine séance --------------------------------------------------------
  function todayISO() {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  }

  // Amène une séance à l'écran, en changeant de semaine si besoin.
  function show(target, weekGrid) {
    const week = [...weekGrid.children].findIndex((card) => card.contains(target));
    const select = weekGrid.parentElement.querySelector(".program-week-select");
    if (select && select.value !== String(week)) {
      select.value = String(week);
      select.dispatchEvent(new Event("change"));
    }
    const smooth = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    target.tabIndex = -1;
    target.focus({ preventScroll: true });
    target.scrollIntoView({ block: "start", inline: "center", behavior: smooth ? "smooth" : "auto" });
  }

  function nextSession(weekGrid) {
    const today = todayISO();
    const pending = (day) => [...day.querySelectorAll(".session-tracker:not(.is-logged)")];
    const day = [...weekGrid.querySelectorAll("[data-session-date]")].find((node) => node.dataset.sessionDate >= today && pending(node).length);
    if (!day) return null;

    const date = day.dataset.sessionDate;
    const box = el("section", "coach-box program-today");
    const title = el("h3", "coach-box-title", day.querySelector("h5").textContent);
    title.id = "program-today-title";
    box.dataset.programToday = "";
    box.setAttribute("aria-labelledby", title.id);
    box.append(el("p", "eyebrow", `${date === today ? "" : "Prochaine séance · "}${Log.formatSessionDate(date)}`), title);
    pending(day).forEach((tracker) => {
      // Hybride : une séance le matin, une le soir.
      const moment = tracker.closest(".hybrid-moment");
      const launch = tracker.parentElement.querySelector(".session-tracker-launch");
      const row = el("div", "program-today-session");
      const name = moment?.querySelector("h6").textContent;
      if (name) row.append(el("p", "", name));
      const actions = el("div", "program-today-actions");
      const named = (node) => {
        if (name) node.setAttribute("aria-label", `${node.textContent} : ${name}`);
        return node;
      };
      if (launch) {
        const start = button("btn btn-primary", launch.textContent, () => {
          launch.click();
          // Séance quittée en cours de route : « Reprendre ma séance ».
          document.querySelector("dialog.session-mode")?.addEventListener("close", () => {
            start.textContent = launch.textContent;
            named(start);
          });
        });
        actions.append(named(start));
      }
      actions.append(
        named(button(`btn ${launch ? "btn-outline" : "btn-primary"}`, launch ? "Voir le détail" : "Voir ma séance", () => show(moment ?? day, weekGrid))),
      );
      row.append(actions);
      box.append(row);
    });
    return box;
  }

  // Appelé par chaque programme à la fin de son affichage.
  let explained = false;
  function arrange(results, weekGrid) {
    layout(true);
    const texts = [".sbd-result-heading", ".goal-feasibility", ".program-info-strip", ".hyrox-targets"].flatMap((name) => [
      ...results.querySelectorAll(`:scope > ${name}`),
    ]);
    if (texts.length) {
      const details = foldable("Comprendre mon programme", texts);
      // Reste ouvert quand le programme se recalcule.
      details.open = explained;
      details.addEventListener("toggle", () => {
        if (details.isConnected) explained = details.open;
      });
      weekGrid.after(details);
    }
    const next = nextSession(weekGrid);
    if (next) results.prepend(next);
  }

  // À l'impression, les explications du programme sont dépliées.
  let folded = [];
  window.addEventListener("beforeprint", () => {
    folded = [...section.querySelectorAll(".sbd-program-results > .program-more:not([open])")];
    folded.forEach((details) => {
      details.open = true;
    });
  });
  window.addEventListener("afterprint", () => {
    folded.forEach((details) => {
      details.open = false;
    });
    folded = [];
  });

  window.LuxaProgramFocus = Object.freeze({ arrange, layout });
})();
