// Page Nutrition : programme validé (objectif, poids cible), cible du jour en
// calories et en macros. Le menu du jour et les pesées sont rendus dans les
// conteneurs [data-nutrition-menu] et [data-nutrition-weigh] (voir renderAll).
// Poids et allergies sont des données de santé : jamais journalisées.
(() => {
  const Nutrition = window.LuxaNutrition;
  const Science = window.LuxaNutritionScience;
  const Profile = window.LuxaAthleteProfile;
  const Log = window.LuxaTrainingLog;
  const Lock = window.LuxaProgramLock;

  const questionnaire = document.querySelector("[data-program-questionnaire]");
  const bar = document.querySelector("[data-program-lock]");
  const statusEl = document.querySelector("[data-nutrition-status]");
  const targetEl = document.querySelector("[data-nutrition-target]");
  const menuEl = document.querySelector("[data-nutrition-menu]");
  const weighEl = document.querySelector("[data-nutrition-weigh]");
  // Avant 18 ans : des conseils généraux à la place du programme.
  const adviceEl = document.querySelector("[data-nutrition-advice]");
  const adultEls = document.querySelectorAll("[data-nutrition-adult]");
  const Meals = window.LuxaMeals;
  if (!Nutrition || !Science || !Profile || !Log || !Lock || !questionnaire || !bar || !targetEl) return;

  const MIN_KG = 30;
  const MAX_KG = 300;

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

  const pad = (value) => String(value).padStart(2, "0");
  const todayISO = () => {
    const now = new Date();
    return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  };

  const fmtKg = (kg) => Number(kg).toLocaleString("fr-FR", { maximumFractionDigits: 1 });

  function longDate(iso) {
    const [year, month, day] = iso.split("-").map(Number);
    return new Date(year, month - 1, day).toLocaleDateString("fr-FR", {
      day: "numeric",
      month: "long",
      year: "numeric",
    });
  }

  // Profil réellement enregistré, tel que stocké : jamais les valeurs par défaut.
  function readProfile() {
    try {
      if (!Profile.load().saved) return null;
      const raw = JSON.parse(localStorage.getItem(Profile.STORAGE_KEY));
      return raw && typeof raw === "object" ? raw : null;
    } catch {
      return null;
    }
  }

  const compute = (profile, settings, since) =>
    Science.targets({
      profile,
      weighIns: Nutrition.load().weighIns,
      settings,
      since,
      today: todayISO(),
    });

  // Poids actuel (dernière pesée, sinon profil) ou null si le profil manque.
  function currentWeight() {
    const profile = readProfile();
    return profile ? Number(Science.currentWeight(profile, Nutrition.load().weighIns, todayISO())) : null;
  }

  // Raison de n'afficher aucun chiffre : « mineur », « mesures » ou null.
  const blockedReason = () => {
    const profile = readProfile();
    return profile ? Science.blocked(profile, currentWeight()) : null;
  };
  const CHECK_MEASURES = "Vérifie ton poids et ta taille : ensemble, ils ne sont pas cohérents, et le calcul serait faux.";
  const SEE_A_PRO = "Parles-en à un professionnel de santé (médecin ou diététicien).";
  const lowTarget = (profile) => `Vise au moins ${fmtKg(Science.minCutTarget(profile))} kg : en dessous, LUXA FIT n'organise pas de perte de poids.`;
  // Raisons de Science.cutBlock, sur un programme de sèche en cours.
  const SUSPENDED = {
    maigreur: () => `Déficit suspendu : à ton poids actuel, LUXA FIT n'organise pas de perte de poids. Ta cible couvre ta dépense estimée. ${SEE_A_PRO}`,
    "cible-basse": (profile) =>
      `Déficit suspendu : ton poids cible est trop bas. ${lowTarget(profile)} Ta cible du jour couvre ta dépense estimée ; pour reprendre, abandonne ce programme et choisis un autre poids. ${SEE_A_PRO}`,
    "cible-atteinte": () =>
      "Cible atteinte : le déficit s'arrête et ta cible couvre ta dépense estimée. Tu peux passer en maintien en abandonnant ce programme puis en le recréant.",
  };

  const profileReady = () => currentWeight() !== null;
  const allergiesReady = () => Boolean(Nutrition.load().allergiesConfirmed);

  // ---- Questionnaire ---------------------------------------------------------
  const radios = [];
  let weightInput;
  let autoFilled = false;

  function buildQuestionnaire() {
    const fieldset = el("fieldset", "hyrox-profile-controls nutrition-mode");
    fieldset.append(el("legend", "", "Objectif"));
    const group = el("div", "nutrition-mode-options");
    Object.entries(Science.MODES).forEach(([key, label], index) => {
      const wrap = el("label", "nutrition-mode-option");
      const radio = document.createElement("input");
      radio.type = "radio";
      radio.name = "nutrition-mode";
      radio.value = key;
      if (index === 0) radio.checked = true;
      radios.push(radio);
      wrap.append(radio, el("span", "", label));
      group.append(wrap);
    });
    fieldset.append(group);

    const field = el("label", "performance-field");
    field.append("Poids cible (kg)");
    const inputWrap = el("span", "performance-input-wrap");
    weightInput = document.createElement("input");
    weightInput.type = "number";
    weightInput.inputMode = "decimal";
    weightInput.step = "0.1";
    weightInput.min = String(MIN_KG);
    weightInput.max = String(MAX_KG);
    inputWrap.append(weightInput);
    field.append(inputWrap);

    const footer = el("div", "dashboard-form-footer hyrox-validate-footer");
    footer.append(
      el(
        "p",
        "",
        "Une fois validé, le programme est enregistré : pour en créer un autre, il faudra d'abord l'abandonner.",
      ),
    );
    const button = el("button", "btn btn-primary", "Valider mon programme Nutrition ");
    button.type = "button";
    button.append(el("span", "", "↗"));
    button.addEventListener("click", validate);
    footer.append(button);

    questionnaire.append(fieldset, field, footer);
    radios.forEach((radio) => radio.addEventListener("change", syncWeightField));
  }

  const selectedMode = () => (radios.find((radio) => radio.checked) || radios[0]).value;

  // Maintien : poids cible = poids actuel, en lecture seule.
  function syncWeightField() {
    if (!weightInput) return;
    if (selectedMode() === "maintien") {
      const weight = currentWeight();
      weightInput.value = weight === null ? "" : String(weight);
      weightInput.readOnly = true;
      autoFilled = true;
    } else {
      weightInput.readOnly = false;
      if (autoFilled) weightInput.value = "";
      autoFilled = false;
    }
  }

  function validate() {
    if (!profileReady() || !allergiesReady()) {
      setStatus("Complète d'abord les étapes ci-dessus.", "error");
      return;
    }
    const blocked = blockedReason();
    if (blocked) {
      setStatus(blocked === "mesures" ? CHECK_MEASURES : SEE_A_PRO, "error");
      return;
    }
    const mode = selectedMode();
    const weight = currentWeight();
    const targetKg = Math.round(Number(weightInput.value) * 10) / 10;
    if (!weightInput.value || !Number.isFinite(targetKg) || targetKg < MIN_KG || targetKg > MAX_KG) {
      setStatus(`Indique un poids cible entre ${MIN_KG} et ${MAX_KG} kg.`, "error");
      weightInput.focus();
      return;
    }
    if (mode === "masse" && targetKg <= weight) {
      setStatus("En prise de masse, ton poids cible doit dépasser ton poids actuel.", "error");
      weightInput.focus();
      return;
    }
    if (mode === "seche" && targetKg >= weight) {
      setStatus("En sèche, ton poids cible doit être sous ton poids actuel.", "error");
      weightInput.focus();
      return;
    }
    const unsafe = mode === "seche" ? Science.cutBlock(readProfile(), weight, targetKg) : null;
    if (unsafe) {
      setStatus(
        unsafe === "maigreur"
          ? `LUXA FIT ne propose pas de sèche à ton poids actuel. Choisis le maintien ou la prise de masse. ${SEE_A_PRO}`
          : `${lowTarget(readProfile())} ${SEE_A_PRO}`,
        "error",
      );
      weightInput.focus();
      return;
    }
    Log.activate("nutrition", { mode, targetKg });
    lock.render();
    renderAll();
    setStatus("Programme Nutrition validé et enregistré.", "success");
    lock.reveal();
  }

  // ---- Verrou et checklist ---------------------------------------------------
  const lock = Lock.bind({
    program: "nutrition",
    checklist: [
      {
        label: "Ton profil (sexe, âge, taille, poids, séances)",
        done: profileReady,
        href: "dashboard.html#profil",
        action: "Compléter mon profil",
      },
      {
        label: "Tes allergies et ton régime",
        done: allergiesReady,
        href: "dashboard.html#alimentation",
        action: "Renseigner mon alimentation",
      },
    ],
    lastStep: "Choisis ton objectif et ton poids cible, puis valide ton programme.",
    bar,
    questionnaire: [questionnaire],
    plan: () => `nutrition-${Log.activeProgram("nutrition")?.since || todayISO()}`,
    onAbandon: (reason) => {
      // Seul le programme est abandonné : allergies, régime et pesées restent.
      renderAll();
      syncWeightField();
      setStatus(`${reason === "completed" ? "Programme terminé" : "Programme abandonné"}. Choisis un objectif pour en créer un nouveau.`, "info");
    },
  });

  // ---- Cible du jour ---------------------------------------------------------
  function renderTarget() {
    targetEl.replaceChildren();
    const active = Log.activeProgram("nutrition");
    const profile = active ? readProfile() : null;
    const result = profile ? compute(profile, active.settings, active.since) : null;
    const wrong = Boolean(active) && blockedReason() === "mesures";
    targetEl.hidden = !result && !wrong;
    if (wrong) targetEl.append(el("p", "profile-notice-warning", CHECK_MEASURES));
    if (!result) return;

    const title = el("h3", "nutrition-target-title", "Ma cible du jour");
    const grid = el("dl", "coach-stat-grid nutrition-target-grid");
    [
      ["kcal", String(result.kcal)],
      ["Protéines", `${result.protein} g`],
      ["Glucides", `${result.carbs} g`],
      ["Lipides", `${result.fat} g`],
    ].forEach(([label, value]) => {
      const tile = el("div", "coach-stat");
      tile.append(el("dt", "", label), el("dd", "", value));
      grid.append(tile);
    });
    targetEl.append(title, grid, el("p", "field-hint", `Calculée pour ${fmtKg(result.weight)} kg`));
    if (result.estimate) {
      targetEl.append(el("p", "field-hint", `Cible estimée vers le ${longDate(result.estimate)}`));
    }
    if (result.suspended) {
      targetEl.append(el("p", "profile-notice-warning", SUSPENDED[result.suspended](profile)));
    } else if (result.reached) {
      targetEl.append(
        el(
          "p",
          "field-hint",
          "Cible atteinte : tu peux passer en maintien en abandonnant ce programme puis en le recréant.",
        ),
      );
    }
    if (result.adjustment !== 0) {
      const sign = result.adjustment > 0 ? "+" : "\u2212";
      const amount = Math.abs(result.adjustment).toLocaleString("fr-FR");
      targetEl.append(el("p", "field-hint", `Ajustée de ${sign}${amount} kcal selon tes pesées.`));
    }
    if (result.floored) {
      targetEl.append(el("p", "field-hint", "Ta cible est limitée par un plancher de sécurité."));
    }
  }

  // ---- Menu du jour ----------------------------------------------------------
  let selectedDay = 0;
  let menuFocus = null;
  let dayFocus = null;

  function addDays(iso, count) {
    const [year, month, day] = iso.split("-").map(Number);
    const date = new Date(year, month - 1, day + count);
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  }

  function shortDay(iso) {
    const [year, month, day] = iso.split("-").map(Number);
    const label = new Date(year, month - 1, day).toLocaleDateString("fr-FR", {
      weekday: "short",
      day: "numeric",
    });
    return label.charAt(0).toUpperCase() + label.slice(1);
  }

  const ingredientLine = (item) =>
    item.grams !== undefined ? `${item.grams} g ${item.name}` : `${item.pieces} ${item.name}`;

  function buildPhoto(dish) {
    const figure = el("figure", "meal-photo");
    const placeholder = el("div", "meal-photo-placeholder", dish.name);
    placeholder.hidden = true;
    const img = document.createElement("img");
    img.alt = dish.name;
    img.loading = "lazy";
    img.addEventListener("error", () => {
      img.hidden = true;
      placeholder.hidden = false;
    });
    img.src = `assets/plats/${dish.id}.webp`;
    figure.append(img, placeholder);
    return figure;
  }

  function buildMealCard(entry, date, prefs) {
    const article = el("article", "meal-card");
    article.append(el("h3", "meal-card-title", entry.meal.label));
    if (!entry.dish || !entry.scaled) {
      article.append(el("p", "field-hint", "Aucun plat compatible avec tes allergies et ton régime pour ce repas."));
      const link = el("a", "text-link", "Modifier mon alimentation");
      link.href = "dashboard.html#alimentation";
      article.append(link);
      return article;
    }
    const { dish, scaled } = entry;
    article.append(buildPhoto(dish), el("h4", "meal-card-dish", dish.name));
    const list = el("ul", "meal-ingredients");
    scaled.ingredients.forEach((item) => list.append(el("li", "", ingredientLine(item))));
    article.append(
      list,
      el("p", "meal-macros", `P ${scaled.protein} g · G ${scaled.carbs} g · L ${scaled.fat} g`),
      el("p", "meal-kcal", `${scaled.kcal} kcal`),
    );
    const next = Meals.nextDish(entry.meal.key, dish.id, prefs);
    const button = el("button", "btn btn-secondary meal-swap", "Changer ce plat");
    button.type = "button";
    button.dataset.swap = entry.meal.key;
    button.disabled = !next;
    button.addEventListener("click", () => {
      if (!next) return;
      menuFocus = entry.meal.key;
      try {
        Nutrition.setSwap(date, entry.meal.key, next.id);
      } catch (error) {
        setStatus(error.message, "error");
        return;
      }
      setStatus(`Plat changé : ${next.name}.`, "success");
    });
    article.append(button);
    return article;
  }

  function renderMenu(active, result) {
    if (!menuEl) return;
    menuEl.replaceChildren();
    menuEl.hidden = !(active && result && Meals);
    if (menuEl.hidden) return;

    const state = Nutrition.load();
    const prefs = { allergens: state.allergens, diet: state.diet };
    const today = todayISO();
    const date = addDays(today, selectedDay);
    const targets = { kcal: result.kcal, protein: result.protein, carbs: result.carbs, fat: result.fat };

    menuEl.append(el("h3", "nutrition-menu-title", "Menu du jour"));
    const days = el("div", "nutrition-days");
    days.setAttribute("role", "group");
    days.setAttribute("aria-label", "Choisir le jour du menu");
    for (let index = 0; index < 7; index += 1) {
      const label = index === 0 ? "Aujourd'hui" : shortDay(addDays(today, index));
      const button = el("button", "nutrition-day", label);
      button.type = "button";
      button.setAttribute("aria-pressed", String(index === selectedDay));
      button.addEventListener("click", () => {
        selectedDay = index;
        dayFocus = index;
        setStatus("");
        renderAll();
      });
      days.append(button);
    }
    menuEl.append(days);

    const menu = Meals.dayMenu({ date, since: active.since, prefs, swaps: state.swaps, targets });
    const grid = el("div", "meal-grid");
    menu.forEach((entry) => grid.append(buildMealCard(entry, date, prefs)));
    menuEl.append(grid);

    const sum = (key) => menu.reduce((total, entry) => total + (entry.scaled ? entry.scaled[key] : 0), 0);
    const missing = menu.filter((entry) => !entry.scaled).length;
    const missingNote = missing > 0 ? ` (${missing} repas sans plat compatible)` : "";
    menuEl.append(
      el(
        "p",
        "nutrition-menu-total",
        `Total du jour : ${sum("kcal")} kcal · P ${sum("protein")} g · G ${sum("carbs")} g · L ${sum("fat")} g${missingNote}`,
      ),
      el(
        "p",
        "field-hint",
        `Cible : ${targets.kcal} kcal · P ${targets.protein} g · G ${targets.carbs} g · L ${targets.fat} g`,
      ),
    );

    const gap = sum("kcal") - targets.kcal;
    if (missing === 0 && Math.abs(gap) > 0.1 * targets.kcal) {
      const rounded = Math.round(Math.abs(gap) / 10) * 10;
      menuEl.append(
        el(
          "p",
          "field-hint nutrition-menu-gap",
          gap > 0
            ? `Ton menu dépasse ta cible de ${rounded} kcal.`
            : `Ton menu est sous ta cible de ${rounded} kcal.`,
        ),
      );
    }

    if (dayFocus !== null) {
      const again = days.children[dayFocus];
      dayFocus = null;
      if (again) again.focus();
    }
    if (menuFocus) {
      const again = menuEl.querySelector(`[data-swap="${menuFocus}"]`);
      menuFocus = null;
      if (again && !again.disabled) again.focus();
    }
  }

  // ---- Pesées et courbe ------------------------------------------------------
  const SVG_NS = "http://www.w3.org/2000/svg";
  let weighForm = null;
  let weighInput = null;
  let weighList = null;
  let weighChart = null;

  function svgEl(tag, attrs) {
    const node = document.createElementNS(SVG_NS, tag);
    Object.entries(attrs).forEach(([name, value]) => node.setAttribute(name, String(value)));
    return node;
  }

  const dayNumber = (iso) => {
    const [year, month, day] = iso.split("-").map(Number);
    return Date.UTC(year, month - 1, day) / 86400000;
  };

  function buildChart(weighIns, targetKg) {
    const wrap = el("div", "nutrition-chart");
    if (weighIns.length < 2) {
      wrap.append(el("p", "field-hint", "La courbe apparaît dès ta deuxième pesée."));
      return wrap;
    }
    const first = weighIns[0];
    const last = weighIns[weighIns.length - 1];
    const hasTarget = Number.isFinite(targetKg) && targetKg > 0;
    const values = weighIns.map((entry) => entry.kg).concat(hasTarget ? [targetKg] : []);
    const low = Math.min(...values) - 1;
    const high = Math.max(...values) + 1;
    const width = 320;
    const height = 140;
    const pad = 12;
    const startDay = dayNumber(first.date);
    const span = Math.max(1, dayNumber(last.date) - startDay);
    const x = (iso) => pad + ((dayNumber(iso) - startDay) / span) * (width - 2 * pad);
    const y = (kg) => pad + ((high - kg) / (high - low)) * (height - 2 * pad);

    const label = `Évolution de ton poids : de ${fmtKg(first.kg)} kg à ${fmtKg(last.kg)} kg${
      hasTarget ? `, cible ${fmtKg(targetKg)} kg` : ""
    }`;
    const svg = svgEl("svg", { viewBox: `0 0 ${width} ${height}`, class: "nutrition-chart-svg" });
    svg.setAttribute("role", "img");
    svg.setAttribute("aria-label", label);
    if (hasTarget) {
      svg.append(
        svgEl("line", {
          x1: pad,
          x2: width - pad,
          y1: y(targetKg),
          y2: y(targetKg),
          class: "nutrition-chart-target",
          "stroke-dasharray": "4 4",
        }),
      );
    }
    svg.append(
      svgEl("polyline", {
        points: weighIns.map((entry) => `${x(entry.date).toFixed(1)},${y(entry.kg).toFixed(1)}`).join(" "),
        class: "nutrition-chart-line",
        fill: "none",
      }),
    );
    wrap.append(svg);
    return wrap;
  }

  function saveWeighIn() {
    const active = Log.activeProgram("nutrition");
    const profile = active ? readProfile() : null;
    const before = profile ? compute(profile, active.settings, active.since) : null;
    const raw = String(weighInput.value).trim().replace(",", ".");
    const kg = Number(raw);
    let saved;
    try {
      saved = raw && Number.isFinite(kg) ? Nutrition.addWeighIn(todayISO(), kg) : null;
    } catch (error) {
      setStatus(error.message, "error");
      return;
    }
    if (!saved) {
      setStatus(`Indique un poids entre ${MIN_KG} et ${MAX_KG} kg.`, "error");
      weighInput.focus();
      return;
    }
    weighInput.value = "";
    const after = profile ? compute(profile, active.settings, active.since) : null;
    let message = "Pesée enregistrée.";
    if (before && after) {
      const unsafe = after.suspended !== "cible-atteinte" && after.suspended !== before.suspended;
      if (after.suspended && unsafe) {
        message = `Pesée enregistrée. ${SUSPENDED[after.suspended](profile)}`;
      } else if (after.reached && !before.reached) {
        message = "Cible atteinte !";
      } else if (after.adjustment !== before.adjustment) {
        const down = after.adjustment < before.adjustment;
        const mode = active.settings.mode;
        const reason =
          mode === "seche"
            ? down
              ? "ta perte de poids a ralenti"
              : "tu perds trop vite"
            : mode === "masse"
              ? down
                ? "tu prends trop vite"
                : "ta prise de poids a ralenti"
              : "tu t'éloignes de ton poids de maintien";
        message = `Tes calories passent à ${after.kcal} kcal : ${reason}.`;
      }
    }
    setStatus(message, "success");
    weighInput.focus();
  }

  function buildWeighForm() {
    const section = el("div", "nutrition-weigh-form");
    section.append(el("h3", "nutrition-weigh-title", "Ma pesée de la semaine"));
    const field = el("label", "performance-field");
    field.append("Mon poids aujourd'hui (kg)");
    const inputWrap = el("span", "performance-input-wrap");
    weighInput = document.createElement("input");
    weighInput.type = "number";
    weighInput.inputMode = "decimal";
    weighInput.step = "0.1";
    inputWrap.append(weighInput);
    field.append(inputWrap);
    const button = el("button", "btn btn-primary", "Enregistrer ma pesée");
    button.type = "button";
    button.addEventListener("click", saveWeighIn);
    weighInput.addEventListener("keydown", (event) => {
      if (event.key === "Enter") {
        event.preventDefault();
        saveWeighIn();
      }
    });
    section.append(field, button);
    return section;
  }

  function renderWeigh(active, result) {
    if (!weighEl) return;
    // Poids mal saisi : le formulaire reste là pour corriger la pesée du jour.
    weighEl.hidden = !(active && (result || blockedReason() === "mesures"));
    if (weighEl.hidden) return;
    if (!weighForm) {
      weighForm = buildWeighForm();
      weighList = el("ul", "nutrition-weigh-list");
      weighChart = el("div", "nutrition-chart-slot");
      weighEl.append(weighForm, weighChart, weighList);
    }
    const all = Nutrition.load().weighIns;
    const rawTarget = active.settings.targetKg;
    const targetKg =
      rawTarget === undefined || rawTarget === null || rawTarget === "" ? NaN : Number(rawTarget);
    weighChart.replaceChildren(buildChart(all, targetKg));
    weighList.replaceChildren(
      ...all
        .slice(-8)
        .reverse()
        .map((entry) => el("li", "", `${longDate(entry.date)} : ${fmtKg(entry.kg)} kg`)),
    );
  }

  function renderAll() {
    const active = Log.activeProgram("nutrition");
    const profile = active ? readProfile() : null;
    const result = profile ? compute(profile, active.settings, active.since) : null;
    const minor = blockedReason() === "mineur";
    if (adviceEl) adviceEl.hidden = !minor;
    adultEls.forEach((node) => {
      node.hidden = minor;
    });
    renderTarget();
    renderMenu(active, result);
    renderWeigh(active, result);
  }

  buildQuestionnaire();
  syncWeightField();
  renderAll();
  ["luxafit:nutritionchange", "luxafit:profilechange", "luxafit:trainingchange", "storage"].forEach((name) =>
    window.addEventListener(name, () => {
      renderAll();
      if (!Log.activeProgram("nutrition")) syncWeightField();
    }),
  );
})();
