// Préférences alimentaires du Dashboard : allergies, intolérances et régime.
// Lit et écrit via LuxaNutrition ; aucune globale.
(() => {
  const form = document.querySelector("[data-nutrition-preferences]");
  const nutrition = window.LuxaNutrition;
  if (!form || !nutrition) return;

  const checks = form.querySelector("[data-allergen-checks]");
  const select = form.querySelector('select[name="diet"]');
  const status = form.querySelector("[data-nutrition-status]");

  for (const [key, label] of Object.entries(nutrition.ALLERGENS)) {
    const input = document.createElement("input");
    input.type = "checkbox";
    input.name = "allergens";
    input.value = key;
    const wrapper = document.createElement("label");
    wrapper.append(input, ` ${label}`);
    checks.append(wrapper);
  }
  for (const [key, label] of Object.entries(nutrition.DIETS)) {
    const option = document.createElement("option");
    option.value = key;
    option.textContent = label;
    select.append(option);
  }

  const fill = () => {
    const state = nutrition.load();
    for (const input of checks.querySelectorAll("input")) {
      input.checked = state.allergens.includes(input.value);
    }
    select.value = state.diet;
  };

  const say = (message, state = "success") => {
    status.textContent = message;
    status.dataset.state = message ? state : "";
  };

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const allergens = [...checks.querySelectorAll("input:checked")].map(
      (input) => input.value,
    );
    try {
      nutrition.savePreferences({ allergens, diet: select.value });
    } catch (error) {
      say(error.message, "error");
      return;
    }
    say("Préférences alimentaires enregistrées.");
  });

  const refill = () => fill();
  window.addEventListener("storage", refill);
  window.addEventListener("luxafit:nutritionchange", refill);
  fill();
})();
