// Accueil visiteur : la semaine type de chaque programme, l'une après l'autre.
// La barre qui se remplit sous le programme affiché (style.css, 7 secondes) sert
// d'horloge : quand elle est pleine, on passe au suivant. La mettre en pause
// suffit donc à tout arrêter. Sans animation (prefers-reduced-motion), les
// semaines ne changent que par les boutons.
(() => {
  const board = document.querySelector("[data-week-board]");
  if (!board) return;
  const controls = board.querySelector("[data-week-controls]");
  const buttons = [...controls.querySelectorAll("[data-week-show]")];
  const pause = controls.querySelector("[data-week-pause]");
  const weeks = [...board.querySelectorAll("[data-week]")];

  function show(name) {
    weeks.forEach((week) => week.classList.toggle("is-active", week.dataset.week === name));
    buttons.forEach((button) => button.setAttribute("aria-pressed", String(button.dataset.weekShow === name)));
  }

  function setPaused(paused) {
    board.classList.toggle("is-paused", paused);
    pause.setAttribute("aria-label", paused ? "Reprendre le défilement des semaines" : "Mettre en pause le défilement des semaines");
  }

  buttons.forEach((button, index) => {
    button.addEventListener("click", () => {
      show(button.dataset.weekShow);
      setPaused(true);
    });
    button.addEventListener("animationend", () => show(buttons[(index + 1) % buttons.length].dataset.weekShow));
  });
  pause.addEventListener("click", () => setPaused(!board.classList.contains("is-paused")));

  // Rien ne défile tant que la semaine n'est pas à l'écran.
  new IntersectionObserver(([entry]) => board.classList.toggle("is-offscreen", !entry.isIntersecting), { threshold: 0.4 }).observe(board);

  controls.hidden = false;
  board.classList.add("is-offscreen");
  show("musculation");
})();
