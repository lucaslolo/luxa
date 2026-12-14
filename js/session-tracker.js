// Validation d'une séance : composant commun aux cinq programmes.
// Pour chaque exercice, l'athlète répond « Objectif atteint », « Pas atteint »
// (il indique alors ce qu'il a réellement fait : répétitions, charge, tours,
// temps, allure) ou « Non fait ». Rien n'est répondu d'avance, et la séance
// n'est enregistrée que si chaque exercice a sa réponse. Le résultat est enregistré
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
    absente: "Non effectuée",
  });
  // Verdict affiché par tous les programmes : rien n'a été fait.
  const ABSENT = "absente";

  // Réponses possibles pour un exercice. Une action à cocher (mobilité,
  // marche, Mentalité) n'a pas de résultat à indiquer.
  const answersFor = (item) =>
    item.kind === "check"
      ? [["done", "Fait"], ["skipped", "Non fait"]]
      : [["done", "Objectif atteint"], ["missed", "Pas atteint"], ["skipped", "Non fait"]];

  // Réponse déjà donnée, dans le journal ou pendant le mode séance (null si
  // aucune). Dans le journal, « Non fait » = ni objectif ni résultat réel.
  function knownAnswer(item, saved, played) {
    const entry = played ?? saved;
    if (!entry) return null;
    if (entry.done) return "done";
    if (played ? played.skipped : !Object.keys(entry.actual).length) return "skipped";
    return item.kind === "check" ? null : "missed";
  }

  function summaryText(saved) {
    const total = saved.items.length;
    const done = saved.items.filter((item) => item.done).length;
    const date = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short" }).format(new Date(saved.date));
    const feel = `${saved.feel ? ` · ressenti : ${FEEL_LABELS[saved.feel].toLowerCase()}` : ""}${saved.pain ? " · douleur signalée" : ""}`;
    return `${Log.isPerformed(saved) ? "Validée" : "Notée"} le ${date} · ${done}/${total} objectif${total > 1 ? "s" : ""} atteint${done > 1 ? "s" : ""}${feel}`;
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
  //   « Valider ma semaine ») : { open, edit, submit, hint, saved, full, partial }
  function create(config) {
    const { program, plan, week, day, title } = config;
    const texts = {
      open: "Valider ma séance",
      edit: "Modifier ma séance",
      submit: "Enregistrer la séance",
      hint: "Réponds pour chaque exercice. Pas atteint : indique ce que tu as réellement fait, les séances suivantes s'adaptent.",
      saved: "Les séances suivantes sont adaptées.",
      full: "Séance réussie",
      partial: "Séance terminée",
      ...config.texts,
    };
    const saved = Log.get(program, plan, week, day);
    const planned = config.items.filter((item) => item && item.key && item.label);
    // Séance déjà enregistrée : ses exercices et ses objectifs restent ceux du
    // jour où elle a été notée, même si le programme a été recalculé depuis.
    // Seul l'affichage des champs vient du programme actuel.
    const items = saved
      ? saved.items.map((entry) => {
          const current = planned.find((item) => item.key === entry.key);
          return {
            key: entry.key,
            label: entry.label,
            kind: entry.kind,
            target: entry.target,
            speedLabel: current?.speedLabel,
            timeLabel: current?.timeLabel,
            logLoad: current ? current.logLoad : entry.done && entry.actual.load > 0,
            recorded: entry,
          };
        })
      : planned;
    const id = `${program}|${plan}|${week}|${day}`;
    // Verdict (réussie / partielle / ratée) : activé par le seul Hybride. Une
    // séance non effectuée est signalée partout.
    const verdictOf = (session) => {
      const verdict = Log.sessionVerdict(session);
      return config.verdict === true || verdict === ABSENT ? verdict : null;
    };
    const savedVerdict = saved ? verdictOf(saved) : null;
    // Sans verdict : tout est réussi, ou la séance est seulement terminée.
    const outcomeOf = (session) =>
      VERDICT_LABELS[verdictOf(session)] ?? (session.items.every((item) => item.done) ? texts.full : texts.partial);

    const details = el("details", `session-tracker${saved ? " is-logged" : ""}${savedVerdict === ABSENT ? " is-absent" : ""}`);
    const summary = el("summary", "session-tracker-summary");
    const stateText = saved ? `${outcomeOf(saved)} · ${summaryText(saved)}` : "Non validée";
    summary.append(
      el("span", "session-tracker-title", saved ? texts.edit : texts.open),
      el("span", `session-tracker-state${saved ? ` is-${savedVerdict ?? (saved.items.every((item) => item.done) ? "reussie" : "terminee")}` : ""}`, stateText),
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
      const all = el("button", "btn btn-outline session-tracker-all", "Tout est réussi");
      all.type = "button";
      form.append(el("p", "field-hint", texts.hint), all);
      const list = el("ul", "session-tracker-list");
      const rows = items.map((item) => {
        const played = draft?.results.get(item.key) ?? null;
        const recorded = item.recorded ?? null;
        const previous = played ?? recorded;
        const known = knownAnswer(item, recorded, played);
        const li = el("li", "session-tracker-item");
        uid += 1;
        const name = el("p", "session-tracker-name", item.label);
        name.id = `session-tracker-name-${uid}`;
        const group = el("div", "session-tracker-answers");
        group.setAttribute("role", "radiogroup");
        group.setAttribute("aria-labelledby", name.id);
        group.setAttribute("aria-required", "true");
        const radios = answersFor(item).map(([value, text]) => {
          const radio = document.createElement("input");
          radio.type = "radio";
          radio.name = `session-tracker-answer-${uid}`;
          radio.value = value;
          radio.checked = value === known;
          const label = el("label", "session-tracker-answer");
          label.append(radio, document.createTextNode(text));
          group.append(label);
          return radio;
        });
        const answer = () => radios.find((radio) => radio.checked)?.value ?? null;
        li.append(name, group);
        const actual = el("div", "session-tracker-actual");
        const fields = buildActualFields(item, previous);
        actual.append(...fields);
        li.append(actual);
        // Le résultat réel n'est demandé que si l'objectif n'est pas atteint.
        // Objectif atteint : l'allure d'une course et la charge de Physique
        // se notent quand même, et une charge plus lourde que prévu reste
        // affichée (elle fait monter les suivantes). Non fait : rien à indiquer.
        const sync = () => {
          const value = answer();
          const heavier = Number(actual.querySelector('[name="load"]')?.value) > item.target.load;
          actual.hidden = !fields.length || !(value === "missed" || (value === "done" && (item.kind === "run" || item.logLoad || heavier)));
          if (item.kind === "strength") fields[0].hidden = value === "done";
          if (value) group.removeAttribute("aria-invalid");
        };
        group.addEventListener("change", () => {
          sync();
          status.textContent = "";
        });
        sync();
        list.append(li);
        return { item, answer, radios, group, sync, actual };
      });
      form.append(list);
      // Répond à la place du membre, sans enregistrer : il peut encore corriger.
      all.addEventListener("click", () => {
        rows.forEach(({ radios, sync }) => {
          radios[0].checked = true;
          sync();
        });
        status.textContent = "Tout est marqué réussi. Corrige si besoin, puis enregistre.";
        delete status.dataset.state;
      });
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
        const missing = rows.filter(({ answer }) => !answer());
        missing.forEach(({ group }) => group.setAttribute("aria-invalid", "true"));
        if (missing.length) {
          const count = missing.length;
          status.textContent = `${count} réponse${count > 1 ? "s" : ""} manquante${count > 1 ? "s" : ""} : réponds pour chaque ligne avant d'enregistrer.`;
          status.dataset.state = "error";
          missing[0].radios[0].focus();
          return;
        }
        const results = [];
        for (const { item, answer, actual } of rows) {
          const value = (name) => {
            const input = actual.querySelector(`[name="${name}"]`);
            return input instanceof HTMLInputElement ? input.value.trim() : "";
          };
          const entry = { key: item.key, label: item.label, kind: item.kind, done: answer() === "done", target: item.target, actual: {} };
          // Non fait : ni réussi ni manqué, aucun résultat à enregistrer.
          if (answer() === "skipped") {
            results.push(entry);
            continue;
          }
          if (item.kind === "strength" && !entry.done) {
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
            // ou plus lourde que prévu (mode séance).
            const useful = item.logLoad || !entry.done || load > item.target.load;
            if (useful && load > 0) entry.actual.load = load;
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
              if (raw === "" && !entry.done) {
                status.textContent = `${item.label} : indique ton allure moyenne réelle.`;
                status.dataset.state = "error";
                actual.querySelector('[name="pace"]')?.focus();
                return;
              }
              // Allure inchangée : la vitesse enregistrée reste exacte.
              const known = item.recorded?.actual.speed;
              if (seconds) entry.actual.speed = known && seconds === Math.round(3600 / known) ? known : Math.round((3600 / seconds) * 100) / 100;
            } else {
              const raw = value("speed").replace(",", ".");
              const speed = Number(raw);
              if (raw !== "" && (!Number.isFinite(speed) || speed < 3 || speed > 30)) {
                status.textContent = `${item.label} : la vitesse doit être comprise entre 3 et 30 km/h.`;
                status.dataset.state = "error";
                actual.querySelector('[name="speed"]')?.focus();
                return;
              }
              if (raw === "" && !entry.done) {
                status.textContent = `${item.label} : indique ta vitesse moyenne réelle.`;
                status.dataset.state = "error";
                actual.querySelector('[name="speed"]')?.focus();
                return;
              }
              const known = item.recorded?.actual.speed;
              if (raw !== "") entry.actual.speed = known && speed === Number(known.toFixed(1)) ? known : speed;
            }
          }
          if (item.kind === "rounds" && !entry.done) {
            const rounds = Number(value("rounds"));
            if (value("rounds") === "" || !Number.isInteger(rounds) || rounds < 0) {
              status.textContent = `${item.label} : indique le nombre de tours réalisés.`;
              status.dataset.state = "error";
              actual.querySelector('[name="rounds"]')?.focus();
              return;
            }
            entry.actual.rounds = rounds;
          }
          if (item.kind === "time" && !entry.done) {
            const seconds = parseClock(value("seconds"));
            if (!seconds) {
              status.textContent = `${item.label} : indique ton temps au format min:s (ex. 1:05).`;
              status.dataset.state = "error";
              actual.querySelector('[name="seconds"]')?.focus();
              return;
            }
            entry.actual.seconds = seconds;
          }
          results.push(entry);
        }
        // Une correction garde la date et le titre de la séance ; `rev` indique
        // à la synchronisation la version la plus récente. Une séance non
        // effectuée puis faite est datée du jour.
        const performed = Log.isPerformed({ items: results });
        const keepsDate = saved && (Log.isPerformed(saved) || !performed);
        try {
          pendingFocus = id;
          Log.record({
            program,
            plan,
            week,
            day,
            title: saved?.title ?? title,
            ...(keepsDate ? { date: saved.date, rev: (saved.rev ?? 0) + 1 } : {}),
            items: results,
            feel: feelBox?.querySelector("[data-feel]:checked")?.value,
            pain: feelBox?.querySelector("[data-pain]")?.checked === true,
          });
          Mode?.discard(id);
          draft?.onSaved();
          const done = results.filter((entry) => entry.done).length;
          announce(
            !performed ? `${title} : non effectuée. Elle reste dans ton historique, le programme ne change pas.` : `${outcomeOf({ items: results })} : ${title} enregistrée : ${done} objectif${done > 1 ? "s" : ""} atteint${done > 1 ? "s" : ""} sur ${results.length}. ${texts.saved}`,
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
      if (trackers.length && trackers.every((tracker) => tracker.matches(".is-logged:not(.is-absent)"))) {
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
