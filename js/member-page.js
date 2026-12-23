// Page d'un membre (membre.html, ouverte depuis le classement) et sa préparation dans
// « Mon compte » (compte.html, « Ma page »). La base ne renvoie que ce que le membre a
// choisi de montrer (fonction member_page), et rien s'il n'apparaît pas dans le
// classement. Rien n'est gardé sur l'appareil. Règles : docs/superpowers/specs/
// 2026-12-23-page-membre/README.md.
(() => {
  const account = window.LuxaAccount;
  const view = document.querySelector("[data-member-page]");
  const card = document.querySelector("[data-member-page-card]");

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }
  const attempt = async (call) => {
    try {
      return await call();
    } catch (error) {
      return { data: null, error };
    }
  };

  // ---- Photo -------------------------------------------------------------------
  // Dessinée dans un <canvas> : la politique de sécurité du site n'autorise pas les
  // images « data: », et le nouvel enregistrement retire le lieu de la prise de vue.
  const SIDE = 400;
  const MAX_LENGTH = 120000; // même limite que la table member_pages
  function drawSquare(canvas, bitmap) {
    const side = Math.min(bitmap.width, bitmap.height);
    const context = canvas.getContext("2d");
    context.fillStyle = "#171a1d";
    context.fillRect(0, 0, SIDE, SIDE);
    // Photo en hauteur : le visage est plutôt en haut.
    context.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 3, side, side, 0, 0, SIDE, SIDE);
  }
  async function drawPhoto(canvas, photo) {
    const bytes = Uint8Array.from(atob(photo), (letter) => letter.charCodeAt(0));
    drawSquare(canvas, await createImageBitmap(new Blob([bytes], { type: "image/jpeg" })));
  }
  async function readPhoto(canvas, file) {
    drawSquare(canvas, await createImageBitmap(file));
    for (const quality of [0.85, 0.7, 0.5, 0.3]) {
      const photo = canvas.toDataURL("image/jpeg", quality).split(",")[1];
      if (photo.length <= MAX_LENGTH) return photo;
    }
    throw new Error("Photo trop lourde.");
  }

  // ---- Page d'un membre ----------------------------------------------------------
  const SPORTS = {
    strength: { name: "Force", badge: "sbd", image: "mouvement", marks: { squat: "Squat", bench: "Développé couché", deadlift: "Soulevé de terre" } },
    running: { name: "Course", badge: "course", image: "distance", marks: { fiveKm: "5 km", tenKm: "10 km", halfMarathon: "Semi-marathon", marathon: "Marathon" } },
    hyrox: {
      name: "HYROX",
      badge: "hyrox-coureur",
      image: "station",
      marks: {
        hyrox: "Chrono HYROX",
        skiErg: "SkiErg",
        sledPush: "Sled Push",
        sledPull: "Sled Pull",
        burpees: "Burpee Broad Jumps",
        row: "Rameur",
        farmersCarry: "Farmers Carry",
        sandbagLunges: "Sandbag Lunges",
        wallBalls: "Wall Balls",
      },
    },
  };
  const number = (value) => Number(value).toLocaleString("fr-FR", { maximumFractionDigits: 1 });
  function clock(value) {
    const seconds = Math.round(value);
    const pad = (value) => String(value).padStart(2, "0");
    const [hours, minutes, rest] = [Math.floor(seconds / 3600), Math.floor((seconds % 3600) / 60), seconds % 60];
    return hours ? `${hours}:${pad(minutes)}:${pad(rest)}` : `${minutes}:${pad(rest)}`;
  }
  function image(file, size) {
    const node = el("img");
    Object.assign(node, { src: `assets/${file}.webp`, alt: "", width: size, height: size, loading: "lazy", decoding: "async" });
    return node;
  }

  function identity(page) {
    const head = el("header", "member-page-head");
    const initial = el("span", "member-photo member-photo-empty", [...page.pseudonym][0].toUpperCase());
    initial.setAttribute("aria-hidden", "true");
    head.append(initial);
    if (page.photo) {
      const canvas = el("canvas", "member-photo");
      canvas.width = canvas.height = SIDE;
      canvas.setAttribute("role", "img");
      canvas.setAttribute("aria-label", `Photo de ${page.pseudonym}`);
      // Illisible : l'initiale reste.
      drawPhoto(canvas, page.photo).then(
        () => initial.replaceWith(canvas),
        (error) => console.warn("Photo illisible.", error),
      );
    }
    const text = el("div", "member-page-identity");
    text.append(el("h1", "", page.pseudonym));
    const facts = [
      { homme: "Homme", femme: "Femme" }[page.sex],
      page.age && `${page.age} ans`,
      page.height_cm && `${number(page.height_cm)} cm`,
      page.weight_kg && `${number(page.weight_kg)} kg`,
      page.marks.hyrox && { open: "HYROX Open", pro: "HYROX Pro" }[page.division],
    ].filter(Boolean);
    if (facts.length) {
      const list = el("ul", "member-page-facts");
      list.setAttribute("role", "list");
      list.append(...facts.map((fact) => el("li", "", fact)));
      text.append(list);
    }
    if (page.is_me) {
      const edit = el("a", "btn btn-outline", "Modifier ma page");
      edit.href = "compte.html#ma-page";
      text.append(edit);
    }
    head.append(text);
    return head;
  }

  function section(title, ...nodes) {
    const node = el("section", "member-page-section");
    node.append(el("h2", "", title), ...nodes);
    return node;
  }

  // Badge pas encore obtenu : éteint sous un cadenas, comme dans « Mes badges ».
  function lockedImage(file, size) {
    const lock = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    lock.setAttribute("class", "badge-lock");
    lock.setAttribute("viewBox", "0 0 24 24");
    lock.setAttribute("aria-hidden", "true");
    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.setAttribute("d", "M7 10V7a5 5 0 0 1 10 0v3h2v11H5V10h2Zm2 0h6V7a3 3 0 0 0-6 0v3Z");
    lock.append(path);
    const picture = el("span", "member-page-locked");
    picture.append(image(file, size), lock);
    return picture;
  }
  // Sans le poids, le rang d'une charge est inconnu : ni badge, ni cadenas.
  const isRankHidden = (page, system) => system === "strength" && !page.weight_kg && Object.keys(SPORTS.strength.marks).some((key) => page.marks[key]);

  function badges(page, ranks) {
    const list = el("ul", "member-page-badges");
    list.setAttribute("role", "list");
    const addBadge = (name, file, rank) => {
      const item = el("li");
      item.append(
        rank ? image(`badge-${file}-${rank}`, 560) : lockedImage(`badge-${file}-bronze`, 560),
        el("strong", "", name),
        el("span", "", rank ? window.luxaFitPerformance.getRankName(rank) : "Verrouillé"),
      );
      list.append(item);
    };
    // Musculation : la base ne donne le rang que si le membre a choisi de le montrer,
    // et jamais les notes dont il vient.
    addBadge("Musculation", "musculation", page.muscle_rank ?? null);
    Object.entries(SPORTS).forEach(([system, { name, badge }]) => {
      if (!isRankHidden(page, system)) addBadge(name, badge, ranks.systems[system]);
    });
    const nodes = [list];
    if (page.is_me && !page.muscle_rank)
      nodes.push(el("p", "member-page-text", "Ton badge Musculation s'affiche si tu as noté tes six grands muscles et choisi de montrer ton rang."));
    if (page.is_me && isRankHidden(page, "strength"))
      nodes.push(el("p", "member-page-text", "Tes badges de force dépendent de ton poids : ils s'affichent si tu choisis de le montrer."));
    return section(page.is_me ? "Mes badges" : "Ses badges", ...nodes);
  }

  // Chaque mouvement, distance et station, verrouillé tant qu'il n'a pas de badge.
  function marks(page, ranks) {
    const groups = Object.entries(SPORTS).map(([system, sport]) => {
      const group = el("div", "member-page-sport");
      const list = el("ul", "member-page-marks");
      list.setAttribute("role", "list");
      list.append(
        ...Object.entries(sport.marks).map(([key, name]) => {
          const value = page.marks[key];
          const rank = ranks.marks[key];
          const isHidden = value && isRankHidden(page, system);
          const item = el("li");
          // Le chrono HYROX n'a que le badge du sport.
          const file = key === "hyrox" ? `badge-${sport.badge}` : `${sport.image}-${key}`;
          if (rank) item.append(image(`${file}-${rank}`, 192));
          else if (!isHidden) item.append(lockedImage(`${file}-bronze`, 192));
          const label = el("span", "member-page-mark-name", name);
          if (!isHidden) label.append(el("small", "", rank ? window.luxaFitPerformance.getRankName(rank) : "Verrouillé"));
          item.append(label);
          if (value) item.append(el("strong", "", system === "strength" ? `${number(value)}\u00a0kg` : clock(value)));
          return item;
        }),
      );
      group.append(el("h3", "", sport.name), list);
      return group;
    });
    const grid = el("div", "member-page-sports");
    grid.append(...groups);
    return section(
      page.is_me ? "Mes performances" : "Ses performances",
      grid,
      el("p", "member-page-text", "Ces records viennent des données de chaque membre : ils ne sont pas vérifiés."),
    );
  }

  const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
  async function show() {
    const status = view.querySelector("[data-member-page-status]");
    const content = view.querySelector("[data-member-page-content]");
    const id = new URLSearchParams(window.location.search).get("id") ?? "";
    status.textContent = "Chargement de la page…";
    content.replaceChildren();
    const { data: page, error } = UUID.test(id) ? await attempt(() => account.memberPage.read(id)) : { data: null };
    if (error) {
      status.textContent = "La page n'a pas pu être lue. Vérifie ta connexion, puis réessaie.";
      const retry = el("button", "btn btn-outline", "Réessayer");
      retry.type = "button";
      retry.addEventListener("click", show);
      content.append(retry);
      return;
    }
    if (!page) {
      status.textContent = "Cette page n'existe pas, ou ce membre n'apparaît plus dans le classement.";
      return;
    }
    status.textContent = "";
    // Le nom du membre devient le titre de la page.
    view.querySelector("[data-member-page-title]").remove();
    document.title = `${page.pseudonym} — LUXA FIT`;
    const ranks = window.luxaFitPerformance.getRanksOf(page.marks, { sex: page.sex, weight: page.weight_kg });
    content.append(
      identity(page),
      ...(page.bio ? [section("Bio", el("p", "member-page-bio", page.bio))] : []),
      badges(page, ranks),
      marks(page, ranks),
    );
  }

  // ---- « Ma page », dans Mon compte ------------------------------------------------
  function prepare() {
    const form = card.querySelector("[data-member-page-form]");
    const { photo: input, bio } = form.elements;
    const CHOICES = ["show_age", "show_height", "show_weight", "show_muscle_rank"];
    const canvas = card.querySelector("[data-member-photo]");
    const remove = card.querySelector("[data-member-photo-remove]");
    const state = card.querySelector("[data-member-page-state]");
    const saved = card.querySelector("[data-member-page-saved]");
    let owner = null; // membre auquel appartient le formulaire
    let photo = null;

    function tell(message, type = "info") {
      saved.textContent = message;
      saved.dataset.state = type;
    }
    function setPhoto(value) {
      photo = value;
      canvas.hidden = remove.hidden = !value;
    }
    function link(text, href) {
      const node = el("a", "", text);
      node.href = href;
      return node;
    }
    function showState(pageId) {
      if (pageId) state.replaceChildren("Ta page est publique : tout le monde peut l'ouvrir depuis le classement, même sans compte. ", link("Voir ma page", `membre.html?id=${pageId}`));
      else state.replaceChildren("Personne ne voit ta page pour l'instant. Elle s'ouvrira depuis ton nom, pour tout le monde, si tu acceptes d'apparaître dans le ", link("classement", "classements.html"), " (à partir de 18 ans).");
    }

    async function load({ user }) {
      const id = user?.id ?? null;
      if (id === owner) return;
      owner = id;
      card.hidden = true;
      form.reset();
      setPhoto(null);
      tell("");
      if (!id) return;
      const [own, address] = await Promise.all([attempt(account.memberPage.own), attempt(account.memberPage.address)]);
      if (owner !== id) return;
      // Sans lecture sûre, un enregistrement effacerait ce qui existe déjà : la carte
      // reste masquée, et un prochain changement du compte relance la lecture.
      if (own.error || address.error) {
        owner = null;
        return;
      }
      const page = own.data ?? {};
      bio.value = page.bio ?? "";
      CHOICES.forEach((name) => {
        form.elements[name].checked = Boolean(page[name]);
      });
      setPhoto(page.photo ?? null);
      if (photo) drawPhoto(canvas, photo).catch((error) => console.warn("Photo illisible.", error));
      showState(address.data?.page_id);
      card.hidden = false;
      // La carte n'existait pas à l'ouverture de la page.
      if (window.location.hash === `#${card.id}`) window.LuxaScroll.to(card);
    }

    input.addEventListener("change", async () => {
      const [file] = input.files;
      if (!file) return;
      const id = owner;
      tell("Préparation de la photo…");
      // Sur un canevas à part : une image illisible laisse la photo précédente.
      const draft = el("canvas");
      draft.width = draft.height = SIDE;
      try {
        const next = await readPhoto(draft, file);
        if (owner !== id) return;
        canvas.getContext("2d").drawImage(draft, 0, 0);
        setPhoto(next);
        tell("Photo prête : enregistre ta page pour la garder.");
      } catch (error) {
        console.warn("Photo refusée.", error);
        tell("Cette image ne peut pas être lue. Choisis une photo JPEG ou PNG.", "error");
      }
      input.value = "";
    });
    remove.addEventListener("click", () => {
      setPhoto(null);
      tell("Photo retirée : enregistre ta page pour confirmer.");
      input.focus();
    });
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      const id = owner;
      const button = form.querySelector('button[type="submit"]');
      button.disabled = true;
      tell("Enregistrement…");
      const page = { photo, bio: bio.value.trim() || null, ...Object.fromEntries(CHOICES.map((name) => [name, form.elements[name].checked])) };
      const { error } = await attempt(() => account.memberPage.save(page));
      button.disabled = false;
      if (owner !== id) return;
      if (error) tell("Rien n'a été enregistré. Vérifie ta connexion, puis réessaie.", "error");
      else tell("Ta page est enregistrée.", "success");
    });

    window.addEventListener("luxafit:accountchange", (event) => {
      if (!event.detail.syncing) load(event.detail);
    });
    const now = account.getState();
    if (!now.syncing) load(now);
  }

  if (view) show();
  if (card) prepare();
})();
