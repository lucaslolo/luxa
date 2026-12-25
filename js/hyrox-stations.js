// Progression des stations HYROX, d'après les temps notés après les séances
// (Lacunes, tours hybrides, simulations) et le jour de la course. Aucune donnée
// propre : tout vient du journal (js/training-log.js), programmes HYROX à une
// ou deux séances par jour confondus.
(() => {
  const Log = window.LuxaTrainingLog;
  if (!Log) throw new Error("La progression des stations nécessite js/training-log.js.");

  // Mêmes clés et même ordre que la course.
  const STATIONS = Object.freeze({
    skiErg: "SkiErg",
    sledPush: "Sled Push",
    sledPull: "Sled Pull",
    burpees: "Burpee Broad Jump",
    row: "Rameur",
    farmersCarry: "Farmers Carry",
    sandbagLunges: "Sandbag Lunges",
    wallBalls: "Wall Balls",
  });
  const KEYS = Object.freeze(Object.keys(STATIONS));
  const PROGRAMS = ["hyrox", "hybrid"];
  // Séances courues à l'allure de la course.
  const RACE_PACE = [["hyrox", "hyrox-run-race"], ["hybrid", "hybrid-race-pace"]];

  const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  };
  const clock = (value) => {
    const total = Math.round(value);
    return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
  };
  const shortDate = (iso) => new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short" }).format(new Date(iso));

  // Part de la station faite d'après le libellé enregistré, et temps équivalent
  // pour la station complète. Les quarts sont prescrits 5 % plus vite que
  // l'allure de course, avec du repos (règle des deux programmes) : même
  // correction ici. Une fraction est donc toujours une estimation.
  function fullTime(item) {
    const { seconds } = item.actual;
    if (item.key.startsWith("race-") || /station complète/.test(item.label)) return { seconds, exact: true };
    // Station trop facile : distance allongée (drill et LONGER, plus bas).
    if (/trois quarts/.test(item.label)) return { seconds: (seconds * 4) / 3, exact: false };
    if (/demi-station/.test(item.label)) return { seconds: seconds * 2, exact: false };
    if (/quart de station/.test(item.label)) return { seconds: seconds * 4, exact: false };
    if (/ · \d+ × /.test(item.label)) return { seconds: (seconds * 4) / 0.95, exact: false };
    return { seconds: seconds * 2, exact: false };
  }

  const itemsOf = (key) =>
    PROGRAMS.flatMap((program) => Log.itemHistory(program, key))
      .filter((item) => item.actual.seconds)
      .sort((a, b) => a.date.localeCompare(b.date));

  // Temps d'une station, du plus ancien au plus récent :
  // [{ date, value (secondes, station complète), exact, race, gap }]
  // gap : écart au temps prévu ce jour-là (−0,05 = 5 % plus vite), ou null.
  function points(key) {
    return [...itemsOf(`station-${key}`), ...itemsOf(`race-${key}`)]
      .map((item) => {
        const { seconds, exact } = fullTime(item);
        return {
          date: item.date,
          value: Math.round(seconds),
          exact,
          race: item.key.startsWith("race-"),
          gap: item.target.seconds ? item.actual.seconds / item.target.seconds - 1 : null,
        };
      })
      .sort((a, b) => a.date.localeCompare(b.date));
  }

  // Allure au kilomètre : séances à l'allure HYROX et moyenne des tours courus
  // le jour de la course.
  function runPoints() {
    const training = RACE_PACE.flatMap(([program, key]) => Log.itemHistory(program, key))
      .map((item) => {
        const speed = item.actual.speed ?? (item.done ? item.target.speed : 0);
        return speed ? { date: item.date, value: Math.round(3600 / speed), exact: true, race: false, gap: item.target.speed ? item.target.speed / speed - 1 : null } : null;
      })
      .filter(Boolean);
    const races = PROGRAMS.flatMap((program) => Log.list(program)).flatMap((session) => {
      const laps = session.items.filter((item) => /^race-run\d$/.test(item.key) && item.actual.seconds);
      if (!laps.length) return [];
      const value = laps.reduce((sum, lap) => sum + lap.actual.seconds, 0) / laps.length;
      const target = laps[0].target.seconds;
      return [{ date: session.date, value: Math.round(value), exact: true, race: true, gap: target ? value / target - 1 : null }];
    });
    return [...training, ...races].sort((a, b) => a.date.localeCompare(b.date));
  }

  // Une ligne par station, puis la course. change : part de temps gagnée
  // (positive) ou perdue entre le premier et le dernier temps.
  function rows() {
    return [...KEYS.map((key) => ({ key, name: STATIONS[key], points: points(key) })), { key: "run", name: "Course (1 km)", points: runPoints() }].map((row) => {
      const first = row.points[0] ?? null;
      const last = row.points.at(-1) ?? null;
      return { ...row, first, last, change: row.points.length > 1 ? 1 - last.value / first.value : null };
    });
  }

  // Course HYROX de Mes données (celle des badges, sinon la dernière ajoutée) :
  // { <station>: secondes, run: moyenne des kilomètres notés }, ou null sans course.
  function raceTimes() {
    const segments = window.LuxaHyroxRaces?.list()[0]?.race.segments.filter(({ seconds }) => seconds);
    if (!segments?.length) return null;
    const runs = segments.filter(({ kind }) => kind === "run");
    const times = Object.fromEntries(segments.filter(({ kind }) => kind !== "run").map(({ id, seconds }) => [id, seconds]));
    if (runs.length) times.run = Math.round(runs.reduce((sum, { seconds }) => sum + seconds, 0) / runs.length);
    return times;
  }

  // ---- Niveau estimé aujourd'hui, en course ---------------------------------------
  // Une station faite à l'entraînement, moins fatigué et souvent par morceaux, va
  // plus vite qu'en course : son temps est allongé de 15 %, et le gain compté sur
  // le temps de la course ne dépasse jamais 15 %. Sans nouveau temps depuis le
  // dernier record HYROX, le temps de la course reste le repère.
  const FRESH = 1.15;
  const MAX_GAIN = 0.15;
  // [{ key, name, race, today }] en secondes, null si rien n'est connu.
  // Course : celle des badges, chargée aussi sur l'accueil (js/hyrox-race-data.js).
  function estimates() {
    const since = Log.lastRecord(["hyrox"])?.at ?? "";
    const segments = window.luxaHyroxRaceData?.getSnapshot().segments ?? [];
    return KEYS.map((key) => {
      const race = segments.find(({ id }) => id === key)?.seconds ?? null;
      const recent = points(key).filter((point) => !point.race && point.date > since).slice(-3);
      const trained = recent.length ? (recent.reduce((sum, { value }) => sum + value, 0) / recent.length) * FRESH : null;
      const today = race && trained ? Math.min(race, Math.max(race * (1 - MAX_GAIN), trained)) : (race ?? trained);
      return { key, name: STATIONS[key], race, today };
    });
  }
  // Secondes gagnées depuis la course : stations, et kilomètres courus au rythme
  // des dernières séances (`speed` : facteur de vitesse). 0 sans course détaillée.
  function gainSince(speed) {
    const segments = window.luxaHyroxRaceData?.getSnapshot().segments ?? [];
    const runs = segments.reduce((sum, { kind, seconds }) => sum + (kind === "run" ? (seconds ?? 0) : 0), 0);
    return estimates().reduce((sum, { race, today }) => sum + (race ? race - today : 0), runs * (1 - 1 / speed));
  }

  const unitOf = (key) => (key === "run" ? "/km" : "");
  const shown = (row, point) => `${point.exact ? "" : "≈ "}${clock(point.value)}${unitOf(row.key)}`;

  function changeText(row) {
    if (!row.last) return "Aucun temps noté";
    if (row.change === null) return "Premier temps noté";
    const gain = row.first.value - row.last.value;
    if (Math.abs(row.change) < 0.01) return "Stable";
    return gain > 0 ? `${clock(gain)} de gagné` : `${clock(-gain)} de perdu`;
  }

  // Temps de la course, et écart du dernier temps d'entraînement. Un temps
  // repris de la course elle-même ne se compare pas à elle.
  function raceText(row, seconds) {
    const text = `En course : ${clock(seconds)}${unitOf(row.key)}`;
    const training = row.points.filter((point) => !point.race).at(-1);
    if (!training) return text;
    const gain = seconds - training.value;
    const about = training.exact ? "" : "≈ ";
    return `${text} · entraînement ${gain ? `${about}${clock(Math.abs(gain))} plus ${gain > 0 ? "rapide" : "lent"}` : "au même temps"}`;
  }

  // Ce que disent les temps : station qui progresse le plus, station à
  // travailler (la plus loin de son temps prévu).
  function findings(list = rows()) {
    const texts = [];
    const improved = list.filter((row) => row.change >= 0.02).sort((a, b) => b.change - a.change)[0];
    if (improved) texts.push(`Plus gros progrès : ${improved.name}, ${clock(improved.first.value - improved.last.value)} de gagné depuis le ${shortDate(improved.first.date)}.`);
    const slow = list.filter((row) => row.last?.gap >= 0.03).sort((a, b) => b.last.gap - a.last.gap)[0];
    if (slow) texts.push(`À travailler en priorité : ${slow.name}, ${Math.round(slow.last.gap * 100)} % plus lent que prévu la dernière fois.`);
    else if (list.some((row) => row.last?.gap !== null && row.last)) texts.push("Tous tes derniers temps sont au niveau prévu, ou meilleurs.");
    return texts;
  }

  function rowText(row) {
    const { last } = row;
    const parts = [`Dernier temps le ${shortDate(last.date)}${last.race ? ", en course" : ""} : ${shown(row, last)}.`];
    if (last.gap !== null) {
      const percent = Math.round(Math.abs(last.gap) * 100);
      parts.push(percent < 1 ? "C'est exactement le temps prévu ce jour-là." : `C'est ${percent} % plus ${last.gap < 0 ? "rapide" : "lent"} que prévu ce jour-là.`);
    }
    if (row.change !== null) {
      const best = row.points.reduce((known, point) => (point.value < known.value ? point : known));
      parts.push(`Meilleur temps, le ${shortDate(best.date)} : ${shown(row, best)}.`);
    } else parts.push("Note un deuxième temps pour voir ta progression.");
    return parts.join(" ");
  }

  // Bloc « Ma progression par station ». `always` : affiché même sans temps
  // noté, avec la marche à suivre ; sinon null. `title` : false si la page a
  // déjà son titre.
  const opened = new Set();
  function panel({ always = false, title = true } = {}) {
    const list = rows();
    const known = list.filter((row) => row.last);
    const race = raceTimes();
    if (!known.length && !always) return null;
    const box = el("section", "station-progress");
    box.setAttribute("aria-label", "Ma progression par station");
    if (title) box.append(el("h3", "", "Ma progression par station"));
    if (!known.length) {
      box.append(el("p", "field-hint", "Quand tu valides une séance, note le temps de tes stations : leur progression s'affiche ici, station par station."));
      if (!race) return box;
    } else box.append(el("p", "field-hint", "D'après les temps que tu notes après tes séances. « ≈ » : fait sur une partie de la station, ramené à la station complète. Touche une station pour voir le détail."));
    if (race) box.append(el("p", "field-hint", "« En course » : les temps de ta course HYROX notés dans Mes données. À l'entraînement, tu es souvent moins fatigué : être plus rapide est normal."));
    const notes = findings(list);
    if (notes.length) {
      const summary = el("ul", "coach-box-list station-progress-findings");
      notes.forEach((text) => summary.append(el("li", "", text)));
      box.append(summary);
    }
    const items = el("ul", "station-progress-list");
    list.forEach((row) => {
      const item = el("li", `station-progress-item${row.last ? "" : " is-empty"}`);
      item.dataset.station = row.key;
      const trend = row.change === null || Math.abs(row.change) < 0.01 ? "" : row.change > 0 ? " is-better" : " is-worse";
      const cells = [
        el("span", "station-progress-name", row.name),
        el("strong", "station-progress-time", row.last ? shown(row, row.last) : "—"),
        el("span", `station-progress-change${trend}`, changeText(row)),
      ];
      if (race?.[row.key]) cells.push(el("span", "station-progress-race", raceText(row, race[row.key])));
      if (!row.last) {
        item.append(...cells);
        items.append(item);
        return;
      }
      const details = el("details", "station-progress-details");
      const summary = el("summary", "station-progress-summary");
      summary.append(...cells);
      details.append(summary);
      // Contenu construit à l'ouverture, et gardé ouvert après un recalcul.
      const fill = () => {
        if (details.childElementCount > 1) return;
        details.append(el("p", "", rowText(row)));
        const chart = row.points.length > 1 ? window.LuxaTrainingCharts?.chart({
          title: `${row.name} · ${row.key === "run" ? "allure" : "temps pour la station complète"}`,
          points: row.points,
          format: (value) => `${clock(value)}${unitOf(row.key)}`,
          lowerIsBetter: true,
          unit: row.key === "run" ? "Allure" : "Temps",
          gainUnit: row.key === "run" ? "s/km" : "s",
        }) : null;
        if (chart) details.append(chart);
      };
      if (opened.has(row.key)) {
        details.open = true;
        fill();
      }
      summary.addEventListener("click", fill);
      details.addEventListener("toggle", () => {
        if (!details.isConnected) return;
        if (details.open) {
          fill();
          opened.add(row.key);
        } else opened.delete(row.key);
      });
      item.append(details);
      items.append(item);
    });
    box.append(items);
    return box;
  }

  // ---------- Station trop facile (LuxaTrainingLog.stationEase) ----------
  // Les deux programmes HYROX rendent alors la station plus exigeante :
  // - travail ciblé : moins de récupération (niveau 1), puis des répétitions
  //   deux fois plus longues à l'allure de course, un peu moins nombreuses
  //   (niveau 2) ;
  // - tours enchaînés, déjà sans pause : trois quarts de station au lieu de la
  //   moitié.
  const LONGER = Object.freeze({
    skiErg: "750 m",
    sledPush: "37,5 m",
    sledPull: "37,5 m",
    burpees: "60 m",
    row: "750 m",
    farmersCarry: "150 m",
    sandbagLunges: "75 m",
    wallBalls: "75 répétitions",
  });
  const NOTES = Object.freeze({
    rest: "Trop facile pour toi : récupération raccourcie.",
    reps: "Trop facile pour toi : répétitions deux fois plus longues.",
    lap: "Trop facile pour toi : station allongée.",
  });
  const SHORTER_REST = { "90 s": "60 s", "60 s": "40 s", "1 min": "40 s", "45 s": "30 s" };
  // Répétitions d'une station : { sets, distance, time (temps d'une répétition
  // d'après celui de la station complète), rest, mark (à garder dans le libellé, lu par fullTime), note }.
  function drill(ease, { sets, rest, quarter, half }) {
    if (ease === 2) return { sets: Math.ceil(sets * 0.6), distance: half, time: (full) => full / 2, rest, mark: " (demi-station)", note: NOTES.reps };
    const base = { sets, distance: quarter, time: (full) => (full / 4) * 0.95, rest, mark: "", note: "" };
    return ease === 1 && SHORTER_REST[rest] ? { ...base, rest: SHORTER_REST[rest], note: NOTES.rest } : base;
  }
  // Station d'un tour enchaîné : { distance, share, label, note }.
  function lap(ease, key, half) {
    if (ease) return { distance: LONGER[key], share: 0.75, label: `trois quarts (${LONGER[key]})`, note: NOTES.lap };
    return { distance: half, share: 0.5, label: half, note: "" };
  }
  // Séance déjà validée : son tableau garde ce qui a été noté (volume, temps,
  // charge), comme « Modifier ma séance ». Les temps enregistrés ne changent que
  // les séances suivantes. `baseRest` : récupération d'un travail ciblé, avant
  // tout raccourcissement.
  const PRESCRIBED = / · (?:trois quarts \(|quart de station \()?([^·]+?)\)?(?: \(demi-station\))?(?: en | à | · prévu )([^·]+)$/;
  function recorded({ program, plan, week, day }, rows) {
    const saved = Log.get(program, plan, week, day);
    if (!saved) return rows;
    return rows.map((row) => {
      const item = row.track && saved.items.find((entry) => entry.key === row.track.key);
      // Footing ou sortie longue : durée et allure prévues ce jour-là.
      const minutes = item?.key.endsWith("-easy") && item.target.speed ? item.label.match(/ · (\d+ min)$/)?.[1] : null;
      if (minutes) {
        if (item.label === row.track.label && Math.abs(item.target.speed - row.track.target.speed) < 0.01) return row;
        return { ...row, dose: minutes, intensity: `facile ${clock(3600 / item.target.speed)}/km`, note: "", track: { ...row.track, label: item.label, target: item.target } };
      }
      const was = item?.label.match(PRESCRIBED);
      const now = row.track?.label.match(PRESCRIBED);
      if (!was || !now || item.label === row.track.label) return row;
      const kept = { ...row, dose: row.dose.replace(now[1], was[1]), intensity: row.intensity.replace(now[2], was[2]), note: "" };
      if (item.kind !== "time") return kept;
      const longer = /demi-station|trois quarts/.test(item.label);
      const shorter = !longer && row.baseRest && item.target.factor <= 0.9 && Log.stationEase(program, item.key, saved.date) === 1 && SHORTER_REST[row.baseRest];
      return {
        ...kept,
        rest: shorter || row.baseRest || row.rest,
        note: [window.LuxaSessionTracker.timeNote(item.target.factor ?? 1), shorter ? NOTES.rest : longer ? (row.baseRest ? NOTES.reps : NOTES.lap) : ""].filter(Boolean).join(" "),
      };
    });
  }
  // Stations rendues plus exigeantes, pour le résumé du programme.
  const easyStations = (program) => KEYS.filter((key) => Log.stationEase(program, `station-${key}`)).map((key) => STATIONS[key]);

  // ---- Course rapide et tours sous fatigue (`config.mixFrom`) -------------------
  // Semaines de charge, tour à tour : 4 × 4 min, puis des fractions qui
  // s'allongent (`step` : avancée du plan, 0 à 1). `km` : kilomètres rapides
  // prévus à l'origine, `pace` : allure en secondes par kilomètre.
  function fastRun({ buildIndex, step, km, pace, prudent = false }) {
    if (buildIndex % 2 === 0) {
      const reps = Math.max(3, Math.min(prudent ? 3 : 4, Math.round(km)));
      return { title: "4 min vite, 3 min de trot", name: "Efforts de 4 min", unit: "4 min", reps, min: 3, km: 240 / pace, minutes: 7, rest: "3 min de trot", advice: "Vite mais pas en sprint : la dernière répétition doit être aussi rapide que la première." };
    }
    const meters = step < 0.34 ? 400 : step < 0.67 ? 800 : 1000;
    const rest = { 400: 1.5, 800: 1.5, 1000: 2 }[meters];
    const reps = Math.max(3, Math.round((km * 1000 * (meters === 400 ? 0.8 : 1)) / meters));
    return { title: `Fractionné ${meters} m`, name: `Fractions ${meters} m`, unit: `${meters} m`, reps, min: Math.min(3, reps), km: meters / 1000, minutes: (pace * meters) / 60000 + rest, rest: rest === 2 ? "2 min" : "90 s", advice: meters === 400 ? "Dans l'échauffement : 4 × 200 m de plus en plus vite." : "" };
  }

  // Tours sous fatigue : 1 km, puis cinq exercices sans pause ; repos seulement
  // à la fin du tour.
  const CIRCUIT = ["sandbagLunges", "sledPush", "farmersCarry", "wallBalls"];
  const circuitKey = (program) => `${program}-circuit`;
  // Séance déjà validée : son nombre de tours reste celui qui a été noté. Un
  // objectif manqué plafonne les suivantes (LuxaTrainingLog.roundsCap).
  function circuitRounds({ program, plan, week, rounds, adapted }) {
    const noted = Log.itemHistory(program, circuitKey(program), plan).find((item) => item.week === week)?.target.rounds;
    if (noted) return noted;
    const cap = adapted ? Log.roundsCap(program, circuitKey(program)) : null;
    return cap === null ? rounds : Math.max(1, Math.min(rounds, cap + 1));
  }
  // `station(clé)` : { distance, weight, seconds, factor, note } du quart de station.
  function circuitRows({ program, rounds, run, prudent, station }) {
    const count = `${rounds} tour${rounds > 1 ? "s" : ""}`;
    return [
      { name: "Tours sous fatigue", dose: count, intensity: `${run}, puis les 5 exercices`, rest: "2 à 3 min", track: { key: circuitKey(program), label: `Tours sous fatigue · ${count}`, kind: "rounds", target: { rounds } } },
      { name: "Burpees", dose: "20 répétitions", intensity: prudent ? "Sans saut, un pied après l'autre" : "Rythme régulier", rest: "—" },
      ...CIRCUIT.map((key) => {
        const { distance, weight, seconds, factor, note } = station(key);
        return {
          name: STATIONS[key],
          dose: distance,
          intensity: `${weight} · en ${clock(seconds)}`,
          rest: "—",
          note,
          track: { key: `station-${key}`, label: `${STATIONS[key]} · quart de station (${distance}) · prévu ${clock(seconds)}`, kind: "time", optional: true, target: { seconds: Math.round(seconds), ...Log.appliedTarget(factor) } },
        };
      }),
    ];
  }

  // Programme validé avant ce contenu : le membre choisit de le recevoir.
  // null s'il l'a déjà. `saturday`, `wednesday` : séances que la mise à jour
  // changerait dans ce programme. `fullDays` : null, ou une fonction qui renvoie
  // la date à partir de laquelle les jours reçoivent leur seconde séance.
  // `mix` : null, ou { from (fonction), when, circuit } pour la course rapide et
  // les tours sous fatigue.
  function updateBox(program, active, { saturday = false, wednesday = false, fullDays = null, mix = null, onUpdate }) {
    const stations = !active?.config?.contentFrom;
    const thisWeek = stations || wednesday;
    if (!active || (!thisWeek && !fullDays && !mix)) return null;
    const later = fullDays ? "demain" : mix?.when;
    const changes = [
      stations && "Une station trop facile d'après tes temps devient plus exigeante : moins de récupération ou plus de distance.",
      saturday && "La séance « Mobilité » devient « Tendons et mobilité », pensée pour les coureurs.",
      wednesday && "La séance « Chaîne postérieure » se termine par environ 15 min pour le tendon d'Achille et la souplesse.",
      fullDays && "Dès demain, les jours qui n'ont qu'une séance en reçoivent une deuxième : course le matin, salle le soir. Le jour de la sortie longue ne change pas.",
      mix && `Dès ${mix.when}, ta séance de course rapide alterne : 4 × 4 min une semaine, fractionné (400 m, 800 m puis 1 km) l'autre.${mix.circuit ? " Les tours hybrides deviennent plus durs : 1 km, puis burpees, fentes, sled push, farmers carry et wall balls sans pause, avec 2 à 3 min de repos après chaque tour." : ""}`,
    ].filter(Boolean);
    const box = el("section", "adapted-banner");
    box.setAttribute("aria-labelledby", "hyrox-update-title");
    const title = el("h3", "adapted-banner-title", "Mise à jour de ton programme");
    title.id = "hyrox-update-title";
    const button = el("button", "btn btn-primary", "Mettre à jour mon programme");
    button.type = "button";
    button.addEventListener("click", () => {
      if (!Log.refreshContent(program, { ...(fullDays ? { fullDaysFrom: fullDays() } : {}), ...(mix ? { mixFrom: mix.from() } : {}) })) return;
      onUpdate(`Programme mis à jour à partir de ${thisWeek ? "cette semaine" : later}.`);
      // L'encadré a disparu : le focus passe à la prochaine séance.
      document.querySelector("[data-program-today] button")?.focus();
    });
    box.append(
      title,
      el("p", "", changes.join(" ")),
      el("p", "", thisWeek ? "Le changement commence cette semaine. Tes séances validées, tes dates et ton objectif ne changent pas." : "Tes séances validées, celles d'aujourd'hui, tes dates et ton objectif ne changent pas."),
      button,
    );
    return box;
  }

  window.LuxaHyroxStations = Object.freeze({ STATIONS, KEYS, points, runPoints, rows, estimates, gainSince, findings, panel, drill, lap, recorded, easyStations, fastRun, circuitRounds, circuitRows, updateBox });
})();
