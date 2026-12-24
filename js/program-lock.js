// Programme validé : verrou commun aux cinq programmes.
// Une fois le questionnaire validé, le programme est enregistré dans le
// journal (LuxaTrainingLog.activate, synchronisé avec le compte). Le
// questionnaire disparaît : on ne peut créer un nouveau programme qu'après
// avoir abandonné celui-ci (bouton « Abandonner le programme », confirmé).
// Un seul programme d'entraînement à la fois (pilier « entrainement ») :
// la page refuse d'en valider un second (refusal()), et un programme sans
// date de fin se clôture par « J'ai terminé ce programme ».
(() => {
  const Log = window.LuxaTrainingLog;
  const NAMES = { physique: "Musculation", sbd: "Force", running: "Course", hyrox: "HYROX", hybrid: "HYROX" };
  const PAGES = { physique: "physique.html", sbd: "force.html", running: "course.html", hyrox: "hyrox.html", hybrid: "hyrox.html?formule=2" };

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
  // config.plan()        : identifiant du plan affiché (ses séances sont
  //                        renommées si le programme est abandonné le jour même)
  // config.onAbandon()   : nettoyage propre au programme (objectif, affichage)
  // config.checklist     : étapes « avant de créer ton programme », affichées
  //                        tant qu'aucun programme n'est validé :
  //                        [{ label, done(), href, action, optional }]
  // config.lastStep      : dernière étape (répondre au questionnaire, valider)
  //                        Une étape peut nommer les programmes qu'elle couvre
  //                        déjà (programs) : l'étape commune les laisse de côté.
  function bind(config) {
    const { program, bar, questionnaire } = config;
    if (!Log || !bar) throw new Error("Le verrou du programme nécessite js/training-log.js et son bandeau.");
    const checklist = document.querySelector("[data-program-checklist]");
    const training = Log.pillarOf(program) === "entrainement";

    // Programme arrivé au bout (date de fin) : clôturé à l'ouverture de la page.
    Log.settle();

    const isActive = () => Boolean(Log.activeProgram(program));

    // Autres programmes d'entraînement en cours (normalement aucun ; deux
    // seulement pour un compte d'avant la règle).
    const others = () => (training ? Log.activeOfPillar("entrainement").filter((key) => key !== program) : []);
    const covered = (Array.isArray(config.checklist) ? config.checklist : []).flatMap((step) => step.programs || []);

    // Message de refus à afficher par la page avant tout enregistrement, ou null.
    function refusal() {
      const [other] = others();
      if (!other) return null;
      return `Ton programme ${NAMES[other] || other} est en cours : un seul programme d'entraînement à la fois. Termine-le ou abandonne-le d'abord sur sa page.`;
    }

    const steps = () => {
      const list = Array.isArray(config.checklist) ? [...config.checklist] : null;
      if (!list || !training) return list;
      const blocking = () => others().filter((key) => !covered.includes(key));
      list.push({
        label: "Aucun autre programme d'entraînement en cours",
        done: () => !blocking().length,
        get href() {
          const [other] = blocking();
          return other ? `${PAGES[other]}#programme` : undefined;
        },
        action: "Le terminer ou l'abandonner",
      });
      return list;
    };

    // Ce qui est prêt et ce qui manque avant de créer le programme.
    function renderChecklist(active) {
      if (!checklist) return;
      const all = steps();
      checklist.hidden = Boolean(active) || !all;
      checklist.replaceChildren();
      if (checklist.hidden) return;
      checklist.classList.add("program-checklist");
      const list = el("ol", "program-checklist-steps");
      all.forEach((step) => {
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
          const arrow = el("span", "link-arrow", "↗︎");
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

    function focusQuestionnaire() {
      const first = questionnaire
        .map((element) => element.querySelector("select, input:not([type=hidden]), button"))
        .find(Boolean);
      first?.focus();
    }

    let retried = false;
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
          active.agenda?.end
            ? " Il est enregistré dans ton compte et se termine tout seul après sa dernière séance. Pour créer un nouveau programme, abandonne d'abord celui-ci."
            : " Il est enregistré dans ton compte. Pour créer un nouveau programme, termine-le ou abandonne-le d'abord.",
        ),
      );
      // Deux programmes d'entraînement (compte d'avant la règle) : on le dit,
      // sans rien clôturer à la place du membre.
      const [other] = others();
      const pair = other
        ? el(
            "p",
            "program-lock-text",
            `Ton programme ${NAMES[other] || other} est aussi en cours. Désormais, un seul programme d'entraînement à la fois : tu peux garder les deux jusqu'à leur fin, mais pour en créer un nouveau, termine-les ou abandonne-les d'abord.`,
          )
        : null;
      const abandon = el("button", "btn btn-outline program-lock-abandon", "Abandonner le programme");
      abandon.type = "button";

      // Calendrier pas encore écrit (la page l'écrit en affichant le plan,
      // juste après ce rendu, sans événement) : on relit une fois ensuite.
      if (training && !active.agenda && !retried) {
        retried = true;
        queueMicrotask(render);
      }
      if (active.agenda) retried = false;
      // Sans date de fin, le programme ne se clôture pas tout seul ; sans
      // calendrier connu, on ne propose rien encore. Nutrition et Mentalité
      // n'ont pas de calendrier : toujours proposé.
      const dated = active.agenda ? Boolean(active.agenda.end) : training;
      const finish = dated ? null : el("button", "btn btn-outline program-lock-finish", "J'ai terminé ce programme");
      if (finish) finish.type = "button";
      const finishConfirm = el("div", "program-lock-confirm");
      finishConfirm.hidden = true;
      finishConfirm.setAttribute("role", "group");
      finishConfirm.setAttribute("aria-label", "Confirmer la fin du programme");
      const finishYes = el("button", "btn btn-primary", "Oui, je l'ai terminé");
      finishYes.type = "button";
      const finishNo = el("button", "btn btn-outline", "Pas encore");
      finishNo.type = "button";
      const finishActions = el("div", "program-lock-actions");
      finishActions.append(finishYes, finishNo);
      finishConfirm.append(
        el("p", "", "Marquer ce programme comme terminé ? Il passe dans ton historique avec ses séances, et tu pourras en créer un nouveau."),
        finishActions,
      );
      const buttons = [finish, abandon].filter(Boolean);
      finish?.addEventListener("click", () => {
        buttons.forEach((node) => (node.hidden = true));
        finishConfirm.hidden = false;
        finishNo.focus();
      });
      finishNo.addEventListener("click", () => {
        finishConfirm.hidden = true;
        buttons.forEach((node) => (node.hidden = false));
        finish?.focus();
      });
      finishYes.addEventListener("click", () => {
        const plan = typeof config.plan === "function" ? config.plan() : null;
        Log.close(program, { reason: "completed", by: "member", plan });
        render();
        if (typeof config.onAbandon === "function") config.onAbandon("completed");
        focusQuestionnaire();
      });

      const confirm = el("div", "program-lock-confirm");
      confirm.hidden = true;
      confirm.setAttribute("role", "group");
      confirm.setAttribute("aria-label", "Confirmer l'abandon du programme");
      const question = el(
        "p",
        "",
        "Abandonner ce programme ? Les séances déjà validées restent enregistrées, et tu pourras refaire le questionnaire.",
      );
      const yes = el("button", "btn btn-primary", "Oui, abandonner");
      yes.type = "button";
      const no = el("button", "btn btn-outline", "Garder mon programme");
      no.type = "button";
      const actions = el("div", "program-lock-actions");
      actions.append(yes, no);
      confirm.append(question, actions);

      abandon.addEventListener("click", () => {
        buttons.forEach((node) => (node.hidden = true));
        confirm.hidden = false;
        no.focus();
      });
      no.addEventListener("click", () => {
        confirm.hidden = true;
        buttons.forEach((node) => (node.hidden = false));
        abandon.focus();
      });
      yes.addEventListener("click", () => {
        const plan = typeof config.plan === "function" ? config.plan() : null;
        Log.abandon(program, plan);
        render();
        if (typeof config.onAbandon === "function") config.onAbandon("abandoned");
        focusQuestionnaire();
      });

      // Jours de repos modifiables sans abandonner (js/program-rhythm.js).
      const restEditor = window.LuxaProgramRhythm?.editor(program);
      bar.append(text, ...(pair ? [pair] : []), ...(restEditor ? [restEditor] : []), ...buttons, finishConfirm, confirm);
    }

    render();
    window.addEventListener("luxafit:trainingchange", (event) => {
      // Un autre programme d'entraînement validé ou clôturé change la
      // checklist et l'avis du bandeau.
      if (!event.detail?.program || event.detail.program === program) render();
      else if (training && Log.pillarOf(event.detail.program) === "entrainement" && "active" in event.detail) render();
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

    return Object.freeze({ isActive, render, reveal, refusal });
  }

  window.LuxaProgramLock = Object.freeze({ bind });
})();
