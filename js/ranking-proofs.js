// Preuves du classement (classements.html, avec js/ranking-podium.js). Un membre envoie
// une photo ou une vidéo de ses performances ; elles n'entrent dans le classement qu'une
// fois validées dans « Performances à valider », section réservée à l'administrateur.
// Le site ne fait qu'afficher : c'est la base qui lit les records, vérifie qui est
// administrateur et ne classe que ce qui est validé. Rien n'est gardé sur l'appareil.
// Règles, droits et limites : docs/superpowers/specs/2026-12-23-preuves-classement/README.md.
(() => {
  const View = window.LuxaRankingView;
  const Form = window.LuxaRankingForm;
  const Podium = window.LuxaRankingPodium;
  const { EVENTS } = window.LuxaRankingReference;
  const { el, button } = View;

  const SKILLS = [...EVENTS.strength, ...EVENTS.running, "hyrox", ...EVENTS.hyrox];
  const isLoad = (skill) => EVENTS.strength.includes(skill);
  const isRace = (skill) => skill === "hyrox" || EVENTS.hyrox.includes(skill);
  const nameOf = (skill) => (skill === "hyrox" ? "Chrono HYROX" : View.EVENT_NAMES[skill]);
  const markOf = (skill, amount) => (isLoad(skill) ? View.formatKg(Number(amount)) : View.formatTime(Math.round(amount)));
  const DIVISIONS = window.LuxaRankingHyrox.DIVISIONS;
  const SEXES = { homme: "Homme", femme: "Femme" };

  // Même limite que l'espace « preuves » de Supabase : le plus que permet l'offre gratuite.
  const MAX_SIZE = 50 * 1024 * 1024;
  const VIDEOS = { "video/mp4": "mp4", "video/quicktime": "mov", "video/webm": "webm" };
  const EXTENSIONS = { mp4: "video/mp4", m4v: "video/mp4", mov: "video/quicktime", webm: "video/webm" };
  const PHOTO_SIDE = 2000;

  let owner = null; // membre auquel appartient tout ce qui suit
  let mine = null; // réponse de my_proofs
  let queue = null; // performances à valider, par fichier ; null : pas encore lues
  let isQueueFailed = false;
  let turn = 0; // seule la dernière lecture compte
  let isOpen = false;

  function card(className, title, id) {
    const node = el("section", `ranking-card ranking-proofs ${className}`);
    const heading = el("h2", "ranking-card-name", title);
    heading.id = id;
    heading.tabIndex = -1;
    node.setAttribute("aria-labelledby", id);
    node.hidden = true;
    const body = el("div", "ranking-proof-list");
    const status = el("p", "ranking-text");
    status.setAttribute("role", "status");
    node.append(heading, body, status);
    return { node, heading, body, status };
  }
  const adminCard = card("is-admin", "Performances à valider", "ranking-queue-title");
  const memberCard = card("is-member", "Mes preuves", "ranking-proofs-title");

  const attempt = async (call) => {
    try {
      return await call();
    } catch (error) {
      return { data: null, error };
    }
  };
  // Le bouton utilisé disparaît souvent avec sa ligne : le focus va au titre.
  function paint(target, nodes) {
    const hadFocus = target.body.contains(document.activeElement);
    target.body.replaceChildren(...nodes);
    if (hadFocus) target.heading.focus({ preventScroll: true });
  }

  // ---- Lecture -----------------------------------------------------------------
  async function load() {
    const id = owner;
    const { proofs } = window.LuxaAccount;
    if (!id) return;
    const current = (turn += 1);
    const { data, error } = await attempt(proofs.mine);
    if (current !== turn || owner !== id) return;
    // Sans réponse (ou sans la migration), l'affichage précédent reste.
    if (error) return;
    mine = data;
    drawMember();
    adminCard.node.hidden = !mine.is_admin;
    if (!mine.is_admin) return;
    const next = await readQueue();
    if (current !== turn || owner !== id) return;
    isQueueFailed = !next;
    if (next) queue = next;
    drawQueue();
  }
  async function readQueue() {
    const { proofs } = window.LuxaAccount;
    const { data: rows, error } = await attempt(proofs.queue);
    if (error) return null;
    const files = group(rows);
    if (!files.length) return [];
    const { data: links } = await attempt(() => proofs.links(files.map(([path]) => path)));
    const urls = Object.fromEntries((links ?? []).map(({ path, signedUrl }) => [path, signedUrl]));
    return files.map(([path, marks]) => ({ path, marks, url: urls[path] }));
  }
  function group(rows) {
    const files = new Map();
    rows.forEach((row) => files.set(row.path, [...(files.get(row.path) ?? []), row]));
    return [...files];
  }
  // Fichiers jugés, annulés ou remplacés. Un échec se rattrape à la prochaine visite.
  const clean = () => attempt(window.LuxaAccount.proofs.clean);

  // ---- Membre ------------------------------------------------------------------
  const proofOf = (skill, status) => mine.proofs.find((proof) => proof.skill === skill && proof.status === status);
  // Même règle que submit_proof : un record déclaré, pas en attente, et mieux que celui
  // déjà validé dans la même division.
  function toProve() {
    return SKILLS.filter((skill) => {
      const amount = mine.marks?.[skill];
      if (!amount || proofOf(skill, "pending")) return false;
      const approved = proofOf(skill, "approved");
      if (!approved || (isRace(skill) && approved.division !== mine.division)) return true;
      return isLoad(skill) ? amount > approved.amount : amount < approved.amount;
    });
  }
  const STATES = { pending: "En attente", approved: "Validée", refused: "Refusée" };
  function proofRow(proof) {
    const { skill, status, amount, division, reason } = proof;
    const item = el("li", "ranking-proof");
    const text = el("div", "ranking-text");
    text.append(el("strong", "", `${nameOf(skill)} : ${markOf(skill, amount)}`));
    if (division) text.append(` (${DIVISIONS[division] ?? division})`);
    if (status === "refused" && reason) text.append(el("br"), `Motif : ${reason}`);
    const side = el("div", "ranking-buttons");
    side.append(el("span", "ranking-tag", STATES[status]));
    if (status !== "refused") {
      const label = status === "pending" ? "Annuler l'envoi" : "Retirer";
      const remove = button(label, "ranking-link", () => cancel(proof, remove));
      remove.setAttribute("aria-label", `${label} : ${nameOf(skill)}`);
      side.append(remove);
    }
    item.append(text, side);
    return item;
  }
  function drawMember() {
    const { node } = memberCard;
    // Les records de l'administrateur n'ont pas besoin de preuve.
    node.hidden = mine.is_admin || (!mine.marks && !mine.proofs.length);
    if (node.hidden) return paint(memberCard, []);
    const nodes = [el("p", "ranking-text", "Une performance entre dans le classement une fois validée. Envoie une vidéo de préférence, ou une photo.")];
    const waiting = toProve();
    if (mine.marks) {
      if (waiting.length) {
        nodes.push(
          el("p", "ranking-text", `À prouver : ${waiting.map((skill) => `${nameOf(skill)} (${markOf(skill, mine.marks[skill])})`).join(", ")}.`),
          button("Envoyer une preuve", "btn btn-primary", openForm),
        );
      } else if (!mine.proofs.length) nodes.push(el("p", "ranking-text", "Ajoute d'abord un record dans « Mes données »."));
    }
    if (mine.proofs.length) {
      const list = el("ul", "ranking-proof-list");
      list.setAttribute("role", "list");
      list.append(...SKILLS.flatMap((skill) => mine.proofs.filter((proof) => proof.skill === skill).map(proofRow)));
      nodes.push(list);
    }
    paint(memberCard, nodes);
  }
  async function cancel({ skill, status }, trigger) {
    trigger.disabled = true;
    const id = owner;
    const { error } = await attempt(() => window.LuxaAccount.proofs.cancel(skill, status));
    if (owner !== id) return;
    if (error) {
      trigger.disabled = false;
      memberCard.status.textContent = "Rien n'a changé. Vérifie ta connexion, puis réessaie.";
      return;
    }
    memberCard.status.textContent = status === "pending" ? `Envoi annulé : ${nameOf(skill)}.` : `${nameOf(skill)} n'est plus dans le classement.`;
    if (status === "approved") Podium.refresh();
    await clean();
    await load();
  }

  // ---- Envoi -------------------------------------------------------------------
  // Une photo est redessinée : plus légère, et sans le lieu de la prise de vue.
  async function readPhoto(file) {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, PHOTO_SIDE / Math.max(bitmap.width, bitmap.height));
    const canvas = el("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext("2d").drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const photo = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.85));
    if (!photo) throw new Error("Photo illisible.");
    return { file: photo, extension: "jpg" };
  }
  async function prepare(file) {
    const extension = file.name.split(".").at(-1).toLowerCase();
    const type = file.type || EXTENSIONS[extension] || "";
    if (Object.hasOwn(VIDEOS, type)) {
      if (file.size > MAX_SIZE) throw new Error("Cette vidéo dépasse 50 Mo. Coupe-la pour ne garder que l'essentiel, ou filme en 1080p ou en 720p.");
      return { file: file.type ? file : new Blob([file], { type }), extension: VIDEOS[type] };
    }
    if (type.startsWith("video/")) throw new Error("Ce format de vidéo n'est pas accepté. Choisis une vidéo MP4, MOV ou WebM.");
    try {
      return await readPhoto(file);
    } catch (error) {
      console.warn("Photo refusée.", error);
      throw new Error("Ce fichier ne peut pas être lu. Choisis une vidéo MP4 ou MOV, ou une photo JPEG ou PNG.", { cause: error });
    }
  }
  function openForm() {
    const skills = toProve();
    const frame = Form.openWindow("Envoyer une preuve");
    const form = el("form", "ranking-proof-form");
    form.noValidate = true;
    const choice = el("fieldset", "ranking-choice");
    choice.append(el("legend", "", "Performances visibles sur ce fichier"));
    const pills = el("div", "ranking-pills");
    const inputs = skills.map((skill) => {
      const pill = el("label", "ranking-pill");
      const input = el("input");
      Object.assign(input, { type: "checkbox", value: skill, checked: skills.length === 1 });
      pill.append(input, el("span", "", `${nameOf(skill)} : ${markOf(skill, mine.marks[skill])}`));
      pills.append(pill);
      return input;
    });
    choice.append(pills);
    const field = el("label", "ranking-field");
    const picker = el("input");
    Object.assign(picker, { type: "file", accept: "image/*,video/mp4,video/quicktime,video/webm" });
    field.append(el("span", "", "Vidéo (de préférence) ou photo"), picker);
    const line = Form.errorLine();
    const progress = el("p", "ranking-text");
    progress.setAttribute("role", "status");
    const submit = el("button", "btn btn-primary", "Envoyer");
    submit.type = "submit";
    form.append(
      choice,
      field,
      el("p", "ranking-help", "Force : le mouvement entier, avec les disques visibles. Course et HYROX : ton résultat officiel, ou l'écran de ta montre. 50 Mo au plus par vidéo."),
      el("p", "ranking-help", "Seul LUXA FIT regarde ce fichier. Il est effacé dès que la décision est prise."),
      line,
      progress,
      submit,
    );
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      if (submit.disabled) return;
      line.textContent = "";
      const chosen = inputs.filter((input) => input.checked).map((input) => input.value);
      const [file] = picker.files;
      if (!chosen.length) {
        line.textContent = "Choisis au moins une performance.";
        return inputs[0]?.focus();
      }
      if (!file) {
        line.textContent = "Choisis une vidéo ou une photo.";
        return picker.focus();
      }
      submit.disabled = true;
      progress.textContent = "Envoi en cours : garde cette page ouverte.";
      const failure = await send(chosen, file);
      submit.disabled = false;
      progress.textContent = "";
      if (failure === null) return; // déconnecté pendant l'envoi
      if (failure) {
        line.textContent = failure;
        return;
      }
      memberCard.status.textContent = "Preuve envoyée. Ta performance apparaîtra dans le classement une fois validée.";
      frame.close();
      // Un envoi refusé vient peut-être d'être remplacé, avec son fichier.
      await clean();
      await load();
    });
    frame.body.append(form);
  }
  // "" : envoyé ; null : le membre a changé ; sinon, ce qui empêche l'envoi.
  async function send(skills, source) {
    const id = owner;
    const { proofs } = window.LuxaAccount;
    let ready;
    try {
      ready = await prepare(source);
    } catch (error) {
      return error.message;
    }
    if (owner !== id) return null;
    const path = `${id}/${crypto.randomUUID()}.${ready.extension}`;
    const sent = await attempt(() => proofs.upload(path, ready.file));
    if (owner !== id) return null;
    if (sent.error) {
      console.warn("Preuve non envoyée.", sent.error);
      return /row-level security/i.test(sent.error.message)
        ? "Trop de preuves attendent déjà une décision. Réessaie quand elles auront été regardées."
        : "Le fichier n'a pas pu être envoyé. Vérifie ta connexion, puis réessaie.";
    }
    const { error } = await attempt(() => proofs.submit(path, skills));
    if (owner !== id) return null;
    if (!error) return "";
    console.warn("Preuve refusée par la base.", error);
    await clean();
    return /luxa-proof-record/.test(error.message)
      ? "Tes records ont changé entre-temps. Recharge la page, puis recommence."
      : "L'envoi n'a pas abouti. Vérifie ta connexion, puis réessaie.";
  }

  // ---- Administrateur ------------------------------------------------------------
  function drawQueue() {
    const nodes = [];
    if (isQueueFailed) nodes.push(el("p", "ranking-text", "Les performances à valider n'ont pas pu être lues."), button("Réessayer", "btn btn-outline", load));
    else if (!queue.length) nodes.push(el("p", "ranking-text", "Rien à valider pour l'instant."));
    else nodes.push(...queue.map(fileCard));
    nodes.push(el("p", "ranking-help", "Toi seul vois cette section. Tes propres records entrent dans le classement sans preuve."));
    paint(adminCard, nodes);
  }
  function fileCard(entry) {
    const { path, marks, url } = entry;
    const [{ pseudonym, sex, sent_at: sentAt }] = marks;
    const node = el("article", "ranking-proof-file");
    node.append(el("h3", "", pseudonym), el("p", "ranking-help", [SEXES[sex], `envoyé le ${View.formatInstant(sentAt)}`].filter(Boolean).join(", ")));
    if (url) {
      const open = el("a", "btn btn-outline", `Voir la ${path.endsWith(".jpg") ? "photo" : "vidéo"} (nouvel onglet)`);
      Object.assign(open, { href: url, target: "_blank", rel: "noopener noreferrer" });
      node.append(open);
    } else node.append(el("p", "ranking-error", "Le fichier n'est pas disponible. Recharge la page, ou refuse l'envoi pour en demander un autre."));
    const list = el("ul", "ranking-proof-list");
    list.setAttribute("role", "list");
    list.append(
      ...marks.map(({ skill, amount, division, previous }) => {
        const item = el("li", "ranking-proof");
        const text = el("div", "ranking-text");
        text.append(el("strong", "", `${nameOf(skill)} : ${markOf(skill, amount)}`));
        if (division) text.append(` (${DIVISIONS[division] ?? division})`);
        if (previous) text.append(el("br"), `Déjà validé : ${markOf(skill, previous)}`);
        const label = `${nameOf(skill)}, ${pseudonym}`;
        const accept = button("Accepter", "btn btn-primary", () => decide(entry, [skill], true));
        accept.setAttribute("aria-label", `Accepter : ${label}`);
        const refuse = button("Refuser", "btn btn-outline", () => openRefusal(entry, skill));
        refuse.setAttribute("aria-label", `Refuser : ${label}`);
        const side = el("div", "ranking-buttons");
        side.append(accept, refuse);
        item.append(text, side);
        return item;
      }),
    );
    node.append(list);
    if (marks.length > 1) {
      const all = button("Tout accepter", "ranking-link", () => decide(entry, marks.map(({ skill }) => skill), true));
      all.setAttribute("aria-label", `Tout accepter : ${pseudonym}`);
      node.append(all);
    }
    return node;
  }
  function openRefusal(entry, skill) {
    const frame = Form.openWindow("Refuser cette performance ?");
    const form = el("form", "ranking-proof-form");
    const field = el("label", "ranking-field");
    const reason = el("textarea");
    Object.assign(reason, { rows: 3, maxLength: 300 });
    field.append(el("span", "", "Motif, lu par le membre (facultatif)"), reason);
    const submit = el("button", "btn btn-primary", "Refuser");
    submit.type = "submit";
    form.append(el("p", "ranking-text", `${entry.marks[0].pseudonym}, ${nameOf(skill)}. Le membre pourra envoyer une autre preuve.`), field, submit);
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      frame.close();
      decide(entry, [skill], false, reason.value.trim());
    });
    frame.body.append(form);
  }
  let isDeciding = false;
  async function decide({ path, marks }, skills, isApproved, reason) {
    if (isDeciding) return;
    isDeciding = true;
    const id = owner;
    const { status } = adminCard;
    status.textContent = "Enregistrement…";
    const { data: count, error } = await attempt(() => window.LuxaAccount.proofs.decide(path, skills, isApproved, reason));
    isDeciding = false;
    if (owner !== id) return;
    if (error) {
      status.textContent = "Ta décision n'a pas été enregistrée. Vérifie ta connexion, puis réessaie.";
      return;
    }
    const names = `${marks[0].pseudonym}, ${skills.map(nameOf).join(", ")}`;
    status.textContent = count ? `${isApproved ? "Accepté" : "Refusé"} : ${names}.` : `${names} : cet envoi a été annulé ou remplacé entre-temps.`;
    if (isApproved && count) Podium.refresh();
    await clean();
    await load();
  }

  // ---- Mises à jour --------------------------------------------------------------
  function reset(id = null) {
    owner = id;
    turn += 1;
    [mine, queue, isQueueFailed, isOpen, isDeciding] = [null, null, false, false, false];
    [adminCard, memberCard].forEach((target) => {
      target.node.hidden = true;
      target.body.replaceChildren();
      target.status.textContent = "";
    });
  }
  // Fin d'une synchronisation : un record vient peut-être d'arriver dans le compte.
  let lastSync = null;
  window.addEventListener("luxafit:accountchange", () => {
    const state = window.LuxaAccount.getState();
    if (!isOpen || state.syncing || state.lastSync === lastSync || state.user?.id !== owner) return;
    lastSync = state.lastSync;
    load();
  });
  window.addEventListener("luxafit:podiumchange", async ({ detail }) => {
    // Il quitte le classement : ce qui attendait ne sera pas regardé.
    if (!detail.isIn) {
      await attempt(window.LuxaAccount.proofs.cancelPending);
      await clean();
    }
    load();
  });

  window.LuxaRankingProofs = Object.freeze({
    // Le podium, entre ce que l'administrateur doit valider et les preuves du membre.
    around(podium) {
      const { user, lastSync: synced } = window.LuxaAccount.getState();
      if ((user?.id ?? null) !== owner) reset(user?.id ?? null);
      if (!isOpen) {
        isOpen = true;
        lastSync = synced;
        load().then(() => mine?.is_admin && clean());
      }
      return [adminCard.node, podium, memberCard.node];
    },
    reset: () => reset(),
  });
})();
