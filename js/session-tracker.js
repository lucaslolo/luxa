// Validation d'une séance : composant commun aux cinq programmes.
// Pour chaque exercice, l'athlète coche « objectif atteint » ; sinon il
// indique ce qu'il a réellement fait (répétitions, charge, tours, temps).
// Pour la course, il indique sa vitesse moyenne. Le résultat est enregistré
// dans le journal (js/training-log.js), puis le programme se recalcule.
(() => {
  const Log = window.LuxaTrainingLog;
  if (!Log) throw new Error("La validation des séances nécessite js/training-log.js.");

  let announcer;
  let pendingFocus = null;

  function announce(message) {
    if (!announcer) {
      announcer = document.createElement("p");
      announcer.className = "visually-hidden";
      announcer.setAttribute("role", "status");
      announcer.setAttribute("aria-live", "polite");
      document.body.append(announcer);
    }
    announcer.textContent = "";
    // Laisse le temps au lecteur d'écran de remarquer le changement.
    window.setTimeout(() => {
      announcer.textContent = message;
    }, 50);
  }

  const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  };

  const decimal = (value, digits = 1) =>
    new Intl.NumberFormat("fr-FR", { maximumFractionDigits: digits }).format(value);

  function clock(totalSeconds) {
    const seconds = Math.max(0, Math.round(totalSeconds));
    const minutes = Math.floor(seconds / 60);
    return `${minutes}:${String(seconds % 60).padStart(2, "0")}`;
  }

  function parseClock(value) {
    const match = /^(\d{1,3}):([0-5]\d)$/.exec(String(value).trim());
    if (!match) return null;
    const total = Number(match[1]) * 60 + Number(match[2]);
    return total > 0 ? total : null;
  }

  let uid = 0;
  // Unité de saisie de la course : allure (min/km) par défaut ; le dernier
  // choix est repris dans les autres séances de la page.
  let preferredUnit = "pace";
  function field(labelText, input, unit) {
    uid += 1;
    input.id = `session-tracker-field-${uid}`;
    const label = el("label", "performance-field session-tracker-field");
    label.htmlFor = input.id;
    label.append(document.createTextNode(labelText));
    const wrap = el("span", "performance-input-wrap");
    wrap.append(input);
    if (unit) wrap.append(el("span", "", unit));
    label.append(wrap);
    return label;
  }

  function numberInput(name, { min, max, step, value }) {
    const input = document.createElement("input");
    input.type = "number";
    input.name = name;
    input.min = String(min);
    input.max = String(max);
    input.step = String(step);
    input.inputMode = step < 1 ? "decimal" : "numeric";
    if (value !== undefined && value !== null) input.value = String(value);
    return input;
  }

  function textInput(name, placeholder, value) {
    const input = document.createElement("input");
    input.type = "text";
    input.name = name;
    input.placeholder = placeholder;
    // Saisi avec les listes minutes / secondes (js/duration-picker.js).
    input.dataset.duration = "ms";
    input.dataset.durationParts = "ms";
    if (value) input.value = value;
    return input;
  }

  // Champs « réalisé » d'un exercice. Pour la course, la vitesse reste
  // visible : elle sert à ajuster les allures même quand l'objectif est tenu.
  function buildActualFields(item, previous) {
    const actual = previous?.actual || {};
    const fields = [];
    if (item.kind === "strength") {
      fields.push(
        field(
          "Répétitions réussies par série",
          numberInput("reps", { min: 0, max: 200, step: 1, value: actual.reps ?? "" }),
          "reps",
        ),
        field(
          "Charge utilisée",
          numberInput("load", { min: 0, max: 1000, step: 0.5, value: actual.load ?? item.target.load ?? "" }),
          "kg",
        ),
      );
    } else if (item.kind === "run") {
      // Allure (min/km, par défaut) ou vitesse (km/h) : au choix. Le journal
      // garde toujours une vitesse en km/h.
      const speedLabel = item.speedLabel || "Vitesse moyenne réalisée";
      const paceLabel = speedLabel.replace(/^Vitesse/, "Allure");
      const paceField = field(paceLabel, textInput("pace", "Ex. 5:30", actual.speed ? clock(3600 / actual.speed) : ""));
      const speedField = field(
        speedLabel,
        numberInput("speed", {
          min: 3,
          max: 30,
          step: 0.1,
          value: actual.speed ? Number(actual.speed.toFixed(1)) : "",
        }),
        "km/h",
      );
      const choice = el("fieldset", "session-tracker-unit");
      choice.append(el("legend", "", "Saisir en"));
      uid += 1;
      const group = `session-tracker-unit-${uid}`;
      const radios = [
        ["pace", "min/km"],
        ["speed", "km/h"],
      ].map(([value, text]) => {
        const radio = document.createElement("input");
        radio.type = "radio";
        radio.name = group;
        radio.value = value;
        radio.dataset.unit = "";
        radio.checked = value === preferredUnit;
        const label = el("label", "session-tracker-unit-option");
        label.append(radio, document.createTextNode(` ${text}`));
        choice.append(label);
        return radio;
      });
      const sync = () => {
        const unit = radios.find((radio) => radio.checked)?.value || "pace";
        paceField.hidden = unit !== "pace";
        speedField.hidden = unit !== "speed";
      };
      radios.forEach((radio) =>
        radio.addEventListener("change", () => {
          preferredUnit = radio.value;
          sync();
        }),
      );
      sync();
      fields.push(choice, paceField, speedField);
    } else if (item.kind === "rounds") {
      fields.push(field("Tours réalisés", numberInput("rounds", { min: 0, max: 50, step: 1, value: actual.rounds ?? "" }), "tours"));
    } else if (item.kind === "time") {
      fields.push(
        field(
          item.timeLabel || "Temps réalisé (par répétition)",
          textInput("seconds", "Ex. 1:05", actual.seconds ? clock(actual.seconds) : ""),
        ),
      );
    }
    return fields;
  }

  // Ressenti de la séance (facultatif) : il règle la progression des charges
  // et des allures, et nourrit le bilan de la semaine (js/program-coach.js).
  const FEEL_LABELS = Object.freeze({
    facile: "Facile",
    prevu: "Comme prévu",
    dur: "Dur",
    "trop-dur": "Trop dur",
  });
  function buildFeel(saved) {
    const box = el("fieldset", "session-tracker-feel");
    box.append(el("legend", "", "Ton ressenti (facultatif)"));
    uid += 1;
    const group = `session-tracker-feel-${uid}`;
    Object.entries(FEEL_LABELS).forEach(([value, text]) => {
      const radio = document.createElement("input");
      radio.type = "radio";
      radio.name = group;
      radio.value = value;
      radio.dataset.feel = "";
      radio.checked = saved?.feel === value;
      const label = el("label", "session-tracker-unit-option");
      label.append(radio, document.createTextNode(` ${text}`));
      box.append(label);
    });
    const pain = document.createElement("input");
    pain.type = "checkbox";
    pain.dataset.pain = "";
    pain.checked = saved?.pain === true;
    const painLabel = el("label", "session-tracker-unit-option session-tracker-pain");
    painLabel.append(pain, document.createTextNode(" J'ai eu une douleur"));
    box.append(painLabel);
    return box;
  }

  const VERDICT_LABELS = Object.freeze({
    reussie: "Séance réussie",
    partielle: "Séance partielle",
    ratee: "Séance ratée",
  });

  function summaryText(saved) {
    const total = saved.items.length;
    const done = saved.items.filter((item) => item.done).length;
    const date = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short" }).format(new Date(saved.date));
    const feel = `${saved.feel ? ` · ressenti : ${FEEL_LABELS[saved.feel].toLowerCase()}` : ""}${saved.pain ? " · douleur signalée" : ""}`;
    return `Validée le ${date} · ${done}/${total} objectif${total > 1 ? "s" : ""} atteint${done > 1 ? "s" : ""}${feel}`;
  }

  // Crée le bloc de validation d'une séance.
  //   config.program, config.plan, config.week, config.day : identité de la séance
  //   config.title : nom affiché dans le journal
  //   config.items : [{ key, label, kind, target, speedLabel?, timeLabel?, logLoad? }]
  //     logLoad : la charge est demandée même si l'objectif est atteint (Physique)
  //   config.steps, config.intro (facultatifs) : déroulé du mode séance
  //     (js/session-mode.js), [{ name, dose, detail, rest, note, item }]
  //   config.feel : false pour ne pas demander le ressenti (Mentalité)
  //   config.texts (facultatif) : libellés propres au programme (Mentalité :
  //   « Valider ma semaine ») : { open, edit, submit, hint, saved, done }
  function create(config) {
    const { program, plan, week, day, title } = config;
    const texts = {
      open: "Valider ma séance",
      edit: "Modifier ma séance",
      submit: "Enregistrer la séance",
      hint: "Coche chaque objectif atteint. Sinon, décoche-le et indique ce que tu as réellement fait : les séances suivantes s'adaptent.",
      saved: "Les séances suivantes sont adaptées.",
      done: "objectif atteint",
      ...config.texts,
    };
    const items = config.items.filter((item) => item && item.key && item.label);
    const saved = Log.get(program, plan, week, day);
    const id = `${program}|${plan}|${week}|${day}`;
    // Verdict (réussie / partielle / ratée) : activé par le seul Hybride.
    const verdictOf = (session) => (config.verdict === true ? Log.sessionVerdict(session) : null);
    const savedVerdict = saved ? verdictOf(saved) : null;

    const details = el("details", `session-tracker${saved ? " is-logged" : ""}`);
    const summary = el("summary", "session-tracker-summary");
    const stateText = saved
      ? `${savedVerdict ? `${VERDICT_LABELS[savedVerdict]} · ` : ""}${summaryText(saved)}`
      : "Non validée";
    summary.append(
      el("span", "session-tracker-title", saved ? texts.edit : texts.open),
      el("span", `session-tracker-state${savedVerdict ? ` is-${savedVerdict}` : ""}`, stateText),
    );
    details.append(summary);

    // Le formulaire n'est construit qu'à la première ouverture du bloc : un
    // plan de 24 semaines compte des centaines de séances, et chaque
    // recalcul du programme reconstruirait sinon tous leurs champs.
    let built = false;
    const ensureForm = () => {
      if (built) return;
      built = true;
      details.append(buildForm());
    };
    // Le clic (souris, Entrée ou Espace sur le résumé) précède l'ouverture :
    // le contenu est prêt avant d'être affiché. « toggle » couvre une
    // ouverture par script.
    summary.addEventListener("click", ensureForm);
    details.addEventListener("toggle", () => {
      if (details.open) ensureForm();
    });

    // Mode séance : proposé tant que la séance n'est pas validée. Le bouton
    // précède le bloc de validation.
    const Mode = window.LuxaSessionMode;
    const steps = config.steps ?? [];
    const launch = !saved && Mode?.isUseful(steps) ? el("button", "btn btn-outline session-tracker-launch") : null;
    if (launch) {
      const label = () => {
        launch.textContent = Mode.hasDraft(id) ? "Reprendre ma séance" : "Lancer ma séance";
      };
      launch.type = "button";
      label();
      launch.addEventListener("click", () =>
        Mode.open({ id, title, intro: config.intro, steps, buildForm: (results, onSaved) => buildForm({ results, onSaved }), onClose: label }),
      );
    }

    // `draft` : résultats du mode séance ({ results, onSaved }), absent quand
    // le formulaire est ouvert directement.
    function buildForm(draft = null) {
      const form = el("form", "session-tracker-form");
      form.noValidate = true;
      form.append(el("p", "field-hint", texts.hint));
      const list = el("ul", "session-tracker-list");
      const rows = items.map((item, index) => {
        const played = draft?.results.get(item.key) ?? null;
        const previous = played ?? saved?.items.find((entry) => entry.key === item.key) ?? null;
        const li = el("li", "session-tracker-item");
        uid += 1;
        const checkId = `session-tracker-check-${uid}`;
        const check = document.createElement("input");
        check.type = "checkbox";
        check.id = checkId;
        check.checked = previous ? previous.done : true;
        const checkLabel = el("label", "session-tracker-check");
        checkLabel.htmlFor = checkId;
        checkLabel.append(check, el("span", "", item.label), el("small", "", texts.done));
        li.append(checkLabel);
        const actual = el("div", "session-tracker-actual");
        const fields = buildActualFields(item, previous);
        actual.append(...fields);
        li.append(actual);
        // La vitesse de course reste visible ; les autres champs n'apparaissent
        // qu'en cas d'objectif manqué.
        const sync = () => {
          actual.hidden = !fields.length || (item.kind !== "run" && !item.logLoad && check.checked);
          // Objectif atteint : seule la charge reste à noter.
          if (item.logLoad) fields[0].hidden = check.checked;
        };
        check.addEventListener("change", sync);
        sync();
        list.append(li);
        return { item, check, actual, index, skipped: played?.skipped === true };
      });
      form.append(list);
      const feelBox = config.feel === false ? null : buildFeel(saved);
      if (feelBox) form.append(feelBox);

      const actions = el("div", "session-tracker-actions");
      const submit = el("button", "btn btn-primary", texts.submit);
      submit.type = "submit";
      actions.append(submit);
      if (saved) {
        const reset = el("button", "btn btn-outline", "Annuler la validation");
        reset.type = "button";
        reset.addEventListener("click", () => {
          pendingFocus = id;
          Log.remove(program, plan, week, day);
          announce(`${title} : validation annulée.`);
        });
        actions.append(reset);
      }
      const status = el("p", "dashboard-status session-tracker-status");
      status.setAttribute("role", "status");
      status.setAttribute("aria-live", "polite");
      form.append(actions, status);

      form.addEventListener("submit", (event) => {
        event.preventDefault();
        const results = [];
        for (const { item, check, actual, skipped } of rows) {
          const value = (name) => {
            const input = actual.querySelector(`[name="${name}"]`);
            return input instanceof HTMLInputElement ? input.value.trim() : "";
          };
          const entry = { key: item.key, label: item.label, kind: item.kind, done: check.checked, target: item.target, actual: {} };
          // Exercice passé pendant le mode séance : rien à indiquer.
          const empty = skipped && !check.checked;
          if (item.kind === "strength" && !check.checked && !(empty && value("reps") === "")) {
            const reps = Number(value("reps"));
            if (value("reps") === "" || !Number.isInteger(reps) || reps < 0 || reps > 200) {
              status.textContent = `${item.label} : indique le nombre de répétitions réussies par série.`;
              status.dataset.state = "error";
              actual.querySelector('[name="reps"]')?.focus();
              return;
            }
            entry.actual.reps = reps;
          }
          if (item.kind === "strength") {
            const load = Number(value("load"));
            if (item.logLoad && !(load >= 0 && load <= 1000)) {
              status.textContent = `${item.label} : la charge doit être comprise entre 0,5 et 1000 kg.`;
              status.dataset.state = "error";
              actual.querySelector('[name="load"]')?.focus();
              return;
            }
            // Objectif atteint : la charge n'est notée que si elle est demandée
            // ou plus lourde que prévu (mode séance). Rien pour un exercice passé.
            const useful = item.logLoad || !check.checked || load > item.target.load;
            if (useful && load > 0 && !(empty && value("reps") === "")) entry.actual.load = load;
          }
          if (item.kind === "run") {
            const unit = actual.querySelector("input[data-unit]:checked")?.value || "pace";
            if (unit === "pace") {
              const raw = value("pace");
              const seconds = raw === "" ? null : parseClock(raw);
              // 3 à 30 km/h : allure de 2:00 à 20:00 par km.
              if (raw !== "" && (!seconds || seconds < 120 || seconds > 1200)) {
                status.textContent = `${item.label} : l'allure doit être comprise entre 2:00 et 20:00 par km.`;
                status.dataset.state = "error";
                actual.querySelector('[name="pace"]')?.focus();
                return;
              }
              if (raw === "" && !check.checked && !empty) {
                status.textContent = `${item.label} : indique ton allure moyenne réelle.`;
                status.dataset.state = "error";
                actual.querySelector('[name="pace"]')?.focus();
                return;
              }
              if (seconds) entry.actual.speed = Math.round((3600 / seconds) * 100) / 100;
            } else {
              const raw = value("speed").replace(",", ".");
              const speed = Number(raw);
              if (raw !== "" && (!Number.isFinite(speed) || speed < 3 || speed > 30)) {
                status.textContent = `${item.label} : la vitesse doit être comprise entre 3 et 30 km/h.`;
                status.dataset.state = "error";
                actual.querySelector('[name="speed"]')?.focus();
                return;
              }
              if (raw === "" && !check.checked && !empty) {
                status.textContent = `${item.label} : indique ta vitesse moyenne réelle.`;
                status.dataset.state = "error";
                actual.querySelector('[name="speed"]')?.focus();
                return;
              }
              if (raw !== "") entry.actual.speed = speed;
            }
          }
          if (item.kind === "rounds" && !check.checked) {
            const rounds = Number(value("rounds"));
            if (value("rounds") === "" || !Number.isInteger(rounds) || rounds < 0) {
              status.textContent = `${item.label} : indique le nombre de tours réalisés.`;
              status.dataset.state = "error";
              actual.querySelector('[name="rounds"]')?.focus();
              return;
            }
            entry.actual.rounds = rounds;
          }
          if (item.kind === "time" && !check.checked) {
            const seconds = parseClock(value("seconds"));
            if (!seconds && !empty) {
              status.textContent = `${item.label} : indique ton temps au format min:s (ex. 1:05).`;
              status.dataset.state = "error";
              actual.querySelector('[name="seconds"]')?.focus();
              return;
            }
            if (seconds) entry.actual.seconds = seconds;
          }
          results.push(entry);
        }
        try {
          pendingFocus = id;
          Log.record({
            program,
            plan,
            week,
            day,
            title,
            items: results,
            feel: feelBox?.querySelector("[data-feel]:checked")?.value,
            pain: feelBox?.querySelector("[data-pain]")?.checked === true,
          });
          Mode?.discard(id);
          draft?.onSaved();
          const done = results.filter((entry) => entry.done).length;
          const verdict = verdictOf({ items: results });
          announce(
            `${verdict ? `${VERDICT_LABELS[verdict]} : ` : ""}${title} enregistrée : ${done} objectif${done > 1 ? "s" : ""} atteint${done > 1 ? "s" : ""} sur ${results.length}. ${texts.saved}`,
          );
        } catch (error) {
          pendingFocus = null;
          console.warn("Séance non enregistrée.", error);
          status.textContent = "Impossible d'enregistrer la séance dans ce navigateur.";
          status.dataset.state = "error";
        }
      });

      return form;
    }

    // Après un enregistrement, le programme est recalculé : on rend le focus
    // au bloc de la séance qui vient d'être validée.
    if (pendingFocus === id) {
      pendingFocus = null;
      details.dataset.justSaved = "true";
      window.requestAnimationFrame(() => summary.focus());
    }
    if (launch) {
      const block = document.createDocumentFragment();
      block.append(launch, details);
      return block;
    }
    return details;
  }

  // Texte court décrivant l'adaptation d'un exercice de force.
  function strengthNote(adjustment) {
    if (!adjustment || !adjustment.last) return "";
    const { last, failStreak } = adjustment;
    if (failStreak >= 2) return "Objectif manqué 2 fois de suite : charge réduite pour repartir sur une base solide.";
    if (last.done && last.pain) return "Douleur signalée à la dernière séance : charge maintenue.";
    if (last.done && Log.FEELS[last.feel] === 4) return "Dernière séance trop dure : charge légèrement réduite.";
    if (!last.done && last.actual.reps !== undefined)
      return `Dernière séance : ${last.actual.reps} rep${last.actual.reps > 1 ? "s" : ""} sur ${last.target.reps}${last.actual.load ? ` à ${decimal(last.actual.load)} kg` : ""}. Objectif ajusté.`;
    return "Dernière séance réussie : on continue la progression.";
  }

  // Sur mobile, les séances d'une semaine deviennent un carrousel (un jour
  // par écran, pastilles J1, J2… cochées une fois validées). Un jour peut
  // contenir plusieurs séances (Hybride : matin et soir) : sa pastille n'est
  // cochée que lorsqu'elles sont toutes validées. Le carrousel s'ouvre sur le
  // jour de la séance qui vient d'être enregistrée, sinon sur le premier à
  // faire. Sur ordinateur, la liste reste affichée normalement.
  // Date d'une séance, sous son titre : « Aujourd'hui · jeudi 11 décembre ».
  // Le jour (section) garde sa date dans data-session-date pour le carrousel.
  function dateLine(iso, day) {
    const line = el("p", "session-date");
    if (!iso) return line;
    const time = el("time", "", Log.formatSessionDate(iso));
    time.dateTime = iso;
    line.append(time);
    if (iso === localToday()) line.classList.add("is-today");
    if (day instanceof HTMLElement && !day.dataset.sessionDate) day.dataset.sessionDate = iso;
    return line;
  }
  function localToday() {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  }

  function carousel(sessionList) {
    const days = Array.from(sessionList.children).filter((child) => child instanceof HTMLElement);
    if (days.length < 2) return sessionList;
    let start = -1;
    days.forEach((day, index) => {
      const title = day.querySelector("h5");
      const trackers = Array.from(day.querySelectorAll(".session-tracker"));
      day.dataset.carouselShort = `J${index + 1}`;
      const name = title ? title.textContent.trim() : `Jour ${index + 1}`;
      // Nom de la pastille : titre du jour et sa date réelle.
      day.dataset.carouselLabel = day.dataset.sessionDate ? `${name} · ${Log.formatSessionDate(day.dataset.sessionDate)}` : name;
      if (trackers.length && trackers.every((tracker) => tracker.classList.contains("is-logged"))) {
        day.dataset.carouselDone = "true";
      }
      if (trackers.some((tracker) => tracker.dataset.justSaved === "true")) start = index;
    });
    // Sinon : la séance du jour (ou la prochaine), à défaut la première à faire.
    const todayISO = localToday();
    if (start === -1) start = days.findIndex((day) => day.dataset.sessionDate && day.dataset.sessionDate >= todayISO);
    if (start === -1) start = Math.max(0, days.findIndex((day) => day.dataset.carouselDone !== "true"));
    sessionList.dataset.mobileCarousel = "program-days";
    sessionList.dataset.mobileCarouselStart = String(start);
    sessionList.setAttribute("data-mobile-carousel-chips", "");
    return sessionList;
  }

  window.LuxaSessionTracker = Object.freeze({ create, strengthNote, announce, carousel, dateLine, FEEL_LABELS });
})();
