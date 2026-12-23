// Classements : fenêtres de la page (js/ranking-page.js). Ajouter ou corriger une
// performance, relire une performance inhabituelle, partir des records, changer
// de catégorie ou de distances, retirer. Chaque validation enregistre un seul
// geste par LuxaRankingStore.add. Le rang affiché ici est un aperçu : le serveur
// refait le calcul. Écrans : docs/superpowers/specs/2026-12-21-classements/k2/
// user-interface.md, sections 3.3 à 3.6.
(() => {
  const View = window.LuxaRankingView;
  const Hyrox = window.LuxaRankingHyrox;
  const Engine = window.LuxaRankingEngine;
  const { EVENTS, CURRENT_ALERTS } = window.LuxaRankingReference;
  const { el, button } = View;

  const RULES = 1; // version du formulaire de conditions, celle du moteur
  const LOAD_STEP = 2.5;
  const FIRST_LOAD = 20;
  const MAX_HOURS = 24;
  const newId = () => crypto.randomUUID();
  let count = 0;
  const uniqueId = (name) => `ranking-${name}-${(count += 1)}`;

  // Performances ajoutées depuis cette page, avec leur aperçu : la page annonce
  // le résultat validé, et le signale s'il est différent.
  const previews = new Map();

  // ---- Fenêtre ---------------------------------------------------------------
  let current = null;
  // isDirty() : une saisie serait perdue, la fermeture demande confirmation.
  function openWindow(title, { isDirty = () => false, className = "" } = {}) {
    // Une fenêtre en remplace une autre : le retour se fait au premier bouton.
    const opener = current?.opener ?? document.activeElement;
    if (current) {
      current.isReplaced = true;
      current.close();
    }
    const node = el("dialog", `ranking-dialog ${className}`.trim());
    const heading = el("h2", "ranking-dialog-title", title);
    heading.id = uniqueId("title");
    heading.tabIndex = -1;
    node.setAttribute("aria-labelledby", heading.id);
    const quit = button("×", "ranking-dialog-quit", () => ask());
    quit.setAttribute("aria-label", "Fermer");
    const head = el("div", "ranking-dialog-head");
    head.append(heading, quit);

    const warning = el("div", "ranking-dialog-warning");
    warning.hidden = true;
    warning.setAttribute("role", "alert");
    const body = el("div", "ranking-dialog-body");
    node.append(head, warning, body);

    const close = () => node.close();
    function ask() {
      if (!isDirty()) return close();
      if (warning.hidden) {
        const keep = button("Continuer la saisie", "btn btn-outline", () => {
          warning.hidden = true;
          warning.replaceChildren();
          heading.focus();
        });
        warning.append(el("p", "", "Fermer sans enregistrer ? Ta saisie sera perdue."), keep, button("Fermer sans enregistrer", "btn btn-outline", close));
        warning.hidden = false;
        keep.focus();
      }
    }
    // Échap : la touche est interceptée, car Chrome ferme quand même la fenêtre
    // au second appui si seul « cancel » est annulé.
    node.addEventListener("keydown", (event) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      ask();
    });
    node.addEventListener("cancel", (event) => {
      if (event.target !== node) return;
      event.preventDefault();
      ask();
    });
    node.addEventListener("close", () => {
      node.remove();
      if (frame.isReplaced) return;
      current = null;
      // Le bouton d'ouverture a pu disparaître avec l'affichage mis à jour.
      const target = (opener?.isConnected ? opener : document.querySelector(`[data-focus-key="${opener?.dataset?.focusKey}"]`)) ?? document.querySelector("[data-ranking-title]");
      // Safari ignore parfois focus() ici : la page garde les styles d'avant la
      // fermeture. Lire une dimension les met à jour.
      void target?.offsetWidth;
      target?.focus();
    });
    document.body.append(node);
    node.showModal();
    heading.focus();

    const frame = {
      opener,
      body,
      close,
      isReplaced: false,
      onRefresh: null,
      setTitle: (text) => {
        heading.textContent = text;
        body.scrollTop = 0;
        node.scrollTop = 0;
        heading.focus();
      },
    };
    current = frame;
    return frame;
  }
  const refresh = (data) => current?.onRefresh?.(data);
  // Déconnexion : la saisie d'un membre ne reste pas à l'écran.
  const close = () => current?.close();

  function actions(...nodes) {
    const row = el("div", "ranking-dialog-actions");
    row.append(...nodes.filter(Boolean));
    return row;
  }
  // Enregistre un geste. Renvoie faux, avec un message, si rien n'a été gardé.
  function save(gesture, status) {
    try {
      window.LuxaRankingStore.add(gesture);
      return true;
    } catch (error) {
      status.textContent =
        error instanceof DOMException
          ? "Rien n'a été enregistré : l'espace de ce navigateur est plein ou bloqué."
          : `Rien n'a été enregistré. ${error.message}`;
      return false;
    }
  }
  function errorLine() {
    const line = el("p", "ranking-error");
    line.setAttribute("role", "alert");
    return line;
  }

  // ---- Champs ----------------------------------------------------------------
  // Choix unique en pastilles. `value` null : rien n'est choisi d'avance.
  function pills(legend, options, { value = null, help = "", className = "", onChange }) {
    const group = el("fieldset", `ranking-choice ${className}`.trim());
    const title = el("legend", "", legend);
    group.append(title);
    const error = el("p", "ranking-error");
    error.id = uniqueId("error");
    if (help) {
      const hint = el("p", "ranking-help", help);
      hint.id = uniqueId("help");
      group.setAttribute("aria-describedby", `${hint.id} ${error.id}`);
      group.append(hint);
    } else group.setAttribute("aria-describedby", error.id);
    const name = uniqueId("choice");
    const row = el("div", "ranking-pills");
    options.forEach(([key, label]) => {
      const pill = el("label", "ranking-pill");
      const input = el("input");
      input.type = "radio";
      input.name = name;
      input.value = key;
      input.checked = key === value;
      input.addEventListener("change", () => {
        error.textContent = "";
        onChange(key);
      });
      pill.append(input, el("span", "", label));
      row.append(pill);
    });
    group.append(row, error);
    return { node: group, error, focus: () => (row.querySelector(":checked") ?? row.querySelector("input")).focus() };
  }
  function field(label, input, { unit = "", help = "", optional = false } = {}) {
    const node = el("div", "ranking-field");
    input.id = uniqueId("field");
    const name = el("label", "", label);
    name.htmlFor = input.id;
    if (optional) name.append(" ", el("span", "ranking-optional", "(facultatif)"));
    const error = el("p", "ranking-error");
    error.id = uniqueId("error");
    const hint = el("p", "ranking-help", help);
    hint.id = uniqueId("help");
    input.setAttribute("aria-describedby", `${hint.id} ${error.id}`);
    const box = el("div", "ranking-input");
    box.append(input);
    if (unit) box.append(el("span", "ranking-unit", unit));
    node.append(name, box, hint, error);
    return {
      node,
      box,
      input,
      hint,
      error,
      focus: () => input.focus(),
    };
  }
  function numberInput(value, { min, max, step }) {
    const input = el("input");
    Object.assign(input, { type: "number", min, max, step, inputMode: step === 1 ? "numeric" : "decimal", value: value ?? "" });
    return input;
  }
  // Champ libre qui propose les noms déjà écrits par le membre.
  function textInput(value, { maxLength, names }) {
    const input = el("input");
    Object.assign(input, { type: "text", maxLength, value });
    if (!names.length) return [input];
    const list = el("datalist");
    list.id = uniqueId("names");
    list.append(...names.map((name) => new Option(name)));
    input.setAttribute("list", list.id);
    return [input, list];
  }
  const readNumber = (input) => (input.value.trim() === "" ? null : Number(input.value));

  // ---- Ajouter ou corriger une performance -----------------------------------
  // Questions et leur traduction en conditions. Aucune réponse n'est donnée
  // d'avance ; « Non » enregistre la performance sans la classer.
  const YES_NO = [
    ["oui", "Oui"],
    ["non", "Non"],
  ];
  const DEPTH = {
    squat: "Hanches sous le genou, sans aide.",
    bench: "Arrêt sur la poitrine, sans aide.",
    deadlift: "Barre verrouillée, sans aide.",
  };
  const DISTANCE = { fiveKm: "5 km", tenKm: "10 km", halfMarathon: "21,1 km", marathon: "42,2 km" };
  const PLACES = [
    ["road", "Route"],
    ["track", "Piste"],
    ["treadmill", "Tapis"],
    ["other", "Autre"],
  ];
  const QUESTIONS = {
    strength: [
      { key: "range", label: "Mouvement complet ?", help: (event) => DEPTH[event], options: YES_NO },
      { key: "bar", label: "Barre droite, poids libres ?", help: () => "Ni trap bar, ni machine guidée.", options: YES_NO },
      { key: "gear", label: "Sans matériel d'assistance ?", help: () => "Ceinture et genouillères souples acceptées.", options: YES_NO },
    ],
    running: [
      { key: "distance", label: "Distance complète ?", help: (event) => `Au moins ${DISTANCE[event]}, mesurés.`, options: YES_NO },
      { key: "place", label: "Où as-tu couru ?", help: () => "Seules la route et la piste sont classées.", options: PLACES },
      {
        key: "flat",
        label: "Parcours sans forte descente ?",
        help: () => "Un parcours très descendant n'est pas classé.",
        options: YES_NO,
        // Sans objet sur une piste ou un tapis.
        isAsked: ({ answers }) => answers.place !== "track" && answers.place !== "treadmill",
      },
    ],
    hyrox: [
      {
        key: "complete",
        label: "Station complète ?",
        help: (event) => `${Hyrox.MEASURES[event]}, en une seule fois. Une partie de station n'est jamais convertie.`,
        options: YES_NO,
        // En compétition, le champ demande déjà le temps de la station complète.
        isAsked: ({ station }) => station.context !== "competition",
      },
      {
        key: "ground",
        label: "Sur quel sol ?",
        help: () => "Il change beaucoup le temps d'un sled.",
        options: Object.entries(Hyrox.SURFACES),
        isAsked: ({ event, station }) => Hyrox.isSledTest(event, station.context),
      },
    ],
  };
  const questionsOf = (draft) => QUESTIONS[View.disciplineOf(draft.event)].filter(({ isAsked }) => !isAsked || isAsked(draft));

  // Champs propres à HYROX : ce qui manque, dans l'ordre de la fenêtre.
  const isTenth = (value, max) => value > 0 && value <= max && Math.round(value * 10) / 10 === value;
  function stationErrors({ event, station }) {
    const { context, division, season, eventName, load, model, length } = station;
    const isSledTest = Hyrox.isSledTest(event, context);
    return [
      ["context", !context, "Choisis une réponse."],
      ["division", !division, "Choisis une réponse."],
      ["season", !season, "Choisis une saison."],
      ["eventName", context === "competition" && !eventName.trim(), "Écris le nom de la compétition."],
      ["load", Hyrox.isLoaded(event) && !isTenth(load, 500), "Entre un poids jusqu'à 500 kg, au dixième près."],
      ["model", isSledTest && !model.trim(), "Écris le modèle du sled."],
      ["length", isSledTest && !isTenth(length, 50), "Entre une longueur jusqu'à 50 m, au dixième près."],
    ].filter(([, isMissing]) => isMissing);
  }
  function stationConditions({ event, station, answers }, names) {
    const { context, season, eventName, load, model, length } = station;
    return {
      rules: RULES,
      season,
      fullStation: context === "competition" || answers.complete !== "non",
      ...(context === "competition" ? { eventName: Hyrox.sameSpelling(eventName, names.eventName) } : {}),
      ...(Hyrox.isLoaded(event) ? { loadKg: load } : {}),
      // Sled compris partout : un seul poids, comme dans le règlement.
      ...(Hyrox.isSledTest(event, context)
        ? { surface: answers.ground, sledModel: Hyrox.sameSpelling(model, names.sledModel), totalLoadKg: load, lengthM: length }
        : {}),
    };
  }

  function conditionsOf(draft, names) {
    const { answers } = draft;
    if (View.disciplineOf(draft.event) === "hyrox") return stationConditions(draft, names);
    if (View.disciplineOf(draft.event) === "strength")
      return {
        rules: RULES,
        reps: draft.reps,
        bar: answers.bar === "non" ? "other" : "straight",
        gear: answers.gear === "non" ? "other" : "raw",
        fullRange: answers.range !== "non",
        assisted: false,
      };
    return {
      rules: RULES,
      surface: answers.place ?? "road",
      fullDistance: answers.distance !== "non",
      // Le champ demande le temps total, pauses comprises.
      elapsedTime: true,
      downhill: answers.flat === "non" && questionsOf(draft).some(({ key }) => key === "flat"),
    };
  }
  const yesNo = (value) => (value ? "oui" : "non");
  function answersFrom({ discipline, conditions }) {
    if (discipline === "strength")
      return {
        range: yesNo(conditions.fullRange && !conditions.assisted),
        bar: yesNo(conditions.bar === "straight"),
        gear: yesNo(conditions.gear === "raw"),
      };
    if (discipline === "hyrox") return { complete: yesNo(conditions.fullStation), ground: conditions.surface };
    return {
      distance: yesNo(conditions.fullDistance),
      place: PLACES.some(([key]) => key === conditions.surface) ? conditions.surface : "other",
      flat: yesNo(!conditions.downhill),
    };
  }

  // Ligne à enregistrer. Une réponse absente vaut « conditions respectées » :
  // l'aperçu le dit, et l'enregistrement exige toutes les réponses.
  function rowFrom(draft, category, names) {
    const discipline = View.disciplineOf(draft.event);
    const isLift = discipline === "strength";
    const { context, division } = discipline === "hyrox" ? draft.station : { context: null, division: null };
    return {
      id: draft.id,
      discipline,
      event: draft.event,
      category,
      performed_on: draft.date,
      age: draft.age,
      body_weight_kg: isLift ? draft.weight : null,
      load_kg: isLift ? draft.load : null,
      seconds: isLift ? null : draft.seconds,
      context,
      division,
      conditions: conditionsOf(draft, names),
      proof: draft.proof.trim() || null,
    };
  }

  // Âge et poids connus pour ce jour-là, sans jamais les deviner.
  function knownOn(date) {
    const { profile, saved } = window.LuxaAthleteProfile.load();
    const isToday = date === View.today();
    const known = { age: null, ageHelp: "Quel âge avais-tu ce jour-là ?", weight: null, weightHelp: "Ton poids de corps ce jour-là." };
    if (saved && profile.birthDate && date) {
      const [year, rest] = [Number(date.slice(0, 4)), date.slice(5)];
      known.age = year - Number(profile.birthDate.slice(0, 4)) - (rest < profile.birthDate.slice(5) ? 1 : 0);
      known.ageHelp = "Calculé avec ta date de naissance.";
    } else if (saved && isToday) {
      known.age = profile.age;
      known.ageHelp = "Repris de ton profil, car la date est aujourd'hui.";
    }
    const weighIn = window.LuxaNutrition.load().weighIns.find((entry) => entry.date === date);
    if (weighIn) {
      known.weight = weighIn.kg;
      known.weightHelp = "Repris de ta pesée de ce jour-là.";
    } else if (saved && isToday) {
      known.weight = Math.round(profile.weight * 10) / 10;
      known.weightHelp = "Repris de ton profil, car la date est aujourd'hui.";
    }
    return known;
  }

  // Erreurs de saisie du moteur, sous le champ concerné.
  const FIELD_ERRORS = {
    "invalid-date": ["date", "Choisis la date de la performance."],
    "future-date": ["date", "La date ne peut pas être dans le futur."],
    "invalid-age": ["age", "Entre un âge entre 14 et 99 ans."],
    "invalid-weight": ["weight", "Entre un poids entre 30 et 300 kg, au dixième près."],
  };
  const RESULT_ERRORS = {
    strength: "Entre une charge jusqu'à 1 000 kg, au demi-kilo près (172 ou 172,5).",
    running: "Choisis ton temps.",
    hyrox: "Choisis ton temps.",
  };

  // event : épreuve proposée. replaces : performance corrigée. record : record du
  // Dashboard { event, value, on } à compléter. HYROX : place { context,
  // division } proposée, et follows, le temps qui vient d'être enregistré.
  function openAdd({ event = "squat", replaces = null, record = null, follows = null, place = null } = {}) {
    const data = View.read();
    const source = replaces?.row;
    // Même course ou même séance : la date, l'âge et la saison sont repris.
    const like = source ?? follows;
    const date = like?.performed_on ?? (record ? (record.on ?? "") : View.today());
    const known = knownOn(date);
    const isLift = (key) => View.disciplineOf(key) === "strength";
    const isStation = (key) => View.disciplineOf(key) === "hyrox";
    const names = { eventName: Hyrox.known(data, "eventName"), sledModel: Hyrox.known(data, "sledModel") };
    const draft = {
      id: newId(),
      event: source?.event ?? record?.event ?? event,
      load: source?.load_kg ?? null,
      seconds: source?.seconds ?? null,
      reps: source?.conditions.reps ?? 1,
      date,
      age: like?.age ?? known.age,
      weight: source?.body_weight_kg ?? known.weight,
      proof: source?.proof ?? "",
      answers: source ? answersFrom(source) : {},
      station: {
        context: like?.context ?? record?.context ?? place?.context ?? null,
        division: like?.division ?? record?.division ?? place?.division ?? null,
        season: like?.conditions.season ?? Hyrox.seasonOf(date),
        eventName: like?.conditions.eventName ?? "",
        load: source?.conditions.loadKg ?? null,
        model: source?.conditions.sledModel ?? "",
        length: source?.conditions.lengthM ?? null,
      },
    };
    if (record) draft[isLift(record.event) ? "load" : "seconds"] = record.value;
    const initial = JSON.stringify(draft);
    let isSaved = false;
    const title = source ? "Corriger une performance" : "Ajouter une performance";
    const frame = openWindow(title, { isDirty: () => !isSaved && JSON.stringify(draft) !== initial });

    const form = el("form", "ranking-form");
    form.noValidate = true;
    const fields = {};
    const status = errorLine();

    // ---- Épreuve ----
    const eventZone = el("div", "ranking-form-event");
    const resultZone = el("div", "ranking-form-row");
    const conditionZone = el("fieldset", "ranking-conditions");
    function chooseEvent(key) {
      const isSameSport = View.disciplineOf(key) === View.disciplineOf(draft.event);
      draft.event = key;
      // Un résultat ou des réponses donnés pour une autre épreuve ne valent plus.
      draft.load = null;
      draft.seconds = null;
      draft.answers = {};
      Object.assign(draft.station, { load: null, model: "", length: null });
      if (!isSameSport) renderEvents();
      renderEvent();
    }
    function renderEvents() {
      const hadFocus = eventZone.contains(document.activeElement);
      const sport = View.disciplineOf(draft.event);
      const sports = pills("Discipline", ["strength", "running", "hyrox"].map((key) => [key, View.DISCIPLINES[key]]), {
        value: sport,
        onChange: (key) => chooseEvent(key === "running" ? (data.distances[0] ?? EVENTS.running[0]) : EVENTS[key][0]),
      });
      const events = pills("Épreuve", EVENTS[sport].map((key) => [key, View.EVENT_NAMES[key]]), { value: draft.event, onChange: chooseEvent });
      eventZone.replaceChildren(sports.node, events.node, ...(sport === "hyrox" ? placeChoices() : []));
      if (hadFocus) sports.focus();
    }
    // HYROX : contexte et division, jamais mélangés ensuite.
    function placeChoices() {
      const choose = (key, legend, options, help) => {
        fields[key] = pills(legend, options, {
          value: draft.station[key],
          help,
          onChange: (value) => {
            draft.station[key] = value;
            renderEvent();
          },
        });
        return fields[key].node;
      };
      const divisions = Object.keys(Hyrox.DIVISIONS).map((key) => [key, Hyrox.divisionName(data.category, key)]);
      return [
        choose("context", "Test isolé ou compétition ?", Object.entries(Hyrox.CONTEXTS), "Seul, dans les deux cas : un temps en double ou en relais ne se compare pas."),
        choose("division", "Division", divisions, "Pour un test isolé, celle dont tu as pris les charges."),
      ];
    }

    // ---- Résultat ----
    function renderResult() {
      if (isLift(draft.event)) {
        const input = numberInput(draft.load, { min: 0.5, max: 1000, step: 0.5 });
        const load = field("Charge soulevée, barre comprise", input, {
          unit: "kg",
          help: "Une charge réellement soulevée compte, même sur plusieurs répétitions. Inutile de tester ton maximum.",
        });
        const best = Math.max(0, ...View.previousOf(data, draft.event).map((row) => row.load_kg));
        const step = (sign) => () => {
          draft.load = draft.load === null ? best || FIRST_LOAD : Math.min(1000, Math.max(0.5, draft.load + sign * LOAD_STEP));
          input.value = draft.load;
          load.error.textContent = "";
          update();
        };
        const less = button("−", "ranking-step", step(-1));
        less.setAttribute("aria-label", "Retirer 2,5 kg");
        const more = button("+", "ranking-step", step(1));
        more.setAttribute("aria-label", "Ajouter 2,5 kg");
        load.box.replaceWith(el("div", "ranking-stepper"));
        load.node.querySelector(".ranking-stepper").append(less, load.box, more);
        input.addEventListener("input", () => {
          draft.load = readNumber(input);
          load.error.textContent = "";
          update();
        });
        const repsInput = numberInput(draft.reps, { min: 1, max: 99, step: 1 });
        const reps = field("Répétitions", repsInput);
        repsInput.addEventListener("input", () => {
          draft.reps = readNumber(repsInput);
          reps.error.textContent = "";
          update();
        });
        reps.node.classList.add("is-short");
        fields.result = load;
        fields.reps = reps;
        resultZone.replaceChildren(load.node, reps.node);
        return;
      }
      const input = el("input");
      input.type = "text";
      if (draft.seconds) input.value = View.formatTime(draft.seconds);
      let time;
      if (isStation(draft.event)) {
        Object.assign(input.dataset, { duration: "ms", durationParts: "ms" });
        const isRace = draft.station.context === "competition";
        time = field("Temps de la station", input, {
          help: isRace ? "Celui de tes résultats officiels, sans la course ni la Roxzone." : `${Hyrox.MEASURES[draft.event]}, pauses comprises.`,
        });
      } else {
        Object.assign(input.dataset, { duration: "hms", durationHours: MAX_HOURS });
        time = field("Temps total, pauses comprises", input, { help: "Heures, minutes, puis secondes." });
      }
      input.addEventListener("input", () => {
        const seconds = input.value.split(":").reduce((total, part) => total * 60 + Number(part), 0);
        draft.seconds = seconds || null;
        time.error.textContent = "";
        update();
      });
      fields.result = time;
      fields.reps = null;
      resultZone.replaceChildren(time.node);
    }

    // ---- Conditions ----
    function renderConditions() {
      const legend = el("legend", "", "Conditions");
      const nodes = questionsOf(draft).map(({ key, label, help, options }) => {
        const question = pills(label, options, {
          value: draft.answers[key] ?? null,
          help: help(draft.event),
          className: "ranking-condition",
          onChange: (value) => {
            draft.answers[key] = value;
            // La question sur le dénivelé dépend du lieu.
            if (key === "place") {
              renderConditions();
              fields.place.focus();
            }
            update();
          },
        });
        fields[key] = question;
        return question.node;
      });
      conditionZone.replaceChildren(legend, ...(isStation(draft.event) ? stationFields() : []), ...nodes);
    }
    // HYROX : saison, compétition et matériel.
    function stationFields() {
      const { event: key, station } = draft;
      const { context, division } = station;
      const add = (name, label, nodes, options, read = readNumber) => {
        const [input, ...others] = [nodes].flat();
        const shown = field(label, input, options);
        shown.box.append(...others);
        input.addEventListener("input", () => {
          station[name] = read(input);
          shown.error.textContent = "";
          if (name === "season") {
            typed.season = true;
            shown.hint.textContent = "";
          }
          update();
        });
        fields[name] = shown;
        return shown.node;
      };
      const text = (input) => input.value;

      const season = el("select");
      season.append(new Option("Choisis", ""), ...Hyrox.seasons().map((name) => new Option(name)));
      season.value = station.season;
      const first = el("div", "ranking-form-row");
      first.append(add("season", "Saison du règlement", season, { help: typed.season || !station.season ? "" : "Calculée avec la date." }, text));
      if (context === "competition")
        first.append(add("eventName", "Compétition", textInput(station.eventName, { maxLength: 100, names: names.eventName }), { help: "Par exemple : HYROX Paris." }, text));
      if (!Hyrox.isLoaded(key)) return [first];

      const isSledTest = Hyrox.isSledTest(key, context);
      const gear = el("div", "ranking-form-row");
      gear.append(
        add("load", Hyrox.LOADS[key].label, numberInput(station.load, { min: 0.1, max: 500, step: 0.1 }), { unit: "kg", help: Hyrox.loadHelp(key, data.category, division) }),
      );
      if (isSledTest)
        gear.append(
          add("length", "Longueur de chaque passage", numberInput(station.length, { min: 0.1, max: 50, step: 0.1 }), { unit: "m", help: "12,5 m en compétition, quatre fois." }),
          add("model", "Modèle du sled", textInput(station.model, { maxLength: 60, names: names.sledModel }), { help: "Marque et modèle : seul le même matériel est comparé." }, text),
        );
      // Reprendre le matériel est un geste du membre : rien n'est rempli sans lui.
      const last = context && division ? Hyrox.lastLike(data, key, station) : null;
      if (!last || station.load !== null) return [first, gear];
      const reuse = button(`Comme le ${View.formatDay(last.performed_on)} : ${Hyrox.setupText(last)}`, "ranking-link", () => {
        const { loadKg, sledModel, lengthM, surface } = last.conditions;
        Object.assign(station, { load: loadKg ?? null, model: sledModel ?? "", length: lengthM ?? null });
        if (isSledTest) draft.answers.ground = surface;
        renderConditions();
        fields.load.focus();
        update();
      });
      return [first, gear, reuse];
    }
    function renderEvent() {
      renderResult();
      renderConditions();
      weight.node.hidden = !isLift(draft.event);
      update();
    }

    // ---- Date, âge, poids ----
    const dateInput = el("input");
    Object.assign(dateInput, { type: "date", max: View.today(), min: "1970-01-01", value: draft.date });
    const day = field("Date", dateInput);
    const ageInput = numberInput(draft.age, { min: 14, max: 99, step: 1 });
    const age = field("Âge ce jour-là", ageInput, { unit: "ans", help: source ? "" : follows ? "Repris du temps précédent." : known.ageHelp });
    const weightInput = numberInput(draft.weight, { min: 30, max: 300, step: 0.1 });
    const weight = field("Poids ce jour-là", weightInput, { unit: "kg", help: source ? "" : known.weightHelp });
    // Une valeur tapée par le membre n'est jamais remplacée quand la date change.
    const typed = { age: Boolean(source), weight: Boolean(source), season: Boolean(source) };
    dateInput.addEventListener("input", () => {
      draft.date = dateInput.value;
      day.error.textContent = "";
      const next = knownOn(draft.date);
      if (!typed.age) {
        draft.age = next.age;
        ageInput.value = next.age ?? "";
        age.hint.textContent = next.ageHelp;
      }
      if (!typed.weight) {
        draft.weight = next.weight;
        weightInput.value = next.weight ?? "";
        weight.hint.textContent = next.weightHelp;
      }
      if (!typed.season) {
        draft.station.season = Hyrox.seasonOf(draft.date);
        if (isStation(draft.event)) renderConditions();
      }
      update();
    });
    [
      ["age", age],
      ["weight", weight],
    ].forEach(([key, { input, hint, error }]) =>
      input.addEventListener("input", () => {
        draft[key] = readNumber(input);
        typed[key] = true;
        hint.textContent = "";
        error.textContent = "";
        update();
      }),
    );
    Object.assign(fields, { date: day, age, weight });
    const person = el("div", "ranking-form-row");
    person.append(day.node, age.node, weight.node);

    // ---- Preuve ----
    const proofInput = el("input");
    Object.assign(proofInput, { type: "text", maxLength: 500, placeholder: "Lien ou note", value: draft.proof });
    const proof = field("Preuve", proofInput, { optional: true });
    proofInput.addEventListener("input", () => (draft.proof = proofInput.value));

    // ---- Aperçu ----
    const preview = el("section", "ranking-preview");
    preview.setAttribute("aria-live", "polite");
    preview.setAttribute("aria-label", "Aperçu");

    // Version suivie, ou celle que la première performance fera suivre.
    const versionOf = (discipline) => {
      const { version, state } = data.disciplines[discipline].standing;
      return version ? { version, state } : View.offeredVersion(discipline);
    };
    const inspect = (row) =>
      Engine.check(
        { ...row, noted_at: new Date().toISOString() },
        { version: versionOf(row.discipline)?.version, previous: View.previousOf(data, row.event, source?.id), today: View.today() },
      );
    const unusualText = ({ alerts }) =>
      alerts.includes("reference")
        ? "Cette performance est très élevée. Elle est peut-être exacte."
        : "Cette performance est bien au-dessus de tes précédentes. Elle est peut-être exacte.";

    const none = (heading, text, over = "Aperçu") => ({ rank: null, over, heading, text });
    // HYROX : aucun rang, le temps est comparé à ceux du membre.
    function describeStation() {
      const row = rowFrom(draft, data.category, names);
      if (!row.seconds) return none("Entre un temps", "Il sera comparé ici à tes autres temps.");
      if (!row.performed_on || row.age === null || stationErrors(draft).length || questionsOf(draft).some(({ key }) => !draft.answers[key]))
        return none("Encore un peu", "Complète la saisie pour comparer ce temps aux tiens.");
      const result = inspect(row);
      if (!result.recordable) return none("Vérifie ta saisie", "Une valeur n'est pas possible.");
      if (result.control === "rejected") return none("Gardé à part", View.reasonText(result.reasons[0], row.event));
      if (result.control === "unusual") return none("Vérifie ta saisie", unusualText(result));
      return none(View.formatMark(row), Hyrox.compareText(data, row, source?.id), "Aperçu, sans rang pour l'instant");
    }
    function describe() {
      if (isStation(draft.event)) return describeStation();
      const row = rowFrom(draft, data.category);
      const { version, state } = versionOf(row.discipline);
      if (!(row.load_kg ?? row.seconds)) return none("Entre un résultat", "Ton rang apparaîtra ici.");
      if (!row.performed_on || row.age === null || (isLift(row.event) && row.body_weight_kg === null))
        return none("Encore un peu", `Complète ${!row.performed_on ? "la date" : row.age === null ? "ton âge ce jour-là" : "ton poids ce jour-là"} pour voir ton rang.`);
      const result = inspect(row);
      if (!result.recordable) return none("Vérifie ta saisie", "Une valeur n'est pas possible.");
      if (result.control === "rejected") return none("Gardée sans rang", `Elle sera enregistrée sans rang : ${View.violationText(result.reasons[0], row.event)}`);
      if (result.control === "to-verify") return none("Vérifie ta saisie", "Performance exceptionnelle : elle sera enregistrée, sans rang tant qu'elle n'est pas vérifiée.");
      if (result.control === "unusual") return none("Vérifie ta saisie", unusualText(result));
      const assessed = Engine.assess({ ...row, noted_at: new Date().toISOString() }, version);
      if (assessed.reasons.length) return none("Gardée sans rang", View.REASONS[assessed.reasons[0]]);
      const isComplete = questionsOf(draft).every(({ key }) => draft.answers[key]);
      const target = Engine.thresholds(row.event, { category: row.category, age: row.age, bodyWeight: row.body_weight_kg }, version).find(
        ({ rank }) => rank === View.nextRank(assessed.rank),
      );
      return {
        rank: assessed.rank,
        over: !isComplete ? "Aperçu, si les conditions sont respectées" : state === "official" ? "Aperçu" : "Aperçu, seuils encore en vérification",
        heading: assessed.rank ? View.rankName(assessed.rank) : "En route vers Bronze",
        text: target ? `${View.progressText(assessed)} (${View.formatTarget(target)})` : View.progressText(assessed),
      };
    }
    function update() {
      const { rank, over, heading, text } = describe();
      const words = el("div", "ranking-preview-text");
      const name = el("strong", rank ? `ranking-rank rank-${rank}` : "ranking-rank is-plain", heading);
      words.append(el("span", "ranking-preview-over", over), name, el("span", "", text));
      preview.replaceChildren(...(rank ? [View.badge(View.disciplineOf(draft.event), rank, "indicatif")] : []), words);
    }

    // ---- Enregistrement ----
    function fail(target, message) {
      target.error.textContent = message;
      target.input?.setAttribute("aria-invalid", "true");
      target.node.querySelector(".duration-picker")?.setAttribute("aria-describedby", target.error.id);
      return target;
    }
    function errorsOf(row) {
      Object.values(fields).filter(Boolean).forEach(({ error, input }) => {
        error.textContent = "";
        input?.removeAttribute("aria-invalid");
      });
      const { reasons } = inspect(row);
      const missing = isStation(draft.event) ? stationErrors(draft) : [];
      const isPlace = ([key]) => key === "context" || key === "division";
      const show = ([key, , message]) => fail(fields[key], message);
      const found = missing.filter(isPlace).map(show);
      if (reasons.includes("invalid-result")) found.push(fail(fields.result, RESULT_ERRORS[row.discipline]));
      if (fields.reps && !(Number.isInteger(draft.reps) && draft.reps >= 1)) found.push(fail(fields.reps, "Entre un nombre entier."));
      Object.entries(FIELD_ERRORS)
        .filter(([reason]) => reasons.includes(reason))
        .forEach(([, [key, message]]) => found.push(fail(fields[key], message)));
      found.push(...missing.filter((error) => !isPlace(error)).map(show));
      questionsOf(draft)
        .filter(({ key }) => !draft.answers[key])
        .forEach(({ key }) => found.push(fail(fields[key], "Choisis une réponse.")));
      return found;
    }
    const isSame = (row, other) =>
      ["event", "performed_on", "age", "body_weight_kg", "load_kg", "seconds", "context", "division"].every((key) => (row[key] ?? null) === (other[key] ?? null));

    form.addEventListener("input", ({ target }) => target.removeAttribute("aria-invalid"));
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      status.textContent = "";
      const row = rowFrom(draft, data.category, names);
      const [first] = errorsOf(row);
      if (first) return first.focus();
      const twin = data.performances.find((entry) => entry.isAlive && entry.row.id !== source?.id && isSame(row, entry.row));
      if (twin) {
        status.textContent = "Tu as déjà enregistré cette performance.";
        return;
      }
      if (source && JSON.stringify(draft) === initial) {
        status.textContent = "Rien n'a changé.";
        return;
      }
      const result = inspect(row);
      if (!result.recordable) {
        status.textContent = "Vérifie ta saisie : une valeur n'est pas possible.";
        return;
      }
      if (result.control === "normal") return register(row, result);
      if (result.control === "rejected" && result.reasons[0] !== "impossible-result") return register(row, result);
      review(row, result);
    });

    function register(row, result, { isConfirmed = false, line = status } = {}) {
      const { discipline } = row;
      const choices = [];
      const followed = versionOf(discipline);
      // HYROX n'a aucune version de seuils à suivre.
      if (followed && !data.disciplines[discipline].standing.version) choices.push({ kind: "version", discipline, performance_id: null, value: followed });
      if (isConfirmed) choices.push(confirmation(row.id, result.alerts));
      if (source) choices.push({ kind: "withdrawal", discipline: null, performance_id: source.id, value: { reason: "correction", replacedBy: row.id } });
      const counts = result.control === "normal" || isConfirmed;
      if (followed && counts) previews.set(row.id, Engine.assess({ ...row, noted_at: new Date().toISOString() }, followed.version).rank);
      else previews.delete(row.id);
      if (!save({ performances: [row], choices }, line)) return;
      isSaved = true;
      showSaved(frame, row, { isCorrection: Boolean(source), isRecord: Boolean(record) });
    }

    // ---- Performance inhabituelle ----
    function review(row, result) {
      const isUnusual = result.control === "unusual";
      const line = errorLine();
      const texts = {
        unusual: `${unusualText(result).slice(0, -1)} : relis-la avant de l'enregistrer.`,
        "to-verify": "Performance exceptionnelle : elle sera enregistrée, sans rang tant qu'elle n'est pas vérifiée.",
        rejected: "Ce résultat dépasse la limite possible : il sera enregistré sans rang.",
      };
      const back = () => {
        frame.body.replaceChildren(form);
        frame.setTitle(title);
        fields.result.focus();
      };
      const nodes = isUnusual
        ? [
            button("Corriger", "btn btn-outline", back),
            button("Confirmer cette performance", "btn btn-outline", () => register(row, result, { isConfirmed: true, line })),
            button("Décider plus tard", "ranking-link", () => register(row, result, { line })),
          ]
        : [button("Corriger", "btn btn-outline", back), button("Enregistrer sans rang", "btn btn-outline", () => register(row, result, { line }))];
      frame.body.replaceChildren(el("p", "ranking-lead", texts[result.control]), summary(row), line, actions(...nodes));
      if (isUnusual) frame.body.append(el("p", "ranking-help", "Si tu décides plus tard, elle est gardée avec « À confirmer » et ne compte pas encore."));
      frame.setTitle("Vérifie ta saisie");
    }

    const send = el("button", "btn btn-primary ranking-submit", "Enregistrer");
    send.type = "submit";
    renderEvents();
    form.append(eventZone, resultZone, person, conditionZone, proof.node, preview, status, send);
    frame.body.append(form);
    renderEvent();
  }

  // Après l'enregistrement : le résultat, mis à jour quand le serveur a répondu.
  function showSaved(frame, row, { isCorrection, isRecord }) {
    const isStation = row.discipline === "hyrox";
    const panel = el("section", "ranking-preview is-saved");
    panel.setAttribute("aria-live", "polite");
    const extra = el("div", "ranking-saved-extra");
    const draw = (fresh) => {
      const entry = fresh.performances.find((item) => item.row.id === row.id);
      if (!entry) return;
      const { rank, heading, text } = isStation ? stationResultOf(entry, fresh) : resultOf(entry);
      const isDefinitive = entry.isCovered && entry.assessment?.state === "official" && entry.assessment.thresholdStatus === "confirmed";
      const words = el("div", "ranking-preview-text");
      words.append(
        el("span", "ranking-preview-over", !entry.isCovered || isStation ? "Performance enregistrée" : !rank ? "Résultat validé" : `Résultat validé, rang ${isDefinitive ? "définitif" : "indicatif"}`),
        el("strong", rank ? `ranking-rank rank-${rank}` : "ranking-rank is-plain", heading),
        el("span", "", text),
      );
      panel.replaceChildren(...(rank ? [View.badge(row.discipline, rank, isDefinitive ? "definitif" : entry.isCovered ? "indicatif" : "attente")] : []), words);

      extra.replaceChildren();
      if (row.discipline !== "running" || fresh.distances.includes(row.event)) return;
      const line = errorLine();
      extra.append(
        el("p", "ranking-help", `Le ${View.inSentence(row.event)} ne compte pas encore dans ton rang de course.`),
        button("Compter cette distance", "btn btn-outline", () =>
          save({ choices: [distancesChoice([...fresh.distances, row.event])] }, line),
        ),
        line,
      );
    };
    frame.onRefresh = draw;
    const saved = View.read();
    draw(saved);
    // Une course se saisit station après station, sans tout retaper.
    const next = isStation ? Hyrox.nextStation(saved, row) : null;
    const another = next
      ? button(`Station suivante : ${View.EVENT_NAMES[next]}`, "btn btn-outline", () =>
          openAdd({ event: next, follows: row, record: isRecord ? (Hyrox.raceRecords().find(({ event }) => event === next) ?? null) : null }),
        )
      : button("Ajouter une autre performance", "btn btn-outline", () => openAdd({ event: row.event, place: row }));
    frame.body.replaceChildren(panel, extra, actions(button("Fermer", "btn btn-primary", frame.close), another));
    frame.setTitle(isCorrection ? "Performance corrigée" : "Performance enregistrée");
  }

  // Résultat d'une performance enregistrée, en quelques mots.
  function resultOf({ assessment, reasons, isCovered, row }) {
    if (reasons.length) return { rank: null, heading: reasons[0] === "needs-confirmation" ? "À confirmer" : "Gardée sans rang", text: View.reasonText(reasons[0], row.event) };
    const wait = "En attente de validation. Ton résultat sera recalculé dès que possible.";
    if (!assessment || assessment.level === null) return { rank: null, heading: "Performance gardée", text: wait };
    return {
      rank: assessment.rank,
      heading: assessment.rank ? View.rankName(assessment.rank) : "En route vers Bronze",
      text: isCovered ? View.progressText(assessment) : wait,
    };
  }

  // Temps HYROX : jamais un rang, seulement sa place parmi ceux du membre.
  function stationResultOf({ row, reasons }, data) {
    if (reasons.length) return { rank: null, heading: reasons[0] === "needs-confirmation" ? "À confirmer" : "Gardée à part", text: View.reasonText(reasons[0], row.event) };
    return { rank: null, heading: View.formatMark(row), text: `${Hyrox.compareText(data, row)} Aucun rang HYROX pour l'instant.` };
  }

  // Performance en clair, pour la relire.
  function summary(row) {
    return View.facts([
      [{ strength: "Mouvement", running: "Distance", hyrox: "Station" }[row.discipline], View.EVENT_NAMES[row.event]],
      [row.load_kg == null ? "Temps" : "Charge", View.formatMark(row)],
      ["Date", View.formatDay(row.performed_on)],
      ["Âge ce jour-là", `${row.age} ans`],
      ["Poids ce jour-là", row.body_weight_kg == null ? null : View.formatKg(row.body_weight_kg)],
      ...(row.discipline === "hyrox" ? Hyrox.factsOf(row) : []),
    ]);
  }
  const confirmation = (id, alerts) => ({
    kind: "confirmation",
    discipline: null,
    performance_id: id,
    value: { alerts, settings: CURRENT_ALERTS },
  });
  const distancesChoice = (events) => ({
    kind: "distances",
    discipline: null,
    performance_id: null,
    value: { events: EVENTS.running.filter((event) => events.includes(event)) },
  });

  // Performance gardée avec « À confirmer ».
  function openConfirm(entry) {
    const { row, assessment } = entry;
    const frame = openWindow("Vérifie ta saisie");
    const line = errorLine();
    frame.body.append(
      el("p", "ranking-lead", "Cette performance est inhabituelle. Elle est peut-être exacte : relis-la pour qu'elle compte."),
      summary(row),
      line,
      actions(
        button("Corriger", "btn btn-outline", () => openAdd({ replaces: entry })),
        button("Confirmer cette performance", "btn btn-outline", () => {
          previews.delete(row.id);
          if (save({ choices: [confirmation(row.id, assessment.alerts)] }, line)) frame.close();
        }),
        button("Décider plus tard", "ranking-link", frame.close),
      ),
    );
  }

  function openWithdraw({ row }) {
    const frame = openWindow("Retirer cette performance ?");
    const line = errorLine();
    frame.body.append(
      el("p", "ranking-lead", `Elle ne comptera plus dans ${row.discipline === "hyrox" ? "ton évolution" : "ton classement"}. Elle reste visible dans tes performances, avec la mention « Retirée ».`),
      summary(row),
      line,
      actions(
        button("Annuler", "btn btn-outline", frame.close),
        button("Retirer", "btn btn-outline btn-danger", () => {
          const choice = { kind: "withdrawal", discipline: null, performance_id: row.id, value: { reason: "error" } };
          if (save({ choices: [choice] }, line)) frame.close();
        }),
      ),
    );
  }

  // ---- Records du Dashboard --------------------------------------------------
  function openRecords() {
    const data = View.read();
    const frame = openWindow("Partir de mes records");
    const records = [...EVENTS.strength, ...EVENTS.running].flatMap((event) => {
      const value = window.luxaFitPerformance.getAmount(event);
      if (value === null) return [];
      // La date vient du journal ; un record saisi avant lui n'en a pas.
      const dated = window.LuxaTrainingLog.records(event).filter((entry) => entry.value === value).at(-1);
      const isAdded = data.performances.some(({ row, isAlive }) => isAlive && row.event === event && (row.load_kg ?? row.seconds) === value);
      return [{ event, value, on: dated?.on ?? null, isAdded }];
    });
    // Stations de la course gardée par le Dashboard.
    records.push(
      ...Hyrox.raceRecords().map((record) => ({
        ...record,
        isAdded: data.performances.some(({ row, isAlive }) => isAlive && row.event === record.event && row.seconds === record.value && Hyrox.belongs(row, record)),
      })),
    );
    if (!records.length) {
      const link = el("a", "btn btn-outline", "Ouvrir mon Dashboard");
      link.href = "dashboard.html#saisie";
      frame.body.append(
        el("p", "ranking-lead", "Ton Dashboard ne contient encore aucun record en force ou en course, ni aucun temps de station HYROX."),
        actions(button("Ajouter une performance", "btn btn-primary", () => openAdd()), link),
      );
      return;
    }
    const list = el("ul", "ranking-records");
    records.forEach((record) => {
      const isLift = View.disciplineOf(record.event) === "strength";
      const mark = View.formatMark(isLift ? { load_kg: record.value } : { seconds: record.value });
      const item = el("li");
      const words = el("div");
      const missing = [record.on ? null : "date", isLift ? "poids du jour" : null, record.context ? "compétition" : "conditions"].filter(Boolean);
      words.append(
        el("strong", "", `${View.EVENT_NAMES[record.event]} · ${mark}${record.context ? " · HYROX" : ""}`),
        el("span", "ranking-help", `${record.on ? `${View.formatDay(record.on)}. ` : ""}${record.isAdded ? "Déjà dans tes classements." : `À compléter : ${View.enumerate(missing)}.`}`),
      );
      item.append(words);
      if (!record.isAdded) {
        const add = button("Compléter", "btn btn-outline", () => openAdd({ record }));
        add.setAttribute("aria-label", `Compléter ${View.EVENT_NAMES[record.event]}, ${mark}`);
        item.append(add);
      }
      list.append(item);
    });
    frame.body.append(el("p", "ranking-lead", "Choisis un record, puis complète ce qui manque. Rien n'est ajouté sans toi."), list);
  }

  // ---- Catégorie et distances ------------------------------------------------
  const categoryChoice = (category) => ({ kind: "category", discipline: null, performance_id: null, value: { category } });

  function openCategory() {
    const { category, performances } = View.read();
    const other = category === "homme" ? "femme" : "homme";
    const affected = performances.filter(({ row, isAlive }) => isAlive && row.category === category).length;
    const frame = openWindow("Changer de catégorie");
    const line = errorLine();
    const effect =
      affected > 1
        ? `Tes ${affected} performances enregistrées dans la catégorie ${View.CATEGORIES[category]} restent visibles, mais ne compteront plus dans ton classement actuel.`
        : affected
          ? `Ta performance enregistrée dans la catégorie ${View.CATEGORIES[category]} reste visible, mais ne comptera plus dans ton classement actuel.`
          : "Tes prochaines performances seront comparées aux repères de cette catégorie.";
    frame.body.append(
      el("p", "ranking-lead", `Passer à la catégorie ${View.CATEGORIES[other]} ? ${effect} Tu pourras revenir en arrière. Rien n'est effacé.`),
      line,
      actions(
        button("Annuler", "btn btn-outline", frame.close),
        button(`Passer à ${View.CATEGORIES[other]}`, "btn btn-primary", () => {
          if (save({ choices: [categoryChoice(other)] }, line)) frame.close();
        }),
      ),
    );
  }

  // Cases des distances, partagées avec la première visite.
  function distanceBoxes(chosen) {
    const row = el("div", "ranking-pills");
    EVENTS.running.forEach((event) => {
      const pill = el("label", "ranking-pill");
      const input = el("input");
      Object.assign(input, { type: "checkbox", value: event, checked: chosen.includes(event) });
      pill.append(input, el("span", "", View.EVENT_NAMES[event]));
      row.append(pill);
    });
    return { node: row, read: () => [...row.querySelectorAll(":checked")].map((input) => input.value) };
  }
  function openDistances() {
    const { distances } = View.read();
    const frame = openWindow("Mes distances");
    const line = errorLine();
    const boxes = distanceBoxes(distances);
    const group = el("fieldset", "ranking-choice");
    group.append(el("legend", "", "Quelles distances comptent dans ton rang de course ?"), boxes.node);
    frame.body.append(
      group,
      el("p", "ranking-help", "Ton rang de course est la moyenne des distances choisies. Les autres temps restent gardés."),
      line,
      actions(
        button("Annuler", "btn btn-outline", frame.close),
        button("Enregistrer", "btn btn-primary", () => {
          const events = boxes.read();
          if (!events.length) {
            line.textContent = "Choisis au moins une distance.";
            return;
          }
          if (events.join() === distances.join() || save({ choices: [distancesChoice(events)] }, line)) frame.close();
        }),
      ),
    );
  }

  window.LuxaRankingForm = Object.freeze({
    openWindow, openAdd, openConfirm, openWithdraw, openRecords, openCategory, openDistances,
    distanceBoxes, pills, field, save, errorLine, categoryChoice, distancesChoice, previews, refresh, close,
  });
})();
