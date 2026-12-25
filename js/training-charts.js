// Courbes de progression (accueil membre et Progression), dessinées en SVG à
// partir du journal (js/training-log.js). Une seule série par graphique ;
// les valeurs exactes sont lisibles au survol, au toucher et dans un tableau.
// Avec un programme en cours, seulement les courbes de sa discipline, et son
// niveau au départ et prévu (`panel`).
(() => {
  const Log = window.LuxaTrainingLog;
  if (!Log) throw new Error("Les courbes nécessitent js/training-log.js.");

  const SVG = "http://www.w3.org/2000/svg";
  const WIDTH = 320;
  const HEIGHT = 120;
  const PAD = 10;
  const MAX_POINTS = 40;

  const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  };
  const svgEl = (tag, attributes) => {
    const node = document.createElementNS(SVG, tag);
    Object.entries(attributes).forEach(([key, value]) => node.setAttribute(key, String(value)));
    return node;
  };

  const shortDate = (iso) => new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short" }).format(new Date(iso));
  const kg = (value) => `${new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 1 }).format(Math.round(value * 2) / 2)} kg`;
  const pace = (value) => {
    const seconds = Math.round(value);
    return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}/km`;
  };

  // Courbes de chaque programme. Une courbe ne mélange jamais deux types de
  // séance : une allure de seuil ne se compare pas à une allure de VMA.
  const LIFTS = [
    { key: "squat", title: "Squat · 1RM estimé" },
    { key: "bench", title: "Développé couché · 1RM estimé" },
    { key: "deadlift", title: "Soulevé de terre · 1RM estimé" },
  ];
  const RUNS = [
    { key: "interval", title: "Allure VMA et intervalles", items: [["running", "run-quality"], ["hybrid", "hybrid-vma"]] },
    { key: "threshold", title: "Allure seuil", items: [["running", "run-tempo"], ["hybrid", "hybrid-threshold"]] },
    { key: "hyrox", title: "Intervalles HYROX", items: [["hyrox", "hyrox-run-interval"], ["hybrid", "hybrid-race-pace"]] },
  ];

  const LIFT_NAMES = { squat: "Squat", bench: "Développé couché", deadlift: "Soulevé de terre" };
  const km = (value) => `${new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 1 }).format(value)} km`;

  // Une valeur par jour (la meilleure), de la plus ancienne à la plus récente.
  function daily(points, better) {
    const byDay = new Map();
    points.forEach(({ date, value }) => {
      const day = new Date(date).toDateString();
      const known = byDay.get(day);
      if (!known || better(value, known.value)) byDay.set(day, { date, value });
    });
    return [...byDay.values()].sort((a, b) => a.date.localeCompare(b.date)).slice(-MAX_POINTS);
  }

  function runPoints(items) {
    return items
      .flatMap(([program, key]) => Log.itemHistory(program, key))
      .map((item) => ({ date: item.date, value: 3600 / (item.actual.speed || (item.done ? item.target.speed : 0)) }))
      .filter((point) => Number.isFinite(point.value));
  }

  // Physique : charge utilisée, pour les 4 exercices les plus souvent notés.
  function loadSeries() {
    const byExercise = new Map();
    Log.list("physique").forEach(({ date, items }) =>
      items.forEach((item) => {
        if (item.kind !== "strength" || !item.actual.load) return;
        const entry = byExercise.get(item.key) ?? { points: [] };
        entry.name = item.label.split(" · ")[0];
        entry.points.push({ date, value: item.actual.load });
        byExercise.set(item.key, entry);
      }),
    );
    return [...byExercise.entries()]
      .sort(([, a], [, b]) => b.points.length - a.points.length)
      .slice(0, 4)
      .map(([key, { name, points }]) => ({
        key: `load-${key}`,
        title: `${name} · charge utilisée`,
        unit: "Charge",
        format: kg,
        lowerIsBetter: false,
        points: daily(points, (a, b) => a > b),
      }));
  }

  // Course : distance d'une séance, mesurée ou à défaut prévue.
  const distanceOf = (session) => session.measures?.distance ?? session.items.reduce((sum, item) => sum + (item.done || item.actual.speed ? (item.target.distance ?? 0) : 0), 0);
  const longRuns = () =>
    Log.list("running")
      .filter((session) => session.items.some((item) => item.key.startsWith("run-long") && (item.done || item.actual.speed)))
      .map((session) => ({ date: session.date, value: distanceOf(session) }))
      .filter((point) => point.value > 0);

  // Séries qui ont au moins deux points. `program` : seulement celles de la
  // discipline de ce programme (toutes sinon). Les stations HYROX ont leur
  // propre bloc (js/hyrox-stations.js).
  function series(program = null) {
    const list = [];
    if (!program || program === "sbd") {
      LIFTS.forEach(({ key, title }) =>
        list.push({ key, title, format: kg, lowerIsBetter: false, points: daily(Log.oneRepMaxHistory(key), (a, b) => a > b) }),
      );
    }
    RUNS.filter(({ items }) => !program || items.some(([source]) => source === program)).forEach(({ key, title, items }) =>
      list.push({ key, title, format: pace, lowerIsBetter: true, points: daily(runPoints(items), (a, b) => a < b) }),
    );
    if (program === "running") {
      list.push({ key: "long", title: "Sortie longue", unit: "Distance", format: km, gainText: km, lowerIsBetter: false, points: daily(longRuns(), (a, b) => a > b) });
    }
    if (!program || program === "physique") list.push(...loadSeries());
    return list.filter((entry) => entry.points.length >= 2);
  }

  // Séances effectuées par semaine (lundi à dimanche), sur 8 semaines au plus.
  // `valueOf` : ce que chaque séance ajoute à sa semaine.
  function weeklySessions(program = null, count = 8, valueOf = () => 1) {
    const now = new Date();
    const monday = (offset) => new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((now.getDay() + 6) % 7) - 7 * offset);
    const sessions = Log.list(program)
      .filter((session) => Log.isPerformed(session) && !["nutrition", "mentalite"].includes(session.program))
      .map((session) => ({ date: new Date(session.date), value: valueOf(session) }));
    const weeks = Array.from({ length: count }, (_, index) => {
      const start = monday(count - 1 - index);
      const end = monday(count - 2 - index);
      return { date: start.toISOString(), value: sessions.reduce((sum, { date, value }) => (date >= start && date < end ? sum + value : sum), 0) };
    });
    // Les semaines d'avant la première séance ne comptent pas.
    const first = weeks.findIndex((week) => week.value);
    return first === -1 ? [] : weeks.slice(first);
  }

  // Cadre commun : titre, valeur lue, dessin, dates et tableau des valeurs.
  function frame({ title, points, format, resting, headings, dateLabel, description, draw }) {
    const figure = el("figure", "progress-chart");
    const caption = el("figcaption", "progress-chart-title", title);
    const readout = el("p", "progress-chart-readout", resting);
    const svg = svgEl("svg", { viewBox: `0 0 ${WIDTH} ${HEIGHT}`, role: "img", class: "progress-chart-plot" });
    svg.setAttribute("aria-label", `${title} : ${description}`);
    const { positions, highlight } = draw(svg);

    // Lecture d'un point : le plus proche du pointeur ou du doigt.
    const show = (event) => {
      const box = svg.getBoundingClientRect();
      const x = ((event.clientX - box.left) / box.width) * WIDTH;
      let nearest = 0;
      positions.forEach((position, index) => {
        if (Math.abs(position - x) < Math.abs(positions[nearest] - x)) nearest = index;
      });
      readout.textContent = `${dateLabel(points[nearest])} : ${format(points[nearest].value)}`;
      highlight(nearest);
    };
    svg.addEventListener("pointermove", show);
    svg.addEventListener("pointerdown", show);
    svg.addEventListener("pointerleave", () => {
      readout.textContent = resting;
      highlight(null);
    });

    const axis = el("div", "progress-chart-axis");
    axis.setAttribute("aria-hidden", "true");
    axis.append(el("span", "", shortDate(points[0].date)), el("span", "", shortDate(points[points.length - 1].date)));

    const details = el("details", "progress-chart-values");
    details.append(el("summary", "", "Voir les valeurs"));
    const table = el("table");
    table.setAttribute("aria-label", title);
    const head = el("thead");
    const headRow = el("tr");
    headings.forEach((text) => {
      const cell = el("th", "", text);
      cell.scope = "col";
      headRow.append(cell);
    });
    head.append(headRow);
    const body = el("tbody");
    [...points].reverse().forEach((point) => {
      const row = el("tr");
      row.append(el("td", "", dateLabel(point)), el("td", "", format(point.value)));
      body.append(row);
    });
    table.append(head, body);
    details.append(table);
    figure.append(caption, readout, svg, axis, details);
    return figure;
  }

  function lineChart({ title, points, format, lowerIsBetter, unit, gainUnit = "s/km", gainText = kg }) {
    const values = points.map((point) => point.value);
    const low = Math.min(...values);
    const high = Math.max(...values);
    // Marge d'au moins 2 % : une variation minime ne remplit pas le graphique.
    const margin = Math.max((high - low) * 0.15, high * 0.02);
    const ratio = (value) => (value - low + margin) / (high - low + 2 * margin);
    // L'axe des allures est inversé : vers le haut, c'est toujours mieux.
    const y = (value) => PAD + (HEIGHT - 2 * PAD) * (lowerIsBetter ? ratio(value) : 1 - ratio(value));
    const start = new Date(points[0].date).getTime();
    const span = new Date(points[points.length - 1].date).getTime() - start || 1;
    const positions = points.map((point) => PAD + ((new Date(point.date).getTime() - start) / span) * (WIDTH - 2 * PAD));
    const first = points[0];
    const last = points[points.length - 1];
    const gain = lowerIsBetter ? first.value - last.value : last.value - first.value;
    const size = Math.abs(gain);
    const change = lowerIsBetter
      ? Math.round(size) === 0
        ? "stable"
        : `${Math.round(size)} ${gainUnit} ${gain > 0 ? "plus rapide" : "plus lent"}`
      : size < 0.25
        ? "stable"
        : `${gain > 0 ? "+" : "−"}${gainText(size)}`;
    return frame({
      title,
      points,
      format,
      headings: ["Date", unit ?? (lowerIsBetter ? "Allure" : "1RM estimé")],
      dateLabel: (point) => shortDate(point.date),
      resting: `${format(last.value)} · ${change} depuis le ${shortDate(first.date)}`,
      description: `de ${format(first.value)} le ${shortDate(first.date)} à ${format(last.value)} le ${shortDate(last.date)}${lowerIsBetter ? ". Vers le haut : plus rapide" : ""}.`,
      draw(svg) {
        [0, 0.5, 1].forEach((share) => {
          const line = PAD + (HEIGHT - 2 * PAD) * share;
          svg.append(svgEl("line", { x1: 0, x2: WIDTH, y1: line, y2: line, class: "progress-chart-grid" }));
        });
        svg.append(
          svgEl("polyline", {
            points: points.map((point, index) => `${positions[index].toFixed(1)},${y(point.value).toFixed(1)}`).join(" "),
            class: "progress-chart-line",
          }),
        );
        const dot = svgEl("circle", { r: 5, class: "progress-chart-dot" });
        svg.append(dot);
        const highlight = (index) => {
          const shown = index ?? points.length - 1;
          dot.setAttribute("cx", String(positions[shown]));
          dot.setAttribute("cy", String(y(points[shown].value)));
        };
        highlight(null);
        return { positions, highlight };
      },
    });
  }

  const sessionCount = (value) => `${value} séance${value > 1 ? "s" : ""}`;
  function barChart(points, { title = "Séances par semaine", unit = "Séances", format = sessionCount } = {}) {
    const high = Math.max(...points.map((point) => point.value));
    const step = WIDTH / points.length;
    const positions = points.map((_, index) => step * (index + 0.5));
    const last = points[points.length - 1];
    const past = points.slice(0, -1);
    const mean = past.reduce((sum, point) => sum + point.value, 0) / past.length;
    const average = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 1 }).format(mean);
    const meanText = past.length > 1 ? `${average} en moyenne sur les ${past.length} semaines d'avant` : `${average} la semaine d'avant`;
    return frame({
      title,
      points,
      format,
      headings: ["Semaine", unit],
      dateLabel: (point) => `Semaine du ${shortDate(point.date)}`,
      resting: `${format(last.value)} cette semaine · ${meanText}`,
      description: `${format(last.value)} cette semaine, ${meanText}.`,
      draw(svg) {
        svg.append(svgEl("line", { x1: 0, x2: WIDTH, y1: HEIGHT - 1, y2: HEIGHT - 1, class: "progress-chart-grid" }));
        const bars = points.map((point, index) => {
          const height = (point.value / high) * (HEIGHT - PAD);
          const bar = svgEl("rect", {
            x: positions[index] - 12,
            y: HEIGHT - 1 - height,
            width: 24,
            height,
            rx: Math.min(4, height / 2),
            class: "progress-chart-bar",
          });
          svg.append(bar);
          return bar;
        });
        const highlight = (index) => bars.forEach((bar, position) => bar.classList.toggle("is-active", position === (index ?? points.length - 1)));
        highlight(null);
        return { positions, highlight };
      },
    });
  }

  // Grille des courbes d'un programme (ou de tous). null s'il n'y a rien.
  // Force : les trois mouvements, rien d'autre.
  function grid(program = null) {
    const charts = series(program).map(lineChart);
    if (program === "running") {
      const distances = weeklySessions(program, 8, distanceOf);
      if (distances.length >= 2 && distances.some((week) => week.value)) charts.unshift(barChart(distances, { title: "Kilomètres par semaine", unit: "Distance", format: km }));
    }
    const weeks = program === "sbd" ? [] : weeklySessions(program);
    if (weeks.length >= 2) charts.unshift(barChart(weeks));
    if (!charts.length) return null;
    const box = el("div", "progress-chart-grid-box");
    box.dataset.mobileCarousel = "progress-charts";
    box.dataset.mobileCarouselStart = "0";
    box.append(...charts);
    return box;
  }

  // ---- Niveau au départ et prévision --------------------------------------------
  // Régularité : séances effectuées sur séances prévues, semaines terminées
  // seulement (adherence : null pendant la première).
  function regularity(program, place) {
    const past = Log.list(program, place.plan).filter((session) => !Log.isRaceDay(session) && Log.isPerformed(session) && session.week < place.current);
    const counts = window.LuxaProgramLoad.plannedCounts(program, place);
    const plannedPast = counts.slice(0, place.current).reduce((sum, count) => sum + count, 0);
    return { counts, past: past.length, plannedPast, adherence: plannedPast ? Math.min(1, past.length / plannedPast) : null };
  }

  // Chrono estimé aujourd'hui : celui de l'analyse, ajusté par les dernières
  // séances. Course : comme les allures du programme. HYROX (sans distance) :
  // temps des stations et allures notés depuis la course.
  function today(program, part, distance = null) {
    const keys = window.LuxaGoals.runBaseKeys([distance ?? 10], window.luxaFitPerformance.getPerformance());
    const { factor } = Log.speedAdjustment(program, undefined, program === "running" ? keys : [...keys, "hyrox"]);
    return distance ? part.current / factor : part.current - window.LuxaHyroxStations.gainSince(factor);
  }

  // Niveau prévu à la date visée : la projection de LuxaGoals.assess. Son gain
  // est réduit si des séances prévues manquent, et le résultat suit les
  // dernières séances comme les charges et les allures du programme.
  //   part : { current, projected } de l'analyse ; un mouvement a aussi key et declared
  //   distance : course à pied seulement
  function projected(program, part, adherence, distance = null) {
    const value = part.current + (part.projected - part.current) * (adherence ?? 1);
    if (part.key) {
      const { factor } = Log.strengthAdjustment(program, part.key);
      // Niveau déjà relevé d'après les séances : elles n'ajoutent rien de plus.
      return value * (part.current > part.declared ? Math.min(1, factor) : factor);
    }
    return (value / part.current) * today(program, part, distance);
  }

  const longDate = (iso) => window.LuxaGoals.formatDate(iso);
  function dashboardHint(text) {
    const hint = el("p", "field-hint", `${text} `);
    const link = el("a", "text-link", "Compléter mes performances");
    link.href = "dashboard.html#saisie";
    hint.append(link);
    return hint;
  }

  // Diagramme des trois mouvements. Même échelle (`high`) au départ et en
  // prévision, pour les comparer d'un coup d'œil.
  //   lifts : [{ name, value, start, target }], null si la valeur est inconnue
  function liftDiagram({ key, title, text, lifts, high }) {
    const figure = el("figure", "progress-chart lift-diagram");
    figure.dataset.liftDiagram = key;
    const list = el("ul", "lift-diagram-bars");
    lifts.forEach(({ name, value, start, target }) => {
      const item = el("li");
      const plot = el("span", "lift-diagram-plot");
      plot.setAttribute("aria-hidden", "true");
      const bar = (className, from, to) => {
        const node = el("span", className);
        node.style.bottom = `${(from / high) * 100}%`;
        node.style.height = `${((to - from) / high) * 100}%`;
        plot.append(node);
      };
      const base = Math.min(value ?? 0, start ?? value ?? 0);
      if (value) bar("lift-diagram-bar", 0, base);
      if (value > base) bar("lift-diagram-gain", base, value);
      if (target) bar("lift-diagram-target", target, target);
      item.append(plot, el("strong", "", value ? kg(value) : "—"), el("span", "lift-diagram-name", name));
      if (start && value) {
        const gain = Math.round(value * 2) / 2 - Math.round(start * 2) / 2;
        item.append(el("span", `lift-diagram-change${gain > 0 ? " is-better" : ""}`, gain ? `${gain > 0 ? "+" : "−"}${kg(Math.abs(gain))}` : "stable"));
      }
      if (target) item.append(el("span", "lift-diagram-note", `Objectif ${kg(target)}`));
      list.append(item);
    });
    figure.append(el("figcaption", "progress-chart-title", title), el("p", "progress-chart-readout", text), list);
    return figure;
  }

  // Force : niveau au départ, puis niveau prévu à la date de l'objectif, ou
  // sans objectif à la fin du bloc de 4 semaines.
  function liftPanel(active, place, goal, adherence) {
    const Goals = window.LuxaGoals;
    const keys = Object.keys(LIFT_NAMES);
    const start = Object.fromEntries(keys.map((key) => [key, window.LuxaProgramResult.startValue(key, active.since)]));
    if (!keys.some((key) => start[key])) return [dashboardHint("Enregistre tes 1RM pour voir ton niveau au départ et ta prévision.")];
    const end = goal?.date ?? (place ? Goals.addDays(place.start, 7 * place.weeks) : null);
    const diagrams = [];
    let lifts = [];
    if (end && !place?.finished) {
      const maxes = Object.fromEntries(
        keys.map((key) => {
          const known = window.luxaFitPerformance.getAmount(key);
          return [key, known && known + (goal ? 0 : (Log.progressOf("sbd", key)?.kg ?? 0))];
        }),
      );
      // Un mouvement sans barre visée est prévu aussi.
      const wanted = Object.fromEntries(keys.map((key) => [key, goal?.[key] || maxes[key]]));
      lifts = Goals.assess("sbd", { date: end, ...wanted }, maxes)?.lifts ?? [];
    }
    const forecast = Object.fromEntries(lifts.map((lift) => [lift.key, projected("sbd", lift, adherence)]));
    const high = 1.05 * Math.max(...keys.flatMap((key) => [start[key] ?? 0, forecast[key] ?? 0, goal?.[key] || 0]));
    diagrams.push(
      liftDiagram({
        key: "start",
        title: "Au début du programme",
        text: `Tes 1RM le ${longDate(active.since)}.`,
        lifts: keys.map((key) => ({ name: LIFT_NAMES[key], value: start[key] })),
        high,
      }),
    );
    if (lifts.length) {
      diagrams.push(
        liftDiagram({
          key: "forecast",
          title: goal ? "Prévision à la date de ton objectif" : "Prévision à la fin du bloc",
          text: `Tes 1RM estimés le ${longDate(end)}. En vert vif : ce que tu gagnes.${goal ? " Le trait : ton objectif." : ""}`,
          lifts: keys.map((key) => ({ name: LIFT_NAMES[key], value: forecast[key] ?? null, start: start[key], target: goal?.[key] || null })),
          high,
        }),
      );
    }
    const box = el("div", "lift-diagrams");
    box.append(...diagrams);
    return lifts.length ? [box, el("p", "field-hint", "La prévision est une estimation : elle est recalculée à chaque séance validée, selon tes réussites, ton effort et ta régularité.")] : [box];
  }

  // Course et HYROX : chrono au départ, prévu et visé.
  function timePanel(program, active, place, goal, adherence) {
    const Goals = window.LuxaGoals;
    if (!goal || place?.finished) return [];
    const assessment = Goals.assess(program, goal, window.luxaFitPerformance.getPerformance());
    if (!assessment) return [dashboardHint("Il manque des performances pour estimer ton niveau à la date visée.")];
    const run = goal.distance ? { key: Goals.RUN_DISTANCES[goal.distance].key, name: Goals.RUN_DISTANCES[goal.distance].name, distance: goal.distance } : null;
    const race = { key: "hyrox", name: "HYROX", distance: null };
    const parts = program === "hybrid" ? [[race, assessment.hyrox], [run, assessment.running]] : [[program === "running" ? run : race, assessment]];
    const nodes = parts.map(([{ key, name, distance }, part]) => {
      const box = el("section", "time-forecast");
      const title = el("h3", "", `${name[0].toUpperCase()}${name.slice(1)}`);
      box.setAttribute("aria-label", `Prévision ${name}`);
      const known = window.LuxaProgramResult.startValue(key, active.since);
      const list = el("dl", "coach-stat-grid");
      [
        ["Au départ", known ?? part.current, known ? "" : "estimé"],
        ["Prévision", projected(program, part, adherence, distance), `le ${longDate(goal.date)}`],
        ["Objectif", part.target, ""],
      ].forEach(([term, value, note]) => {
        const tile = el("div", "coach-stat");
        tile.append(el("dt", "", term), el("dd", "", Goals.formatClock(value)));
        if (note) tile.append(el("dd", "time-forecast-note", note));
        list.append(tile);
      });
      box.append(title, list);
      return box;
    });
    const text = program === "hyrox"
      ? "La prévision est une estimation : elle suit ton chrono HYROX, tes stations, tes allures et ta régularité."
      : `La prévision est une estimation : elle est recalculée à chaque séance validée. ${program === "hybrid" ? "HYROX suit aussi tes temps de station ; la course suit tes allures et ta régularité." : "Elle suit tes allures et ta régularité."}`;
    return [...nodes, el("p", "field-hint", text)];
  }

  // « Mes courbes d'entraînement » d'un programme en cours : son niveau au départ
  // et prévu, puis les courbes de sa discipline. Nécessite js/program-result.js.
  function panel(program) {
    const active = Log.activeProgram(program);
    const place = window.LuxaProgramCoach.position(program);
    const goal = program === "physique" ? null : window.LuxaGoals.load(program);
    const adherence = place ? regularity(program, place).adherence : null;
    const nodes = program === "sbd" ? liftPanel(active, place, goal, adherence) : program === "physique" ? [] : timePanel(program, active, place, goal, adherence);
    const charts = grid(program);
    return [...nodes, charts ?? el("p", "member-home-empty", "Tes courbes arrivent dès ta deuxième séance du même type : valide tes séances pour voir ta progression.")];
  }

  window.LuxaTrainingCharts = Object.freeze({ grid, panel, series, weeklySessions, regularity, today, projected, chart: lineChart });
})();
