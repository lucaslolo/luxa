// Podium des membres (classements.html, lu par js/ranking-page.js). Le classement
// vient tout fait de la base (fonction member_podium) : pseudonyme, place, rang, et
// charge ou temps. Un membre n'y apparaît que s'il l'a choisi, et rien n'est gardé
// sur l'appareil. Règles, droits et limites : docs/superpowers/specs/
// 2026-12-22-podium-membres/README.md.
(() => {
  const View = window.LuxaRankingView;
  const Hyrox = window.LuxaRankingHyrox;
  const Form = window.LuxaRankingForm;
  const { EVENTS } = window.LuxaRankingReference;
  const { el, button, DISCIPLINES, EVENT_NAMES } = View;

  const GROUPS = { femme: "Femmes", homme: "Hommes" };
  // Même règle que la table podium_members.
  const PSEUDONYM = /^[A-Za-zÀ-ÖØ-öø-ÿ0-9]+(?:[ ._-][A-Za-zÀ-ÖØ-öø-ÿ0-9]+)*$/;
  const [SHORTEST, LONGEST] = [3, 20];
  const STEPS = 3; // les marches ; les suivants sont en liste

  const START = { discipline: "strength", event: "", category: null, division: "open" };
  let board = { ...START };
  let data = null;
  let owner = null; // membre auquel appartient tout ce qui suit
  let pseudonym; // undefined : pas encore lu ; null : ne participe pas
  let answer = null; // { key, view, rows } ou { key, view, failed }
  let asked = null;
  let isChosen = false; // le membre vient de changer de classement : l'annoncer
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

  // ---- Choix du classement -----------------------------------------------------
  const isHyrox = () => board.discipline === "hyrox";
  // HYROX n'a pas de rang, donc pas de Général : la première station où le membre a
  // un temps de compétition.
  const firstEvent = (discipline) =>
    discipline === "hyrox"
      ? (EVENTS.hyrox.find((event) => data.performances.some(({ row, isAlive }) => isAlive && row.event === event && row.context === "competition")) ?? EVENTS.hyrox[0])
      : "";
  const category = () => board.category ?? data.category ?? "femme";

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
    const select = keyed(el("select"), "event");
    if (!isHyrox()) select.append(new Option("Général", ""));
    select.append(...EVENTS[board.discipline].map((event) => new Option(EVENT_NAMES[event], event)));
    select.value = board.event;
    select.addEventListener("change", () => change({ event: select.value }));
    const box = el("div", "ranking-input");
    box.append(select);
    const field = el("label", "ranking-field");
    field.append(el("span", "", isHyrox() ? "Station" : "Classement"), box);

    const filters = el("div", "ranking-podium-filters");
    filters.append(field);
    if (board.event) filters.append(choices("Catégorie", GROUPS, category(), "category", (value) => change({ category: value })));
    if (isHyrox()) filters.append(choices("Division", Hyrox.DIVISIONS, board.division, "division", (value) => change({ division: value })));

    // Le focus reste sur la même commande.
    const focused = controls.contains(document.activeElement) ? document.activeElement.dataset.focusKey : null;
    controls.replaceChildren(
      choices("Discipline", DISCIPLINES, board.discipline, "discipline", (discipline) => change({ discipline, event: firstEvent(discipline) })),
      filters,
    );
    if (focused) controls.querySelector(`[data-focus-key="${focused}"]`)?.focus({ preventScroll: true });
  }

  // ---- Classement --------------------------------------------------------------
  function rule() {
    if (isHyrox()) return "Meilleur temps de station en compétition. Les tests isolés n'y sont pas : le matériel et le sol changent trop.";
    if (board.event) return `${board.discipline === "strength" ? "Charge la plus lourde" : "Meilleur temps"}, sans tenir compte de l'âge${board.discipline === "strength" ? " ni du poids" : ""}.`;
    return `Niveau global, selon l'âge${board.discipline === "strength" ? ", le poids" : ""} et la catégorie. À rang égal, le niveau exact départage.`;
  }
  function placeItem(row, index) {
    const isStep = index < STEPS;
    const item = el("li", ["ranking-place", isStep ? `is-step step-${Math.min(row.place, STEPS)}` : "", row.is_me ? "is-me" : ""].filter(Boolean).join(" "));
    const name = el("span", "ranking-place-name", row.pseudonym);
    if (row.is_me) name.append(" ", el("span", "ranking-tag", "Toi"));
    item.append(el("span", "ranking-place-number", row.place), name);
    // Un rang (Général), ou la charge ou le temps (épreuve).
    if (board.event) item.append(el("span", "ranking-event-mark", View.formatMark(row)));
    else item.append(el("span", row.rank ? `ranking-event-rank rank-${row.rank}` : "ranking-event-rank", row.rank ? View.rankName(row.rank) : "Sous Bronze"));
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

  // Ce qu'il manque au membre qui participe, mais n'est pas dans ce classement.
  function missingText() {
    if (board.event && data.category !== category()) return "";
    const { discipline, event, division } = board;
    if (discipline === "hyrox") return `Pour y entrer, ajoute un temps de compétition : ${EVENT_NAMES[event]}, ${Hyrox.DIVISIONS[division]}.`;
    if (event) return `Pour y entrer, ajoute une performance qui compte : ${EVENT_NAMES[event]}.`;
    return discipline === "strength"
      ? "Pour y entrer, il te faut un squat, un bench et un deadlift qui comptent."
      : "Pour y entrer, il te faut un temps qui compte sur chacune des distances que tu as choisies.";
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
      if (isAbsent && missingText()) text.append(` ${missingText()}`);
      actions.append(action("Changer de nom", "ranking-link", "name", openJoin), action("Quitter le podium", "ranking-link", "leave", leave));
    }
    mine.replaceChildren(text, actions);
  }
  const empty = () => [controls, list, mine].forEach((zone) => zone.replaceChildren());
  function draw() {
    node.hidden = isMissing;
    if (isMissing) empty();
    if (isMissing || !data) return;
    const focused = mine.contains(document.activeElement) || list.contains(document.activeElement);
    drawControls();
    drawBoard();
    drawMine();
    // Le bouton utilisé a disparu avec la mise à jour.
    if (focused && document.activeElement === document.body) mine.querySelector("button")?.focus({ preventScroll: true });
  }

  // ---- Lecture -----------------------------------------------------------------
  const request = () => ({
    of_discipline: board.discipline,
    of_event: board.event || null,
    of_category: board.event ? category() : null,
    of_division: isHyrox() ? board.division : null,
  });
  const viewOf = () => JSON.stringify(request());
  // Le classement est relu quand le choix, la participation ou les résultats du
  // membre changent ; en attendant, celui du même choix reste affiché.
  const keyOf = () => JSON.stringify([viewOf(), pseudonym ?? null, data.results.length, data.facts.choices.length]);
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
    if ((key === answer?.key && !answer.failed) || key === asked) return drawMine();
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
    const name = [DISCIPLINES[board.discipline], board.event ? EVENT_NAMES[board.event] : "Général"].join(", ");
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
          "ton rang global en force et en course ;",
          "ta charge la plus lourde ou ton meilleur temps de chaque épreuve, et ta catégorie.",
        ]),
        facts("Ils ne verront pas", ["ton âge et ton poids ;", "ton adresse e-mail et ton nom ;", "les dates, les conditions et les preuves de tes performances."]),
      );
    }
    frame.body.append(field.node, line);
    if (!isMember) frame.body.append(el("p", "ranking-help", "Tu peux quitter le podium quand tu veux : tu n'y apparais plus aussitôt."));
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
    [data, answer, asked, isMissing, isChosen] = [null, null, null, false, false];
    pseudonym = undefined;
    status.textContent = "";
    empty();
  }

  window.LuxaRankingPodium = Object.freeze({
    // Section du podium, tenue à jour. `fresh` : LuxaRankingView.read().
    section(fresh) {
      const { id } = window.LuxaAccount.getState().user;
      if (id !== owner) reset(id);
      data = fresh;
      draw();
      load();
      return node;
    },
    reset: () => reset(),
  });
})();
