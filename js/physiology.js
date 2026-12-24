// Dashboard · « Mes indicateurs physiologiques » : seuils, VMA et fréquences
// cardiaques. Chaque mesure garde son unité, sa date et sa provenance, et
// s'ajoute aux précédentes (journal, LuxaTrainingLog.addVital). Une estimation
// est toujours signalée. Les fréquences
// cardiaques et les seuils en bpm donnent la plage des séances de course
// (js/heart-rate.js), si le membre l'a choisi.
(() => {
  const Log = window.LuxaTrainingLog;
  const section = document.querySelector("[data-vitals]");
  if (!section) return;
  if (!Log) throw new Error("Les indicateurs physiologiques nécessitent js/training-log.js.");

  const form = section.querySelector("[data-vitals-form]");
  const list = section.querySelector("[data-vitals-list]");
  const status = section.querySelector("[data-vitals-status]");
  const input = (name) => form.elements.namedItem(name);
  const paceField = input("pace").closest("label");
  const valueField = input("value").closest("label");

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
  const formatDay = (iso) => new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long", year: "numeric" }).format(new Date(`${iso}T12:00:00`));
  const formatPace = (seconds) => `${Math.floor(seconds / 60)}:${String(Math.round(seconds % 60)).padStart(2, "0")}`;
  const formatValue = ({ value, unit }) => `${unit === "min/km" ? formatPace(value) : new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 1 }).format(value)} ${unit}`;
  function setStatus(message, state) {
    status.textContent = message;
    status.dataset.state = state;
  }

  // À quoi sert chaque valeur et où la trouver. Les deux premières suffisent.
  const HINTS = {
    fcmax: "Le plus haut que ton cœur atteint, à fond. Tu la trouves dans ta montre, ou à la fin d'une course très dure. Sert à calculer ta plage cardio.",
    fcrepos: "Tes battements par minute au réveil, allongé. Sert à calculer ta plage cardio, avec la FC maximale.",
    sv1: "Au-dessus, tu ne peux plus parler facilement. En bpm, il devient la limite de tes séances faciles. À remplir après un test en laboratoire.",
    sv2: "Au-dessus, tu ne tiens plus longtemps. En bpm, il règle tes séances au seuil. À remplir après un test en laboratoire.",
    vma: "Ta vitesse à fond sur environ 6 minutes. Gardée pour suivre tes progrès : elle ne change pas tes séances.",
    lactate: "Très proche de SV2, souvent donné par la montre. Gardé pour suivre tes progrès : il ne change pas tes séances.",
    easy: "L'allure de tes footings et de ta sortie longue dans les programmes Course et HYROX. Avec tes courses Garmin, elle se règle toute seule ; une valeur que tu ajoutes toi-même la remplace.",
    tempo: "L'allure que tu tiens environ une heure. Gardée pour suivre tes progrès : elle ne change pas tes séances.",
  };

  // Les unités proposées dépendent de l'indicateur ; une allure se choisit en
  // minutes et secondes.
  function syncUnit() {
    const isPace = input("unit").value === "min/km";
    paceField.hidden = !isPace;
    valueField.hidden = isPace;
  }
  function syncKind() {
    const units = Object.keys(Log.VITALS[input("kind").value].units);
    input("unit").replaceChildren(...units.map((unit) => new Option(unit, unit)));
    section.querySelector("[data-vitals-hint]").textContent = HINTS[input("kind").value];
    syncUnit();
  }

  function details(entry) {
    const line = el("span", "vital-meta", `${formatDay(entry.on)} · ${Log.SOURCES[entry.source]}`);
    if (entry.source === "estimation") line.classList.add("is-estimated");
    return line;
  }
  // Retrait d'une saisie erronée, confirmé par un deuxième clic.
  function removeButton(entry, label) {
    const button = el("button", "vital-remove", "Retirer");
    button.type = "button";
    button.setAttribute("aria-label", `Retirer ${label} du ${formatDay(entry.on)} : ${formatValue(entry)}`);
    button.addEventListener("click", () => {
      if (button.dataset.confirm !== "true") {
        button.dataset.confirm = "true";
        button.textContent = "Confirmer le retrait";
        button.setAttribute("aria-label", `Confirmer le retrait de ${label} du ${formatDay(entry.on)}`);
        return;
      }
      Log.removeVital(entry.id);
      setStatus(`${label} : mesure du ${formatDay(entry.on)} retirée.`, "info");
      input("kind").focus();
    });
    return button;
  }

  // Ce que ces chiffres donnent aujourd'hui : la plage, ou ce qui manque.
  const rangeText = ({ low, high }) => (low ? `${low} à ${high} bpm` : `${high} bpm au plus`);
  function renderUse() {
    const Heart = window.LuxaHeartRate;
    const { easy, threshold } = Heart.ranges();
    const lines = [];
    if (hasHeartIssue()) lines.push("Ton profil signale un problème cardiaque ou de tension : aucune plage n'est proposée. Demande la tienne à ton médecin.");
    else if (!easy && !threshold) lines.push("Aucune plage pour l'instant : ajoute ta FC maximale et ta FC au repos, mesurées. Une estimation d'après l'âge ne suffit pas.");
    else {
      if (easy) lines.push(`Séances faciles : ${rangeText(easy)}.`);
      if (threshold) lines.push(`Séances au seuil : ${rangeText(threshold)}.`);
      lines.push(Heart.isOn() ? "Cette plage s'affiche avant tes séances Course et HYROX." : "Pour la voir avant tes séances, active « Ma fréquence cardiaque » sur la page de ton programme Course ou HYROX.");
    }
    section.querySelector("[data-vitals-use]").replaceChildren(el("p", "coach-box-title", "Ta plage cardio"), ...lines.map((line) => el("p", "", line)));
  }
  const hasHeartIssue = () => window.LuxaAthleteProfile.load().profile.limitations.includes("cardio");

  // ---- Valeurs de la montre Garmin (propriétaire du site seulement) -------------
  // Rien n'est enregistré sans le geste du membre : il garde les valeurs justes.
  const watchBox = section.querySelector("[data-vitals-watch]");
  function hideWatch() {
    watchBox.replaceChildren();
    watchBox.hidden = true;
  }
  // Valeurs lues dans les 3 dernières courses, sauf celles déjà notées.
  async function readWatch(runs) {
    const Garmin = window.LuxaGarminRuns;
    const files = await Promise.all(runs.slice(0, 3).map(async ({ id }) => window.LuxaRunFile.read(await Garmin.file(id))));
    const all = runs.map(({ start, meters }) => ({ date: new Date(start), km: meters / 1000 }));
    const { heart, thresholds } = window.LuxaRunAnalysis.analyse({ runs: files, all });
    const rest = files.map(({ watch }) => watch.rest).find(Boolean);
    return [
      ["fcmax", heart.isKnown && heart.max, "montre"],
      ["fcrepos", rest, "montre"],
      ["lactate", thresholds.lactate?.hr, "montre"],
      ["sv1", thresholds.sv1?.middle, "estimation"],
      ["sv2", thresholds.sv2?.middle, "estimation"],
    ].filter(([kind, value]) => value && Log.vitals(kind).at(-1)?.value !== value);
  }
  function offerValues(values, day) {
    const note = el("p", "dashboard-status");
    note.setAttribute("role", "status");
    if (!values.length) {
      note.textContent = "Rien de nouveau : les valeurs de ta montre sont déjà notées.";
      watchBox.replaceChildren(note);
      return;
    }
    const choices = values.map(([kind, value, source]) => {
      const label = el("label", "vital-choice");
      const box = document.createElement("input");
      box.type = "checkbox";
      // Une estimation, ou la FC au repos réglée dans la montre, peut être loin
      // de la vraie valeur : le membre la coche lui-même.
      box.checked = source === "montre" && kind !== "fcrepos";
      label.append(box, el("span", "", `${Log.VITALS[kind].label} : ${source === "estimation" ? "≈ " : ""}${value} bpm (${Log.SOURCES[source].toLowerCase()})`));
      return { label, box, entry: { kind, value, unit: "bpm", on: day, source } };
    });
    const button = el("button", "btn btn-primary", "Ajouter les valeurs cochées");
    button.type = "button";
    button.addEventListener("click", () => {
      const chosen = choices.filter(({ box }) => box.checked);
      delete note.dataset.state;
      if (!chosen.length) {
        note.textContent = "Coche au moins une valeur.";
        return;
      }
      try {
        if (!chosen.every(({ entry }) => Log.addVital(entry))) throw new Error("Mesure refusée.");
        hideWatch();
        setStatus("Valeurs de ta montre ajoutées. Tu peux les retirer dans la liste.", "success");
      } catch (error) {
        console.warn("Valeurs de la montre non enregistrées.", error);
        note.textContent = "Impossible d'enregistrer dans ce navigateur.";
        note.dataset.state = "error";
      }
    });
    watchBox.replaceChildren(
      el("p", "coach-box-title", "Trouvé dans ta montre"),
      el("p", "", "Vérifie chaque valeur. Coche la FC au repos seulement si elle ressemble à tes battements au réveil : avec la FC maximale, elle donne ta plage cardio."),
      ...choices.map(({ label }) => label),
      button,
      note,
    );
    choices[0].box.focus();
  }

  // Garmin n'est interrogé que si la rubrique est à l'écran, pas à chaque
  // ouverture de « Mes données ».
  let isSeen = false;
  let member = null;
  async function renderWatch() {
    if (!isSeen) return;
    const id = window.LuxaAccount?.getState().user?.id ?? null;
    if (id === member) return;
    member = id;
    hideWatch();
    if (!id) return;
    // Erreur de Garmin : la page « Progression » l'explique, ici rien ne s'affiche.
    const runs = await window.LuxaGarminRuns.list().catch(() => null);
    if (!runs?.length || member !== id || hasHeartIssue()) return;
    const button = el("button", "btn btn-outline", "Remplir avec ma montre Garmin");
    button.type = "button";
    const note = el("p", "dashboard-status");
    note.setAttribute("role", "status");
    button.addEventListener("click", async () => {
      button.disabled = true;
      delete note.dataset.state;
      note.textContent = "Lecture de tes dernières courses…";
      try {
        const values = await readWatch(runs);
        if (member === id) offerValues(values, runs[0].start.slice(0, 10));
      } catch (error) {
        button.disabled = false;
        note.textContent = error.readable ? error.message : "Impossible de lire tes dernières courses.";
        note.dataset.state = "error";
      }
    });
    watchBox.replaceChildren(el("p", "", "Ta montre connaît déjà une partie de ces valeurs. Tu choisis lesquelles garder."), button, note);
    watchBox.hidden = false;
  }

  function render() {
    renderUse();
    const cards = Object.entries(Log.VITALS).flatMap(([kind, { label }]) => {
      const entries = Log.vitals(kind).reverse();
      if (!entries.length) return [];
      const [latest, ...older] = entries;
      const card = el("li", "vital-card");
      card.append(el("p", "vital-name", label), el("p", "vital-value", `${latest.source === "estimation" ? "≈ " : ""}${formatValue(latest)}`), details(latest), removeButton(latest, label));
      if (older.length) {
        const history = el("details", "vital-history");
        history.append(el("summary", "", `${older.length} valeur${older.length > 1 ? "s" : ""} précédente${older.length > 1 ? "s" : ""}`));
        const items = el("ul");
        older.forEach((entry) => {
          const item = el("li");
          item.append(el("strong", "", `${entry.source === "estimation" ? "≈ " : ""}${formatValue(entry)}`), details(entry), removeButton(entry, label));
          items.append(item);
        });
        history.append(items);
        card.append(history);
      }
      return [card];
    });
    list.replaceChildren(...cards);
    list.hidden = !cards.length;
  }

  // Les deux valeurs les plus utiles d'abord.
  input("kind").replaceChildren(...Object.keys(HINTS).map((kind) => new Option(Log.VITALS[kind].label, kind)));
  input("source").replaceChildren(new Option("Choisis une provenance", ""), ...Object.entries(Log.SOURCES).map(([source, label]) => new Option(label, source)));
  input("on").max = today();
  input("on").value = today();
  syncKind();
  input("kind").addEventListener("change", syncKind);
  input("unit").addEventListener("change", syncUnit);

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const kind = input("kind").value;
    const unit = input("unit").value;
    const isPace = unit === "min/km";
    const [min, max] = Log.VITALS[kind].units[unit];
    const raw = input(isPace ? "pace" : "value").value;
    const value = isPace ? raw.split(":").reduce((sum, part) => sum * 60 + Number(part), 0) : Number(raw);
    if (!raw || !(value >= min && value <= max)) {
      const show = (amount) => (isPace ? formatPace(amount) : amount);
      setStatus(`Indique une valeur entre ${show(min)} et ${show(max)} ${unit}.`, "error");
      input(isPace ? "pace" : "value").focus();
      return;
    }
    if (!input("on").value || input("on").value > today()) {
      setStatus("Indique la date de la mesure, au plus tard aujourd'hui.", "error");
      input("on").focus();
      return;
    }
    if (!input("source").value) {
      setStatus("Indique d'où vient cette valeur : test, laboratoire, montre ou estimation.", "error");
      input("source").focus();
      return;
    }
    try {
      const saved = Log.addVital({ kind, value, unit, on: input("on").value, source: input("source").value });
      if (!saved) throw new Error("Mesure refusée.");
      input("value").value = "";
      input("pace").value = "";
      input("source").value = "";
      setStatus(`${Log.VITALS[kind].label} : ${formatValue(saved)} enregistré. Les anciennes valeurs sont gardées.`, "success");
    } catch (error) {
      console.warn("Indicateur non enregistré.", error);
      setStatus("Impossible d'enregistrer cette mesure dans ce navigateur.", "error");
    }
  });

  render();
  const observer = new IntersectionObserver((entries) => {
    if (!entries.some((entry) => entry.isIntersecting)) return;
    observer.disconnect();
    isSeen = true;
    renderWatch();
  });
  observer.observe(section);
  window.addEventListener("luxafit:accountchange", renderWatch);
  window.addEventListener("luxafit:profilechange", renderUse);
  window.addEventListener("luxafit:trainingchange", render);
  window.addEventListener("storage", (event) => {
    if (event.key === null || event.key === Log.STORAGE_KEY) render();
  });
})();
