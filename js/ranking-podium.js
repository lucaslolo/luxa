// Podium des membres (classements.html, lu par js/ranking-page.js). Le classement
// vient tout fait de la base (fonction member_board), qui lit les records du
// Dashboard de ceux qui participent : rien à ressaisir. Il donne la place, le
// pseudonyme et la charge ou le temps. Un membre n'y apparaît que s'il l'a choisi, et
// rien n'est gardé sur l'appareil. Règles, droits et limites : docs/superpowers/specs/
// 2026-12-23-podium-dashboard/README.md.
(() => {
  const View = window.LuxaRankingView;
  const Hyrox = window.LuxaRankingHyrox;
  const Form = window.LuxaRankingForm;
  const { EVENTS } = window.LuxaRankingReference;
  const { el, button, DISCIPLINES, EVENT_NAMES } = View;

  // Compétences classées, dans l'ordre du site. Pas encore de musculation.
  const SKILLS = {
    strength: { total: "Total SBD", ...named(EVENTS.strength) },
    running: named(EVENTS.running),
    hyrox: { hyrox: "Chrono HYROX", ...named(EVENTS.hyrox) },
  };
  function named(events) {
    return Object.fromEntries(events.map((event) => [event, EVENT_NAMES[event]]));
  }
  const groupOf = (skill) => Object.keys(SKILLS).find((key) => Object.hasOwn(SKILLS[key], skill));
  const nameOf = (skill) => SKILLS[groupOf(skill)][skill];
  const GROUPS = { "": "Tous", femme: "Femmes", homme: "Hommes" };
  // Même règle que la table podium_members.
  const PSEUDONYM = /^[A-Za-zÀ-ÖØ-öø-ÿ0-9]+(?:[ ._-][A-Za-zÀ-ÖØ-öø-ÿ0-9]+)*$/;
  const [SHORTEST, LONGEST] = [3, 20];
  const STEPS = 3; // les marches ; les suivants sont en liste

  const START = { skill: "total", category: null, division: null };
  let board = { ...START };
  let owner = null; // membre auquel appartient tout ce qui suit
  let pseudonym; // undefined : pas encore lu ; null : ne participe pas
  let answer = null; // { key, view, rows } ou { key, view, failed }
  let asked = null;
  let isChosen = false; // le membre vient de changer de classement : l'annoncer
  let isOpen = false; // la page a affiché la section pour ce membre
  let isMissing = false; // la migration du podium n'est pas installée

  // ---- Éléments fixes ----------------------------------------------------------
  const node = el("section", "ranking-card ranking-podium");
  const heading = el("h2", "ranking-card-name", "Podium des membres");
  heading.id = "ranking-podium-title";
  node.setAttribute("aria-labelledby", heading.id);
  const controls = el("div", "ranking-podium-controls");
  const list = el("div", "ranking-podium-board");
  const mine = el("div", "ranking-podium-mine");
  const status = el("p", "visually-hidden");
  status.setAttribute("role", "status");
  node.append(heading, controls, list, mine, status);

  // La page retrouve le bouton par cette clé après un nouvel affichage.
  function keyed(item, key) {
    item.dataset.focusKey = `podium-${key}`;
    return item;
  }
  // « Participer » et « Changer de nom » ont la même : l'un remplace l'autre quand
  // la fenêtre se ferme.
  const action = (text, className, key, onClick) => keyed(button(text, className, onClick), key);
  // Tout nouvel affichage passe par ici : le focus reste sur la même commande, ou va
  // au premier bouton du membre si elle a disparu.
  function keepFocus(paint) {
    const focused = node.contains(document.activeElement) ? document.activeElement : null;
    paint();
    if (!focused || focused.isConnected) return;
    (node.querySelector(`[data-focus-key="${focused.dataset.focusKey}"]`) ?? mine.querySelector("button"))?.focus({ preventScroll: true });
  }

  // ---- Choix du classement -----------------------------------------------------
  const isHyrox = () => groupOf(board.skill) === "hyrox";
  // Au départ, le classement du membre : sa catégorie, et la division de sa course.
  function category() {
    const { sex } = window.LuxaAthleteProfile.load().profile;
    return board.category ?? (Object.hasOwn(GROUPS, sex) ? sex : "");
  }
  function division() {
    if (board.division) return board.division;
    try {
      return window.luxaHyroxRaceData.reload().profile.division;
    } catch {
      return "open"; // course illisible : déjà signalé par js/hyrox-race-data.js
    }
  }

  function change(values) {
    Object.assign(board, values);
    isChosen = true;
    draw();
    load();
  }
  function choices(name, options, selected, key, onChoose) {
    const group = el("div", "ranking-tabs");
    group.setAttribute("role", "group");
    group.setAttribute("aria-label", name);
    group.append(
      ...Object.entries(options).map(([value, text]) => {
        const tab = action(text, "ranking-tab", `${key}-${value}`, () => onChoose(value));
        tab.setAttribute("aria-pressed", String(value === selected));
        return tab;
      }),
    );
    return group;
  }
  function drawControls() {
    const select = keyed(el("select"), "skill");
    Object.entries(SKILLS).forEach(([discipline, skills]) => {
      const group = el("optgroup");
      group.label = DISCIPLINES[discipline];
      group.append(...Object.entries(skills).map(([skill, name]) => new Option(name, skill)));
      select.append(group);
    });
    select.value = board.skill;
    select.addEventListener("change", () => change({ skill: select.value }));
    const box = el("div", "ranking-input");
    box.append(select);
    const field = el("label", "ranking-field");
    field.append(el("span", "", "Compétence"), box);

    const filters = el("div", "ranking-podium-filters");
    filters.append(field, choices("Catégorie", GROUPS, category(), "category", (value) => change({ category: value })));
    if (isHyrox()) filters.append(choices("Division", Hyrox.DIVISIONS, division(), "division", (value) => change({ division: value })));
    controls.replaceChildren(filters);
  }

  // ---- Classement --------------------------------------------------------------
  const RULES = {
    total: "Squat, bench et deadlift additionnés : il faut les trois.",
    strength: "Charge la plus lourde, sans tenir compte de l'âge ni du poids.",
    running: "Meilleur temps, sans tenir compte de l'âge.",
    hyrox: "Temps d'une course HYROX en solo.",
  };
  const rule = () => `${RULES[board.skill] ?? RULES[groupOf(board.skill)]} Les records viennent des données de chaque membre : ils ne sont pas vérifiés.`;
  function placeItem(row, index) {
    const isStep = index < STEPS;
    const item = el("li", ["ranking-place", isStep ? `is-step step-${Math.min(row.place, STEPS)}` : "", row.is_me ? "is-me" : ""].filter(Boolean).join(" "));
    const name = el("span", "ranking-place-name", row.pseudonym);
    if (row.is_me) name.append(" ", el("span", "ranking-tag", "Toi"));
    item.append(el("span", "ranking-place-number", row.place), name);
    item.append(el("span", "ranking-event-mark", View.formatMark(row)));
    return item;
  }
  function drawBoard() {
    const isCurrent = answer?.view === viewOf();
    list.setAttribute("aria-busy", String(!isCurrent));
    if (!isCurrent) {
      // L'ancien classement ne reste pas sous les nouveaux choix.
      list.replaceChildren(el("p", "ranking-text", "Chargement du podium…"));
      return;
    }
    if (answer.failed) {
      list.replaceChildren(
        el("p", "ranking-text", "Le podium n'a pas pu être lu. Vérifie ta connexion, puis réessaie."),
        action("Réessayer", "btn btn-outline", "retry", () => {
          answer = null;
          drawBoard();
          load();
        }),
      );
      return;
    }
    const { rows } = answer;
    if (!rows.length) {
      list.replaceChildren(el("p", "ranking-text", "Personne dans ce classement pour l'instant. La première place est libre."), el("p", "ranking-help", rule()));
      return;
    }
    const places = el("ol", "ranking-podium-list");
    // Safari n'annonce plus une liste sans puces.
    places.setAttribute("role", "list");
    places.append(...rows.map(placeItem));
    list.replaceChildren(places, el("p", "ranking-help", rule()));
  }

  // Record du Dashboard qu'il manque pour ce classement, en clair ; "" s'il y est.
  function missingRecord() {
    const { skill } = board;
    const known = (event) => window.luxaFitPerformance.getAmount(event) !== null;
    const mine = (events) => View.enumerate(events.filter((event) => !known(event)).map((event) => `ton ${View.inSentence(event)}`));
    if (skill === "total") return mine(EVENTS.strength);
    if (skill === "hyrox") return known(skill) ? "" : "ton chrono HYROX";
    if (!isHyrox()) return mine([skill]);
    return Hyrox.raceRecords().some(({ event }) => event === skill) ? "" : `ton temps de ${nameOf(skill)}`;
  }
  // Pourquoi un membre qui participe n'est pas dans ce classement.
  function absentText() {
    const { sex } = window.LuxaAthleteProfile.load().profile;
    if (category() && category() !== sex) return "";
    const missing = missingRecord();
    if (missing) return `Pour y entrer, ajoute ${missing} dans « Mes données ».`;
    return `Tu n'y es pas : vérifie ton âge${isHyrox() ? ", ta division" : ""} et ton record dans « Mes données ». Le podium commence à 18 ans.`;
  }
  function drawMine() {
    const text = el("p", "ranking-text");
    const actions = el("div", "ranking-buttons");
    if (pseudonym === undefined) {
      mine.replaceChildren();
      return;
    }
    if (pseudonym === null) {
      text.append("Tu n'y apparais pas : les autres membres ne voient rien de toi.");
      actions.append(action("Participer au podium", "btn btn-primary", "name", openJoin));
    } else {
      text.append("Tu participes sous le nom ", el("strong", "", pseudonym), ".");
      const isAbsent = answer?.view === viewOf() && answer.rows && !answer.rows.some((row) => row.is_me);
      const reason = isAbsent ? absentText() : "";
      if (reason) {
        const dashboard = keyed(el("a", "ranking-link", "Mettre à jour mes records"), "records");
        dashboard.href = "dashboard.html#saisie";
        text.append(` ${reason}`);
        actions.append(dashboard);
      }
      actions.append(action("Changer de nom", "ranking-link", "name", openJoin), action("Quitter le podium", "ranking-link", "leave", leave));
    }
    mine.replaceChildren(text, actions);
  }
  const empty = () => [controls, list, mine].forEach((zone) => zone.replaceChildren());
  function draw() {
    node.hidden = isMissing;
    if (isMissing) empty();
    if (isMissing || !isOpen) return;
    keepFocus(() => {
      drawControls();
      drawBoard();
      drawMine();
    });
  }

  // ---- Lecture -----------------------------------------------------------------
  const request = () => ({
    of_skill: board.skill,
    of_category: category() || null,
    of_division: isHyrox() ? division() : null,
  });
  const viewOf = () => JSON.stringify(request());
  // Le classement est relu quand le choix ou la participation change, et après chaque
  // synchronisation : un record vient peut-être d'arriver dans le compte. En
  // attendant, celui du même choix reste affiché.
  const keyOf = () => JSON.stringify([viewOf(), pseudonym ?? null, window.LuxaAccount.getState().lastSync]);
  const isUninstalled = (error) => ["PGRST202", "PGRST205"].includes(error?.code);
  const attempt = async (call) => {
    try {
      return await call();
    } catch (error) {
      return { data: null, error };
    }
  };

  async function load() {
    const { podium } = window.LuxaAccount;
    const id = owner;
    if (isMissing) return;
    if (pseudonym === undefined) {
      const { data: row, error } = await attempt(podium.entry);
      if (owner !== id) return;
      if (isUninstalled(error)) {
        isMissing = true;
        draw();
        return;
      }
      // Sans réponse, la participation reste inconnue : aucun bouton n'est proposé.
      if (!error) pseudonym = row?.pseudonym ?? null;
    }
    const key = keyOf();
    if ((key === answer?.key && !answer.failed) || key === asked) return keepFocus(drawMine);
    asked = key;
    const view = viewOf();
    const { data: rows, error } = await attempt(() => podium.read(request()));
    // Autre membre, ou autre choix fait entre-temps.
    if (asked !== key || owner !== id) return;
    asked = null;
    isMissing = isUninstalled(error);
    answer = error ? { key, view, failed: true } : { key, view, rows };
    draw();
    if (!error && isChosen) announce(rows);
    isChosen = false;
  }
  function announce(rows) {
    const own = rows.find((row) => row.is_me);
    const name = [nameOf(board.skill), GROUPS[category()], isHyrox() ? Hyrox.DIVISIONS[division()] : null].filter(Boolean).join(", ");
    status.textContent = `${name} : ${rows.length ? `${rows[0].pseudonym} en tête` : "personne pour l'instant"}.${own ? ` Tu es à la place ${own.place}.` : ""}`;
  }

  // ---- Participer --------------------------------------------------------------
  function openJoin() {
    const isMember = pseudonym !== null;
    const input = el("input");
    Object.assign(input, { type: "text", maxLength: LONGEST, value: pseudonym ?? "", autocomplete: "off", spellcheck: false });
    const frame = Form.openWindow(isMember ? "Changer de nom" : "Participer au podium", { isDirty: () => input.value.trim() !== (pseudonym ?? "") });
    const field = Form.field("Ton pseudonyme", input, { help: `De ${SHORTEST} à ${LONGEST} caractères : lettres, chiffres, espace, point ou tiret. N'écris pas ton nom complet.` });
    const line = Form.errorLine();
    const submit = button(isMember ? "Enregistrer" : "Apparaître sur le podium", "btn btn-primary ranking-submit", save);

    async function save() {
      const value = input.value.normalize("NFC").trim().replace(/\s+/g, " ");
      const isValid = value.length >= SHORTEST && value.length <= LONGEST && PSEUDONYM.test(value);
      field.error.textContent = isValid ? "" : `Choisis un pseudonyme de ${SHORTEST} à ${LONGEST} caractères, sans symbole.`;
      input.toggleAttribute("aria-invalid", false);
      if (!isValid) {
        input.setAttribute("aria-invalid", "true");
        field.focus();
        return;
      }
      line.textContent = "";
      submit.disabled = true;
      const id = owner;
      const { error } = await attempt(() => window.LuxaAccount.podium.join(value));
      submit.disabled = false;
      // Déconnecté pendant l'envoi.
      if (owner !== id) return;
      if (error?.code === "23505") {
        field.error.textContent = "Ce pseudonyme est déjà pris.";
        input.setAttribute("aria-invalid", "true");
        field.focus();
        return;
      }
      if (error) {
        line.textContent = "Rien n'a été enregistré. Vérifie ta connexion, puis réessaie.";
        return;
      }
      pseudonym = value;
      input.value = value;
      draw();
      load();
      frame.close();
    }
    input.addEventListener("keydown", (event) => {
      if (event.key !== "Enter") return;
      event.preventDefault();
      if (!submit.disabled) save();
    });

    if (!isMember) {
      const facts = (title, items) => {
        const block = el("div", "ranking-podium-terms");
        const points = el("ul", "ranking-list");
        points.append(...items.map((text) => el("li", "", text)));
        block.append(el("h3", "", title), points);
        return block;
      };
      frame.body.append(
        facts("Les autres membres verront", [
          "ton pseudonyme et tes places ;",
          "tes records de « Mes données » : force, course, chrono HYROX et stations ;",
          "ta catégorie et ta division HYROX.",
        ]),
        facts("Ils ne verront pas", ["ton âge et ton poids ;", "ton adresse e-mail et ton nom ;", "les dates de tes records, et rien d'autre de « Mes données »."]),
      );
    }
    frame.body.append(field.node, line);
    if (!isMember) frame.body.append(el("p", "ranking-help", "Ta place suit « Mes données », sans rien ressaisir. Tu peux quitter le podium quand tu veux : tu n'y apparais plus aussitôt."));
    frame.body.append(submit);
    field.focus();
  }
  async function leave(event) {
    const trigger = event.currentTarget;
    trigger.disabled = true;
    const id = owner;
    const { error } = await attempt(window.LuxaAccount.podium.leave);
    if (owner !== id) return;
    if (error) {
      trigger.disabled = false;
      trigger.focus();
      status.textContent = "";
      mine.querySelector(".ranking-error")?.remove();
      const line = Form.errorLine();
      mine.append(line);
      line.textContent = "Tu es toujours sur le podium : ton départ n'a pas été enregistré. Réessaie.";
      return;
    }
    pseudonym = null;
    draw();
    mine.querySelector("button")?.focus({ preventScroll: true });
    await load();
    status.textContent = "Tu n'apparais plus sur le podium.";
  }

  // Autre membre, ou déconnexion : rien du précédent ne reste.
  function reset(id = null) {
    owner = id;
    board = { ...START };
    [answer, asked, isMissing, isChosen, isOpen] = [null, null, false, false, false];
    pseudonym = undefined;
    status.textContent = "";
    empty();
  }

  // Fin d'une synchronisation : les records du compte ont pu changer.
  window.addEventListener("luxafit:accountchange", () => {
    const { user, syncing } = window.LuxaAccount.getState();
    if (isOpen && !syncing && user?.id === owner) load();
  });

  window.LuxaRankingPodium = Object.freeze({
    // Section du podium, tenue à jour.
    section() {
      const { id } = window.LuxaAccount.getState().user;
      if (id !== owner) reset(id);
      isOpen = true;
      draw();
      load();
      return node;
    },
    reset: () => reset(),
  });
})();
