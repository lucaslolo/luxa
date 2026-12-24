// Profil de l'athlète : informations personnelles saisies dans le Dashboard
// et utilisées par les générateurs de programmes pour adapter les séances.
(() => {
  const STORAGE_KEY = "luxa-fit-profile-v1";

  const OPTIONS = {
    sex: { homme: "Homme", femme: "Femme", autre: "Non précisé" },
    goal: {
      muscle: "Prendre du muscle",
      "perte-gras": "Perdre du gras",
      force: "Gagner en force",
      performance: "Augmenter mes performances",
      forme: "Remise en forme",
      sante: "Santé et mobilité",
    },
    experience: {
      debutant: "Débutant (moins d'un an)",
      intermediaire: "Intermédiaire (1 à 3 ans)",
      avance: "Avancé (plus de 3 ans)",
    },
    equipment: {
      salle: "Salle de sport complète",
      halteres: "Haltères et banc",
      maison: "Poids du corps et élastiques",
    },
    priority: {
      aucun: "Aucun, programme équilibré",
      pectoraux: "Pectoraux",
      dos: "Dos",
      epaules: "Épaules",
      bras: "Bras (biceps et triceps)",
      quadriceps: "Quadriceps",
      "fessiers-ischios": "Fessiers et ischio-jambiers",
      abdos: "Abdominaux et gainage",
      mollets: "Mollets",
    },
    limitations: {
      genoux: "Genoux",
      lombaires: "Bas du dos",
      epaules: "Épaules",
      "coudes-poignets": "Coudes ou poignets",
      hanches: "Hanches",
      achille: "Tendon d'Achille",
      cardio: "Problème cardiaque ou tension",
    },
  };

  const DEFAULTS = {
    sex: "autre",
    age: 30,
    weight: 75,
    height: 175,
    goal: "muscle",
    experience: "debutant",
    days: 3,
    duration: 60,
    equipment: "salle",
    priority: "aucun",
    limitations: [],
  };

  const DAYS = [2, 3, 4, 5, 6];
  const DURATIONS = [30, 45, 60, 75, 90];

  function isOption(group, value) {
    return Object.prototype.hasOwnProperty.call(OPTIONS[group], value);
  }

  function inRange(value, min, max) {
    return Number.isFinite(value) && value >= min && value <= max;
  }

  // ---- Date de naissance (jour local, AAAA-MM-JJ) ---------------------------
  const MIN_AGE = 14;
  const MAX_AGE = 99;
  const isoDay = (date) =>
    `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;

  // Âge aujourd'hui, en années révolues ; NaN si la date n'existe pas.
  function ageFrom(birthDate) {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(birthDate));
    if (!match) return NaN;
    const [year, month, day] = match.slice(1).map(Number);
    if (isoDay(new Date(year, month - 1, day)) !== birthDate) return NaN;
    const now = new Date();
    const passed = now.getMonth() + 1 > month || (now.getMonth() + 1 === month && now.getDate() >= day);
    return now.getFullYear() - year - (passed ? 0 : 1);
  }

  // Retourne un profil propre, ou null si une valeur est invalide.
  // L'âge vient de la date de naissance ; un profil d'avant cette question n'a
  // qu'un âge (sans birthDate), gardé tel quel jusqu'à ce qu'il soit complété.
  function normalize(value) {
    if (!value || typeof value !== "object") return null;
    const profile = {
      sex: value.sex,
      ...(value.birthDate ? { birthDate: value.birthDate } : {}),
      age: value.birthDate ? ageFrom(value.birthDate) : Number(value.age),
      weight: Number(value.weight),
      height: Number(value.height),
      goal: value.goal,
      experience: value.experience,
      days: Number(value.days),
      duration: Number(value.duration),
      equipment: value.equipment,
      priority: value.priority || "aucun",
      limitations: Array.isArray(value.limitations) ? value.limitations : [],
    };
    if (
      !isOption("sex", profile.sex) ||
      !Number.isInteger(profile.age) ||
      !inRange(profile.age, MIN_AGE, MAX_AGE) ||
      !inRange(profile.weight, 30, 300) ||
      !inRange(profile.height, 120, 230) ||
      !isOption("goal", profile.goal) ||
      !isOption("experience", profile.experience) ||
      !DAYS.includes(profile.days) ||
      !DURATIONS.includes(profile.duration) ||
      !isOption("equipment", profile.equipment) ||
      !isOption("priority", profile.priority) ||
      !profile.limitations.every((item) => isOption("limitations", item))
    ) {
      return null;
    }
    profile.limitations = [...new Set(profile.limitations)];
    return profile;
  }

  function load() {
    let serialized;
    try {
      serialized = localStorage.getItem(STORAGE_KEY);
    } catch (error) {
      console.error("Profil inaccessible dans ce navigateur.", error);
      return { profile: { ...DEFAULTS }, saved: false, error: true };
    }
    if (serialized === null) {
      return { profile: { ...DEFAULTS }, saved: false, error: false };
    }
    try {
      const profile = normalize(JSON.parse(serialized));
      if (profile) return { profile, saved: true, error: false };
    } catch (error) {
      console.error("Profil enregistré illisible.", error);
    }
    return { profile: { ...DEFAULTS }, saved: false, error: true };
  }

  // Homme ou femme : le choix ne se change plus. Le propriétaire du site le corrige
  // dans la base, à la demande du membre (20261225000000_sex_lock.sql).
  const isSexFixed = (profile) => profile?.sex === "homme" || profile?.sex === "femme";

  // Liste des catégories HYROX : celle de l'autre sexe ne se choisit pas, sauf si
  // elle est déjà enregistrée. Renvoie la catégorie du profil, ou null.
  function limitCategories(select) {
    const { profile, saved } = load();
    const own = { homme: "men", femme: "women" }[saved ? profile.sex : ""] ?? null;
    [...select.options].forEach((option) => {
      option.disabled = Boolean(own) && ![own, "mixed", select.value].includes(option.value);
    });
    return own;
  }

  function save(profile) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(profile));
    window.dispatchEvent(
      new CustomEvent("luxafit:profilechange", { detail: { ...profile } }),
    );
  }

  function bmi(profile) {
    const meters = profile.height / 100;
    return profile.weight / (meters * meters);
  }

  function bmiLabel(value) {
    if (value < 18.5) return "insuffisance pondérale";
    if (value < 25) return "corpulence normale";
    if (value < 30) return "surpoids";
    if (value < 35) return "obésité modérée";
    return "obésité importante";
  }

  // Indicateurs dérivés utilisés par tous les générateurs.
  function flags(profile) {
    const bmiValue = bmi(profile);
    const has = (item) => profile.limitations.includes(item);
    return {
      bmi: bmiValue,
      senior: profile.age >= 60,
      masters: profile.age >= 45 && profile.age < 60,
      junior: profile.age < 18,
      heavy: bmiValue >= 30,
      cardio: has("cardio"),
      knees: has("genoux"),
      lowerBack: has("lombaires"),
      shoulders: has("epaules"),
      elbows: has("coudes-poignets"),
      hips: has("hanches"),
      achilles: has("achille"),
      // Pas d'efforts maximaux ni de très faibles répétitions.
      conservative:
        profile.age >= 60 || profile.age < 18 || has("cardio") || bmiValue >= 35,
      // Pas de sauts ni de course à fort impact.
      lowImpact: has("genoux") || has("hanches") || has("achille") || bmiValue >= 30 || profile.age >= 60,
      medicalCheck: profile.age >= 65 || has("cardio") || bmiValue >= 35,
    };
  }

  // Liste lisible des adaptations qui découlent du profil.
  function adaptations(profile) {
    const f = flags(profile);
    const list = [];
    if (f.senior)
      list.push(
        "60 ans et plus : pas de squat ni de soulevé de terre à la barre, travail d'équilibre ajouté, 3 répétitions en réserve minimum.",
      );
    else if (f.masters)
      list.push(
        "45 à 59 ans : échauffement allongé et variantes guidées privilégiées sur les mouvements lourds.",
      );
    if (f.junior)
      list.push(
        "Moins de 18 ans : pas de charges maximales, priorité à la technique.",
      );
    if (f.knees)
      list.push(
        "Genoux : pas de squat profond, de fentes ni de sauts ; presse à amplitude contrôlée et chaîne postérieure renforcée.",
      );
    if (f.lowerBack)
      list.push(
        "Bas du dos : pas de charge sur la colonne (squat barre, soulevé de terre, rowing barre) ; rowing appuyé, hip thrust et gainage anti-rotation.",
      );
    if (f.shoulders)
      list.push(
        "Épaules : pas de développé militaire, de dips ni de développé couché barre ; prises neutres et travail des rotateurs.",
      );
    if (f.elbows)
      list.push(
        "Coudes ou poignets : prises neutres, pas de barre au front ni de pompes à plat.",
      );
    if (f.hips)
      list.push(
        "Hanches : amplitude contrôlée sur les flexions de jambes, travail des fessiers en pont.",
      );
    if (f.achilles)
      list.push(
        "Tendon d'Achille : pas de sauts ajoutés ni de fractionné dans le cardio de Musculation, kilomètres augmentés plus lentement ; fais tes mollets lentement, sans descendre le talon plus bas que la marche.",
      );
    if (f.heavy)
      list.push(
        `IMC de ${f.bmi.toFixed(1).replace(".", ",")} : cardio à faible impact (vélo, rameur, marche inclinée), sans sauts.`,
      );
    if (f.cardio)
      list.push(
        "Problème cardiaque ou tension : intensité modérée, pas de blocage respiratoire ni d'effort maximal.",
      );
    if (profile.priority !== "aucun")
      list.push(
        `Priorité ${OPTIONS.priority[profile.priority].toLowerCase()} : un exercice et des séries en plus, au moins deux fois par semaine.`,
      );
    return list;
  }

  function medicalWarning(profile) {
    const f = flags(profile);
    if (!f.medicalCheck) return "";
    return "Vu ton profil, fais valider la reprise ou l'intensification de l'entraînement par un médecin avant de commencer.";
  }

  // Encart réutilisable affiché sur les pages de programmes.
  function renderNotice(container, context) {
    const { profile, saved } = load();
    container.replaceChildren();
    container.classList.add("profile-notice");

    const heading = document.createElement("div");
    heading.className = "profile-notice-heading";
    const title = document.createElement("strong");
    const link = document.createElement("a");
    link.className = "text-link";
    link.href = "dashboard.html#profil";
    link.innerHTML = 'Modifier mon profil <span class="link-arrow" aria-hidden="true">↗︎</span>';
    heading.append(title, link);
    container.append(heading);

    if (!saved) {
      title.textContent = "Profil non renseigné";
      const text = document.createElement("p");
      text.textContent =
        "Renseigne ta date de naissance, ton poids, ta taille, ton objectif et tes éventuelles douleurs dans Mes données : le programme s'adaptera automatiquement.";
      container.append(text);
      container.dataset.state = "empty";
      return;
    }

    container.dataset.state = "saved";
    title.textContent = `Adapté à ton profil · ${profile.age} ans · ${OPTIONS.goal[profile.goal]}`;
    // Avec un contexte (course, HYROX), seuls les conseils propres à la discipline s'affichent.
    const all =
      context && context.extra
        ? context.extra(profile, flags(profile))
        : adaptations(profile);
    if (all.length) {
      const list = document.createElement("ul");
      all.forEach((item) => {
        const li = document.createElement("li");
        li.textContent = item;
        list.append(li);
      });
      container.append(list);
    } else {
      const text = document.createElement("p");
      text.textContent = "Aucune contre-indication signalée : le programme standard s'applique.";
      container.append(text);
    }
    const warning = medicalWarning(profile);
    if (warning) {
      const alert = document.createElement("p");
      alert.className = "profile-notice-warning";
      alert.textContent = warning;
      container.append(alert);
    }
  }

  // ---- Formulaire du Dashboard ------------------------------------------
  function bindForm(form) {
    const status = form.querySelector("[data-profile-status]");
    const summary = document.querySelector("[data-profile-summary]");
    const birthDate = form.elements.namedItem("birthDate");
    const ageHint = form.querySelector("[data-profile-age]");
    const sexInput = form.elements.namedItem("sex");
    const sexHint = form.querySelector("[data-profile-sex]");
    const today = new Date();
    const yearsAgo = (years, days = 0) =>
      isoDay(new Date(today.getFullYear() - years, today.getMonth(), today.getDate() + days));
    birthDate.min = yearsAgo(MAX_AGE + 1, 1);
    birthDate.max = yearsAgo(MIN_AGE);
    const setStatus = (message, state) => {
      if (!status) return;
      status.textContent = message;
      status.dataset.state = state;
    };

    // Âge calculé, ou rappel de l'âge d'un ancien profil sans date.
    function renderAge(profile, saved) {
      const age = ageFrom(birthDate.value);
      ageHint.textContent = inRange(age, MIN_AGE, MAX_AGE)
        ? `Tu as ${age} ans.`
        : saved && !profile.birthDate
          ? `Ton profil indique ${profile.age} ans : ajoute ta date de naissance pour que ton âge reste à jour.`
          : `Âge accepté : de ${MIN_AGE} à ${MAX_AGE} ans.`;
    }

    // Avant le premier choix, prévenir ; ensuite, dire à qui écrire.
    function renderSex(profile, saved) {
      const isFixed = saved && isSexFixed(profile);
      sexInput.disabled = isFixed;
      sexHint.textContent = isFixed ? "Homme ou femme ne se change plus. Une erreur ? Écris à " : "Choisis bien : une fois enregistré, homme ou femme ne se change plus.";
      if (!isFixed) return;
      const link = document.createElement("a");
      link.className = "text-link";
      link.href = "mailto:fitluxa@gmail.com?subject=Corriger%20homme%20ou%20femme";
      link.textContent = "fitluxa@gmail.com";
      sexHint.append(link, ".");
    }

    function fill(profile, saved) {
      renderSex(profile, saved);
      birthDate.value = profile.birthDate || "";
      renderAge(profile, saved);
      ["sex", "goal", "experience", "equipment", "priority"].forEach((name) => {
        const field = form.elements.namedItem(name);
        if (field instanceof HTMLSelectElement) field.value = profile[name];
      });
      ["weight", "height", "days", "duration"].forEach((name) => {
        const field = form.elements.namedItem(name);
        if (field instanceof HTMLInputElement || field instanceof HTMLSelectElement)
          field.value = String(profile[name]);
      });
      form.querySelectorAll('input[name="limitations"]').forEach((box) => {
        box.checked = profile.limitations.includes(box.value);
      });
    }

    function read() {
      const value = (name) => {
        const field = form.elements.namedItem(name);
        return field && "value" in field ? field.value.trim() : "";
      };
      return {
        sex: value("sex"),
        birthDate: value("birthDate"),
        weight: Number(value("weight").replace(",", ".")),
        height: Number(value("height")),
        goal: value("goal"),
        experience: value("experience"),
        days: Number(value("days")),
        duration: Number(value("duration")),
        equipment: value("equipment"),
        priority: value("priority"),
        limitations: Array.from(
          form.querySelectorAll('input[name="limitations"]:checked'),
        ).map((box) => box.value),
      };
    }

    function renderSummary(profile, saved) {
      if (!summary) return;
      summary.replaceChildren();
      const f = flags(profile);
      const stats = document.createElement("dl");
      stats.className = "profile-stats";
      [
        ["IMC", `${f.bmi.toFixed(1).replace(".", ",")}`, bmiLabel(f.bmi)],
        ["Objectif", OPTIONS.goal[profile.goal], `${profile.days} séances · ${profile.duration} min`],
        ["Priorité", OPTIONS.priority[profile.priority], OPTIONS.equipment[profile.equipment]],
      ].forEach(([label, value, hint]) => {
        const wrap = document.createElement("div");
        const dt = document.createElement("dt");
        dt.textContent = label;
        const dd = document.createElement("dd");
        dd.textContent = value;
        const small = document.createElement("small");
        small.textContent = hint;
        dd.append(small);
        wrap.append(dt, dd);
        stats.append(wrap);
      });
      summary.append(stats);

      const title = document.createElement("p");
      title.className = "profile-summary-title";
      title.textContent = saved
        ? "Adaptations appliquées à tes programmes"
        : "Aperçu : enregistre ton profil pour l'appliquer à tes programmes";
      summary.append(title);
      const items = adaptations(profile);
      const list = document.createElement("ul");
      (items.length
        ? items
        : ["Aucune contre-indication : les programmes standards s'appliquent."]
      ).forEach((item) => {
        const li = document.createElement("li");
        li.textContent = item;
        list.append(li);
      });
      summary.append(list);
      const warning = medicalWarning(profile);
      if (warning) {
        const alert = document.createElement("p");
        alert.className = "profile-notice-warning";
        alert.textContent = warning;
        summary.append(alert);
      }
      if (saved) {
        const links = document.createElement("nav");
        links.className = "profile-summary-links";
        links.setAttribute("aria-label", "Voir mes programmes adaptés");
        [
          ["physique.html#programme", "Musculation"],
          ["force.html#programme", "SBD"],
          ["course.html#programme", "Course à pied"],
          ["hyrox.html#programme", "HYROX"],
        ].forEach(([href, label]) => {
          const link = document.createElement("a");
          link.href = href;
          const arrow = document.createElement("span");
          arrow.className = "link-arrow";
          arrow.setAttribute("aria-hidden", "true");
          arrow.textContent = "↗︎";
          link.append(`${label} `, arrow);
          links.append(link);
        });
        summary.append(links);
      }
    }

    const initial = load();
    fill(initial.profile, initial.saved);
    renderSummary(initial.profile, initial.saved);
    setStatus(
      initial.error
        ? "Le profil enregistré était illisible : valeurs par défaut affichées."
        : initial.saved
          ? "Profil chargé depuis ton compte."
          : "Profil non enregistré : complète-le pour personnaliser tes programmes.",
      initial.error ? "error" : "info",
    );

    // Profil modifié ailleurs (autre onglet ou compte en ligne).
    window.addEventListener("storage", (event) => {
      if (event.key !== STORAGE_KEY && event.key !== null) return;
      const reloaded = load();
      fill(reloaded.profile, reloaded.saved);
      renderSummary(reloaded.profile, reloaded.saved);
      if (reloaded.saved) setStatus("Profil mis à jour depuis ton compte.", "info");
    });

    // Aperçu en direct pendant la saisie.
    form.addEventListener("input", () => {
      const current = load();
      renderAge(current.profile, current.saved);
      const candidate = normalize(read());
      if (candidate) renderSummary(candidate, false);
    });
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      if (!form.reportValidity()) {
        setStatus("Vérifie les champs signalés avant d'enregistrer.", "error");
        return;
      }
      const profile = normalize(read());
      if (!profile) {
        setStatus("Certaines valeurs ne sont pas valides.", "error");
        return;
      }
      try {
        save(profile);
      } catch (error) {
        console.error(error);
        setStatus("Impossible d'enregistrer le profil dans ce navigateur.", "error");
        return;
      }
      renderSex(profile, true);
      renderSummary(profile, true);
      setStatus("Profil enregistré : tes programmes sont adaptés.", "success");
    });
  }

  document.querySelectorAll("[data-profile-form]").forEach(bindForm);

  window.LuxaAthleteProfile = Object.freeze({
    STORAGE_KEY,
    OPTIONS,
    load,
    normalize,
    isSexFixed,
    limitCategories,
    flags,
    bmi,
    adaptations,
    medicalWarning,
    renderNotice,
  });
})();
