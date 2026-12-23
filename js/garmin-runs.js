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

  // ---- Bilan de toutes les courses -------------------------------------------
  const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  };
  const number = (value, digits = 0) => new Intl.NumberFormat("fr-FR", { maximumFractionDigits: digits }).format(value);
  const percent = (value) => `${Math.round(value * 100)} %`;
  const paceText = (seconds) => {
    const whole = Math.round(seconds);
    return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}/km`;
  };
  // Une mesure du membre (test, laboratoire, montre) passe avant une estimation.
  const vital = (kind) => window.LuxaTrainingLog.vitals(kind).findLast((entry) => entry.unit === "bpm" && entry.source !== "estimation")?.value ?? null;

  const VERDICTS = {
    progres: ["Tu progresses.", ({ hr, change }) => `À ${hr} bpm, tu cours ${number(change * 100, 1)} % plus vite qu'au début de cette période.`],
    baisse: ["Ton allure baisse.", ({ hr, change }) => `À ${hr} bpm, tu cours ${number(-change * 100, 1)} % moins vite qu'au début de cette période.`],
    stable: ["Pas de progression nette.", ({ hr }) => `À ${hr} bpm, ton allure ne change pas assez pour conclure.`],
    manque: ["Pas encore assez de courses pour voir ta progression.", ({ count }) => `Il faut au moins 5 courses à allure régulière, de plus de 20 minutes, sur 3 semaines. ${count} pour l'instant.`],
  };

  function progressNodes({ progress }) {
    const [title, text] = VERDICTS[progress.state];
    const nodes = [el("p", "coach-box-title", title), el("p", "", text(progress))];
    if (progress.points.length >= 2) {
      // Moyenne de 3 courses : une seule dépend trop du terrain et du temps.
      const points = progress.points.map(({ date }, index) => {
        const last = progress.points.slice(Math.max(0, index - 2), index + 1);
        return { date: date.toISOString(), value: last.reduce((total, { pace }) => total + pace, 0) / last.length };
      });
      nodes.push(window.LuxaTrainingCharts.chart({ title: `Allure à ${progress.hr} bpm (moyenne de 3 courses)`, points, format: paceText, lowerIsBetter: true }));
    }
    return nodes;
  }

  function tile(name, value, note) {
    const box = el("div", "coach-stat");
    box.append(el("dt", "", name), el("dd", "", value));
    if (note) box.append(el("dd", "coach-stat-note", note));
    return box;
  }
  const HEART_FROM = { membre: "notée dans Mes données", montre: "réglage de ta montre", course: "la plus haute vue en course" };

  function thresholdNodes({ thresholds: { sv1, sv2, lactate }, vo2, heart }) {
    const list = el("dl", "coach-stat-grid");
    const near = (pace) => (pace ? ` · vers ${paceText(pace)}` : "");
    [["SV1", "sv1", sv1], ["SV2", "sv2", sv2]].forEach(([name, kind, range]) => {
      const own = vital(kind);
      if (own) list.append(tile(name, `${own} bpm`, "Ta mesure"));
      else if (range) list.append(tile(name, `${range.low} à ${range.high} bpm`, `Estimation${near(range.pace)}`));
    });
    if (lactate) list.append(tile("Seuil lactique", `${lactate.hr} bpm`, `Ta montre${near(lactate.pace)}`));
    const latest = vo2.at(-1);
    if (latest) {
      const gain = Math.round(latest.value) - Math.round(vo2[0].value);
      list.append(tile("VO2 max", number(latest.value), `Ta montre, ml/kg/min${vo2.length > 1 ? ` · ${gain ? `${gain > 0 ? "+" : "−"}${Math.abs(gain)}` : "stable"} sur la période` : ""}`));
    }
    const nodes = [el("h4", "", "Tes seuils")];
    if (list.children.length) nodes.push(list);
    if (heart.isKnown)
      nodes.push(el("p", "field-hint", `Calculés avec une FC max de ${heart.max} bpm (${HEART_FROM[heart.maxFrom]}). SV1 : sous cette limite, tu peux parler, c'est la zone 2. SV2 et seuil lactique sont proches : l'effort que tu tiens environ une heure. Seul un test en laboratoire donne tes vraies valeurs.`));
    else nodes.push(el("p", "field-hint", "SV1 et SV2 : il manque ta FC max. Note-la dans « Mes données », rubrique Physiologie."));
    if (!latest) nodes.push(el("p", "field-hint", "VO2 max : ta montre ne l'a pas donnée dans ces courses."));
    return nodes;
  }

  // Les seuils vont dans « Mes données » seulement si le membre le demande.
  function saveThresholds({ sv1, sv2, lactate }) {
    const Log = window.LuxaTrainingLog;
    const now = new Date();
    const on = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
    const values = [
      ["sv1", sv1?.middle, "estimation"],
      ["sv2", sv2?.middle, "estimation"],
      ["lactate", lactate?.hr, "montre"],
    ].filter(([kind, value, source]) => value && !(source === "estimation" && vital(kind)) && Log.vitals(kind).at(-1)?.value !== value);
    const box = el("div", "coach-actions");
    if (!values.length) return null;
    const button = el("button", "btn btn-outline", "Garder ces seuils dans Mes données");
    button.type = "button";
    const status = el("p", "dashboard-status");
    status.setAttribute("role", "status");
    button.addEventListener("click", () => {
      button.disabled = true;
      try {
        if (!values.every(([kind, value, source]) => Log.addVital({ kind, value, unit: "bpm", on, source }))) throw new Error("Mesure refusée.");
        status.textContent = "Seuils ajoutés dans « Mes données », rubrique Physiologie.";
        status.dataset.state = "success";
      } catch (error) {
        console.warn("Seuils non enregistrés.", error);
        button.disabled = false;
        status.textContent = "Impossible d'enregistrer dans ce navigateur.";
        status.dataset.state = "error";
      }
    });
    box.append(button, status);
    return box;
  }

  function volumeNodes({ volume, intensity }) {
    const change = volume.before ? ` (${number(volume.before, 1)} km les 4 semaines d'avant)` : "";
    const nodes = [el("h4", "", "Tes 4 dernières semaines"), el("p", "", `${number(volume.km, 1)} km et ${number(volume.runs, 1)} course${volume.runs >= 2 ? "s" : ""} par semaine en moyenne${change}.`)];
    if (intensity) nodes.push(el("p", "", `Temps facile, sous SV1 : ${percent(intensity.easy)}. Entre SV1 et SV2 : ${percent(intensity.middle)}. Au-dessus de SV2 : ${percent(intensity.hard)}.`));
    return nodes;
  }

  function report(result, all) {
    const box = el("div", "coach-box run-report");
    // Problème cardiaque signalé : ni seuil, ni conseil d'intensité (comme js/heart-rate.js).
    const heartIssue = window.LuxaAthleteProfile.load().profile.limitations.includes("cardio");
    box.append(...progressNodes(result));
    if (heartIssue) {
      box.append(...volumeNodes({ volume: result.volume }), el("p", "", "Ton profil signale un problème cardiaque ou de tension : aucun seuil ni conseil n'est proposé. Demande les tiens à ton médecin."));
      return box;
    }
    box.append(...thresholdNodes(result), ...[saveThresholds(result.thresholds)].filter(Boolean), ...volumeNodes(result));
    const tips = window.LuxaRunAnalysis.advise(result);
    if (tips.length) {
      const list = el("ul", "coach-box-list");
      list.append(...tips.map((tip) => el("li", "", tip)));
      box.append(el("h4", "", "Ce que je te conseille"), list);
      if (["running", "hyrox", "hybrid"].some((program) => window.LuxaTrainingLog.activeProgram(program))) box.append(el("p", "field-hint", "Tu suis un programme : garde ses séances et applique ces conseils à tes footings."));
    }
    box.append(el("p", "field-hint", `Bilan de tes ${all} dernières courses, d'après ta montre. Les côtes, la chaleur, la fatigue et un capteur au poignet peuvent le fausser. Il n'est pas enregistré.`));
    return box;
  }

  // Le fichier de chaque course est lu, 3 à la fois : Garmin limite les demandes.
  async function readAll(runs, onRead) {
    const found = [];
    const waiting = [...runs];
    let failure = null;
    async function next() {
      while (waiting.length && !failure) {
        const run = waiting.shift();
        try {
          const bytes = await file(run.id);
          found.push(await window.LuxaRunFile.read(bytes));
        } catch (error) {
          // Un fichier illisible est ignoré ; un refus de Garmin arrête tout.
          if (Object.values(MESSAGES).includes(error.message)) failure = error;
        }
        onRead(runs.length - waiting.length);
      }
    }
    await Promise.all([next(), next(), next()]);
    return { found, failure };
  }

  function overview(runs) {
    const box = el("div", "run-overview");
    const button = el("button", "btn btn-primary", "Analyser toutes mes courses");
    button.type = "button";
    const status = el("p", "dashboard-status");
    status.setAttribute("role", "status");
    box.append(el("p", "", "Progression, seuils estimés (SV1, SV2, seuil lactique, VO2 max) et conseils, d'après tes dernières courses."), button, status);
    button.addEventListener("click", async () => {
      button.disabled = true;
      delete status.dataset.state;
      status.textContent = "Lecture de tes courses…";
      const { found, failure } = await readAll(runs, (count) => {
        button.textContent = `${Math.min(count, runs.length)} sur ${runs.length}`;
      });
      button.textContent = "Analyser toutes mes courses";
      if (!found.length) {
        button.disabled = false;
        status.textContent = failure?.message ?? "Impossible de lire tes courses.";
        status.dataset.state = "error";
        return;
      }
      const all = runs.map(({ start, meters }) => ({ date: new Date(start), km: meters / 1000 }));
      const result = window.LuxaRunAnalysis.analyse({ runs: found, all, known: { max: vital("fcmax"), rest: vital("fcrepos") } });
      status.textContent = found.length < runs.length ? `${found.length} courses lues sur ${runs.length}. ${failure?.message ?? ""}`.trim() : "Bilan prêt.";
      button.replaceWith(report(result, found.length));
    });
    return box;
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
    const before = [];
    try {
      const runs = await list();
      if (!runs) return;
      content = document.createElement(runs.length ? "ol" : "p");
      if (runs.length) {
        content.className = "history-list";
        content.append(...runs.map(runItem));
        before.push(overview(runs));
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
    zone.replaceChildren(...before, content);
    block.hidden = false;
  }
  window.addEventListener("luxafit:accountchange", render);
  render();
})();
