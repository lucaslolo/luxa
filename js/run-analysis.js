// Bilan de plusieurs courses lues par js/run-file.js : progression de l'allure
// à cardio égal, seuils estimés, volume, intensité et conseils. Calculs seuls :
// l'affichage est dans js/garmin-runs.js. Tout vient d'une montre, donc tout
// est une estimation. Règles et sources : README.md, « Bilan des courses ».
(() => {
  const DAY = 86400000;
  // Parts de la FC max où se trouvent les seuils (deux études sur tapis) : au
  // milieu de la plage, la valeur utilisée pour les calculs.
  const SV1 = { low: 0.75, middle: 0.8, high: 0.85 };
  const SV2 = { low: 0.9, middle: 0.92, high: 0.94 };
  // Sans FC de repos connue.
  const REST = 60;
  // Morceaux de 3 minutes, après 10 minutes : le cœur met du temps à monter.
  const WINDOW = 180;
  const WARMUP = 600;
  // Au-delà (secondes), l'écart entre deux points est une pause.
  const PAUSE = 20;
  const RECENT = 42 * DAY;
  // Progression : au moins 5 courses régulières sur 3 semaines, et 2 % d'écart.
  const MIN_RUNS = 5;
  const MIN_SPAN = 21 * DAY;
  const NET_CHANGE = 0.02;

  const sum = (values) => values.reduce((total, value) => total + value, 0);
  const median = (values) => {
    const sorted = [...values].sort((a, b) => a - b);
    const middle = Math.floor(sorted.length / 2);
    return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
  };

  // Suite de morceaux { seconds, speed (km/h), hr }, sans pause à l'intérieur.
  function windows({ points }) {
    const found = [];
    let [seconds, km, beats] = [0, 0, 0];
    for (let index = 1; index < points.length; index += 1) {
      const [before, point] = [points[index - 1], points[index]];
      const time = point.t - before.t;
      if (before.t < WARMUP) continue;
      if (!point.hr || time > PAUSE) {
        [seconds, km, beats] = [0, 0, 0];
        continue;
      }
      seconds += time;
      km += point.km - before.km;
      beats += point.hr * time;
      if (seconds >= WINDOW) {
        found.push({ seconds, speed: (km / seconds) * 3600, hr: beats / seconds });
        [seconds, km, beats] = [0, 0, 0];
      }
    }
    return found;
  }

  // FC la plus haute tenue 30 secondes : un pic isolé vient souvent du capteur.
  function heldMax({ points }) {
    let best = 0;
    let from = 0;
    points.forEach((point, index) => {
      if (!point.hr || (index && point.t - points[index - 1].t > PAUSE)) from = index + (point.hr ? 0 : 1);
      while (from < index && point.t - points[from + 1].t >= 30) from += 1;
      if (from < index && point.t - points[from].t >= 30) best = Math.max(best, Math.min(...points.slice(from, index + 1).map(({ hr }) => hr)));
    });
    return best;
  }

  // Vitesse par battement au-dessus du repos, quand l'allure est régulière ;
  // null pour des fractions, où le cœur est toujours en retard sur l'allure.
  function efficiency(parts, rest) {
    if (parts.length < 3) return null;
    const usual = median(parts.map(({ speed }) => speed));
    const steady = parts.filter(({ speed, hr }) => Math.abs(speed / usual - 1) <= 0.12 && hr > rest + 30);
    if (steady.length < 3 || steady.length < parts.length * 0.7) return null;
    return sum(steady.map(({ speed, seconds }) => speed * seconds)) / sum(steady.map(({ hr, seconds }) => (hr - rest) * seconds));
  }

  // Droite de tendance : { change (part gagnée du début à la fin), sure }.
  // `sure` : l'écart dépasse nettement les variations d'une course à l'autre.
  function trend(entries) {
    const days = entries.map(({ date }) => date.getTime() / DAY);
    const speeds = entries.map(({ speed }) => speed);
    const [x, y] = [sum(days) / days.length, sum(speeds) / speeds.length];
    const spread = sum(days.map((day) => (day - x) ** 2));
    const slope = sum(days.map((day, index) => (day - x) * (speeds[index] - y))) / spread;
    const noise = sum(speeds.map((speed, index) => (speed - y - slope * (days[index] - x)) ** 2)) / (days.length - 2);
    const span = days.at(-1) - days[0];
    return { change: (slope * span) / (y - (slope * span) / 2), sure: Math.abs(slope) > 2 * Math.sqrt(noise / spread) };
  }

  // `runs` : courses lues ; `all` : [{ date, km }], toutes les courses connues ;
  // `known` : { max, rest } mesurées par le membre ; `now` : date du jour.
  function analyse({ runs, all, known = {}, now = new Date() }) {
    const read = [...runs].sort((a, b) => a.date - b.date);
    const watch = (name) => read.findLast((run) => run.watch?.[name])?.watch[name] ?? null;

    // ---- Repères cardiaques ----
    const rest = known.rest ?? watch("rest") ?? REST;
    const held = Math.max(0, ...read.map(heldMax));
    const set = known.max ?? watch("max");
    const max = Math.max(set ?? 0, held) || null;
    const maxFrom = held > (set ?? 0) ? "course" : known.max ? "membre" : "montre";
    // Sans vrai réglage, la plus haute FC vue peut être loin du maximum.
    const isKnown = Boolean(set && max - rest >= 40);

    // ---- Progression ----
    const measured = read.map((run) => {
      const parts = windows(run);
      return { run, parts, index: efficiency(parts, rest) };
    });
    const steady = measured.filter(({ index }) => index);
    let progress = { state: "manque", count: steady.length, points: [] };
    if (steady.length) {
      const hr = Math.round(median(steady.map(({ parts }) => median(parts.map((part) => part.hr)))) / 5) * 5;
      const entries = steady.map(({ run, index }) => ({ date: run.date, speed: index * (hr - rest) }));
      progress = { ...progress, hr, points: entries.map(({ date, speed }) => ({ date, pace: 3600 / speed })) };
      if (entries.length >= MIN_RUNS && entries.at(-1).date - entries[0].date >= MIN_SPAN) {
        const { change, sure } = trend(entries);
        progress = { ...progress, change, state: !sure || Math.abs(change) < NET_CHANGE ? "stable" : change > 0 ? "progres" : "baisse" };
      }
    }

    // ---- Seuils ----
    // Allure à une FC donnée, seulement près des FC vues en course régulière.
    const recent = steady.filter(({ run }) => now - run.date <= RECENT);
    const seen = recent.flatMap(({ parts }) => parts.map((part) => part.hr));
    const index = recent.length >= 2 ? median(recent.map((entry) => entry.index)) : null;
    const paceAt = (hr) => (index && hr >= Math.min(...seen) - 10 && hr <= Math.max(...seen) + 10 ? 3600 / (index * (hr - rest)) : null);
    const range = ({ low, middle, high }) => ({ low: Math.round(max * low), middle: Math.round(max * middle), high: Math.round(max * high), pace: paceAt(max * middle) });
    const lactate = watch("lactate");
    const thresholds = {
      sv1: isKnown ? range(SV1) : null,
      sv2: isKnown ? range(SV2) : null,
      lactate: lactate && { hr: lactate, pace: paceAt(lactate) },
    };
    const vo2 = read.filter((run) => run.watch?.vo2).map(({ date, watch: { vo2: value } }) => ({ date, value }));

    // ---- Volume et intensité, sur 28 jours ----
    const total = (from, to) => all.filter(({ date }) => now - date >= from * DAY && now - date < to * DAY);
    const last = total(0, 28);
    // Garmin ne donne que les 20 dernières courses : elles peuvent couvrir moins.
    // La période d'avant ne compte que si la liste des courses la couvre.
    const oldest = Math.min(...all.map(({ date }) => date.getTime()));
    const before = now - oldest >= 56 * DAY ? sum(total(28, 56).map(({ km }) => km)) / 4 : null;
    const weeks = all.length >= 20 ? Math.min(4, Math.max(1, (now - oldest) / (7 * DAY))) : 4;
    const volume = { km: sum(last.map(({ km }) => km)) / weeks, runs: last.length / weeks, before };
    let intensity = null;
    if (isKnown) {
      const zones = [0, 0, 0];
      read
        .filter(({ date }) => now - date < 28 * DAY)
        .forEach(({ points }) =>
          points.forEach((point, position) => {
            const time = position ? point.t - points[position - 1].t : 0;
            if (point.hr && time <= PAUSE) zones[point.hr <= thresholds.sv1.middle ? 0 : point.hr < thresholds.sv2.middle ? 1 : 2] += time;
          }),
        );
      const seconds = sum(zones);
      // Une heure au moins, sinon une seule course décide de tout.
      if (seconds >= 3600) intensity = { easy: zones[0] / seconds, middle: zones[1] / seconds, hard: zones[2] / seconds };
    }
    // Dernière course bien plus longue que toutes celles des 30 jours d'avant.
    const ordered = [...all].sort((a, b) => a.date - b.date);
    const latest = ordered.at(-1) ?? null;
    const earlier = latest ? ordered.slice(0, -1).filter(({ date }) => latest.date - date <= 30 * DAY) : [];
    const longest = Math.max(0, ...earlier.map(({ km }) => km));
    const jump = earlier.length >= 3 && latest.km > longest * 1.1 ? { km: latest.km, longest } : null;

    return { heart: { max, maxFrom, rest, isKnown }, progress, thresholds, vo2, volume, intensity, jump, daysOff: latest && Math.floor((now - latest.date) / DAY) };
  }

  // ---- Conseils --------------------------------------------------------------
  const paceText = (seconds) => {
    const whole = Math.round(seconds);
    return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}/km`;
  };
  const kmText = (km) => `${new Intl.NumberFormat("fr-FR", { maximumFractionDigits: km < 10 ? 1 : 0 }).format(km)} km`;

  // Quatre conseils au plus, du plus important au moins important.
  function advise({ progress, thresholds, volume, intensity, jump, daysOff }) {
    const tips = [];
    if (daysOff === null) return tips;
    if (daysOff >= 14)
      return [`Ta dernière course date de ${daysOff} jours. Reprends avec 2 ou 3 sorties faciles et environ la moitié de tes kilomètres habituels, puis remonte petit à petit.`];
    const tooHard = Boolean(intensity && intensity.easy < 0.65);
    if (jump) tips.push(`Ta dernière course (${kmText(jump.km)}) dépasse de plus de 10 % ta plus longue des 30 jours d'avant (${kmText(jump.longest)}). C'est un risque de blessure : garde tes prochaines sorties sous ${kmText(jump.longest * 1.1)}.`);
    if (tooHard) {
      const { sv1 } = thresholds;
      tips.push(
        `Cours plus souvent en zone 2 : seulement ${Math.round(intensity.easy * 100)} % de ton temps est facile, vise environ 80 %. Reste sous ${sv1.middle} bpm${sv1.pace ? `, vers ${paceText(sv1.pace)} ou plus lentement` : ""}, à une allure où tu peux parler.`,
      );
    }
    if (progress.state === "baisse") tips.push("Ton allure baisse à cardio égal. Fais une semaine plus légère (environ 40 % de kilomètres en moins), dors bien et regarde si c'est la chaleur, la fatigue ou une maladie. Si ça dure, parles-en à un médecin.");
    // Pas plus de volume en même temps qu'une baisse ou qu'un bond de distance.
    const canAdd = !jump && progress.state !== "baisse";
    if (canAdd && volume.runs < 2.5) tips.push(`Tu cours ${new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 1 }).format(volume.runs)} fois par semaine. Ajoute une sortie facile de 30 minutes : 3 sorties régulières valent mieux qu'une très longue.`);
    else if (canAdd && !tooHard && progress.state !== "progres") tips.push(`Fais un peu plus de kilomètres faciles : passe de ${kmText(volume.km)} à environ ${kmText(volume.km * 1.1)} par semaine, sans accélérer. Stabilise 2 ou 3 semaines avant d'en rajouter.`);
    if (canAdd && intensity && !tooHard && intensity.hard < 0.03 && progress.state === "stable")
      tips.push(`Tu ne cours presque jamais vite. Garde une séance rapide par semaine, au seuil ou en fractions${thresholds.sv2.pace ? `, vers ${paceText(thresholds.sv2.pace)}` : ""}, et le reste facile.`);
    if (progress.state === "progres") tips.push("Tu progresses : garde ce rythme et ne change pas tout en même temps.");
    return tips.slice(0, 4);
  }

  window.LuxaRunAnalysis = Object.freeze({ analyse, advise });
})();
