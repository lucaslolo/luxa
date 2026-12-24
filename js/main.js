const loader = document.getElementById("loader");
const INTRO_KEY = "luxa-intro-seen";
let loaderHidden = false;
let loaderPlaying = false;
// Lance l'animation : quatre copies du logo (une par lettre, découpées par le
// CSS), puis tout l'écran en double, pour pouvoir le couper en deux.
const playLoader = () => {
  if (loaderPlaying) return;
  loaderPlaying = true;
  const logo = loader.querySelector(".loader-mark img");
  for (let letter = 0; letter < 4; letter += 1) {
    const copy = logo.cloneNode();
    copy.className = "loader-letter";
    logo.parentElement.append(copy);
  }
  const half = document.createElement("div");
  half.className = "loader-half";
  half.append(...loader.childNodes);
  const cut = document.createElement("div");
  cut.className = "loader-cut";
  const hint = document.createElement("p");
  hint.className = "loader-hint";
  hint.textContent = "Appuie pour le son";
  loader.append(half, half.cloneNode(true), cut, hint);
  loader.classList.add("is-playing");
};
// Son de l'entrée (assets/entree.mp3, fabriqué pour le site) : les lettres au
// début du fichier, la coupure de l'écran à 2,5 s. Il reste muet tant que le
// navigateur l'interdit (page jamais touchée).
const STRIKES = { from: 0, length: 2.4 };
const CUT = { from: 2.5, length: 2 };
let introSound = null;
const createIntroSound = () => {
  const context = new AudioContext();
  const buffer = fetch("assets/entree.mp3")
    .then((response) => response.arrayBuffer())
    .then((data) => context.decodeAudioData(data));
  buffer.catch(() => {});
  let turn = 0;
  return {
    context,
    play({ from, length }) {
      turn += 1;
      const current = turn;
      const asked = performance.now();
      Promise.all([buffer, context.resume()])
        .then(([sound]) => {
          // Fichier arrivé après le début : le son reste calé sur l'image.
          const late = (performance.now() - asked) / 1000;
          if (current !== turn || late >= length) return;
          const source = context.createBufferSource();
          const volume = context.createGain();
          volume.gain.value = 0.7;
          source.buffer = sound;
          source.connect(volume).connect(context.destination);
          source.start(0, from + late, length - late);
        })
        .catch(() => {});
    },
  };
};
const hideLoader = () => {
  if (loaderHidden || !loader) return;
  loaderHidden = true;
  playLoader();
  if (introSound) {
    const { context } = introSound;
    const audible = context.state === "running";
    if (audible) introSound.play(CUT);
    window.setTimeout(() => context.close(), audible ? CUT.length * 1000 : 0);
  }
  loader.classList.add("done");
  try {
    sessionStorage.setItem(INTRO_KEY, "1");
  } catch (error) {
    /* stockage indisponible : l'intro sera rejouée */
  }
};
if (document.documentElement.classList.contains("intro-seen")) {
  loaderHidden = true;
} else if (loader) {
  // Intro jouée une seule fois par session, sans attendre plus que nécessaire :
  // elle part dès que le logo est prêt (une seconde au plus) et la page
  // s'ouvre quand l'animation est finie et la page chargée.
  const reducedMotion = window.matchMedia(
    "(prefers-reduced-motion: reduce)",
  ).matches;
  const introDelay = reducedMotion ? 150 : 1450;
  const loaded = new Promise((resolve) => {
    if (document.readyState === "complete") resolve();
    else window.addEventListener("load", resolve, { once: true });
  });
  const logoReady = loader
    .querySelector(".loader-mark img")
    .decode()
    .catch(() => {});
  const oneSecond = new Promise((resolve) => window.setTimeout(resolve, 1000));
  // Un nouveau départ (toucher pour le son) annule les fins prévues avant lui.
  let start = 0;
  const hideAfter = (delay, ready = Promise.resolve(), allowed = () => true) => {
    const current = start;
    window.setTimeout(
      () => ready.then(() => current === start && allowed() && hideLoader()),
      delay,
    );
  };
  if (!reducedMotion && window.AudioContext) {
    introSound = createIntroSound();
    const { context } = introSound;
    const showHint = () =>
      loader.classList.toggle("is-muted", context.state !== "running");
    context.addEventListener("statechange", showHint);
    showHint();
  }
  Promise.race([logoReady, oneSecond]).then(() => {
    if (loaderHidden || start) return;
    playLoader();
    introSound?.play(STRIKES);
    // Son bloqué : un peu plus de temps pour lire l'invitation et toucher.
    hideAfter(introDelay, loaded, () => !loader.classList.contains("is-muted"));
    hideAfter(2200, loaded);
  });
  // Filet de sécurité si une ressource externe tarde à charger.
  hideAfter(2600);
  // Son bloqué : le premier toucher relance l'animation avec le son.
  // Sinon, un toucher passe l'animation.
  loader.addEventListener("click", () => {
    if (!introSound || start || introSound.context.state === "running") {
      hideLoader();
      return;
    }
    introSound.context
      .resume()
      .then(() => {
        if (loaderHidden) return;
        start += 1;
        playLoader();
        loader.classList.remove("is-playing");
        void loader.offsetWidth;
        loader.classList.add("is-playing");
        introSound.play(STRIKES);
        hideAfter(introDelay, loaded);
        hideAfter(2600);
      })
      .catch(hideLoader);
  });
}

const header = document.querySelector(".header");
const nav = document.querySelector(".nav");

// « Entraînement » : liste déroulante des programmes. Elle s'ouvre au survol de
// la souris, ou avec son bouton (clavier, écran tactile). Sur téléphone,
// la barre du bas mène à la page Entraînement, sans la liste.
const navGroup = document.querySelector(".nav-group");
const navGroupToggle = navGroup?.querySelector(".nav-group-toggle");
if (navGroup && navGroupToggle) {
  const setGroup = (open) => {
    navGroup.classList.toggle("is-open", open);
    navGroupToggle.setAttribute("aria-expanded", String(open));
  };
  let hovered = false;
  navGroup.addEventListener("pointerenter", (event) => {
    if (event.pointerType !== "mouse") return;
    hovered = true;
    setGroup(true);
  });
  navGroup.addEventListener("pointerleave", () => {
    if (!hovered) return;
    hovered = false;
    setGroup(false);
  });
  // Déjà ouverte par le survol : un clic ne la referme pas.
  navGroupToggle.addEventListener("click", () =>
    setGroup(hovered || !navGroup.classList.contains("is-open")),
  );
  navGroup.addEventListener("focusout", (event) => {
    if (!hovered && !navGroup.contains(event.relatedTarget)) setGroup(false);
  });
  document.addEventListener("click", (event) => {
    if (!navGroup.contains(event.target)) setGroup(false);
  });
  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || !navGroup.classList.contains("is-open")) return;
    if (navGroup.contains(document.activeElement)) navGroupToggle.focus();
    setGroup(false);
  });
}

// Page courante dans la navigation.
const currentPage = (
  window.location.pathname.split("/").pop() || "index.html"
).replace(/\.html$/, "");
// Les pages des programmes d'entraînement font partie de la rubrique Entraînement
// (menu visiteur) ; avec Nutrition et Mentalité, de « Mes programmes » (menu membre).
const TRAINING_PAGES = ["physique", "force", "course", "hyrox"];
const PROGRAM_PAGES = [...TRAINING_PAGES, "nutrition", "mentalite", "training"];
header?.querySelectorAll(".nav a").forEach((link) => {
  if (link.hasAttribute("aria-current")) return;
  const href = link.getAttribute("href") || "";
  if (href.startsWith("#") || href.includes("#")) return;
  const page = href.split("/").pop().replace(/\.html$/, "") || "index";
  if (page === (currentPage || "index")) link.setAttribute("aria-current", "page");
  else if (page === "training" && TRAINING_PAGES.includes(currentPage)) link.setAttribute("aria-current", "true");
  else if (page === "programmes" && PROGRAM_PAGES.includes(currentPage)) link.setAttribute("aria-current", "true");
});

// Section active sur la page d'accueil.
const sectionLinks = [...(nav?.querySelectorAll('a[href^="#"]') || [])];
if (sectionLinks.length && "IntersectionObserver" in window) {
  const linkFor = new Map();
  sectionLinks.forEach((link) => {
    const section = document.querySelector(link.getAttribute("href"));
    if (section) linkFor.set(section, link);
  });
  const observer = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        const link = linkFor.get(entry.target);
        if (!link) return;
        if (entry.isIntersecting) {
          sectionLinks.forEach((other) => other.removeAttribute("aria-current"));
          link.setAttribute("aria-current", "location");
        } else if (link.getAttribute("aria-current") === "location") {
          link.removeAttribute("aria-current");
        }
      });
    },
    { rootMargin: "-45% 0px -50% 0px" },
  );
  linkFor.forEach((_, section) => observer.observe(section));
}

// Rubriques de Mes données, Progression et Mon compte : une seule affichée à la fois, choisie par l'ancre de
// l'adresse (#saisie…), donc par un lien, un favori ou le bouton Retour. Une
// ancre placée dans une rubrique (#alimentation, #hyrox-performance…) ouvre
// cette rubrique. Le fondu de droite disparaît quand le dernier onglet est visible.
const subnav = document.querySelector(".dashboard-subnav");
// Badges et objectifs sont passés dans Progression : les anciens liens y mènent.
if (currentPage === "dashboard") {
  const followMoved = () => {
    if (["#badges", "#ameliorer"].includes(window.location.hash))
      window.location.replace(`historique.html${window.location.hash}`);
  };
  window.addEventListener("hashchange", followMoved);
  followMoved();
}
// Le questionnaire d'inscription (js/questionnaire.js) choisit lui-même ce qu'il affiche.
if (subnav && !document.documentElement.classList.contains("is-questionnaire")) {
  const tabs = [...subnav.querySelectorAll('a[href^="#"]')];
  const updateEnd = () =>
    subnav.classList.toggle(
      "is-at-end",
      subnav.scrollLeft + subnav.clientWidth >= subnav.scrollWidth - 4,
    );
  subnav.addEventListener("scroll", updateEnd, { passive: true });
  const center = (tab) => {
    const left = tab.offsetLeft - (subnav.clientWidth - tab.offsetWidth) / 2;
    subnav.scrollTo({ left: Math.max(0, left), behavior: "auto" });
  };
  // Changement de largeur, ou barre affichée après la connexion (Mon compte).
  new ResizeObserver(() => {
    const active = subnav.querySelector('[aria-current="true"]');
    if (active) center(active);
    updateEnd();
  }).observe(subnav);
  updateEnd();
  const panels = tabs
    .map((tab) => ({ tab, section: document.querySelector(tab.getAttribute("href")) }))
    .filter(({ section }) => section);
  const anchor = () => {
    const id = window.location.hash.slice(1);
    return id ? document.getElementById(id) : null;
  };
  const show = (active) => {
    panels.forEach(({ tab, section }) => {
      const isActive = section === active.section;
      section.classList.toggle("is-tab-hidden", !isActive);
      if (isActive) tab.setAttribute("aria-current", "true");
      else tab.removeAttribute("aria-current");
    });
    center(active.tab);
  };
  const openAnchor = (moved) => {
    const target = anchor();
    const active = panels.find(({ section }) => target && section.contains(target));
    // Une ancre hors des rubriques (#contenu) ne change pas celle affichée.
    if (!active) {
      if (!moved || !window.location.hash) show(panels[0]);
      return;
    }
    const focused = document.activeElement;
    show(active);
    target.querySelectorAll(":scope > details").forEach((details) => {
      details.open = true;
    });
    if (!moved) return;
    // Le navigateur n'a pas pu rejoindre l'ancre : elle était masquée.
    if (target !== active.section || subnav.getBoundingClientRect().top < 0 || active.section.getBoundingClientRect().top < 0) {
      target.scrollIntoView({ block: "start", behavior: "auto" });
    }
    // Lien suivi depuis une rubrique qui vient d'être masquée : le focus suit.
    if (focused?.closest(".is-tab-hidden")) {
      active.section.tabIndex = -1;
      active.section.focus({ preventScroll: true });
    }
  };
  window.addEventListener("hashchange", () => openAnchor(true));
  openAnchor(false);
}

// Ombre de l'en-tête au défilement.
if (header) {
  const onScroll = () =>
    header.classList.toggle("is-scrolled", window.scrollY > 8);
  window.addEventListener("scroll", onScroll, { passive: true });
  onScroll();
}

// Lien d'évitement : place le focus dans le contenu.
document.querySelector(".skip-link")?.addEventListener("click", (event) => {
  const target = document.querySelector(
    event.currentTarget.getAttribute("href"),
  );
  if (!target) return;
  target.setAttribute("tabindex", "-1");
  target.focus({ preventScroll: false });
});

document.querySelectorAll("[data-year]").forEach((element) => {
  element.textContent = String(new Date().getFullYear());
});

const parseRankTime = (value) => {
  const parts = value.split(":").map(Number);
  if (parts.some((part) => !Number.isFinite(part))) return NaN;
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  return NaN;
};

const formatHyroxTime = (seconds) => {
  const totalMinutes = Math.floor(seconds / 60);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = String(totalMinutes % 60).padStart(2, "0");
  // Sous une heure, comme dans performance.js : « 57:00 ».
  if (hours === 0) return `${minutes}:${String(seconds % 60).padStart(2, "0")}`;
  return `${hours}H${minutes}`;
};

const updateRankProgress = (
  item,
  percentage,
  targetLabel,
  ariaLabel,
  ariaValueText,
  targetValue,
) => {
  const track = item.querySelector("[data-rank-progress]");
  const fill = item.querySelector("[data-rank-fill]");
  if (!track || !fill) return;

  const value = Math.max(0, Math.min(100, Math.round(percentage)));
  track.setAttribute("aria-valuenow", String(value));
  track.setAttribute("aria-valuetext", ariaValueText);
  track.setAttribute("aria-label", ariaLabel);
  fill.style.setProperty("--progress", `${value}%`);

  const targetLabelElement = item.querySelector("[data-rank-target-label]");
  const percentageElement = item.querySelector("[data-rank-percent]");
  const targetValueElement = item.querySelector("[data-rank-target-value]");
  if (targetLabelElement) targetLabelElement.textContent = targetLabel;
  if (percentageElement) percentageElement.textContent = `${value}%`;
  if (targetValueElement && targetValue !== undefined)
    targetValueElement.textContent = targetValue;
};

document.querySelectorAll("[data-rank-system]").forEach((card) => {
  const select = card.querySelector("[data-rank-select]");
  if (!(select instanceof HTMLSelectElement)) return;

  const update = () => {
    const option = select.selectedOptions[0];
    if (!option) return;
    const rank = option.textContent.trim();
    const system = card.dataset.rankSystem;

    if (system === "hyrox") {
      const item = card.querySelector(".progress-item");
      if (!item) return;
      const currentSeconds = Number(card.dataset.currentSeconds);
      const startSeconds = Number(card.dataset.startSeconds);
      const targetSeconds = option.dataset.targetTime
        ? parseRankTime(option.dataset.targetTime)
        : NaN;
      const targetOrder = Number(option.dataset.rankOrder);
      const currentOrder = Number(card.dataset.currentRankOrder);
      const currentTimeLabel =
        card
          .querySelector('[data-performance-current="hyrox"]')
          ?.textContent.trim() || formatHyroxTime(currentSeconds);
      if (!Number.isFinite(currentSeconds) || !Number.isFinite(startSeconds))
        return;

      const alreadyReached =
        targetOrder <= currentOrder ||
        (Number.isFinite(targetSeconds) && currentSeconds <= targetSeconds);
      const percentage =
        alreadyReached || !Number.isFinite(targetSeconds)
          ? 100
          : ((startSeconds - currentSeconds) / (startSeconds - targetSeconds)) *
            100;
      const targetTime = Number.isFinite(targetSeconds)
        ? formatHyroxTime(targetSeconds)
        : "";
      const targetLabel = alreadyReached
        ? `Rang ${rank} déjà atteint`
        : `Départ 2H · Cible ${rank} : ${targetTime}`;
      const heading = item.querySelector("[data-rank-heading]");
      if (heading) heading.textContent = `Progression vers ${rank}`;
      updateRankProgress(
        item,
        percentage,
        targetLabel,
        `Progression HYROX vers le rang ${rank}`,
        `Chrono actuel ${currentTimeLabel}, cible ${targetTime || "course terminée"}, ${Math.round(percentage)} pour cent vers ${rank}`,
      );
      return;
    }

    card
      .querySelectorAll(".progress-item[data-rank-metric]")
      .forEach((item) => {
        const metric = item.dataset.rankMetric;
        const metricLabel =
          item.querySelector(".progress-heading > span")?.textContent.trim() ||
          metric;

        if (system === "strength") {
          const current = Number(item.dataset.currentValue);
          const target = Number(option.dataset[metric]);
          if (
            !Number.isFinite(current) ||
            !Number.isFinite(target) ||
            target <= 0
          )
            return;
          const percentage = (current / target) * 100;
          const kg = (value) => value.toLocaleString("fr-FR", { maximumFractionDigits: 1 });
          updateRankProgress(
            item,
            percentage,
            `Rang ${rank} · ${kg(target)} kg`,
            `${metricLabel} : ${kg(current)} sur ${kg(target)} kg, rang ${rank}`,
            `${kg(current)} kg sur ${kg(target)} kg vers ${rank}, ${Math.round(percentage)} pour cent`,
            kg(target),
          );
          return;
        }

        if (system === "running") {
          const currentSeconds = parseRankTime(item.dataset.currentTime);
          const targetTime = option.dataset[metric];
          const targetLabel = option.dataset[`${metric}Label`] || targetTime;
          const targetSeconds = targetTime ? parseRankTime(targetTime) : NaN;
          if (
            !Number.isFinite(currentSeconds) ||
            !Number.isFinite(targetSeconds) ||
            targetSeconds <= 0
          )
            return;
          const percentage = (targetSeconds / currentSeconds) * 100;
          updateRankProgress(
            item,
            percentage,
            `Rang ${rank} · ${targetLabel}`,
            `${metricLabel} : seuil ${targetLabel} pour le rang ${rank}`,
            `Indice de progression de ${Math.round(percentage)} pour cent vers le rang ${rank}`,
            targetLabel,
          );
        }
      });
  };

  select.addEventListener("change", update);
  update();
});

// Bouton « Imprimer mon programme » au-dessus de chaque programme généré.
(() => {
  const containers = document.querySelectorAll(
    "#sbd-program-results, #running-program-results, #hyrox-program-results, [data-physique-program]",
  );
  containers.forEach((container) => {
    const bar = document.createElement("div");
    bar.className = "program-print-bar";
    const button = document.createElement("button");
    button.type = "button";
    button.className = "btn btn-outline program-print-button";
    button.textContent = "Imprimer ou enregistrer en PDF ↓";
    button.addEventListener("click", () => {
      document.body.classList.add("is-printing-program");
      container.classList.add("is-print-target");
      window.print();
    });
    bar.append(button);
    container.before(bar);

    const sync = () => {
      bar.hidden = container.hidden || !container.children.length;
    };
    new MutationObserver(sync).observe(container, {
      attributes: true,
      attributeFilter: ["hidden"],
      childList: true,
    });
    sync();
  });

  window.addEventListener("afterprint", () => {
    document.body.classList.remove("is-printing-program");
    document
      .querySelectorAll(".is-print-target")
      .forEach((element) => element.classList.remove("is-print-target"));
  });
})();

// Apparition douce des blocs au défilement (désactivée si l'utilisateur
// préfère réduire les animations ou si le navigateur ne la gère pas).
(() => {
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (reduced || !("IntersectionObserver" in window)) return;

  const selectors = [
    ".section-heading",
    ".socials-heading",
    ".program-steps li",
    ".program-card",
    ".program-cta",
    ".pillar-card",
    ".journey-card",
    ".social-card",
    ".lesson-card",
    ".detail-columns > *",
    ".text-panel > .eyebrow",
    ".text-panel > h2",
    ".text-panel > .detail-body",
    ".detail-cta",
    ".dashboard-section .section-heading",
    ".training-card",
  ];
  const elements = [...document.querySelectorAll(selectors.join(","))].filter(
    (element) => !element.closest(".hero, .hero-home, .detail-page-hero, [hidden]"),
  );
  if (!elements.length) return;

  // Léger décalage entre les éléments frères (cartes d'une même grille).
  elements.forEach((element) => {
    const siblings = [...element.parentElement.children].filter((child) => elements.includes(child));
    const index = siblings.indexOf(element);
    element.dataset.reveal = "";
    if (index > 0) element.style.setProperty("--reveal-delay", `${Math.min(index, 4) * 80}ms`);
  });

  const observer = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        entry.target.classList.add("is-visible");
        observer.unobserve(entry.target);
      });
    },
    { rootMargin: "0px 0px -8% 0px", threshold: 0.08 },
  );
  elements.forEach((element) => observer.observe(element));
  document.documentElement.classList.add("reveal-ready");

  // Impression : tout afficher immédiatement.
  window.addEventListener("beforeprint", () =>
    elements.forEach((element) => element.classList.add("is-visible")),
  );
})();

// Menu du compte dans l'en-tête, pour un membre connecté : « Mon compte » et
// « Se déconnecter », sur toutes les pages. Un visiteur garde le simple lien
// « Connexion » (js/account.js en tient le texte à jour).
(() => {
  const account = window.LuxaAccount;
  const link = document.querySelector(".header-account [data-account-link]");
  if (!account || !link) return;
  const el = (tag, className, text) => {
    const node = document.createElement(tag);
    node.className = className;
    if (text) node.textContent = text;
    return node;
  };
  const menu = el("div", "account-menu");
  menu.id = "account-menu";
  menu.hidden = true;
  const page = el("a", "account-menu-item", "Mon compte");
  page.href = link.getAttribute("href");
  if (link.getAttribute("aria-current")) page.setAttribute("aria-current", "page");
  const signOut = el("button", "account-menu-item", "Se déconnecter");
  signOut.type = "button";
  const status = el("p", "account-menu-status");
  status.setAttribute("role", "status");
  menu.append(page, signOut, el("p", "account-menu-hint", "Tes données quittent cet appareil et restent dans ton compte."), status);
  link.after(menu);

  const toggle = (open) => {
    menu.hidden = !open;
    link.setAttribute("aria-expanded", String(open));
    if (!open) status.textContent = "";
  };
  const update = () => {
    if (account.getState().user) {
      link.setAttribute("aria-controls", menu.id);
      if (!link.hasAttribute("aria-expanded")) link.setAttribute("aria-expanded", "false");
    } else {
      toggle(false);
      link.removeAttribute("aria-expanded");
      link.removeAttribute("aria-controls");
    }
  };
  window.addEventListener("luxafit:accountchange", update);
  update();

  link.addEventListener("click", (event) => {
    // Clic avec une touche (nouvel onglet) : le lien garde son rôle.
    if (!account.getState().user || event.metaKey || event.ctrlKey || event.shiftKey) return;
    event.preventDefault();
    toggle(menu.hidden);
  });
  document.addEventListener("click", (event) => {
    if (!menu.hidden && !event.target.closest(".header-account")) toggle(false);
  });
  link.parentElement.addEventListener("focusout", (event) => {
    if (event.relatedTarget && !link.parentElement.contains(event.relatedTarget)) toggle(false);
  });
  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || menu.hidden) return;
    toggle(false);
    link.focus();
  });

  signOut.addEventListener("click", async () => {
    signOut.disabled = true;
    status.textContent = "Déconnexion…";
    try {
      try {
        await account.signOut();
      } catch (error) {
        // Des données manquent au compte : la déconnexion les effacerait.
        if (!error.unsynced) throw error;
        if (!window.confirm(`Pas encore enregistré dans ton compte : ${error.unsynced.join(", ")}. Si tu te déconnectes maintenant, ces modifications seront perdues. Te déconnecter quand même ?`)) {
          status.textContent = "Déconnexion annulée : vérifie ta connexion internet, puis réessaie.";
          return;
        }
        await account.signOut({ force: true });
      }
      link.focus();
    } catch (error) {
      console.warn("Déconnexion impossible.", error);
      status.textContent = "Déconnexion impossible : vérifie ta connexion internet, puis réessaie.";
    } finally {
      signOut.disabled = false;
    }
  });
})();
