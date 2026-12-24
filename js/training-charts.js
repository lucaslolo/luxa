// Courbes de progression (accueil membre et Dashboard), dessinées en SVG à
// partir du journal (js/training-log.js). Une seule série par graphique ;
// les valeurs exactes sont lisibles au survol, au toucher et dans un tableau.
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

  // Séries qui ont au moins deux points. `program` : seulement celles que ce
  // programme alimente (toutes sinon).
  function series(program = null) {
    const list = [];
    if (!program || ["sbd", "hyrox", "hybrid"].includes(program)) {
      LIFTS.forEach(({ key, title }) =>
        list.push({ key, title, format: kg, lowerIsBetter: false, points: daily(Log.oneRepMaxHistory(key), (a, b) => a > b) }),
      );
    }
    RUNS.filter(({ items }) => !program || items.some(([source]) => source === program)).forEach(({ key, title, items }) =>
      list.push({ key, title, format: pace, lowerIsBetter: true, points: daily(runPoints(items), (a, b) => a < b) }),
    );
    if (!program || program === "physique") list.push(...loadSeries());
    return list.filter((entry) => entry.points.length >= 2);
  }

  // Séances effectuées par semaine (lundi à dimanche), sur 8 semaines au plus.
  function weeklySessions(program = null, count = 8) {
    const now = new Date();
    const monday = (offset) => new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((now.getDay() + 6) % 7) - 7 * offset);
    const dates = Log.list(program)
      .filter((session) => Log.isPerformed(session) && !["nutrition", "mentalite"].includes(session.program))
      .map((session) => new Date(session.date));
    const weeks = Array.from({ length: count }, (_, index) => {
      const start = monday(count - 1 - index);
      const end = monday(count - 2 - index);
      return { date: start.toISOString(), value: dates.filter((date) => date >= start && date < end).length };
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

  function lineChart({ title, points, format, lowerIsBetter, unit, gainUnit = "s/km" }) {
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
        : `${gain > 0 ? "+" : "−"}${kg(size)}`;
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

  function barChart(points) {
    const high = Math.max(...points.map((point) => point.value));
    const step = WIDTH / points.length;
    const positions = points.map((_, index) => step * (index + 0.5));
    const format = (value) => `${value} séance${value > 1 ? "s" : ""}`;
    const last = points[points.length - 1];
    const past = points.slice(0, -1);
    const mean = past.reduce((sum, point) => sum + point.value, 0) / past.length;
    const average = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 1 }).format(mean);
    const meanText = past.length > 1 ? `${average} en moyenne sur les ${past.length} semaines d'avant` : `${average} la semaine d'avant`;
    return frame({
      title: "Séances par semaine",
      points,
      format,
      headings: ["Semaine", "Séances"],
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
  function grid(program = null) {
    const charts = series(program).map(lineChart);
    const weeks = weeklySessions(program);
    if (weeks.length >= 2) charts.unshift(barChart(weeks));
    if (!charts.length) return null;
    const box = el("div", "progress-chart-grid-box");
    box.dataset.mobileCarousel = "progress-charts";
    box.dataset.mobileCarouselStart = "0";
    box.append(...charts);
    return box;
  }

  window.LuxaTrainingCharts = Object.freeze({ grid, series, weeklySessions, chart: lineChart });
})();
