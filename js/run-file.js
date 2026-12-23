// Fichier d'une course enregistrée par une montre (Garmin Connect, « Exporter
// l'original » : un .zip qui contient un .fit). Il est lu dans le navigateur et
// n'est jamais envoyé ni gardé : la validation de la séance
// (js/session-tracker.js) n'en reprend que la date, la durée, la distance, la
// fréquence cardiaque et les zones. Le parcours GPS n'est pas lu.
(() => {
  const MAX_BYTES = 30 * 1024 * 1024;
  // Une erreur « lisible » porte un message destiné au membre.
  const refuse = (message) => Object.assign(new Error(message), { readable: true });
  const DAMAGED = "Ce fichier est incomplet ou abîmé : exporte-le à nouveau depuis Garmin Connect.";

  // ---- Archive .zip : premier fichier .fit ---------------------------------
  async function inflate(bytes) {
    if (typeof DecompressionStream !== "function") throw refuse("Ton navigateur ne sait pas ouvrir un .zip : ouvre-le toi-même et choisis le fichier .fit qu'il contient.");
    const reader = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate-raw")).getReader();
    const chunks = [];
    let size = 0;
    for (let step = await reader.read(); !step.done; step = await reader.read()) {
      size += step.value.length;
      if (size > MAX_BYTES) {
        await reader.cancel();
        throw refuse("Ce fichier est trop gros pour être une course.");
      }
      chunks.push(step.value);
    }
    const out = new Uint8Array(size);
    let at = 0;
    chunks.forEach((chunk) => {
      out.set(chunk, at);
      at += chunk.length;
    });
    return out;
  }

  async function unzip(bytes) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    let end = bytes.length - 22;
    while (end >= 0 && view.getUint32(end, true) !== 0x06054b50) end -= 1;
    if (end < 0) throw refuse(DAMAGED);
    const count = view.getUint16(end + 10, true);
    let at = view.getUint32(end + 16, true);
    for (let index = 0; index < count; index += 1) {
      if (view.getUint32(at, true) !== 0x02014b50) throw refuse(DAMAGED);
      const method = view.getUint16(at + 10, true);
      const size = view.getUint32(at + 20, true);
      const nameLength = view.getUint16(at + 28, true);
      const name = new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + nameLength));
      if (/\.fit$/i.test(name)) {
        const local = view.getUint32(at + 42, true);
        const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
        if (start + size > bytes.length || ![0, 8].includes(method)) throw refuse(DAMAGED);
        const content = bytes.subarray(start, start + size);
        return method ? inflate(content) : content;
      }
      at += 46 + nameLength + view.getUint16(at + 30, true) + view.getUint16(at + 32, true);
    }
    throw refuse("Ce .zip ne contient pas de fichier .fit. Dans Garmin Connect, choisis « Exporter l'original ».");
  }

  // ---- Format FIT ----------------------------------------------------------
  // https://developer.garmin.com/fit/protocol/ : des définitions décrivent les
  // champs des messages qui suivent. Seuls les messages et champs utiles sont lus.
  const SESSION = 18;
  const LAP = 19;
  const RECORD = 20;
  const TIME_IN_ZONE = 216;
  // Message que Garmin ne documente pas : son champ 7 est la VO2 max de la
  // montre, en 65536es de MET (3,5 ml/kg/min), vérifié par des utilisateurs.
  const METRICS = 140;
  const WANTED = {
    [SESSION]: [2, 5, 7, 8, 9, 16, 17],
    [LAP]: [2, 8, 9, 15],
    [RECORD]: [3, 5],
    [TIME_IN_ZONE]: [0, 2, 11, 12, 13],
    [METRICS]: [7],
  };
  const TIMESTAMP = 253;
  // Types entiers : [taille, lecture, valeur « absente »].
  const TYPES = {
    0x00: [1, "getUint8", 0xff],
    0x02: [1, "getUint8", 0xff],
    0x84: [2, "getUint16", 0xffff],
    0x85: [4, "getInt32", 0x7fffffff],
    0x86: [4, "getUint32", 0xffffffff],
  };
  // Secondes entre 1970 et l'origine des dates FIT (31 décembre 1989, UTC).
  const EPOCH = 631065600;

  function messages(bytes) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const found = { [SESSION]: [], [LAP]: [], [RECORD]: [], [TIME_IN_ZONE]: [], [METRICS]: [] };
    const headerSize = view.getUint8(0);
    const end = headerSize + view.getUint32(4, true);
    if (end > bytes.length) throw refuse(DAMAGED);
    const definitions = new Map();
    let at = headerSize;
    let clock = 0;
    while (at < end) {
      const header = view.getUint8(at);
      at += 1;
      if (!(header & 0x80) && header & 0x40) {
        const little = view.getUint8(at + 1) === 0;
        const number = view.getUint16(at + 2, little);
        const count = view.getUint8(at + 4);
        at += 5;
        const fields = [];
        for (let index = 0; index < count; index += 1, at += 3) fields.push({ id: view.getUint8(at), size: view.getUint8(at + 1), type: view.getUint8(at + 2) });
        // Champs ajoutés par une application de la montre : sautés.
        let extra = 0;
        if (header & 0x20) {
          const added = view.getUint8(at);
          at += 1;
          for (let index = 0; index < added; index += 1, at += 3) extra += view.getUint8(at + 1);
        }
        definitions.set(header & 0x0f, { little, number, fields, extra });
        continue;
      }
      // En-tête court : l'heure est un décalage de 5 bits depuis la dernière.
      const compressed = Boolean(header & 0x80);
      const definition = definitions.get(compressed ? (header >> 5) & 0x03 : header & 0x0f);
      if (!definition) throw refuse(DAMAGED);
      const wanted = WANTED[definition.number];
      const message = {};
      if (compressed) clock += ((header & 0x1f) - (clock & 0x1f) + 32) % 32;
      definition.fields.forEach(({ id, size, type }) => {
        const [width, read, missing] = TYPES[type] ?? [];
        if (width && (id === TIMESTAMP || wanted?.includes(id))) {
          const values = [];
          for (let offset = 0; offset + width <= size; offset += width) {
            const value = view[read](at + offset, definition.little);
            values.push(value === missing ? null : value);
          }
          if (id === TIMESTAMP) clock = values[0] ?? clock;
          else message[id] = values.length > 1 ? values : values[0];
        }
        at += size;
      });
      at += definition.extra;
      if (wanted) found[definition.number].push({ ...message, at: clock });
    }
    return found;
  }

  const round = (value, digits) => Number(value.toFixed(digits));

  // Course lue : { date, seconds, paused, distance, hrAvg, hrMax, zones, watch, laps, points }.
  function parse(bytes) {
    let found;
    try {
      found = messages(bytes);
    } catch (error) {
      if (error.readable) throw error;
      // Lecture au-delà de la fin : fichier coupé.
      throw refuse(DAMAGED);
    }
    if (!found[SESSION].length) throw refuse(DAMAGED);
    const session = found[SESSION].find((entry) => entry[5] === 1);
    if (!session) throw refuse("Ce fichier n'est pas une course à pied.");
    const { 2: start, 7: elapsed, 8: timer, 9: meters, 16: hrAvg, 17: hrMax } = session;
    if (!start || !timer || !meters) throw refuse("Ce fichier ne contient ni durée ni distance.");
    const stop = start + (elapsed ?? timer) / 1000;
    const inside = (time) => time >= start && time <= stop + 1;
    // Temps par zone de toute la course (et non d'un tour) : sous la zone 1,
    // zones 1 à 5, puis au-dessus de la fréquence maximale.
    const overall = found[TIME_IN_ZONE].find((entry) => entry[0] === SESSION && Array.isArray(entry[2]));
    const times = overall?.[2];
    const zones = times?.length >= 6 ? [1, 2, 3, 4, 5].map((zone) => Math.round(((times[zone] ?? 0) + (zone === 5 ? (times[6] ?? 0) : 0)) / 1000)) : null;
    // Valeurs de la montre, gardées seulement si elles sont plausibles.
    const plausible = (value, low, high) => (value >= low && value <= high ? value : null);
    return {
      date: new Date((start + EPOCH) * 1000),
      seconds: Math.round(timer / 1000),
      paused: Math.max(0, Math.round(((elapsed ?? timer) - timer) / 1000)),
      distance: round(meters / 100000, 2),
      hrAvg: hrAvg ?? null,
      hrMax: hrMax ?? null,
      zones: zones?.some(Boolean) ? zones : null,
      watch: {
        max: plausible(overall?.[11], 120, 230),
        rest: plausible(overall?.[12], 30, 110),
        lactate: plausible(overall?.[13], 100, 220),
        vo2: plausible(round(((found[METRICS].at(-1)?.[7] ?? 0) * 3.5) / 65536, 1), 20, 95),
      },
      // Le dernier tour, de quelques mètres, n'apprend rien.
      laps: found[LAP].filter((lap) => inside(lap[2]) && lap[8] && lap[9] >= 5000).map((lap) => ({ km: round(lap[9] / 100000, 2), seconds: lap[8] / 1000, hr: lap[15] ?? null })),
      points: found[RECORD].filter((point) => inside(point.at) && Number.isFinite(point[5])).map((point) => ({ t: point.at - start, km: point[5] / 100000, hr: point[3] ?? null })),
    };
  }

  async function read(file) {
    if (file.size > MAX_BYTES) throw refuse("Ce fichier est trop gros pour être une course.");
    let bytes = new Uint8Array(await file.arrayBuffer());
    const starts = (at, text) => [...text].every((letter, index) => bytes[at + index] === letter.charCodeAt(0));
    if (starts(0, "PK")) {
      try {
        bytes = await unzip(bytes);
      } catch (error) {
        throw error.readable ? error : refuse(DAMAGED);
      }
    }
    if (!starts(8, ".FIT")) throw refuse("Ce fichier n'est pas reconnu : il faut le .zip ou le .fit de ta montre.");
    return parse(bytes);
  }

  // ---- Comparaison avec la séance prévue -----------------------------------
  // Les `km` les plus rapides d'affilée, montre en marche ou en pause :
  // { seconds, from (km) } ; null si la course est plus courte.
  function fastestStretch(points, km) {
    let best = null;
    let last = 0;
    for (const first of points) {
      while (last < points.length && points[last].km - first.km < km) last += 1;
      if (last === points.length) break;
      const { t, km: reached } = points[last];
      // Arrivée entre deux points : le temps est ramené à la distance exacte.
      const time = ((t - first.t) * km) / (reached - first.km);
      if (best === null || time < best.seconds) best = { seconds: time, from: first.km };
    }
    return best;
  }

  // Kilomètres courus à `speed` (km/h) ou plus vite. L'allure est lissée sur
  // quelques points, car le GPS varie d'une seconde à l'autre ; 1 % de marge.
  function kmAtSpeed(points, speed) {
    let km = 0;
    for (let index = 1; index < points.length; index += 1) {
      const from = points[Math.max(0, index - 5)];
      const to = points[Math.min(points.length - 1, index + 4)];
      if (to.t > from.t && ((to.km - from.km) / (to.t - from.t)) * 3600 >= speed * 0.99) km += points[index].km - points[index - 1].km;
    }
    return round(km, 1);
  }

  // Un footing ou une sortie longue se court à une seule allure : l'allure
  // moyenne se compare. Une séance de fractions ou de seuil contient
  // échauffement et récupération : sa moyenne ne dit rien de l'allure prévue.
  const isSteady = (item) => /easy$/.test(item.key);

  // Pour un exercice de course : { kind, target, pace } (secondes par km).
  // `pace` est l'allure réalisée, null si le fichier ne permet pas de la connaître.
  function compare(run, item) {
    const target = 3600 / item.target.speed;
    if (item.target.race) {
      const best = fastestStretch(run.points, item.target.race);
      const seconds = best && Math.round(best.seconds);
      return { kind: "race", target, km: item.target.race, seconds, pace: seconds && seconds / item.target.race };
    }
    if (isSteady(item)) return { kind: "steady", target, pace: run.seconds / run.distance, planned: item.target.distance ?? null };
    return { kind: "partial", target, pace: null, km: kmAtSpeed(run.points, item.target.speed) };
  }

  // ---- Conseils ------------------------------------------------------------
  // Écarts (en part de l'allure prévue) à partir desquels un conseil est donné.
  // Facile : 5 %, car l'allure prévue est une fourchette. Rapide : 3 %.
  const EASY_GAP = 0.05;
  const FAST_GAP = 0.03;
  // Au-delà, l'écart entre deux points est une pause, pas de la course.
  const PAUSE = 20;
  const paceText = (seconds) => {
    const total = Math.round(seconds);
    return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}/km`;
  };
  const kmText = (km) => `${new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 1 }).format(km)} km`;

  // Allure (s/km) et cardio moyens entre deux distances, pauses non comptées.
  function stretch(points, from, to) {
    let [seconds, km, beats, timed] = [0, 0, 0, 0];
    for (let index = 1; index < points.length; index += 1) {
      const [before, point] = [points[index - 1], points[index]];
      const time = point.t - before.t;
      if (before.km < from || point.km > to || time > PAUSE) continue;
      seconds += time;
      km += point.km - before.km;
      if (point.hr) {
        beats += point.hr * time;
        timed += time;
      }
    }
    return { pace: km > 0 ? seconds / km : null, hr: timed ? beats / timed : null };
  }

  // Parties rapides : au moins 45 secondes de suite à 90 % de la vitesse prévue
  // ou plus. L'allure est lissée sur 12 secondes ; un creux de moins de 12
  // secondes ne coupe pas une fraction.
  function efforts(points, speed) {
    const found = [];
    let [low, high] = [0, 0];
    points.forEach((point, index) => {
      while (point.t - points[low].t > 6) low += 1;
      while (high < points.length - 1 && points[high].t < point.t + 6) high += 1;
      const time = points[high].t - points[low].t;
      if (!time || ((points[high].km - points[low].km) / time) * 3600 < speed * 0.9) return;
      const last = found.at(-1);
      if (last && point.t - points[last.to].t < 12) last.to = index;
      else found.push({ from: index, to: index });
    });
    const long = found
      .map(({ from, to }) => ({ from: points[from].km, to: points[to].km, seconds: points[to].t - points[from].t }))
      .filter(({ from, to, seconds }) => seconds >= 45 && to > from)
      .map((part) => ({ ...part, km: part.to - part.from, pace: part.seconds / (part.to - part.from) }));
    // Un court passage rapide pendant l'échauffement n'est pas une fraction.
    const longest = Math.max(...long.map(({ km }) => km));
    return long.filter(({ km }) => km >= longest * 0.3);
  }

  // Séance facile : courir trop vite est l'erreur la plus fréquente ; courir
  // plus lentement que prévu n'en est pas une. `calm` : cardio moyen resté dans
  // la plage facile du membre ; null si elle est inconnue.
  function steadyTips(run, { target, pace, planned }, calm) {
    const tips = [];
    const tooFast = pace < target * (1 - EASY_GAP);
    if (tooFast && calm)
      tips.push(`Plus rapide que prévu, mais ton cœur est resté dans ta plage facile. Si tu pouvais parler sans effort, c'est bon signe. Sinon, vise ${paceText(target)}.`);
    else if (tooFast)
      tips.push(`Trop vite pour une séance facile : ${Math.round(target - pace)} s/km de trop. La prochaine fois, pars à ${paceText(target)} ou plus lentement, à une allure où tu peux parler. Tu seras plus frais pour ta séance rapide.`);
    else if (calm === false) tips.push("Allure correcte, mais cœur trop haut pour une séance facile : la prochaine fois, ralentis dès qu'il dépasse ta plage, même s'il faut marcher un peu.");
    if (calm === null && run.zones) {
      const hard = (run.zones[3] + run.zones[4]) / run.zones.reduce((sum, seconds) => sum + seconds, 0);
      if (hard > 0.5)
        tips.push(
          `Cardio intense pour une séance facile : ${Math.round(hard * 100)} % du temps en zones 4 et 5. Reste surtout dans les zones 1 à 3, même s'il faut marcher un peu.${tooFast ? "" : " La chaleur et la fatigue font aussi monter le cœur."}`,
        );
    }
    const end = run.points.at(-1)?.km ?? 0;
    if (end >= 3) {
      const [first, second] = [stretch(run.points, 0, end / 2), stretch(run.points, end / 2, end)];
      const [body, finish] = [stretch(run.points, 0, end - 1), stretch(run.points, end - 1, end)];
      if (finish.pace < body.pace * 0.9)
        tips.push(`Dernier kilomètre à ${paceText(finish.pace)}, bien plus vite que le reste (${paceText(body.pace)}). Garde cette accélération pour tes séances rapides et finis tranquillement.`);
      else if (second.pace > first.pace * (1 + EASY_GAP))
        tips.push(`Tu as ralenti : ${paceText(first.pace)} sur la première moitié, ${paceText(second.pace)} sur la seconde. Pars plus lentement pour garder la même allure jusqu'au bout.`);
      else {
        // Cardio : sans les 10 premières minutes, où il monte toujours.
        const warm = run.points.find(({ t }) => t >= 600)?.km ?? end;
        const [early, late] = [stretch(run.points, warm, (warm + end) / 2), stretch(run.points, (warm + end) / 2, end)];
        if (run.seconds >= 2400 && late.hr > early.hr * 1.05 && late.pace > early.pace * 0.97)
          tips.push(`Ton cœur est monté de ${Math.round(early.hr)} à ${Math.round(late.hr)} bpm sans accélérer : fatigue, chaleur ou manque d'eau. Bois avant de partir et ralentis dans la seconde moitié.`);
      }
    }
    if (planned && run.distance < planned * 0.9) tips.push(`Il manque ${kmText(planned - run.distance)}. Si tu manques d'énergie, cours plus lentement pour aller au bout.`);
    else if (planned && run.distance > planned * 1.15) tips.push(`${kmText(run.distance - planned)} de plus que prévu : tiens-toi à la distance pour récupérer avant la prochaine séance.`);
    return tips.length ? tips : ["Séance facile bien menée : garde la même allure la prochaine fois."];
  }

  // Fractions, seuil, allure HYROX ou allure course.
  function partialTips(parts, { target, km }, label = "") {
    const [first, last] = [parts[0], parts.at(-1)];
    if (!parts.length)
      return km < 0.3 ? [`Tu n'as presque pas couru à l'allure prévue (${paceText(target)}). Échauffe-toi 10 à 15 minutes, puis cale-toi sur cette allure. Si elle est hors de portée, réponds « Pas atteint » : la suite du programme s'adapte.`] : [];
    const pace = parts.reduce((sum, part) => sum + part.seconds, 0) / parts.reduce((sum, part) => sum + part.km, 0);
    const tips = [];
    const several = parts.length > 1;
    // « VMA · 5 × 1000 m » : 5 fractions prévues.
    const planned = Number(/(\d+) × \d/.exec(label)?.[1] ?? 0);
    const faded = several && last.pace > first.pace * (1 + FAST_GAP);
    if (faded)
      tips.push(
        `${first.pace < target * (1 - FAST_GAP) ? "Parti trop vite" : "Tu as ralenti"} : ${paceText(first.pace)} sur la première partie rapide, ${paceText(last.pace)} sur la dernière. Cours la première à ${paceText(target)}, pas plus vite, pour toutes les tenir.`,
      );
    if (pace < target * (1 - FAST_GAP)) {
      if (!faded) tips.push(`Trop vite : ${paceText(pace)} en moyenne pour ${paceText(target)} prévue. Aller plus vite fatigue plus sans mieux travailler la séance : tiens l'allure prévue. Si l'effort est resté facile, note ton allure réelle, la suite s'adaptera.`);
    } else if (pace > target * (1 + FAST_GAP))
      tips.push(`Plus lent que prévu : ${paceText(pace)} en moyenne pour ${paceText(target)}. ${several ? "Prends toute ta récupération entre les efforts et note" : "Échauffe-toi bien, pars à l'allure prévue et note"} ton allure réelle : les prochaines allures s'adapteront.`);
    if (parts.length < planned) tips.push(`${parts.length} fraction${several ? "s" : ""} trouvée${several ? "s" : ""} près de l'allure prévue, sur ${planned}. Si la fin était trop dure, pars un peu moins vite pour toutes les finir.`);
    return tips.length ? tips : ["Allure prévue bien tenue : refais pareil la prochaine fois."];
  }

  // Test ou course : le départ comparé à la fin, sur la distance officielle.
  function raceTips(run, { target, pace, km }) {
    if (!pace) return [];
    const from = fastestStretch(run.points, km).from;
    const [first, second] = [stretch(run.points, from, from + km / 2), stretch(run.points, from + km / 2, from + km)];
    const halves = `${paceText(first.pace)} sur la première moitié, ${paceText(second.pace)} sur la seconde`;
    if (second.pace > first.pace * (1 + FAST_GAP)) return [`Parti trop vite : ${halves}. La prochaine fois, cours le début à ${paceText(Math.max(target, pace))} et accélère seulement à la fin.`];
    if (second.pace < first.pace * (1 - FAST_GAP)) return [`Tu avais de la réserve : ${halves}. La prochaine fois, pars un peu plus vite, à ${paceText(pace)}.`];
    return ["Allure régulière du début à la fin : garde cette façon de courir."];
  }

  // Conseils pour la prochaine séance du même type : { parts, tips }. `parts` :
  // les parties rapides trouvées dans la course (fractions, seuil).
  function advise(run, item, calm = null) {
    const result = compare(run, item);
    if (result.kind === "steady") return { parts: [], tips: steadyTips(run, result, calm).slice(0, 3) };
    if (result.kind === "race") return { parts: [], tips: raceTips(run, result) };
    // Rappel d'allure : des 200 m, trop courts pour être mesurés par GPS.
    if (item.key === "run-tuneup") return { parts: [], tips: [] };
    const parts = efforts(run.points, item.target.speed);
    return { parts, tips: partialTips(parts, result, item.label) };
  }

  window.LuxaRunFile = Object.freeze({ read, compare, advise });
})();
