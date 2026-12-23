// Accueil visiteur : la photo des débuts, puis celle d'aujourd'hui, dévoilée une
// seule fois par une ligne lime quand la figure arrive à l'écran. Les boutons
// « Avant » et « Après » rejouent ensuite ce passage, dans les deux sens. Sans
// animation (prefers-reduced-motion), la photo d'aujourd'hui est montrée tout
// de suite.
(() => {
  const figure = document.querySelector("[data-before-after]");
  if (!figure) return;
  const photos = [...figure.querySelectorAll("[data-photo]")];
  const line = figure.querySelector("[data-before-after-line]");
  const label = figure.querySelector("[data-before-after-label]");
  const controls = figure.querySelector("[data-before-after-controls]");
  const buttons = [...controls.querySelectorAll("[data-show]")];
  const HOLD = 1800;
  const START = "debuts";
  const NOW = "aujourdhui";
  const still = window.matchMedia("(prefers-reduced-motion: reduce)");
  let current = photos.find((photo) => !photo.hidden);
  let request = 0;

  function settle() {
    photos.forEach((photo) => {
      photo.getAnimations().forEach((animation) => animation.cancel());
      photo.hidden = photo !== current;
      photo.style.zIndex = "";
    });
    line.getAnimations().forEach((animation) => animation.cancel());
    line.hidden = true;
  }

  async function show(name, { animate = !still.matches } = {}) {
    const next = photos.find((photo) => photo.dataset.photo === name);
    const turn = ++request;
    buttons.forEach((button) => button.setAttribute("aria-pressed", String(button.dataset.show === name)));
    settle();
    if (next === current) return;
    next.style.zIndex = "-1";
    next.hidden = false;
    // Photo absente ou illisible : on la montre quand même, avec son texte.
    await next.decode().catch(() => {});
    if (turn !== request) return;
    current = next;
    label.textContent = name === START ? "Mes débuts" : "Aujourd'hui";
    if (!animate) return settle();
    next.style.zIndex = "1";
    line.hidden = false;
    const timing = { duration: 1300, easing: "cubic-bezier(0.65, 0, 0.35, 1)" };
    // Vers « Après », la ligne va de gauche à droite ; vers « Avant », elle revient.
    const back = name === START;
    line.animate([{ left: back ? "100%" : "-4px" }, { left: back ? "-4px" : "100%" }], timing);
    const hidden = back ? "inset(0 0 0 100%)" : "inset(0 100% 0 0)";
    const reveal = next.animate([{ clipPath: hidden }, { clipPath: "inset(0 0 0 0)" }], timing);
    reveal.onfinish = () => {
      if (turn === request) settle();
    };
  }

  let timer = 0;
  const observer = new IntersectionObserver(
    ([entry]) => {
      if (!entry.isIntersecting) return;
      observer.disconnect();
      // L'intro du site couvre la page à la première visite.
      const intro = document.documentElement.classList.contains("intro-seen") ? 0 : 1200;
      timer = window.setTimeout(() => show(NOW), HOLD + intro);
    },
    { threshold: 0.5 },
  );

  buttons.forEach((button) =>
    button.addEventListener("click", () => {
      observer.disconnect();
      window.clearTimeout(timer);
      show(button.dataset.show);
    }),
  );
  controls.hidden = false;
  if (still.matches) return;
  show(START, { animate: false });
  observer.observe(figure);
})();
