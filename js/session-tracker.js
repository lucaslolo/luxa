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

  // Nombre de séries d'une station, lu dans son libellé (« 3 × 25 m en 1:17 »).
  const setsOf = (item) => Math.min(20, Number(item.label.match(/ · (\d+) × /)?.[1]) || 1);

  // Un temps par série, facultatif. La moyenne n'est jamais saisie : elle se
  // calcule avec les séries remplies. Une ancienne séance notée avec une moyenne
  // seule la garde tant qu'aucune série n'est remplie.
  function buildSetTimes(count, mean, known) {
    const box = el("fieldset", "session-tracker-sets");
    const grid = el("div", "session-tracker-measures-grid");
    const result = el("p", "session-tracker-mean");
    result.setAttribute("aria-live", "polite");
    const noted = known.length ? "" : mean.value;
    let detailed = known.length > 0;
    const show = () => {
      result.textContent = `Temps moyen par série : ${!mean.value ? "calculé avec tes séries" : !detailed ? `${mean.value} (noté sans le détail des séries)` : mean.value}`;
    };
    const inputs = Array.from({ length: count }, (_, index) => textInput("set-seconds", "Ex. 1:05", known[index] ? clock(known[index]) : ""));
    inputs.forEach((input, index) => {
      grid.append(field(`Série ${index + 1}`, input));
      input.addEventListener("change", () => {
        const times = inputs.map((entry) => parseClock(entry.value)).filter(Boolean);
        detailed = times.length > 0;
        mean.value = detailed ? clock(times.reduce((sum, time) => sum + time, 0) / times.length) : noted;
        show();
      });
    });
    show();
    box.append(el("legend", "", "Temps de chaque série"), el("p", "field-hint", "Laisse à zéro une série que tu n'as pas chronométrée."), grid, result, mean);
    return box;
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
      const count = setsOf(item);
      if (count > 1) {
        const mean = el("input");
        Object.assign(mean, { type: "hidden", name: "seconds", value: actual.seconds ? clock(actual.seconds) : "" });
        fields.push(buildSetTimes(count, mean, previous?.setSeconds ?? []));
      } else {
        fields.push(field("Temps réalisé", textInput("seconds", "Ex. 1:05", actual.seconds ? clock(actual.seconds) : "")));
      }
    }
    return fields;
  }

  // Temps des stations d'un tour hybride ou d'une simulation.
  function buildStations(stations) {
    const box = el("fieldset", "session-tracker-stations");
    box.append(
      el("legend", "", "Temps de tes stations (facultatif)"),
      el("p", "field-hint", "Note le temps que tu as fait. S'il est loin du temps prévu, les prochaines séances s'alignent dessus."),
    );
    const grid = el("div", "session-tracker-measures-grid");
    stations.forEach((item, index) => {
      const seconds = item.recorded?.actual.seconds;
      grid.append(field(item.label, textInput(`station-${index}`, "Ex. 2:10", seconds ? clock(seconds) : "")));
    });
    box.append(grid);
    return box;
  }

  // Explique un temps de station ajusté d'après les séances (à partir de 5 %).
  function timeNote(factor) {
    if (Math.abs(factor - 1) < 0.05) return "";
    return factor < 1 ? "Temps visé raccourci : tu es plus rapide que prévu." : "Temps visé allongé : tu as été plus lent que prévu.";
  }

  // Effort ressenti sur 10, demandé après la séance et jamais rempli d'avance.
  // Il est indépendant de la réussite : il règle la progression des charges et
  // des allures, et nourrit le bilan de la semaine (js/program-coach.js).
  const EFFORT_LABELS = Object.freeze(["", "très facile", "facile", "facile", "modéré", "modéré", "difficile", "difficile", "très difficile", "très difficile", "effort maximal"]);
  // Ancien ressenti, encore affiché sur les séances qui l'ont.
  const FEEL_LABELS = Object.freeze({
    facile: "Facile",
    prevu: "Comme prévu",
    dur: "Dur",
    "trop-dur": "Trop dur",
  });
  function buildFeel(saved) {
    const box = el("div", "session-tracker-feel");
    const effort = el("fieldset", "session-tracker-effort");
    effort.append(
      el("legend", "", "Ton effort, de 1 à 10"),
      el("p", "field-hint", "1 : très facile. 10 : j'ai donné tout ce que je pouvais. Une séance réussie peut valoir 10."),
    );
    if (saved?.feel && !saved.rpe) effort.append(el("p", "field-hint", `Ressenti noté à l'époque : ${FEEL_LABELS[saved.feel].toLowerCase()}.`));
    uid += 1;
    const group = `session-tracker-effort-${uid}`;
    const scale = el("div", "session-tracker-scale");
    const meaning = el("p", "session-tracker-effort-text", saved?.rpe ? `${saved.rpe} sur 10 : ${EFFORT_LABELS[saved.rpe]}` : "Pas encore noté");
    EFFORT_LABELS.slice(1).forEach((text, index) => {
      const value = index + 1;
      const radio = document.createElement("input");
      radio.type = "radio";
      radio.name = group;
      radio.value = String(value);
      radio.dataset.rpe = "";
      radio.checked = saved?.rpe === value;
      radio.setAttribute("aria-label", `${value} sur 10, ${text}`);
      const label = el("label", "session-tracker-scale-option");
      label.append(radio, el("span", "", String(value)));
      scale.append(label);
    });
    scale.addEventListener("change", (event) => {
      meaning.textContent = `${event.target.value} sur 10 : ${EFFORT_LABELS[Number(event.target.value)]}`;
    });
    effort.append(scale, meaning);
    box.append(effort);
    const pain = document.createElement("input");
    pain.type = "checkbox";
    pain.dataset.pain = "";
    pain.checked = saved?.pain === true;
    const painLabel = el("label", "session-tracker-unit-option session-tracker-pain");
    painLabel.append(pain, document.createTextNode(" J'ai eu une douleur"));
    box.append(painLabel);
    return box;
  }

  // Données facultatives : jour, durée, fréquence cardiaque et, pour la course,
  // distance et zones. Un membre sans montre n'a rien à remplir.
  const ZONES = [1, 2, 3, 4, 5];
  const hoursClock = (total) => `${Math.floor(total / 3600)}:${String(Math.floor((total % 3600) / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
  const parseDuration = (text) => text.split(":").reduce((sum, part) => sum * 60 + Number(part), 0);
  function durationInput(name, seconds) {
    const input = textInput(name, "", seconds ? hoursClock(seconds) : "");
    input.dataset.duration = "hms";
    delete input.dataset.durationParts;
    return input;
  }
  function buildMeasures({ known, isRun, askDate }) {
    const box = el("details", "session-tracker-measures");
    box.append(el("summary", "", `${askDate ? "Date, durée" : "Durée"}${isRun ? ", distance" : ""} et fréquence cardiaque (facultatif)`));
    const grid = el("div", "session-tracker-measures-grid");
    if (askDate) {
      const date = document.createElement("input");
      date.type = "date";
      date.name = "performedOn";
      date.max = localToday();
      date.value = date.max;
      grid.append(field("Séance faite le", date));
    }
    grid.append(field("Durée réelle", durationInput("duration", known.seconds)));
    if (isRun) grid.append(field("Distance totale", numberInput("distance", { min: 0.1, max: 200, step: 0.01, value: known.distance }), "km"));
    grid.append(
      field("Fréquence cardiaque moyenne", numberInput("hrAvg", { min: 30, max: 240, step: 1, value: known.hrAvg }), "bpm"),
      field("Fréquence cardiaque maximale", numberInput("hrMax", { min: 30, max: 240, step: 1, value: known.hrMax }), "bpm"),
    );
    const source = el("select", "sbd-level-select");
    source.name = "source";
    source.id = `session-tracker-field-${(uid += 1)}`;
    const sourceField = el("label", "performance-field session-tracker-field", "Ces valeurs sont");
    sourceField.htmlFor = source.id;
    sourceField.append(source);
    source.append(new Option("À préciser", ""), new Option("Mesurées (montre, capteur)", "mesure"), new Option("Estimées", "estimation"));
    source.value = known.source ?? "";
    grid.append(sourceField);
    box.append(grid);
    if (isRun) {
      const zones = el("fieldset", "session-tracker-zones");
      zones.append(el("legend", "", "Temps par zone cardiaque, en minutes (si ta montre le donne)"));
      ZONES.forEach((zone) =>
        zones.append(field(`Zone ${zone}`, numberInput(`zone${zone}`, { min: 0, max: 1440, step: 1, value: known.zones ? Math.round(known.zones[zone - 1] / 60) : "" }), "min")),
      );
      box.append(zones);
    }
    return box;
  }
  // Fichier de la montre (js/run-file.js) : remplit les données facultatives et
  // compare la course à la séance prévue. L'analyse n'est qu'affichée ; le
  // journal garde les mêmes données qu'une saisie à la main.
  function buildRunFile({ item, saved, onRun }) {
    const box = el("div", "session-tracker-file");
    const input = document.createElement("input");
    // Sans « accept » : un téléphone grise les .fit, qu'il ne connaît pas.
    input.type = "file";
    input.name = "runFile";
    const status = el("p", "dashboard-status");
    const report = el("div", "session-tracker-report");
    const recent = el("div", "session-tracker-runs");
    recent.hidden = true;
    box.append(
      recent,
      field("Fichier de ta montre (facultatif)", input),
      el("p", "field-hint", "Le .zip de Garmin Connect (« Exporter l'original ») ou le .fit. Il est lu sur ton appareil et n'est ni envoyé ni gardé."),
      status,
      report,
    );
    // Dernière lecture demandée : une plus ancienne, arrivée après, est ignorée.
    let latest = 0;
    async function load(getFile) {
      const mine = (latest += 1);
      report.replaceChildren();
      delete status.dataset.state;
      status.textContent = "Lecture de la course…";
      try {
        const run = await window.LuxaRunFile.read(await getFile());
        if (mine !== latest) return;
        const result = item?.target.speed ? window.LuxaRunFile.compare(run, item) : null;
        onRun(run, result);
        report.append(runReport(run, result ? item : null, saved));
        status.textContent = "Course lue : les données facultatives sont remplies. Vérifie-les, réponds à la séance, puis enregistre.";
        status.dataset.state = "success";
        announce(status.textContent);
      } catch (error) {
        if (mine !== latest) return;
        if (!error.readable) console.warn("Fichier de course illisible.", error);
        status.textContent = error.readable ? error.message : "Impossible de lire ce fichier.";
        status.dataset.state = "error";
        announce(status.textContent);
      }
    }
    input.addEventListener("change", () => {
      const file = input.files[0];
      if (file) load(() => file);
    });
    // Courses arrivées toutes seules de la montre (propriétaire seulement).
    const Garmin = window.LuxaGarminRuns;
    Garmin?.list().then(
      (runs) => {
        if (!runs?.length) return;
        recent.append(el("p", "session-tracker-runs-title", "Tes dernières courses Garmin"));
        runs.slice(0, 3).forEach((run) => {
          const button = el("button", "btn btn-outline", Garmin.label(run));
          button.type = "button";
          button.addEventListener("click", () => {
            input.value = "";
            load(() => Garmin.file(run.id));
          });
          recent.append(button);
        });
        recent.hidden = false;
      },
      (error) => {
        recent.append(el("p", "field-hint", error.readable ? error.message : "Impossible de lire tes courses Garmin."));
        recent.hidden = false;
      },
    );
    return box;
  }

  const localISO = (date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
  const longClock = (seconds) => (seconds < 3600 ? clock(seconds) : hoursClock(Math.round(seconds)));
  const paceText = (seconds) => `${clock(seconds)}/km`;

  // Écart avec l'allure prévue. À moins de 3 s/km, elle est tenue.
  function paceGap(pace, target) {
    const gap = Math.round(pace) - Math.round(target);
    return Math.abs(gap) < 3 ? "allure tenue" : `${Math.abs(gap)} s/km plus ${gap > 0 ? "lent" : "rapide"} que prévu`;
  }

  function comparisonText(run, result) {
    const planned = paceText(result.target);
    if (result.kind === "steady") {
      const distance = result.planned ? ` Distance : ${decimal(run.distance, 2)} km pour ${decimal(result.planned, 2)} km prévus.` : "";
      return `Allure moyenne : ${paceText(result.pace)} pour ${planned} prévue (${paceGap(result.pace, result.target)}).${distance}`;
    }
    if (result.kind === "race") {
      const name = `${decimal(result.km, 1)} km`;
      return result.pace
        ? `Tes ${name} les plus rapides d'affilée : ${longClock(result.seconds)}, soit ${paceText(result.pace)} pour ${planned} visée (${paceGap(result.pace, result.target)}).`
        : `Cette course est plus courte que les ${name} prévus : le chrono ne peut pas être comparé.`;
    }
    return `Allure prévue de ${planned} : tenue ou dépassée sur ${decimal(result.km)} km. L'allure moyenne ne se compare pas, car elle compte l'échauffement et les récupérations.`;
  }

  // Parties rapides trouvées dans la course, puis conseils pour la prochaine fois.
  function runAdvice({ parts, tips }) {
    const nodes = [];
    if (parts.length) nodes.push(el("p", "", `${parts.length > 1 ? `${parts.length} parties rapides trouvées` : "Partie rapide trouvée"} : ${parts.map(({ km, pace }) => `${decimal(km, 2)} km à ${paceText(pace)}`).join(", ")}.`));
    if (!tips.length) return nodes;
    const list = el("ul", "coach-box-list");
    list.append(...tips.map((tip) => el("li", "", tip)));
    nodes.push(el("p", "session-tracker-runs-title", "Conseils pour la prochaine fois"), list, el("p", "field-hint", "En côte, par vent fort ou par forte chaleur, l'allure trompe : fie-toi d'abord à ton effort."));
    return nodes;
  }

  // `item` : exercice de course prévu, avec sa vitesse ; null sans séance prévue.
  function runReport(run, item = null, saved = null) {
    const result = item ? window.LuxaRunFile.compare(run, item) : null;
    const day = (date) => new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long", year: "numeric" }).format(date);
    const pulse = run.hrAvg ? ` · ${run.hrAvg} bpm en moyenne${run.hrMax ? `, ${run.hrMax} au maximum` : ""}` : "";
    const nodes = [
      el("p", "coach-box-title", `Course du ${day(run.date)}`),
      el("p", "coach-box-facts", `${decimal(run.distance, 2)} km · ${longClock(run.seconds)} · ${paceText(run.seconds / run.distance)}${pulse}`),
    ];
    if (saved && Log.isPerformed(saved) && localISO(new Date(saved.date)) !== localISO(run.date))
      nodes.push(el("p", "", `Attention : cette séance est enregistrée au ${day(new Date(saved.date))}. Vérifie que c'est la bonne course.`));
    if (result) nodes.push(el("p", "", comparisonText(run, result)));
    const pulseReview = window.LuxaHeartRate?.review(run, result?.kind === "steady");
    if (pulseReview?.text) nodes.push(el("p", "", pulseReview.text));
    if (run.zones) {
      const total = run.zones.reduce((sum, seconds) => sum + seconds, 0);
      const share = run.zones.map((seconds) => Math.round((seconds / total) * 100));
      nodes.push(el("p", "", `Zones cardiaques de ta montre : ${share.map((value, index) => `Z${index + 1} ${value} %`).join(", ")}.`));
    }
    if (run.paused >= 10) nodes.push(el("p", "", `Pauses non comptées dans la durée : ${clock(run.paused)}.`));
    if (item) nodes.push(...runAdvice(window.LuxaRunFile.advise(run, item, pulseReview?.calm ?? null)));
    if (run.laps.length > 1) {
      const details = el("details", "progress-chart-values");
      details.append(el("summary", "", "Voir tour par tour"));
      const table = el("table");
      table.setAttribute("aria-label", "Course tour par tour");
      const row = (tag, texts) => {
        const line = el("tr");
        texts.forEach((text) => {
          const cell = el(tag, "", text);
          if (tag === "th") cell.scope = "col";
          line.append(cell);
        });
        return line;
      };
      const head = el("thead");
      head.append(row("th", ["Tour", "km", "min/km", "bpm"]));
      const body = el("tbody");
      run.laps.forEach(({ km, seconds, hr }, index) => body.append(row("td", [String(index + 1), decimal(km, 2), clock(seconds / km), hr ? String(hr) : "—"])));
      table.append(head, body);
      details.append(table);
      nodes.push(details);
    }
    const card = el("div", "coach-box");
    card.append(...nodes);
    return card;
  }

  // Lit ces données : { measures, on }, ou { error, name } (champ à corriger).
  function readMeasures(box, known = {}) {
    const inputOf = (name) => box.querySelector(`[name="${name}"]`);
    const value = (name) => inputOf(name)?.value.trim() ?? "";
    const on = value("performedOn");
    if (on > localToday()) return { error: "La date de la séance ne peut pas être dans le futur.", name: "performedOn" };
    const measures = {};
    if (value("duration")) measures.seconds = parseDuration(value("duration"));
    const pulse = "La fréquence cardiaque doit être comprise entre 30 et 240 bpm.";
    for (const [name, min, max, error] of [
      ["distance", 0.1, 200, "La distance doit être comprise entre 0,1 et 200 km."],
      ["hrAvg", 30, 240, pulse],
      ["hrMax", 30, 240, pulse],
    ]) {
      const input = inputOf(name);
      if (!input || (value(name) === "" && !input.validity.badInput)) continue;
      const number = Number(value(name));
      if (input.validity.badInput || !(number >= min && number <= max) || (name !== "distance" && !Number.isInteger(number))) return { error, name };
      measures[name] = number;
    }
    if (measures.hrAvg > measures.hrMax) return { error: "La fréquence moyenne ne peut pas dépasser la fréquence maximale.", name: "hrAvg" };
    if (measures.seconds && measures.distance) {
      const pace = measures.seconds / measures.distance;
      if (pace < 120 || pace > 1800) return { error: "Durée et distance ne vont pas ensemble : l'allure doit être comprise entre 2:00 et 30:00 par km.", name: "distance" };
    }
    // Zones : les secondes déjà connues sont gardées si la minute n'a pas changé.
    const zones = ZONES.map((zone) => {
      const minutes = Number(value(`zone${zone}`)) || 0;
      const before = known.zones?.[zone - 1] ?? 0;
      return Math.round(before / 60) === minutes ? before : Math.round(minutes * 60);
    });
    if (zones.some((zone) => zone < 0 || zone > 86400)) return { error: "Le temps par zone n'est pas valide.", name: "zone1" };
    if (zones.some(Boolean)) {
      if (measures.seconds && zones.reduce((sum, zone) => sum + zone, 0) > measures.seconds + 150) return { error: "Le temps total des zones dépasse la durée de la séance.", name: "zone1" };
      measures.zones = zones;
    }
    const source = value("source");
    if (!source && (measures.distance || measures.hrAvg || measures.hrMax || measures.zones)) return { error: "Précise si ces valeurs sont mesurées ou estimées.", name: "source" };
    if (source) measures.source = source;
    return { measures, on };
  }
  function measuresText({ seconds, distance, hrAvg, source } = {}) {
    const parts = [];
    if (distance) parts.push(`${decimal(distance, 2)} km`);
    if (seconds) parts.push(seconds < 3600 ? `${Math.round(seconds / 60)} min` : `${Math.floor(seconds / 3600)} h ${String(Math.floor((seconds % 3600) / 60)).padStart(2, "0")}`);
    if (distance && seconds) parts.push(`${clock(seconds / distance)}/km`);
    if (hrAvg) parts.push(`${hrAvg} bpm`);
    return parts.length ? ` · ${parts.join(", ")}${source === "estimation" ? " (estimation)" : ""}` : "";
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
    const goals = Log.goalsOf(saved);
    const total = goals.length;
    const done = goals.filter((item) => item.done).length;
    const date = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short" }).format(new Date(saved.date));
    const effort = saved.rpe ? ` · effort ${saved.rpe}/10` : saved.feel ? ` · ressenti : ${FEEL_LABELS[saved.feel].toLowerCase()}` : "";
    const feel = `${measuresText(saved.measures)}${effort}${saved.pain ? " · douleur signalée" : ""}`;
    return `${Log.isPerformed(saved) ? "Validée" : "Notée"} le ${date} · ${done}/${total} objectif${total > 1 ? "s" : ""} atteint${done > 1 ? "s" : ""}${feel}`;
  }

  // Crée le bloc de validation d'une séance.
  //   config.program, config.plan, config.week, config.day : identité de la séance
  //   config.title : nom affiché dans le journal
  //   config.items : [{ key, label, kind, target, speedLabel?, logLoad? }]
  //     logLoad : la charge est demandée même si l'objectif est atteint (Physique)
  //     optional : temps d'une station d'un tour, enregistré seulement s'il est rempli
  //   config.steps, config.intro (facultatifs) : déroulé du mode séance
  //     (js/session-mode.js), [{ name, dose, detail, rest, note, item }]
  //   config.feel : false pour ne demander ni effort ni données (Mentalité)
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
      ? Log.goalsOf(saved).map((entry) => {
          const current = planned.find((item) => item.key === entry.key);
          return {
            key: entry.key,
            label: entry.label,
            kind: entry.kind,
            target: entry.target,
            speedLabel: current?.speedLabel,
            logLoad: current ? current.logLoad : entry.done && entry.actual.load > 0,
            recorded: entry,
          };
        })
      : planned.filter((item) => !item.optional);
    // Stations d'un tour hybride ou d'une simulation : temps facultatifs, à
    // part des exercices. Celles qui ont un temps noté viennent du journal.
    const timedStations = saved ? saved.items.filter((entry) => !Log.goalsOf(saved).includes(entry)) : [];
    const stations = [
      ...planned.filter((item) => item.optional && !timedStations.some((entry) => entry.key === item.key)),
      ...timedStations.map((entry) => ({ ...entry, recorded: entry })),
    ];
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
      VERDICT_LABELS[verdictOf(session)] ?? (Log.goalsOf(session).every((item) => item.done) ? texts.full : texts.partial);

    const details = el("details", `session-tracker${saved ? " is-logged" : ""}${savedVerdict === ABSENT ? " is-absent" : ""}`);
    const summary = el("summary", "session-tracker-summary");
    const stateOf = () => {
      if (saved) return `${outcomeOf(saved)} · ${summaryText(saved)}`;
      const started = Log.startedAt(program, plan, week, day);
      return started ? `Commencée le ${new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short" }).format(new Date(started))} · à terminer` : "Non validée";
    };
    summary.append(
      el("span", "session-tracker-title", saved ? texts.edit : texts.open),
      el("span", `session-tracker-state${saved ? ` is-${savedVerdict ?? (Log.goalsOf(saved).every((item) => item.done) ? "reussie" : "terminee")}` : ""}`, stateOf()),
    );
    details.append(summary);
    details.dataset.sessionId = id;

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
      launch.addEventListener("click", () => {
        Log.markStarted(program, plan, week, day);
        Mode.open({
          id,
          title,
          intro: config.intro,
          steps,
          buildForm: (results, onSaved, startedAt) => buildForm({ results, onSaved, startedAt }),
          onClose: () => {
            label();
            summary.querySelector(".session-tracker-state").textContent = stateOf();
          },
        });
      });
    }

    // `draft` : résultats du mode séance ({ results, onSaved, startedAt }), absent quand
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
        // affichée (elle fait monter les suivantes). Le temps d'une station se
        // note aussi, au choix : il règle les suivants. Non fait : rien à indiquer.
        const sync = () => {
          const value = answer();
          const heavier = Number(actual.querySelector('[name="load"]')?.value) > item.target.load;
          actual.hidden = !fields.length || !(value === "missed" || (value === "done" && (item.kind === "run" || item.kind === "time" || item.logLoad || heavier)));
          if (item.kind === "strength") fields[0].hidden = value === "done";
          if (value) group.removeAttribute("aria-invalid");
        };
        group.addEventListener("change", () => {
          sync();
          syncExtras();
          status.textContent = "";
        });
        sync();
        list.append(li);
        return { item, answer, radios, group, sync, actual, played };
      });
      form.append(list);
      const stationsBox = stations.length ? buildStations(stations) : null;
      if (stationsBox) form.append(stationsBox);
      // Répond à la place du membre, sans enregistrer : il peut encore corriger.
      all.addEventListener("click", () => {
        rows.forEach(({ radios, sync }) => {
          radios[0].checked = true;
          sync();
        });
        syncExtras();
        status.textContent = "Tout est marqué réussi. Corrige si besoin, puis enregistre.";
        delete status.dataset.state;
      });
      const feelBox = config.feel === false ? null : buildFeel(saved);
      // Durée proposée : le temps passé en mode séance, s'il est plausible.
      const elapsed = draft?.startedAt ? Math.round((Date.now() - new Date(draft.startedAt)) / 1000) : 0;
      const known = saved?.measures ?? (elapsed >= 300 && elapsed <= 4 * 3600 ? { seconds: Math.round(elapsed / 60) * 60 } : {});
      const isRun = program === "running" || items.some((item) => item.kind === "run");
      const measuresBox = feelBox && buildMeasures({ known, isRun, askDate: !saved || !Log.isPerformed(saved) });
      // Données exactes de la montre : les champs de zones sont en minutes.
      let imported = null;
      const runItem = items.find((item) => item.kind === "run");
      const fileBox = measuresBox && isRun && window.LuxaRunFile ? buildRunFile({ item: runItem, saved, onRun: fillFromRun }) : null;
      if (feelBox) form.append(feelBox, ...[fileBox].filter(Boolean), measuresBox);
      function fillFromRun(run, result) {
        imported = run;
        const set = (name, value) => {
          const input = measuresBox.querySelector(`[name="${name}"]`);
          if (input) input.value = value ?? "";
        };
        set("performedOn", localISO(run.date));
        set("duration", hoursClock(run.seconds));
        set("distance", run.distance);
        set("hrAvg", run.hrAvg);
        set("hrMax", run.hrMax);
        ZONES.forEach((zone) => set(`zone${zone}`, run.zones && Math.round(run.zones[zone - 1] / 60)));
        set("source", "mesure");
        // Allure réalisée, seulement si le fichier la donne vraiment. La
        // réponse (atteint ou non) reste au membre.
        const actual = result?.pace ? rows.find((row) => row.item === runItem)?.actual : null;
        if (!actual) return;
        actual.querySelector('[name="pace"]').value = clock(result.pace);
        actual.querySelector('[name="speed"]').value = (3600 / result.pace).toFixed(1);
      }
      // Rien n'a été fait : ni effort ni données à noter.
      function syncExtras() {
        if (!feelBox) return;
        const absent = rows.every(({ answer }) => answer() === "skipped");
        feelBox.querySelector(".session-tracker-effort").hidden = absent;
        measuresBox.hidden = absent;
        if (fileBox) fileBox.hidden = absent;
        if (stationsBox) stationsBox.hidden = absent;
      }
      syncExtras();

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
        for (const { item, answer, actual, played } of rows) {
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
          if (item.kind === "time") {
            const seconds = parseClock(value("seconds"));
            if (!seconds && !entry.done) {
              const times = actual.querySelector('[name="set-seconds"]');
              status.textContent = `${item.label} : ${times ? "indique le temps d'au moins une série" : "indique ton temps au format min:s (ex. 1:05)"}.`;
              status.dataset.state = "error";
              (times ?? actual.querySelector('[name="seconds"]'))?.focus();
              return;
            }
            if (seconds) entry.actual.seconds = seconds;
            const times = [...actual.querySelectorAll('[name="set-seconds"]')].map((input) => parseClock(input.value) || 0);
            if (seconds && times.some(Boolean)) entry.setSeconds = times;
          }
          // Détail par série : celui du mode séance ou du journal, tant que le
          // résultat n'a pas été corrigé.
          const detailed = played ?? item.recorded;
          if (detailed?.setReps && detailed.done === entry.done && detailed.actual.reps === entry.actual.reps) entry.setReps = detailed.setReps;
          results.push(entry);
        }
        if (stationsBox && Log.isPerformed({ items: results })) {
          stations.forEach(({ key, label, kind, target }, index) => {
            const seconds = parseClock(stationsBox.querySelector(`[name="station-${index}"]`).value.trim());
            if (seconds) results.push({ key, label, kind, done: seconds <= target.seconds, target, actual: { seconds } });
          });
        }
        // Une correction garde la date et le titre de la séance ; `rev` indique
        // à la synchronisation la version la plus récente. Une séance non
        // effectuée puis faite est datée du jour.
        const performed = Log.isPerformed({ items: results });
        const keepsDate = saved && (Log.isPerformed(saved) || !performed);
        const extras = performed && measuresBox ? readMeasures(measuresBox, imported ?? saved?.measures) : {};
        if (extras.error) {
          measuresBox.open = true;
          status.textContent = extras.error;
          status.dataset.state = "error";
          measuresBox.querySelector(`[name="${extras.name}"]`)?.focus();
          return;
        }
        // Séance faite un autre jour : datée de ce jour, à midi.
        const isPast = Boolean(extras.on) && extras.on !== localToday();
        const rpe = performed ? Number(feelBox?.querySelector("[data-rpe]:checked")?.value) : 0;
        try {
          pendingFocus = id;
          Log.record({
            program,
            plan,
            week,
            day,
            title: saved?.title ?? title,
            ...(keepsDate ? { date: saved.date, rev: (saved.rev ?? 0) + 1 } : isPast ? { date: new Date(`${extras.on}T12:00:00`).toISOString() } : {}),
            items: results,
            feel: saved?.feel,
            ...(rpe ? { rpe } : {}),
            measures: extras.measures,
            startedAt: saved?.startedAt ?? draft?.startedAt,
            pain: feelBox?.querySelector("[data-pain]")?.checked === true,
          });
          Mode?.discard(id);
          draft?.onSaved();
          const goals = Log.goalsOf({ items: results });
          const done = goals.filter((entry) => entry.done).length;
          announce(
            !performed ? `${title} : non effectuée. Elle reste dans ton historique, le programme ne change pas.` : `${outcomeOf({ items: results })} : ${title} enregistrée : ${done} objectif${done > 1 ? "s" : ""} atteint${done > 1 ? "s" : ""} sur ${goals.length}. ${texts.saved}`,
          );
        } catch (error) {
          pendingFocus = null;
          console.warn("Séance non enregistrée.", error);
          status.textContent = error.outdated ? error.message : "Impossible d'enregistrer la séance dans ce navigateur.";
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
    const records = saved ? buildRecords(saved) : null;
    // Plage cardio : seulement si le membre a choisi de la suivre.
    const pulse = saved ? null : window.LuxaHeartRate?.advice(planned);
    const cardio = pulse ? el("p", "session-tracker-cardio", pulse) : null;
    if (launch || records || cardio) {
      const block = document.createDocumentFragment();
      block.append(...[cardio, launch, details, records].filter(Boolean));
      return block;
    }
    return details;
  }

  // Record dépassé pendant la séance : le membre accepte ou refuse. Rien n'est
  // enregistré sans réponse, et la question reste affichée jusque-là.
  function buildRecords(saved) {
    const Records = window.LuxaSessionRecords;
    const proposals = Records?.proposals(saved) ?? [];
    if (!proposals.length) return null;
    const wrap = el("div", "session-records");
    proposals.forEach((proposal) => {
      const { key, label, value, known, timed } = proposal;
      const show = (amount) => (timed ? (amount < 3600 ? clock(amount) : hoursClock(amount)) : `${decimal(amount)} kg`);
      const box = el("div", "coach-box session-record");
      uid += 1;
      const title = el("p", "coach-box-title", "Enregistrer ce nouveau record ?");
      title.id = `session-record-${uid}`;
      box.setAttribute("role", "group");
      box.setAttribute("aria-labelledby", title.id);
      const day = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long", year: "numeric" }).format(new Date(saved.date));
      const line = el("p", "", `${label} : ${show(known)} → `);
      line.append(el("strong", "", show(value)), `, le ${day}.`);
      box.append(title, line);
      const time = timed ? durationInput("recordTime", value) : null;
      if (time) {
        box.append(el("p", "field-hint", "Ce chrono est calculé d'après ta séance : corrige-le si ta montre ou l'épreuve en donne un autre."), field("Chrono exact", time));
      }
      const status = el("p", "dashboard-status");
      status.setAttribute("role", "status");
      // Le programme vient d'être recalculé : le focus revient sur la séance.
      const finish = (message) => {
        announce(message);
        document.querySelector(`[data-session-id="${CSS.escape(saved.id)}"] > summary`)?.focus();
      };
      const accept = el("button", "btn btn-primary", "Enregistrer");
      accept.type = "button";
      accept.addEventListener("click", () => {
        const amount = time ? parseDuration(time.value) : value;
        if (!amount || !Records.accept(saved, key, amount)) {
          status.textContent = `Ce résultat ne dépasse pas ton record actuel (${show(window.luxaFitPerformance.getAmount(key))}).`;
          status.dataset.state = "error";
          return;
        }
        finish(`Nouveau record enregistré : ${label}, ${show(amount)}. Le programme repart de ce niveau.`);
      });
      const refuse = el("button", "btn btn-outline", `Non, garder ${show(known)}`);
      refuse.type = "button";
      refuse.addEventListener("click", () => {
        Records.decline(saved, proposal);
        finish(`${label} : record gardé à ${show(known)}.`);
      });
      const actions = el("div", "session-tracker-actions");
      actions.append(accept, refuse);
      box.append(actions, status);
      wrap.append(box);
    });
    return wrap;
  }

  // Texte court décrivant l'adaptation d'un exercice de force.
  function strengthNote(adjustment) {
    if (!adjustment || !adjustment.last) return "";
    const { last, failStreak } = adjustment;
    if (failStreak >= 2) return "Objectif manqué 2 fois de suite : charge réduite pour repartir sur une base solide.";
    if (last.done && last.pain) return "Douleur signalée à la dernière séance : charge maintenue.";
    if (last.done && last.rpe >= 9) return `Dernière séance à ${last.rpe}/10 d'effort : charge maintenue.`;
    if (last.done && Log.effortLevel(last) === 4) return "Dernière séance trop dure : charge légèrement réduite.";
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
      // Le numéro affiché dans le titre : la semaine 2 commence au jour 8.
      const number = /^Jour (\d+)/.exec(title?.textContent.trim() ?? "")?.[1] ?? index + 1;
      day.dataset.carouselShort = `J${number}`;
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

  window.LuxaSessionTracker = Object.freeze({ create, strengthNote, timeNote, announce, carousel, dateLine, records: buildRecords, runReport });
})();
