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

  // ---- Photos et vidéos ------------------------------------------------------------
  const LEVELS = ["bronze", "argent", "or", "elite", "champion", "chad", "ultime"];
  const SKILLS = { musculation: "Rang Musculation", ...Object.assign({}, ...Object.values(SPORTS).map((sport) => sport.marks)) };
  function markOf(skill, amount) {
    if (skill === "musculation") return window.luxaFitPerformance?.getRankName(LEVELS[amount - 1]) ?? "";
    return Object.hasOwn(SPORTS.strength.marks, skill) ? `${number(amount)}\u00a0kg` : clock(amount);
  }
  const titleOf = ({ skill, amount }) => (skill ? [SKILLS[skill], markOf(skill, amount)].filter(Boolean).join("\u00a0: ") : "");
  async function readMedia(path) {
    const { data, error } = await attempt(() => account.pageMedia.read(path));
    if (error) throw error;
    return data;
  }
  // Dessinée dans un <canvas>, comme la photo de profil.
  async function paintMedia(canvas, path) {
    const bitmap = await createImageBitmap(await readMedia(path));
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    canvas.getContext("2d").drawImage(bitmap, 0, 0);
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
    const dialog = el("dialog", "member-media-dialog");
    dialog.setAttribute("aria-label", name);
    const canvas = el("canvas");
    canvas.width = source.width;
    canvas.height = source.height;
    canvas.getContext("2d").drawImage(source, 0, 0);
    const close = el("button", "btn btn-outline", "Fermer");
    close.type = "button";
    close.addEventListener("click", () => dialog.close());
    dialog.addEventListener("click", (event) => event.target === dialog && dialog.close());
    dialog.addEventListener("close", () => dialog.remove());
    dialog.append(canvas, close);
    document.body.append(dialog);
    dialog.showModal();
  }
  function photoTile({ path }, name) {
    const tile = el("button", "member-media-tile");
    tile.type = "button";
    tile.disabled = true;
    tile.setAttribute("aria-label", `Agrandir : ${name}`);
    const canvas = el("canvas");
    tile.append(canvas);
    tile.addEventListener("click", () => enlarge(canvas, name));
    whenSeen(tile, () =>
      paintMedia(canvas, path).then(
        () => (tile.disabled = false),
        (error) => {
          console.warn("Photo non lue.", error);
          tile.replaceChildren(el("span", "", "Photo indisponible"));
        },
      ),
    );
    return tile;
  }
  // Une vidéo n'est chargée que si on la demande : elle peut peser 50 Mo.
  function videoTile({ path, size }, name) {
    const tile = el("div", "member-media-tile");
    const play = el("button", "member-media-play");
    play.type = "button";
    const label = el("span", "", "Lire la vidéo");
    const icon = el("span", "member-media-icon", "▶\ufe0e");
    icon.setAttribute("aria-hidden", "true");
    const weight = el("small", "", size ? `${number(Math.max(0.1, size / 1024 / 1024))}\u00a0Mo` : "");
    const status = el("span", "visually-hidden");
    status.setAttribute("role", "status");
    play.append(icon, label, el("span", "visually-hidden", ` : ${name}`), weight);
    tile.append(play, status);
    play.addEventListener("click", async () => {
      play.disabled = true;
      status.textContent = label.textContent = "Chargement…";
      const fail = (error) => {
        console.warn("Vidéo non lue.", error);
        tile.replaceChildren(play, status);
        play.disabled = false;
        status.textContent = label.textContent = "Cette vidéo ne peut pas être lue ici. Réessayer";
      };
      try {
        const video = el("video");
        video.src = URL.createObjectURL(await readMedia(path));
        video.controls = video.playsInline = true;
        video.setAttribute("aria-label", name);
        video.addEventListener("error", () => fail(video.error), { once: true });
        status.textContent = "";
        tile.replaceChildren(video, status);
        video.focus();
        video.play().catch(() => {}); // le bouton de lecture reste affiché
      } catch (error) {
        fail(error);
      }
    });
    return tile;
  }
  function gallery(page) {
    const list = el("ul", "member-page-media");
    list.setAttribute("role", "list");
    list.append(
      ...page.media.map((media, index) => {
        const isVideo = media.kind === "video";
        const title = titleOf(media);
        const name = title || `${isVideo ? "vidéo" : "photo"} ${index + 1} de ${page.pseudonym}`;
        const item = el("li");
        item.append(isVideo ? videoTile(media, name) : photoTile(media, name));
        if (title) item.append(el("strong", "", title), el("span", "ranking-tag", "Performance validée"));
        return item;
      }),
    );
    return section(page.is_me ? "Mes photos et vidéos" : "Ses photos et vidéos", list);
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
      ...(page.media?.length ? [gallery(page)] : []),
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

    // ---- Photos et vidéos de la page
    const album = card.querySelector("[data-page-media]");
    const albumList = album.querySelector("[data-page-media-list]");
    const albumForm = album.querySelector("[data-page-media-form]");
    const albumStatus = album.querySelector("[data-page-media-status]");
    const { file: picker, skill: choice } = albumForm.elements;
    function tellAlbum(message, type = "info") {
      albumStatus.textContent = message;
      albumStatus.dataset.state = type;
    }
    function mediaRow(media) {
      const { path, kind, skill, is_shown: isShown } = media;
      const item = el("li");
      const what = kind === "video" ? "Vidéo" : "Photo";
      const name = [what, skill ? titleOf(media) : ""].filter(Boolean).join(", ");
      if (kind === "photo") {
        const canvas = el("canvas");
        canvas.setAttribute("aria-hidden", "true");
        whenSeen(canvas, () => paintMedia(canvas, path).catch((error) => console.warn("Photo non lue.", error)));
        item.append(canvas);
      } else {
        const icon = el("span", "member-media-icon", "▶\ufe0e");
        icon.setAttribute("aria-hidden", "true");
        item.append(icon);
      }
      const text = el("p", "account-sync-text");
      text.append(el("strong", "", name), el("br"), isShown ? "Visible sur ta page" : "Cachée tant que cette performance n'est pas validée");
      const drop = el("button", "btn btn-outline", "Retirer");
      drop.type = "button";
      drop.setAttribute("aria-label", `Retirer : ${name}`);
      drop.addEventListener("click", async () => {
        const id = owner;
        drop.disabled = true;
        const { error } = await attempt(() => account.pageMedia.remove(path));
        if (owner !== id) return;
        if (error) {
          drop.disabled = false;
          return tellAlbum("Rien n'a changé. Vérifie ta connexion, puis réessaie.", "error");
        }
        tellAlbum(`${what} retirée.`, "success");
        await loadAlbum();
        album.querySelector("h4").focus({ preventScroll: true });
      });
      item.append(text, drop);
      return item;
    }
    async function loadAlbum() {
      const id = owner;
      const { data, error } = await attempt(account.pageMedia.mine);
      if (owner !== id) return;
      // Hors du classement, sa page n'existe pas : il peut seulement retirer.
      album.hidden = Boolean(error) || (!data.marks && !data.media.length);
      if (album.hidden) return;
      albumForm.hidden = !data.marks;
      const kept = choice.value;
      choice.replaceChildren(new Option("Moi", ""), ...Object.keys(SKILLS).filter((skill) => data.marks?.[skill]).map((skill) => new Option(titleOf({ skill, amount: data.marks[skill] }), skill)));
      choice.value = kept;
      if (choice.selectedIndex < 0) choice.value = "";
      albumList.replaceChildren(...data.media.map(mediaRow));
    }
    albumForm.addEventListener("submit", async (event) => {
      event.preventDefault();
      const [file] = picker.files;
      const id = owner;
      const button = albumForm.querySelector('button[type="submit"]');
      if (!file || button.disabled) return;
      button.disabled = true;
      tellAlbum("Envoi en cours : garde cette page ouverte.");
      let failure = "";
      try {
        await window.LuxaPageMedia.send(file, choice.value || null);
      } catch (error) {
        failure = error.message;
      }
      button.disabled = false;
      if (owner !== id) return;
      if (failure) return tellAlbum(failure, "error");
      const isWaiting = Boolean(choice.value);
      albumForm.reset();
      tellAlbum(isWaiting ? "Ajoutée. Elle apparaît sur ta page dès que cette performance est validée." : "Ajoutée à ta page.", "success");
      await loadAlbum();
    });

    async function load({ user }) {
      const id = user?.id ?? null;
      if (id === owner) return;
      owner = id;
      card.hidden = album.hidden = true;
      albumList.replaceChildren();
      albumForm.reset();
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
