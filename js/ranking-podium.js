// Podium des membres (classements.html, lu par js/ranking-page.js). Le classement
// vient tout fait de la base (fonction member_board) : les performances des membres
// validées sur preuve (js/ranking-proofs.js). Il donne la place, le nom du compte et la charge ou le
// temps. Tout le monde peut le lire, même sans compte ; un membre n'y apparaît que s'il
// l'a accepté. Rien n'est gardé sur l'appareil. Règles, droits et limites : docs/
// superpowers/specs/2026-12-23-classement-public/README.md.
(() => {
  const View = window.LuxaRankingView;
  const Hyrox = window.LuxaRankingHyrox;
  const Form = window.LuxaRankingForm;
  const { EVENTS } = window.LuxaRankingReference;
  const { el, button, DISCIPLINES, EVENT_NAMES } = View;

  // Compétences classées, dans l'ordre du site.
  const SKILLS = {
    musculation: { musculation: "Rang Musculation" },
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
  // Rang Musculation donné par la base, de 1 à 7 : jamais les notes dont il vient.
  const LEVELS = ["bronze", "argent", "or", "elite", "champion", "chad", "ultime"];
  const levelName = (level) => window.luxaFitPerformance.getRankName(LEVELS[level - 1]);
  const STEPS = 3; // les marches ; les suivants sont en liste

  const START = { skill: "total", category: null, division: null };
  let board = { ...START };
  let owner; // membre auquel appartient tout ce qui suit ; null : visiteur sans compte
  let isIn; // undefined : pas encore lu ; sinon, le membre a accepté ou non
  let answer = null; // { key, view, rows } ou { key, view, failed }
  let asked = null;
  let isChosen = false; // le membre vient de changer de classement : l'annoncer
  let isOpen = false; // la page a affiché la section pour cette personne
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
  // « Apparaître » et « Ne plus apparaître » ont la même : l'un remplace l'autre.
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
  // Un visiteur voit tout le monde.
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
      group.label = DISCIPLINES[discipline] ?? "Musculation";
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
    musculation: "Rang de tes dernières notes musculaires, validé sur photos.",
    total: "Squat, bench et deadlift additionnés : il faut les trois.",
    strength: "Charge la plus lourde, sans tenir compte de l'âge ni du poids.",
    running: "Meilleur temps, sans tenir compte de l'âge.",
    hyrox: "Temps d'une course HYROX en solo.",
  };
  const rule = () => `${RULES[board.skill] ?? RULES[groupOf(board.skill)]} Chaque performance est validée par LUXA FIT avant d'apparaître.`;
  function placeItem(row, index) {
    const isStep = index < STEPS;
    const item = el("li", ["ranking-place", isStep ? `is-step step-${Math.min(row.place, STEPS)}` : "", row.is_me ? "is-me" : ""].filter(Boolean).join(" "));
    const name = el("span", "ranking-place-name");
    // Le nom ouvre la page du membre (js/member-page.js).
    const text = keyed(el(row.page_id ? "a" : "span", "ranking-place-text", row.pseudonym), `page-${row.page_id}`);
    if (row.page_id) text.href = `membre.html?id=${row.page_id}`;
    name.append(text);
    if (row.is_me) name.append(" ", el("span", "ranking-tag", "Toi"));
    item.append(el("span", "ranking-place-number", row.place), name);
    item.append(el("span", "ranking-event-mark", row.level ? levelName(row.level) : View.formatMark(row)));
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
  const skillsToProve = () => (board.skill === "total" ? "tes trois mouvements" : `ta performance (${nameOf(board.skill)})`);
  // Pourquoi un membre qui participe n'est pas dans ce classement.
  function absentText() {
    const { sex } = window.LuxaAthleteProfile.load().profile;
    if (category() && category() !== sex) return "";
    if (board.skill === "musculation") return "Pour y entrer, note tes six grands muscles dans « Mes données », puis envoie tes photos et attends leur validation. Le podium commence à 18 ans.";
    const missing = missingRecord();
    if (missing) return `Pour y entrer, ajoute ${missing} dans « Mes données ».`;
    return `Tu n'y es pas encore : envoie une preuve de ${skillsToProve()} et attends sa validation. Le podium commence à 18 ans.`;
  }
  // Le nom du compte, comme la base l'affiche.
  const ownName = () => window.LuxaAccount.getState().displayName || "Athlète";
  function drawMine() {
    const { displayName, lastSync } = window.LuxaAccount.getState();
    // Visiteur, réponse attendue, ou nom du compte pas encore lu : il doit être dit
    // avant d'accepter.
    if (isIn === undefined || (!displayName && !lastSync)) {
      mine.replaceChildren();
      return;
    }
    const text = el("p", "ranking-text");
    const actions = el("div", "ranking-buttons");
    if (!isIn) {
      text.append("Tu n'y apparais pas : personne ne voit tes records.");
      actions.append(action("Apparaître dans le classement", "btn btn-primary", "choice", openChoice));
    } else {
      text.append("Tu participes sous le nom ", el("strong", "", ownName()), " : tout le monde voit tes performances validées.");
      const isAbsent = answer?.view === viewOf() && answer.rows && !answer.rows.some((row) => row.is_me);
      const reason = isAbsent ? absentText() : "";
      if (reason) {
        const dashboard = keyed(el("a", "ranking-link", "Mettre à jour mes records"), "records");
        dashboard.href = "dashboard.html#saisie";
        text.append(` ${reason}`);
        actions.append(dashboard);
      }
      actions.append(action("Ne plus apparaître", "ranking-link", "choice", leave));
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
  const keyOf = () => JSON.stringify([viewOf(), isIn ?? null, window.LuxaAccount.getState().lastSync]);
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
    if (id && isIn === undefined) {
      const { data: row, error } = await attempt(podium.entry);
      if (owner !== id) return;
      if (isUninstalled(error)) {
        isMissing = true;
        draw();
        return;
      }
      // Sans réponse, la participation reste inconnue : aucun bouton n'est proposé.
      if (!error) isIn = Boolean(row);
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

  // Les preuves du membre dépendent de sa participation (js/ranking-proofs.js).
  const changed = () => window.dispatchEvent(new CustomEvent("luxafit:podiumchange", { detail: { isIn } }));

  // ---- Accepter ou refuser -----------------------------------------------------
  // Tout ce qui sera visible est dit avant. Rien à saisir : le nom est celui du compte.
  function openChoice() {
    const frame = Form.openWindow("Apparaître dans le classement ?");
    const name = el("p", "ranking-text");
    const account = el("a", "ranking-link", "Mon compte");
    account.href = "compte.html";
    name.append("Tu y seras sous le nom ", el("strong", "", ownName()), ", celui de ton compte. Tu peux le changer dans ", account, ".");
    const facts = (title, items) => {
      const block = el("div", "ranking-podium-terms");
      const points = el("ul", "ranking-list");
      points.append(...items.map((text) => el("li", "", text)));
      block.append(el("h3", "", title), points);
      return block;
    };
    const line = Form.errorLine();
    const accept = button("J'accepte", "btn btn-primary", save);
    const answers = el("div", "ranking-buttons");
    answers.append(accept, button("Je refuse", "btn btn-outline", frame.close));

    async function save() {
      line.textContent = "";
      accept.disabled = true;
      const id = owner;
      const { error } = await attempt(window.LuxaAccount.podium.join);
      accept.disabled = false;
      // Déconnecté pendant l'envoi.
      if (owner !== id) return;
      // 23505 : déjà accepté, depuis un autre onglet ou appareil.
      if (error && error.code !== "23505") {
        line.textContent = "Rien n'a été enregistré. Vérifie ta connexion, puis réessaie.";
        accept.focus();
        return;
      }
      isIn = true;
      draw();
      load();
      frame.close();
      changed();
    }

    frame.body.append(
      name,
      facts("Tout le monde verra, même sans compte", [
        "ton nom et tes places ;",
        "tes performances validées : rang Musculation, force, course, chrono HYROX et stations ;",
        "ta catégorie et ta division HYROX ;",
        "ta page, avec ces performances, tes badges et ce que tu y ajoutes dans « Mon compte ».",
      ]),
      facts("Personne ne verra", [
        "tes photos, tes vidéos et le nom donné pour un temps HYROX : seul LUXA FIT les regarde, puis ils sont effacés ;",
        "ton âge, ta taille et ton poids, sauf si tu choisis de les montrer sur ta page ;",
        "ton adresse e-mail ;",
        "les dates de tes records, et rien d'autre de « Mes données ».",
      ]),
      el("p", "ranking-help", "Ensuite, envoie une preuve de chaque performance : elle entre dans le classement une fois validée. Tu peux changer d'avis quand tu veux : tu n'y apparais plus aussitôt."),
      line,
      answers,
    );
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
      line.textContent = "Tu apparais encore dans le classement : ton choix n'a pas été enregistré. Réessaie.";
      return;
    }
    isIn = false;
    changed();
    draw();
    mine.querySelector("button")?.focus({ preventScroll: true });
    await load();
    status.textContent = "Tu n'apparais plus dans le classement.";
  }

  // Autre membre, ou déconnexion : rien du précédent ne reste.
  function reset(id) {
    owner = id;
    board = { ...START };
    [answer, asked, isMissing, isChosen, isOpen] = [null, null, false, false, false];
    isIn = undefined;
    status.textContent = "";
    empty();
  }

  // Fin d'une synchronisation : les records du compte ont pu changer.
  window.addEventListener("luxafit:accountchange", () => {
    const { user, syncing } = window.LuxaAccount.getState();
    if (isOpen && !syncing && (user?.id ?? null) === owner) load();
  });

  window.LuxaRankingPodium = Object.freeze({
    levelName,
    // Section du podium, tenue à jour.
    section() {
      const id = window.LuxaAccount.getState().user?.id ?? null;
      if (id !== owner) reset(id);
      isOpen = true;
      draw();
      load();
      return node;
    },
    reset: () => reset(),
    // Une performance vient d'être validée ou retirée.
    refresh() {
      if (!isOpen) return;
      answer = null;
      load();
    },
  });
})();
