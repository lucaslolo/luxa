// Temps HYROX lus sur une capture d'écran de l'application ROXFIT (écran d'une
// course, liste « Run 1, Ski, Run 2… Roxzone, Overall »). L'image est lue sur
// l'appareil : elle n'est ni envoyée ni gardée. Aucun service, aucune
// dépendance : les chiffres sont comparés à ceux de la police de ROXFIT, relevés
// sur une vraie capture. Un temps douteux n'est pas rendu.
(() => {
  // Lignes de l'écran, dans l'ordre, avec les noms compris par readResults
  // (js/hyrox-race-data.js).
  const ROWS = ["SkiErg", "Sled Push", "Sled Pull", "Burpee Broad Jump", "Row", "Farmers Carry", "Sandbag Lunges", "Wall Balls"]
    .flatMap((station, index) => [`Running ${index + 1}`, station])
    .concat("Roxzone Time", "Overall Time");
  // Chiffres de 0 à 9 : grille de 12 × 12 cases, de 0 (fond) à f (encre).
  const GRID = 12;
  const DIGITS = [
    "00027bb60000004debbed20001cd5119d90007d400117d400cd000113d800dd000113dc00dd000113dc00dd000113d8009d400116d7002da2115cc00008dc8bdd5000005ceec5000",
    "0002ffff20000002bbdf31000011009e21000011009e21100111009e21100011009e3110001111af3100000111af30000000009f2000000000af2000000001ae2000000011ae2000",
    "000068a72000000efcbff400007fa108fb0000de2001de0000550001ce0000000007f9000000003ee100000005fd200000006fe20000000bfc200000008ffdbbbb0000bfffffff00",
    "00bffffffc10008bbbbffa000000008ea100000018f9100000008ff920000000bfffd3000000000afc0000000003ee3003b90002df3003ed3005fc10018fdabde5000006effc2000",
    "0000009ff500000005fff50000002eeaf5000000af68f5000006ea08f500002ed108f50001cf6008f50007fc4449f72009ffffffff9007bbbbbdfc7000000008f50000000008f500",
    "000bffffe800001eebbbc700003f80001100017e6130011001becbda821001eeb77ceb1001570003df2001100000df7004c80000df3001fe2005ff10009fdbbef6000004effc4000",
    "000127fa100000125dc421000122ad4012000128da421210017ddddc941003edb44bde1005fc1001bf5008fa00009f8006fb0000af7003ee4003ef30007febbdf8000004dffd5000",
    "08fcbbffff8417a888bbee7343000001bb1041100005b70044431008b2012013413b70040001438b3024000036b9002400003ab4014200016db1024033348c6014304443ab102410",
    "000289a82000003febbef40000be5005eb0000fb0000bf00009e5008fa00000dffffc000008eebbee70001fc1001cf2008f400007f6003fb1001cf1000dfca9cfc000007effd6000",
    "00018b970000003efbbfe30001cf7009fa0004fa0000bf2006f90000af6003fc1001ce2001aea44bec10011aeeeee210011006be9100001106ea110000112ee211000001df510000",
  ].map((cells) => Array.from(cells, (cell) => parseInt(cell, 16) / 15));
  // Différence moyenne avec un chiffre : au-delà, ou trop près d'un autre, le
  // chiffre est douteux.
  const MAX_DISTANCE = 0.16;
  const MIN_MARGIN = 0.03;

  // Suites de positions où `isInk` est vrai, en [début, fin exclue].
  function runs(from, to, isInk) {
    const found = [];
    let start = null;
    for (let at = from; at <= to; at += 1) {
      const ink = at < to && isInk(at);
      if (ink && start === null) start = at;
      if (!ink && start !== null) {
        found.push([start, at]);
        start = null;
      }
    }
    return found;
  }

  function createReader({ data, width, height }) {
    // Texte : clair et sans couleur. Les barres violettes et le fond n'en sont pas.
    const ink = new Uint8Array(width * height);
    for (let index = 0; index < ink.length; index += 1) {
      const red = data[index * 4];
      const green = data[index * 4 + 1];
      const blue = data[index * 4 + 2];
      const low = Math.min(red, green, blue);
      ink[index] = low > 145 && Math.max(red, green, blue) - low < 45 ? 1 : 0;
    }
    const rowHasInk = (y, left, right) => ink.subarray(y * width + left, y * width + right).includes(1);
    const columnHasInk = (x, top, bottom) => {
      for (let y = top; y < bottom; y += 1) if (ink[y * width + x]) return true;
      return false;
    };

    // Signe réduit à la grille, à sa hauteur, centré en largeur.
    function gridOf([left, right], [top, bottom]) {
      const cell = (bottom - top) / GRID;
      const origin = (left + right) / 2 - (GRID * cell) / 2;
      const steps = 4;
      return Array.from({ length: GRID * GRID }, (_, index) => {
        let sum = 0;
        for (let step = 0; step < steps * steps; step += 1) {
          const x = Math.floor(origin + ((index % GRID) + ((step % steps) + 0.5) / steps) * cell);
          const y = Math.floor(top + (Math.floor(index / GRID) + (Math.floor(step / steps) + 0.5) / steps) * cell);
          if (x >= left && x < right) sum += ink[y * width + x];
        }
        return sum / (steps * steps);
      });
    }
    // Hauteur réellement encrée d'un signe.
    const boxOf = ([left, right], [top, bottom]) => {
      const lines = runs(top, bottom, (y) => rowHasInk(y, left, right));
      return lines.length ? [lines[0][0], lines.at(-1)[1]] : [top, top];
    };
    // Chiffre le plus proche, ou null s'il est douteux.
    function matchOf(columns, box) {
      if (columns[1] - columns[0] > box[1] - box[0]) return null;
      const grid = gridOf(columns, box);
      const [best, next] = DIGITS.map((digit, value) => ({
        value,
        distance: digit.reduce((sum, cell, index) => sum + Math.abs(cell - grid[index]), 0) / digit.length,
      })).sort((first, second) => first.distance - second.distance);
      return best.distance <= MAX_DISTANCE && next.distance - best.distance >= MIN_MARGIN ? best : null;
    }
    const digitOf = (columns, box) => matchOf(columns, box)?.value ?? null;
    // Un ou deux chiffres : « 74 » se touche dans la police de ROXFIT. Deux
    // chiffres collés sont séparés là où ils se lisent le mieux tous les deux.
    function digitsOf([left, right], box) {
      const alone = digitOf([left, right], box);
      if (alone !== null) return String(alone);
      const size = box[1] - box[0];
      let pair = null;
      for (let cut = left + Math.ceil(size * 0.3); cut <= right - size * 0.3; cut += 1) {
        const sides = [
          [left, cut],
          [cut, right],
        ].map((columns) => matchOf(columns, boxOf(columns, box)));
        if (sides.includes(null)) continue;
        const distance = sides[0].distance + sides[1].distance;
        if (!pair || distance < pair.distance) pair = { distance, text: `${sides[0].value}${sides[1].value}` };
      }
      return pair?.text ?? "?";
    }
    return { rowHasInk, columnHasInk, gridOf, boxOf, digitOf, digitsOf };
  }

  // Rend les temps lus, « Running 1 03:24 » par ligne, ou "" si l'image n'est
  // pas l'écran attendu. `image` : { data, width, height }, comme ImageData.
  function read(image) {
    const { width, height } = image;
    const reader = createReader(image);
    // Colonnes des temps et des places, à droite des barres.
    const left = Math.floor(width * 0.62);
    const lines = runs(0, height, (y) => reader.rowHasInk(y, left, width));
    const parsed = lines.flatMap((line) => {
      const size = line[1] - line[0];
      if (size < 8 || size > width / 20) return [];
      // Signes groupés : un grand espace sépare le temps de la place.
      const groups = [];
      runs(left, width, (x) => reader.columnHasInk(x, ...line)).forEach((columns) => {
        if (groups.length && columns[0] - groups.at(-1).at(-1)[1] < size * 0.8) groups.at(-1).push(columns);
        else groups.push([columns]);
      });
      const time = groups
        .map((group) =>
          group
            .map((columns) => {
              const box = reader.boxOf(columns, line);
              return box[1] - box[0] < size * 0.86 ? ":" : reader.digitsOf(columns, box);
            })
            .join(""),
        )
        .find((text) => text.includes(":"));
      return time ? [{ line, size, middle: (line[0] + line[1]) / 2, time }] : [];
    });
    if (parsed.length < 4) return "";

    // Rang de chaque ligne d'après l'écart habituel entre deux lignes : une
    // ligne illisible ne décale pas les suivantes.
    const gaps = parsed.slice(1).map(({ middle }, index) => middle - parsed[index].middle).sort((first, second) => first - second);
    const pitch = gaps[Math.floor(gaps.length / 2)];
    let rank = 0;
    parsed.forEach((row, index) => {
      if (index) rank += Math.max(1, Math.round((row.middle - parsed[index - 1].middle) / pitch));
      row.rank = rank;
    });

    // « Run 3 » donne la place de toutes les autres lignes : le dernier signe du
    // nom est un chiffre. Tous les tours lus doivent être d'accord.
    const votes = new Map();
    parsed.forEach(({ line, size, rank: at }) => {
      const area = [Math.max(0, Math.round(line[0] - size * 0.2)), Math.min(height, Math.round(line[1] + size * 0.2))];
      const signs = runs(0, left, (x) => reader.columnHasInk(x, ...area));
      // « Run 3 » : quatre signes.
      if (signs.length !== 4) return;
      const digit = reader.digitOf(signs[3], reader.boxOf(signs[3], area));
      if (digit >= 1 && digit <= 8) votes.set(2 * (digit - 1) - at, (votes.get(2 * (digit - 1) - at) ?? 0) + 1);
    });
    if (votes.size !== 1 || [...votes.values()][0] < 2) return "";
    const [offset] = votes.keys();

    return parsed
      .filter(({ time, rank: at }) => ROWS[at + offset] && /^(?:\d:)?\d{2}:[0-5]\d$/.test(time))
      .map(({ time, rank: at }) => `${ROWS[at + offset]} ${time}`)
      .join("\n");
  }

  window.LuxaHyroxCapture = Object.freeze({ read });
})();
