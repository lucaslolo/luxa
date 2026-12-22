// Saisie des durées par listes : heures, puis minutes, puis secondes.
// Le clavier numérique des téléphones n'a pas de « : » : chaque champ texte
// de durée (attribut data-duration) est donc remplacé à l'écran par des listes
// déroulantes. Le champ d'origine reste dans le formulaire, masqué, et garde
// exactement le même format : les modules continuent de lire input.value et
// d'écouter ses événements « input » et « change ».
//   data-duration="ms"   : mm:ss (les heures sont converties en minutes)
//   data-duration="hms"  : h:mm:ss
//   data-duration="auto" : mm:ss sous une heure, h:mm:ss au-delà
//   data-duration-parts="ms" : seulement les minutes (0 à 99) et les secondes
//   data-duration-hours="24" : heures proposées, 9 au plus sans cet attribut
// Un champ vide correspond à 0 h 00 min 00 s.
(() => {
  const SELECTOR = "input[data-duration]";
  const MODES = ["ms", "hms", "auto"];
  const MAX_HOURS = 9;
  const valueDescriptor = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value");
  const readValue = (input) => valueDescriptor.get.call(input);
  const writeValue = (input, value) => valueDescriptor.set.call(input, value);
  const pad = (number) => String(number).padStart(2, "0");

  // « mm:ss » ou « h:mm:ss » -> secondes (0 si vide ou illisible).
  function parse(text) {
    const parts = String(text ?? "").trim().split(":");
    if (parts.length < 2 || parts.length > 3 || parts.some((part) => !/^\d{1,4}$/.test(part))) return 0;
    return parts.map(Number).reduce((total, number) => total * 60 + number, 0);
  }

  function format(total, mode) {
    if (!total) return "";
    const hours = Math.floor(total / 3600);
    const minutes = Math.floor((total % 3600) / 60);
    const seconds = total % 60;
    if (mode === "hms" || (mode === "auto" && hours)) return `${hours}:${pad(minutes)}:${pad(seconds)}`;
    return `${pad(hours * 60 + minutes)}:${pad(seconds)}`;
  }

  // Nom accessible du champ : son aria-label, sinon le texte de son libellé.
  function baseName(input) {
    const own = input.getAttribute("aria-label");
    if (own) return own;
    const label = input.labels?.[0];
    if (!label) return "Durée";
    const clone = label.cloneNode(true);
    clone.querySelectorAll(".performance-input-wrap, .duration-picker, small").forEach((node) => node.remove());
    return clone.textContent.replace(/\s+/g, " ").trim() || "Durée";
  }

  function createSelect(name, max, pretty) {
    const select = document.createElement("select");
    select.className = "duration-picker-select";
    select.setAttribute("aria-label", name);
    for (let value = 0; value <= max; value += 1) {
      select.append(new Option(pretty(value), String(value)));
    }
    return select;
  }

  // Choisit une valeur, en ajoutant l'option si elle dépasse la liste
  // (ancien chrono de plus de 9 h, par exemple).
  function setSelect(select, value) {
    if (![...select.options].some((option) => option.value === String(value))) {
      select.append(new Option(String(value), String(value)));
    }
    select.value = String(value);
  }

  function part(select, unit) {
    const wrap = document.createElement("span");
    wrap.className = "duration-picker-part";
    const text = document.createElement("span");
    text.className = "duration-picker-unit";
    text.setAttribute("aria-hidden", "true");
    text.textContent = unit;
    wrap.append(select, text);
    return wrap;
  }

  function enhance(input) {
    if (!(input instanceof HTMLInputElement) || input.dataset.durationReady === "true") return;
    input.dataset.durationReady = "true";
    const mode = MODES.includes(input.dataset.duration) ? input.dataset.duration : "auto";
    const withHours = input.dataset.durationParts !== "ms";
    // Les listes produisent toujours un format valide : seule l'obligation
    // de saisir un temps reste à vérifier, sur la liste des minutes.
    const required = input.required;
    input.required = false;
    input.removeAttribute("pattern");
    input.classList.add("duration-source");
    input.tabIndex = -1;
    input.setAttribute("aria-hidden", "true");

    const name = baseName(input);
    const hours = withHours ? createSelect(`${name}, heures`, Number(input.dataset.durationHours) || MAX_HOURS, String) : null;
    const minutes = createSelect(`${name}, minutes`, hours ? 59 : 99, pad);
    const seconds = createSelect(`${name}, secondes`, 59, pad);
    const picker = document.createElement("span");
    picker.className = "duration-picker";
    picker.setAttribute("role", "group");
    picker.setAttribute("aria-label", name);
    if (hours) picker.append(part(hours, "h"));
    picker.append(part(minutes, "min"), part(seconds, "s"));
    input.before(picker);

    const validate = (total) => {
      minutes.setCustomValidity(required && !total ? "Choisis un temps." : "");
    };

    // Champ -> listes (valeur chargée ou modifiée par un module).
    function fromInput() {
      const total = parse(readValue(input));
      let hourValue = Math.floor(total / 3600);
      let minuteValue = Math.floor((total % 3600) / 60);
      if (!hours) {
        minuteValue += hourValue * 60;
        hourValue = 0;
      }
      if (hours) setSelect(hours, hourValue);
      setSelect(minutes, minuteValue);
      setSelect(seconds, total % 60);
      validate(total);
    }

    // Listes -> champ, puis mêmes événements qu'une saisie au clavier.
    function toInput() {
      const total = (hours ? Number(hours.value) * 3600 : 0) + Number(minutes.value) * 60 + Number(seconds.value);
      writeValue(input, format(total, mode));
      validate(total);
      input.dispatchEvent(new Event("input", { bubbles: true }));
      input.dispatchEvent(new Event("change", { bubbles: true }));
    }

    [hours, minutes, seconds].filter(Boolean).forEach((select) => {
      select.addEventListener("change", toInput);
    });
    // Une valeur écrite par un module (chargement, synchronisation) met les
    // listes à jour ; le focus demandé sur le champ va à la première liste.
    Object.defineProperty(input, "value", {
      configurable: true,
      get: () => readValue(input),
      set: (value) => {
        writeValue(input, value);
        fromInput();
      },
    });
    input.focus = (options) => (hours || minutes).focus(options);
    input.form?.addEventListener("reset", () => setTimeout(fromInput));
    fromInput();
  }

  function scan(root) {
    if (root instanceof HTMLInputElement && root.matches(SELECTOR)) enhance(root);
    root.querySelectorAll?.(SELECTOR).forEach(enhance);
  }

  scan(document);
  // Champs créés plus tard (tableau des splits HYROX, validation de séance).
  new MutationObserver((records) => {
    records.forEach((record) => {
      record.addedNodes.forEach((node) => {
        if (node.nodeType === Node.ELEMENT_NODE) scan(node);
      });
    });
  }).observe(document.body, { childList: true, subtree: true });
})();
