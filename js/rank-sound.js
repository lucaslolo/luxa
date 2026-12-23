// Sons des passages de rang (js/rank-show.js), fabriqués par le navigateur :
// aucun fichier audio. window.LuxaRankSound.create(rank) renvoie :
//   charge(duration) : le badge entre, puis l'énergie monte pendant duration s
//   boom()           : explosion, chute du nouveau badge, thème du rang
//   setMuted(muted), stop()
// .unlock() démarre le son pendant un geste de la personne.
// null si le navigateur ne sait pas produire de son.
(() => {
  const RANKS = ["bronze", "argent", "or", "elite", "champion", "chad", "ultime"];
  const rand = (min, max) => min + Math.random() * (max - min);
  // Fréquence d'une note MIDI (69 = la 440 Hz).
  const note = (midi) => 440 * 2 ** ((midi - 69) / 12);
  let shared = null;

  function sharedContext() {
    const Context = window.AudioContext;
    if (!Context) return null;
    shared ??= new Context();
    // Les navigateurs coupent le son tant que la page n'a pas été touchée.
    if (shared.state === "suspended") shared.resume().catch(() => {});
    return shared;
  }

  const noises = new WeakMap();
  function noiseBuffer(context) {
    if (!noises.has(context)) {
      const buffer = context.createBuffer(1, context.sampleRate * 2, context.sampleRate);
      const data = buffer.getChannelData(0);
      for (let index = 0; index < data.length; index += 1) data[index] = Math.random() * 2 - 1;
      noises.set(context, buffer);
    }
    return noises.get(context);
  }

  // Écho d'une grande salle.
  const halls = new WeakMap();
  function hallBuffer(context) {
    if (!halls.has(context)) {
      const length = context.sampleRate * 2.6;
      const buffer = context.createBuffer(2, length, context.sampleRate);
      [0, 1].forEach((channel) => {
        const data = buffer.getChannelData(channel);
        for (let index = 0; index < length; index += 1) data[index] = (Math.random() * 2 - 1) * (1 - index / length) ** 3.2;
      });
      halls.set(context, buffer);
    }
    return halls.get(context);
  }

  function create(rank, context = sharedContext()) {
    if (!context || !RANKS.includes(rank)) return null;
    const level = RANKS.indexOf(rank);
    const sources = new Set();

    const master = context.createGain();
    const limiter = context.createDynamicsCompressor();
    limiter.threshold.value = -14;
    limiter.ratio.value = 14;
    limiter.attack.value = 0.002;
    limiter.release.value = 0.18;
    // Marge après le limiteur : les attaques ne saturent pas la sortie.
    const output = context.createGain();
    output.gain.value = 0.7;
    master.connect(limiter).connect(output).connect(context.destination);
    const bus = (gain) => {
      const node = context.createGain();
      node.gain.value = gain;
      node.connect(master);
      return node;
    };
    const hall = context.createConvolver();
    hall.buffer = hallBuffer(context);
    hall.connect(bus(0.35));
    // before : la charge, coupée net par l'explosion. after : tout le reste.
    const before = bus(0.7);
    const after = bus(0.7);
    [before, after].forEach((node) => node.connect(hall));
    // Saturation, pour les guitares et les grosses basses.
    const drive = context.createWaveShaper();
    drive.curve = Float32Array.from({ length: 513 }, (_, index) => Math.tanh((index / 256 - 1) * 7));
    const driveTone = context.createBiquadFilter();
    driveTone.type = "lowpass";
    driveTone.frequency.value = 3400;
    const driveLevel = context.createGain();
    driveLevel.gain.value = 0.55;
    drive.connect(driveTone).connect(driveLevel).connect(after);

    // Enveloppe : montée, tenue (part de la durée), puis extinction progressive.
    function envelope(at, length, gain, attack, out, hold = 0) {
      const node = context.createGain();
      node.gain.setValueAtTime(0.0001, at);
      node.gain.exponentialRampToValueAtTime(gain, at + attack);
      if (length * hold > attack) node.gain.setValueAtTime(gain, at + length * hold);
      node.gain.exponentialRampToValueAtTime(0.0001, at + length);
      node.connect(out);
      return node;
    }
    function run(source, at, length) {
      sources.add(source);
      source.onended = () => sources.delete(source);
      source.start(at);
      source.stop(at + length + 0.05);
    }
    function tone(at, length, from, { to = from, type = "sine", gain = 0.2, attack = 0.005, detune = 0, filter = null, hold = 0, out = after } = {}) {
      const oscillator = context.createOscillator();
      oscillator.type = type;
      oscillator.detune.value = detune;
      oscillator.frequency.setValueAtTime(from, at);
      if (to !== from) oscillator.frequency.exponentialRampToValueAtTime(to, at + length);
      const shaped = envelope(at, length, gain, attack, out, hold);
      if (filter) oscillator.connect(filter).connect(shaped);
      else oscillator.connect(shaped);
      run(oscillator, at, length);
      return oscillator;
    }
    function noise(at, length, from, { to = from, type = "bandpass", q = 1, gain = 0.3, attack = 0.005, out = after } = {}) {
      const source = context.createBufferSource();
      source.buffer = noiseBuffer(context);
      source.loop = true;
      const filter = context.createBiquadFilter();
      filter.type = type;
      filter.Q.value = q;
      filter.frequency.setValueAtTime(from, at);
      if (to !== from) filter.frequency.exponentialRampToValueAtTime(to, at + length);
      source.connect(filter).connect(envelope(at, length, gain, attack, out));
      run(source, at, length);
    }

    // ---- Instruments ----
    const drum = (at, power = 1, out = after) => {
      tone(at, 0.55, 170, { to: 42, gain: 0.75 * power, out });
      noise(at, 0.16, 900, { to: 180, type: "lowpass", gain: 0.5 * power, out });
    };
    // Métal frappé : partiels qui ne s'accordent pas.
    const metal = (at, base, gain, length, out = after) => [1, 2.76, 5.4, 8.93].forEach((ratio, index) => tone(at, length / (1 + index * 0.6), base * ratio, { gain: gain / (1 + index), attack: 0.002, out }));
    const bell = (at, midi, gain = 0.12, length = 1.8) => [1, 2, 3.01].forEach((ratio, index) => tone(at, length / (index + 1), note(midi) * ratio, { gain: gain / (index + 1), attack: 0.003 }));
    const coin = (at, gain = 0.06) => {
      const base = rand(2300, 3600);
      tone(at, 0.09, base, { type: "square", gain: gain * 0.35, attack: 0.002 });
      tone(at + 0.05, 0.4, base * 1.335, { gain, attack: 0.002 });
    };
    const brass = (at, midis, length, gain = 0.09) =>
      midis.forEach((midi) =>
        [-9, 9].forEach((detune) => {
          const filter = context.createBiquadFilter();
          filter.type = "lowpass";
          filter.frequency.setValueAtTime(400, at);
          filter.frequency.exponentialRampToValueAtTime(3600, at + 0.09);
          filter.frequency.exponentialRampToValueAtTime(700, at + length);
          tone(at, length, note(midi), { type: "sawtooth", gain, attack: 0.03, detune, filter, hold: 0.45 });
        }),
      );
    const guitar = (at, midi, length, gain = 0.35) => [0, 7, 12].forEach((step) => [-6, 6].forEach((detune) => tone(at, length, note(midi + step), { type: "sawtooth", gain, attack: 0.006, detune, hold: 0.4, out: drive })));
    // Chœur : des voix en « ah » (deux bandes de fréquences).
    const choir = (at, midis, length, gain = 0.75) =>
      midis.forEach((midi) =>
        [730, 1150].forEach((formant, index) => {
          const filter = context.createBiquadFilter();
          filter.type = "bandpass";
          filter.Q.value = 5;
          filter.frequency.value = formant;
          tone(at, length, note(midi), { type: "sawtooth", gain: gain / (index + 1), attack: 0.22, detune: rand(-12, 12), filter, hold: 0.6 });
        }),
      );
    const wobble = (at, midi, length, speed) => {
      const filter = context.createBiquadFilter();
      filter.type = "lowpass";
      filter.Q.value = 9;
      filter.frequency.value = 700;
      const lfo = context.createOscillator();
      const depth = context.createGain();
      lfo.frequency.value = speed;
      depth.gain.value = 560;
      lfo.connect(depth).connect(filter.frequency);
      run(lfo, at, length);
      tone(at, length, note(midi), { type: "sawtooth", gain: 0.5, attack: 0.01, filter, hold: 0.7, out: drive });
      tone(at, length, note(midi - 12), { gain: 0.35, attack: 0.01 });
    };
    const thunder = (at, gain = 0.5) => {
      noise(at, 0.12, 5200, { type: "highpass", gain: gain * 0.7, attack: 0.002 });
      noise(at + 0.03, 1.9, 700, { to: 60, type: "lowpass", gain: gain * 1.5 });
    };
    const whoosh = (at, length, gain = 0.3, out = after) => noise(at, length, 300, { to: 4200, q: 1.4, gain, attack: length * 0.8, out });

    // ---- Charge ----
    function charge(duration, at = context.currentTime) {
      const start = at + 0.45;
      const length = Math.max(0.4, duration - 0.45);
      whoosh(at, 0.42, 0.25, before);
      drum(start, 0.7, before);
      // Montée : la note grimpe et le souffle s'ouvre, de plus en plus fort.
      [0, 7].forEach((step) => tone(start, length, note(33 + step), { to: note(33 + step + 24 + level * 2), type: "sawtooth", gain: 0.1 + level * 0.012, attack: length * 0.95, out: before }));
      noise(start, length, 250, { to: 5200, q: 2, gain: 0.4, attack: length * 0.95, out: before });
      if (rank === "bronze" || rank === "champion") {
        // Coups de marteau, comme à l'écran.
        for (let hit = 0.35; hit < length; hit += rank === "bronze" ? 0.42 : 0.3) {
          metal(start + hit, 410 + hit * 60, 0.22, 0.5, before);
          drum(start + hit, 0.5, before);
        }
      } else {
        // Battement de cœur qui s'emballe.
        for (let beat = 0, gap = 0.42; beat < length; beat += gap, gap = Math.max(0.07, gap * 0.82)) drum(start + beat, 0.35 + (beat / length) * 0.35, before);
      }
      if (level >= 3) for (let zap = 0.5; zap < length; zap += rand(0.15, 0.4)) noise(start + zap, 0.09, rand(2500, 6500), { q: 6, gain: 0.35, attack: 0.002, out: before });
      if (rank === "ultime") tone(start, length, 55, { to: 27, type: "triangle", gain: 0.4, attack: length * 0.6, out: before });
    }

    // ---- Explosion ----
    const themes = {
      // Forge : trois coups d'enclume et un cor grave.
      bronze(at) {
        [0, 0.24, 0.48].forEach((step, index) => metal(at + step, 440 + index * 60, 0.32, 1.3));
        brass(at + 0.48, [38, 45, 50], 2.2, 0.15);
      },
      // Glace : verre brisé et clochettes qui montent.
      argent(at) {
        for (let index = 0; index < 22; index += 1) tone(at + rand(0, 0.7), rand(0.1, 0.45), rand(2800, 7800), { gain: 0.05, attack: 0.002 });
        noise(at, 0.7, 6500, { type: "highpass", gain: 0.22 });
        [74, 78, 81, 86, 90, 93].forEach((midi, index) => bell(at + 0.15 + index * 0.1, midi, 0.2));
        brass(at + 0.75, [50, 57, 62, 66], 2.4, 0.11);
      },
      // Jackpot : pluie de pièces et fanfare.
      or(at) {
        for (let index = 0; index < 46; index += 1) coin(at + 0.1 + (index / 46) ** 1.3 * 3.2, 0.1);
        [[55, 59, 62], [55, 59, 62], [57, 60, 64], [59, 62, 67, 71]].forEach((chord, index) => brass(at + [0, 0.2, 0.4, 0.62][index], chord, index === 3 ? 2.8 : 0.22, 0.13));
      },
      // Cosmos : nappe qui s'ouvre et arpège spatial.
      elite(at) {
        [45, 52, 57, 60, 64].forEach((midi) =>
          [-14, 14].forEach((detune) => {
            const filter = context.createBiquadFilter();
            filter.type = "lowpass";
            filter.Q.value = 6;
            filter.frequency.setValueAtTime(250, at);
            filter.frequency.exponentialRampToValueAtTime(5200, at + 1.1);
            filter.frequency.exponentialRampToValueAtTime(300, at + 3.6);
            tone(at, 3.6, note(midi), { type: "sawtooth", gain: 0.08, attack: 0.08, detune, filter, hold: 0.55 });
          }),
        );
        for (let index = 0; index < 24; index += 1) tone(at + 0.3 + index * 0.1, 0.32, note([69, 72, 76, 81, 84, 88][index % 6] + (index > 11 ? 5 : 0)), { type: "triangle", gain: 0.18 * (1 - index / 30) });
        whoosh(at + 1.6, 1.1, 0.2);
      },
      // Arène en feu : guitares saturées, tambours de guerre et brasier.
      champion(at) {
        noise(at, 4.2, 420, { to: 160, type: "lowpass", gain: 0.55, attack: 0.3 });
        for (let index = 0; index < 60; index += 1) noise(at + rand(0, 3.6), 0.03, rand(1500, 5000), { q: 3, gain: rand(0.05, 0.25), attack: 0.002 });
        [[0, 40, 0.3], [0.33, 40, 0.14], [0.5, 43, 0.3], [0.83, 45, 0.3], [1.1, 40, 2.4]].forEach(([step, midi, length]) => guitar(at + step, midi, length));
        [0, 0.33, 0.5, 0.66, 0.83, 0.96, 1.1, 2.2, 3.3].forEach((step) => drum(at + step, 0.9));
        brass(at + 1.1, [52, 59, 64], 2.2, 0.07);
      },
      // Orage électronique : grosse basse qui tremble, tonnerre et coupures.
      chad(at) {
        [[0, 28, 0.5, 6], [0.5, 28, 0.25, 12], [0.75, 31, 0.25, 16], [1, 26, 0.5, 8], [1.5, 28, 0.5, 24], [2, 28, 1.6, 6]].forEach(([step, midi, length, speed]) => wobble(at + step, midi, length, speed));
        [0, 0.5, 1, 1.5, 1.75, 2].forEach((step) => drum(at + step));
        [0.25, 0.75, 1.25, 1.75].forEach((step) => noise(at + step, 0.18, 1900, { q: 0.7, gain: 0.55 }));
        for (let index = 0; index < 10; index += 1) tone(at + 1.5 + index * 0.05, 0.045, rand(500, 3200), { type: "square", gain: 0.09, attack: 0.002 });
        [0.1, 1.2, 2.3, 3.2].forEach((step) => thunder(at + step, 0.45));
      },
      // Fin du monde : chœur, cuivres, cloches, tonnerre et pièces.
      ultime(at) {
        [[0, [45, 57, 60, 64], 1.2], [1.1, [41, 57, 60, 65], 1.2], [2.2, [43, 59, 62, 67], 1.2], [3.3, [45, 61, 64, 69, 73], 3]].forEach(([step, chord, length]) => {
          choir(at + step, chord.map((midi) => midi + 12), length + 0.3);
          brass(at + step, chord, length, 0.13);
          tone(at + step, length, note(chord[0] - 12), { gain: 0.4 });
          drum(at + step);
          drum(at + step + 0.18, 0.6);
        });
        [81, 84, 88, 93, 89, 86, 91, 95, 97, 100, 105].forEach((midi, index) => bell(at + 0.2 + index * 0.31, midi, 0.1));
        [0.05, 1.6, 3.3, 4.3].forEach((step) => thunder(at + step, 0.45));
        for (let index = 0; index < 26; index += 1) coin(at + 3.3 + index * 0.09, 0.04);
      },
    };

    function boom(at = context.currentTime) {
      before.gain.cancelScheduledValues(at);
      before.gain.setTargetAtTime(0, at, 0.012);
      const power = 0.6 + level * 0.07;
      tone(at, 1.3 + level * 0.16, 190, { to: 28, gain: power });
      noise(at, 0.9 + level * 0.2, 7000, { to: 110, type: "lowpass", gain: power });
      noise(at, 0.05, 3500, { type: "highpass", gain: 0.5, attack: 0.001 });
      // Le nouveau badge s'écrase 0,3 s plus tard, et le thème démarre.
      drum(at + 0.3, 1);
      metal(at + 0.3, 210 + level * 22, 0.16, 1.4);
      themes[rank](at + 0.32);
    }

    function stop() {
      const now = context.currentTime;
      master.gain.cancelScheduledValues(now);
      master.gain.setTargetAtTime(0, now, 0.07);
      window.setTimeout(() => {
        sources.forEach((source) => source.stop());
        output.disconnect();
      }, 500);
    }
    const setMuted = (muted) => master.gain.setTargetAtTime(muted ? 0 : 1, context.currentTime, 0.02);

    return { charge, boom, setMuted, stop };
  }

  window.LuxaRankSound = Object.freeze({
    create,
    // À appeler dans le geste lui-même : après une attente (images), Safari
    // refuserait de démarrer le son.
    unlock: () => void sharedContext(),
  });
})();
