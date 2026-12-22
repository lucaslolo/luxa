// Passage au rang supérieur.
//
// 1. window.LuxaRankLevelUp.celebrate(badge, { label }) : anime un badge de
//    rang (.rank-logo) qui vient de changer. Utilisé par performance.js quand
//    un membre enregistre une performance qui le fait monter de rang.
// 2. Démo des visiteurs (accueil) : quand une carte de rang ([data-rank-system])
//    apparaît, les barres se remplissent rang après rang et le badge monte
//    jusqu'au rang de l'auteur, puis la carte revient à son état normal.
//    Un membre connecté ne voit pas cette démo : seulement ses vrais passages.
//    Sans animation (prefers-reduced-motion), la carte reste telle quelle.
(() => {
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const RANK_KEYS = ["bronze", "argent", "or", "elite", "champion", "chad", "ultime"];
  const RANK_CLASSES = RANK_KEYS.map((key) => `rank-${key}`);
  const FILL_MS = 900;
  const PAUSE_MS = 1250;

  const wait = (ms) => new Promise((resolve) => window.setTimeout(resolve, ms));

  function celebrate(badge, options = {}) {
    if (!(badge instanceof HTMLElement)) return;
    badge.classList.remove("is-leveling-up");
    // Relance l'animation si le badge vient déjà d'en jouer une.
    void badge.offsetWidth;
    badge.classList.add("is-leveling-up");
    window.setTimeout(() => badge.classList.remove("is-leveling-up"), 1600);

    const host = badge.parentElement;
    if (!host) return;
    host.querySelector(".rank-levelup-chip")?.remove();
    const chip = document.createElement("span");
    chip.className = "rank-levelup-chip";
    chip.setAttribute("aria-hidden", "true");
    chip.textContent = options.label ? `Niveau supérieur · ${options.label}` : "Niveau supérieur";
    host.classList.add("has-levelup-chip");
    host.append(chip);
    window.setTimeout(() => {
      chip.remove();
      if (!host.querySelector(".rank-levelup-chip")) host.classList.remove("has-levelup-chip");
    }, 1700);
  }

  window.LuxaRankLevelUp = Object.freeze({ celebrate });

  // ---- Démo des visiteurs ------------------------------------------------------
  const cards = Array.from(document.querySelectorAll("[data-rank-system]"));
  if (!cards.length || !("IntersectionObserver" in window)) return;

  // Attend de savoir si quelqu'un est connecté (session en cours de lecture).
  function whenAccountKnown(callback) {
    const account = window.LuxaAccount;
    const known = (state) => !state || !state.configured || state.ready;
    const state = account ? account.getState() : null;
    if (known(state)) {
      callback(state);
      return;
    }
    const onChange = (event) => {
      if (!known(event.detail)) return;
      window.removeEventListener("luxafit:accountchange", onChange);
      callback(event.detail);
    };
    window.addEventListener("luxafit:accountchange", onChange);
  }

  function setBadge(badge, key, name) {
    badge.classList.remove(...RANK_CLASSES, "rank-unranked");
    badge.classList.add(key ? `rank-${key}` : "rank-unranked");
    const nameElement = badge.querySelector(".rank-logo-name");
    if (nameElement) nameElement.textContent = name;
  }

  // Remet les barres à zéro sans transition, pour qu'elles se remplissent ensuite.
  function emptyBars(card) {
    card.querySelectorAll("[data-rank-fill]").forEach((fill) => {
      fill.style.transition = "none";
      fill.style.setProperty("--progress", "0%");
    });
    void card.offsetWidth;
    card.querySelectorAll("[data-rank-fill]").forEach((fill) => {
      fill.style.transition = "";
    });
  }

  // Le pourcentage affiché monte avec la barre.
  function countPercents(card) {
    card.querySelectorAll("[data-rank-percent]").forEach((element) => {
      const target = Number.parseInt(element.textContent, 10);
      if (!Number.isFinite(target)) return;
      const start = performance.now();
      const step = (now) => {
        const progress = Math.min(1, (now - start) / FILL_MS);
        const eased = 1 - (1 - progress) ** 3;
        element.textContent = `${Math.round(target * eased)}%`;
        if (progress < 1) window.requestAnimationFrame(step);
      };
      element.textContent = "0%";
      window.requestAnimationFrame(step);
    });
  }

  async function playDemo(card) {
    const select = card.querySelector("[data-rank-select]");
    const badge = card.querySelector("[data-performance-rank-badge]");
    if (!(select instanceof HTMLSelectElement) || !badge) return;
    const authorKey = RANK_KEYS.find((key) => badge.classList.contains(`rank-${key}`));
    const authorName = badge.querySelector(".rank-logo-name")?.textContent.trim() || "";
    const options = Array.from(select.options);
    const reached = options.findIndex((option) => option.value === authorKey);
    if (reached < 0) return;
    const finalValue = select.value;

    // La démo s'arrête dès que le visiteur prend la main sur la carte.
    let cancelled = false;
    const cancel = () => {
      cancelled = true;
    };
    card.addEventListener("pointerdown", cancel, { once: true });
    select.addEventListener("focus", cancel, { once: true });

    const showStep = (value) => {
      emptyBars(card);
      select.value = value;
      select.dispatchEvent(new Event("change"));
      countPercents(card);
    };

    card.classList.add("is-rank-demo");
    setBadge(badge, null, "Départ");
    for (let index = 0; index <= reached && !cancelled; index += 1) {
      showStep(options[index].value);
      await wait(FILL_MS + 150);
      if (cancelled) break;
      const name = options[index].textContent.trim();
      setBadge(badge, options[index].value, name);
      celebrate(badge, { label: name });
      await wait(PAUSE_MS);
    }

    // Retour à l'état normal : rang de l'auteur, cible d'origine.
    setBadge(badge, authorKey, authorName);
    if (!cancelled) showStep(finalValue);
    card.classList.remove("is-rank-demo");
  }

  whenAccountKnown((state) => {
    if ((state && state.user) || reducedMotion.matches) return;
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          observer.unobserve(entry.target);
          playDemo(entry.target);
        });
      },
      { threshold: 0.55 },
    );
    cards.forEach((card) => observer.observe(card));
  });
})();
