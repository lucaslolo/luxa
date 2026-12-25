// Preuves du classement (classements.html, avec js/ranking-podium.js). Chaque sport demande
// la sienne : photos ou vidéo par e-mail, lien Strava, ou de quoi retrouver un temps officiel HYROX. Les
// performances n'entrent dans le classement qu'une fois validées dans « Performances à valider », section réservée à l'administrateur.
// Le site ne fait qu'afficher : c'est la base qui lit les records, vérifie qui est
// administrateur et ne classe que ce qui est validé. Rien n'est gardé sur l'appareil.
// Règles, droits et limites : docs/superpowers/specs/2026-12-23-preuves-classement/README.md.
(() => {
  const View = window.LuxaRankingView;
  const Form = window.LuxaRankingForm;
  const Podium = window.LuxaRankingPodium;
  const { EVENTS } = window.LuxaRankingReference;
  const { el, button } = View;

  // Ce que chaque sport demande ; la base applique les mêmes règles (submit_proof).
  const SPORTS = {
    musculation: {
      name: "Musculation",
      skills: ["musculation"],
      proof: "des photos récentes de toi, en tenue de sport : de face, de dos et de profil. Elles s'envoient par e-mail.",
    },
    strength: {
      name: "SBD",
      skills: EVENTS.strength,
      proof: "une vidéo par mouvement, en entier, avec les disques visibles. Tu peux n'en envoyer qu'une. Elles s'envoient par e-mail.",
    },
    running: {
      name: "Course à pied",
      skills: EVENTS.running,
      hasLink: true,
      proof: "le lien de ta sortie Strava ou, par e-mail, une photo de ta montre (Garmin ou autre) ou de ton résultat en compétition.",
    },
    hyrox: {
      name: "HYROX",
      skills: ["hyrox", ...EVENTS.hyrox],
      isOfficial: true,
      proof: "ton temps officiel seulement, avec ton nom, la catégorie, le lieu et la date de ta course.",
    },
  };
  const SKILLS = Object.values(SPORTS).flatMap(({ skills }) => skills);
  const isHigher = (skill) => skill === "musculation" || EVENTS.strength.includes(skill);
  const isRace = (skill) => SPORTS.hyrox.skills.includes(skill);
  const nameOf = (skill) => ({ hyrox: "Chrono HYROX", musculation: "Rang Musculation" })[skill] ?? View.EVENT_NAMES[skill];
  function markOf(skill, amount) {
    if (skill === "musculation") return Podium.levelName(amount);
    return isHigher(skill) ? View.formatKg(Number(amount)) : View.formatTime(Math.round(amount));
  }
  const DIVISIONS = window.LuxaRankingHyrox.DIVISIONS;
  const SEXES = { homme: "Homme", femme: "Femme" };

  // Boîte de l'éditeur, la même que sur confidentialite.html. Les photos et les vidéos y
  // arrivent : la base n'en garde aucune.
  const MAIL = "fitluxa@gmail.com";
  // Mêmes adresses que submit_proof.
  const STRAVA = /^https:\/\/((www\.)?strava\.com\/activities\/\d{1,20}|strava\.app\.link\/[A-Za-z0-9]{1,40})$/;
  const RESULTS = "https://results.hyrox.com/";

  let owner = null; // membre auquel appartient tout ce qui suit
  let mine = null; // réponse de my_proofs
  let queue = null; // performances à valider, par envoi ; null : pas encore lues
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
    // Une course officielle, un lien Strava ou un e-mail à chercher : tout est dans « details ».
    return group(rows).map(([path, marks]) => ({ path, marks, details: marks[0].details }));
  }
  function group(rows) {
    const files = new Map();
    rows.forEach((row) => files.set(row.path, [...(files.get(row.path) ?? []), row]));
    return [...files];
  }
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
      return isHigher(skill) ? amount > approved.amount : amount < approved.amount;
    });
  }
  const STATES = { pending: "En attente", approved: "Validée", refused: "Refusée" };
  function proofRow(proof) {
    const { skill, status, amount, division, reason, reference } = proof;
    const item = el("li", "ranking-proof");
    const text = el("div", "ranking-text");
    text.append(el("strong", "", `${nameOf(skill)} : ${markOf(skill, amount)}`));
    if (division) text.append(` (${DIVISIONS[division] ?? division})`);
    if (status === "refused" && reason) text.append(el("br"), `Motif : ${reason}`);
    const side = el("div", "ranking-buttons");
    side.append(el("span", "ranking-tag", STATES[status]));
    if (reference) {
      const again = button("Voir l'e-mail", "ranking-link", () => openMail(reference, mine.proofs.filter((other) => other.reference === reference)));
      again.setAttribute("aria-label", `Voir l'e-mail à envoyer : ${nameOf(skill)}`);
      side.append(again);
    }
    if (status !== "refused") {
      const label = status === "pending" ? "Annuler l'envoi" : "Retirer";
      const remove = button(label, "ranking-link", () => cancel(proof, remove));
      remove.setAttribute("aria-label", `${label} : ${nameOf(skill)}`);
      side.append(remove);
    }
    item.append(text, side);
    return item;
  }
  // Ce qu'il reste à prouver dans un sport, et avec quoi.
  function sportRow(sport, waiting) {
    const skills = sport.skills.filter((skill) => waiting.includes(skill));
    if (!skills.length) return [];
    const item = el("li", "ranking-proof");
    const text = el("div", "ranking-text");
    text.append(
      el("strong", "", sport.name),
      el("br"),
      `À prouver : ${skills.map((skill) => `${nameOf(skill)} (${markOf(skill, mine.marks[skill])})`).join(", ")}.`,
      el("br"),
      `Il faut ${sport.proof}`,
    );
    const open = button("Envoyer", "btn btn-primary", () => openForm(sport, skills));
    open.setAttribute("aria-label", `Envoyer une preuve : ${sport.name}`);
    item.append(text, open);
    return [item];
  }
  function drawMember() {
    const { node } = memberCard;
    // Les records de l'administrateur n'ont pas besoin de preuve.
    node.hidden = mine.is_admin || (!mine.marks && !mine.proofs.length);
    if (node.hidden) return paint(memberCard, []);
    const nodes = [el("p", "ranking-text", "Une performance entre dans le classement une fois validée. La preuve à envoyer dépend du sport.")];
    const waiting = toProve();
    if (mine.marks) {
      if (waiting.length) {
        const list = el("ul", "ranking-proof-list");
        list.setAttribute("role", "list");
        list.append(...Object.values(SPORTS).flatMap((sport) => sportRow(sport, waiting)));
        nodes.push(list);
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
    await load();
  }

  // ---- Envoi -------------------------------------------------------------------
  function field(label, values) {
    const node = el("label", "ranking-field");
    const input = Object.assign(el("input"), values);
    node.append(el("span", "", label), input);
    return { node, input };
  }

  // Photos ou vidéo par e-mail ; en course à pied, un lien Strava les remplace. read() : ce
  // qui est enregistré, ou { failure, input } s'il manque quelque chose.
  function mailFields(sport) {
    const link = sport.hasLink ? field("Lien de ta sortie Strava (facultatif)", { type: "url", inputMode: "url", placeholder: "https://www.strava.com/activities/…" }) : null;
    return {
      nodes: [
        ...(link ? [link.node, el("p", "ranking-help", "Ta sortie Strava doit être visible par tous. Sans lien, tu enverras une photo par e-mail à l'étape suivante.")] : []),
        el("p", "ranking-help", `Il faut ${sport.proof}`),
      ],
      read() {
        // Un lien partagé porte souvent des paramètres de suivi : ils ne servent à rien.
        const address = link?.input.value.trim().replace(/\/?([?#].*)?$/, "") ?? "";
        if (!address) return { details: { mail: true } };
        return STRAVA.test(address) ? { details: { link: address } } : { failure: "Colle le lien d'une sortie Strava, comme https://www.strava.com/activities/123456.", input: link.input };
      },
    };
  }
  // L'e-mail à envoyer, déjà rempli. Son numéro permet à l'administrateur de le retrouver.
  function openMail(reference, marks) {
    const frame = Form.openWindow("Envoie ta preuve par e-mail");
    const subject = `Preuve ${reference} : ${marks.map(({ skill, amount }) => `${nameOf(skill)} ${markOf(skill, amount)}`).join(", ")}`;
    const text = "Je joins ma preuve (photos ou vidéo) à cet e-mail.";
    const facts = el("dl", "ranking-proof-race");
    facts.append(el("dt", "", "À"), el("dd", "", MAIL), el("dt", "", "Objet"), el("dd", "", subject));
    const write = Object.assign(el("a", "btn btn-primary", "Écrire l'e-mail"), { href: `mailto:${MAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(text)}` });
    const status = el("p", "ranking-text");
    status.setAttribute("role", "status");
    const copy = button("Copier l'adresse et l'objet", "btn btn-outline", async () => {
      const { error } = await attempt(async () => (await navigator.clipboard.writeText(`${MAIL}\n${subject}`), {}));
      status.textContent = error ? "La copie n'a pas marché : recopie l'adresse et l'objet." : "Adresse et objet copiés.";
    });
    const row = el("div", "ranking-buttons");
    row.append(write, copy);
    frame.body.append(
      el("p", "ranking-text", "Ta demande est enregistrée. Il reste à envoyer cet e-mail, avec tes photos ou ta vidéo en pièce jointe. Garde le numéro dans l'objet."),
      facts,
      row,
      status,
      el("p", "ranking-help", "Un e-mail contient 25 Mo au plus. Pour une vidéo plus lourde, colle un lien de partage (Google Drive, iCloud). Tu retrouves cet e-mail dans « Mes preuves »."),
      el("p", "ranking-help", "Seul LUXA FIT regarde tes photos et tes vidéos. Ton e-mail est supprimé une fois la décision prise."),
    );
  }
  // Un temps HYROX se vérifie dans les résultats officiels : aucun fichier.
  function raceFields() {
    const race = window.luxaHyroxRaceData.getSnapshot();
    const event = window.LuxaHyroxEvents.find(race.raceId);
    const { sex } = window.LuxaAthleteProfile.load().profile;
    const text = { type: "text", maxLength: 100 };
    const inputs = {
      first_name: field("Prénom", { ...text, autocomplete: "given-name" }),
      last_name: field("Nom", { ...text, autocomplete: "family-name" }),
      place: field("Lieu de la course", { ...text, value: event?.city ?? "" }),
      date: field("Date de la course", { type: "date", min: "2017-01-01", max: View.today(), value: event?.start ?? "" }),
    };
    const category = el("p", "ranking-text", "Catégorie : ");
    category.append(el("strong", "", ["HYROX", DIVISIONS[mine.division], SEXES[sex]].filter(Boolean).join(" ")), ", d'après « Mes données ».");
    return {
      nodes: [
        ...Object.values(inputs).map(({ node }) => node),
        category,
        el("p", "ranking-help", "Écris ton nom comme dans les résultats officiels : LUXA FIT y cherche ton temps. Une simulation ou un temps d'entraînement ne compte pas."),
        el("p", "ranking-help", "Seul LUXA FIT lit ton nom, le lieu et la date. Ils sont effacés dès que la décision est prise."),
      ],
      read() {
        const details = Object.fromEntries(Object.entries(inputs).map(([key, { input }]) => [key, input.value.trim()]));
        const missing = Object.values(inputs).find(({ input }) => !input.value.trim());
        if (missing) return { failure: "Remplis le prénom, le nom, le lieu et la date.", input: missing.input };
        if (!inputs.date.input.checkValidity()) return { failure: "Vérifie la date de ta course.", input: inputs.date.input };
        return { details };
      },
    };
  }

  // Même calcul que my_proofs.
  const referenceOf = (code) => code.slice(0, 8).toUpperCase();
  function openForm(sport, skills) {
    const frame = Form.openWindow(`Envoyer une preuve\u00a0: ${sport.name}`);
    const form = el("form", "ranking-proof-form");
    form.noValidate = true;
    const choice = el("fieldset", "ranking-choice");
    choice.append(el("legend", "", sport.isOfficial ? "Temps de cette course" : "Performances à prouver"));
    const pills = el("div", "ranking-pills");
    const inputs = skills.map((skill) => {
      const pill = el("label", "ranking-pill");
      const input = el("input");
      // Les résultats officiels donnent aussi les stations.
      Object.assign(input, { type: "checkbox", value: skill, checked: skills.length === 1 || Boolean(sport.isOfficial) });
      pill.append(input, el("span", "", `${nameOf(skill)} : ${markOf(skill, mine.marks[skill])}`));
      pills.append(pill);
      return input;
    });
    choice.append(pills);
    const fields = sport.isOfficial ? raceFields() : mailFields(sport);
    const line = Form.errorLine();
    const progress = el("p", "ranking-text");
    progress.setAttribute("role", "status");
    const submit = el("button", "btn btn-primary", "Envoyer");
    submit.type = "submit";
    form.append(choice, ...fields.nodes);
    if (sport.name === "Musculation") form.append(el("p", "ranking-help", "Une fois validé, ton rang Musculation est visible par tous dans le classement, jamais tes photos ni tes notes."));
    form.append(line, progress, submit);
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      if (submit.disabled) return;
      line.textContent = "";
      const chosen = inputs.filter((input) => input.checked).map((input) => input.value);
      if (!chosen.length) {
        line.textContent = "Choisis au moins une performance.";
        return inputs[0]?.focus();
      }
      const proof = fields.read();
      if (proof.failure) {
        line.textContent = proof.failure;
        return proof.input.focus();
      }
      submit.disabled = true;
      progress.textContent = "Enregistrement…";
      const id = owner;
      // L'adresse ne fait que désigner l'envoi ; son début est le numéro de l'e-mail.
      const code = crypto.randomUUID();
      const { error } = await attempt(() => window.LuxaAccount.proofs.submit(`${id}/${code}`, chosen, proof.details));
      submit.disabled = false;
      progress.textContent = "";
      if (owner !== id) return; // déconnecté pendant l'envoi
      if (error) {
        console.warn("Preuve refusée par la base.", error);
        line.textContent = /luxa-proof-record/.test(error.message)
          ? "Tes records ont changé entre-temps. Recharge la page, puis recommence."
          : "L'envoi n'a pas abouti. Vérifie ta connexion, puis réessaie.";
        return;
      }
      if (proof.details.mail) openMail(referenceOf(code), chosen.map((skill) => ({ skill, amount: mine.marks[skill] })));
      else {
        memberCard.status.textContent = "Preuve envoyée. Ta performance apparaîtra dans le classement une fois validée.";
        frame.close();
      }
      await load();
    });
    frame.body.append(form);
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
  function outside(text, href) {
    const link = el("a", "btn btn-outline", `${text} (nouvel onglet)`);
    return Object.assign(link, { href, target: "_blank", rel: "noopener noreferrer" });
  }
  // Ce que l'administrateur doit regarder.
  function evidence({ path, details, marks }) {
    if (details?.link) return STRAVA.test(details.link) ? [outside("Voir la sortie Strava", details.link)] : [el("p", "ranking-error", "Ce lien n'est pas valable. Refuse l'envoi pour en demander un autre.")];
    if (details?.last_name) {
      const facts = el("dl", "ranking-proof-race");
      const [{ sex, division }] = marks;
      Object.entries({
        "Nom et prénom": `${details.last_name} ${details.first_name}`,
        Lieu: details.place,
        Date: View.formatDay(details.date),
        Catégorie: ["HYROX", DIVISIONS[division] ?? division, SEXES[sex]].filter(Boolean).join(" "),
      }).forEach(([name, value]) => facts.append(el("dt", "", name), el("dd", "", value)));
      return [facts, outside("Ouvrir les résultats officiels HYROX", RESULTS)];
    }
    const reference = referenceOf(path.split("/").at(-1));
    return [
      el("p", "ranking-text", `Preuve par e-mail : cherche le numéro ${reference} dans ${MAIL}. S'il n'y est pas encore, attends avant de décider.`),
      outside("Chercher l'e-mail", `https://mail.google.com/mail/?authuser=${MAIL}#search/${reference}`),
    ];
  }
  function fileCard(entry) {
    const { marks } = entry;
    const [{ pseudonym, sex, sent_at: sentAt }] = marks;
    const node = el("article", "ranking-proof-file");
    node.append(el("h3", "", pseudonym), el("p", "ranking-help", [SEXES[sex], `envoyé le ${View.formatInstant(sentAt)}`].filter(Boolean).join(", ")));
    node.append(...evidence(entry));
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
  async function decide({ path, marks, details }, skills, isApproved, reason) {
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
    status.textContent = count ? `${isApproved ? "Accepté" : "Refusé"} : ${names}.${details?.mail ? " Pense à supprimer son e-mail." : ""}` : `${names} : cet envoi a été annulé ou remplacé entre-temps.`;
    if (isApproved && count) Podium.refresh();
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
        load();
      }
      return [adminCard.node, podium, memberCard.node];
    },
    reset: () => reset(),
  });
})();
