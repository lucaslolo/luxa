(() => {
  const initializedTracks = new WeakSet();
  const mobileViewport = window.matchMedia("(max-width: 760px)");
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const carouselLabels = {
    "program-weeks": "Semaines du programme",
    "program-days": "Séances de la semaine",
    "program-infos": "Repères du programme",
    "coach-goals": "Mes objectifs",
    "progress-charts": "Mes courbes",
  };

  // Options lues sur la piste :
  //   data-mobile-carousel-start : index de l'élément affiché au départ
  //     (sinon, l'élément du milieu) ;
  //   data-mobile-carousel-chips : pastilles avec un texte court (attribut
  //     data-carousel-short de chaque élément) au lieu de points.
  // Sur chaque élément : data-carousel-label (nom lu par les lecteurs
  // d'écran) et data-carousel-done="true" (pastille marquée comme faite).
  const isFormField = (target) =>
    target instanceof HTMLElement &&
    (target.isContentEditable || ["INPUT", "SELECT", "TEXTAREA"].includes(target.tagName));

  function initializeCarousel(track) {
    if (initializedTracks.has(track)) return;

    const items = Array.from(track.children).filter(
      (child) => child instanceof HTMLElement,
    );
    if (items.length < 2) return;

    initializedTracks.add(track);
    const label =
      track.getAttribute("aria-label") ||
      carouselLabels[track.dataset.mobileCarousel] ||
      "Éléments du site";
    track.classList.add("mobile-carousel-track");
    // Une liste (échelle des rangs) garde son rôle natif : ses éléments
    // restent annoncés comme les éléments d'une liste.
    if (!["UL", "OL"].includes(track.tagName)) {
      track.setAttribute("role", "region");
      track.setAttribute("aria-roledescription", "carrousel");
    }
    track.setAttribute("aria-label", label);
    if (!track.hasAttribute("tabindex")) track.tabIndex = 0;

    const controls = document.createElement("div");
    controls.className = "mobile-carousel-controls";
    controls.setAttribute("role", "group");
    controls.setAttribute("aria-label", `Navigation : ${label}`);

    const previous = document.createElement("button");
    previous.className = "mobile-carousel-arrow";
    previous.type = "button";
    previous.setAttribute("aria-label", `Élément précédent : ${label}`);
    previous.textContent = "←";

    const chips = track.hasAttribute("data-mobile-carousel-chips");
    const dots = document.createElement("div");
    dots.className = `mobile-carousel-dots${chips ? " is-chips" : ""}`;
    dots.setAttribute("role", "group");
    dots.setAttribute("aria-label", "Choisir un élément");

    const next = document.createElement("button");
    next.className = "mobile-carousel-arrow";
    next.type = "button";
    next.setAttribute("aria-label", `Élément suivant : ${label}`);
    next.textContent = "→";

    const dotButtons = items.map((item, index) => {
      const dot = document.createElement("button");
      dot.className = `mobile-carousel-dot${chips ? " is-chip" : ""}`;
      dot.type = "button";
      const itemLabel = item.dataset.carouselLabel;
      const done = item.dataset.carouselDone === "true";
      if (chips) {
        dot.textContent = `${item.dataset.carouselShort || index + 1}${done ? " ✓" : ""}`;
        if (done) dot.classList.add("is-done");
      }
      dot.setAttribute(
        "aria-label",
        itemLabel
          ? `${itemLabel}${done ? " (validée)" : ""}`
          : `Afficher l'élément ${index + 1} sur ${items.length} : ${label}`,
      );
      dot.addEventListener("click", () => scrollTo(index));
      dots.append(dot);
      return dot;
    });

    controls.append(previous, dots, next);
    // Les pastilles se placent au-dessus : on voit le jour avant de lire.
    track.insertAdjacentElement(chips ? "beforebegin" : "afterend", controls);

    function currentIndex() {
      const center = track.getBoundingClientRect().left + track.clientWidth / 2;
      return items.reduce(
        (closestIndex, item, index) => {
          const itemCenter =
            item.getBoundingClientRect().left +
            item.getBoundingClientRect().width / 2;
          const distance = Math.abs(center - itemCenter);
          return distance < closestIndex.distance
            ? { index, distance }
            : closestIndex;
        },
        { index: 0, distance: Number.POSITIVE_INFINITY },
      ).index;
    }

    const startAttribute = Number.parseInt(track.dataset.mobileCarouselStart ?? "", 10);
    const startIndex = Number.isInteger(startAttribute)
      ? Math.max(0, Math.min(startAttribute, items.length - 1))
      : Math.floor(items.length / 2);

    function centerMiddleItem() {
      if (!mobileViewport.matches || !track.clientWidth) return;
      const item = items[startIndex];
      const trackCenter =
        track.getBoundingClientRect().left + track.clientWidth / 2;
      const itemCenter =
        item.getBoundingClientRect().left + item.getBoundingClientRect().width / 2;
      track.scrollLeft += itemCenter - trackCenter;
      updateControls();
    }

    function updateControls() {
      const activeIndex = currentIndex();
      dotButtons.forEach((dot, index) => {
        if (index === activeIndex) dot.setAttribute("aria-current", "true");
        else dot.removeAttribute("aria-current");
      });
      fitHeight();
      previous.disabled = activeIndex === 0;
      next.disabled = activeIndex === items.length - 1;
    }

    // Séances d'une semaine : la piste prend la hauteur du jour affiché, sinon
    // un jour court laisse un grand vide sous lui.
    const fits = track.dataset.mobileCarousel === "program-days";
    let fitFrame = 0;
    // À l'image suivante : changer la hauteur pendant un ResizeObserver déclenche
    // une erreur « ResizeObserver loop » sur Safari.
    function fitHeight() {
      if (!fits || fitFrame) return;
      fitFrame = window.requestAnimationFrame(() => {
        fitFrame = 0;
        const item = items[currentIndex()];
        const height = mobileViewport.matches && item.offsetHeight ? `${item.offsetHeight + 16}px` : "";
        if (track.style.height !== height) track.style.height = height;
      });
    }

    function scrollTo(index) {
      items[index].scrollIntoView({
        behavior: reducedMotion.matches ? "auto" : "smooth",
        block: "nearest",
        inline: "center",
      });
      updateControls();
    }

    let updateScheduled = false;
    track.addEventListener(
      "scroll",
      () => {
        if (updateScheduled) return;
        updateScheduled = true;
        window.requestAnimationFrame(() => {
          updateControls();
          updateScheduled = false;
        });
      },
      { passive: true },
    );
    track.addEventListener("keydown", (event) => {
      // Les flèches restent aux champs de saisie (formulaires de séance).
      if (!mobileViewport.matches || isFormField(event.target)) return;
      if (event.key === "ArrowRight") {
        event.preventDefault();
        scrollTo(Math.min(currentIndex() + 1, items.length - 1));
      } else if (event.key === "ArrowLeft") {
        event.preventDefault();
        scrollTo(Math.max(currentIndex() - 1, 0));
      }
    });
    previous.addEventListener("click", () =>
      scrollTo(Math.max(currentIndex() - 1, 0)),
    );
    next.addEventListener("click", () =>
      scrollTo(Math.min(currentIndex() + 1, items.length - 1)),
    );
    window.addEventListener("resize", updateControls);
    mobileViewport.addEventListener("change", () =>
      window.requestAnimationFrame(centerMiddleItem),
    );
    window.requestAnimationFrame(centerMiddleItem);
    updateControls();

    if (fits && "ResizeObserver" in window) {
      const sizes = new ResizeObserver(fitHeight);
      items.forEach((item) => sizes.observe(item));
    }

    // Piste masquée au départ (semaine non affichée) : on se place sur
    // l'élément de départ dès qu'elle devient visible.
    if ("ResizeObserver" in window) {
      let wasHidden = !track.clientWidth;
      new ResizeObserver(() => {
        const hidden = !track.clientWidth;
        if (wasHidden && !hidden) window.requestAnimationFrame(centerMiddleItem);
        wasHidden = hidden;
      }).observe(track);
    }
  }

  function initializeWithin(root) {
    if (root instanceof Element && root.matches("[data-mobile-carousel]")) {
      initializeCarousel(root);
    }
    if (root.querySelectorAll) {
      root
        .querySelectorAll("[data-mobile-carousel]")
        .forEach(initializeCarousel);
    }
  }

  initializeWithin(document);

  const observer = new MutationObserver((records) => {
    records.forEach((record) => {
      record.addedNodes.forEach((node) => {
        if (node instanceof Element) initializeWithin(node);
      });
    });
  });
  observer.observe(document.body, { childList: true, subtree: true });
})();
