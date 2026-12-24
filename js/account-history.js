// Page « Mon compte », « Mes dernières performances » : une fiche par
// enregistrement, avec ce qui a changé, et le détail de la course HYROX.
(() => {
  const account = window.LuxaAccount;
  const raceData = window.luxaHyroxRaceData;
  const Races = window.LuxaHyroxRaces;
  const container = document.querySelector("[data-history]");
  const status = document.querySelector("[data-history-status]");
  if (!account || !raceData || !Races || !container || !status) {
    throw new Error("L'historique nécessite js/account.js, js/hyrox-races.js et sa zone.");
  }

  const SHOWN = 10;
  const kg = (value) => `${new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 1 }).format(value)} kg`;
  const clock = (seconds) => (seconds < 3600 ? account.formatRunTime(seconds) : account.formatHyroxTime(seconds));
  const VALUES = [
    { column: "squat_kg", label: "Squat", sport: "gym", format: kg },
    { column: "bench_kg", label: "Développé couché", sport: "gym", format: kg },
    { column: "deadlift_kg", label: "Soulevé de terre", sport: "gym", format: kg },
    { column: "five_km_seconds", label: "5 km", sport: "run", format: clock },
    { column: "ten_km_seconds", label: "10 km", sport: "run", format: clock },
    { column: "half_marathon_seconds", label: "Semi-marathon", sport: "run", format: clock },
    { column: "marathon_seconds", label: "Marathon", sport: "run", format: clock },
    { column: "hyrox_seconds", label: "HYROX", sport: "hyrox", format: clock },
  ];

  const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  };
  const day = (date) => new Intl.DateTimeFormat("fr-FR", { dateStyle: "medium" }).format(date);
  const time = (date) => new Intl.DateTimeFormat("fr-FR", { timeStyle: "short" }).format(date);

  // ---- Courses HYROX enregistrées ----------------------------------------------
  // Celle des badges d'abord, puis les autres.
  function savedRaces() {
    try {
      raceData.reload();
      return Races.list();
    } catch (error) {
      console.warn("Temps HYROX illisibles.", error);
      return [];
    }
  }

  // Le chrono et les temps sont enregistrés à part : ils vont ensemble quand la
  // somme des temps correspond au chrono.
  function matches(id, seconds) {
    const { gapSeconds } = Races.open(id).checkTotal(seconds);
    return gapSeconds !== null && gapSeconds <= raceData.TOTAL_TOLERANCE;
  }

  // Total indiqué, sinon la somme, si aucun temps ne manque.
  function totalOf(segments, known = null) {
    if (known !== null) return known;
    return segments.every(({ seconds }) => seconds !== null) ? segments.reduce((sum, { seconds }) => sum + seconds, 0) : null;
  }

  function raceDetail({ race, isCurrent, isAlone }, chrono) {
    const runs = race.segments.filter(({ kind }) => kind === "run");
    const stations = race.segments.filter(({ kind }) => kind === "station");
    const event = window.LuxaHyroxEvents.find(race.raceId);
    const box = el("details", "perf-race");
    box.open = isCurrent;
    box.append(el("summary", "", "Détail de la course HYROX"));
    if (!isAlone) box.append(el("p", "account-sync-text", isCurrent ? "Cette course compte pour tes badges HYROX." : "Gardée dans ton historique : elle ne compte pas pour tes badges HYROX."));

    const facts = el("dl", "perf-race-facts");
    const fact = (label, value) => {
      if (value === null) return;
      const group = el("div");
      group.append(el("dt", "", label), el("dd", "", value));
      facts.append(group);
    };
    const shown = (seconds) => (seconds === null ? null : clock(seconds));
    fact("Lieu", event ? window.LuxaHyroxEvents.labelOf(event) : "Non renseigné");
    fact("Catégorie", race.benchmarkGroup);
    fact("Chrono total", shown(chrono));
    fact("Course à pied", shown(totalOf(runs, race.runTotalSeconds)));
    fact("Stations", shown(totalOf(stations)));
    fact("Roxzone", shown(race.roxzoneSeconds));
    fact("Meilleur tour", shown(race.bestRunSeconds));
    fact("Pénalité", race.penaltySeconds ? clock(race.penaltySeconds) : "Aucune");
    box.append(facts);

    const table = el("table", "perf-splits");
    table.setAttribute("aria-label", "Temps de la course, dans l'ordre");
    const body = el("tbody");
    runs.forEach((run, index) => {
      const station = stations[index];
      const row = el("tr");
      const name = el("th", "", `Course ${index + 1}`);
      name.scope = "row";
      row.append(name, el("td", "perf-time", shown(run.seconds) ?? "—"), el("td", "", station.exercise), el("td", "perf-time", shown(station.seconds) ?? "—"));
      body.append(row);
    });
    table.append(body);
    box.append(table);

    const missing = race.segments.filter(({ seconds }) => seconds === null).length;
    const todo = [];
    if (missing) todo.push(missing > 1 ? `${missing} temps manquent` : "1 temps manque");
    if (!event) todo.push("le lieu n'est pas choisi");
    if (isCurrent && chrono === null) todo.push("aucun chrono enregistré ne correspond à ces temps");
    if (todo.length) {
      const note = el("p", "account-sync-text", `À compléter : ${todo.join(", ")}. `);
      const link = el("a", "", "Ouvrir mes temps HYROX");
      link.href = "dashboard.html#hyrox-performance";
      note.append(link);
      box.append(note);
    }
    return box;
  }

  // ---- Fiches --------------------------------------------------------------------
  // Ce qui a changé depuis l'enregistrement précédent (tout, pour le premier).
  function changesOf(row, previous) {
    return VALUES.filter(({ column }) => (row[column] ?? null) !== (previous?.[column] ?? null)).map((entry) => {
      const [value, before] = [row[entry.column] ?? null, previous?.[entry.column] ?? null];
      return { ...entry, value, before };
    });
  }

  function valueItem({ label, sport, format, value, before }) {
    const item = el("li");
    item.dataset.sport = sport;
    item.append(el("span", "", label), el("strong", "", value === null ? "Retiré" : format(value)));
    if (value !== null && before !== null) {
      const gap = value - before;
      const note = el("small", "", `${gap > 0 ? "+" : "−"}${format(Math.abs(gap))}`);
      if (sport === "gym" ? gap > 0 : gap < 0) note.dataset.better = "";
      item.append(note);
    }
    return item;
  }

  function entry({ title, note, changes, empty, race, chrono, onDelete }) {
    const item = el("li", "perf-entry");
    const heading = el("p", "perf-date", title);
    heading.append(el("small", "", note));
    let values = el("p", "account-sync-text perf-values", empty);
    if (changes.length) {
      values = el("ul", "perf-values");
      values.append(...changes.map(valueItem));
    }
    const button = el("button", "perf-delete", "Supprimer");
    button.type = "button";
    button.setAttribute("aria-label", `Supprimer la ligne : ${title}, ${note}`);
    button.addEventListener("click", () => onDelete(button));
    item.append(heading, values, button);
    if (race) item.append(raceDetail(race, chrono));
    return item;
  }

  // Le détail affiché sur la ligne part avec elle : sinon il reviendrait
  // aussitôt sur une ligne à part.
  async function remove(button, row, race) {
    const parts = ["Supprimer cette ligne ? Cette action est définitive."];
    if (race) parts.push(
        race.isCurrent
          ? "Les temps de cette course HYROX seront aussi effacés de Mes données : ils ne compteront plus pour tes badges de station ni pour ton programme HYROX. S'il y en a une autre, la plus rapide prendra sa place."
          : "Les temps de cette course HYROX seront aussi effacés de ton historique.",
      );
    parts.push("Tes records actuels ne changent pas : pour en corriger un, passe par Mes données.");
    if (!window.confirm(parts.join("\n\n"))) return;
    button.disabled = true;
    status.textContent = "Suppression en cours…";
    status.dataset.state = "info";
    try {
      if (row) await account.deleteHistory(row.id);
      if (race) Races.remove(race.id);
      status.textContent = "Ligne supprimée.";
      status.dataset.state = "success";
      status.focus({ preventScroll: true });
      loadedFor = null;
      await load(account.getState());
    } catch (error) {
      console.warn("Suppression impossible.", error);
      button.disabled = false;
      status.textContent = "La ligne n'a pas pu être supprimée. Vérifie ta connexion, puis réessaie.";
      status.dataset.state = "error";
    }
  }

  function render(rows) {
    const races = savedRaces();
    races.forEach((race) => (race.isAlone = races.length === 1));
    const shown = rows.slice(0, SHOWN).map((row, index) => ({ row, changes: changesOf(row, rows[index + 1]) }));
    // Ligne de chaque course : la plus récente dont le nouveau chrono HYROX lui correspond.
    const raceOf = new Map();
    races.forEach((race) => {
      const found = shown.find(({ row, changes }) => !raceOf.has(row) && changes.some(({ column }) => column === "hyrox_seconds") && row.hyrox_seconds && matches(race.id, row.hyrox_seconds));
      if (found) raceOf.set(found.row, race);
    });
    const entries = shown.map(({ row, changes }) => {
      const date = new Date(row.recorded_at);
      const own = raceOf.get(row) ?? null;
      return entry({
        title: day(date),
        note: `Enregistré à ${time(date)}`,
        changes,
        empty: "Mêmes performances que la ligne précédente.",
        race: own,
        chrono: own && row.hyrox_seconds,
        onDelete: (button) => remove(button, row, own),
      });
    });
    // Courses sans chrono correspondant : une ligne chacune, en premier.
    const placed = [...raceOf.values()];
    entries.unshift(
      ...races
        .filter((race) => !placed.includes(race))
        .map((race) =>
          entry({
            title: "Course HYROX",
            note: race.isCurrent ? "Temps de Mes données" : "Historique de tes courses",
            changes: [],
            empty: race.isCurrent ? "Les temps de ta course, saisis dans Mes données." : "Une de tes autres courses, gardée avec ses temps.",
            race,
            chrono: race.isCurrent ? null : race.total,
            onDelete: (button) => remove(button, null, race),
          }),
        ),
    );
    if (!entries.length) {
      container.replaceChildren(el("p", "account-sync-text", "Aucune performance enregistrée pour l'instant. Mets à jour tes records dans Mes données."));
      return;
    }
    const list = el("ol", "perf-list");
    list.append(...entries);
    container.replaceChildren(list);
  }

  // Historique affiché : membre et synchronisation dont il vient. Lu après
  // chaque synchronisation, même incomplète ; retiré dès que le membre change.
  let loadedFor = null;
  let shownOwner = null;
  async function load(state) {
    const owner = state.user?.id ?? null;
    if (owner !== shownOwner) {
      shownOwner = owner;
      loadedFor = null;
      status.textContent = "";
      container.replaceChildren(el("p", "account-sync-text", "Chargement…"));
    }
    const version = `${owner}|${state.lastSync?.getTime() ?? ""}`;
    // completeness : null tant que la première synchronisation n'est pas finie.
    if (!owner || state.syncing || !state.completeness || loadedFor === version) return;
    loadedFor = version;
    try {
      // Une ligne de plus : ce qui a changé sur la dernière affichée.
      const rows = await account.fetchHistory(SHOWN + 1);
      // Déconnexion ou synchronisation plus récente pendant la lecture.
      if (loadedFor === version) render(rows);
    } catch (error) {
      if (loadedFor !== version) return;
      console.error(error);
      container.textContent = "Impossible de charger l'historique pour le moment.";
    }
  }

  window.addEventListener("luxafit:accountchange", (event) => load(event.detail));
  // Le compte peut être prêt avant ce script.
  load(account.getState());
})();
