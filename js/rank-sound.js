// Sons des passages de rang (js/rank-show.js) : assets/son-badge-<rang>.mp3,
// fabriqués pour le site, de plus en plus forts de Bronze à Ultime.
// window.LuxaRankSound :
//   unlock()     : démarre le son pendant un geste de la personne
//   load(rank)   : charge le son du rang ; promesse toujours tenue
//   create(rank) : null si le son n'est pas chargé, sinon
//     charge(duration) : l'énergie monte pendant duration secondes
//     boom()           : explosion, chute du nouveau badge et fin du morceau
//     setMuted(muted), stop()
(() => {
  // Seconde de l'explosion dans chaque fichier : `boom` de rank-show.js.
  const BOOM = { bronze: 2.14, argent: 2.32, or: 2.5, elite: 2.68, champion: 2.86, chad: 3.04, ultime: 4.52 };
  const buffers = new Map();
  let shared = null;

  function sharedContext() {
    if (!window.AudioContext) return null;
    shared ??= new AudioContext();
    // Les navigateurs coupent le son tant que la page n'a pas été touchée.
    if (shared.state !== "running") shared.resume().catch(() => {});
    return shared;
  }

  async function load(rank) {
    const context = sharedContext();
    if (!context || !BOOM[rank] || buffers.has(rank)) return;
    try {
      const response = await fetch(`assets/son-badge-${rank}.mp3`);
      if (!response.ok) return;
      buffers.set(rank, await context.decodeAudioData(await response.arrayBuffer()));
    } catch (error) {
      console.warn("Son du passage de rang indisponible.", error);
    }
  }

  function create(rank) {
    const buffer = buffers.get(rank);
    if (!buffer) return null;
    const context = sharedContext();
    const volume = context.createGain();
    volume.connect(context.destination);
    let source = null;

    function play(offset, length) {
      source?.stop();
      source = context.createBufferSource();
      source.buffer = buffer;
      source.connect(volume);
      source.start(0, offset, length);
    }
    const setMuted = (muted) => volume.gain.setTargetAtTime(muted ? 0 : 1, context.currentTime, 0.02);
    function stop() {
      volume.gain.setTargetAtTime(0, context.currentTime, 0.07);
      window.setTimeout(() => {
        source?.stop();
        volume.disconnect();
      }, 500);
    }

    return { charge: (duration) => play(0, duration), boom: () => play(BOOM[rank]), setMuted, stop };
  }

  window.LuxaRankSound = Object.freeze({ create, load, unlock: () => void sharedContext() });
})();
