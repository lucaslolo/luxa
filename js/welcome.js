// Accueil d'un nouveau membre (dashboard.html) : trois moments en plein écran,
// chacun dans un <dialog>.
//   1. Bienvenue : l'inscription est confirmée. Une seule fois, à l'arrivée
//      depuis la page Compte (js/account-page.js pose WELCOME_KEY).
//   2. Visite guidée : une étape par page du site. window.LuxaWelcome.tour()
//      est appelée par js/questionnaire.js quand le membre le quitte, et
//      renvoie une promesse tenue à la fermeture. Une seule fois par membre :
//      la date est gardée dans les réponses du journal (acks), donc
//      synchronisée. « Revoir la visite guidée » (page Compte) ouvre
//      dashboard.html?visite, qui la rejoue.
//   3. Badges : la dernière étape joue l'animation (js/rank-show.js) des badges
//      que les performances du membre lui donnent déjà.
// Les étapes ne disent pas où se trouve le menu : il peut changer de place.
(() => {
  const Performance = window.luxaFitPerformance;
  const Log = window.LuxaTrainingLog;
  const Show = window.LuxaRankShow;
  const account = window.LuxaAccount;
  if (!Performance || !Log || !Show || !account) throw new Error("L'accueil des nouveaux membres nécessite js/performance.js, js/training-log.js, js/rank-show.js et js/account.js.");

  const WELCOME_KEY = "luxa-welcome";
  const SEEN = "visite-guidee";
  const RANKS = ["bronze", "argent", "or", "elite", "champion", "chad", "ultime"];

  function element(tag, className, ...content) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    node.append(...content);
    return node;
  }
  function button(className, text, action) {
    const node = element("button", className, text);
    node.type = "button";
    node.addEventListener("click", action);
    return node;
  }
  function picture(file) {
    const image = element("img");
    image.src = `assets/${file}.webp`;
    image.alt = "";
    return image;
  }
  // Ouvre la fenêtre ; la promesse est tenue à sa fermeture (bouton ou Échap).
  function open(dialog) {
    document.body.append(dialog);
    dialog.showModal();
    return new Promise((resolve) => {
      dialog.addEventListener("close", () => {
        dialog.remove();
        resolve();
      });
    });
  }

  // ---- 1. Bienvenue ------------------------------------------------------------
  function checkMark() {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 52 52");
    svg.setAttribute("aria-hidden", "true");
    ["M26 3a23 23 0 1 1 0 46a23 23 0 1 1 0-46", "M15 27l8 8l15-17"].forEach((shape) => {
      const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
      path.setAttribute("d", shape);
      path.setAttribute("pathLength", "1");
      svg.append(path);
    });
    return svg;
  }

  function welcome() {
    const dialog = element("dialog", "welcome");
    dialog.setAttribute("aria-labelledby", "welcome-title");
    const sparks = element("div", "welcome-sparks");
    sparks.setAttribute("aria-hidden", "true");
    for (let index = 0; index < 36; index += 1) {
      const spark = element("span");
      spark.style.setProperty("--angle", `${index * 10 + Math.random() * 10}deg`);
      spark.style.setProperty("--reach", `${28 + Math.random() * 40}vmax`);
      spark.style.setProperty("--delay", `${Math.random() * 160}ms`);
      sparks.append(spark);
    }
    const logo = picture("luxa-logo-chrome");
    logo.className = "welcome-logo";
    const title = element("h2", "welcome-title");
    title.id = "welcome-title";
    title.setAttribute("aria-label", "Bienvenue dans le programme LUXA");
    const word = element("span", "welcome-word");
    [..."Bienvenue"].forEach((letter, index) => {
      const part = element("span", "", letter);
      part.style.setProperty("--index", index);
      word.append(part);
    });
    title.append(word, element("span", "welcome-program", "dans le programme LUXA"));
    const name = account.getState().displayName;
    dialog.append(
      sparks,
      element(
        "div",
        "welcome-body",
        logo,
        element("p", "welcome-done", checkMark(), "Ton inscription est confirmée"),
        title,
        element("p", "welcome-text", `${name ? `${name}, on` : "On"} commence par quelques questions pour adapter tes programmes. Ensuite, on te fait visiter.`),
        button("btn btn-primary", "C'est parti", () => dialog.close()),
      ),
    );
    return open(dialog);
  }

  // ---- 2. Visite guidée ----------------------------------------------------------
  // Dessins des pages : décoratifs, le texte dit tout.
  const bars = (className, ...sizes) =>
    sizes.map((size, index) => {
      const bar = element("i", className);
      bar.style.setProperty("--size", `${size}%`);
      bar.style.setProperty("--index", index);
      return bar;
    });
  function curve() {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 300 120");
    svg.setAttribute("class", "tour-curve");
    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.setAttribute("d", "M6 108C50 100 60 82 100 80S150 62 190 52S240 34 294 10");
    path.setAttribute("pathLength", "1");
    svg.append(path);
    return svg;
  }
  const row = (label, value) => element("p", "tour-row", element("span", "", label), element("b", "", value));

  const PAGES = [
    {
      name: "Accueil",
      text: "Ton point de départ. Tu y vois ta semaine, tes niveaux d'entraînement et l'accès direct à ta prochaine séance.",
      draw: () => [element("p", "tour-hello", "Bonjour."), row("Prochaine séance", "Voir"), element("div", "tour-badges", ...["badge-sbd-or", "badge-course-argent", "badge-hyrox-coureur-bronze"].map(picture))],
    },
    {
      name: "Programmes",
      text: "Choisis ton programme d'entraînement et ta nutrition. Après chaque séance, note ce que tu as fait\u00a0: la suite s'adapte à toi.",
      draw: () => [element("div", "tour-tiles", ...["Musculation", "Force", "Course", "HYROX"].map((name) => element("span", "", name))), row("Nutrition", "Menu du jour")],
    },
    {
      name: "Progression",
      text: "Le bilan de ta semaine, tes courbes, tes records, tes objectifs et tous tes badges. Tu vois d'où tu pars et le chemin parcouru.",
      draw: () => [curve(), row("Nouveau record", "+ 5 kg")],
    },
    {
      name: "Classements",
      text: "Le podium des membres en force, en course et en HYROX. Tu choisis si tu veux y apparaître.",
      draw: () => [element("div", "tour-podium", ...bars("", 62, 92, 44))],
    },
    {
      name: "Mes données",
      text: "Ton profil, tes charges et tes chronos. Garde-les à jour\u00a0: tes programmes et tes badges sont calculés avec.",
      draw: () => [row("Squat", "120 kg"), row("5 km", "24:30"), row("Poids", "75 kg")],
    },
    {
      name: "Mon compte",
      text: "Touche ton prénom pour l'ouvrir. Tout est enregistré dans ton compte\u00a0: tu le retrouves sur ton téléphone et ton ordinateur. Tu peux aussi y revoir cette visite.",
      draw: () => [element("div", "tour-sync", element("span", "tour-phone"), ...bars("tour-dot", 0, 0, 0), element("span", "tour-computer"))],
    },
  ];

  // Badges déjà gagnés : un par sport. Sans ses trois charges, la Force n'a pas
  // de rang : chaque mouvement montre alors le sien.
  function earnedBadges() {
    const amounts = Object.fromEntries(["bench", "squat", "deadlift", "fiveKm", "tenKm", "halfMarathon", "marathon", "hyrox"].map((key) => [key, Performance.getAmount(key)]));
    const ranks = Performance.getObtainedRanks(amounts);
    const sport = (system, label, file) => ({ system, label, to: ranks[system].at(-1)?.key, image: null, file });
    const lift = (key, label) => ({ system: "strength", label, to: Performance.getObtainedLiftRanks(key, amounts[key]).at(-1)?.key, image: `mouvement-${key}`, file: `mouvement-${key}` });
    const strength = ranks.strength.length ? [sport("strength", "Force", "sbd")] : [lift("squat", "Squat"), lift("bench", "Développé couché"), lift("deadlift", "Soulevé de terre")];
    return [...strength, sport("running", "Course", "course"), sport("hyrox", "HYROX", "hyrox-coureur")]
      .filter(({ to }) => to)
      .sort((a, b) => RANKS.indexOf(a.to) - RANKS.indexOf(b.to));
  }

  function showTour() {
    const badges = earnedBadges();
    const count = PAGES.length + 1;
    let current = 0;
    // Sans badge gagné, il n'y a rien à débloquer.
    let unlocked = !badges.length;

    const dialog = element("dialog", "tour");
    dialog.setAttribute("aria-labelledby", "tour-title");
    const step = element("p", "tour-step");
    const skip = button("tour-skip", "", () => (current < count - 1 && badges.length ? show(count - 1) : dialog.close()));
    const track = element("div", "tour-track", ...Array.from({ length: count }, () => element("span")));
    track.setAttribute("aria-hidden", "true");
    const screen = element("div", "tour-screen");
    screen.setAttribute("aria-hidden", "true");
    const title = element("h2", "tour-title");
    title.id = "tour-title";
    title.tabIndex = -1;
    const text = element("p", "tour-text");
    const back = button("btn btn-outline", "Retour", () => show(current - 1));
    const next = button("btn btn-primary", "", advance);

    function badgeItem({ label, to, file }) {
      return element("li", `tour-badge rank-${to}`, picture(`badge-${file}-${to}`), element("strong", "", unlocked ? Performance.getRankName(to) : "À débloquer"), element("span", "", label));
    }
    function showBadges() {
      const several = badges.length > 1;
      title.textContent = several ? "Tes premiers badges" : "Ton premier badge";
      screen.className = `tour-screen tour-reward${unlocked ? " is-unlocked" : ""}`;
      if (!badges.length) {
        screen.replaceChildren(element("div", "tour-badges is-locked", ...["badge-sbd-bronze", "badge-course-bronze", "badge-hyrox-coureur-bronze"].map(picture)));
        text.textContent = "Il t'attend\u00a0: enregistre un chrono de course, tes charges ou un temps HYROX dans Mes données pour le débloquer.";
      } else {
        screen.replaceChildren(element("ul", "tour-badge-list", ...badges.map(badgeItem)));
        if (unlocked) text.textContent = `Bravo ! ${several ? "Retrouve-les" : "Retrouve-le"} dans Progression. Touche un badge pour revoir son animation.`;
        else text.textContent = several ? `Tes performances t'en donnent déjà ${badges.length}. À toi de les débloquer.` : "Tes performances t'en donnent déjà un. À toi de le débloquer.";
      }
      next.textContent = unlocked ? "C'est parti" : several ? "Débloquer mes badges" : "Débloquer mon badge";
      // La liste gagnée est une information, pas un décor.
      screen.setAttribute("aria-hidden", String(!badges.length));
    }
    function show(index) {
      current = index;
      const last = index === count - 1;
      step.textContent = `Visite guidée · ${index + 1} sur ${count}`;
      [...track.children].forEach((part, position) => part.classList.toggle("is-done", position <= index));
      if (last) showBadges();
      else {
        const page = PAGES[index];
        title.textContent = page.name;
        text.textContent = page.text;
        screen.className = "tour-screen";
        screen.setAttribute("aria-hidden", "true");
        screen.replaceChildren(...page.draw());
        next.textContent = "Suivant";
      }
      back.hidden = index === 0;
      skip.textContent = last ? "Fermer" : "Passer la visite";
      title.focus({ preventScroll: true });
    }
    async function advance() {
      if (current < count - 1) return show(current + 1);
      if (unlocked) return dialog.close();
      next.disabled = true;
      for (const { system, label, to, image } of badges) await Show.play({ system, label, to, image });
      next.disabled = false;
      unlocked = true;
      show(current);
    }

    dialog.append(element("div", "tour-head", step, skip), track, element("div", "tour-body", screen, title, text), element("div", "tour-actions", back, next));
    const closed = open(dialog);
    show(0);
    return closed;
  }

  async function tour({ replay = false } = {}) {
    if (!replay && Log.acks()[SEEN]) return;
    await showTour();
    if (Log.acks()[SEEN]) return;
    try {
      Log.acknowledge(SEEN);
    } catch (error) {
      console.warn("Visite guidée non enregistrée : elle pourra se rejouer.", error);
    }
  }

  window.LuxaWelcome = Object.freeze({ tour });

  // ---- Ouverture ---------------------------------------------------------------
  try {
    if (sessionStorage.getItem(WELCOME_KEY)) {
      sessionStorage.removeItem(WELCOME_KEY);
      welcome();
    }
  } catch (error) {
    console.warn("Bienvenue indisponible.", error);
  }

  // Revoir la visite : membres seulement, une fois leurs données arrivées.
  if (/[?&]visite(=|&|$)/.test(window.location.search)) {
    let started = false;
    const start = () => {
      const state = account.getState();
      if (started || !state.user || state.syncing || (!state.completeness && !state.error)) return;
      started = true;
      tour({ replay: true }).then(() => window.location.assign("index.html"));
    };
    window.addEventListener("luxafit:accountchange", start);
    start();
  }
})();
