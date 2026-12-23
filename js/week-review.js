// « Mon bilan de la semaine » (Progression, #semaine) : une semaine du lundi au
// dimanche, tous programmes d'entraînement confondus. Séances faites, kilomètres
// courus, records battus, puis badge le plus proche et conseils pour la suite.
//
// Aucune donnée propre, aucune écriture : séances et records viennent du journal
// (js/training-log.js), les séances prévues de js/program-load.js, le badge de
// js/rank-badges.js, les conseils de js/program-coach.js et js/run-analysis.js.
// Règles : README.md, « Bilan de la semaine dans la Progression ».
(() => {
  const root = document.querySelector("[data-week-review]");
  if (!root) return;
  const Log = window.LuxaTrainingLog;
  const Coach = window.LuxaProgramCoach;
  const Load = window.LuxaProgramLoad;
  const Badges = window.LuxaRankBadges;
  const Garmin = window.LuxaGarminRuns;
  const Account = window.LuxaAccount;
  if (!Log || !Coach || !Load || !Badges || !Garmin || !Account || !window.LuxaRunAnalysis || !window.LuxaAthleteProfile) {
    throw new Error("Le bilan de la semaine nécessite le journal, le bilan des programmes, leur cumul, les badges, les courses Garmin, leur analyse, le profil et le compte.");
  }

  const PAGES = { physique: "physique.html", sbd: "force.html", running: "course.html", hyrox: "hyrox.html", hybrid: "hyrox.html?formule=2" };
  const RECORDS = {
    bench: "Développé couché",
    squat: "Squat",
    deadlift: "Soulevé de terre",
    fiveKm: "5 km",
    tenKm: "10 km",
    halfMarathon: "Semi-marathon",
    marathon: "Marathon",
    hyrox: "HYROX",
  };
  const LIFTS = ["bench", "squat", "deadlift"];
  // Garmin ne donne que les 20 dernières courses.
  const GARMIN_LIMIT = 20;

  const datesText = root.querySelector("[data-week-dates]");
  const body = root.querySelector("[data-week-body]");
  const previous = root.querySelector("[data-week-previous]");
  const following = root.querySelector("[data-week-next]");

  const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  };
  const link = (text, href) => {
    const node = el("a", "text-link", text);
    node.href = href;
    return node;
  };
  const number = (value) => new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 1 }).format(value);
  const plural = (count, word) => `${count} ${word}${count > 1 ? "s" : ""}`;
  const pad = (value) => String(value).padStart(2, "0");
  const isoOf = (date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  const clock = (seconds) => (seconds < 3600 ? `${Math.floor(seconds / 60)}:${pad(seconds % 60)}` : `${Math.floor(seconds / 3600)}:${pad(Math.floor((seconds % 3600) / 60))}:${pad(seconds % 60)}`);

  // Semaine affichée : 0 pour celle en cours, -1 pour la précédente. null : la
  // plus utile, tant que le membre n'a pas choisi.
  let chosen = null;
  // Courses de la montre (propriétaire seulement), ou null.
  let watch = { member: null, runs: null, failed: false };

  // ---- Semaine ---------------------------------------------------------------
  function weekAt(offset) {
    const now = new Date();
    const from = isoOf(new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((now.getDay() + 6) % 7) + 7 * offset));
    return { offset, from, to: Log.addDaysISO(from, 6) };
  }
  const isIn = ({ from, to }, day) => day >= from && day <= to;
  const performed = () =>
    Log.list()
      .filter((session) => Coach.NAMES[session.program] && Log.isPerformed(session))
      .map((session) => ({ ...session, on: isoOf(new Date(session.date)) }));
  const garminRuns = () => (watch.runs ?? []).map(({ start, meters }) => ({ on: isoOf(new Date(start)), date: new Date(start), km: meters / 1000 }));

  // Dimanche : la semaine se termine, son bilan est prêt. Les autres jours,
  // celle d'avant, sauf si elle est vide.
  function usualOffset(sessions) {
    if (new Date().getDay() === 0) return 0;
    const last = weekAt(-1);
    return [...sessions, ...garminRuns()].some(({ on }) => isIn(last, on)) ? -1 : 0;
  }

  // ---- Kilomètres --------------------------------------------------------------
  // Distance notée d'une séance ; à défaut, celle du programme pour un footing
  // réussi. null : course faite, distance inconnue. undefined : pas de course.
  function runOf(session) {
    if (session.measures?.distance) return { km: session.measures.distance, isPlanned: false };
    const runs = session.items.filter((item) => item.kind === "run" && (item.done || item.actual.speed));
    if (!runs.length) return undefined;
    const planned = runs.map((item) => (item.done ? (item.target.distance ?? item.target.race) : null));
    return planned.every(Boolean) ? { km: planned.reduce((sum, km) => sum + km, 0), isPlanned: true } : null;
  }

  // Une course de la montre est souvent aussi notée dans la séance : pour chaque
  // jour, le plus grand des deux totaux, jamais leur somme.
  function kilometres(week, sessions) {
    const result = { km: 0, unknown: 0, planned: false };
    for (let day = week.from; day <= week.to; day = Log.addDaysISO(day, 1)) {
      const watched = garminRuns()
        .filter(({ on }) => on === day)
        .reduce((sum, { km }) => sum + km, 0);
      const runs = sessions.filter(({ on }) => on === day).map(runOf).filter((run) => run !== undefined);
      const known = runs.filter((run) => run && (!watched || !run.isPlanned));
      const noted = known.reduce((sum, { km }) => sum + km, 0);
      result.km += Math.max(watched, noted);
      if (watched) continue;
      result.unknown += runs.filter((run) => run === null).length;
      if (known.some(({ isPlanned }) => isPlanned)) result.planned = true;
    }
    return result;
  }

  // ---- Records -----------------------------------------------------------------
  // Du record d'avant la semaine à celui qu'elle laisse. Une première valeur ne
  // bat rien, et une valeur corrigée à la baisse n'est pas un record.
  function recordsOf(week) {
    return Object.entries(RECORDS).flatMap(([key, name]) => {
      const entries = Log.records(key).filter(({ on }) => isIn(week, on));
      const before = entries[0]?.previous;
      const value = entries.at(-1)?.value;
      if (!before || !value) return [];
      const isLift = LIFTS.includes(key);
      const gain = isLift ? value - before : before - value;
      if (gain <= 0) return [];
      return [isLift ? `${name} : ${number(value)}\u00a0kg (+${number(gain)}\u00a0kg)` : `${name} : ${clock(value)} (${clock(gain)} de moins)`];
    });
  }

  // ---- Affichage -----------------------------------------------------------------
  function tile(name, value, notes) {
    const box = el("div", "coach-stat");
    box.append(el("dt", "", name), el("dd", "", value), ...notes.filter(Boolean).map((note) => el("dd", "coach-stat-note", note)));
    return box;
  }
  function difference(now, before, unit) {
    const gap = Math.round((now - before) * 10) / 10;
    return gap ? `${number(Math.abs(gap))}${unit} de ${gap > 0 ? "plus" : "moins"} que la semaine d'avant` : "Comme la semaine d'avant";
  }
  function block(title, ...nodes) {
    const box = el("section");
    const heading = el("h3", "", title);
    heading.id = `week-review-${title.toLowerCase().replace(/[^a-z]+/g, "-")}`;
    box.setAttribute("aria-labelledby", heading.id);
    box.append(heading, ...nodes);
    return box;
  }

  function figures(week, sessions, records) {
    const before = weekAt(week.offset - 1);
    const count = (span) => sessions.filter(({ on }) => isIn(span, on)).length;
    const [done, doneBefore] = [count(week), count(before)];
    const planned = Load.entries(week).filter(({ race }) => !race).length;
    const run = kilometres(week, sessions);
    const runBefore = kilometres(before, sessions);
    // Une semaine en cours ne se compare pas à une semaine entière, ni une
    // semaine que la liste de Garmin ne couvre plus.
    const oldest = garminRuns().map(({ on }) => on).sort()[0];
    const isCovered = !watch.runs || watch.runs.length < GARMIN_LIMIT || oldest < before.from;
    const isOver = week.offset < 0;
    const list = el("dl", "coach-stat-grid");
    list.append(
      tile("Séances faites", String(done), [planned ? `${plural(planned, "séance")} au programme` : null, isOver && doneBefore ? difference(done, doneBefore, "") : null]),
      tile("Course à pied", `${number(run.km)}\u00a0km`, [
        run.planned ? "En partie d'après les distances du programme" : null,
        run.unknown ? `${plural(run.unknown, "course")} sans distance, à noter dans la séance` : null,
        isOver && isCovered && runBefore.km && !run.unknown && !runBefore.unknown ? difference(run.km, runBefore.km, "\u00a0km") : null,
      ]),
      tile("Records battus", String(records.length), []),
    );
    return list;
  }

  function badgeBlock() {
    const badge = Badges.next();
    if (!badge) return block("Ton badge le plus proche", el("p", "", "Enregistre une charge ou un chrono pour voir le prochain badge à débloquer. "), link("Compléter mes performances", "dashboard.html#saisie"));
    const text = el("div");
    text.append(el("p", "", `${badge.name} : encore ${badge.gap} pour atteindre ${badge.goal}.`), link("Voir tous mes badges", "#badges"));
    const row = el("div", "week-badge");
    row.append(Badges.picture(badge), text);
    return block("Ton badge le plus proche", row);
  }

  // Conseils : ceux des programmes en cours, puis ceux du bilan des courses qui
  // passent avant tout (reprise, course bien trop longue). Le reste du bilan des
  // courses demande la lecture de chaque fichier : un lien y mène.
  function adviceBlock() {
    const list = el("ul", "coach-box-list");
    const active = Object.keys(PAGES).filter((program) => Log.activeProgram(program));
    active.forEach((program) => {
      const item = el("li");
      const advice = Coach.advice(program);
      item.append(el("strong", "", `${Coach.NAMES[program]}${advice ? `, semaine ${advice.week + 1} du programme` : ""}\u00a0: `), advice ? `${[advice.text, advice.pain].filter(Boolean).join(" ")} ` : "ouvre ton programme pour recevoir ses conseils. ", link("Voir mon programme", `${PAGES[program]}#programme`));
      list.append(item);
    });
    if (!active.length) {
      const item = el("li", "", "Tu ne suis aucun programme : choisis-en un pour savoir quoi faire la semaine prochaine. ");
      item.append(link("Voir les programmes", "programmes.html#entrainement"));
      list.append(item);
    }
    const runs = garminRuns();
    if (runs.length) {
      const item = el("li");
      const result = window.LuxaRunAnalysis.analyse({ runs: [], all: runs });
      const hasHeartIssue = window.LuxaAthleteProfile.load().profile.limitations.includes("cardio");
      const [tip] = !hasHeartIssue && (result.jump || result.daysOff >= 14) ? window.LuxaRunAnalysis.advise(result) : [];
      item.append(el("strong", "", "Tes courses Garmin : "), tip ? `${tip} ` : "", link("Analyser toutes mes courses", "#courbes"));
      list.append(item);
    }
    return block("Conseils pour la suite", list);
  }

  function render() {
    const sessions = performed();
    const offset = chosen ?? usualOffset(sessions);
    const week = weekAt(offset);
    const day = (iso) => new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long" }).format(new Date(`${iso}T12:00:00`));
    // « Du 14 au 20 décembre » : le mois n'est écrit deux fois que s'il change.
    const from = week.from.slice(0, 7) === week.to.slice(0, 7) ? String(Number(week.from.slice(8))) : day(week.from);
    const text = `Du ${from} au ${day(week.to)}${offset ? "" : " (en cours)"}`;
    if (datesText.textContent !== text) datesText.textContent = text;

    const first = [...sessions, ...garminRuns()].map(({ on }) => on).sort()[0];
    previous.disabled = !first || first >= week.from;
    following.disabled = offset >= 0;

    const records = recordsOf(week);
    const nodes = [figures(week, sessions, records)];
    if (watch.failed) nodes.push(el("p", "field-hint", "Tes courses Garmin n'ont pas pu être lues : seules les distances notées dans tes séances sont comptées."));
    if (records.length) {
      const list = el("ul", "coach-box-list");
      list.append(...records.map((record) => el("li", "", record)));
      nodes.push(block("Tes records", list));
    }
    // Le badge et les conseils partent d'aujourd'hui : rien à dire d'une semaine ancienne.
    if (offset >= -1) nodes.push(badgeBlock(), adviceBlock());
    body.replaceChildren(...nodes);
  }

  async function readWatch() {
    const member = Account.getState().user?.id ?? null;
    if (member === watch.member) return;
    // Rien du membre précédent ne reste affiché.
    chosen = null;
    watch = { member, runs: null, failed: false };
    render();
    if (!member) return;
    const found = { runs: null, failed: false };
    try {
      found.runs = await Garmin.list();
    } catch {
      found.failed = true;
    }
    if (watch.member !== member) return;
    watch = { member, ...found };
    if (found.runs || found.failed) render();
  }

  function move(step, button, other) {
    chosen = (chosen ?? usualOffset(performed())) + step;
    render();
    // Un bouton désactivé perd le focus : il passe à l'autre.
    if (button.disabled) other.focus();
  }
  previous.addEventListener("click", () => move(-1, previous, following));
  following.addEventListener("click", () => move(1, following, previous));

  ["luxafit:trainingchange", "luxafit:performancechange", "luxafit:profilechange", "luxafit:hyroxchange", "storage"].forEach((name) => window.addEventListener(name, render));
  window.addEventListener("luxafit:accountchange", readWatch);
  render();
  readWatch();
})();
