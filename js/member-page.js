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
  // Photo en hauteur : le visage est plutôt en haut.
  const CENTERED = { zoom: 1, x: 0.5, y: 1 / 3 };
  // Partie de la photo que le cadre montre, aussi grande que possible à ce zoom.
  function sizeOf(canvas, bitmap, zoom) {
    const width = Math.min(bitmap.width, (bitmap.height * canvas.width) / canvas.height) / zoom;
    return { width, height: (width * canvas.height) / canvas.width };
  }
  // x et y : place du cadre dans la photo, de 0 (gauche, haut) à 1 (droite, bas).
  function drawFrame(canvas, bitmap, { zoom, x, y } = CENTERED) {
    const { width, height } = sizeOf(canvas, bitmap, zoom);
    const context = canvas.getContext("2d");
    context.fillStyle = "#171a1d";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(bitmap, (bitmap.width - width) * x, (bitmap.height - height) * y, width, height, 0, 0, canvas.width, canvas.height);
  }
  async function drawPhoto(canvas, photo) {
    const bytes = Uint8Array.from(atob(photo), (letter) => letter.charCodeAt(0));
    drawFrame(canvas, await createImageBitmap(new Blob([bytes], { type: "image/jpeg" })));
  }
  function encodePhoto(canvas) {
    for (const quality of [0.85, 0.7, 0.5, 0.3]) {
      const photo = canvas.toDataURL("image/jpeg", quality).split(",")[1];
      if (photo.length <= MAX_LENGTH) return photo;
    }
    throw new Error("Photo trop lourde.");
  }

  // ---- Cadrage ---------------------------------------------------------------------
  // La photo se déplace et se zoome dans son cadre : doigts, souris, molette ou clavier.
  // onChange(isFraming) : le cadrage commence ou finit.
  function framing(canvas, onChange) {
    const MAX_ZOOM = 4;
    const limit = (value, min, max) => Math.min(max, Math.max(min, value));
    let framed = null; // { bitmap, zoom, x, y }
    function set(next) {
      const wasFraming = Boolean(framed);
      framed = next;
      canvas.classList.toggle("is-framing", Boolean(framed));
      if (framed) {
        canvas.tabIndex = 0;
        framed.x = limit(framed.x, 0, 1);
        framed.y = limit(framed.y, 0, 1);
        drawFrame(canvas, framed.bitmap, framed);
      } else canvas.removeAttribute("tabindex");
      if (wasFraming !== Boolean(framed)) onChange(!wasFraming);
    }
    // Zoom autour du centre du cadre : ce qu'on regarde ne s'échappe pas.
    function zoomTo(value) {
      const zoom = limit(value, 1, MAX_ZOOM);
      const { bitmap } = framed;
      const [before, after] = [framed.zoom, zoom].map((zoom) => sizeOf(canvas, bitmap, zoom));
      const place = (size, from, to, at) => (size > to ? ((size - from) * at + (from - to) / 2) / (size - to) : at);
      set({ bitmap, zoom, x: place(bitmap.width, before.width, after.width, framed.x), y: place(bitmap.height, before.height, after.height, framed.y) });
    }
    // Déplacement en pixels d'écran.
    function moveBy(across, down) {
      const { bitmap } = framed;
      const { width, height } = sizeOf(canvas, bitmap, framed.zoom);
      const scale = width / canvas.clientWidth; // pixels de la photo par pixel d'écran
      const move = (size, shown, at, by) => (size > shown ? at - (by * scale) / (size - shown) : at);
      set({ ...framed, x: move(bitmap.width, width, framed.x, across), y: move(bitmap.height, height, framed.y, down) });
    }
    const KEYS = {
      ArrowLeft: () => moveBy(-10, 0),
      ArrowRight: () => moveBy(10, 0),
      ArrowUp: () => moveBy(0, -10),
      ArrowDown: () => moveBy(0, 10),
      "+": () => zoomTo(framed.zoom * 1.1),
      "-": () => zoomTo(framed.zoom / 1.1),
    };
    canvas.addEventListener("keydown", (event) => {
      if (!framed || event.ctrlKey || event.metaKey || !Object.hasOwn(KEYS, event.key)) return;
      event.preventDefault();
      KEYS[event.key]();
    });
    const fingers = new Map();
    const spread = () => {
      const [one, two] = [...fingers.values()];
      return Math.hypot(one.x - two.x, one.y - two.y);
    };
    canvas.addEventListener("pointerdown", (event) => {
      if (!framed || fingers.size === 2) return;
      canvas.setPointerCapture(event.pointerId);
      fingers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    });
    canvas.addEventListener("pointermove", (event) => {
      const last = fingers.get(event.pointerId);
      if (!framed || !last) return;
      const before = fingers.size === 2 ? spread() : 0;
      fingers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      if (before) return zoomTo((framed.zoom * spread()) / before);
      moveBy(event.clientX - last.x, event.clientY - last.y);
    });
    ["pointerup", "pointercancel"].forEach((type) => canvas.addEventListener(type, (event) => fingers.delete(event.pointerId)));
    // Molette ou pavé tactile : la page ne défile pas tant que la souris est sur le cadre.
    canvas.addEventListener(
      "wheel",
      (event) => {
        if (!framed) return;
        event.preventDefault();
        const lines = event.deltaMode === WheelEvent.DOM_DELTA_PIXEL ? 1 : 30;
        zoomTo(framed.zoom * Math.exp(limit(-event.deltaY * lines, -100, 100) / 500));
      },
      { passive: false },
    );
    return {
      start: (bitmap) => set({ bitmap, ...CENTERED }),
      stop: () => set(null),
      current: () => framed,
    };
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

  // ---- Photos de son physique --------------------------------------------------------
  const POSES = { face: "De face", dos: "De dos", cote: "De côté" };
  // Dessinée dans un <canvas>, comme la photo de profil.
  function drawWhole(canvas, bitmap) {
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    canvas.getContext("2d").drawImage(bitmap, 0, 0);
  }
  async function paintPhoto(canvas, path) {
    const { data, error } = await attempt(() => account.pagePhotos.read(path));
    if (error) throw error;
    drawWhole(canvas, await createImageBitmap(data));
  }
  // Lue seulement quand elle arrive à l'écran.
  function whenSeen(node, call) {
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        observer.disconnect();
        call();
      },
      { rootMargin: "300px" },
    );
    observer.observe(node);
  }
  function enlarge(source, name) {
    const dialog = el("dialog", "member-photo-dialog");
    dialog.setAttribute("aria-label", name);
    const canvas = el("canvas");
    drawWhole(canvas, source);
    const close = el("button", "btn btn-outline", "Fermer");
    close.type = "button";
    close.addEventListener("click", () => dialog.close());
    dialog.addEventListener("click", (event) => event.target === dialog && dialog.close());
    dialog.addEventListener("close", () => dialog.remove());
    dialog.append(canvas, close);
    document.body.append(dialog);
    dialog.showModal();
  }
  const shownPoses = ({ photos }) => Object.keys(POSES).filter((pose) => photos?.[pose]);
  function gallery(page) {
    const list = el("ul", "member-page-photos");
    list.setAttribute("role", "list");
    list.append(
      ...shownPoses(page).map((pose) => {
        const name = `${page.pseudonym}, ${POSES[pose].toLowerCase()}`;
        const tile = el("button", "member-photo-tile");
        tile.type = "button";
        tile.disabled = true;
        tile.setAttribute("aria-label", `Agrandir : ${name}`);
        const canvas = el("canvas");
        tile.append(canvas);
        tile.addEventListener("click", () => enlarge(canvas, name));
        whenSeen(tile, () =>
          paintPhoto(canvas, page.photos[pose]).then(
            () => (tile.disabled = false),
            (error) => {
              console.warn("Photo non lue.", error);
              tile.setAttribute("aria-label", `${name} : indisponible`);
              tile.replaceChildren(el("span", "", "Photo indisponible"));
            },
          ),
        );
        const item = el("li");
        item.append(tile, el("span", "member-page-text", POSES[pose]));
        return item;
      }),
    );
    return section(page.is_me ? "Mes photos" : "Ses photos", list);
  }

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
      el("p", "member-page-text", "Chaque performance est validée par LUXA FIT avant d'apparaître."),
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
      ...(shownPoses(page).length ? [gallery(page)] : []),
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
    const help = card.querySelector("[data-member-photo-frame]");
    const profile = framing(canvas, (isFraming) => {
      help.hidden = !isFraming;
    });
    function setPhoto(value) {
      photo = value;
      profile.stop();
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

    // ---- Photos de son physique : un cadre par pose, avec une silhouette qui la montre.
    const album = card.querySelector("[data-page-photos]");
    const albumStatus = album.querySelector("[data-page-photos-status]");
    function tellAlbum(message, type = "info") {
      albumStatus.textContent = message;
      albumStatus.dataset.state = type;
    }
    function reasonOf({ message = "" }) {
      if (/luxa-photo-full/.test(message)) return "Il n'y a plus de place pour l'instant. Réessaie plus tard.";
      if (/luxa-photo-member/.test(message)) return "Il faut apparaître dans le classement pour ajouter une photo.";
      return "La photo n'a pas pu être envoyée. Vérifie ta connexion, puis réessaie.";
    }
    const slots = Object.keys(POSES).map((pose) => photoSlot(pose));
    album.querySelector("[data-page-photos-list]").append(...slots.map(({ node }) => node));
    function photoSlot(pose) {
      const name = POSES[pose];
      const node = el("li", "member-pose");
      const title = el("h5", "", name);
      title.tabIndex = -1;
      const view = el("div", "member-pose-frame");
      const guide = el("img");
      Object.assign(guide, { src: `assets/pose-${pose}.webp`, alt: "", width: 600, height: 800, decoding: "async" });
      const picture = el("canvas");
      Object.assign(picture, { width: 900, height: 1200, hidden: true });
      picture.setAttribute("role", "img");
      picture.setAttribute("aria-label", `Ma photo ${name.toLowerCase()}`);
      picture.setAttribute("aria-describedby", "cadrage-pose");
      view.append(picture, guide);
      const pick = el("label", "btn btn-outline");
      const pickText = el("span");
      const file = el("input", "visually-hidden");
      Object.assign(file, { type: "file", accept: "image/*" });
      file.setAttribute("aria-describedby", "cadrage-pose");
      pick.append(pickText, el("span", "visually-hidden", ` : ${name.toLowerCase()}`), file);
      const action = (text, className, call) => {
        const node = el("button", `btn ${className}`, text);
        node.type = "button";
        node.setAttribute("aria-label", `${text} : ${name.toLowerCase()}`);
        node.addEventListener("click", call);
        return node;
      };
      const save = action("Enregistrer", "btn-primary", send);
      const cancel = action("Annuler", "btn-outline", () => {
        frame.stop();
        paint();
        tellAlbum("");
        title.focus({ preventScroll: true });
      });
      const drop = action("Retirer", "btn-outline", async () => {
        const id = owner;
        drop.disabled = true;
        const isDone = await removeAll(paths);
        drop.disabled = false;
        if (owner !== id) return;
        await loadAlbum();
        if (!isDone) return tellAlbum("La photo n'a pas pu être retirée. Vérifie ta connexion, puis réessaie.", "error");
        tellAlbum(`Photo ${name.toLowerCase()} retirée.`, "success");
        title.focus({ preventScroll: true });
      });
      node.append(title, view, pick, save, cancel, drop);

      let paths = []; // la dernière d'abord ; plusieurs si un remplacement a été coupé
      let isPublic = false;
      const frame = framing(picture, refresh);
      function refresh() {
        const isFraming = Boolean(frame.current());
        const hasPhoto = Boolean(paths.length);
        picture.hidden = !isFraming && !hasPhoto;
        // Pendant le cadrage, la silhouette reste par-dessus pour s'aligner.
        guide.hidden = !isFraming && hasPhoto;
        view.classList.toggle("is-framing", isFraming);
        pickText.textContent = hasPhoto || isFraming ? "Changer" : "Choisir une photo";
        pick.hidden = !isPublic;
        save.hidden = cancel.hidden = !isFraming;
        drop.hidden = isFraming || !hasPhoto;
      }
      function paint() {
        refresh();
        const [path] = paths;
        if (!path) return;
        attempt(() => account.pagePhotos.read(path))
          .then(async ({ data, error }) => {
            if (error) throw error;
            const bitmap = await createImageBitmap(data);
            if (paths[0] === path && !frame.current()) drawFrame(picture, bitmap);
          })
          .catch((error) => console.warn("Photo non lue.", error));
      }
      async function removeAll(list) {
        for (const path of list) if ((await attempt(() => account.pagePhotos.remove(path))).error) return false;
        return true;
      }
      file.addEventListener("change", async () => {
        const [chosen] = file.files;
        const id = owner;
        if (!chosen) return;
        try {
          const bitmap = await createImageBitmap(chosen);
          if (owner !== id) return;
          frame.start(bitmap);
          tellAlbum(`Photo ${name.toLowerCase()} : aligne-toi sur la silhouette, puis enregistre.`);
        } catch (error) {
          console.warn("Photo refusée.", error);
          tellAlbum("Cette image ne peut pas être lue. Choisis une photo JPEG ou PNG.", "error");
        }
        file.value = "";
      });
      async function send() {
        const id = owner;
        const chosen = frame.current();
        save.disabled = cancel.disabled = file.disabled = true;
        tellAlbum("Envoi en cours : garde cette page ouverte.");
        const failure = await sendFrame();
        save.disabled = cancel.disabled = file.disabled = false;
        if (owner !== id) return;
        if (failure) return tellAlbum(failure, "error");
        if (frame.current() === chosen) frame.stop();
        await loadAlbum();
        tellAlbum(`Photo ${name.toLowerCase()} ajoutée à ta page.`, "success");
        title.focus({ preventScroll: true });
      }
      // "" : envoyée. L'ancienne ne s'efface qu'une fois la nouvelle arrivée.
      async function sendFrame() {
        const photo = await new Promise((resolve) => picture.toBlob(resolve, "image/jpeg", 0.85));
        if (!photo) return "Cette image ne peut pas être lue. Choisis une photo JPEG ou PNG.";
        await removeAll(paths.slice(1));
        const { data: path, error } = await attempt(() => account.pagePhotos.add(pose));
        if (error) return reasonOf(error);
        const sent = await attempt(() => account.pagePhotos.upload(path, photo));
        if (sent.error) {
          await attempt(() => account.pagePhotos.remove(path)); // rend la place réservée
          return reasonOf(sent.error);
        }
        await removeAll(paths.slice(0, 1));
        return "";
      }
      return {
        node,
        show(list, canAdd) {
          paths = list;
          isPublic = canAdd;
          paint();
        },
        reset() {
          paths = [];
          frame.stop();
          refresh();
        },
      };
    }
    // Hors du classement, sa page n'existe pas : il peut seulement retirer.
    let hasPage = false;
    async function loadAlbum() {
      const id = owner;
      const { data, error } = await attempt(account.pagePhotos.mine);
      if (owner !== id) return;
      album.hidden = Boolean(error) || (!hasPage && !data.length);
      if (album.hidden) return;
      slots.forEach((slot, index) => {
        const pose = Object.keys(POSES)[index];
        slot.show(data.filter((photo) => photo.pose === pose).map(({ path }) => path), hasPage);
      });
    }

    async function load({ user }) {
      const id = user?.id ?? null;
      if (id === owner) return;
      owner = id;
      card.hidden = album.hidden = true;
      slots.forEach((slot) => slot.reset());
      tellAlbum("");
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
      hasPage = Boolean(address.data?.page_id);
      await loadAlbum();
      if (owner !== id) return;
      // La carte n'existait pas à l'ouverture de la page.
      if (window.location.hash === `#${card.id}`) window.LuxaScroll.to(card);
    }

    input.addEventListener("change", async () => {
      const [file] = input.files;
      if (!file) return;
      const id = owner;
      tell("Préparation de la photo…");
      try {
        // Une image illisible laisse la photo précédente.
        const bitmap = await createImageBitmap(file);
        if (owner !== id) return;
        setPhoto(null);
        canvas.hidden = remove.hidden = false;
        profile.start(bitmap);
        tell("Photo prête : cadre-la dans le rond, puis enregistre ta page.");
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
      const kept = profile.current();
      const next = kept ? encodePhoto(canvas) : photo;
      const page = { photo: next, bio: bio.value.trim() || null, ...Object.fromEntries(CHOICES.map((name) => [name, form.elements[name].checked])) };
      const { error } = await attempt(() => account.memberPage.save(page));
      button.disabled = false;
      if (owner !== id) return;
      if (error) tell("Rien n'a été enregistré. Vérifie ta connexion, puis réessaie.", "error");
      else {
        // Recadrée ou retirée pendant l'envoi : ce dernier choix reste à enregistrer.
        if (kept && profile.current() === kept) setPhoto(next);
        tell("Ta page est enregistrée.", "success");
      }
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
