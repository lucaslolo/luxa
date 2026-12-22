// Programme HYROX : une seule page, deux formules (refonte, fusion HYROX / Hybride).
//   1 séance par jour  : programme "hyrox"  (js/hyrox-program.js)
//   2 séances par jour : programme "hybrid" (js/hybrid-program.js)
// Les clés du journal, les objectifs et les calculs ne changent pas : un
// programme validé avant la fusion continue tel quel. Ce script place le contenu
// d'une seule formule dans la page (<template data-hyrox-formula>) avant les
// autres scripts ; le générateur de l'autre formule ne trouve pas ses champs et
// ne fait rien. Un programme validé impose sa formule ; sinon, l'adresse la
// donne (?formule=2), 1 séance par jour par défaut.
(() => {
  const Log = window.LuxaTrainingLog;
  const choice = document.querySelector("[data-hyrox-formulas]");
  const mount = document.querySelector("[data-hyrox-formula-mount]");
  if (!Log || !choice || !mount) throw new Error("Le choix de la formule HYROX nécessite js/training-log.js et ses zones.");

  const PROGRAMS = { 1: "hyrox", 2: "hybrid" };
  const running = () => Object.keys(PROGRAMS).filter((key) => Log.activeProgram(PROGRAMS[key]));

  const [only, both] = running();
  const asked = new URLSearchParams(window.location.search).get("formule");
  const wanted = asked in PROGRAMS ? asked : both || "1";
  const formula = only && !both ? only : wanted;
  mount.replaceWith(document.querySelector(`template[data-hyrox-formula="${formula}"]`).content.cloneNode(true));
  // Première question du questionnaire, juste au-dessus du rythme. Placé à côté
  // et non dedans : avec deux programmes en cours, le questionnaire est masqué
  // mais le choix reste.
  document.querySelector("[data-program-questionnaire]").before(choice);

  function update() {
    const active = running();
    // Programme de l'autre formule reçu du compte ou d'un autre onglet.
    if (active.length === 1 && active[0] !== formula) {
      // Le choix va être masqué : son ancre ne mènerait nulle part.
      const { pathname, hash } = window.location;
      window.location.replace(`${pathname}?formule=${active[0]}${hash === `#${choice.id}` ? "#programme" : hash}`);
      return;
    }
    // Un programme validé : plus de choix à faire. Deux (compte d'avant la
    // règle d'un seul programme) : le choix permet de passer de l'un à l'autre.
    choice.hidden = active.length === 1;
    choice.querySelectorAll("[data-hyrox-formula-link]").forEach((link) => {
      if (link.dataset.hyroxFormulaLink === formula) link.setAttribute("aria-current", "true");
      else link.removeAttribute("aria-current");
    });
  }
  update();
  window.addEventListener("luxafit:trainingchange", update);
  window.addEventListener("storage", (event) => {
    if (event.key === null || event.key === Log.STORAGE_KEY) update();
  });
})();
