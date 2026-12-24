// Passage de rang en plein écran : window.LuxaRankShow.play({ system, label,
// from, to, image }) renvoie une promesse tenue à la fermeture.
//   system : "physique", "strength", "running" ou "hyrox" (images du badge)
//   label  : ce qui vient de monter (« Force », « 5 km »…)
//   from   : rang quitté (clé), ou null pour un premier badge
//   to     : rang atteint (clé)
//   image  : images du badge d'un mouvement, d'une distance ou d'une station
//            (« mouvement-squat », « station-row »…) ; facultatif
// Le badge quitté se charge d'énergie, vole en éclats, puis le nouveau s'écrase
// à sa place. Chaque rang a sa propre scène, de plus en plus violente. Un seul
// éclair plein écran par passage (photosensibilité). Avec
// prefers-reduced-motion, le nouveau badge s'affiche sans mouvement.
// Sons : js/rank-sound.js, chargé avant ; sans lui, l'animation reste muette.
(() => {
  const RANKS = ["bronze", "argent", "or", "elite", "champion", "chad", "ultime"];
  const NAMES = { bronze: "Bronze", argent: "Argent", or: "Or", elite: "Elite", champion: "Champion", chad: "Chad", ultime: "Ultime" };
  const FILES = { physique: "musculation", strength: "sbd", running: "course", hyrox: "hyrox-coureur" };
  // Couleurs des étincelles, de la plus claire à la plus sombre.
  const COLORS = {
    bronze: ["#ffe2c4", "#ff9a4d", "#d9662a"],
    argent: ["#ffffff", "#cfe4f5", "#7fa6c4"],
    or: ["#fff6cf", "#ffcf3f", "#e08a00"],
    elite: ["#f3e6ff", "#b26bff", "#5a1fe0"],
    champion: ["#fff0b8", "#ff6a2b", "#e0122f"],
    chad: ["#ffffff", "#c9ff00", "#4fae00"],
    ultime: ["#ffffff", "#ffe08a", "#46c8ff"],
  };
  const TAU = Math.PI * 2;
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const rand = (min, max) => min + Math.random() * (max - min);
  const pick = (list) => list[Math.floor(Math.random() * list.length)];
  const clamp = (value, min = 0, max = 1) => Math.min(max, Math.max(min, value));
  const easeOut = (t) => 1 - (1 - t) ** 3;

  function loadImage(file, rank) {
    const image = new Image();
    image.src = `assets/badge-${file}-${rank}.webp`;
    return image.decode().then(() => image);
  }

  function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
  }

  // Halo doux d'une couleur, dessiné une fois puis réutilisé.
  const glows = new Map();
  function glow(color) {
    if (glows.has(color)) return glows.get(color);
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 64;
    const context = canvas.getContext("2d");
    const gradient = context.createRadialGradient(32, 32, 0, 32, 32, 32);
    gradient.addColorStop(0, "#fff");
    gradient.addColorStop(0.22, color);
    gradient.addColorStop(1, `${color}00`);
    context.fillStyle = gradient;
    context.fillRect(0, 0, 64, 64);
    glows.set(color, canvas);
    return canvas;
  }

  // Badge en une seule teinte (décalage des couleurs à l'impact), ou éteint.
  function tinted(image, color, mode) {
    const canvas = document.createElement("canvas");
    canvas.width = image.width;
    canvas.height = image.height;
    const context = canvas.getContext("2d");
    context.drawImage(image, 0, 0);
    context.globalCompositeOperation = mode;
    context.fillStyle = color;
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.globalCompositeOperation = "destination-in";
    context.drawImage(image, 0, 0);
    return canvas;
  }

  function createScene(canvas, { images, to, onBoom }) {
    const context = canvas.getContext("2d");
    const level = RANKS.indexOf(to);
    const colors = COLORS[to];
    const [light, main, deep] = colors;
    const { before, after, chain } = images;
    const red = tinted(after, "#ff0040", "multiply");
    const cyan = tinted(after, "#00e5ff", "multiply");

    // Temps forts, en secondes : charge, silence, explosion.
    const charge = 0.55;
    const silence = 1.9 + level * 0.18 + (to === "ultime" ? 1.3 : 0);
    const boom = silence + 0.24;

    let width = 0;
    let height = 0;
    let scale = 1;
    let size = 0;
    let time = 0;
    let shake = 0;
    let limit = 0;
    let boomed = false;
    let parts = [];
    let rings = [];
    let bolts = [];
    let nextBolt = 0;
    let nextHit = charge + 0.25;
    const debt = {};

    function resize() {
      width = canvas.clientWidth;
      height = canvas.clientHeight;
      // Assez net, sans saturer un téléphone.
      scale = Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(2600000 / (width * height)));
      canvas.width = Math.round(width * scale);
      canvas.height = Math.round(height * scale);
      size = Math.min(width * 0.68, height * 0.44, 400);
      limit = width < 700 ? 420 : 900;
    }
    const middle = () => ({ x: width / 2, y: height * 0.4 });

    function add(part) {
      if (parts.length < limit) parts.push({ age: 0, life: 1, drag: 0, gravity: 0, size: 3, color: main, kind: "glow", turn: rand(0, TAU), spin: 0, vx: 0, vy: 0, ...part });
    }
    // Débit régulier, quelle que soit la cadence de l'écran.
    function every(name, perSecond, delta, make) {
      debt[name] = Math.min((debt[name] ?? 0) + perSecond * delta, 40);
      while (debt[name] >= 1) {
        debt[name] -= 1;
        make();
      }
    }
    function burst(count, speed, options = {}) {
      const { x, y } = middle();
      for (let index = 0; index < count; index += 1) {
        const angle = rand(0, TAU);
        const force = speed * rand(0.15, 1) ** 0.7;
        add({ x, y, vx: Math.cos(angle) * force, vy: Math.sin(angle) * force, drag: 1.9, gravity: 260, life: rand(0.7, 2.1), size: rand(1.5, 4.5), color: pick(colors), kind: "streak", ...options });
      }
    }
    function ring(options = {}) {
      rings.push({ age: 0, life: 0.9, reach: Math.max(width, height) * 0.8, flat: 1, thick: 26, color: main, ...options });
    }
    function bolt(x1, y1, x2, y2, color = light) {
      let points = [[x1, y1], [x2, y2]];
      let gap = Math.hypot(x2 - x1, y2 - y1) * 0.22;
      for (let pass = 0; pass < 6; pass += 1) {
        const next = [points[0]];
        for (let index = 1; index < points.length; index += 1) {
          const [ax, ay] = points[index - 1];
          const [bx, by] = points[index];
          next.push([(ax + bx) / 2 + rand(-gap, gap), (ay + by) / 2 + rand(-gap, gap)], [bx, by]);
        }
        points = next;
        gap *= 0.52;
      }
      bolts.push({ points, age: 0, life: rand(0.14, 0.28), color, thick: rand(1.5, 3.5) });
    }
    function skyBolt() {
      const { x, y } = middle();
      const angle = rand(0, TAU);
      const far = Math.max(width, height) * 0.75;
      bolt(x + Math.cos(angle) * far, y + Math.sin(angle) * far, x + Math.cos(angle) * size * 0.3, y + Math.sin(angle) * size * 0.3);
    }

    // Le badge quitté éclate en morceaux.
    function shatter() {
      const { x, y } = middle();
      const count = 7;
      const piece = size / count;
      const crop = before.width / count;
      for (let row = 0; row < count; row += 1) {
        for (let column = 0; column < count; column += 1) {
          const dx = (column - (count - 1) / 2) * piece;
          const dy = (row - (count - 1) / 2) * piece;
          const angle = Math.atan2(dy, dx) + rand(-0.4, 0.4);
          const force = rand(350, 1150) * (0.8 + level * 0.09);
          parts.push({ kind: "shard", x: x + dx, y: y + dy, vx: Math.cos(angle) * force, vy: Math.sin(angle) * force - 160, drag: 0.9, gravity: 900, age: 0, life: rand(1.1, 2), size: piece, turn: 0, spin: rand(-11, 11), sx: column * crop, sy: row * crop, crop });
        }
      }
    }

    function explode() {
      boomed = true;
      onBoom();
      parts = [];
      bolts = [];
      shake = 26 + level * 7;
      shatter();
      burst(150 + level * 60, 900 + level * 190);
      burst(16 + level * 5, 1100, { kind: "glow", size: 18, life: 0.5, gravity: 0 });
      ring();
      ring({ life: 1.2, thick: 60, color: deep, flat: 0.28 });
      for (let index = 0; index < level; index += 1) ring({ age: -0.09 * (index + 1), color: pick(colors), flat: index % 2 ? 0.28 : 1 });
      if (level >= 3) for (let index = 0; index < level + 2; index += 1) skyBolt();
    }

    // ---- Avant l'explosion : l'énergie est aspirée par le badge ----
    function beforeBoom(delta) {
      const { x, y } = middle();
      const power = clamp((time - charge) / (silence - charge));
      if (time < charge || time > silence) return;
      shake = Math.max(shake, power ** 2 * (9 + level * 2.6));
      every("pull", (90 + level * 45) * (0.3 + power), delta, () => {
        const angle = rand(0, TAU);
        const far = rand(size * 0.8, Math.max(width, height) * 0.62);
        const life = rand(0.45, 0.8);
        // La trajectoire s'enroule autour du badge.
        add({ kind: "pull", x, y, angle, far, life, twist: to === "elite" || to === "ultime" ? 4.5 : 1.2, size: rand(2, 5), color: pick(colors) });
      });
      if (to === "bronze" || to === "champion") {
        // Coups de marteau.
        if (time > nextHit) {
          nextHit += to === "bronze" ? 0.42 : 0.3;
          shake = 16;
          burst(46, 700, { life: rand(0.4, 0.9) });
          ring({ life: 0.5, reach: size * 1.3, thick: 12, flat: 0.3 });
        }
      }
      if (level >= 3 && time > nextBolt) {
        nextBolt = time + rand(0.05, 0.3) * (1.4 - power);
        skyBolt();
      }
    }

    // ---- Après : la scène propre au rang, jusqu'à la fermeture ----
    function afterBoom(delta) {
      const { x, y } = middle();
      const since = time - boom;
      const calm = since > 4 ? 0.45 : 1;
      every("embers", (14 + level * 5) * calm, delta, () => add({ x: rand(0, width), y: height + 10, vx: rand(-20, 20), vy: rand(-190, -60), life: rand(2, 4), size: rand(3, 9), color: pick(colors) }));

      if (to === "bronze") {
        // Forge : gerbes de métal en fusion.
        every("forge", 90 * calm, delta, () => {
          const side = pick([-1, 1]);
          add({ kind: "streak", x: x + side * size * 0.42, y: y + size * 0.4, vx: side * rand(40, 420), vy: rand(-760, -260), gravity: 1100, life: rand(0.8, 1.6), size: rand(1.5, 4), color: pick(colors) });
        });
      } else if (to === "argent") {
        // Éclats de glace.
        every("ice", 30 * calm, delta, () => {
          const angle = rand(0, TAU);
          add({ kind: "crystal", x: x + Math.cos(angle) * size * 0.3, y: y + Math.sin(angle) * size * 0.3, vx: Math.cos(angle) * rand(120, 560), vy: Math.sin(angle) * rand(120, 560), drag: 0.7, gravity: 120, life: rand(1, 2.2), size: rand(7, 20), spin: rand(-5, 5), color: pick(colors) });
        });
      } else if (to === "or" || to === "ultime") {
        // Pluie de pièces.
        every("coins", (to === "or" ? 55 : 26) * calm, delta, () => add({ kind: "coin", x: rand(0, width), y: -30, vx: rand(-50, 50), vy: rand(180, 520), gravity: 420, life: 3, size: rand(8, 17), spin: rand(5, 13), color: pick(["#ffcf3f", "#ffe58a", "#e8a010"]) }));
      }
      if (to === "elite" || to === "ultime") {
        // Galaxie en orbite.
        every("orbit", (to === "elite" ? 85 : 60) * calm, delta, () => add({ kind: "orbit", x, y, angle: rand(0, TAU), far: size * rand(0.62, 1.35), life: rand(1.6, 3.2), size: rand(2, 6), speed: rand(1.4, 3), color: pick(colors) }));
      }
      if (to === "champion" || to === "ultime") {
        // Mur de flammes.
        every("fire", (to === "champion" ? 110 : 45) * clamp(width / 1000, 0.35) * calm, delta, () => {
          const spot = rand(-0.05, 1.05);
          const edge = Math.abs(spot - 0.5) * 2;
          add({ kind: "glow", x: spot * width, y: height + 20, vx: rand(-30, 30), vy: -rand(140, 330) * (0.5 + edge), life: rand(0.7, 1.5), size: rand(26, 64), fade: true, color: pick(["#ff6a2b", "#e0122f", "#ffb03a"]) });
        });
      }
      if ((to === "chad" || to === "ultime") && time > nextBolt) {
        // Orage sans fin.
        nextBolt = time + rand(0.08, 0.34) / calm;
        skyBolt();
        if (to === "chad") bolt(rand(0, width), -10, rand(0, width), height * rand(0.6, 1));
        shake = Math.max(shake, 5 * calm);
      }
      // Répliques.
      if (level >= 4 && Math.floor(since / 1.1) !== Math.floor((since - delta) / 1.1) && since < 4) {
        ring({ color: pick(colors) });
        burst(50, 800);
        shake = Math.max(shake, 13);
      }
    }

    function update(delta) {
      time += delta;
      if (!boomed && time >= boom) explode();
      if (boomed) afterBoom(delta);
      else beforeBoom(delta);
      shake *= Math.exp(-delta * 4.2);
      parts.forEach((part) => {
        part.age += delta;
        if (part.kind === "pull" || part.kind === "orbit") return;
        const slow = Math.exp(-part.drag * delta);
        part.vx *= slow;
        part.vy = part.vy * slow + part.gravity * delta;
        part.x += part.vx * delta;
        part.y += part.vy * delta;
        part.turn += part.spin * delta;
      });
      [...rings, ...bolts].forEach((item) => (item.age += delta));
      const alive = ({ age, life }) => age < life;
      parts = parts.filter(alive);
      rings = rings.filter(alive);
      bolts = bolts.filter(alive);
    }

    // ---- Dessin ----
    function drawRays() {
      const { x, y } = middle();
      const since = time - boom;
      const power = boomed ? clamp(since / 0.4) * (0.75 + Math.sin(time * 5) * 0.12) : clamp((time - charge) / (silence - charge)) ** 2 * 0.5;
      if (power <= 0 || (!boomed && time > silence)) return;
      const far = Math.hypot(width, height) * 0.75;
      const count = 9 + level * 2;
      const layers = level >= 2 ? [1, -0.6] : [1];
      layers.forEach((way, layer) => {
        const gradient = context.createRadialGradient(x, y, size * 0.15, x, y, far * (layer ? 0.6 : 1));
        gradient.addColorStop(0, layer ? light : main);
        gradient.addColorStop(1, `${layer ? main : deep}00`);
        context.fillStyle = gradient;
        context.globalAlpha = power * (layer ? 0.16 : 0.32);
        context.beginPath();
        for (let index = 0; index < count; index += 1) {
          const angle = (index / count) * TAU + time * way * (0.25 + level * 0.05);
          const open = (TAU / count) * (index % 2 ? 0.17 : 0.3);
          context.moveTo(x, y);
          context.lineTo(x + Math.cos(angle - open) * far, y + Math.sin(angle - open) * far);
          context.lineTo(x + Math.cos(angle + open) * far, y + Math.sin(angle + open) * far);
        }
        context.fill();
      });
      context.globalAlpha = power * 0.9;
      const halo = size * (1.9 + Math.sin(time * 4) * 0.08);
      context.drawImage(glow(main), x - halo, y - halo, halo * 2, halo * 2);
    }

    // Disque de matière autour du trou noir (Ultime, avant l'explosion).
    function drawHole() {
      if (to !== "ultime" || boomed || time < charge) return;
      const { x, y } = middle();
      const power = clamp((time - charge) / (silence - charge));
      context.save();
      context.translate(x, y);
      context.rotate(-0.35);
      context.scale(1, 0.3);
      for (let index = 0; index < 26; index += 1) {
        const far = size * (0.55 + index * 0.028) * (1.25 - power * 0.3);
        context.strokeStyle = colors[index % 3];
        context.globalAlpha = power * 0.5;
        context.lineWidth = 3;
        context.beginPath();
        const start = time * (9 - index * 0.2) + index * 1.7;
        context.arc(0, 0, far, start, start + 2.6);
        context.stroke();
      }
      context.restore();
    }

    function drawParts(front) {
      const { x, y } = middle();
      parts.forEach((part) => {
        const left = 1 - part.age / part.life;
        const solid = part.kind === "shard" || part.kind === "coin" || part.kind === "crystal";
        if (part.kind === "orbit") {
          const angle = part.angle + part.age * part.speed;
          const deepness = Math.sin(angle);
          if (deepness > 0 !== front) return;
          const px = x + Math.cos(angle) * part.far;
          const py = y + deepness * part.far * 0.3 + Math.cos(angle) * part.far * 0.18;
          const radius = part.size * (1.7 + deepness);
          context.globalCompositeOperation = "lighter";
          context.globalAlpha = Math.min(1, left * 2);
          context.drawImage(glow(part.color), px - radius * 2, py - radius * 2, radius * 4, radius * 4);
          return;
        }
        if (!front) return;
        context.globalCompositeOperation = solid ? "source-over" : "lighter";
        context.globalAlpha = Math.min(1, left * (part.fade ? 0.26 : 2));
        if (part.kind === "pull") {
          const go = (part.age / part.life) ** 2;
          const at = (step) => {
            const far = part.far * (1 - step);
            const angle = part.angle + step * part.twist;
            return [x + Math.cos(angle) * far, y + Math.sin(angle) * far];
          };
          context.strokeStyle = part.color;
          context.lineWidth = part.size * 0.7;
          context.beginPath();
          context.moveTo(...at(go));
          context.lineTo(...at(Math.max(0, go - 0.07)));
          context.stroke();
        } else if (part.kind === "streak") {
          context.strokeStyle = part.color;
          context.lineWidth = part.size * left + 0.4;
          context.beginPath();
          context.moveTo(part.x, part.y);
          context.lineTo(part.x - part.vx * 0.045, part.y - part.vy * 0.045);
          context.stroke();
        } else if (part.kind === "glow") {
          const radius = part.size * (part.fade ? 0.5 + left : 1) * 2;
          context.drawImage(glow(part.color), part.x - radius, part.y - radius, radius * 2, radius * 2);
        } else {
          context.save();
          context.translate(part.x, part.y);
          context.rotate(part.turn);
          if (part.kind === "shard") {
            context.scale(Math.cos(part.age * part.spin), 1);
            context.drawImage(before, part.sx, part.sy, part.crop, part.crop, -part.size / 2, -part.size / 2, part.size, part.size);
          } else if (part.kind === "coin") {
            context.rotate(-part.turn);
            const flip = Math.cos(part.turn);
            context.scale(Math.max(0.12, Math.abs(flip)), 1);
            context.fillStyle = flip > 0 ? part.color : "#a86a00";
            context.beginPath();
            context.arc(0, 0, part.size, 0, TAU);
            context.fill();
            context.strokeStyle = "#fff3b8";
            context.lineWidth = 1.5;
            context.beginPath();
            context.arc(0, 0, part.size * 0.68, 0, TAU);
            context.stroke();
          } else {
            context.fillStyle = part.color;
            context.beginPath();
            context.moveTo(0, -part.size * 1.6);
            context.lineTo(part.size * 0.45, 0);
            context.lineTo(0, part.size);
            context.lineTo(-part.size * 0.45, 0);
            context.fill();
          }
          context.restore();
        }
      });
      context.globalAlpha = 1;
    }

    function drawLines() {
      const { x, y } = middle();
      context.globalCompositeOperation = "lighter";
      rings.forEach((item) => {
        if (item.age < 0) return;
        const go = item.age / item.life;
        context.strokeStyle = item.color;
        context.globalAlpha = 1 - go;
        context.lineWidth = item.thick * (1 - go) + 1;
        context.beginPath();
        context.ellipse(x, y, item.reach * easeOut(go), item.reach * easeOut(go) * item.flat, 0, 0, TAU);
        context.stroke();
      });
      context.lineJoin = "round";
      bolts.forEach((item) => {
        const left = 1 - item.age / item.life;
        [[item.thick * 6, main, 0.3], [item.thick * 2, main, 0.8], [item.thick, "#ffffff", 1]].forEach(([lineWidth, color, alpha]) => {
          context.strokeStyle = color;
          context.globalAlpha = alpha * left;
          context.lineWidth = lineWidth;
          context.beginPath();
          item.points.forEach(([px, py], index) => (index ? context.lineTo(px, py) : context.moveTo(px, py)));
          context.stroke();
        });
      });
      context.globalAlpha = 1;
    }

    function drawBadge() {
      const { x, y } = middle();
      const put = (image, ratio, alpha, turn = 0, flip = 1, dx = 0, dy = 0) => {
        context.save();
        context.globalAlpha = alpha;
        context.translate(x + dx, y + dy);
        context.rotate(turn);
        context.scale(ratio * flip, ratio);
        context.drawImage(image, -size / 2, -size / 2, size, size);
        context.restore();
      };
      context.globalCompositeOperation = "source-over";
      if (!boomed) {
        const come = easeOut(clamp(time / 0.45));
        const power = clamp((time - charge) / (silence - charge));
        const gone = clamp((time - silence) / 0.16);
        // Ultime : les six rangs précédents défilent, de plus en plus vite.
        const image = chain.length && power > 0.12 ? chain[Math.floor(clamp((power - 0.12) / 0.88) ** 1.7 * 30) % chain.length] : before;
        const ratio = (0.6 + come * 0.4) * (1 + power * 0.22 + Math.sin(time * 55) * power * 0.035) * (1 - gone);
        if (ratio <= 0) return;
        const tremble = power ** 2 * 11;
        put(image, ratio, come, rand(-0.05, 0.05) * power, 1, rand(-tremble, tremble), rand(-tremble, tremble));
        context.globalCompositeOperation = "lighter";
        put(image, ratio, power ** 2 * 0.9);
        return;
      }
      const since = time - boom;
      const land = clamp(since / 0.3);
      const settle = Math.exp(-since * 5) * Math.sin(since * 26) * 0.16;
      const ratio = land < 1 ? 7 - 6 * land ** 0.5 : 1 + settle + Math.sin(time * 2.4) * 0.018;
      // Tour complet sur lui-même après l'impact, puis balancement.
      const spinning = level >= 2 ? clamp((since - 0.75) / (0.9 + level * 0.1)) : 1;
      const turns = level >= 5 ? 2 : 1;
      const flip = spinning < 1 ? Math.cos(easeOut(spinning) * TAU * turns) : 1;
      const split = Math.exp(-since * 2.6) * (12 + level * 4) + (to === "chad" && Math.random() < 0.12 ? rand(4, 16) : 0);
      if (split > 0.6) {
        context.globalCompositeOperation = "lighter";
        put(red, ratio, 0.75 * land, 0, flip, -split);
        put(cyan, ratio, 0.75 * land, 0, flip, split);
        context.globalCompositeOperation = "source-over";
      }
      put(after, ratio, land, Math.sin(time * 1.3) * 0.025, flip);
      // Reflet qui traverse le badge.
      const shine = ((since - 1.4) % 2.6) / 0.5;
      if (since > 1.4 && shine < 1) {
        context.globalCompositeOperation = "lighter";
        put(after, ratio, Math.sin(shine * Math.PI) * 0.5);
      }
    }

    // Traits de vitesse pendant la chute du nouveau badge.
    function drawSpeed() {
      const since = time - boom;
      if (!boomed || since > 0.55) return;
      const { x, y } = middle();
      const far = Math.hypot(width, height);
      context.globalCompositeOperation = "lighter";
      context.strokeStyle = light;
      for (let index = 0; index < 60 + level * 16; index += 1) {
        const angle = rand(0, TAU);
        const from = size * rand(0.6, 1.5);
        context.globalAlpha = (1 - since / 0.55) * rand(0.15, 0.7);
        context.lineWidth = rand(1, 4);
        context.beginPath();
        context.moveTo(x + Math.cos(angle) * from, y + Math.sin(angle) * from);
        context.lineTo(x + Math.cos(angle) * far, y + Math.sin(angle) * far);
        context.stroke();
      }
    }

    // Chad : l'image se déchire par bandes.
    function glitch() {
      if (to !== "chad" || !boomed || Math.random() > (time - boom < 1.6 ? 0.5 : 0.07)) return;
      for (let index = 0; index < 7; index += 1) {
        const top = Math.floor(rand(0, canvas.height * 0.9));
        const tall = Math.max(1, Math.floor(rand(4, canvas.height * 0.06)));
        context.drawImage(canvas, 0, top, canvas.width, tall, rand(-50, 50) * scale, top, canvas.width, tall);
      }
    }

    function draw() {
      context.setTransform(1, 0, 0, 1, 0, 0);
      context.globalCompositeOperation = "source-over";
      context.globalAlpha = 1;
      context.fillStyle = "#050507";
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.setTransform(scale, 0, 0, scale, rand(-shake, shake) * scale, rand(-shake, shake) * scale);
      context.globalCompositeOperation = "lighter";
      drawRays();
      drawHole();
      drawSpeed();
      drawParts(false);
      drawBadge();
      drawLines();
      drawParts(true);
      context.setTransform(1, 0, 0, 1, 0, 0);
      context.globalAlpha = 1;
      glitch();
      // Éclair unique, à l'explosion.
      const flash = boomed ? 1 - (time - boom) / 0.4 : 0;
      if (flash > 0) {
        context.globalCompositeOperation = "source-over";
        context.globalAlpha = flash ** 1.5 * 0.92;
        context.fillStyle = light;
        context.fillRect(0, 0, canvas.width, canvas.height);
      }
    }

    // Sans animation : le nouveau badge, posé sur son halo.
    function drawStill() {
      const { x, y } = middle();
      context.setTransform(1, 0, 0, 1, 0, 0);
      context.fillStyle = "#050507";
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.setTransform(scale, 0, 0, scale, 0, 0);
      context.drawImage(glow(main), x - size, y - size, size * 2, size * 2);
      context.drawImage(after, x - size / 2, y - size / 2, size, size);
    }

    return { silence, resize, update, draw, drawStill, isRevealed: () => time > boom + 0.32, skip: () => (time = Math.max(time, boom)) };
  }

  let opened = false;
  // Choix gardé jusqu'à la fermeture de la page.
  let muted = false;

  async function play({ system, label, from = null, to, image = null }) {
    if (opened || !RANKS.includes(to) || !FILES[system]) return;
    opened = true;
    window.LuxaRankSound?.unlock();
    const file = image ?? FILES[system];
    try {
      const chain = to === "ultime" && !reducedMotion.matches ? await Promise.all(RANKS.slice(0, 6).map((rank) => loadImage(file, rank))) : [];
      // Réseau lent : deux secondes au plus pour le son, sinon l'animation est muette.
      const soundReady = Promise.race([window.LuxaRankSound?.load(to), new Promise((resolve) => window.setTimeout(resolve, 2000))]);
      const after = await loadImage(file, to);
      const before = from ? await loadImage(file, from) : tinted(after, "#1b1d21", "multiply");
      await soundReady;
      await show({ label, from, to, images: { before, after, chain } });
    } catch (error) {
      // Une image manque : le passage de rang est déjà enregistré et annoncé.
      console.warn("Animation de passage de rang indisponible.", error);
    } finally {
      opened = false;
    }
  }

  function show({ label, from, to, images }) {
    const dialog = element("dialog", `rank-show rank-show-${to}`);
    dialog.setAttribute("aria-labelledby", "rank-show-title");
    const canvas = element("canvas", "rank-show-canvas");
    canvas.setAttribute("aria-hidden", "true");
    const text = element("div", "rank-show-text");
    const title = element("h2", "rank-show-name");
    title.id = "rank-show-title";
    title.setAttribute("aria-label", `${label} : rang ${NAMES[to]}`);
    [...NAMES[to]].forEach((letter, index) => {
      const part = element("span", "", letter);
      part.style.setProperty("--index", index);
      title.append(part);
    });
    const close = element("button", "btn btn-primary rank-show-close", "Continuer");
    close.type = "button";
    text.append(element("p", "rank-show-label", `${from ? "Niveau supérieur" : "Premier badge"} · ${label}`), title, element("p", "rank-show-step", from ? `${NAMES[from]} → ${NAMES[to]}` : "Badge débloqué"), close);
    const sound = window.LuxaRankSound?.create(to);
    const mute = element("button", "rank-show-mute");
    mute.type = "button";
    const applyMute = () => {
      mute.textContent = muted ? "Activer le son" : "Couper le son";
      sound.setMuted(muted);
    };
    dialog.append(canvas, text);
    if (sound) {
      applyMute();
      mute.addEventListener("click", () => {
        muted = !muted;
        applyMute();
      });
      dialog.append(mute);
    }
    document.body.append(dialog);

    const scene = createScene(canvas, { images, to, onBoom: () => sound?.boom() });
    dialog.showModal();
    scene.resize();
    const still = reducedMotion.matches;
    const reveal = () => {
      if (dialog.classList.contains("is-revealed")) return;
      dialog.classList.add("is-revealed");
      close.focus({ preventScroll: true });
    };
    let frame = 0;
    let last = performance.now();
    const loop = (now) => {
      // Onglet masqué ou appareil lent : jamais de saut brusque.
      const delta = Math.min(0.05, Math.max(0, now - last) / 1000);
      last = now;
      scene.update(delta);
      scene.draw();
      if (scene.isRevealed()) reveal();
      frame = window.requestAnimationFrame(loop);
    };
    const onResize = () => {
      scene.resize();
      if (still) scene.drawStill();
    };
    if (still) {
      scene.drawStill();
      reveal();
      sound?.boom();
    } else {
      sound?.charge(scene.silence);
      frame = window.requestAnimationFrame(loop);
    }
    window.addEventListener("resize", onResize);

    return new Promise((resolve) => {
      // Un toucher passe directement à l'explosion ; ensuite, « Continuer » ou Échap.
      canvas.addEventListener("click", () => scene.skip());
      close.addEventListener("click", () => dialog.close());
      dialog.addEventListener("close", () => {
        window.cancelAnimationFrame(frame);
        sound?.stop();
        window.removeEventListener("resize", onResize);
        dialog.remove();
        resolve();
      });
    });
  }

  window.LuxaRankShow = Object.freeze({ play });
})();
