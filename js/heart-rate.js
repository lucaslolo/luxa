// Fréquence cardiaque des séances de course (Course et HYROX) : choix du
// membre, désactivé au départ, FC maximale et de repos, et plage à tenir.
// La plage est un repère : l'aisance (pouvoir parler) et l'allure restent les
// guides. Règles et sources : README.md, « Fréquence cardiaque en course ».
(() => {
  const Log = window.LuxaTrainingLog;
  if (!Log) throw new Error("La fréquence cardiaque nécessite js/training-log.js.");
  const PROGRAMS = ["running", "hyrox", "hybrid"];
  // Parts de la réserve cardiaque (FC max − FC de repos).
  const EASY = [0.6, 0.7];
  const THRESHOLD = [0.8, 0.9];
  // Écart minimal plausible entre FC max et FC de repos.
  const MIN_RESERVE = 40;

  // ---- Choix du membre ---------------------------------------------------------
  // Gardé dans les réponses du journal (acks), donc synchronisé : la réponse la
  // plus récente compte.
  const ON = "cardio-oui";
  const OFF = "cardio-non";
  function isOn() {
    const acks = Log.acks();
    return Boolean(acks[ON]) && acks[ON] > (acks[OFF] ?? "");
  }

  // ---- Plages ------------------------------------------------------------------
  // Dernière valeur en bpm. Une estimation (formule d'après l'âge) peut se
  // tromper de plus de 10 battements : elle ne donne jamais de plage.
  const latest = (kind) => Log.vitals(kind).filter((entry) => entry.unit === "bpm").at(-1) ?? null;
  const measured = (kind) => {
    const entry = latest(kind);
    return entry && entry.source !== "estimation" ? entry.value : null;
  };
  const heartIssue = () => Boolean(window.LuxaAthleteProfile?.load().profile.limitations.includes("cardio"));

  // { easy: { low, high }, threshold: { low, high } } ; null si inconnue.
  // Un seuil mesuré (SV1, SV2) passe avant le calcul par la réserve.
  function ranges() {
    if (heartIssue()) return { easy: null, threshold: null };
    const [max, rest, sv1, sv2] = ["fcmax", "fcrepos", "sv1", "sv2"].map(measured);
    const known = max && rest && max - rest >= MIN_RESERVE;
    const share = ([low, high]) => (known ? { low: Math.round(rest + (max - rest) * low), high: Math.round(rest + (max - rest) * high) } : null);
    let easy = share(EASY);
    let threshold = share(THRESHOLD);
    if (sv1) easy = { low: easy && easy.low < sv1 ? easy.low : null, high: Math.round(sv1) };
    if (sv2) threshold = { low: Math.round(sv2 * 0.95), high: Math.round(sv2) };
    return { easy, threshold };
  }
  const rangeText = ({ low, high }) => (low ? `${low} à ${high} bpm` : `${high} bpm au plus`);

  // ---- Séances -----------------------------------------------------------------
  // Les clés des exercices disent le type de course ; celles des footings et des
  // sorties longues finissent par « easy ».
  function kindOf({ key, kind }) {
    if (/(^|-)easy$/.test(key) || key === "easy-run" || key === "run-long-race") return "easy";
    if (key === "run-tempo" || key === "hybrid-threshold") return "threshold";
    return kind === "run" && key !== "run-test" ? "fast" : null;
  }

  // Consigne d'une séance, ou null (option coupée, test, séance sans course,
  // plage inconnue).
  function advice(items) {
    if (!isOn() || heartIssue()) return null;
    const kind = items.map(kindOf).find(Boolean);
    if (!kind) return null;
    if (kind === "fast") return "Cardio : suis l'allure, pas ta fréquence cardiaque. Sur des efforts courts, le cœur réagit en retard.";
    const range = ranges()[kind];
    if (!range) return null;
    return kind === "easy"
      ? `Cardio : ${rangeText(range)} sur les parties faciles. En dessous, c'est bien aussi. Au-dessus et tu ne peux plus parler : ralentis, même s'il faut marcher.`
      : `Cardio : ${rangeText(range)} sur la partie au seuil, après 3 à 5 minutes d'effort. L'allure reste ton repère principal.`;
  }

  // ---- Allure des footings ---------------------------------------------------------
  // Secondes par km : la valeur ajoutée par le membre, sinon celle tirée de ses
  // courses Garmin (« Allure des footings » dans les mesures du journal), sinon
  // null : le programme garde alors l'allure tirée des chronos (`usual`). Jamais
  // plus rapide que celle-ci, ni 30 % plus lente.
  function easyPace(usual) {
    if (heartIssue()) return null;
    const entries = Log.vitals("easy");
    const known = entries.findLast((entry) => entry.source !== "montre") ?? entries.at(-1);
    return known ? Math.min(Math.max(known.value, usual), usual * 1.3) : null;
  }

  // Allure qui garde le cœur au milieu de la plage facile, d'après les courses
  // des 6 dernières semaines : la vitesse suit les battements au-dessus du repos
  // (même règle que js/run-analysis.js). Médiane des 8 dernières courses de
  // 20 minutes et plus, sans les jours de séance rapide ; null sous 3 courses.
  const RECENT_DAYS = 42;
  function paceFrom(runs, now = new Date()) {
    const range = ranges().easy;
    const rest = measured("fcrepos");
    if (!range || !rest) return null;
    const goal = range.low ? (range.low + range.high) / 2 : range.high - 5;
    const fastDays = new Set(
      Log.list()
        .filter(({ items }) => items.some((item) => ["fast", "threshold"].includes(kindOf(item))))
        .map(({ date }) => new Date(date).toDateString()),
    );
    const speeds = runs
      .filter(({ start, seconds, hr }) => {
        const date = new Date(start);
        return seconds >= 1200 && hr > rest + 30 && now - date < RECENT_DAYS * 86400000 && !fastDays.has(date.toDateString());
      })
      .sort((a, b) => b.start.localeCompare(a.start))
      .slice(0, 8)
      .map(({ meters, seconds, hr }) => ((meters / seconds) * (goal - rest)) / (hr - rest))
      .sort((a, b) => a - b);
    if (speeds.length < 3) return null;
    const middle = Math.floor(speeds.length / 2);
    return Math.round(1000 / (speeds.length % 2 ? speeds[middle] : (speeds[middle - 1] + speeds[middle]) / 2));
  }

  // Avec un programme Course ou HYROX, l'allure est relue à chaque visite. Un écart de
  // moins de 5 s/km ne change rien.
  async function readWatch() {
    if (heartIssue() || !PROGRAMS.some((program) => Log.activeProgram(program))) return;
    // Erreur de Garmin : la page « Progression » l'explique, l'allure reste.
    const runs = await window.LuxaGarminRuns?.list().catch(() => null);
    const pace = runs && paceFrom(runs);
    const known = Log.vitals("easy").findLast((entry) => entry.source === "montre")?.value;
    if (!pace || Math.abs(pace - (known ?? 0)) < 5) return;
    try {
      Log.addVital({ kind: "easy", value: pace, unit: "min/km", on: today(), source: "montre" });
    } catch (error) {
      console.warn("Allure des footings non enregistrée.", error);
    }
  }

  // Course lue dans le fichier de la montre : { calm, text }. `calm` dit si la
  // moyenne ne dépasse pas la plage du membre ; null si elle n'est pas comparée.
  function review(run, isEasy) {
    if (!isOn() || heartIssue()) return { calm: null, text: "" };
    const { easy } = ranges();
    const parts = [];
    const range = Boolean(isEasy && easy && run.hrAvg);
    if (range) {
      const start = `Cardio : ${run.hrAvg} bpm en moyenne pour ${rangeText(easy)} prévus`;
      if (run.hrAvg > easy.high)
        parts.push(`${start}, c'est trop haut. Si tu ne pouvais pas parler, ralentis la prochaine fois. Si tu parlais facilement, vérifie ta FC max et ta mesure : une montre au poignet peut se tromper.`);
      else parts.push(easy.low && run.hrAvg < easy.low ? `${start} : plus bas, c'est très bien pour une séance facile.` : `${start} : plage tenue.`);
    }
    const max = measured("fcmax");
    if (max && run.hrMax > max) parts.push(`Tu es monté à ${run.hrMax} bpm, plus que ta FC max notée (${max}). Si tu portais une ceinture, mets-la à jour dans « Ma fréquence cardiaque ».`);
    return { calm: range ? run.hrAvg <= easy.high : null, text: parts.join(" ") };
  }

  // ---- Bloc « Ma fréquence cardiaque » -------------------------------------------
  const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  };
  const today = () => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  };
  // D'où vient la FC max, dans les mots du membre.
  const ORIGINS = [
    ["", "Choisis une réponse"],
    ["test", "Atteinte à fond, en test ou en course"],
    ["laboratoire", "Mesurée en laboratoire"],
    ["montre", "Donnée par ma montre"],
    ["estimation", "Calculée avec mon âge"],
  ];

  function stateText() {
    if (heartIssue()) return "Ton profil signale un problème cardiaque ou de tension : aucune plage n'est proposée. Demande la tienne à ton médecin.";
    const { easy, threshold } = ranges();
    const lines = [];
    if (easy) lines.push(`Séances faciles : ${rangeText(easy)}.`);
    if (threshold) lines.push(`Seuil : ${rangeText(threshold)}.`);
    if (!easy) {
      lines.push(
        latest("fcmax")?.source === "estimation"
          ? "Une FC max calculée avec l'âge peut se tromper de plus de 10 battements : aucune plage n'est affichée. Cours en pouvant parler, et note la valeur la plus haute atteinte à fond."
          : "Inscris ta FC max et ta FC de repos pour voir ta plage sur tes séances.",
      );
    } else if (latest("fcmax")?.source === "montre") lines.push("Plage à confirmer : la FC max d'une montre est souvent une estimation.");
    return lines.join(" ");
  }

  function numberField(label, name, [min, max], value) {
    const wrap = el("label", "performance-field", label);
    const box = el("span", "performance-input-wrap");
    const input = document.createElement("input");
    Object.assign(input, { type: "number", name, min, max, step: 1, inputMode: "numeric", value: value ?? "" });
    box.append(input, el("span", "", "bpm"));
    wrap.append(box);
    return wrap;
  }

  function buildForm(mount) {
    const form = el("form", "heart-rate-form");
    form.noValidate = true;
    const [max, rest] = [latest("fcmax"), latest("fcrepos")];
    const bounds = { max: Log.VITALS.fcmax.units.bpm, rest: Log.VITALS.fcrepos.units.bpm };
    const origin = el("label", "performance-field", "D'où vient ta FC max ?");
    const select = el("select", "sbd-level-select");
    select.name = "origin";
    select.append(...ORIGINS.map(([value, text]) => new Option(text, value)));
    select.value = max?.source ?? "";
    origin.append(select);
    const grid = el("div", "performance-input-grid");
    grid.append(numberField("FC max", "max", bounds.max, max?.value), origin, numberField("FC de repos, au réveil", "rest", bounds.rest, rest?.value));
    const submit = el("button", "btn btn-primary", "Enregistrer");
    submit.type = "submit";
    const status = el("p", "dashboard-status");
    status.setAttribute("role", "status");
    form.append(grid, submit, status);

    form.addEventListener("submit", (event) => {
      event.preventDefault();
      const input = (name) => form.elements.namedItem(name);
      const fail = (message, name) => {
        status.textContent = message;
        status.dataset.state = "error";
        input(name).focus();
      };
      const values = { max: input("max").valueAsNumber, rest: input("rest").valueAsNumber };
      for (const [name, label] of [["max", "FC max"], ["rest", "FC de repos"]]) {
        const [low, high] = bounds[name];
        if (!Number.isInteger(values[name]) || values[name] < low || values[name] > high) return fail(`${label} : indique un nombre entier entre ${low} et ${high} bpm.`, name);
      }
      if (values.max - values.rest < MIN_RESERVE) return fail(`Il faut au moins ${MIN_RESERVE} bpm entre ta FC de repos et ta FC max.`, "rest");
      if (!select.value) return fail("Indique d'où vient ta FC max.", "origin");
      try {
        // Seule une valeur nouvelle s'ajoute aux anciennes (Dashboard, « Mes seuils »).
        const save = (kind, known, value, source) => {
          if (known?.value === value && known.source === source) return;
          if (!Log.addVital({ kind, value, unit: "bpm", on: today(), source })) throw new Error("Mesure refusée.");
        };
        const origins = select.value;
        save("fcrepos", rest, values.rest, rest?.value === values.rest ? rest.source : "test");
        save("fcmax", max, values.max, origins);
      } catch (error) {
        console.warn("Fréquence cardiaque non enregistrée.", error);
        return fail("Impossible d'enregistrer dans ce navigateur.", "max");
      }
      render(mount);
      const done = mount.querySelector(".heart-rate-form .dashboard-status");
      done.textContent = "Fréquence cardiaque enregistrée.";
      done.dataset.state = "success";
      mount.querySelector(".heart-rate-form button").focus();
    });
    return form;
  }

  function render(mount) {
    const active = PROGRAMS.some((program) => Log.activeProgram(program));
    const open = mount.querySelector("details")?.open ?? false;
    mount.hidden = !active;
    mount.replaceChildren();
    if (!active) return;
    const on = isOn();
    const details = el("details", "program-more");
    details.open = open;
    const body = el("div", "heart-rate");
    const choice = el("label", "heart-rate-choice");
    const box = document.createElement("input");
    box.type = "checkbox";
    box.checked = on;
    choice.append(box, document.createTextNode("Suivre ma fréquence cardiaque"));
    box.addEventListener("change", () => {
      try {
        Log.acknowledge(box.checked ? ON : OFF);
      } catch (error) {
        console.warn("Choix non enregistré.", error);
      }
      render(mount);
      mount.querySelector('input[type="checkbox"]').focus();
    });
    body.append(
      choice,
      el("p", "field-hint", "Conseillé avec une ceinture cardio. Au poignet, la mesure peut se tromper : sans ceinture, fie-toi à l'allure et cours tes séances faciles en pouvant parler."),
    );
    if (on) {
      const state = el("p", "heart-rate-state", stateText());
      body.append(state);
      if (!heartIssue()) body.append(buildForm(mount), el("p", "field-hint", "La chaleur, la fatigue, le stress et la durée font monter le cœur à la même allure. Avec un traitement qui agit sur le cœur, n'utilise pas ces plages sans l'avis de ton médecin."));
    }
    details.append(el("summary", "program-more-summary", `Ma fréquence cardiaque · ${on ? "suivie" : "non suivie"}`), body);
    mount.append(details);
  }

  document.querySelectorAll("[data-heart-rate]").forEach((mount) => {
    render(mount);
    const refresh = () => render(mount);
    window.addEventListener("luxafit:trainingchange", refresh);
    window.addEventListener("luxafit:profilechange", refresh);
    window.addEventListener("storage", (event) => {
      if (event.key === null || event.key === Log.STORAGE_KEY) refresh();
    });
  });

  if (document.querySelector("[data-heart-rate]")) {
    window.addEventListener("luxafit:accountchange", readWatch);
    readWatch();
  }

  window.LuxaHeartRate = Object.freeze({ isOn, ranges, advice, review, easyPace });
})();
