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

  function render() {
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

  input("kind").replaceChildren(...Object.entries(Log.VITALS).map(([kind, { label }]) => new Option(label, kind)));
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
  window.addEventListener("luxafit:trainingchange", render);
  window.addEventListener("storage", (event) => {
    if (event.key === null || event.key === Log.STORAGE_KEY) render();
  });
})();
