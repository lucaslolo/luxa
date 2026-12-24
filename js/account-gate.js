// Rejoint un élément et le garde en place pendant que la page se met en forme.
// Sans cela, la cible sortait de l'écran quand la page changeait de hauteur après
// le défilement (rubriques du Dashboard masquées par main.js, polices en retard).
// Tout s'arrête au premier geste, au changement d'ancre ou après 5 secondes.
(() => {
  const GESTURES = ["wheel", "touchstart", "pointerdown", "keydown", "focusin", "hashchange"];
  const HOLD_MS = 5000;
  let release = () => {};

  function to(target, { smooth = false } = {}) {
    release();
    const reach = (behavior) => target.scrollIntoView({ block: "start", inline: "center", behavior });
    const align = () => reach("instant");
    const animated = smooth && !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let height = document.body.offsetHeight;
    const observer = new ResizeObserver(() => {
      if (document.body.offsetHeight === height) return;
      height = document.body.offsetHeight;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(align);
    });
    const timers = [];
    let frame = 0;
    const hold = () => timers.push(setTimeout(stop, HOLD_MS));

    const stop = () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
      timers.forEach(clearTimeout);
      window.removeEventListener("load", hold);
      GESTURES.forEach((name) => window.removeEventListener(name, stop, true));
      release = () => {};
    };
    release = stop;
    GESTURES.forEach((name) => window.addEventListener(name, stop, { capture: true, passive: true }));

    reach(animated ? "smooth" : "instant");
    observer.observe(document.body);
    if (animated) timers.push(setTimeout(align, 1200));
    if (document.readyState === "complete") hold();
    else window.addEventListener("load", hold, { once: true });
  }

  window.LuxaScroll = Object.freeze({ to });
})();

// Espace membre : le Dashboard et les programmes ([data-requires-account])
// sont réservés aux comptes connectés. Ils sont masqués par la feuille de style
// tant que ce script ne les a pas ouverts ; à leur place, une vitrine présente
// l'univers LUXA FIT et invite à créer un compte.
//
// La valeur de data-requires-account donne le contexte de la vitrine :
// dashboard, programmes, classements, historique, physique, force, course,
// hyrox ou nutrition. La vitrine se place
// devant le premier élément réservé sans data-no-teaser ; s'il n'y en a aucun
// (menu, pied de page, encart des pages auteur), aucune vitrine n'est construite.
//
// Deux univers : [data-visitor-only] (l'univers de l'auteur) est masqué par la
// feuille de style sous html.is-member et html[data-account="member"]. La classe
// is-member est un indice posé dès le <head> (compte connu sur l'appareil) ;
// ce script la confirme quand une session existe et la retire dès que l'absence
// de session est connue. Il est chargé par toutes les pages.
(() => {
  const gated = Array.from(document.querySelectorAll("[data-requires-account]"));
  const anchor = gated.find((element) => !element.hasAttribute("data-no-teaser")) || null;
  const account = window.LuxaAccount;

  const CONTEXTS = {
    dashboard: {
      title: ["Tes données,", "réunies au même endroit."],
      lead: "Profil, performances et seuils : tu les renseignes une fois, tous tes programmes s'en servent, et tu les retrouves sur tous tes appareils.",
    },
    programmes: {
      title: ["Tes programmes,", "réunis au même endroit."],
      lead: "Entraînement, nutrition et mentalité : un programme en cours par pilier, sa prochaine séance et le moyen d'en changer quand tu as terminé.",
    },
    historique: {
      title: ["Ta progression,", "séance après séance."],
      lead: "Courbes, records, objectifs datés, badges et programmes passés : tu vois d'où tu pars et le chemin parcouru.",
    },
    classements: {
      title: ["Où en es-tu", "vraiment ?"],
      lead: "Avec un compte, tes performances en force et en course sont comparées à des repères de ton âge et de ta catégorie. Et tu choisis si tu apparais dans le classement.",
    },
    physique: {
      title: ["Ton programme Musculation,", "construit pour toi."],
      lead: "Des séances calculées pour ton âge, ton matériel, ton temps et tes douleurs. Chaque séance validée ajuste les répétitions et les charges de la suivante.",
    },
    force: {
      title: ["Ton bloc SBD,", "calibré sur tes 1RM."],
      lead: "Fixe la barre visée et la date : LUXA FIT vérifie que c'est réaliste, puis construit chaque semaine jusqu'au jour du test.",
    },
    course: {
      title: ["Ton plan de course,", "jusqu'à ta date."],
      lead: "Allures calculées à partir de tes chronos (VDOT), objectif daté du 5 km au marathon, et un plan qui suit ta vitesse réelle séance après séance.",
    },
    hyrox: {
      title: ["Ton programme HYROX,", "jusqu'à la ligne d'arrivée."],
      lead: "Une ou deux séances par jour, analyse de tes splits, temps visé et date de course : le programme cible tes points faibles et s'organise jusqu'au jour J.",
    },
    nutrition: {
      title: ["Ton plan alimentaire,", "calculé pour toi."],
      lead: "Ta cible du jour en calories et en macros, un menu de 4 repas avec les quantités adaptées, des plats qui respectent tes allergies et des calories qui suivent tes pesées.",
    },
  };

  const FEATURES = [
    ["Programmes adaptatifs", "Chaque séance validée ajuste les charges, les répétitions et les allures suivantes."],
    ["Objectifs datés et réalistes", "Une barre, un chrono ou une course à une date : l'analyse te dit si c'est atteignable, et pourquoi."],
    ["Suivi séance par séance", "Valide tes objectifs, note ce que tu as réellement fait et garde ta régularité sous les yeux."],
    ["Rangs Bronze → Ultime", "Situe ta force, ta course et ton HYROX sur des seuils calculés pour ton gabarit."],
  ];

  const PROGRAMS = [
    ["physique", "Musculation", "Hypertrophie et force", "physique.html"],
    ["force", "Force SBD", "Squat, développé, soulevé", "force.html"],
    ["course", "Course à pied", "Du 5 km au marathon", "course.html"],
    ["hyrox", "HYROX", "Course hybride", "hyrox.html"],
    ["nutrition", "Nutrition", "Plan alimentaire", "nutrition.html"],
  ];

  const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  };

  const contextKey = anchor ? anchor.dataset.requiresAccount : "dashboard";
  const context = CONTEXTS[contextKey] || CONTEXTS.dashboard;

  // ---- Vitrine ---------------------------------------------------------------
  function buildTeaser() {
    const section = el("section", "account-gate");
    section.setAttribute("aria-labelledby", "account-gate-title");
    section.dataset.accountGate = "";

    const intro = el("div", "account-gate-intro");
    const eyebrow = el("p", "eyebrow");
    eyebrow.append(el("span", "dot"), " Espace membre");
    const title = el("h2", "account-gate-title");
    title.id = "account-gate-title";
    title.tabIndex = -1;
    title.append(context.title[0], document.createElement("br"), el("em", "", context.title[1]));
    const lead = el("p", "account-gate-lead", context.lead);
    const status = el("p", "account-gate-status");
    status.dataset.accountGateStatus = "";
    status.setAttribute("role", "status");
    status.setAttribute("aria-live", "polite");

    const actions = el("div", "hero-actions account-gate-actions");
    const signUp = el("a", "btn btn-primary", "Créer mon compte ");
    signUp.href = "compte.html#inscription";
    signUp.append(el("span", "link-arrow", "↗︎"));
    const signIn = el("a", "text-link", "J'ai déjà un compte ");
    signIn.href = "compte.html";
    signIn.append(el("span", "link-arrow", "↗︎"));
    actions.append(signUp, signIn);
    intro.append(eyebrow, title, lead, actions, status);

    const features = el("ul", "account-gate-features");
    features.setAttribute("aria-label", "Ce que débloque ton compte");
    features.dataset.mobileCarousel = "gate-features";
    features.dataset.mobileCarouselStart = "0";
    FEATURES.forEach(([name, text]) => {
      const item = el("li", "account-gate-feature");
      item.append(el("strong", "", name), el("span", "", text));
      features.append(item);
    });

    const programs = el("nav", "account-gate-programs");
    programs.setAttribute("aria-label", "Découvrir les programmes LUXA FIT");
    PROGRAMS.forEach(([key, name, text, href]) => {
      const link = el("a", key === contextKey ? "is-current" : "");
      link.href = href;
      if (key === contextKey) link.setAttribute("aria-current", "page");
      link.append(el("strong", "", name), el("span", "", text));
      programs.append(link);
    });

    const privacy = el(
      "p",
      "account-gate-note",
      "Tes données d'entraînement sont privées : elles ne sont visibles que par toi, sauf les records que tu acceptes de montrer dans le classement. Elles quittent l'appareil quand tu te déconnectes.",
    );

    section.append(intro, features, programs, privacy);
    return section;
  }

  const teaser = anchor ? buildTeaser() : null;
  if (teaser) anchor.before(teaser);
  const status = teaser ? teaser.querySelector("[data-account-gate-status]") : null;

  // ---- États -----------------------------------------------------------------
  let open = false;
  let revealedHash = false;

  function isGatedTarget(hash) {
    if (!hash || hash.length < 2) return false;
    try {
      const target = document.querySelector(hash);
      return Boolean(target && target.closest("[data-requires-account]"));
    } catch {
      return false;
    }
  }

  function apply(state) {
    const signedIn = Boolean(state && state.user);
    const loading = Boolean(state && state.configured && !state.ready);
    const wasOpen = open;
    open = signedIn;
    const root = document.documentElement;
    root.dataset.account = signedIn ? "member" : loading ? "loading" : "visitor";
    // Pendant la vérification, l'indice du <head> est conservé tel quel.
    if (signedIn) root.classList.add("is-member");
    else if (!loading) root.classList.remove("is-member");
    gated.forEach((element) => {
      if (signedIn) element.setAttribute("data-account-open", "");
      else element.removeAttribute("data-account-open");
    });
    if (teaser) {
      teaser.hidden = signedIn;
      teaser.setAttribute("aria-busy", String(loading));
      status.textContent = loading
        ? "Vérification de ta session…"
        : state && !state.configured
          ? "Les comptes ouvrent bientôt : l'espace membre sera accessible dès leur activation."
          : "";
    }

    // Le contenu vient d'apparaître : on rejoint l'ancre demandée (#programme…),
    // que le navigateur n'a pas pu atteindre tant qu'elle était masquée.
    if (signedIn && !wasOpen && !revealedHash && isGatedTarget(window.location.hash)) {
      revealedHash = true;
      window.LuxaScroll.to(document.querySelector(window.location.hash));
    }
  }

  // Un lien vers une section réservée mène à la vitrine tant qu'on n'est pas connecté.
  document.addEventListener("click", (event) => {
    if (open || !teaser) return;
    const link = event.target instanceof Element ? event.target.closest('a[href^="#"]') : null;
    if (!link || !isGatedTarget(link.getAttribute("href"))) return;
    event.preventDefault();
    teaser.scrollIntoView({ block: "start" });
    teaser.querySelector("#account-gate-title").focus({ preventScroll: true });
  });

  window.addEventListener("luxafit:accountchange", (event) => apply(event.detail));
  apply(account ? account.getState() : { configured: false, ready: true, user: null });
  if (teaser && !open && isGatedTarget(window.location.hash)) teaser.scrollIntoView({ block: "start" });
})();
