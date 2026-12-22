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
  const WANTED = {
    [SESSION]: [2, 5, 7, 8, 9, 16, 17],
    [LAP]: [2, 8, 9, 15],
    [RECORD]: [3, 5],
    [TIME_IN_ZONE]: [0, 2],
  };
  const TIMESTAMP = 253;
  // Types entiers : [taille, lecture, valeur « absente »].
  const TYPES = {
    0x00: [1, "getUint8", 0xff],
    0x02: [1, "getUint8", 0xff],
    0x84: [2, "getUint16", 0xffff],
    0x86: [4, "getUint32", 0xffffffff],
  };
  // Secondes entre 1970 et l'origine des dates FIT (31 décembre 1989, UTC).
  const EPOCH = 631065600;

  function messages(bytes) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const found = { [SESSION]: [], [LAP]: [], [RECORD]: [], [TIME_IN_ZONE]: [] };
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

  // Course lue : { date, seconds, paused, distance, hrAvg, hrMax, zones, laps, points }.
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
    const times = found[TIME_IN_ZONE].find((entry) => entry[0] === SESSION && Array.isArray(entry[2]))?.[2];
    const zones = times?.length >= 6 ? [1, 2, 3, 4, 5].map((zone) => Math.round(((times[zone] ?? 0) + (zone === 5 ? (times[6] ?? 0) : 0)) / 1000)) : null;
    return {
      date: new Date((start + EPOCH) * 1000),
      seconds: Math.round(timer / 1000),
      paused: Math.max(0, Math.round(((elapsed ?? timer) - timer) / 1000)),
      distance: round(meters / 100000, 2),
      hrAvg: hrAvg ?? null,
      hrMax: hrMax ?? null,
      zones: zones?.some(Boolean) ? zones : null,
      // Le dernier tour, de quelques mètres, n'apprend rien.
      laps: found[LAP].filter((lap) => inside(lap[2]) && lap[8] && lap[9] >= 5000).map((lap) => ({ km: round(lap[9] / 100000, 2), seconds: lap[8] / 1000, hr: lap[15] ?? null })),
      points: found[RECORD].filter((point) => inside(point.at) && Number.isFinite(point[5])).map((point) => ({ t: point.at - start, km: point[5] / 100000 })),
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
  // Temps (s) des `km` les plus rapides d'affilée, montre en marche ou en
  // pause ; null si la course est plus courte.
  function fastest(points, km) {
    let best = null;
    let last = 0;
    for (const first of points) {
      while (last < points.length && points[last].km - first.km < km) last += 1;
      if (last === points.length) break;
      const { t, km: reached } = points[last];
      // Arrivée entre deux points : le temps est ramené à la distance exacte.
      const time = ((t - first.t) * km) / (reached - first.km);
      if (best === null || time < best) best = time;
    }
    return best === null ? null : Math.round(best);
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
      const seconds = fastest(run.points, item.target.race);
      return { kind: "race", target, km: item.target.race, seconds, pace: seconds && seconds / item.target.race };
    }
    if (isSteady(item)) return { kind: "steady", target, pace: run.seconds / run.distance, planned: item.target.distance ?? null };
    return { kind: "partial", target, pace: null, km: kmAtSpeed(run.points, item.target.speed) };
  }

  window.LuxaRunFile = Object.freeze({ read, compare });
})();
