// Calculs d'entraînement partagés.
// VDOT et allures selon les formules de Jack Daniels (Daniels' Running Formula) :
// le VDOT estime la VO2max « utile » à partir d'un chrono, puis chaque allure
// d'entraînement correspond à un pourcentage de ce VDOT.
(() => {
  // Coût en oxygène (ml/kg/min) à une vitesse donnée en m/min.
  const oxygenCost = (velocity) => -4.6 + 0.182258 * velocity + 0.000104 * velocity * velocity;

  // Fraction de la VO2max soutenable pendant une durée en minutes.
  const sustainableFraction = (minutes) =>
    0.8 + 0.1894393 * Math.exp(-0.012778 * minutes) + 0.2989558 * Math.exp(-0.1932605 * minutes);

  function vdot(distanceMeters, seconds) {
    const minutes = seconds / 60;
    return oxygenCost(distanceMeters / minutes) / sustainableFraction(minutes);
  }

  // Vitesse (m/min) correspondant à une consommation d'oxygène donnée.
  function velocityFor(vo2) {
    const a = 0.000104;
    const b = 0.182258;
    const c = -4.6 - vo2;
    return (-b + Math.sqrt(b * b - 4 * a * c)) / (2 * a);
  }

  // Allure en secondes par kilomètre pour une fraction du VDOT.
  const paceAt = (value, fraction) => 60000 / velocityFor(value * fraction);

  // Allures d'entraînement de Daniels (secondes par km).
  function paces(value) {
    const interval = paceAt(value, 0.975);
    return {
      easyFast: paceAt(value, 0.7),
      easySlow: paceAt(value, 0.62),
      marathon: paceAt(value, 0.8),
      threshold: paceAt(value, 0.88),
      interval,
      // Répétitions : environ 6 s par 400 m plus vite que l'allure I.
      repetition: interval - 15,
    };
  }

  // Temps prédit sur une distance pour un VDOT donné (recherche par dichotomie).
  function predict(value, distanceMeters) {
    let low = distanceMeters / 10; // 10 m/s : borne rapide
    let high = distanceMeters * 1.2; // 1,2 s/m : borne lente
    for (let i = 0; i < 60; i += 1) {
      const middle = (low + high) / 2;
      if (vdot(distanceMeters, middle) > value) low = middle;
      else high = middle;
    }
    return (low + high) / 2;
  }

  window.LuxaTrainingScience = Object.freeze({ vdot, paces, paceAt, predict });
})();
