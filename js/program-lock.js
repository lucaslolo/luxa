// Programme validé : verrou commun aux cinq programmes.
// Une fois le questionnaire validé, le programme est enregistré dans le
// journal (LuxaTrainingLog.activate, synchronisé avec le compte). Le
// questionnaire disparaît : on ne peut créer un nouveau programme qu'après
// avoir abandonné celui-ci (bouton « Abandonner le programme », confirmé).
(() => {
  const Log = window.LuxaTrainingLog;

  const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  };

  function formatDay(iso) {
    const [year, month, day] = iso.split("-").map(Number);
    return new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long", year: "numeric" }).format(
      new Date(year, month - 1, day),
    );
  }

  // config.program       : "physique" | "sbd" | "running" | "hyrox"
  // config.bar           : conteneur du bandeau « programme validé »
  // config.questionnaire : éléments masqués tant que le programme est validé
  // config.plan()        : identifiant du plan affiché (séances à retirer si
  //                        le programme est abandonné le jour même)
  // config.onAbandon()   : nettoyage propre au programme (objectif, affichage)
  // config.checklist     : étapes « avant de créer ton programme », affichées
  //                        tant qu'aucun programme n'est validé :
  //                        [{ label, done(), href, action, optional }]
  // config.lastStep      : dernière étape (répondre au questionnaire, valider)
  function bind(config) {
    const { program, bar, questionnaire } = config;
    if (!Log || !bar) throw new Error("Le verrou du programme nécessite js/training-log.js et son bandeau.");
    const checklist = document.querySelector("[data-program-checklist]");

    const isActive = () => Boolean(Log.activeProgram(program));

    // Ce qui est prêt et ce qui manque avant de créer le programme.
    function renderChecklist(active) {
      if (!checklist) return;
      checklist.hidden = Boolean(active) || !Array.isArray(config.checklist);
      checklist.replaceChildren();
      if (checklist.hidden) return;
      checklist.classList.add("program-checklist");
      const list = el("ol", "program-checklist-steps");
      config.checklist.forEach((step) => {
        let done;
        try {
          done = Boolean(step.done());
        } catch {
          done = false;
        }
        const item = el("li", done ? "is-done" : step.optional ? "is-optional" : "is-todo");
        const mark = el("span", "program-checklist-mark", done ? "✓" : "");
        mark.setAttribute("aria-hidden", "true");
        const text = el("span", "program-checklist-text", step.label);
        const state = el(
          "span",
          "visually-hidden",
          done ? " : fait." : step.optional ? " : conseillé, pas obligatoire." : " : à faire.",
        );
        text.append(state);
        item.append(mark, text);
        if (!done && step.href) {
          const link = el("a", "text-link program-checklist-link", `${step.action || "Compléter"} `);
          link.href = step.href;
          const arrow = el("span", "", "↗");
          arrow.setAttribute("aria-hidden", "true");
          link.append(arrow);
          item.append(link);
        }
        if (!done && step.optional) item.append(el("small", "program-checklist-note", "Conseillé"));
        list.append(item);
      });
      const last = el("li", "is-next");
      const lastMark = el("span", "program-checklist-mark");
      lastMark.setAttribute("aria-hidden", "true");
      last.append(lastMark, el("span", "program-checklist-text", config.lastStep || "Réponds au questionnaire ci-dessous, puis valide."));
      list.append(last);
      checklist.append(el("p", "eyebrow", "Avant de créer ton programme"), list);
    }

    function render() {
      const active = Log.activeProgram(program);
      renderChecklist(active);
      questionnaire.forEach((element) => {
        element.hidden = Boolean(active);
      });
      // Page d'un programme d'entraînement : l'essentiel d'abord.
      window.LuxaProgramFocus?.layout(Boolean(active));
      bar.hidden = !active;
      bar.replaceChildren();
      if (!active) return;
      bar.classList.add("program-lock");

      const text = el("p", "program-lock-text");
      text.append(
        el("strong", "", `Programme validé le ${formatDay(active.since)}.`),
        document.createTextNode(
          " Il est enregistré dans ton compte. Pour créer un nouveau programme, abandonne d'abord celui-ci.",
        ),
      );
      const abandon = el("button", "btn btn-outline program-lock-abandon", "Abandonner le programme");
      abandon.type = "button";

      const confirm = el("div", "program-lock-confirm");
      confirm.hidden = true;
      confirm.setAttribute("role", "group");
      confirm.setAttribute("aria-label", "Confirmer l'abandon du programme");
      // Validé aujourd'hui : ses séances sont retirées (LuxaTrainingLog.abandon).
      const sameDay = active.since === new Intl.DateTimeFormat("fr-CA").format(new Date());
      const question = el(
        "p",
        "",
        sameDay
          ? "Abandonner ce programme ? Il date d'aujourd'hui : les séances que tu y as validées seront retirées. Tu pourras refaire le questionnaire."
          : "Abandonner ce programme ? Les séances déjà validées restent dans ton historique, et tu pourras refaire le questionnaire.",
      );
      const yes = el("button", "btn btn-primary", "Oui, abandonner");
      yes.type = "button";
      const no = el("button", "btn btn-outline", "Garder mon programme");
      no.type = "button";
      const actions = el("div", "program-lock-actions");
      actions.append(yes, no);
      confirm.append(question, actions);

      abandon.addEventListener("click", () => {
        abandon.hidden = true;
        confirm.hidden = false;
        no.focus();
      });
      no.addEventListener("click", () => {
        confirm.hidden = true;
        abandon.hidden = false;
        abandon.focus();
      });
      yes.addEventListener("click", () => {
        const plan = typeof config.plan === "function" ? config.plan() : null;
        Log.abandon(program, plan);
        render();
        if (typeof config.onAbandon === "function") config.onAbandon();
        const first = questionnaire
          .map((element) => element.querySelector("select, input:not([type=hidden]), button"))
          .find(Boolean);
        first?.focus();
      });

      // Jours de repos modifiables sans abandonner (js/program-rhythm.js).
      const restEditor = window.LuxaProgramRhythm?.editor(program);
      bar.append(text, ...(restEditor ? [restEditor] : []), abandon, confirm);
    }

    render();
    window.addEventListener("luxafit:trainingchange", (event) => {
      if (!event.detail?.program || event.detail.program === program) render();
    });
    window.addEventListener("storage", (event) => {
      if (event.key === null || event.key === Log.STORAGE_KEY) render();
      else renderChecklist(Log.activeProgram(program));
    });
    ["luxafit:profilechange", "luxafit:performancechange"].forEach((name) =>
      window.addEventListener(name, () => renderChecklist(Log.activeProgram(program))),
    );
    // Après la validation : on amène la prochaine séance à l'écran (à défaut,
    // le bandeau) et on y place le focus pour les lecteurs d'écran.
    function reveal() {
      if (bar.hidden) return;
      const target = document.querySelector("[data-program-today]") ?? bar;
      target.tabIndex = -1;
      // Sans animation : la page vient d'être réorganisée, et Safari
      // interrompt alors un défilement progressif.
      target.scrollIntoView({ block: "start", behavior: "instant" });
      target.focus({ preventScroll: true });
    }

    return Object.freeze({ isActive, render, reveal });
  }

  window.LuxaProgramLock = Object.freeze({ bind });
})();
