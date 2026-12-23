// Fabrique un fichier de montre pour les tests : une course inventée au format
// FIT, et le .zip de Garmin Connect. Aucune vraie course dans le dépôt.
import { deflateRawSync } from "node:zlib";

// Secondes entre 1970 et l'origine des dates FIT.
const EPOCH = 631065600;
const ENUM = 0x00;
const UINT8 = 0x02;
const UINT16 = 0x84;
const SINT32 = 0x85;
const UINT32 = 0x86;
const WIDTH = { [ENUM]: 1, [UINT8]: 1, [UINT16]: 2, [SINT32]: 4, [UINT32]: 4 };

// Un message : sa définition, puis ses valeurs. fields : [[id, type, valeur]].
function message(number, fields, { big = false, developer = false } = {}) {
  const definition = [
    developer ? 0x60 : 0x40,
    0,
    big ? 1 : 0,
    ...(big ? [number >> 8, number & 0xff] : [number & 0xff, number >> 8]),
    fields.length,
  ];
  const values = [];
  fields.forEach(([id, type, value]) => {
    const list = [value].flat();
    definition.push(id, WIDTH[type] * list.length, type);
    list.forEach((entry) => {
      const bytes = Buffer.alloc(4);
      if (big) bytes.writeUInt32BE(entry);
      else bytes.writeUInt32LE(entry);
      const width = WIDTH[type];
      values.push(
        ...(big ? bytes.subarray(4 - width) : bytes.subarray(0, width)),
      );
    });
  });
  // Un champ d'application de 3 octets, que le site doit sauter.
  if (developer) {
    definition.push(1, 0, 3, 0);
    values.push(1, 2, 3);
  }
  return Buffer.from([...definition, 0x00, ...values]);
}

// `splits` : [{ km, pace (s/km), hr }]. Un point toutes les 5 secondes.
export function fitFile({
  start = new Date(),
  splits = [
    { km: 1, pace: 360, hr: 140 },
    { km: 1, pace: 350, hr: 150 },
    { km: 1, pace: 340, hr: 160 },
  ],
  zones = [0, 60, 600, 300, 60, 30, 0],
  pause = 0,
  sport = 1,
  big = false,
  developer = false,
  // Réglages et estimations de la montre : { max, rest, lactate, vo2 }.
  watch = null,
} = {}) {
  const from = Math.floor(start.getTime() / 1000) - EPOCH;
  const seconds = splits.reduce((sum, { km, pace }) => sum + km * pace, 0);
  const km = splits.reduce((sum, split) => sum + split.km, 0);
  const pulses = splits.map(({ hr }) => hr);
  const options = { big, developer };
  const parts = [];
  const laps = [];
  let time = 0;
  let done = 0;
  splits.forEach((split) => {
    const length = split.km * split.pace;
    for (let at = 0; at < length; at += 5)
      parts.push(
        message(
          20,
          [
            [253, UINT32, from + time + at],
            [5, UINT32, Math.round((done + at / split.pace) * 100000)],
            [3, UINT8, split.hr],
          ],
          options,
        ),
      );
    laps.push(
      message(19, [
        [253, UINT32, from + time + length],
        [2, UINT32, from + time],
        [8, UINT32, length * 1000],
        [9, UINT32, Math.round(split.km * 100000)],
        [15, UINT8, split.hr],
      ]),
    );
    time += length;
    done += split.km;
  });
  parts.push(
    message(20, [
      [253, UINT32, from + time],
      [5, UINT32, Math.round(done * 100000)],
      [3, UINT8, 0xff],
    ]),
    ...laps,
    message(216, [
      [0, UINT16, 18],
      [2, UINT32, zones.map((value) => value * 1000)],
      ...(watch
        ? [
            [11, UINT8, watch.max],
            [12, UINT8, watch.rest],
            [13, UINT8, watch.lactate],
          ]
        : []),
    ]),
    ...(watch
      ? [message(140, [[7, SINT32, Math.round((watch.vo2 * 65536) / 3.5)]])]
      : []),
    message(
      18,
      [
        [253, UINT32, from + time],
        [2, UINT32, from],
        [5, ENUM, sport],
        [7, UINT32, (seconds + pause) * 1000],
        [8, UINT32, seconds * 1000],
        [9, UINT32, Math.round(km * 100000)],
        [16, UINT8, Math.round(pulses.reduce((a, b) => a + b) / pulses.length)],
        [17, UINT8, Math.max(...pulses) + 5],
      ],
      options,
    ),
  );
  const data = Buffer.concat(parts);
  const header = Buffer.alloc(14);
  header.writeUInt8(14, 0);
  header.writeUInt8(0x20, 1);
  header.writeUInt32LE(data.length, 4);
  header.write(".FIT", 8, "ascii");
  return Buffer.concat([header, data, Buffer.alloc(2)]);
}

export function zipFile(name, content) {
  const packed = deflateRawSync(content);
  const title = Buffer.from(name);
  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50, 0);
  local.writeUInt16LE(8, 8);
  local.writeUInt32LE(packed.length, 18);
  local.writeUInt32LE(content.length, 22);
  local.writeUInt16LE(title.length, 26);
  const central = Buffer.alloc(46);
  central.writeUInt32LE(0x02014b50, 0);
  central.writeUInt16LE(8, 10);
  central.writeUInt32LE(packed.length, 20);
  central.writeUInt32LE(content.length, 24);
  central.writeUInt16LE(title.length, 28);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(1, 8);
  end.writeUInt16LE(1, 10);
  end.writeUInt32LE(central.length + title.length, 12);
  end.writeUInt32LE(local.length + title.length + packed.length, 16);
  return Buffer.concat([local, title, packed, central, title, end]);
}
