(() => {
  const hero = document.querySelector("main > .detail-page-hero");
  const program = document.querySelector("main > #programme");

  if (!hero || !program) {
    throw new Error(
      "La page de programme nécessite son hero et sa section programme.",
    );
  }

  hero.after(program);
})();
