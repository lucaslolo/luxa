// Page Mentalité : programme de 6 semaines, un thème par semaine (contenu dans
// js/mindset-data.js). Questionnaire : la priorité du membre, dont le thème
// passe en semaine 1. Chaque semaine se valide avec « Valider ma semaine »
// (actions cochées), enregistrée dans le journal (programme "mentalite").
// Refonte (R-B) : Mentalité est « Bientôt disponible » pour un nouveau
// programme. Un programme déjà validé reste affiché jusqu'à sa clôture ; le
// questionnaire est gardé pour la réouverture (OPEN).
(() => {
  const Mindset = window.LuxaMindset;
  const Log = window.LuxaTrainingLog;
  const Lock = window.LuxaProgramLock;
  const Tracker = window.LuxaSessionTracker;
  const Picker = window.LuxaProgramWeekPicker;

  const questionnaire = document.querySelector("[data-program-questionnaire]");
  const bar = document.querySelector("[data-program-lock]");
  const statusEl = document.querySelector("[data-mindset-status]");
  const planEl = document.querySelector("[data-mindset-plan]");
  if (!Mindset || !Log || !Lock || !Tracker || !Picker || !questionnaire || !bar || !planEl) return;

  const PROGRAM = "mentalite";
  const OPEN = false;
  const intro = document.querySelector("[data-mindset-intro]");
  let viewedWeek = null;

  const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  };

  function setStatus(message, state = "info") {
    if (!statusEl) return;
    statusEl.textContent = message;
    statusEl.dataset.state = state;
  }

  const todayISO = () => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  };
  const daysFrom = (from, to) => Math.round((new Date(`${to}T12:00:00`) - new Date(`${from}T12:00:00`)) / 86400000);

  // ---- Questionnaire ---------------------------------------------------------
  const radios = [];
  function buildQuestionnaire() {
    const fieldset = el("fieldset", "hyrox-profile-controls nutrition-mode");
    fieldset.append(el("legend", "", "Ta priorité"));
    const group = el("div", "nutrition-mode-options");
    Object.entries(Mindset.PRIORITIES).forEach(([key, label], index) => {
      const wrap = el("label", "nutrition-mode-option");
      const radio = document.createElement("input");
      radio.type = "radio";
      radio.name = "mindset-priority";
      radio.value = key;
      if (index === 0) radio.checked = true;
      radios.push(radio);
      wrap.append(radio, el("span", "", label));
      group.append(wrap);
    });
    fieldset.append(group, el("p", "field-hint", "Son thème passe en semaine 1. Les autres suivent, puis « Tenir sur la durée » pour finir."));

    const footer = el("div", "dashboard-form-footer hyrox-validate-footer");
    footer.append(
      el("p", "", "6 semaines, un thème par semaine. Une fois validé, le programme est enregistré : pour en créer un autre, il faudra d'abord l'abandonner."),
    );
    const button = el("button", "btn btn-primary", "Valider mon programme Mentalité ");
    button.type = "button";
    const arrow = el("span", "link-arrow", "↗︎");
    arrow.setAttribute("aria-hidden", "true");
    button.append(arrow);
    button.addEventListener("click", validate);
    footer.append(button);
    questionnaire.append(fieldset, footer);
  }

  function validate() {
    const priority = (radios.find((radio) => radio.checked) || radios[0]).value;
    Log.activate(PROGRAM, { priority });
    viewedWeek = null;
    lock.render();
    render();
    setStatus("Programme Mentalité validé et enregistré : 6 semaines, à partir d'aujourd'hui.", "success");
    lock.reveal();
  }

  const lock = Lock.bind({
    program: PROGRAM,
    bar,
    questionnaire: [questionnaire],
    plan: () => `mentalite-${Log.activeProgram(PROGRAM)?.since || todayISO()}`,
    onAbandon: (reason) => {
      render();
      const next = OPEN ? " Choisis ta priorité pour en créer un nouveau." : "";
      setStatus(`${reason === "completed" ? "Programme terminé" : "Programme abandonné"}.${next}`, "info");
    },
  });

  // ---- Plan ------------------------------------------------------------------
  function weekCard(key, weekIndex, { plan, since, current, finished }) {
    const module = Mindset.MODULES[key];
    const card = el("article", `sbd-week-card mindset-week${weekIndex === current && !finished ? " is-current" : ""}`);
    const [start] = Log.weekDates({ start: since, weekIndex, offsets: [0] });
    card.append(
      el("p", "eyebrow", `Semaine ${weekIndex + 1}${weekIndex === current && !finished ? " · en cours" : ""}`),
      el("h4", "", module.title),
      el("p", "sbd-week-meta", `À partir du ${Log.formatSessionDate(start).replace(/^(Aujourd'hui|Demain) · /, "").toLowerCase()}`),
    );
    const lesson = el("div", "mindset-lesson");
    module.lesson.forEach((text) => lesson.append(el("p", "", text)));
    card.append(lesson);
    if (module.video) {
      const video = document.createElement("video");
      video.className = "mindset-video";
      video.controls = true;
      video.preload = "none";
      video.src = module.video;
      video.setAttribute("aria-label", `Vidéo · ${module.title}`);
      card.append(video);
    }
    const actions = el("div", "mindset-actions");
    actions.append(el("h5", "", "Mes 3 actions de la semaine"));
    const list = el("ol", "mindset-action-list");
    module.actions.forEach((action) => list.append(el("li", "", action)));
    actions.append(list);
    card.append(
      actions,
      Tracker.create({
        program: PROGRAM,
        plan,
        week: weekIndex,
        day: 0,
        title: `Mentalité · semaine ${weekIndex + 1}`,
        items: module.actions.map((action, index) => ({ key: `mind-${key}-${index + 1}`, label: action, kind: "check", target: {} })),
        feel: false,
        texts: {
          open: "Valider ma semaine",
          edit: "Modifier ma semaine",
          submit: "Enregistrer ma semaine",
          hint: "Réponds pour chaque action : tenue cette semaine, ou non faite.",
          saved: "Continue sur ta lancée.",
          full: "Semaine réussie",
          partial: "Semaine terminée",
        },
      }),
    );
    return card;
  }

  function render() {
    planEl.replaceChildren();
    const active = Log.activeProgram(PROGRAM);
    planEl.hidden = !active;
    if (intro) intro.hidden = !OPEN && !active;
    if (!active) return;
    const keys = Mindset.order(active.settings.priority);
    const elapsed = Math.max(0, Math.floor(daysFrom(active.since, todayISO()) / 7));
    const finished = elapsed >= keys.length;
    const current = Math.min(keys.length - 1, elapsed);
    const plan = `mentalite-${active.since}`;
    const done = Log.list(PROGRAM, plan).filter(Log.isPerformed).length;

    const heading = el("div", "sbd-result-heading");
    heading.append(
      el("h3", "", `Priorité : ${Mindset.PRIORITIES[keys[0]] || Mindset.MODULES[keys[0]].title}`),
      el(
        "p",
        "",
        finished
          ? `Programme terminé : ${done} semaine${done > 1 ? "s" : ""} validée${done > 1 ? "s" : ""} sur ${keys.length}. Garde tes meilleures habitudes, puis indique que tu as terminé ce programme pour en recommencer un.`
          : `Semaine ${current + 1} sur ${keys.length} · ${done} semaine${done > 1 ? "s" : ""} validée${done > 1 ? "s" : ""}. Lis la leçon, applique les 3 actions, puis valide ta semaine.`,
      ),
    );
    const grid = el("div", "sbd-week-grid");
    keys.forEach((key, weekIndex) => grid.append(weekCard(key, weekIndex, { plan, since: active.since, current, finished })));
    planEl.append(heading, grid);
    Picker.enhance(grid, {
      initial: viewedWeek ?? current,
      onChange: (index) => {
        viewedWeek = index;
      },
    });
  }

  // À la place du questionnaire tant que Mentalité n'est pas rouverte.
  function buildSoon() {
    const soon = el("div", "programs-soon");
    soon.append(el("p", "member-home-empty", "Bientôt disponible"), el("p", "field-hint", "Les programmes de préparation mentale arrivent bientôt sur LUXA FIT."));
    questionnaire.append(soon);
  }

  if (OPEN) buildQuestionnaire();
  else buildSoon();
  lock.render();
  render();
  window.addEventListener("luxafit:trainingchange", (event) => {
    if (!event.detail?.program || event.detail.program === PROGRAM) render();
  });
  window.addEventListener("storage", (event) => {
    if (event.key === null || event.key === Log.STORAGE_KEY) render();
  });
})();
