(() => {
  const STORAGE_KEY = "luxa-fit-performance-v1";
  // Records de l'auteur : ils illustrent son récit sur les pages publiques
  // (accueil, Force, Course, HYROX) et ne sont jamais remplacés par les
  // données d'un visiteur. Les données du visiteur n'apparaissent que dans
  // l'espace connecté ([data-requires-account] : Dashboard et programmes).
  const AUTHOR_RECORDS = {
    bench: 135,
    squat: 170,
    deadlift: 215,
    fiveKm: "21:02",
    tenKm: "50:00",
    hyrox: "1:32:00",
  };
  // ---------- Rangs ----------
  // Une échelle pour tout le monde : Bronze se valide dans les premiers mois
  // d'entraînement, Chad est réservé aux pratiquants très forts (top ~1 %).
  // Les paliers intermédiaires sont répartis entre les deux. Ultime, au-dessus,
  // est un rang d'affichage : les programmes s'arrêtent à Chad (PROGRAM_RANKS).
  const RANK_META = [
    { key: "bronze", name: "Bronze", who: "Tu débutes : premiers mois d'entraînement régulier." },
    { key: "argent", name: "Argent", who: "Pratique régulière depuis plusieurs mois." },
    { key: "or", name: "Or", who: "Pratiquant confirmé : un à deux ans d'entraînement sérieux." },
    { key: "elite", name: "Elite", who: "Avancé : plusieurs années d'entraînement structuré." },
    { key: "champion", name: "Champion", who: "Niveau compétition : parmi les meilleurs de ta salle ou de ton club." },
    { key: "chad", name: "Chad", who: "Très fort : top 1 % des pratiquants." },
    { key: "ultime", name: "Ultime", who: "Exceptionnel : au-delà du top 1 %, vers le haut niveau de compétition." },
  ];
  // Rangs connus des programmes : leur volume et leurs cibles vont jusqu'à Chad.
  const PROGRAM_RANKS = RANK_META.filter((rank) => rank.key !== "ultime").map((rank) => rank.key);
  // Force : multiples du poids de corps (développé couché, squat, soulevé de terre).
  const STRENGTH_RATIOS = {
    homme: {
      bronze: { bench: 0.5, squat: 0.75, deadlift: 1 },
      argent: { bench: 0.75, squat: 1, deadlift: 1.25 },
      or: { bench: 1, squat: 1.35, deadlift: 1.6 },
      elite: { bench: 1.25, squat: 1.65, deadlift: 2 },
      champion: { bench: 1.5, squat: 2, deadlift: 2.4 },
      chad: { bench: 1.75, squat: 2.4, deadlift: 2.9 },
      ultime: { bench: 2, squat: 2.8, deadlift: 3.4 },
    },
    femme: {
      bronze: { bench: 0.35, squat: 0.6, deadlift: 0.8 },
      argent: { bench: 0.5, squat: 0.8, deadlift: 1 },
      or: { bench: 0.65, squat: 1.05, deadlift: 1.3 },
      elite: { bench: 0.8, squat: 1.3, deadlift: 1.6 },
      champion: { bench: 0.95, squat: 1.55, deadlift: 1.9 },
      chad: { bench: 1.15, squat: 1.9, deadlift: 2.3 },
      ultime: { bench: 1.35, squat: 2.25, deadlift: 2.7 },
    },
  };
  // Course : chronos maximum sur 5 km, 10 km, semi-marathon et marathon.
  // Les quatre distances d'un rang ont le même VDOT (Jack Daniels) : un rang
  // demande le même niveau, quelle que soit la distance.
  const RUN_DISTANCES = ["fiveKm", "tenKm", "halfMarathon", "marathon"];
  const RUN_LABELS = { fiveKm: "5 km", tenKm: "10 km", halfMarathon: "Semi", marathon: "Marathon" };
  const RUNNING_TIMES = {
    homme: {
      bronze: ["35:00", "73:00", "2:41:00", "5:30:00"],
      argent: ["30:00", "62:30", "2:18:00", "4:45:00"],
      or: ["26:00", "54:00", "2:00:00", "4:08:00"],
      elite: ["22:30", "46:45", "1:43:30", "3:35:00"],
      champion: ["19:30", "40:30", "1:29:30", "3:07:00"],
      chad: ["17:00", "35:15", "1:18:00", "2:43:00"],
      ultime: ["15:05", "31:20", "1:09:15", "2:25:00"],
    },
    femme: {
      bronze: ["40:00", "83:30", "3:03:30", "6:15:00"],
      argent: ["34:30", "72:00", "2:39:00", "5:25:00"],
      or: ["30:00", "62:30", "2:18:00", "4:45:00"],
      elite: ["26:00", "54:00", "2:00:00", "4:08:00"],
      champion: ["22:30", "46:45", "1:43:30", "3:35:00"],
      chad: ["19:45", "41:00", "1:30:45", "3:09:00"],
      ultime: ["17:15", "35:50", "1:19:15", "2:45:45"],
    },
  };
  // HYROX : chrono maximum en secondes. Bronze : avoir terminé une course.
  const HYROX_TIMES = {
    homme: { argent: 6900, or: 6000, elite: 5100, champion: 4320, chad: 3720, ultime: 3420 },
    femme: { argent: 7800, or: 6720, elite: 5760, champion: 4920, chad: 4200, ultime: 3840 },
  };
  // Stations HYROX, rang Ultime : temps médians des Elite 15 (saison 2026, charges
  // Pro), en secondes. Source : roxtimes.com/benchmarks/elite-men et elite-women,
  // relevé le 22/12/2026 (215 courses d'hommes, 213 de femmes).
  // runRoxzone : course totale ÷ 8 (31:12 et 33:50). La Roxzone y est déjà
  // comprise : course totale + huit stations donnent le chrono final.
  const ELITE_15_STATIONS = {
    homme: { skiErg: 226, sledPush: 140, sledPull: 189, burpees: 165, row: 235, farmersCarry: 84, sandbagLunges: 189, wallBalls: 251, runRoxzone: 234 },
    femme: { skiErg: 258, sledPush: 150, sledPull: 212, burpees: 209, row: 266, farmersCarry: 97, sandbagLunges: 205, wallBalls: 241, runRoxzone: 254 },
  };
  // Visiteur sans performances enregistrées : aucun chiffre inventé.
  // Semi-marathon et marathon restent facultatifs.
  const EMPTY = { bench: "", squat: "", deadlift: "", fiveKm: "", tenKm: "", halfMarathon: "", marathon: "", hyrox: "", runTest: "" };
  // Test de 12 minutes : distance en mètres. Il sert à estimer un niveau
  // (training-goals.js), jamais à donner un rang.
  const RUN_TEST_METERS = [1000, 4800];
  // Sans profil enregistré, les seuils sont calculés pour 70 kg (homme),
  // le gabarit de l'auteur ; les rangs du récit utilisent toujours ce gabarit.
  const DEFAULT_ATHLETE = { sex: "homme", weight: 70, saved: false };
  const AUTHOR_ATHLETE = { ...DEFAULT_ATHLETE };
  const isPrivate = (element) => Boolean(element.closest("[data-requires-account]"));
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

  function rankTables(sexOverride, athleteOverride) {
    const athlete = athleteOverride || readAthlete();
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
        ...Object.fromEntries(RUN_DISTANCES.map((key, position) => [key, RUNNING_TIMES[sex][meta.key][position]])),
      })),
      hyrox: RANK_META.map((meta, index) => ({ ...meta, index, seconds: HYROX_TIMES[sex][meta.key] })),
    };
  }
  // Rangs et seuils du récit public : gabarit de l'auteur.
  const tables = rankTables("homme", AUTHOR_ATHLETE);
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

  // Chaque performance est facultative ("" tant qu'elle n'est pas renseignée).
  // Une valeur saisie mais impossible, ou aucune valeur : null.
  const isBlank = (raw) => raw === undefined || raw === null || String(raw).trim() === "";
  function normalizePerformance(value) {
    if (!value || typeof value !== "object") return null;
    const data = { ...EMPTY };
    for (const key of ["bench", "squat", "deadlift"]) {
      if (isBlank(value[key])) continue;
      const weight = Number(value[key]);
      if (!Number.isFinite(weight) || weight <= 0 || weight > 1000) return null;
      data[key] = weight;
    }
    for (const [key, format] of [["fiveKm", formatRunTime], ["tenKm", formatRunTime], ["hyrox", canonicalHyroxTime]]) {
      if (isBlank(value[key])) continue;
      const seconds = parseDuration(value[key]);
      if (!Number.isInteger(seconds) || seconds <= 0 || seconds > 86400) return null;
      data[key] = format(seconds);
    }
    // Semi-marathon et marathon : au format h:mm:ss, avec une allure plausible
    // (2:30 à 15:00 min/km).
    for (const [key, km] of [["halfMarathon", 21.0975], ["marathon", 42.195]]) {
      if (isBlank(value[key])) continue;
      const seconds = parseDuration(String(value[key]));
      if (!Number.isInteger(seconds) || seconds / km < 150 || seconds / km > 900) return null;
      data[key] = canonicalHyroxTime(seconds);
    }
    if (!isBlank(value.runTest)) {
      const meters = Number(value.runTest);
      if (!Number.isInteger(meters) || meters < RUN_TEST_METERS[0] || meters > RUN_TEST_METERS[1]) return null;
      data.runTest = meters;
    }
    return Object.values(data).some((entry) => entry !== "") ? data : null;
  }

  function loadPerformance() {
    let serialized;
    try {
      serialized = localStorage.getItem(STORAGE_KEY);
    } catch (error) {
      reportStorageError(
        "Le stockage local est inaccessible; tes performances ne peuvent pas être lues.",
        error,
      );
      return { data: { ...EMPTY }, saved: false, error: true };
    }

    if (serialized === null)
      return { data: { ...EMPTY }, saved: false, error: false };

    let parsed;
    try {
      parsed = JSON.parse(serialized);
    } catch (error) {
      reportStorageError(
        "Les performances enregistrées sont illisibles; réenregistre des valeurs valides pour les remplacer.",
        error,
      );
      return { data: { ...EMPTY }, saved: false, error: true };
    }

    const normalized = normalizePerformance(parsed);
    if (!normalized) {
      reportStorageError(
        "Les performances enregistrées ne sont pas valides; réenregistre-les dans Mes données.",
        new Error("Stored performance data failed validation."),
      );
      return { data: { ...EMPTY }, saved: false, error: true };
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

  // ---------- Registre des records (js/training-log.js) ----------
  // Chaque performance modifiée y est datée : les programmes savent ainsi
  // quelles séances ont été faites depuis. Valeur en kg, en secondes ou en
  // mètres ; null si la performance a été effacée.
  const RECORD_KEYS = Object.keys(EMPTY);
  const amount = (key, data) => (data[key] === "" ? null : ["bench", "squat", "deadlift", "runTest"].includes(key) ? Number(data[key]) : parseDuration(data[key]));
  function trackRecords(before, after, details = {}) {
    const changed = RECORD_KEYS.filter((key) => amount(key, before) !== amount(key, after)).map((key) => ({
      ...details,
      key,
      value: amount(key, after),
      previous: amount(key, before),
    }));
    if (!changed.length) return;
    try {
      window.LuxaTrainingLog?.addRecords(changed);
    } catch (error) {
      console.warn("Date du record non enregistrée.", error);
    }
  }
  // Un record est meilleur s'il est plus lourd, ou plus rapide.
  const beats = (key, value, known) => (["bench", "squat", "deadlift"].includes(key) ? value > known : value < known);

  function strengthRank(data, t = tables) {
    let current = null;
    t.strength.forEach((rank) => {
      if (
        data.bench >= rank.bench &&
        data.squat >= rank.squat &&
        data.deadlift >= rank.deadlift
      )
        current = rank;
    });
    return current;
  }

  // Toutes les distances renseignées doivent atteindre le seuil du rang :
  // le rang global suit la distance la moins avancée.
  function runningRank(data, t = tables) {
    const entered = RUN_DISTANCES.filter((key) => parseDuration(data[key]) > 0);
    if (!entered.length) return null;
    let current = null;
    t.running.forEach((rank) => {
      if (entered.every((key) => parseDuration(data[key]) <= parseDuration(rank[key]))) current = rank;
    });
    return current;
  }

  // Bronze : course terminée, quel que soit le chrono.
  function hyroxRank(data, t = tables) {
    const seconds = parseDuration(data.hyrox);
    let current = seconds > 0 ? t.hyrox[0] : null;
    t.hyrox.slice(1).forEach((rank) => {
      if (seconds <= rank.seconds) current = rank;
    });
    return current;
  }

  // Temps estimé d'une station pour ce chrono HYROX. runRoxzone : moyenne par
  // kilomètre, Roxzone comprise, donc tout ce qui n'est pas station, divisé par 8.
  function stationTarget(key, totalSeconds) {
    const targets = window.luxaHyroxRaceData.stationTargets(totalSeconds);
    if (key !== "runRoxzone") return targets[key];
    return Math.round((totalSeconds - Object.values(targets).reduce((sum, seconds) => sum + seconds, 0)) / 8);
  }

  // Station HYROX, ou « runRoxzone » : temps maximum de chaque rang. Bronze (null) : station terminée.
  // Ultime : temps des Elite 15. Entre les deux : estimation tirée du chrono HYROX
  // du rang (js/hyrox-race-data.js) ; si celle de Chad est plus rapide que les
  // Elite 15, Chad se place à mi-chemin entre Champion et Ultime.
  function getStationLimits(key, sexOverride) {
    const { sex, hyrox } = rankTables(sexOverride);
    const ultime = ELITE_15_STATIONS[sex][key];
    const limits = hyrox.map((rank) => ({
      key: rank.key,
      seconds: rank.key === "ultime" ? ultime : rank.seconds ? stationTarget(key, rank.seconds) : null,
    }));
    const [champion, chad] = limits.slice(-3);
    if (chad.seconds <= ultime) chad.seconds = Math.round((champion.seconds + ultime) / 2);
    return limits;
  }

  function getRanks(data, t = tables) {
    return {
      strength: strengthRank(data, t),
      running: runningRank(data, t),
      hyrox: hyroxRank(data, t),
    };
  }

  function displayValue(key, data) {
    if (key === "hyroxShort") return formatHyroxTime(parseDuration(data.hyrox));
    if (key === "hyroxLong") return formatHyroxLong(parseDuration(data.hyrox));
    if (RUN_DISTANCES.includes(key)) return data[key];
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
    let currentLabel;
    let targetLabel;
    let percentage;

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
        // À qui correspond le rang, pour que chacun s'y situe.
        const meta = RANK_META.find((r) => r.key === row.dataset.rankKey);
        let who = row.querySelector(".rank-who");
        if (meta && !who) {
          who = document.createElement("p");
          who.className = "rank-who";
          threshold.before(who);
        }
        if (meta) who.textContent = meta.who;
        if (system === "strength") {
          const rank = tables.strength.find((r) => r.key === row.dataset.rankKey);
          if (rank) threshold.textContent = ["bench", "squat", "deadlift"].map((lift) => `${LIFT_LABELS[lift]} ${formatWeight(rank[lift])} kg (${ratio(rank.ratios[lift])})`).join(" · ");
        } else if (system === "running") {
          const rank = tables.running.find((r) => r.key === row.dataset.rankKey);
          if (rank) threshold.textContent = RUN_DISTANCES.map((key) => `${RUN_LABELS[key]} ≤ ${rank[key]}`).join(" · ");
        }
      });
    });
    document.querySelectorAll("[data-rank-basis]").forEach((element) => {
      element.textContent = `Seuils calculés pour mon gabarit : ${formatWeight(tables.athlete.weight)} kg (homme). Les tiens sont calculés dans ton espace, à partir de ton profil.`;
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

  // Valeur d'un visiteur : « — » tant qu'il n'a rien enregistré.
  function privateValue(key, data) {
    const source = ["hyroxShort", "hyroxLong"].includes(key) ? "hyrox" : key;
    return data[source] === "" || data[source] === undefined ? "—" : displayValue(key, data);
  }

  // ---------- Rangs du membre (Dashboard) ----------
  // Calculés avec SES données et SON gabarit. Seul un enregistrement de
  // performances (celebrate) anime un passage au rang supérieur : les données
  // qui arrivent du compte à la connexion ne sont pas un passage de rang.
  const SYSTEM_LABELS = { strength: "Force", running: "Course", hyrox: "HYROX" };
  const SYSTEM_EMPTY = {
    strength: "Renseigne tes trois 1RM pour être classé.",
    running: "Renseigne au moins un chrono pour être classé.",
    hyrox: "Termine une course HYROX pour être classé.",
  };
  let lastMemberRanks = null;

  // Passages de rang en plein écran (js/rank-show.js), l'un après l'autre. Pas
  // dans le questionnaire d'inscription : le membre déclare son niveau.
  let rankShows = Promise.resolve();
  function showPromotions(before, after) {
    if (!window.LuxaRankShow || document.documentElement.classList.contains("is-questionnaire")) return;
    const memberTables = rankTables();
    const reached = (system, data) => (hasSystemData(system, data) ? getRanks(data, memberTables)[system] : null);
    Object.entries(SYSTEM_LABELS).forEach(([system, label]) => {
      const from = reached(system, before);
      const to = reached(system, after);
      if (!to || (from && from.index >= to.index)) return;
      rankShows = rankShows.then(() => window.LuxaRankShow.play({ system, label, from: from?.key ?? null, to: to.key }));
    });
  }

  function hasSystemData(system, data) {
    if (system === "strength") return ["bench", "squat", "deadlift"].every((lift) => Number(data[lift]) > 0);
    if (system === "running") return RUN_DISTANCES.some((key) => parseDuration(data[key]) > 0);
    return parseDuration(data.hyrox) > 0;
  }

  // Avancement vers le rang suivant : la valeur la moins avancée décide.
  function nextRankProgress(system, data, rank, memberTables) {
    const next = memberTables[system][rank ? rank.index + 1 : 0];
    if (!next) return { next: null, value: 100 };
    let ratioValue;
    if (system === "strength") {
      ratioValue = Math.min(...["bench", "squat", "deadlift"].map((lift) => (Number(data[lift]) || 0) / next[lift]));
    } else if (system === "running") {
      const entered = RUN_DISTANCES.filter((key) => parseDuration(data[key]) > 0);
      ratioValue = entered.length ? Math.min(...entered.map((key) => parseDuration(next[key]) / parseDuration(data[key]))) : 0;
    } else {
      const seconds = parseDuration(data.hyrox);
      ratioValue = seconds > 0 && next.seconds ? next.seconds / seconds : 0;
    }
    return { next, value: Math.max(0, Math.min(100, Math.round(ratioValue * 100))) };
  }

  function buildMemberRankRow(system) {
    const item = document.createElement("li");
    item.className = "member-rank";
    item.dataset.memberRank = system;
    const head = document.createElement("div");
    head.className = "member-rank-head";
    const name = document.createElement("strong");
    name.textContent = SYSTEM_LABELS[system];
    const badge = document.createElement("span");
    badge.className = "rank-logo rank-unranked";
    badge.setAttribute("role", "img");
    const mark = document.createElement("span");
    mark.className = "rank-logo-mark";
    mark.setAttribute("aria-hidden", "true");
    mark.textContent = "★";
    const badgeName = document.createElement("span");
    badgeName.className = "rank-logo-name";
    badge.append(mark, badgeName);
    head.append(name, badge);
    const track = document.createElement("div");
    track.className = "progress-track";
    track.setAttribute("role", "progressbar");
    track.setAttribute("aria-valuemin", "0");
    track.setAttribute("aria-valuemax", "100");
    track.append(document.createElement("span"));
    const meta = document.createElement("p");
    meta.className = "member-rank-meta";
    item.append(head, track, meta);
    return item;
  }

  function renderMemberRanks(data, celebrate) {
    const container = document.querySelector("[data-member-ranks]");
    const list = container?.querySelector("[data-member-ranks-list]");
    if (!container || !list) return;
    const memberTables = rankTables();
    const ranks = getRanks(data, memberTables);
    const promoted = [];

    Object.keys(SYSTEM_LABELS).forEach((system) => {
      let row = list.querySelector(`[data-member-rank="${system}"]`);
      if (!row) {
        row = buildMemberRankRow(system);
        list.append(row);
      }
      const rank = hasSystemData(system, data) ? ranks[system] : null;
      const badge = row.querySelector(".rank-logo");
      badge.classList.remove(...RANK_CLASSES, "rank-unranked");
      badge.classList.add(rank ? `rank-${rank.key}` : "rank-unranked");
      badge.querySelector(".rank-logo-name").textContent = rank ? rank.name : "—";
      badge.setAttribute("aria-label", `Rang ${SYSTEM_LABELS[system]} : ${displayRank(rank)}`);

      const track = row.querySelector(".progress-track");
      const meta = row.querySelector(".member-rank-meta");
      if (!hasSystemData(system, data)) {
        track.hidden = true;
        meta.textContent = SYSTEM_EMPTY[system];
      } else {
        const { next, value } = nextRankProgress(system, data, rank, memberTables);
        track.hidden = false;
        track.querySelector("span").style.setProperty("--progress", `${value}%`);
        track.setAttribute("aria-valuenow", String(value));
        track.setAttribute("aria-label", next ? `${SYSTEM_LABELS[system]} : progression vers ${next.name}` : `${SYSTEM_LABELS[system]} : rang maximal`);
        meta.textContent = next ? `${value} % vers ${next.name}` : "Rang maximal atteint.";
      }

      const before = lastMemberRanks ? lastMemberRanks[system] : null;
      const now = rank ? rank.index : -1;
      if (celebrate && lastMemberRanks && now > before) promoted.push({ system, rank, badge });
    });

    const status = container.querySelector("[data-member-ranks-status]");
    if (promoted.length && status) {
      status.textContent = `Niveau supérieur ! ${promoted.map(({ system, rank }) => `${SYSTEM_LABELS[system]} : rang ${rank.name}`).join(" · ")}.`;
      // Le badge de la page s'anime une fois l'écran de passage refermé.
      rankShows.then(() => promoted.forEach(({ badge, rank }) => window.LuxaRankLevelUp?.celebrate(badge, { label: `Rang ${rank.name}` })));
    }
    lastMemberRanks = Object.fromEntries(
      Object.keys(SYSTEM_LABELS).map((system) => [system, hasSystemData(system, data) && ranks[system] ? ranks[system].index : -1]),
    );
  }

  function render(data, options = {}) {
    renderThresholds();
    renderMemberRanks(data, Boolean(options.celebrate));
    const ranks = getRanks(AUTHOR_RECORDS);

    document
      .querySelectorAll("[data-performance-display]")
      .forEach((element) => {
        const key = element.dataset.performanceDisplay;
        element.textContent = isPrivate(element)
          ? privateValue(key, data)
          : displayValue(key, AUTHOR_RECORDS);
      });
    // La suite décrit le récit de l'auteur.
    data = AUTHOR_RECORDS;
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
      "halfMarathon",
      "marathon",
      "hyrox",
      "runTest",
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
        candidate[name] = form.elements.namedItem(name).value.trim();
      });
      if (inputNames.every((name) => candidate[name] === "")) {
        setStatus("Renseigne au moins une performance avant d'enregistrer.", "error");
        return;
      }
      const normalized = normalizePerformance(candidate);
      if (!normalized) {
        setStatus(
          "Certaines valeurs ne sont pas valides. Vérifie les poids et le format des chronos.",
          "error",
        );
        return;
      }
      // Jour de la performance : aujourd'hui, sauf indication contraire.
      const dayInput = form.querySelector("[data-performance-date]");
      const on = dayInput?.value || dayInput?.max;
      if (dayInput && on > dayInput.max) {
        setStatus("La date de la performance ne peut pas être dans le futur.", "error");
        dayInput.focus();
        return;
      }
      if (!savePerformance(normalized)) return;

      const previous = activeData;
      activeData = normalized;
      showPromotions(previous, activeData);
      render(activeData, { celebrate: true });
      setStatus("Performances enregistrées. Tes programmes sont à jour.", "success");
      window.dispatchEvent(
        new CustomEvent("luxafit:performancechange", {
          detail: { ...activeData },
        }),
      );
      trackRecords(previous, activeData, { on, source: "saisie" });
    });
  });
  // Date du jour par défaut dans « Date de cette performance ».
  document.querySelectorAll("[data-performance-date]").forEach((input) => {
    const now = new Date();
    input.max = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
    input.value = input.max;
  });

  // Enregistre un record accepté après une séance (valeur en kg ou en
  // secondes). Renvoie false s'il ne dépasse pas, ou plus, le record actuel.
  function saveRecord(key, value, details = {}) {
    const known = amount(key, activeData);
    if (known !== null && !beats(key, value, known)) return false;
    const previous = activeData;
    const normalized = normalizePerformance({ ...activeData, [key]: ["bench", "squat", "deadlift"].includes(key) ? value : canonicalHyroxTime(value) });
    if (!normalized || !savePerformance(normalized)) return false;
    activeData = normalized;
    showPromotions(previous, activeData);
    render(activeData);
    window.dispatchEvent(new CustomEvent("luxafit:performancechange", { detail: { ...activeData } }));
    trackRecords(previous, activeData, { source: "seance", ...details });
    return true;
  }

  render(activeData);
  if (statusElement && !initial.error) {
    setStatus(
      initial.saved
        ? "Valeurs chargées depuis ton compte."
        : "Aucune performance enregistrée : renseigne tes repères pour calculer tes programmes.",
      "info",
    );
  }

  // Garde la page synchronisée quand le Dashboard est modifié dans un autre onglet.
  window.addEventListener("storage", (event) => {
    if (event.key !== STORAGE_KEY && event.key !== null) return;
    const reloaded = loadPerformance();
    activeData = reloaded.data;
    document.querySelectorAll("[data-performance-form]").forEach((form) => {
      ["bench", "squat", "deadlift", "fiveKm", "tenKm", "halfMarathon", "marathon", "hyrox", "runTest"].forEach(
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
    render(activeData);
    document.querySelectorAll("[data-rank-select]").forEach((select) => select.dispatchEvent(new Event("change")));
  };
  window.addEventListener("luxafit:profilechange", refreshTables);
  window.addEventListener("storage", (event) => {
    if (event.key === PROFILE_KEY) refreshTables();
  });

  window.luxaFitPerformance = Object.freeze({
    getAuthorRecords: () => ({ ...AUTHOR_RECORDS }),
    getPerformance: () => ({ ...activeData }),
    // Même valeur, en kg, en secondes ou en mètres (null si absente).
    getAmount: (key) => amount(key, activeData),
    saveRecord,
    hasPerformance: () => loadPerformance().saved,
    // Rangs des programmes seulement (sans Ultime).
    getRankTables: (sex) => {
      const all = rankTables(sex);
      const known = (list) => list.filter((rank) => PROGRAM_RANKS.includes(rank.key));
      return { ...all, strength: known(all.strength), running: known(all.running), hyrox: known(all.hyrox) };
    },
    // Rang du membre (clé) par système, celui de « Mes niveaux d'entraînement »,
    // sauf Ultime, qui vaut Chad pour les programmes : sous le premier seuil, on
    // part de Bronze. null sans performances enregistrées, en tout ou pour ce système. Les programmes le figent à la validation pour doser
    // leur volume.
    getMemberRanks: () => {
      if (!loadPerformance().saved) return null;
      const ranks = getRanks(activeData, rankTables());
      return Object.fromEntries(Object.entries(ranks).map(([system, rank]) => [system, hasSystemData(system, activeData) ? (rank ? (PROGRAM_RANKS.includes(rank.key) ? rank.key : PROGRAM_RANKS.at(-1)) : "bronze") : null]));
    },
    // Rangs obtenus (Ultime compris, de Bronze au plus haut) avec ces valeurs, en
    // kg ou en secondes, pour le gabarit du membre : { strength: [{ key, name }], … }.
    getObtainedRanks: (amounts) => {
      const values = Object.entries(amounts).map(([key, value]) => [key, value === null ? "" : ["bench", "squat", "deadlift"].includes(key) ? value : canonicalHyroxTime(value)]);
      const data = normalizePerformance(Object.fromEntries(values)) ?? EMPTY;
      const ranks = getRanks(data, rankTables());
      return Object.fromEntries(Object.entries(ranks).map(([system, rank]) => [system, hasSystemData(system, data) && rank ? RANK_META.slice(0, rank.index + 1) : []]));
    },
    // Rangs atteints avec un seul mouvement de force, sans tenir compte des deux autres.
    getObtainedLiftRanks: (key, value) => rankTables().strength.filter((rank) => value !== null && value >= rank[key]),
    getStationLimits: (key) => getStationLimits(key),
    // Rangs d'un autre membre (js/member-page.js), Ultime compris, d'après ses records
    // en kg ou en secondes : { systems, marks }, une clé de rang ou null. La force dépend
    // du poids de corps : sans lui, aucun rang de force.
    getRanksOf: (records, { sex, weight }) => {
      const memberTables = rankTables(sex === "femme" ? "femme" : "homme", { weight: weight ?? DEFAULT_ATHLETE.weight });
      const isLift = (key) => ["bench", "squat", "deadlift"].includes(key);
      const known = Object.entries(records).filter(([key]) => !isLift(key) || weight);
      const data = { ...EMPTY, ...Object.fromEntries(known.filter(([key]) => key in EMPTY).map(([key, value]) => [key, isLift(key) ? value : canonicalHyroxTime(value)])) };
      const ranks = getRanks(data, memberTables);
      const systems = Object.fromEntries(Object.entries(ranks).map(([system, rank]) => [system, (hasSystemData(system, data) && rank?.key) || null]));
      const markRank = (key, value) => {
        if (key === "hyrox") return systems.hyrox;
        if (isLift(key)) return memberTables.strength.findLast((rank) => value >= rank[key])?.key;
        if (RUN_DISTANCES.includes(key)) return memberTables.running.findLast((rank) => value <= parseDuration(rank[key]))?.key;
        return getStationLimits(key, memberTables.sex).findLast(({ seconds }) => seconds === null || value <= seconds)?.key;
      };
      return { systems, marks: Object.fromEntries(known.map(([key, value]) => [key, markRank(key, value) ?? null])) };
    },
    // Performance demandée par chaque rang (Ultime compris), en kg ou en secondes :
    // [{ key, value }]. HYROX, Bronze : null, il suffit de terminer une course.
    getRankLimits: (key) => {
      const { strength, running, hyrox } = rankTables();
      if (key === "hyrox") return hyrox.map((rank) => ({ key: rank.key, value: rank.seconds ?? null }));
      if (RUN_DISTANCES.includes(key)) return running.map((rank) => ({ key: rank.key, value: parseDuration(rank[key]) }));
      return strength.map((rank) => ({ key: rank.key, value: rank[key] }));
    },
    getRankName: (key) => RANK_META.find((rank) => rank.key === key)?.name ?? "",
  });
})();
