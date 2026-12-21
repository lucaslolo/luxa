// Dashboard · « Mes douleurs » (R-0 § 3.6, lot R-D1) : douleurs déclarées par
// le membre. Une douleur active d'une zone articulaire a le même effet qu'une
// limitation du profil (LuxaAthleteProfile.flags) ; « Autre » ne change rien
// d'office. Les anciennes limitations du profil sont présentées au membre :
// seule sa réponse les change. Aucun diagnostic ; textes via textContent.
(() => {
  const section = document.querySelector("[data-pains]");
  if (!section) return;
  const Log = window.LuxaTrainingLog;
  const Profile = window.LuxaAthleteProfile;
  if (!Log || !Profile) throw new Error("Les douleurs nécessitent js/training-log.js et js/athlete-profile.js.");

  const form = section.querySelector("[data-pains-form]");
  const list = section.querySelector("[data-pains-list]");
  const history = section.querySelector("[data-pains-history]");
  const legacy = section.querySelector("[data-pains-legacy]");
  const status = section.querySelector("[data-pains-status]");
  const count = section.querySelector("[data-pains-count]");
  const input = (name) => form.elements.namedItem(name);
  const LABELS = { ...Object.fromEntries(Profile.PAIN_LIMITATIONS.map((zone) => [zone, Profile.OPTIONS.limitations[zone]])), autre: "Autre" };
  const LONG_DAYS = 7;

  const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  };
  const today = () => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  };
  const formatDay = (iso) => new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long", year: "numeric" }).format(new Date(`${iso}T12:00:00`));
  const daysSince = (iso) => Math.round((new Date(`${today()}T12:00:00`) - new Date(`${iso}T12:00:00`)) / 86400000);
  function setStatus(message, state) {
    status.textContent = message;
    status.dataset.state = state;
  }

  // ---- Anciennes limitations du profil ---------------------------------------
  // Présentées tant que le membre n'a pas répondu (acks.limitations).
  const legacyZones = (profile) => profile.limitations.filter((zone) => Profile.PAIN_LIMITATIONS.includes(zone));
  function answerLegacy(zone, keep) {
    const { profile } = Profile.load();
    if (keep && !Log.addPain({ zone, on: today(), origin: "profil" })) {
      setStatus("Impossible d'enregistrer cette douleur dans ce navigateur.", "error");
      return;
    }
    // La limitation passe du profil aux douleurs (gardée) ou disparaît (retirée).
    Profile.save({ ...profile, limitations: profile.limitations.filter((item) => item !== zone) });
    if (!legacyZones(Profile.load().profile).length) Log.acknowledge("limitations");
    setStatus(keep ? `${LABELS[zone]} : suivie comme douleur. Tes programmes l'évitent toujours.` : `${LABELS[zone]} : retirée de ton profil.`, "success");
    render();
  }
  function renderLegacy() {
    const { profile, saved } = Profile.load();
    const zones = saved && !Log.acks().limitations ? legacyZones(profile) : [];
    legacy.hidden = !zones.length;
    if (!zones.length) {
      legacy.replaceChildren();
      return;
    }
    const items = el("ul", "pain-legacy-list");
    zones.forEach((zone) => {
      const item = el("li");
      const keep = el("button", "btn btn-outline", "Oui, toujours");
      const drop = el("button", "vital-remove", "Non, c'est fini");
      [keep, drop].forEach((button) => (button.type = "button"));
      keep.setAttribute("aria-label", `${LABELS[zone]} : oui, toujours`);
      drop.setAttribute("aria-label", `${LABELS[zone]} : non, c'est fini`);
      keep.addEventListener("click", () => answerLegacy(zone, true));
      drop.addEventListener("click", () => answerLegacy(zone, false));
      item.append(el("strong", "", LABELS[zone]), keep, drop);
      items.append(item);
    });
    legacy.replaceChildren(el("p", "pain-legacy-title", "Ton profil indique ces limitations. Sont-elles toujours d'actualité ?"), items);
  }

  // ---- Douleurs actives et passées ------------------------------------------
  function resolveButton(pain) {
    const button = el("button", "vital-remove", "Je n'ai plus mal");
    button.type = "button";
    button.setAttribute("aria-label", `${LABELS[pain.zone]} : je n'ai plus mal`);
    button.addEventListener("click", () => {
      if (button.dataset.confirm !== "true") {
        button.dataset.confirm = "true";
        button.textContent = "Confirmer : plus de douleur";
        button.setAttribute("aria-label", `Confirmer : plus de douleur ${LABELS[pain.zone].toLowerCase()}`);
        return;
      }
      if (Log.resolvePain(pain.id, today())) setStatus(`${LABELS[pain.zone]} : douleur close aujourd'hui. Tes programmes ne l'évitent plus.`, "success");
      input("zone").focus();
    });
    return button;
  }
  function render() {
    renderLegacy();
    const all = Log.pains();
    const active = all.filter((pain) => !pain.resolved).reverse();
    list.replaceChildren(
      ...active.map((pain) => {
        const card = el("li", "vital-card pain-card");
        card.append(el("p", "vital-name", LABELS[pain.zone]), el("p", "vital-meta", `Depuis le ${formatDay(pain.on)}${pain.origin === "profil" ? " · reprise de ton profil" : ""}`));
        if (pain.comment) card.append(el("p", "pain-text", pain.comment));
        if (pain.zone === "autre") card.append(el("p", "pain-warning", "Zone « Autre » : tes programmes ne changent pas d'eux-mêmes. Fais-la examiner avant de forcer dessus."));
        else if (daysSince(pain.on) > LONG_DAYS) card.append(el("p", "pain-warning", `Douleur présente depuis plus de ${LONG_DAYS} jours : consulte un médecin ou un kinésithérapeute.`));
        card.append(resolveButton(pain));
        return card;
      }),
    );
    list.hidden = !active.length;
    const past = all.filter((pain) => pain.resolved).reverse();
    history.hidden = !past.length;
    if (past.length) {
      const open = history.open;
      const items = el("ul");
      past.forEach((pain) => {
        const item = el("li");
        item.append(el("strong", "", LABELS[pain.zone]), el("span", "vital-meta", `Du ${formatDay(pain.on)} au ${formatDay(pain.resolved)}`));
        if (pain.comment) item.append(el("span", "assessment-detail", pain.comment));
        items.append(item);
      });
      history.replaceChildren(el("summary", "", `Douleurs passées (${past.length})`), items);
      history.open = open;
    } else history.replaceChildren();
  }

  input("zone").replaceChildren(new Option("Choisis une zone", ""), ...Object.entries(LABELS).map(([zone, label]) => new Option(label, zone)));
  input("on").max = today();
  input("on").value = today();
  input("comment").addEventListener("input", () => {
    count.textContent = `${input("comment").value.length} / 500`;
  });

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const zone = input("zone").value;
    if (!zone) {
      setStatus("Choisis la zone de la douleur.", "error");
      input("zone").focus();
      return;
    }
    if (!input("on").value || input("on").value > today()) {
      setStatus("Indique depuis quand, au plus tard aujourd'hui.", "error");
      input("on").focus();
      return;
    }
    const saved = Log.addPain({ zone, on: input("on").value, comment: input("comment").value });
    if (!saved) {
      setStatus("Impossible d'enregistrer cette douleur dans ce navigateur.", "error");
      return;
    }
    form.reset();
    input("on").value = today();
    count.textContent = "0 / 500";
    setStatus(
      zone === "autre"
        ? "Douleur enregistrée. Zone « Autre » : tes programmes ne changent pas d'eux-mêmes ; fais-la examiner par un professionnel de santé."
        : `Douleur enregistrée : tes programmes évitent désormais les exercices qui sollicitent cette zone (${LABELS[zone].toLowerCase()}).`,
      "success",
    );
  });

  render();
  window.addEventListener("luxafit:trainingchange", render);
  window.addEventListener("luxafit:profilechange", render);
  window.addEventListener("storage", (event) => {
    if (event.key === null || event.key === Log.STORAGE_KEY || event.key === Profile.STORAGE_KEY) render();
  });
})();
