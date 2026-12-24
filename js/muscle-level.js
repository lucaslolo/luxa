// « Mes niveaux d'entraînement » (Mes données et accueil membre) : la ligne
// Musculation, en premier. Les autres viennent de js/performance.js. Le rang vient
// des dernières notes musculaires complètes (js/physique-engine.js) ; avancement :
// la moyenne face au seuil du rang suivant. Lecture seule, rien n'est enregistré.
(() => {
  const list = document.querySelector("[data-member-ranks-list]");
  if (!list) return;
  const Log = window.LuxaTrainingLog;
  const Engine = window.LuxaPhysiqueEngine;
  const Performance = window.luxaFitPerformance;
  if (!Log || !Engine || !Performance) throw new Error("Le niveau Musculation nécessite js/performance.js, js/training-log.js et js/physique-engine.js.");

  const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
  };

  const row = el("li", "member-rank");
  row.dataset.memberRank = "physique";
  const head = el("div", "member-rank-head");
  const logo = el("span");
  logo.setAttribute("role", "img");
  const mark = el("span", "rank-logo-mark");
  mark.setAttribute("aria-hidden", "true");
  const name = el("span", "rank-logo-name");
  logo.append(mark, name);
  head.append(el("strong", "", "Musculation"), logo);
  const track = el("div", "progress-track");
  track.setAttribute("role", "progressbar");
  track.setAttribute("aria-valuemin", "0");
  track.setAttribute("aria-valuemax", "100");
  const fill = el("span");
  track.append(fill);
  const meta = el("p", "member-rank-meta");
  row.append(head, track, meta);

  function render() {
    const { provisional, rank, overall } = Engine.generalRank(Log.assessments());
    const rankName = provisional ? null : Performance.getRankName(rank);
    logo.className = `rank-logo rank-${provisional ? "unranked" : rank}`;
    logo.setAttribute("aria-label", `Rang Musculation : ${rankName ?? "En progression"}`);
    name.textContent = rankName ?? "—";
    track.hidden = provisional;
    if (provisional) {
      meta.textContent = "Note tes six grands muscles pour être classé.";
      return;
    }
    const next = Engine.ASSESSMENT_RANKS[Engine.ASSESSMENT_RANKS.findIndex(({ key }) => key === rank) + 1];
    const value = next ? Math.min(99, Math.round((overall / next.from) * 100)) : 100;
    fill.style.setProperty("--progress", `${value}%`);
    track.setAttribute("aria-valuenow", String(value));
    track.setAttribute("aria-label", next ? `Musculation : progression vers ${Performance.getRankName(next.key)}` : "Musculation : rang maximal");
    meta.textContent = next ? `${value} % vers ${Performance.getRankName(next.key)}` : "Rang maximal atteint.";
  }

  render();
  list.prepend(row);
  window.addEventListener("luxafit:trainingchange", render);
  window.addEventListener("storage", (event) => {
    if (event.key === null || event.key === Log.STORAGE_KEY) render();
  });
})();
