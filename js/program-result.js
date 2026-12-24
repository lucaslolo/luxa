// Dernier jour d'un programme daté : le test (Force, Course) ou la course
// (HYROX). Le membre écrit son résultat ici, puis lit le bilan de tout son
// programme. Le résultat vit dans le journal (js/training-log.js), dans la
// séance du test elle-même : rien n'est noté deux fois. Le HYROX à une séance
// par jour n'a pas de séance le jour de la course : son résultat est rangé à
// part (LuxaTrainingLog.RACE_DAY), jamais compté parmi les séances prévues.
// Chargé aussi par historique.html, pour le bilan des programmes passés.
(() => {
  const Log = window.LuxaTrainingLog;
  const Stations = window.LuxaHyroxStations;
  if (!Log || !Stations) throw new Error("Le résultat final nécessite js/training-log.js et js/hyrox-stations.js.");

  const PROGRAMS = ["sbd", "running", "hyrox", "hybrid"];
  const LIFTS = { squat: "Squat", bench: "Développé couché", deadlift: "Soulevé de terre" };
  // Distances officielles : le plan écrit 21,1 et 42,2 km.
  const RUNS = [
    { key: "fiveKm", km: 5, name: "5 km" },
    { key: "tenKm", km: 10, name: "10 km" },
    { key: "halfMarathon", km: 21.0975, name: "Semi-marathon" },
    { key: "marathon", km: 42.195, name: "Marathon" },
  ];
  // Course HYROX : un kilomètre, puis une station, huit fois.
  const SPLITS = Stations.KEYS.flatMap((key, index) => [
    { id: `run${index + 1}`, name: `Course ${index + 1}`, run: true },
    { id: key, name: Stations.STATIONS[key], run: false },
  ]);

  const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  };
  const pad = (value) => String(value).padStart(2, "0");
  function clock(value) {
    const total = Math.round(value);
    const hours = Math.floor(total / 3600);
    const minutes = Math.floor((total % 3600) / 60);
    return hours ? `${hours}:${pad(minutes)}:${pad(total % 60)}` : `${minutes}:${pad(total % 60)}`;
  }
  const parse = (text) => text.split(":").reduce((sum, part) => sum * 60 + (Number(part) || 0), 0);
  const number = (value) => new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 1 }).format(value);
  const localISO = (date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  const today = () => localISO(new Date());
  const longDate = (iso) => new Date(`${iso}T00:00:00`).toLocaleDateString("fr-FR", { day: "numeric", month: "long" }).replace(/^1 /, "1er ");
  const sumOf = (list) => list.reduce((sum, split) => sum + split.seconds, 0);

  // ---- Lecture du résultat ------------------------------------------------------
  const isRace = (item) => item.key === "hyrox-race" || item.key === "hybrid-race";
  const liftOf = (item) => item.key.replace("-variante", "");
  const runOf = (race) => RUNS.find(({ km }) => Math.abs(km - race) < 0.5) ?? { key: null, km: race, name: `${number(race)} km` };
  // Barre réellement réussie (kg), 0 sinon.
  function liftedLoad(item) {
    const reps = item.done ? item.target.reps : item.actual.reps;
    return reps >= 1 ? (item.actual.load ?? item.target.load ?? 0) : 0;
  }
  function runSeconds(item) {
    const speed = item.actual.speed ?? (item.done ? item.target.speed : 0);
    return speed ? (runOf(item.target.race).km / speed) * 3600 : 0;
  }

  // Résultats du test ou de la course parmi les séances d'un programme :
  // [{ kind: "lift" | "run" | "race", key (record), name, value, goal, session }]
  function resultsOf(program, sessions, lastWeek) {
    const found = [];
    sessions.filter(Log.isPerformed).forEach((session) =>
      session.items.forEach((item) => {
        if (isRace(item) && session.measures?.seconds) {
          found.push({ kind: "race", key: "hyrox", name: "HYROX", value: session.measures.seconds, goal: item.target.seconds ?? null, session });
        } else if (item.kind === "run" && item.target.race && runSeconds(item)) {
          const { key, name, km } = runOf(item.target.race);
          found.push({ kind: "run", key, name, value: runSeconds(item), goal: item.target.speed ? (km / item.target.speed) * 3600 : null, session });
        } else if (program === "sbd" && session.week === lastWeek && item.kind === "strength" && item.target.sets === 1 && LIFTS[liftOf(item)] && liftedLoad(item)) {
          const isVariant = item.key !== liftOf(item);
          found.push({ kind: "lift", key: isVariant ? null : item.key, name: isVariant ? item.label.split(" · ")[0] : LIFTS[item.key], value: liftedLoad(item), goal: item.target.load ?? null, session });
        }
      }),
    );
    return found;
  }

  // Record connu au départ du programme : le dernier d'avant, sinon la valeur
  // remplacée par le premier record battu depuis, sinon le record actuel (page
  // du programme). null si rien n'est connu.
  function startValue(key, since) {
    if (!key) return null;
    const entries = Log.records(key);
    const before = entries.filter((entry) => entry.on <= since && entry.value).at(-1);
    return before?.value ?? entries.find((entry) => entry.on > since && entry.previous)?.previous ?? window.luxaFitPerformance?.getAmount(key) ?? null;
  }

  // Temps de la course, dans l'ordre : [{ id, name, run, seconds, goal, training }]
  // training : dernier temps noté à l'entraînement pendant ce programme.
  function raceSplits(session, since) {
    return SPLITS.flatMap(({ id, name, run }) => {
      const item = session.items.find((entry) => entry.key === `race-${id}`);
      if (!item?.actual.seconds) return [];
      const known = run ? [] : Stations.points(id).filter((point) => !point.race && localISO(new Date(point.date)) >= since && point.date <= session.date);
      return [{ id, name, run, seconds: item.actual.seconds, goal: item.target.seconds ?? null, training: known.at(-1) ?? null }];
    });
  }

  // Tout ce que montre le bilan d'un programme daté, actif ou passé :
  //   entry : { program, since, settings, agenda }. null pour un programme sans date.
  function debriefOf(entry) {
    const { program, since, agenda } = entry;
    if (!agenda?.end || !PROGRAMS.includes(program)) return null;
    const sessions = Log.list(program, agenda.plan);
    const final = resultsOf(program, sessions, agenda.counts.length - 1).map((entry) => ({ ...entry, start: startValue(entry.key, since) }));
    const performed = sessions.filter((session) => !Log.isRaceDay(session) && Log.isPerformed(session));
    const goals = performed.flatMap(Log.goalsOf);
    const efforts = performed.map((session) => session.rpe).filter(Boolean);
    const race = final.find((entry) => entry.kind === "race");
    return {
      final,
      done: performed.length,
      planned: window.LuxaProgramLoad.plannedCounts(program, { ...agenda, active: entry, weeks: agenda.counts.length }).reduce((sum, count) => sum + count, 0),
      success: goals.length ? goals.filter((item) => item.done).length / goals.length : null,
      effort: efforts.length ? efforts.reduce((sum, value) => sum + value, 0) / efforts.length : null,
      splits: race ? raceSplits(race.session, since) : [],
    };
  }

  // ---- Phrases du bilan -----------------------------------------------------------
  const isTimed = (entry) => entry.kind !== "lift";
  const show = (entry, value) => (isTimed(entry) ? clock(value) : `${number(value)} kg`);
  // Plus petite différence qui compte : 1 s ou 0,5 kg.
  const stepOf = (entry) => (isTimed(entry) ? 1 : 0.5);
  const rounded = (entry, value) => (isTimed(entry) ? Math.round(value) : value);
  // Avance (positive) ou retard sur une valeur de référence.
  const leadOn = (entry, reference) => (isTimed(entry) ? 1 : -1) * (rounded(entry, reference) - rounded(entry, entry.value));
  const isReached = (entry) => entry.goal === null || leadOn(entry, entry.goal) >= 0;

  function goalText(entry) {
    if (entry.goal === null) return "";
    const lead = leadOn(entry, entry.goal);
    const goal = `Objectif ${show(entry, entry.goal)}`;
    if (lead < 0) return `${goal}\u00a0: il manque ${show(entry, -lead)}.`;
    return lead >= stepOf(entry) ? `${goal} atteint, avec ${show(entry, lead)} ${isTimed(entry) ? "d'avance" : "de plus"}.` : `${goal} atteint.`;
  }
  function startText(entry) {
    if (!entry.start) return "";
    const lead = leadOn(entry, entry.start);
    const before = `Avant ce programme\u00a0: ${show(entry, entry.start)}`;
    if (Math.abs(lead) < stepOf(entry)) return `${before}, le même niveau.`;
    return `${before}, soit ${show(entry, Math.abs(lead))} ${lead > 0 ? "de gagné" : "de perdu"}.`;
  }

  // Points forts et suite, déduits des seuls chiffres du programme.
  function lessons({ final, splits, done, planned, effort }) {
    const good = [];
    const next = [];
    const share = planned ? done / planned : 1;
    if (share >= 0.85) good.push(`Tu as fait ${done} séances sur ${planned}\u00a0: tu as tenu le programme jusqu'au bout.`);
    else if (share < 0.7) next.push(`Tu as fait ${done} séance${done > 1 ? "s" : ""} sur ${planned}\u00a0: choisis un programme avec moins de séances par semaine, que tu pourras tenir jusqu'au bout.`);
    const improved = final.filter((entry) => entry.start && leadOn(entry, entry.start) >= stepOf(entry));
    if (improved.length) good.push(`Tu as progressé\u00a0: ${improved.map((entry) => `${entry.name} de ${show(entry, entry.start)} à ${show(entry, entry.value)}`).join(", ")}.`);

    const lost = (split) => split.seconds - split.goal;
    const gap = (split) => split.seconds / split.goal - 1;
    const stations = splits.filter((split) => !split.run && split.goal).sort((a, b) => gap(a) - gap(b));
    if (stations.length > 1) {
      const [best, worst] = [stations[0], stations.at(-1)];
      if (gap(best) <= 0) good.push(`Ta meilleure station\u00a0: ${best.name}, en ${clock(best.seconds)} pour ${clock(best.goal)} prévus.`);
      if (gap(worst) >= 0.03) next.push(`Station à travailler en premier\u00a0: ${worst.name}, ${clock(worst.seconds)} pour ${clock(worst.goal)} prévus.`);
    }
    const laps = splits.filter((split) => split.run);
    if (laps.length === 8) {
      const drift = (sumOf(laps.slice(4)) - sumOf(laps.slice(0, 4))) / 4;
      if (drift >= 15) next.push(`Tes quatre derniers kilomètres sont ${Math.round(drift)} s plus lents que les quatre premiers\u00a0: pars un peu moins vite et garde tes sorties longues.`);
      else good.push("Ton allure de course est restée régulière du début à la fin.");
      if (stations.length === 8 && laps.every((lap) => lap.goal)) {
        const byRun = laps.reduce((sum, lap) => sum + lost(lap), 0);
        const byStation = stations.reduce((sum, split) => sum + lost(split), 0);
        if (Math.max(byRun, byStation) >= 30) next.push(byRun > byStation ? `La course t'a coûté plus que les stations\u00a0: ${clock(byRun)} de plus que prévu sur les 8 km.` : `Les stations t'ont coûté plus que la course\u00a0: ${clock(byStation)} de plus que prévu.`);
      }
    }
    if (effort >= 8.5) next.push("Ton effort moyen était très élevé\u00a0: prends une à deux semaines faciles avant de repartir.");
    next.push(final.every(isReached) ? "Objectif atteint\u00a0: vise un peu plus haut au prochain programme." : "Pars de ce résultat pour le prochain programme\u00a0: il se calcule sur ton vrai niveau.");
    return { good, next };
  }

  function splitsTable(splits) {
    const table = el("table", "program-debrief-table");
    table.setAttribute("aria-label", "Temps de la course, dans l'ordre");
    const headings = ["Étape", "Course", "Prévu", "Écart", "Entraînement"];
    const head = el("thead");
    const headRow = el("tr");
    headings.forEach((text) => {
      const cell = el("th", "", text);
      cell.scope = "col";
      headRow.append(cell);
    });
    head.append(headRow);
    const body = el("tbody");
    splits.forEach(({ name, seconds, goal, training }) => {
      const gap = goal ? Math.round(seconds - goal) : null;
      const row = el("tr");
      [
        name,
        clock(seconds),
        goal ? clock(goal) : "—",
        gap === null ? "—" : gap === 0 ? "0:00" : `${gap > 0 ? "+" : "−"}${clock(Math.abs(gap))}`,
        training ? `${training.exact ? "" : "≈ "}${clock(training.value)}` : "—",
      ].forEach((text, index) => {
        const cell = el("td", index === 3 && gap ? (gap > 0 ? "is-slower" : "is-faster") : "", text);
        cell.dataset.label = headings[index];
        if (text === "—") cell.dataset.empty = "";
        row.append(cell);
      });
      body.append(row);
    });
    table.append(head, body);
    return table;
  }

  let uid = 0;
  // Bilan affichable. `heading` : niveau de son titre dans la page (3 ou 4).
  function debriefCard(debrief, heading = 3) {
    const { final, splits, done, planned, success, effort } = debrief;
    uid += 1;
    const box = el("section", "coach-box program-debrief");
    const title = el(`h${heading}`, "coach-box-title", "Bilan de ton programme");
    title.id = `program-debrief-${uid}`;
    title.tabIndex = -1;
    box.setAttribute("aria-labelledby", title.id);
    box.append(title);
    if (final.length) {
      const list = el("ul", "program-debrief-results");
      final.forEach((entry) => {
        const item = el("li", isReached(entry) ? "is-reached" : "is-missed");
        item.append(el("span", "program-debrief-name", entry.name), el("strong", "program-debrief-value", show(entry, entry.value)));
        const text = [goalText(entry), startText(entry)].filter(Boolean).join(" ");
        if (text) item.append(el("span", "program-debrief-text", text));
        list.append(item);
      });
      box.append(list);
      const lifts = final.filter((entry) => entry.kind === "lift" && entry.key);
      if (lifts.length === 3) box.append(el("p", "coach-box-facts", `Total des trois mouvements\u00a0: ${number(lifts.reduce((sum, entry) => sum + entry.value, 0))} kg.`));
    } else {
      box.append(el("p", "", "Résultat final non noté."));
    }
    const facts = [`${done} séance${done > 1 ? "s" : ""} sur ${planned}`];
    if (success !== null) facts.push(`${Math.round(success * 100)} % des objectifs de séance atteints`);
    if (effort !== null) facts.push(`effort moyen ${number(effort)}/10`);
    box.append(el("p", "coach-box-facts", `${facts.join(", ")}.`));
    if (splits.length) {
      box.append(splitsTable(splits));
      const rest = splits.length === SPLITS.length ? final.find((entry) => entry.kind === "race").value - sumOf(splits) : 0;
      if (rest > 0) box.append(el("p", "field-hint", `Transitions (roxzone)\u00a0: ${clock(rest)}, le reste de ton temps total.`));
    }
    if (final.length) {
      const { good, next } = lessons(debrief);
      [
        ["Ce qui a marché", good],
        ["Pour la suite", next],
      ].forEach(([text, lines]) => {
        if (!lines.length) return;
        const list = el("ul", "coach-box-list");
        lines.forEach((line) => list.append(el("li", "", line)));
        box.append(el(`h${heading + 1}`, "program-debrief-heading", text), list);
      });
    }
    return box;
  }

  // ---- Formulaire -------------------------------------------------------------------
  // Saisie gardée quand le programme se recalcule (synchronisation).
  const emptyDraft = () => ({ plan: null, values: new Map() });
  let draft = emptyDraft();
  let editing = false;
  let focusAfter = false;

  function field(labelText, input, unit) {
    uid += 1;
    input.id = `program-result-${uid}`;
    const label = el("label", "performance-field session-tracker-field", labelText);
    label.htmlFor = input.id;
    const wrap = el("span", "performance-input-wrap");
    wrap.append(input);
    if (unit) wrap.append(el("span", "", unit));
    label.append(wrap);
    return label;
  }
  function inputOf(type, name, attributes = {}) {
    const input = document.createElement("input");
    Object.assign(input, { type, name, ...attributes });
    return input;
  }
  // mode : "ms" ou "hms" (js/duration-picker.js).
  function timeInput(name, mode, seconds = 0) {
    const input = inputOf("text", name);
    input.dataset.duration = mode;
    if (mode === "ms") input.dataset.durationParts = "ms";
    const total = Math.round(seconds);
    if (total) input.value = mode === "ms" ? `${pad(Math.floor(total / 60))}:${pad(total % 60)}` : `${Math.floor(total / 3600)}:${pad(Math.floor((total % 3600) / 60))}:${pad(total % 60)}`;
    return input;
  }

  function buildForm(config) {
    const { program, plan, week, tests } = config;
    if (draft.plan !== plan) draft = { plan, values: new Map() };
    const saved = tests.map((test) => Log.get(program, plan, week, test.day) ?? null);
    const known = (index, key) => saved[index]?.items.find((item) => item.key === key) ?? null;
    const raceIndex = tests.findIndex((test) => test.items.some(isRace));
    const form = el("form", "program-result-form");
    form.noValidate = true;
    const grid = el("div", "session-tracker-measures-grid");
    tests.forEach((test, index) =>
      test.items.forEach((item) => {
        const previous = known(index, item.key);
        if (isRace(item)) {
          grid.append(field("Temps total", timeInput("total", "hms", saved[index]?.measures?.seconds)));
        } else if (item.kind === "run") {
          const { name } = runOf(item.target.race);
          grid.append(field(`Mon temps sur ${name[0].toLowerCase()}${name.slice(1)}`, timeInput("run", "hms", previous ? runSeconds(previous) : 0)));
        } else {
          const name = item.key === liftOf(item) ? `${LIFTS[item.key]}, meilleure barre réussie` : `${item.label.split(" · ")[0]}, charge sur 5 répétitions`;
          const input = inputOf("number", `lift-${item.key}`, { min: "0.5", max: "1000", step: "0.5", inputMode: "decimal" });
          if (previous && liftedLoad(previous)) input.value = String(liftedLoad(previous));
          grid.append(field(name, input, "kg"));
        }
      }),
    );
    // Force : chaque mouvement garde le jour prévu de son test.
    if (tests.length === 1) {
      const max = today();
      const value = saved[0] ? localISO(new Date(saved[0].date)) : config.date < max ? config.date : max;
      grid.append(field(raceIndex === -1 ? "Test fait le" : "Course faite le", inputOf("date", "on", { max, value })));
    }
    form.append(grid);

    const splitInputs = [];
    const sumLine = el("p", "field-hint program-result-sum");
    if (raceIndex !== -1) {
      const box = el("fieldset", "session-tracker-stations program-result-splits");
      const splitGrid = el("div", "session-tracker-measures-grid");
      SPLITS.forEach((split) => {
        const input = timeInput(`split-${split.id}`, "ms", known(raceIndex, `race-${split.id}`)?.actual.seconds);
        splitInputs.push({ ...split, input });
        splitGrid.append(field(split.name, input));
      });
      sumLine.setAttribute("aria-live", "polite");
      box.append(
        el("legend", "", "Temps de course et de stations"),
        el("p", "field-hint", "Dans l'ordre de la course. Remplis ceux que tu connais et laisse les autres à zéro."),
        splitGrid,
        sumLine,
      );
      form.append(box);
      if (window.LuxaHyroxRaces) {
        const label = el("label", "session-tracker-unit-option");
        label.append(inputOf("checkbox", "share", { checked: true }), " Utiliser ces temps pour mon analyse et mes prochains programmes");
        form.append(label);
      }
    }

    const control = (name) => form.querySelector(`[name="${name}"]`);
    // Saisie en cours, s'il y en a une.
    draft.values.forEach((value, name) => {
      const input = control(name);
      if (input) input[input.type === "checkbox" ? "checked" : "value"] = value;
    });
    const splitTimes = () => splitInputs.map(({ input, ...split }) => ({ ...split, seconds: parse(input.value) })).filter((split) => split.seconds);
    const updateSum = () => {
      const times = splitTimes();
      const rest = parse(control("total")?.value ?? "") - sumOf(times);
      sumLine.textContent = times.length ? `${times.length} temps sur ${SPLITS.length}, ${clock(sumOf(times))} au total.${times.length === SPLITS.length && rest > 0 ? ` Il reste ${clock(rest)} de transitions (roxzone).` : ""}` : "";
    };
    updateSum();
    const remember = ({ target }) => {
      if (target.name) draft.values.set(target.name, target.type === "checkbox" ? target.checked : target.value);
      updateSum();
    };
    form.addEventListener("input", remember);
    form.addEventListener("change", remember);

    const actions = el("div", "session-tracker-actions");
    const submit = el("button", "btn btn-primary", "Enregistrer mon résultat");
    submit.type = "submit";
    actions.append(submit);
    if (editing) {
      const cancel = el("button", "btn btn-outline", "Annuler");
      cancel.type = "button";
      cancel.addEventListener("click", () => {
        editing = false;
        focusAfter = true;
        draft = emptyDraft();
        render(config);
      });
      actions.append(cancel);
    }
    const status = el("p", "dashboard-status");
    status.setAttribute("role", "status");
    form.append(actions, status);
    const fail = (text, name) => {
      status.textContent = text;
      status.dataset.state = "error";
      const input = name ? control(name) : null;
      // Durée : le champ d'origine est masqué, ses listes sont à côté.
      (input?.dataset.duration ? input.closest(".performance-field")?.querySelector("select") : input)?.focus();
    };

    // Résultat d'un exercice du test : { entry, measures } ou { error, name }.
    // Une correction garde l'objectif du jour où le résultat a été noté : le
    // programme a pu se recalculer depuis.
    function readItem(item, times, before) {
      const { key, label, kind } = item;
      const target = before?.target ?? item.target;
      const entry = { key, label, kind, done: false, target, actual: {} };
      if (isRace(item)) {
        const seconds = parse(control("total").value);
        if (seconds < 1800 || seconds > 9 * 3600) return { error: "Indique ton temps total, entre 30 minutes et 9 heures.", name: "total" };
        if (sumOf(times) > seconds) return { error: `Tes temps font ${clock(sumOf(times))}\u00a0: c'est plus que ton temps total, ${clock(seconds)}. Corrige l'un ou l'autre.`, name: "total" };
        return { entry: { ...entry, done: true, target: { seconds: before?.target.seconds ?? Math.round(config.goal) } }, measures: { seconds } };
      }
      if (kind === "run") {
        const seconds = parse(control("run").value);
        const { km, name } = runOf(target.race);
        const pace = seconds / km;
        if (pace < 120 || pace > 1200) return { error: `Indique ton temps sur ${name[0].toLowerCase()}${name.slice(1)}\u00a0: entre 2:00 et 20:00 par km.`, name: "run" };
        return { entry: { ...entry, done: seconds <= Math.round((km / target.speed) * 3600), actual: { speed: (km / seconds) * 3600 } } };
      }
      const input = control(`lift-${key}`);
      const load = Number(input.value);
      if (input.validity.badInput || (input.value !== "" && !(load >= 0.5 && load <= 1000))) return { error: `${LIFTS[liftOf(item)]}\u00a0: la charge doit être comprise entre 0,5 et 1000 kg.`, name: `lift-${key}` };
      if (input.value === "") return { entry };
      const done = !target.load || load >= target.load;
      return { entry: { ...entry, done, actual: done ? { load } : { reps: target.reps, load } } };
    }

    form.addEventListener("submit", (event) => {
      event.preventDefault();
      const day = control("on")?.value ?? null;
      if (day !== null && (!day || day > today())) {
        fail("Indique le jour du test\u00a0: il ne peut pas être dans le futur.", "on");
        return;
      }
      const times = splitTimes();
      const sessions = [];
      for (const [index, test] of tests.entries()) {
        const read = test.items.map((item) => readItem(item, times, known(index, item.key)));
        const wrong = read.find(({ error }) => error);
        if (wrong) {
          fail(wrong.error, wrong.name);
          return;
        }
        const before = saved[index];
        const items = read.map(({ entry }) => entry);
        // Force : un test pas encore fait n'est pas enregistré.
        if (!before && !Log.isPerformed({ items })) continue;
        if (index === raceIndex) {
          times.forEach(({ id, name, run, seconds }) => {
            const goal = known(index, `race-${id}`)?.target.seconds ?? Math.round(config.splits[run ? "run" : id]);
            items.push({ key: `race-${id}`, label: name, kind: "time", done: seconds <= goal, target: { seconds: goal }, actual: { seconds } });
          });
        }
        const measures = read.find((result) => result.measures)?.measures;
        const wanted = day ?? (test.date && test.date < today() ? test.date : today());
        const keepsDate = before && (day === null || localISO(new Date(before.date)) === day);
        sessions.push({
          ...before,
          program,
          plan,
          week,
          day: test.day,
          title: before?.title ?? test.title,
          items,
          ...(measures ? { measures: { ...before?.measures, ...measures } } : {}),
          date: keepsDate ? before.date : wanted === today() ? new Date().toISOString() : new Date(`${wanted}T12:00:00`).toISOString(),
          ...(before ? { rev: (before.rev ?? 0) + 1 } : {}),
        });
      }
      if (!sessions.length) {
        fail("Indique au moins une barre réussie.", form.querySelector("input").name);
        return;
      }
      const share = control("share")?.checked === true && times.length > 0;
      const rest = times.length === SPLITS.length ? parse(control("total").value) - sumOf(times) : null;
      const typed = draft;
      const total = parse(control("total")?.value ?? "");
      const previousTimes = SPLITS.map(({ id }) => ({ id, seconds: known(raceIndex, `race-${id}`)?.actual.seconds ?? null }));
      try {
        // Le programme se recalcule à chaque séance enregistrée.
        editing = false;
        focusAfter = true;
        draft = emptyDraft();
        sessions.forEach((session) => Log.record(session));
      } catch (error) {
        focusAfter = false;
        draft = typed;
        console.warn("Résultat non enregistré.", error);
        fail(error.outdated ? error.message : "Impossible d'enregistrer le résultat dans ce navigateur.");
        return;
      }
      let message = "Résultat enregistré. Le bilan de ton programme est prêt.";
      if (share) {
        try {
          focusAfter = true;
          const timesOf = (list) => Object.fromEntries(list.map(({ id, seconds }) => [id, seconds]));
          window.LuxaHyroxRaces.record(timesOf(times), rest, total, timesOf(previousTimes));
        } catch (error) {
          console.warn("Temps de course non repris dans l'analyse.", error);
          message = "Résultat enregistré, mais tes temps n'ont pas pu être repris dans ton analyse.";
        }
      }
      window.LuxaSessionTracker?.announce(message);
    });
    return form;
  }

  // ---- Carte du dernier jour ----------------------------------------------------------
  function resultCard(config, isRaceTest, isLate) {
    const { tests, date } = config;
    const card = el("section", "coach-box program-result-card");
    const title = el("h3", "coach-box-title", isRaceTest ? "Ma course HYROX, mon résultat" : "Mon test final, mon résultat");
    title.id = "program-result-title";
    title.tabIndex = -1;
    card.setAttribute("aria-labelledby", title.id);
    card.append(title);
    const [first = date] = tests.map((test) => test.date).filter(Boolean).sort();
    if (!isLate && today() < first) {
      const when = isRaceTest ? "Ta course est" : tests.length > 1 ? "Tes tests commencent" : "Ton test est";
      card.append(el("p", "", `${when} le ${longDate(first)}. Ce jour-là, écris ton résultat ici${isRaceTest ? ", avec tes temps de course et de stations" : ""}\u00a0: tu liras ensuite le bilan de tout ton programme.`));
      return card;
    }
    const intro = isRaceTest
      ? "Écris ton temps total, puis tes temps de course et de stations."
      : tests.some((test) => test.items.some((item) => item.kind === "run"))
        ? "Écris ton temps."
        : "Écris la barre la plus lourde que tu as réussie sur chaque mouvement.";
    card.append(el("p", "", `${intro} Le bilan de tout ton programme s'affiche ensuite.`), buildForm(config));
    return card;
  }

  // Appelée par chaque programme daté, la dernière semaine de son plan :
  //   container : zone du programme, program, plan, week (index), date (visée)
  //   tests  : séances du test ou de la course, [{ day, title, date, items }]
  //   goal, splits : temps total et temps prévus de la course HYROX (secondes),
  //                  { run (par km), <station> }
  function render(config) {
    const { container, program, plan, week, tests } = config;
    container.querySelector("[data-program-result]")?.remove();
    const active = Log.activeProgram(program);
    if (active?.agenda?.plan !== plan) return;
    const debrief = debriefOf({ ...active, program });
    const box = el("div", "program-result");
    box.dataset.programResult = program;
    if (debrief?.final.length && !editing) {
      const card = debriefCard(debrief);
      const actions = el("div", "struggle-box-actions");
      const finish = el("button", "btn btn-primary", "Terminer ce programme");
      finish.type = "button";
      finish.addEventListener("click", () => {
        Log.close(program, { reason: "completed", by: "member", plan });
        window.location.href = "historique.html#programmes-passes";
      });
      const isPartial = debrief.final.length < tests.flatMap((test) => test.items).length;
      const edit = el("button", "btn btn-outline", isPartial ? "Compléter mon résultat" : "Modifier mon résultat");
      edit.type = "button";
      edit.addEventListener("click", () => {
        editing = true;
        focusAfter = true;
        render(config);
      });
      actions.append(finish, edit);
      card.append(actions, el("p", "field-hint", "Terminer range ce programme et son bilan dans ta Progression. Tu peux ensuite en choisir un nouveau."));
      box.append(card);
      // Record battu par une course qui n'a pas de séance à l'écran.
      const raceDay = program === "hyrox" ? Log.get(program, plan, week, Log.RACE_DAY) : null;
      const records = raceDay ? window.LuxaSessionTracker?.records(raceDay) : null;
      if (records) box.append(records);
    } else {
      box.append(resultCard(config, tests.some((test) => test.items.some(isRace)), editing));
    }
    container.prepend(box);
    if (focusAfter) {
      focusAfter = false;
      window.requestAnimationFrame(() => {
        // Le membre a déjà touché un champ : ne pas lui retirer le curseur.
        if (!document.activeElement?.closest("[data-program-result] form")) container.querySelector("[data-program-result] h3")?.focus();
      });
    }
  }

  // ---- Dernier programme terminé, sur la page du programme --------------------------
  // Un programme fini se clôture tout seul : son bilan reste à un clic pendant
  // 30 jours, tant qu'aucun nouveau programme n'est validé.
  const checklist = document.querySelector("[data-program-checklist]");
  const PAGES = { force: ["sbd"], course: ["running"], hyrox: ["hyrox", "hybrid"] };
  const pagePrograms = PAGES[window.location.pathname.split("/").pop().replace(".html", "")] ?? [];
  function updateLast() {
    document.querySelector("[data-last-debrief]")?.remove();
    if (pagePrograms.some((program) => Log.activeProgram(program))) return;
    const entry = Log.pastPrograms().find((past) => pagePrograms.includes(past.program));
    const debrief = entry && entry.until >= Log.addDaysISO(today(), -30) ? debriefOf(entry) : null;
    if (!debrief?.final.length) return;
    const box = el("div", "coach-box program-last-debrief");
    box.dataset.lastDebrief = "";
    const link = el("a", "text-link", "Lire le bilan");
    link.href = "historique.html#programmes-passes";
    box.append(el("p", "", `Programme terminé\u00a0: ${debrief.final.map((result) => `${result.name} ${show(result, result.value)}`).join(", ")}.`), link);
    checklist.before(box);
  }
  if (checklist && pagePrograms.length) {
    updateLast();
    ["luxafit:trainingchange", "storage"].forEach((name) => window.addEventListener(name, updateLast));
  }

  window.LuxaProgramResult = Object.freeze({ startValue, render, debriefOf, debriefCard });
})();
