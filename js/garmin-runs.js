// Courses de la montre Garmin du propriétaire, lues par la fonction Supabase
// « garmin » (supabase/functions/garmin). Pour tout autre membre, ou tant que la
// fonction n'est pas installée, rien ne s'affiche. Les courses ne sont pas
// gardées sur l'appareil. Utilisé par « Valider ma séance »
// (js/session-tracker.js) et par l'historique ([data-history-runs]).
(() => {
  const Account = window.LuxaAccount;
  if (!Account) throw new Error("Les courses Garmin nécessitent js/account.js.");

  const MESSAGES = {
    "no-key": "La clé Garmin n'est pas encore enregistrée dans Supabase.",
    "key-refused": "Garmin refuse la clé : elle a sans doute expiré. Crée-en une nouvelle dans Garmin Connect, puis remplace-la dans Supabase.",
    busy: "Garmin limite les demandes pour l'instant. Réessaie dans quelques minutes.",
    format: "Garmin a changé le format de ses réponses : la lecture automatique est à mettre à jour.",
  };

  async function call(body) {
    const { data, error } = await Account.garmin(body);
    if (!error) return data;
    const answer = error.context;
    const code = typeof answer?.json === "function" ? (await answer.json().catch(() => null))?.code : null;
    // Autre membre, ou fonction pas installée : pas de courses Garmin ici.
    if (code === "not-owner" || answer?.status === 404) return null;
    throw Object.assign(new Error(MESSAGES[code] ?? "Garmin ne répond pas. Réessaie plus tard."), { readable: true });
  }

  // Une seule demande par page et par membre ; un échec peut être retenté.
  let known = { member: null, promise: null };
  // Dernières courses, de la plus récente à la plus ancienne, ou null.
  function list() {
    const member = Account.getState().user?.id ?? null;
    if (!member) return Promise.resolve(null);
    if (known.member !== member || !known.promise) {
      const promise = call({ action: "list" }).then((data) => data?.runs ?? null);
      known = { member, promise };
      promise.catch(() => {
        if (known.promise === promise) known.promise = null;
      });
    }
    return known.promise;
  }

  // Fichier d'origine d'une course, à lire avec LuxaRunFile.read.
  const file = (id) => call({ action: "file", id });

  const label = ({ start, meters }) =>
    `${new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short" }).format(new Date(start))} · ${new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 2 }).format(meters / 1000)} km`;

  window.LuxaGarminRuns = Object.freeze({ list, file, label });

  // ---- Historique -----------------------------------------------------------
  const zone = document.querySelector("[data-history-runs]");
  if (!zone) return;
  const block = zone.closest("[data-history-runs-block]");

  // Exercice de course validé ce jour-là, à comparer ; null s'il n'y en a pas ou
  // si plusieurs séances peuvent correspondre.
  function plannedItem(run) {
    const day = run.date.toDateString();
    const found = window.LuxaTrainingLog.list()
      .filter(({ date, measures }) => new Date(date).toDateString() === day && (!measures?.distance || Math.abs(measures.distance - run.distance) <= run.distance * 0.02))
      .map(({ items }) => items.find((item) => item.kind === "run" && item.target.speed && (item.done || item.actual.speed)))
      .filter(Boolean);
    return found.length === 1 ? found[0] : null;
  }

  function runItem(run) {
    const item = document.createElement("li");
    item.className = "dashboard-form history-item";
    const title = document.createElement("h3");
    title.textContent = label(run);
    const button = document.createElement("button");
    button.type = "button";
    button.className = "btn btn-outline";
    button.textContent = "Voir l'analyse";
    button.setAttribute("aria-label", `Voir l'analyse : ${label(run)}`);
    const status = document.createElement("p");
    status.className = "dashboard-status";
    status.setAttribute("role", "status");
    button.addEventListener("click", async () => {
      button.disabled = true;
      delete status.dataset.state;
      status.textContent = "Lecture de la course…";
      try {
        const read = await window.LuxaRunFile.read(await file(run.id));
        const planned = plannedItem(read);
        status.textContent = planned
          ? `Comparée à ta séance validée ce jour-là : ${planned.label}.`
          : "Pour recevoir des conseils, choisis cette course dans « Valider ma séance », sur la page Course ou HYROX.";
        button.replaceWith(window.LuxaSessionTracker.runReport(read, planned));
      } catch (error) {
        button.disabled = false;
        status.textContent = error.readable ? error.message : "Impossible de lire cette course.";
        status.dataset.state = "error";
      }
    });
    item.append(title, button, status);
    return item;
  }

  let shown = null;
  async function render() {
    const member = Account.getState().user?.id ?? null;
    if (member === shown) return;
    shown = member;
    // Rien du membre précédent ne reste affiché.
    zone.replaceChildren();
    block.hidden = true;
    let content;
    try {
      const runs = await list();
      if (!runs) return;
      content = document.createElement(runs.length ? "ol" : "p");
      if (runs.length) {
        content.className = "history-list";
        content.append(...runs.map(runItem));
      } else {
        content.className = "member-home-empty";
        content.textContent = "Aucune course sur ton compte Garmin pour l'instant.";
      }
    } catch (error) {
      content = document.createElement("p");
      content.className = "dashboard-status";
      content.dataset.state = "error";
      content.textContent = error.readable ? error.message : "Impossible de lire tes courses Garmin.";
    }
    if (shown !== member) return;
    zone.replaceChildren(content);
    block.hidden = false;
  }
  window.addEventListener("luxafit:accountchange", render);
  render();
})();
