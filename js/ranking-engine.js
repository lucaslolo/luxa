// Moteur des classements LUXA FIT : calculs purs, partagés par le navigateur
// (aperçu) et le serveur (résultat officiel, lot K-5a).
//
// - Aucune page, aucun stockage, aucun réseau, aucune heure lue : tout ce qui
//   varie est un paramètre. Mêmes entrées, même résultat, partout.
// - Les objets reçus ne sont jamais modifiés.
// - Le moteur renvoie des clés (« too-young »), jamais de texte à afficher.
// - Un résultat calculé dans le navigateur est un APERÇU. Seul le serveur, qui
//   recalcule depuis les faits enregistrés, produit un résultat officiel.
// - Indépendant de performance.js (niveaux d'entraînement).
//
// Chargé après ranking-reference.js. Règles : docs/superpowers/specs/
// 2026-12-21-classements/k2/calculation-engine.md ; mode d'emploi : k3/.
(() => {
  // À augmenter à chaque changement de calcul : les résultats officiels gardent
  // ce numéro, et le serveur ajoute une étape « recalculation » si besoin.
  const ENGINE = 1;

  // Bornes du format (les mêmes qu'en base), pas un jugement sur la performance.
  const MAX_SECONDS = 359999; // 99:59:59
  const MAX_LOAD = 1000;
  const RULES = 1; // version du formulaire de conditions
  const DAY = 86400000;

  const STATUS_ORDER = [
    "confirmed",
    "provisional",
    "to-confirm",
    "unavailable",
  ];
  const LOADED_STATIONS = [
    "sledPush",
    "sledPull",
    "farmersCarry",
    "sandbagLunges",
    "wallBalls",
  ];
  const SLED_SETUP = ["surface", "sledModel", "totalLoadKg", "lengthM"];
  // Motifs qui ne viennent pas du membre : aucun seuil n'existe pour ce cas.
  const NO_THRESHOLD = [
    "too-young",
    "age-out-of-range",
    "weight-out-of-range",
    "no-reference",
  ];

  const isObject = (value) =>
    value !== null && typeof value === "object" && !Array.isArray(value);
  const has = (object, key) =>
    isObject(object) &&
    typeof key === "string" &&
    Object.prototype.hasOwnProperty.call(object, key);
  const list = (value) => (Array.isArray(value) ? value : []);
  const last = (values) => values[values.length - 1];
  const between = (value, [min, max]) => value >= min && value <= max;
  const isPositive = (value) => Number.isFinite(value) && value > 0;
  const isText = (value) => typeof value === "string" && value.trim() !== "";
  const compare = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
  // Une faute du code appelant lève une erreur. Une donnée fausse du membre
  // renvoie une raison : elle ne doit jamais bloquer la page ou le serveur.
  const demand = (condition, message) => {
    if (!condition) throw new TypeError(`LuxaRankingEngine : ${message}`);
  };

  // ---------- Dates ----------

  // Jour « AAAA-MM-JJ » en nombre de jours, null si la date n'existe pas. Chaque
  // performance est comparée à toutes les précédentes : une date n'est lue
  // qu'une fois.
  const days = new Map();
  function dayNumber(text) {
    if (!days.has(text)) days.set(text, readDay(text));
    return days.get(text);
  }
  function readDay(text) {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
    if (!match) return null;
    const [year, month, day] = match.slice(1).map(Number);
    const time = Date.UTC(year, month - 1, day);
    return new Date(time).toISOString().slice(0, 10) === text
      ? time / DAY
      : null;
  }

  // Horodatage en microsecondes. Date.parse les perdrait, et l'ordre de deux
  // lignes enregistrées ensemble en dépend. Sans date lisible : Infinity, donc
  // après toutes les autres.
  function instant(text) {
    const match =
      /^(\d{4})-(\d\d)-(\d\d)[T ](\d\d):(\d\d):(\d\d)(?:\.(\d{1,6})\d*)?(?:Z|([+-])(\d\d):?(\d\d)?)$/.exec(
        text,
      );
    if (!match || dayNumber(match[0].slice(0, 10)) === null) return Infinity;
    const [year, month, day, hour, minute, second] = match
      .slice(1, 7)
      .map(Number);
    if (hour > 23 || minute > 59 || second > 59) return Infinity;
    const micros = Number((match[7] ?? "").padEnd(6, "0"));
    const offset =
      (match[8] === "-" ? -1 : 1) *
      (Number(match[9] ?? 0) * 60 + Number(match[10] ?? 0));
    return (
      Date.UTC(year, month - 1, day, hour, minute - offset, second) * 1000 +
      micros
    );
  }

  // ---------- Contrôle : règles objectives ----------

  // Données absentes ou impossibles : la saisie est refusée.
  function formatErrors(performance, events, today) {
    if (!isObject(performance)) return ["invalid-performance"];
    const { discipline, event, category, age, conditions } = performance;
    const errors = [];
    if (!has(events, discipline) || !events[discipline].includes(event))
      return ["unknown-event"];
    if (category !== "homme" && category !== "femme")
      errors.push("invalid-category");
    if (!Number.isInteger(age) || !between(age, [14, 99]))
      errors.push("invalid-age");

    // Sans heure lisible, une date future passerait inaperçue.
    const recorded = instant(performance.recorded_at ?? performance.noted_at);
    const isDated = Number.isFinite(recorded);
    if (!isDated) errors.push("invalid-timestamp");
    const day = dayNumber(performance.performed_on);
    if (day === null || day < 0) errors.push("invalid-date");
    else {
      // Même tolérance qu'en base : un jour, car le serveur est en UTC.
      const limit = dayNumber(today) ?? Math.floor(recorded / (DAY * 1000)) + 1;
      if (day > limit) errors.push("future-date");
    }

    if (discipline === "strength") {
      const { load_kg: load, body_weight_kg: weight } = performance;
      if (!isPositive(load) || load > MAX_LOAD || !Number.isInteger(load * 2))
        errors.push("invalid-result");
      if (
        !Number.isFinite(weight) ||
        !between(weight, [30, 300]) ||
        Math.round(weight * 10) / 10 !== weight
      )
        errors.push("invalid-weight");
    } else if (
      !Number.isInteger(performance.seconds) ||
      !between(performance.seconds, [1, MAX_SECONDS])
    )
      errors.push("invalid-result");

    if (
      discipline === "hyrox" &&
      (!["isolated", "competition"].includes(performance.context) ||
        !["open", "pro"].includes(performance.division))
    )
      errors.push("invalid-context");

    const answers = {
      running: () =>
        isText(conditions.surface) &&
        [
          conditions.fullDistance,
          conditions.elapsedTime,
          conditions.downhill,
        ].every((answer) => typeof answer === "boolean"),
      strength: () =>
        Number.isInteger(conditions.reps) &&
        conditions.reps >= 1 &&
        isText(conditions.bar) &&
        isText(conditions.gear) &&
        [conditions.fullRange, conditions.assisted].every(
          (answer) => typeof answer === "boolean",
        ),
      hyrox: () => typeof conditions.fullStation === "boolean",
    };
    if (
      !isObject(conditions) ||
      conditions.rules !== RULES ||
      !answers[discipline]()
    )
      errors.push("missing-conditions");
    // « "true" » en texte ne doit pas passer pour un résultat non estimé.
    else if (![undefined, null, true, false].includes(conditions.estimated))
      errors.push("invalid-conditions");
    return errors;
  }

  // Conditions non respectées : enregistrée, mais jamais classée.
  function ruleViolations({ discipline, event, context, conditions }) {
    const broken = [];
    // Seul un résultat réellement réalisé compte : ni 1RM ni chrono estimé.
    if (conditions.estimated === true) broken.push("estimated");
    if (discipline === "running") {
      if (!["road", "track"].includes(conditions.surface))
        broken.push("surface");
      if (!conditions.fullDistance) broken.push("partial-distance");
      if (!conditions.elapsedTime) broken.push("pauses-removed");
      if (conditions.downhill) broken.push("downhill");
    } else if (discipline === "strength") {
      if (conditions.bar !== "straight") broken.push("bar");
      if (conditions.gear !== "raw") broken.push("gear");
      if (!conditions.fullRange) broken.push("partial-range");
      if (conditions.assisted) broken.push("assisted");
    } else {
      if (!conditions.fullStation) broken.push("partial-station");
      if (!isText(conditions.season)) broken.push("missing-season");
      if (LOADED_STATIONS.includes(event) && !isPositive(conditions.loadKg))
        broken.push("missing-load");
      if (
        event.startsWith("sled") &&
        context === "isolated" &&
        !(
          isText(conditions.surface) &&
          isText(conditions.sledModel) &&
          isPositive(conditions.totalLoadKg) &&
          isPositive(conditions.lengthM)
        )
      )
        broken.push("missing-sled");
    }
    return broken;
  }

  // Deux performances se comparent dans la même épreuve, la même catégorie et,
  // en HYROX, exactement dans les mêmes conditions.
  const comparisonKey = ({
    discipline,
    event,
    category,
    context,
    division,
    conditions,
  }) =>
    JSON.stringify([
      discipline,
      event,
      category,
      ...(discipline === "hyrox"
        ? [
            context,
            division,
            ...["loadKg", ...SLED_SETUP].map((key) => conditions[key] ?? null),
          ]
        : []),
    ]);

  // ---------- Formules (jamais modifiées une fois une version officielle) ----------

  // Valeur interpolée entre deux points [âge, valeur], constante aux extrémités.
  function interpolate(points, age) {
    if (age <= points[0][0]) return points[0][1];
    for (let i = 1; i < points.length; i++) {
      const [x0, y0] = points[i - 1];
      const [x1, y1] = points[i];
      if (age <= x1) return y0 + ((y1 - y0) * (age - x0)) / (x1 - x0);
    }
    return last(points)[1];
  }

  // Chaque formule renvoie des ENTIERS, comparés sans arrondi intermédiaire :
  // reached dit si un pourcentage (en millièmes) est atteint, ratioOf donne ce
  // pourcentage en fraction. Tous les produits restent sous 2^53, donc exacts.
  const FORMULAS = {
    // p = référence × 100 ÷ temps
    "road-time-1": (version, { event, category, age }) => {
      const reference = version.events[event][category][age - version.ages[0]];
      return {
        percents: version.percents,
        reached: ({ seconds }, thousandths) =>
          reference * 100000 >= thousandths * seconds,
        ratioOf: ({ seconds }) => [reference * 100000, seconds],
        target: (thousandths) => ({
          seconds: Math.floor((reference * 100000) / thousandths),
        }),
      };
    },
    // p = charge × 100 ÷ référence ; référence arrondie au milligramme, pour
    // qu'une différence de Math.exp entre deux moteurs JavaScript n'ait aucun
    // effet sur un rang.
    "lift-cubic-1": (version, { event, category, age, bodyWeight }) => {
      const { curve, ageFactor, chad } = version.events[event][category];
      const [a, b, c, d] = curve;
      // Après son maximum, la courbe reste constante.
      const top = c * c - 3 * b * d;
      const x = Math.min(
        Math.log(bodyWeight / 80),
        d < 0 && top > 0 ? (-c - Math.sqrt(top)) / (3 * d) : Infinity,
      );
      const reference = Math.round(
        Math.exp(a + b * x + c * x * x + d * x * x * x) *
          interpolate(ageFactor, age) *
          1e6,
      );
      return {
        percents: [...version.percents, interpolate(chad, age)],
        reached: ({ load_kg: load }, thousandths) =>
          load * 1e11 >= reference * thousandths,
        ratioOf: ({ load_kg: load }) => [load * 1e11, reference],
        target: (thousandths) => ({
          loadKg: Math.ceil((reference * thousandths) / 5e10) / 2,
        }),
      };
    },
  };
  const thousandths = (percent) => Math.round(percent * 1000);

  // ---------- Fractions exactes ----------

  // Un niveau est une fraction [numérateur, dénominateur] d'entiers BigInt. Une
  // moyenne en nombres à virgule peut tomber du mauvais côté d'un rang ; celle-ci
  // est exacte, sans aucune tolérance.
  const meanOf = (fractions) => {
    const [top, bottom] = fractions.reduce(
      ([a, b], [c, d]) => [a * d + c * b, b * d],
      [0n, 1n],
    );
    return [top, bottom * BigInt(fractions.length)];
  };
  const floorOf = ([top, bottom]) => Number(top / bottom);
  // Six décimales, arrondi vers le bas : ne jamais montrer 5,0 à qui n'est pas
  // Champion.
  const shorten = ([top, bottom]) => Number((top * 1000000n) / bottom) / 1e6;

  // JSON aux clés triées : la base ne garde pas l'ordre des clés.
  const canonical = (value) =>
    JSON.stringify(value, (key, entry) =>
      isObject(entry)
        ? Object.fromEntries(
            Object.entries(entry).sort(([a], [b]) => compare(a, b)),
          )
        : entry,
    );

  // États possibles d'une version, avec leurs dates. Tout autre état est une
  // erreur du référentiel : il ne doit jamais passer pour « officiel ».
  function isValidState(entry) {
    if (!isObject(entry)) return false;
    const from = instant(entry.officialFrom);
    const until = instant(entry.supersededAt);
    return (
      {
        candidate: !("officialFrom" in entry) && !("supersededAt" in entry),
        official: from < Infinity && !("supersededAt" in entry),
        superseded: from < until && until < Infinity,
      }[entry.state] === true
    );
  }

  function create(reference) {
    const {
      RANKS,
      EVENTS,
      VERSIONS,
      STATES,
      ALERTS,
      CURRENT_ALERTS,
      LIMITS,
      CURRENT_LIMITS,
    } = reference;
    demand(has(ALERTS, CURRENT_ALERTS), "CURRENT_ALERTS inconnu");
    demand(has(LIMITS, CURRENT_LIMITS), "CURRENT_LIMITS inconnu");
    Object.keys(VERSIONS).forEach((id) =>
      demand(has(STATES, id) && isValidState(STATES[id]), `état de ${id}`),
    );
    const rankName = (index) => (index > 0 ? RANKS[index - 1] : null);
    const disciplineOf = (event) =>
      Object.keys(EVENTS).find((key) => EVENTS[key].includes(event)) ?? null;
    const versionFor = (discipline, id) =>
      has(VERSIONS, id) && VERSIONS[id].discipline === discipline
        ? VERSIONS[id]
        : null;
    const isRanked = (discipline) =>
      Object.values(VERSIONS).some((entry) => entry.discipline === discipline);
    const demandDiscipline = (discipline) =>
      demand(has(EVENTS, discipline), `discipline inconnue : ${discipline}`);
    const demandVersion = (discipline, id) =>
      demand(
        versionFor(discipline, id),
        `version inconnue pour ${discipline} : ${id}`,
      );

    // ---------- Performances impossibles ----------

    // « impossible-result » : au-delà de la limite, jamais classée.
    // « above-record » : au-delà du record, à vérifier par une personne.
    function beyondRecord(performance) {
      const { discipline, event, category, conditions } = performance;
      const limits = LIMITS[CURRENT_LIMITS][discipline]?.[event]?.[category];
      if (!limits) return null;
      if (discipline === "running") {
        const { seconds } = performance;
        if (seconds < limits.limit) return "impossible-result";
        const record = limits[conditions.surface] ?? limits.road;
        return seconds < record ? "above-record" : null;
      }
      const { load_kg: load, body_weight_kg: weight } = performance;
      const [, record, limit] = limits.find(([heaviest]) => weight <= heaviest);
      if (load > limit) return "impossible-result";
      return load > record ? "above-record" : null;
    }
    // Toutes les règles objectives : conditions, puis limite.
    const violationsOf = (performance) => [
      ...ruleViolations(performance),
      ...(beyondRecord(performance) === "impossible-result"
        ? ["impossible-result"]
        : []),
    ];

    // ---------- Seuils ----------

    // Statut d'un seuil : la règle la plus prudente qui s'applique.
    function statusOf(version, { event, category, age, bodyWeight }, rank) {
      const matching = version.statuses.filter(
        (rule) =>
          (!rule.events || rule.events.includes(event)) &&
          (!rule.category || rule.category === category) &&
          (!rule.ranks || rule.ranks.includes(rank)) &&
          (!rule.ages || between(age, rule.ages)) &&
          (!rule.weights ||
            (bodyWeight > rule.weights[0] && bodyWeight <= rule.weights[1])),
      );
      if (!matching.length) return "unavailable";
      return STATUS_ORDER[
        Math.max(...matching.map((rule) => STATUS_ORDER.indexOf(rule.status)))
      ];
    }

    // Seuils d'une situation, ou la raison de leur absence.
    function scale(event, situation, versionId) {
      const version = versionFor(disciplineOf(event), versionId);
      if (!version) return { reason: "no-reference" };
      const { category, age, bodyWeight } = situation;
      if (category !== "homme" && category !== "femme")
        return { reason: "invalid-category" };
      if (!Number.isInteger(age)) return { reason: "invalid-age" };
      if (age < version.ages[0]) return { reason: "too-young" };
      if (age > version.ages[1]) return { reason: "age-out-of-range" };
      if (version.weights) {
        if (!Number.isFinite(bodyWeight)) return { reason: "invalid-weight" };
        if (!between(bodyWeight, version.weights[category]))
          return { reason: "weight-out-of-range" };
      }
      const place = { event, category, age, bodyWeight };
      const formula = FORMULAS[version.formula](version, place);
      const steps = formula.percents.map((percent, k) => ({
        rank: RANKS[k],
        limit: thousandths(percent),
        status: statusOf(version, place, RANKS[k]),
      }));
      if (steps.some((step) => step.status === "unavailable"))
        return { reason: "no-reference" };
      return { ...formula, steps };
    }

    function thresholds(event, situation, versionId) {
      const found = scale(event, situation ?? {}, versionId);
      if (found.reason) return { reason: found.reason };
      return found.steps.map(({ rank, limit, status }) => ({
        rank,
        percent: limit / 1000,
        ...found.target(limit),
        status,
      }));
    }

    // ---------- Niveau d'une performance ----------

    const situationOf = (performance) => ({
      category: performance.category,
      age: performance.age,
      bodyWeight: performance.body_weight_kg,
    });

    // Résultat complet, décimales conservées (usage interne).
    function measure(performance, versionId) {
      const found = scale(
        performance.event,
        situationOf(performance),
        versionId,
      );
      if (found.reason) return { reason: found.reason };
      const { steps } = found;
      let rank = 0;
      while (
        rank < steps.length &&
        found.reached(performance, steps[rank].limit)
      )
        rank++;
      // p = top ÷ bottom, en millièmes de pour cent, comme les seuils.
      const [top, bottom] = found.ratioOf(performance).map(BigInt);
      const at = (k) => BigInt(steps[k - 1].limit);
      let exact = [BigInt(steps.length), 1n];
      if (rank === 0) exact = [top, bottom * at(1)];
      else if (rank < steps.length) {
        const width = bottom * (at(rank + 1) - at(rank));
        exact = [BigInt(rank) * width + top - bottom * at(rank), width];
      }
      const status = steps[Math.max(rank, 1) - 1].status;
      return {
        percent: [top, bottom * 1000n],
        exact,
        // Valeurs approchées : elles servent seulement à trier.
        p: Number(top) / Number(bottom),
        level: Number(exact[0]) / Number(exact[1]),
        rank,
        status,
        nextStatus: steps[Math.min(rank, steps.length - 1)].status,
      };
    }

    const describe = (measured) =>
      measured.reason
        ? { p: null, level: null, rank: null, thresholdStatus: "unavailable" }
        : {
            p: shorten(measured.percent),
            level: shorten(measured.exact),
            rank: rankName(measured.rank),
            thresholdStatus: measured.status,
          };

    function assess(performance, versionId) {
      const errors = formatErrors(performance, EVENTS);
      const broken = errors.length ? errors : violationsOf(performance);
      const measured = broken.length
        ? { reason: broken[0] }
        : measure(performance, versionId);
      const reasons = broken.length
        ? broken
        : measured.reason
          ? [measured.reason]
          : [];
      const version = versionFor(performance?.discipline, versionId);
      return {
        version: version?.id ?? null,
        engine: ENGINE,
        ...describe(measured),
        reasons,
      };
    }

    // ---------- Alertes ----------

    function alertsOf(performance, { version, previous, settings }) {
      const alerts = [];
      const { discipline, event, category } = performance;
      const limits = settings.reference?.[discipline];
      const limit =
        typeof limits === "number" ? limits : limits?.[category]?.[event];
      if (limit) {
        const found = scale(event, situationOf(performance), version);
        if (!found.reason && found.reached(performance, thousandths(limit)))
          alerts.push("reference");
      }

      const day = dayNumber(performance.performed_on);
      const key = comparisonKey(performance);
      const earlier = list(previous).filter(
        (other) =>
          formatErrors(other, EVENTS).length === 0 &&
          other.id !== performance.id &&
          comparisonKey(other) === key &&
          dayNumber(other.performed_on) <= day,
      );
      const { percent, days } = settings.progress;
      const recent = earlier.some(
        (other) => day - dayNumber(other.performed_on) <= days,
      );
      if (recent) {
        const jump =
          discipline === "strength"
            ? performance.load_kg * 100 >
              Math.max(...earlier.map((other) => other.load_kg)) *
                (100 + percent)
            : performance.seconds * 100 <
              Math.min(...earlier.map((other) => other.seconds)) *
                (100 - percent);
        if (jump) alerts.push("progress");
      }
      return alerts;
    }

    // Quatre niveaux : normal, inhabituel (à confirmer par le membre), à vérifier
    // par une personne (au-delà d'un record), rejeté (règle objective).
    // recordable : false si la saisie elle-même est impossible.
    function check(performance, options) {
      const { version, alerts, today } = options ?? {};
      const discipline = performance?.discipline;
      // Sans la bonne version, aucune alerte ne pourrait se déclencher.
      if (has(EVENTS, discipline) && isRanked(discipline))
        demandVersion(discipline, version);
      demand(alerts == null || has(ALERTS, alerts), "jeu d'alertes inconnu");
      demand(today == null || dayNumber(today) !== null, "today illisible");
      return inspect(performance, options ?? {});
    }
    function inspect(performance, { version, previous, alerts, today }) {
      const errors = formatErrors(performance, EVENTS, today);
      const reasons = errors.length ? errors : violationsOf(performance);
      if (reasons.length)
        return {
          control: "rejected",
          recordable: errors.length === 0,
          reasons,
          alerts: [],
        };
      const settings = ALERTS[alerts ?? CURRENT_ALERTS];
      const found = alertsOf(performance, { version, previous, settings });
      const beyond = beyondRecord(performance);
      if (beyond)
        return {
          control: "to-verify",
          recordable: true,
          reasons: [beyond],
          alerts: found,
        };
      return {
        control: found.length ? "unusual" : "normal",
        recordable: true,
        reasons: [],
        alerts: found,
      };
    }

    // ---------- Faits d'un membre ----------

    // Un choix de version compte s'il était possible au moment où il a été
    // enregistré. Seul le référentiel dit quand une version est officielle : une
    // déclaration faite trop tôt reste sans effet, même après la publication, et
    // une version remplacée ne peut plus être choisie.
    function isAllowed(row) {
      const { state, officialFrom, supersededAt } = STATES[row.value.version];
      const recorded = instant(row.recorded_at);
      if (state === "superseded" && recorded >= instant(supersededAt))
        return false;
      if (row.value.state === "candidate") return true;
      return (
        row.value.state === "official" &&
        state !== "candidate" &&
        recorded >= instant(officialFrom)
      );
    }
    const isUnknownVersion = (row) =>
      row.kind === "version" && !has(VERSIONS, row.value.version);

    // Lignes utiles à une discipline, sans doublon, dans l'ordre d'arrivée au
    // serveur (les lignes pas encore envoyées à la fin).
    function readFacts(facts, discipline) {
      const seen = new Set();
      const unique = (rows) =>
        list(rows).filter((row) => {
          if (!isObject(row) || !isText(row.id) || seen.has(row.id))
            return false;
          seen.add(row.id);
          return true;
        });
      const performances = unique(facts?.performances).filter(
        (row) => row.discipline === discipline,
      );
      const known = new Set(performances.map((row) => row.id));
      const useful = {
        category: ({ value }) => ["homme", "femme"].includes(value.category),
        distances: ({ value }) =>
          discipline === "running" && Array.isArray(value.events),
        version: (row) => {
          const id = row.value.version;
          if (row.discipline !== discipline || !isText(id)) return false;
          if (!has(VERSIONS, id)) return true; // inconnue : voir replay
          return VERSIONS[id].discipline === discipline && isAllowed(row);
        },
        confirmation: (row) => known.has(row.performance_id),
        withdrawal: (row) => known.has(row.performance_id),
      };
      const choices = unique(facts?.choices).filter(
        (row) =>
          has(useful, row.kind) && isObject(row.value) && useful[row.kind](row),
      );
      return [...performances, ...choices]
        .map((row) => ({
          row,
          recorded: instant(row.recorded_at),
          noted: instant(row.noted_at),
        }))
        .sort(
          (a, b) =>
            compare(a.recorded, b.recorded) ||
            compare(a.noted, b.noted) ||
            compare(a.row.id, b.row.id),
        );
    }

    // Les lignes d'un même geste portent la même heure d'appareil.
    function groupByGesture(entries) {
      const groups = new Map();
      entries.forEach(({ row, noted }) => {
        const key = Number.isFinite(noted) ? noted : row.id;
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(row);
      });
      return [...groups.values()];
    }

    const newState = (discipline) => ({
      discipline,
      category: null,
      distances: [],
      version: null,
      versionState: null,
      performances: new Map(),
      confirmed: new Set(),
      withdrawn: new Set(),
    });
    const isReady = (state) =>
      state.performances.size > 0 && setupReason(state) === null;
    function setupReason(state) {
      if (!state.category) return "no-category";
      if (!state.version && isRanked(state.discipline)) return "no-version";
      return null;
    }

    // Applique un geste : les choix d'abord, car ils fixent la version et la
    // catégorie des performances ajoutées avec eux. stored : contrôles déjà
    // officiels, gardés même si les réglages des alertes ont changé.
    function apply(state, rows, stored = new Map()) {
      rows.forEach((row) => {
        if (row.kind === "category") state.category = row.value.category;
        else if (row.kind === "distances")
          state.distances = EVENTS.running.filter((event) =>
            row.value.events.includes(event),
          );
        else if (row.kind === "version") {
          if (isUnknownVersion(row)) return; // remplacée depuis : voir replay
          state.version = row.value.version;
          state.versionState = row.value.state;
        } else if (row.kind === "confirmation")
          state.confirmed.add(row.performance_id);
        else if (row.kind === "withdrawal")
          state.withdrawn.add(row.performance_id);
      });
      rows
        .filter((row) => !row.kind)
        .sort(
          (a, b) =>
            compare(a.performed_on, b.performed_on) || compare(a.id, b.id),
        )
        .forEach((row) => {
          const kept = stored.get(row.id);
          const { control, reasons, alerts } = inspect(row, {
            version: state.version,
            // Contrôle déjà officiel : seules les règles objectives sont relues.
            previous: kept
              ? []
              : [...state.performances.values()]
                  .filter(
                    (entry) =>
                      entry.row.event === row.event && isCounted(state, entry),
                  )
                  .map((entry) => entry.row),
          });
          state.performances.set(row.id, {
            row,
            rejected: control === "rejected" ? reasons : null,
            toVerify: control === "to-verify",
            alerts: kept ? [...list(kept.alerts)] : alerts,
            settings: kept?.alertSettings ?? CURRENT_ALERTS,
          });
        });
    }
    const controlOf = (state, { row, rejected, toVerify, alerts }) => {
      if (rejected) return "rejected";
      // La confirmation du membre ne suffit pas.
      if (toVerify) return "to-verify";
      if (!alerts.length) return "normal";
      return state.confirmed.has(row.id) ? "confirmed" : "unusual";
    };
    const isCounted = (state, entry) =>
      !state.withdrawn.has(entry.row.id) &&
      ["normal", "confirmed"].includes(controlOf(state, entry));

    // ---------- Classement ----------

    // Un niveau ne dépend que de la performance et de la version : calculé une
    // fois par version, même si l'historique compte des centaines d'étapes.
    function measureOnce(entry, version) {
      if (entry.measuredWith !== version || !entry.measured) {
        entry.measured = measure(entry.row, version);
        entry.measuredWith = version;
      }
      return entry.measured;
    }

    // Chaque performance avec son niveau et, si elle ne compte pas, pourquoi.
    function evaluate(state) {
      const seen = new Set();
      return [...state.performances.values()].map((entry) => {
        const { row, rejected } = entry;
        const measured = rejected
          ? { reason: rejected[0] }
          : measureOnce(entry, state.version);
        const reasons = [];
        if (state.withdrawn.has(row.id)) reasons.push("withdrawn");
        if (rejected) reasons.push(...rejected);
        else if (measured.reason) reasons.push(measured.reason);
        if (row.category !== state.category) reasons.push("other-category");
        const control = controlOf(state, entry);
        if (control === "to-verify") reasons.push("needs-verification");
        if (control === "unusual") reasons.push("needs-confirmation");
        if (!reasons.length) {
          const twin = JSON.stringify([
            row.event,
            row.performed_on,
            row.seconds,
            row.load_kg,
            row.body_weight_kg,
            row.age,
          ]);
          if (seen.has(twin)) reasons.push("duplicate");
          seen.add(twin);
        }
        return { ...entry, measured, reasons, counts: !reasons.length };
      });
    }

    // Meilleur niveau, puis pourcentage, puis date la plus ancienne.
    const bestOf = (results) =>
      [...results].sort(
        (a, b) =>
          b.measured.level - a.measured.level ||
          b.measured.p - a.measured.p ||
          compare(a.row.performed_on, b.row.performed_on) ||
          compare(a.row.id, b.row.id),
      )[0] ?? null;

    // Un résultat définitif n'est jamais caché par un résultat indicatif : les
    // deux sont donnés, sauf s'ils ont le même rang.
    const pair = (definitive, any, same) => ({
      definitive,
      indicative: any && !(definitive && same) ? any : null,
    });

    function eventResult(state, results, event) {
      const own = results.filter((result) => result.row.event === event);
      const counted = own.filter((result) => result.counts);
      const official = state.versionState === "official";
      const isSolid = ({ measured }) =>
        official && measured.status === "confirmed";
      const best = bestOf(counted);
      const solid = bestOf(counted.filter(isSolid));
      const summary = (result) =>
        result && {
          performance: result.row.id,
          performed_on: result.row.performed_on,
          age: result.row.age,
          bodyWeight: result.row.body_weight_kg ?? null,
          ...describe(result.measured),
        };
      // Pourquoi l'épreuve n'est pas évaluée.
      let reason = null;
      if (!best) {
        const alive = own.filter(
          (result) => !result.reasons.includes("withdrawn"),
        );
        const gap = alive.find(
          ({ reasons }) =>
            reasons.length === 1 && NO_THRESHOLD.includes(reasons[0]),
        );
        const why = [
          "needs-confirmation",
          "needs-verification",
          "other-category",
        ].find((key) => alive.some(({ reasons }) => reasons.includes(key)));
        reason =
          gap?.reasons[0] ??
          why ??
          (alive.length ? "rejected" : "no-performance");
      }
      const marks = counted.map(({ row }) => row.load_kg ?? row.seconds);
      return {
        best,
        // Le global utilise le seuil obtenu et le suivant.
        solidForGlobal: bestOf(
          counted.filter(
            (result) =>
              isSolid(result) && result.measured.nextStatus === "confirmed",
          ),
        ),
        shown: {
          active:
            state.discipline !== "running" || state.distances.includes(event),
          ...pair(
            summary(solid),
            summary(best),
            solid?.measured.rank === best?.measured.rank,
          ),
          // Charge la plus lourde, ou meilleur temps, parmi celles qui comptent.
          mark: marks.length
            ? (state.discipline === "strength" ? Math.max : Math.min)(...marks)
            : null,
          reason,
        },
      };
    }

    // Moyenne exacte. Elle ne vaut 6 (Chad) que si tous les niveaux valent 6.
    const average = (bests) => meanOf(bests.map((best) => best.measured.exact));
    function globalOf(bests) {
      if (!bests.length || bests.some((best) => !best)) return null;
      const mean = average(bests);
      return {
        level: shorten(mean),
        rank: rankName(floorOf(mean)),
        performances: bests.map((best) => best.row.id),
      };
    }

    function standingOf(state) {
      const { discipline } = state;
      const base = {
        discipline,
        category: state.category,
        version: state.version,
        state: state.versionState,
        status: "none", // none, unavailable, partial, indicative, definitive
        extent: "none", // none, partial, complete
        required: [],
        missing: [],
        events: {},
        global: null,
        tendency: null,
        reasons: [],
      };
      if (!state.performances.size)
        return { ...base, reasons: ["no-performance"] };
      const setup = setupReason(state);
      if (setup) return { ...base, reasons: [setup] };
      const results = evaluate(state);

      // HYROX : temps gardés par contexte et par division, sans aucun rang.
      if (!isRanked(discipline)) {
        const series = new Map();
        results
          .filter(({ reasons }) => reasons.join() === "no-reference")
          .forEach(({ row }) => {
            const key = `${row.context} ${row.division}`;
            if (!series.has(key))
              series.set(key, {
                context: row.context,
                division: row.division,
                events: new Set(),
              });
            series.get(key).events.add(row.event);
          });
        return {
          ...base,
          status: series.size ? "unavailable" : "none",
          reasons: series.size ? ["no-reference"] : ["no-performance"],
          series: [...series.keys()].sort().map((key) => {
            const { events, ...group } = series.get(key);
            return {
              ...group,
              events: EVENTS[discipline].filter((event) => events.has(event)),
            };
          }),
        };
      }

      const required =
        discipline === "running" ? state.distances : EVENTS[discipline];
      const found = Object.fromEntries(
        EVENTS[discipline].map((event) => [
          event,
          eventResult(state, results, event),
        ]),
      );
      const standing = {
        ...base,
        required: [...required],
        missing: required.filter((event) => !found[event].best),
        events: Object.fromEntries(
          Object.entries(found).map(([event, { shown }]) => [event, shown]),
        ),
      };
      if (!required.length) return { ...standing, reasons: ["no-distances"] };

      const bests = required.map((event) => found[event].best);
      const evaluated = bests.filter(Boolean);
      if (evaluated.length)
        standing.extent = standing.missing.length ? "partial" : "complete";
      const gaps = standing.missing
        .map((event) => found[event].shown.reason)
        .filter((reason) => NO_THRESHOLD.includes(reason));
      if (gaps.length)
        return {
          ...standing,
          status: "unavailable",
          reasons: [...new Set(gaps)],
        };
      if (!evaluated.length) return standing;
      if (standing.extent === "partial") {
        // Une tendance n'est pas un rang obtenu : elle s'arrête à Champion.
        const mean = average(evaluated);
        return {
          ...standing,
          status: "partial",
          tendency: {
            level: Math.min(shorten(mean), 5.999999),
            rank: rankName(Math.min(floorOf(mean), 5)),
          },
        };
      }
      const any = globalOf(bests);
      const solid = globalOf(
        required.map((event) => found[event].solidForGlobal),
      );
      const global = pair(solid, any, solid?.rank === any.rank);
      return {
        ...standing,
        global,
        status: global.definitive ? "definitive" : "indicative",
      };
    }

    // ---------- Étapes officielles ----------

    // Données gardées pour chaque performance évaluée.
    const record = (state, { row, measured, reasons, counts, ...entry }) => ({
      performance_id: row.id,
      event: row.event,
      category: row.category,
      performed_on: row.performed_on,
      age: row.age,
      body_weight_kg: row.body_weight_kg ?? null,
      load_kg: row.load_kg ?? null,
      seconds: row.seconds ?? null,
      context: row.context ?? null,
      division: row.division ?? null,
      version: state.version,
      state: state.versionState,
      engine: ENGINE,
      ...describe(measured),
      control: controlOf(state, { row, ...entry }),
      alerts: [...entry.alerts],
      alertSettings: entry.settings,
      limitSettings: CURRENT_LIMITS,
      counts,
      reasons,
    });

    function causeOf(rows, isFirst) {
      if (isFirst) return "performance";
      const ids = new Set(rows.map((row) => row.id));
      const causes = new Set();
      rows.forEach((row) => {
        if (!row.kind) causes.add("performance");
        else if (row.kind === "withdrawal")
          causes.add(
            row.value.reason === "correction" ? "correction" : "withdrawal",
          );
        else if (row.kind !== "confirmation" || !ids.has(row.performance_id))
          causes.add(row.kind);
      });
      // Une correction ajoute la nouvelle performance dans le même geste.
      const replaced = rows.some(
        (row) => row.kind === "withdrawal" && ids.has(row.value.replacedBy),
      );
      if (replaced && causes.has("correction")) causes.delete("performance");
      return causes.size === 1 ? [...causes][0] : "batch";
    }

    // Rejoue les étapes déjà officielles, puis calcule les suivantes.
    function replay(facts, discipline, official) {
      const entries = readFacts(facts, discipline);
      const state = newState(discipline);
      const done = list(official)
        .filter((step) => step?.discipline === discipline)
        .sort((a, b) => a.position - b.position);
      const steps = [];
      const push = (cause, covers, assessments, standing) =>
        steps.push({
          discipline,
          position: (last(done)?.position ?? 0) + steps.length + 1,
          cause,
          covers,
          reference_version: state.version,
          reference_state: state.versionState,
          engine_version: ENGINE,
          assessments,
          standing,
        });
      const blocked = (reason) => ({ state, steps: [], pending: reason });

      // Étapes écrites par un moteur plus récent (retour arrière, vieil onglet) :
      // les recalculer remettrait l'ancienne règle. Rien n'est écrit.
      if (done.some((step) => step.engine_version > ENGINE))
        return blocked("newer-engine");
      // La version en vigueur est inconnue de ce moteur : plus récente que lui, ou
      // fausse. Un choix valide fait ensuite débloque la discipline.
      const chosen = last(entries.filter(({ row }) => row.kind === "version"));
      if (
        (chosen && isUnknownVersion(chosen.row)) ||
        done.some(
          ({ reference_version: id }) => isText(id) && !has(VERSIONS, id),
        )
      )
        return blocked("unknown-version");

      const covered = new Set();
      done.forEach((step) => {
        const covers = new Set(list(step.covers));
        covers.forEach((id) => covered.add(id));
        apply(
          state,
          entries.map(({ row }) => row).filter((row) => covers.has(row.id)),
          new Map(list(step.assessments).map((a) => [a.performance_id, a])),
        );
      });
      const before = last(done);
      if (before && before.engine_version !== ENGINE) {
        const standing = standingOf(state);
        if (canonical(standing) !== canonical(before.standing))
          push(
            "recalculation",
            [],
            evaluate(state).map((result) => record(state, result)),
            standing,
          );
      }

      // Les choix faits avant la première performance rejoignent sa première
      // étape : sans catégorie ni version, il n'y a rien à calculer.
      let waiting = [];
      const trial = newState(discipline);
      const groups = groupByGesture(
        entries.filter(({ row }) => !covered.has(row.id)),
      );
      groups.forEach((rows) => {
        const isFirst = !done.length && !steps.length;
        waiting.push(...rows);
        // Un choix de version inconnu et remplacé depuis n'a aucun effet : il
        // rejoint l'étape suivante, pour ne jamais être appliqué plus tard.
        if (waiting.every(isUnknownVersion)) return;
        const active = waiting.filter((row) => !isUnknownVersion(row));
        if (isFirst) {
          // Seuls la catégorie, la version et le nombre comptent ici : ne pas
          // recontrôler toutes les performances en attente à chaque geste.
          rows.forEach((row) => {
            if (row.kind) apply(trial, [row]);
            else trial.performances.set(row.id, row);
          });
          if (!isReady(trial)) return;
        }
        apply(state, waiting);
        const kinds = new Set(active.map((row) => row.kind ?? "performance"));
        const everything =
          !isFirst && (kinds.has("category") || kinds.has("version"));
        const touched = new Set(
          waiting.map((row) =>
            row.kind === "confirmation" ? row.performance_id : row.id,
          ),
        );
        push(
          causeOf(active, isFirst),
          waiting.map((row) => row.id),
          evaluate(state)
            .filter(
              ({ row }) =>
                touched.has(row.id) ||
                (everything && !state.withdrawn.has(row.id)),
            )
            .map((result) => record(state, result)),
          standingOf(state),
        );
        waiting = [];
      });
      if (waiting.length) {
        apply(state, waiting);
        return {
          state,
          steps,
          pending: state.performances.size ? setupReason(state) : null,
        };
      }
      return { state, steps, pending: null };
    }

    // Nouvelles étapes à enregistrer, au format de la table ranking_results.
    // pending : disciplines qui attendent un choix ou un moteur plus récent.
    function steps(facts, official) {
      demand(official == null || Array.isArray(official), "étapes illisibles");
      const all = Object.keys(EVENTS).map((discipline) => ({
        discipline,
        ...replay(facts, discipline, official),
      }));
      return {
        steps: all.flatMap((result) => result.steps),
        pending: all
          .filter((result) => result.pending)
          .map(({ discipline, pending }) => ({ discipline, reason: pending })),
      };
    }

    // Classement actuel. steps : étapes officielles déjà reçues (facultatif).
    function standing(facts, options) {
      const { discipline, steps: official } = options ?? {};
      demandDiscipline(discipline);
      demand(official == null || Array.isArray(official), "étapes illisibles");
      const { state, pending } = replay(facts, discipline, official);
      const result = standingOf(state);
      return ["unknown-version", "newer-engine"].includes(pending)
        ? { ...result, status: "unavailable", reasons: [pending] }
        : result;
    }

    // Classement avec la version actuelle, puis avec une autre. N'enregistre rien.
    function compareVersions(facts, discipline, versionId, official) {
      demandDiscipline(discipline);
      demandVersion(discipline, versionId);
      const { state } = STATES[versionId];
      demand(state !== "superseded", `version remplacée : ${versionId}`);
      const choice = {
        id: "compare-versions",
        kind: "version",
        discipline,
        value: { version: versionId, state },
      };
      const options = { discipline, steps: official };
      return {
        before: standing(facts, options),
        after: standing(
          { ...facts, choices: [...list(facts?.choices), choice] },
          options,
        ),
      };
    }

    // Plus haut global définitif jamais atteint, avec sa version et sa date,
    // sauf s'il reposait sur une performance retirée depuis.
    function highest(facts, official, discipline) {
      demandDiscipline(discipline);
      const withdrawn = new Set(
        list(facts?.choices)
          .filter((row) => row?.kind === "withdrawal")
          .map((row) => row.performance_id),
      );
      const reached = list(official)
        .filter((step) => step?.discipline === discipline)
        .map((step) => ({ step, global: step.standing?.global?.definitive }))
        .filter(
          ({ global }) =>
            global && !global.performances.some((id) => withdrawn.has(id)),
        )
        .sort(
          (a, b) =>
            b.global.level - a.global.level ||
            a.step.position - b.step.position,
        )[0];
      if (!reached) return null;
      const { step, global } = reached;
      return {
        level: global.level,
        rank: global.rank,
        category: step.standing.category,
        version: step.reference_version,
        position: step.position,
        computed_at: step.computed_at ?? null,
      };
    }

    // ---------- Prochain objectif ----------

    // Seuil suivant de chaque épreuve requise, avec l'âge et le poids actuels.
    // Sans profil : ceux du jour de la meilleure performance (from).
    function next(result, profile) {
      demand(Array.isArray(result?.required), "classement illisible");
      return result.required.flatMap((event) => {
        const { definitive, indicative, mark } = result.events[event];
        const best = indicative ?? definitive;
        const isRunning = disciplineOf(event) === "running";
        const known =
          Number.isInteger(profile?.age) &&
          (isRunning || Number.isFinite(profile?.bodyWeight));
        const source = known ? profile : best;
        if (!source) return [];
        const limits = thresholds(
          event,
          {
            category: result.category,
            age: source.age,
            bodyWeight: source.bodyWeight,
          },
          result.version,
        );
        const target = limits[RANKS.indexOf(best?.rank) + 1];
        if (!target) return [];
        const alreadyDone =
          mark !== null &&
          (isRunning ? mark <= target.seconds : mark >= target.loadKg);
        return [
          {
            event,
            ...target,
            from: known ? "profile" : "performance",
            // Déjà réalisé, mais à un autre âge ou à un autre poids.
            alreadyDone,
          },
        ];
      });
    }

    return Object.freeze({
      ENGINE,
      check,
      assess,
      thresholds,
      standing,
      steps,
      compareVersions,
      highest,
      next,
      // Même moteur avec un autre référentiel : tests et comparaisons.
      withReference: create,
    });
  }

  globalThis.LuxaRankingEngine = create(globalThis.LuxaRankingReference);
})();
