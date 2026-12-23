// Classements : lecture des faits et briques d'affichage, partagées par la page
// (js/ranking-page.js) et par ses fenêtres (js/ranking-form.js). Aucun calcul de
// rang ici : tout vient de js/ranking-engine.js, qui renvoie des clés ; leurs
// textes sont dans ce fichier. Règles d'affichage : docs/superpowers/specs/
// 2026-12-21-classements/k2/user-interface.md.
(() => {
  const Engine = window.LuxaRankingEngine;
  const { RANKS, EVENTS, VERSIONS, STATES } = window.LuxaRankingReference;

  // ---- Noms ------------------------------------------------------------------
  const DISCIPLINES = { strength: "Force SBD", running: "Course à pied", hyrox: "HYROX" };
  const RANKED = ["strength", "running"];
  const EVENT_NAMES = {
    fiveKm: "5 km",
    tenKm: "10 km",
    halfMarathon: "Semi-marathon",
    marathon: "Marathon",
    squat: "Squat",
    bench: "Bench",
    deadlift: "Deadlift",
    skiErg: "SkiErg",
    sledPush: "Sled Push",
    sledPull: "Sled Pull",
    burpees: "Burpee Broad Jump",
    row: "Rameur",
    farmersCarry: "Farmers Carry",
    sandbagLunges: "Sandbag Lunges",
    wallBalls: "Wall Balls",
  };
  const RANK_NAMES = { bronze: "Bronze", argent: "Argent", or: "Or", elite: "Elite", champion: "Champion", chad: "Chad" };
  const CATEGORIES = { femme: "Femme", homme: "Homme" };
  const KINDS = {
    definitif: "Rang définitif",
    indicatif: "Rang indicatif",
    tendance: "Tendance",
    attente: "En attente de validation",
  };
  const disciplineOf = (event) => Object.keys(EVENTS).find((key) => EVENTS[key].includes(event));
  // « ton deadlift », « ton 10 km » : dans une phrase.
  const inSentence = (event) => EVENT_NAMES[event].toLowerCase();
  const enumerate = (words) => (words.length > 1 ? `${words.slice(0, -1).join(", ")} et ${words.at(-1)}` : words.join());
  const plural = (count, word) => `${count} ${word}${count > 1 ? "s" : ""}`;

  // ---- Formats ---------------------------------------------------------------
  const decimal = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 1 });
  const formatKg = (value) => `${decimal.format(value)} kg`;
  const formatMeters = (value) => `${decimal.format(value)} m`;
  function formatTime(seconds) {
    const pad = (value) => String(value).padStart(2, "0");
    const hours = Math.floor(seconds / 3600);
    const minutes = Math.floor((seconds % 3600) / 60);
    return hours ? `${hours}:${pad(minutes)}:${pad(seconds % 60)}` : `${minutes}:${pad(seconds % 60)}`;
  }
  const formatMark = ({ load_kg: load, seconds }) => (load == null ? formatTime(seconds) : formatKg(load));
  const formatTarget = ({ loadKg, seconds }) => (loadKg === undefined ? formatTime(seconds) : formatKg(loadKg));
  const isoDay = (date) =>
    `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
  const today = () => isoDay(new Date());
  const dayFormat = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short", year: "numeric" });
  const formatDay = (day) => dayFormat.format(new Date(`${day}T12:00:00`));
  const formatInstant = (instant) => dayFormat.format(new Date(instant));

  // ---- Rangs -----------------------------------------------------------------
  const rankName = (rank) => RANK_NAMES[rank] ?? rank;
  // null (sous Bronze) mène au premier rang ; après le dernier, null.
  const nextRank = (rank) => RANKS[RANKS.indexOf(rank) + 1] ?? null;
  // Partie décimale du niveau, vers le bas : 3,68 donne 68 % vers le rang suivant.
  const percentOf = (level) => Math.floor((Math.round(level * 1e6) % 1e6) / 1e4);
  function progressText({ rank, level }) {
    const next = nextRank(rank);
    return next ? `${percentOf(level)} % vers ${rankName(next)}` : "Le rang le plus haut.";
  }

  // ---- Raisons ---------------------------------------------------------------
  // Conditions non respectées : suite de « Enregistré sans rang : … », ou de
  // « Hors de ton évolution : … » en HYROX, où rien n'a de rang.
  const VIOLATIONS = {
    surface: () => "seules la route et la piste sont classées.",
    "partial-distance": () => "la distance est incomplète.",
    "pauses-removed": () => "les pauses doivent être comptées.",
    downhill: () => "le parcours descend trop.",
    bar: () => "seules les barres droites avec des poids libres sont classées.",
    gear: (event) => (event === "deadlift" ? "le deadlift avec sangles n'est pas classé." : "le matériel d'assistance n'est pas classé."),
    "partial-range": () => "le mouvement n'est pas complet ou a été aidé.",
    assisted: () => "le mouvement a été aidé.",
    estimated: () => "un résultat estimé n'est pas classé.",
    "impossible-result": () => "ce résultat dépasse la limite possible. Vérifie ta saisie.",
    "partial-station": () => "la station est incomplète.",
    "missing-season": () => "la saison manque.",
    "missing-load": () => "la charge manque.",
    "missing-sled": () => "le sol, le modèle, la charge ou la longueur du sled manque.",
  };
  const REASONS = {
    "no-performance": "Non évalué. Ajoute ton record dans « Mes données » pour obtenir ton rang.",
    "no-distances": "Choisis tes distances pour obtenir ton rang de course.",
    "no-reference": "Référentiel indisponible. Ton résultat est gardé, sans rang pour l'instant.",
    "too-young": "Les classements commencent à 18 ans. Ton résultat est gardé.",
    "weight-out-of-range": "Pas encore de référentiel fiable pour ce poids de corps.",
    "age-out-of-range": "Pas encore de référentiel fiable pour cet âge.",
    "needs-confirmation": "À confirmer : relis cette performance pour qu'elle compte.",
    "needs-verification": "Performance exceptionnelle : enregistrée, sans rang tant qu'elle n'est pas vérifiée.",
    "other-category": "Ne compte pas : enregistrée dans l'autre catégorie de référence.",
    duplicate: "Ne compte pas : la même performance est déjà enregistrée.",
    withdrawn: "Retirée : elle ne compte plus.",
    "newer-engine": "Actualise la page pour voir ton classement validé.",
    "unknown-version": "Actualise la page pour voir ton classement validé.",
  };
  const violationText = (reason, event) => VIOLATIONS[reason]?.(event) ?? null;
  function reasonText(reason, event) {
    const violation = violationText(reason, event);
    if (!violation) return REASONS[reason] ?? "Enregistré sans rang.";
    return `${disciplineOf(event) === "hyrox" ? "Hors de ton évolution" : "Enregistré sans rang"} : ${violation}`;
  }
  // En un ou deux mots, pour une ligne de liste.
  const SHORT = {
    "no-performance": "Non évalué",
    "needs-confirmation": "À confirmer",
    "needs-verification": "À vérifier",
    "other-category": "Autre catégorie",
    withdrawn: "Retirée",
    "partial-station": "Incomplète",
  };
  const shortReason = (reason) => SHORT[reason] ?? "Sans rang";
  // Pourquoi un rang n'est qu'indicatif.
  function indicativeText(state, thresholdStatus) {
    if (state !== "official") return "Rang indicatif : ces seuils sont encore en cours de vérification.";
    if (thresholdStatus === "provisional") return "Rang indicatif : ce seuil est provisoire.";
    if (thresholdStatus === "to-confirm") return "Rang indicatif : nous manquons de données fiables pour ce seuil.";
    return "Rang indicatif : un des seuils utilisés n'est pas encore confirmé.";
  }

  // ---- Faits du membre -------------------------------------------------------
  // Version proposée au membre : l'officielle, à défaut la dernière candidate.
  function offeredVersion(discipline) {
    const ids = Object.keys(VERSIONS).filter((id) => VERSIONS[id].discipline === discipline && STATES[id].state !== "superseded");
    const id = ids.find((key) => STATES[key].state === "official") ?? ids.at(-1);
    return id ? { version: id, state: STATES[id].state } : null;
  }
  const versionLabel = (id) => `version ${id.split("-").at(-1)}`;

  // Résultat identique à celui du serveur ? Sinon il attend sa validation.
  const sameResult = (a, b) => (a?.level ?? null) === (b?.level ?? null) && (a?.performance ?? null) === (b?.performance ?? null);
  const samePair = (a, b) => sameResult(a?.definitive, b?.definitive) && sameResult(a?.indicative, b?.indicative);

  function readDiscipline(discipline, facts, results) {
    const steps = results.filter((step) => step.discipline === discipline);
    const standing = Engine.standing(facts, { discipline, steps: results });
    const official = steps.at(-1)?.standing ?? null;
    const isCurrent = official !== null && official.version === standing.version && official.state === standing.state;
    return {
      standing,
      official,
      steps,
      isValidated:
        isCurrent && official.status === standing.status && samePair(official.global, standing.global) && sameResult(official.tendency, standing.tendency),
      isEventValidated: (event) => isCurrent && samePair(official.events?.[event], standing.events?.[event]),
    };
  }

  // Tout ce que la page affiche, relu et recalculé à chaque changement.
  function read() {
    const copy = window.LuxaRankingStore.load();
    const facts = window.LuxaRankingStore.facts();
    const results = [...copy.results].sort((a, b) => a.position - b.position);
    const covered = new Set(results.flatMap((step) => step.covers));

    // Les lignes pas encore envoyées sont les dernières, comme pour le moteur.
    const order = (row) => `${row.recorded_at ?? "~"} ${row.noted_at}`;
    const latest = (kind) =>
      facts.choices.filter((row) => row.kind === kind).reduce((last, row) => (last && order(last) > order(row) ? last : row), null)?.value ?? null;

    // Dernière évaluation de chaque performance : celle du serveur, puis l'aperçu
    // de ce qu'il n'a pas encore calculé.
    const assessments = new Map();
    [...results, ...Engine.steps(facts, results).steps].forEach((step) =>
      step.assessments.forEach((entry) => assessments.set(entry.performance_id, entry)),
    );
    const withdrawals = new Map(
      facts.choices.filter((row) => row.kind === "withdrawal").map((row) => [row.performance_id, row.value]),
    );
    const isAlive = (row) => !row.refused && !row.erased && !withdrawals.has(row.id);
    const sameMark = (a, b) =>
      ["event", "performed_on", "seconds", "load_kg", "body_weight_kg", "age", "category"].every((key) => (a[key] ?? null) === (b[key] ?? null));

    const performances = copy.performances
      .map((row) => {
        const assessment = assessments.get(row.id) ?? null;
        const reasons = (assessment?.reasons ?? []).filter((reason) => {
          // Le double a pu être retiré depuis cette évaluation.
          if (reason === "duplicate") return copy.performances.some((other) => other.id !== row.id && isAlive(other) && sameMark(other, row));
          // Aucun temps HYROX n'a de référentiel : la page le dit une fois.
          return reason !== "no-reference" || RANKED.includes(row.discipline);
        });
        return {
          row,
          assessment,
          reasons,
          withdrawal: withdrawals.get(row.id) ?? null,
          isAlive: isAlive(row),
          isCovered: covered.has(row.id),
        };
      })
      .sort((a, b) => b.row.performed_on.localeCompare(a.row.performed_on) || b.row.noted_at.localeCompare(a.row.noted_at));

    return {
      outdated: copy.outdated,
      facts,
      results,
      performances,
      category: latest("category")?.category ?? null,
      distances: EVENTS.running.filter((event) => latest("distances")?.events?.includes(event)),
      disciplines: Object.fromEntries(Object.keys(DISCIPLINES).map((key) => [key, readDiscipline(key, facts, results)])),
      rejectedChoices: copy.choices.filter((row) => row.refused || row.erased),
    };
  }

  // Performances qui comptent déjà : le moteur leur compare la nouvelle saisie.
  const previousOf = (data, event, exceptId) =>
    data.performances
      .filter(({ row, isAlive, assessment }) => row.event === event && row.id !== exceptId && isAlive && ["normal", "confirmed"].includes(assessment?.control))
      .map(({ row }) => row);

  // Nouveaux seuils proposés à un membre qui en suit d'autres.
  function newVersion(data, discipline) {
    const { version, state, status } = data.disciplines[discipline].standing;
    const offered = offeredVersion(discipline);
    if (!version || !offered || status === "none") return null;
    return offered.version === version && offered.state === state ? null : offered;
  }

  // ---- Présentation d'un résultat --------------------------------------------
  // `kind` : une des quatre présentations, ou null s'il n'y a pas de niveau. Un
  // rang définitif demande une version officielle, des seuils confirmés et un
  // calcul du serveur.
  function present(pair, isValidated) {
    const best = pair?.indicative ?? pair?.definitive ?? null;
    if (!best) return null;
    if (!isValidated) return { ...best, kind: "attente", other: null };
    if (!pair.definitive) return { ...best, kind: "indicatif", other: null };
    return { ...pair.definitive, kind: "definitif", other: pair.indicative };
  }
  const presentEvent = (data, event) => {
    const { standing, isEventValidated } = data.disciplines[disciplineOf(event)];
    return present(standing.events[event], isEventValidated(event));
  };

  // Titre, étiquette et explication du classement d'une discipline.
  function headline(data, discipline) {
    const { standing, official, isValidated } = data.disciplines[discipline];
    const { status, reasons, required, missing, tendency } = standing;
    const none = (title, pill, text) => ({ kind: null, rank: null, title, pill, text });
    if (status === "unavailable") {
      const pill = { "too-young": "À partir de 18 ans", "newer-engine": "À actualiser", "unknown-version": "À actualiser" }[reasons[0]];
      return none("Pas encore de rang", pill ?? "Référentiel indisponible", reasonText(reasons[0]));
    }
    if (status === "none") {
      const isEmpty = !data.performances.some(({ row, isAlive }) => isAlive && row.discipline === discipline);
      if (reasons[0] === "no-distances" && !isEmpty) return none("Pas encore de rang", "Distances à choisir", REASONS["no-distances"]);
      const isWaiting = Object.values(standing.events).some(({ reason }) => reason === "needs-confirmation");
      return none("Non évalué", null, isWaiting ? REASONS["needs-confirmation"] : "Ajoute tes records dans « Mes données » : ton rang se calcule tout seul.");
    }
    if (status === "partial") {
      const unit = discipline === "running" ? "distance" : "mouvement";
      const done = required.length - missing.length;
      return {
        ...tendency,
        kind: "tendance",
        title: tendency.rank ? rankName(tendency.rank) : "En route vers Bronze",
        pill: KINDS.tendance,
        text: `Provisoire : ${plural(done, unit)} sur ${required.length}. Il manque ${enumerate(missing.map((event) => `ton ${inSentence(event)}`))}, la tendance peut changer.`,
        isWaiting: !isValidated,
      };
    }
    const shown = present(standing.global, isValidated);
    const kept = official?.global?.definitive;
    const names = required.map((event) => EVENT_NAMES[event]);
    return {
      ...shown,
      title: shown.rank ? rankName(shown.rank) : "En route vers Bronze",
      pill: KINDS[shown.kind],
      text: discipline === "running" ? `Sur ${enumerate(names)}` : "Sur les trois mouvements",
      // Un rang définitif n'est jamais caché, et inversement.
      note:
        shown.kind === "definitif" && shown.other
          ? `${rankName(shown.other.rank)}, indicatif`
          : shown.kind === "attente" && kept?.rank
            ? `Rang définitif actuel : ${rankName(kept.rank)}`
            : null,
    };
  }

  // Où en est l'enregistrement d'une performance.
  function syncText({ row, isCovered }, isFailed) {
    if (row.refused) return `Ton compte a refusé cette performance (code ${row.refused}) : elle n'est que sur cet appareil et ne compte pas.`;
    if (row.erased) return "Effacée de ton compte depuis un autre appareil : elle ne compte plus.";
    if (!row.recorded_at) return "Gardé sur cet appareil, pas encore dans ton compte.";
    if (!RANKED.includes(row.discipline)) return "Enregistré dans ton compte.";
    if (isCovered) return "Résultat validé.";
    return isFailed
      ? "Validation impossible pour l'instant. Ta performance est gardée."
      : "En attente de validation. Ton résultat sera recalculé dès que possible.";
  }

  // ---- Éléments --------------------------------------------------------------
  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = text;
    return node;
  }
  function button(text, className, onClick) {
    const node = el("button", className, text);
    node.type = "button";
    node.addEventListener("click", onClick);
    return node;
  }
  function link(text, href, className = "ranking-link") {
    const node = el("a", className, text);
    node.href = href;
    return node;
  }
  // Badge et son contour. Décoratif : le rang et l'étiquette sont toujours écrits.
  function badge(discipline, rank, kind) {
    const node = el("span", `ranking-badge ${kind ? `is-${kind}` : "is-empty"} ${rank ? `rank-${rank}` : ""}`.trim());
    node.dataset.sport = discipline;
    node.setAttribute("aria-hidden", "true");
    node.append(el("span", "ranking-badge-mark"));
    return node;
  }
  function progress(result, name) {
    const percent = nextRank(result.rank) ? percentOf(result.level) : 100;
    const track = el("div", "progress-track");
    track.setAttribute("role", "progressbar");
    track.setAttribute("aria-label", name);
    track.setAttribute("aria-valuemin", "0");
    track.setAttribute("aria-valuemax", "100");
    track.setAttribute("aria-valuenow", String(percent));
    track.setAttribute("aria-valuetext", progressText(result));
    const fill = el("span");
    fill.style.setProperty("--progress", `${percent}%`);
    track.append(fill);
    return track;
  }
  // Liste « libellé / valeur ».
  function facts(rows) {
    const list = el("dl", "ranking-facts");
    rows.filter(([, value]) => value).forEach(([name, value]) => {
      const row = el("div");
      const content = el("dd");
      content.append(value);
      row.append(el("dt", "", name), content);
      list.append(row);
    });
    return list;
  }
  // Une preuve n'est un lien que si c'est une adresse https ; sinon, du texte.
  function proof(text) {
    if (!/^https:\/\/\S+$/.test(text ?? "")) return text || null;
    const node = link(text, text);
    node.target = "_blank";
    node.rel = "noopener noreferrer";
    return node;
  }

  window.LuxaRankingView = Object.freeze({
    DISCIPLINES, RANKED, EVENT_NAMES, CATEGORIES, KINDS, REASONS,
    disciplineOf, inSentence, enumerate, plural,
    formatKg, formatMeters, formatTime, formatMark, formatTarget, formatDay, formatInstant, today,
    rankName, nextRank, percentOf, progressText,
    violationText, reasonText, shortReason, indicativeText,
    offeredVersion, versionLabel, newVersion, read, previousOf, presentEvent, headline, syncText,
    el, button, link, badge, progress, facts, proof,
  });
})();
