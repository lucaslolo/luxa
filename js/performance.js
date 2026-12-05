(() => {
  const STORAGE_KEY = "luxa-fit-performance-v1";
  const DEFAULTS = {
    bench: 135,
    squat: 170,
    deadlift: 215,
    fiveKm: "21:02",
    tenKm: "50:00",
    hyrox: "1:32:00",
  };
  // ---------- Rangs ----------
  // Chad correspond au top 1 % ; les rangs intermédiaires sont échelonnés
  // entre le niveau d'entrée (Bronze) et Chad.
  const RANK_META = [
    { key: "bronze", name: "Bronze" },
    { key: "argent", name: "Argent" },
    { key: "or", name: "Or" },
    { key: "elite", name: "Elite" },
    { key: "champion", name: "Champion" },
    { key: "chad", name: "Chad" },
  ];
  // Force : multiples du poids de corps (développé couché, squat, soulevé de terre).
  const STRENGTH_RATIOS = {
    homme: {
      bronze: { bench: 0.75, squat: 1, deadlift: 1.25 },
      argent: { bench: 0.9, squat: 1.25, deadlift: 1.5 },
      or: { bench: 1.1, squat: 1.5, deadlift: 1.85 },
      elite: { bench: 1.25, squat: 1.75, deadlift: 2.15 },
      champion: { bench: 1.5, squat: 2.1, deadlift: 2.5 },
      chad: { bench: 1.75, squat: 2.5, deadlift: 3 },
    },
    femme: {
      bronze: { bench: 0.5, squat: 0.8, deadlift: 1 },
      argent: { bench: 0.6, squat: 1, deadlift: 1.2 },
      or: { bench: 0.7, squat: 1.15, deadlift: 1.5 },
      elite: { bench: 0.85, squat: 1.35, deadlift: 1.7 },
      champion: { bench: 1, squat: 1.65, deadlift: 2 },
      chad: { bench: 1.15, squat: 1.95, deadlift: 2.4 },
    },
  };
  // Course : chronos maximum sur 5 km et 10 km.
  const RUNNING_TIMES = {
    homme: {
      bronze: ["30:00", "60:00"],
      argent: ["26:00", "54:00"],
      or: ["23:00", "48:00"],
      elite: ["20:30", "42:30"],
      champion: ["18:00", "37:30"],
      chad: ["16:00", "33:00"],
    },
    femme: {
      bronze: ["34:30", "69:00"],
      argent: ["30:00", "62:00"],
      or: ["26:30", "55:00"],
      elite: ["23:30", "49:00"],
      champion: ["20:45", "43:00"],
      chad: ["18:25", "38:00"],
    },
  };
  // HYROX : chrono maximum en secondes (Bronze : à classer, Argent : finisher).
  const HYROX_TIMES = {
    homme: { or: 6300, elite: 4800, champion: 4080, chad: 3480 },
    femme: { or: 7200, elite: 5520, champion: 4680, chad: 3960 },
  };
  // Sans profil enregistré, les rangs affichés sont ceux de l'auteur (70 kg).
  const DEFAULT_ATHLETE = { sex: "homme", weight: 70, saved: false };
  const PROFILE_KEY = "luxa-fit-profile-v1";

  function readAthlete() {
    try {
      const profile = JSON.parse(localStorage.getItem(PROFILE_KEY) || "null");
      const weight = Number(profile?.weight);
      if (!profile || !Number.isFinite(weight) || weight < 30 || weight > 300) return { ...DEFAULT_ATHLETE };
      return { sex: profile.sex === "femme" ? "femme" : "homme", weight, saved: true };
    } catch {
      return { ...DEFAULT_ATHLETE };
    }
  }

  function rankTables(sexOverride) {
    const athlete = readAthlete();
    const sex = sexOverride === "femme" || sexOverride === "homme" ? sexOverride : athlete.sex;
    const kg = (ratio) => Math.round((ratio * athlete.weight) / 2.5) * 2.5;
    return {
      sex,
      athlete,
      strength: RANK_META.map((meta, index) => {
        const ratios = STRENGTH_RATIOS[sex][meta.key];
        return { ...meta, index, ratios, bench: kg(ratios.bench), squat: kg(ratios.squat), deadlift: kg(ratios.deadlift) };
      }),
      running: RANK_META.map((meta, index) => ({
        ...meta,
        index,
        fiveKm: RUNNING_TIMES[sex][meta.key][0],
        tenKm: RUNNING_TIMES[sex][meta.key][1],
      })),
      hyrox: RANK_META.map((meta, index) => ({ ...meta, index, seconds: HYROX_TIMES[sex][meta.key] })),
    };
  }
  let tables = rankTables();
  const RANK_CLASSES = RANK_META.map((rank) => `rank-${rank.key}`);
  const statusElement = document.querySelector("[data-performance-status]");

  function setStatus(message, state) {
    if (statusElement) {
      statusElement.textContent = message;
      statusElement.dataset.state = state;
    } else if (state === "error") {
      console.error(message);
    }
  }

  function reportStorageError(message, error) {
    console.error(message, error);
    setStatus(message, "error");
  }

  function parseDuration(value) {
    if (typeof value !== "string") return null;
    const parts = value.trim().split(":");
    if (
      parts.length < 2 ||
      parts.length > 3 ||
      parts.some((part) => !/^\d+$/.test(part))
    )
      return null;

    const seconds = Number(parts[parts.length - 1]);
    if (seconds > 59) return null;
    if (parts.length === 2) {
      const minutes = Number(parts[0]);
      return minutes * 60 + seconds;
    }

    const hours = Number(parts[0]);
    const minutes = Number(parts[1]);
    if (minutes > 59) return null;
    return hours * 3600 + minutes * 60 + seconds;
  }

  function formatRunTime(seconds) {
    const minutes = Math.floor(seconds / 60);
    const remainder = String(seconds % 60).padStart(2, "0");
    return `${minutes}:${remainder}`;
  }

  function formatHyroxTime(seconds) {
    const hours = Math.floor(seconds / 3600);
    const minutes = String(Math.floor((seconds % 3600) / 60)).padStart(2, "0");
    if (hours === 0)
      return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
    return `${hours}H${minutes}`;
  }

  function formatHyroxLong(seconds) {
    const hours = Math.floor(seconds / 3600);
    const minutes = String(Math.floor((seconds % 3600) / 60)).padStart(2, "0");
    return hours === 0
      ? `${Math.floor(seconds / 60)} min`
      : `${hours} h ${minutes}`;
  }

  function canonicalHyroxTime(seconds) {
    const hours = Math.floor(seconds / 3600);
    const minutes = String(Math.floor((seconds % 3600) / 60)).padStart(2, "0");
    const remainder = String(seconds % 60).padStart(2, "0");
    return `${hours}:${minutes}:${remainder}`;
  }

  const weightFormatter = new Intl.NumberFormat("fr-FR", {
    maximumFractionDigits: 1,
  });

  function formatWeight(value) {
    return weightFormatter.format(value);
  }

  function normalizePerformance(value) {
    if (!value || typeof value !== "object") return null;
    const weights = ["bench", "squat", "deadlift"];
    if (
      weights.some(
        (key) =>
          !Number.isFinite(Number(value[key])) ||
          Number(value[key]) <= 0 ||
          Number(value[key]) > 1000,
      )
    )
      return null;

    const fiveKm = parseDuration(value.fiveKm);
    const tenKm = parseDuration(value.tenKm);
    const hyrox = parseDuration(value.hyrox);
    if (
      ![fiveKm, tenKm, hyrox].every(
        (seconds) =>
          Number.isInteger(seconds) && seconds > 0 && seconds <= 86400,
      )
    )
      return null;

    return {
      bench: Number(value.bench),
      squat: Number(value.squat),
      deadlift: Number(value.deadlift),
      fiveKm: formatRunTime(fiveKm),
      tenKm: formatRunTime(tenKm),
      hyrox: canonicalHyroxTime(hyrox),
    };
  }

  function loadPerformance() {
    let serialized;
    try {
      serialized = localStorage.getItem(STORAGE_KEY);
    } catch (error) {
      reportStorageError(
        "Le stockage local est inaccessible; les valeurs de départ sont affichées.",
        error,
      );
      return { data: { ...DEFAULTS }, saved: false, error: true };
    }

    if (serialized === null)
      return { data: { ...DEFAULTS }, saved: false, error: false };

    let parsed;
    try {
      parsed = JSON.parse(serialized);
    } catch (error) {
      reportStorageError(
        "Les performances enregistrées sont illisibles; réenregistre des valeurs valides pour les remplacer.",
        error,
      );
      return { data: { ...DEFAULTS }, saved: false, error: true };
    }

    const normalized = normalizePerformance(parsed);
    if (!normalized) {
      reportStorageError(
        "Les performances enregistrées ne sont pas valides; les valeurs de départ sont affichées.",
        new Error("Stored performance data failed validation."),
      );
      return { data: { ...DEFAULTS }, saved: false, error: true };
    }

    return { data: normalized, saved: true, error: false };
  }

  function savePerformance(data) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
      return true;
    } catch (error) {
      reportStorageError(
        "Impossible d'enregistrer les performances dans ce navigateur.",
        error,
      );
      return false;
    }
  }

  function strengthRank(data) {
    let current = null;
    tables.strength.forEach((rank) => {
      if (
        data.bench >= rank.bench &&
        data.squat >= rank.squat &&
        data.deadlift >= rank.deadlift
      )
        current = rank;
    });
    return current;
  }

  function runningRank(data) {
    let current = null;
    tables.running.forEach((rank) => {
      if (
        parseDuration(data.fiveKm) <= parseDuration(rank.fiveKm) &&
        parseDuration(data.tenKm) <= parseDuration(rank.tenKm)
      )
        current = rank;
    });
    return current;
  }

  function hyroxRank(data) {
    const seconds = parseDuration(data.hyrox);
    let current = seconds > 0 ? tables.hyrox[1] : null;
    tables.hyrox.slice(2).forEach((rank) => {
      if (seconds <= rank.seconds) current = rank;
    });
    return current;
  }

  function getRanks(data) {
    return {
      strength: strengthRank(data),
      running: runningRank(data),
      hyrox: hyroxRank(data),
    };
  }

  function displayValue(key, data) {
    if (key === "hyroxShort") return formatHyroxTime(parseDuration(data.hyrox));
    if (key === "hyroxLong") return formatHyroxLong(parseDuration(data.hyrox));
    if (key === "fiveKm" || key === "tenKm") return data[key];
    if (["bench", "squat", "deadlift"].includes(key))
      return formatWeight(data[key]);
    return "";
  }

  function displayRank(rank) {
    return rank ? rank.name : "En progression";
  }

  function renderRankBadges(ranks) {
    document
      .querySelectorAll("[data-performance-rank-badge]")
      .forEach((badge) => {
        const rank = ranks[badge.dataset.performanceRankBadge];
        badge.classList.remove(...RANK_CLASSES, "rank-unranked");
        badge.classList.add(rank ? `rank-${rank.key}` : "rank-unranked");
        badge.setAttribute("aria-label", `Rang actuel : ${displayRank(rank)}`);
      });
  }

  function renderRankLadders(ranks) {
    document.querySelectorAll("[data-performance-ranks]").forEach((list) => {
      const rank = ranks[list.dataset.performanceRanks];
      list.querySelectorAll("[data-rank-key]").forEach((row) => {
        const isCurrent = Boolean(rank && row.dataset.rankKey === rank.key);
        row.classList.toggle("is-current", isCurrent);
        if (isCurrent) row.setAttribute("aria-current", "true");
        else row.removeAttribute("aria-current");

        const title = row.querySelector(".rank-title");
        const note = row.querySelector(".rank-current-note");
        if (isCurrent && title && !note) {
          const currentNote = document.createElement("span");
          currentNote.className = "rank-current-note";
          currentNote.textContent = "Rang actuel";
          title.append(currentNote);
        } else if (!isCurrent && note) {
          note.remove();
        }
      });
    });
  }

  function updateProgressItem(item, data) {
    const type = item.dataset.performanceProgress;
    const metric = item.dataset.performanceMetric;
    let currentLabel = "";
    let targetLabel = "";
    let percentage = 0;

    if (type === "strength") {
      const current = data[metric];
      const target = Number(item.dataset.targetValue);
      if (!Number.isFinite(current) || !Number.isFinite(target) || target <= 0)
        return;
      currentLabel = `${formatWeight(current)} kg`;
      targetLabel = `${formatWeight(target)} kg`;
      percentage = (current / target) * 100;
    } else if (type === "running") {
      const current = parseDuration(data[metric]);
      const target = parseDuration(item.dataset.targetTime);
      if (!Number.isFinite(current) || !Number.isFinite(target) || target <= 0)
        return;
      currentLabel = formatRunTime(current);
      targetLabel = item.dataset.targetLabel || formatRunTime(target);
      percentage = (target / current) * 100;
    } else if (type === "hyrox") {
      const current = parseDuration(data.hyrox);
      const target = parseDuration(item.dataset.targetTime);
      const start = parseDuration(item.dataset.startTime);
      if (
        ![current, target, start].every(Number.isFinite) ||
        target <= 0 ||
        start <= target
      )
        return;
      currentLabel = formatHyroxTime(current);
      targetLabel = item.dataset.targetLabel || formatHyroxTime(target);
      percentage = ((start - current) / (start - target)) * 100;
    } else {
      return;
    }

    const value = Math.max(0, Math.min(100, Math.round(percentage)));
    const currentElement = item.querySelector("[data-performance-current]");
    const percentageElement = item.querySelector("[data-performance-percent]");
    const fill = item.querySelector(".progress-track span");
    const progressBar = item.querySelector('[role="progressbar"]');
    if (currentElement) currentElement.textContent = currentLabel;
    if (percentageElement) percentageElement.textContent = `${value}%`;
    if (fill) fill.style.setProperty("--progress", `${value}%`);
    if (progressBar) {
      progressBar.setAttribute("aria-valuenow", String(value));
      progressBar.setAttribute(
        "aria-valuetext",
        `${currentLabel}, progression vers ${targetLabel}, ${value} pour cent`,
      );
      progressBar.setAttribute(
        "aria-label",
        `${item.dataset.performanceLabel || metric} : ${currentLabel}, cible ${targetLabel}`,
      );
    }
  }

  const ratio = (value) => `×${String(value).replace(".", ",")}`;
  const LIFT_LABELS = { bench: "Développé couché", squat: "Squat", deadlift: "Soulevé de terre" };

  // Écrit les seuils (calculés pour le poids et le sexe du profil) dans les
  // échelles de rangs, les cartes de l'accueil et les objectifs.
  function renderThresholds() {
    document.querySelectorAll("[data-performance-ranks]").forEach((list) => {
      const system = list.dataset.performanceRanks;
      list.querySelectorAll("[data-rank-key]").forEach((row) => {
        const threshold = row.querySelector(".rank-threshold");
        if (!threshold) return;
        if (system === "strength") {
          const rank = tables.strength.find((r) => r.key === row.dataset.rankKey);
          if (rank) threshold.textContent = ["bench", "squat", "deadlift"].map((lift) => `${LIFT_LABELS[lift]} ${formatWeight(rank[lift])} kg (${ratio(rank.ratios[lift])})`).join(" · ");
        } else if (system === "running") {
          const rank = tables.running.find((r) => r.key === row.dataset.rankKey);
          if (rank) threshold.textContent = `5 km ≤ ${rank.fiveKm} · 10 km ≤ ${rank.tenKm}`;
        }
      });
    });
    document.querySelectorAll("[data-rank-basis]").forEach((element) => {
      element.textContent = tables.athlete.saved
        ? `Seuils calculés pour ton profil : ${formatWeight(tables.athlete.weight)} kg, ${tables.sex}.`
        : `Seuils calculés pour ${formatWeight(tables.athlete.weight)} kg (homme) ; renseigne ton poids dans le Dashboard pour les tiens.`;
    });
    document.querySelectorAll('[data-rank-system="strength"] [data-rank-select] option').forEach((option) => {
      const rank = tables.strength.find((r) => r.key === option.value);
      if (!rank) return;
      ["bench", "squat", "deadlift"].forEach((lift) => { option.dataset[lift] = String(rank[lift]); });
    });
    document.querySelectorAll('[data-rank-system="running"] [data-rank-select] option').forEach((option) => {
      const rank = tables.running.find((r) => r.key === option.value);
      if (!rank) return;
      option.dataset.fiveKm = rank.fiveKm;
      option.dataset.tenKm = rank.tenKm;
      delete option.dataset.fiveKmLabel;
      delete option.dataset.tenKmLabel;
    });
    document.querySelectorAll('[data-rank-system="hyrox"] [data-rank-select] option').forEach((option) => {
      const rank = tables.hyrox.find((r) => r.key === option.value);
      if (rank && rank.seconds) option.dataset.targetTime = canonicalHyroxTime(rank.seconds);
    });
    document.querySelectorAll("[data-rank-value]").forEach((element) => {
      const [system, key, metric] = element.dataset.rankValue.split(":");
      const rank = tables[system]?.find((r) => r.key === key);
      if (!rank) return;
      element.textContent = system === "strength" ? formatWeight(rank[metric]) : system === "running" ? rank[metric] : formatHyroxTime(rank.seconds);
    });
    document.querySelectorAll("[data-performance-progress][data-target-rank]").forEach((item) => {
      const rank = tables.strength.find((r) => r.key === item.dataset.targetRank);
      if (rank && item.dataset.performanceProgress === "strength") item.dataset.targetValue = String(rank[item.dataset.performanceMetric]);
    });
  }

  function render(data) {
    renderThresholds();
    const ranks = getRanks(data);

    document
      .querySelectorAll("[data-performance-display]")
      .forEach((element) => {
        element.textContent = displayValue(
          element.dataset.performanceDisplay,
          data,
        );
      });
    document
      .querySelectorAll("[data-performance-rank-name]")
      .forEach((element) => {
        element.textContent = displayRank(
          ranks[element.dataset.performanceRankName],
        );
      });
    document
      .querySelectorAll("[data-performance-rank-label]")
      .forEach((element) => {
        const rank = ranks[element.dataset.performanceRankLabel];
        element.textContent = rank
          ? `HYROX · RANG ${rank.name.toUpperCase()}`
          : "HYROX · À CLASSER";
      });
    renderRankBadges(ranks);
    renderRankLadders(ranks);

    const hyroxCard = document.querySelector('[data-rank-system="hyrox"]');
    if (hyroxCard) {
      hyroxCard.dataset.currentSeconds = String(parseDuration(data.hyrox));
      hyroxCard.dataset.currentRankOrder = String(
        ranks.hyrox ? ranks.hyrox.index : -1,
      );
      const current = hyroxCard.querySelector(
        '[data-performance-current="hyrox"]',
      );
      if (current) current.textContent = displayValue("hyroxShort", data);
    }

    const strengthCard = document.querySelector(
      '[data-rank-system="strength"]',
    );
    if (strengthCard) {
      strengthCard.querySelectorAll("[data-rank-metric]").forEach((item) => {
        const current = data[item.dataset.rankMetric];
        item.dataset.currentValue = String(current);
        const currentElement = item.querySelector("[data-performance-current]");
        if (currentElement) currentElement.textContent = formatWeight(current);
      });
    }

    const runningCard = document.querySelector('[data-rank-system="running"]');
    if (runningCard) {
      runningCard.querySelectorAll("[data-rank-metric]").forEach((item) => {
        const current = data[item.dataset.rankMetric];
        item.dataset.currentTime = current;
        const currentElement = item.querySelector("[data-performance-current]");
        if (currentElement) currentElement.textContent = current;
      });
    }

    document
      .querySelectorAll("[data-performance-progress]")
      .forEach((item) => updateProgressItem(item, data));
    document
      .querySelectorAll("[data-performance-preview-rank]")
      .forEach((element) => {
        element.textContent = displayRank(
          ranks[element.dataset.performancePreviewRank],
        );
      });
  }

  const initial = loadPerformance();
  let activeData = initial.data;

  document.querySelectorAll("[data-performance-form]").forEach((form) => {
    const inputNames = [
      "bench",
      "squat",
      "deadlift",
      "fiveKm",
      "tenKm",
      "hyrox",
    ].filter(
      (name) => form.elements.namedItem(name) instanceof HTMLInputElement,
    );
    inputNames.forEach((name) => {
      const input = form.elements.namedItem(name);
      if (input instanceof HTMLInputElement) input.value = activeData[name];
    });

    form.addEventListener(
      "invalid",
      () => {
        setStatus("Vérifie les champs signalés avant d'enregistrer.", "error");
      },
      true,
    );

    form.addEventListener("submit", (event) => {
      event.preventDefault();
      if (!form.reportValidity()) {
        setStatus("Vérifie les champs signalés avant d'enregistrer.", "error");
        return;
      }

      const candidate = { ...activeData };
      inputNames.forEach((name) => {
        const input = form.elements.namedItem(name);
        candidate[name] =
          input instanceof HTMLInputElement &&
          ["bench", "squat", "deadlift"].includes(name)
            ? Number(input.value)
            : input instanceof HTMLInputElement
              ? input.value.trim()
              : "";
      });
      const normalized = normalizePerformance(candidate);
      if (!normalized) {
        setStatus(
          "Certaines valeurs ne sont pas valides. Vérifie les poids et le format des chronos.",
          "error",
        );
        return;
      }
      if (!savePerformance(normalized)) return;

      activeData = normalized;
      render(activeData);
      setStatus("Performances enregistrées sur cet appareil.", "success");
      window.dispatchEvent(
        new CustomEvent("luxafit:performancechange", {
          detail: { ...activeData },
        }),
      );
    });
  });

  render(activeData);
  if (statusElement && !initial.error) {
    setStatus(
      initial.saved
        ? "Valeurs chargées depuis ce navigateur."
        : "Valeurs de départ affichées. Enregistre tes changements pour les conserver sur cet appareil.",
      "info",
    );
  }

  // Garde la page synchronisée quand le Dashboard est modifié dans un autre onglet.
  window.addEventListener("storage", (event) => {
    if (event.key !== STORAGE_KEY && event.key !== null) return;
    const reloaded = loadPerformance();
    activeData = reloaded.data;
    document.querySelectorAll("[data-performance-form]").forEach((form) => {
      ["bench", "squat", "deadlift", "fiveKm", "tenKm", "hyrox"].forEach(
        (name) => {
          const input = form.elements.namedItem(name);
          if (input instanceof HTMLInputElement) input.value = activeData[name];
        },
      );
    });
    render(activeData);
    if (!reloaded.error) {
      setStatus("Valeurs synchronisées depuis un autre onglet.", "info");
    }
  });

  const refreshTables = () => {
    tables = rankTables();
    render(activeData);
    document.querySelectorAll("[data-rank-select]").forEach((select) => select.dispatchEvent(new Event("change")));
  };
  window.addEventListener("luxafit:profilechange", refreshTables);
  window.addEventListener("storage", (event) => {
    if (event.key === PROFILE_KEY) refreshTables();
  });

  window.luxaFitPerformance = Object.freeze({
    getDefaults: () => ({ ...DEFAULTS }),
    getPerformance: () => ({ ...activeData }),
    getRankTables: (sex) => rankTables(sex),
  });
})();
